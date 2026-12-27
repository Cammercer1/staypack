import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as sharedPost } from "@/app/api/appraisals/route";
import { POST as strPost } from "@/app/api/str/appraisals/route";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { appraisalListing } from "@/lib/appraisals/workspaceInputs";
import type { AppraisalInputs, AppraisalPhotoChoice, WorkspaceAppraisal } from "@/lib/appraisals/workspaceTypes";
import { loadProposalWorkspace, proposalContext } from "@/lib/digital-proposals/server";
import { reportForProposal } from "@/lib/digital-proposals/fromAppraisal";
import { hasFreshPropertyProfile, withReviewedStrProfile } from "@/lib/domain-avm/profileFreshness";
import { appraisalPhotoGallery } from "@/lib/listings/appraisalPhotos";
import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import type { LookupMedia } from "@/lib/listings/propertyLookupTypes";
import type { Listing } from "@/lib/types";
import { generalRecipient } from "./validation";

const mocks = vi.hoisted(() => ({ agency: vi.fn(), listing: vi.fn(), access: vi.fn(), match: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth/requireUser", () => ({ requireAgency: mocks.agency, requireListingAccess: mocks.listing }));
vi.mock("@/lib/appraisals/access", () => ({ requireAppraisalAccess: mocks.access }));
vi.mock("@/lib/templates/resolveAvailableTemplates", () => ({ resolveAvailableTemplates: async () => ({ defaultTemplateId: "haven-properties-str" }) }));
vi.mock("@/lib/reports/loadReportAgent", () => ({ loadAgencyAgentProfiles: async () => [] }));
vi.mock("@/lib/domain-avm/refreshPropertyProfile", () => ({ matchedPropertyProfile: mocks.match }));

const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const listingId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const older: LookupMedia = { url: "https://img.test/old.jpg", current: false, date: "2023-03-03", role: "photo" };
const plan: LookupMedia = { ...older, url: "https://img.test/drawing.jpg", role: "floor_plan" };
const photos = Array.from({ length: 8 }, (_, i) => "https://img.test/new/" + i + ".jpg");
const upload = "https://img.test/library/upload.jpg";

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only");
  mocks.rpc.mockResolvedValue({ data: id, error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

function setup() {
  const f = createLintRegressionFixtures();
  const { agency } = f;
  const listing: Listing = {
    ...f.listing, id: listingId, hero_image_url: null, selected_image_urls: [],
    scraped_listing_json: { images: [older.url], agents: [], warnings: [], confidence: "high",
      propertyLookup: { source: "domain", profileSlug: "subject", matchedAt: "2023-04-04", media: [older] } },
  };
  const media = [...photos.map(url => ({ ...older, url, date: "2026-06-01" })), plan];
  mocks.match.mockResolvedValue({ ...listing, scraped_listing_json: { ...listing.scraped_listing_json,
    propertyLookup: { ...listing.scraped_listing_json!.propertyLookup, matchedAt: new Date().toISOString(), media,
      features: ["Pool"], advertisedSalePrice: null, advertisedWeeklyRent: null } } });
  const report = { ...f.report, id, listing_id: listingId, template_id: "haven-properties-str" };
  const from = (table: string) => {
    const result = { data: table === "reports" ? report : [], error: null };
    const builder = { select: () => builder, eq: () => builder, order: () => builder, limit: () => builder,
      single: async () => result, maybeSingle: async () => ({ data: null, error: null }),
      then: (resolve: (result: unknown) => unknown) => Promise.resolve(result).then(resolve) };
    return builder;
  };
  const supabase = { rpc: mocks.rpc, from };
  mocks.agency.mockResolvedValue({ supabase, agency });
  mocks.listing.mockResolvedValue({ supabase, agency, listing });
  function reopen(inputs: AppraisalInputs | null) {
    const appraisal: WorkspaceAppraisal = { ...f.appraisal, report_id: id, kind: "str", inputs_json: inputs,
      input_revision: 0, document_json: null, document_revision: null };
    const workingListing = appraisalListing(listing, appraisal);
    mocks.access.mockResolvedValue({ agency, supabase, appraisal, listing, workingListing, report, user: { id } });
    return workingListing;
  }
  return { listing, agency, report, reopen };
}
function create(route: typeof strPost, photos?: AppraisalPhotoChoice, origin = "https://app.test") {
  const shared = route === sharedPost;
  return route(new Request("https://app.test/api/" + (shared ? "appraisals" : "str/appraisals"), {
    method: "POST", headers: { origin }, body: JSON.stringify({ listing_id: listingId, request_id: id,
      recipient: generalRecipient, ...(shared && { kind: "str" }), photos }),
  }));
}

it.each([["shared", sharedPost], ["STR", strPost]] as const)("persists only verified %s selections and reopens the same cover, gallery, history and PDF", async (_, route) => {
  const { listing, reopen, agency, report } = setup();
  const before = structuredClone(listing);
  const review = await reviewSavedAppraisalPhotos(listing, { includeProfile: true });
  expect(review.photoReviewToken).toBeTruthy();
  expect(review.selected_image_urls).toEqual(photos.slice(0, 5));
  const selected = route === sharedPost ? photos : review.selected_image_urls!;
  const cover = route === sharedPost ? photos[6] : review.hero_image_url!;
  const response = await create(route, { selected, cover, reviewToken: review.photoReviewToken });
  expect(response.status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("create_reviewed_str_appraisal", expect.objectContaining({ p_report_id: id, p_listing_id: listingId }));
  const inputs: AppraisalInputs = mocks.rpc.mock.calls[0][1].p_inputs;
  expect(inputs.listing).toMatchObject({ selected_image_urls: selected, hero_image_url: cover });
  expect(inputs.listing).not.toHaveProperty("photoReviewToken");
  expect(inputs.listing.scraped_listing_json?.propertyLookup?.features).toEqual(["Pool"]);
  expect(listing).toEqual(before);
  listing.accommodates = 12;
  listing.uploaded_image_urls = [upload];
  const current = reopen(inputs);
  expect(current).toMatchObject({ accommodates: 12, selected_image_urls: selected, hero_image_url: cover, uploaded_image_urls: [upload] });
  expect(current.scraped_listing_json?.propertyLookup?.matchedAt).toEqual("2023-04-04");
  const context = await proposalContext(id);
  expect(context.pdfReport?.property).toMatchObject({ hero_image_url: cover, selected_image_urls: selected });
  expect(context.data.property).toMatchObject({ heroImageUrl: cover, gallery: selected });
  expect(context.availablePhotos[0]).toBe(cover);
  expect(context.availablePhotos).toContain(upload);
  expect(context.availablePhotos).not.toContain(plan.url);
  const editor = await loadProposalWorkspace(context);
  expect(editor.photoHistory?.[older.url]).toEqual({ date: "2023-03-03", older: true });
  expect(editor.photoHistory?.[plan.url]).toBeUndefined();
  expect(mocks.match).toHaveBeenCalledOnce();
  expect(reportForProposal({ listing, agency, agencyAgents: [], report: { ...report, status: "published" },
    reviewedPhotos: inputs.listing }).property).toEqual(report.final_report_json!.property);
});

it("keeps an explicit clear through preview even if saved report images and new shared uploads exist", async () => {
  const { listing, reopen } = setup();
  expect((await create(strPost, { selected: [], cover: null })).status).toBe(200);
  const inputs = mocks.rpc.mock.calls[0][1].p_inputs;
  expect(inputs.photosCleared).toBe(true);
  listing.uploaded_image_urls = [upload];
  expect(reopen(inputs).hero_image_url).toBeNull();
  const context = await proposalContext(id);
  expect(context.data.property).toMatchObject({ heroImageUrl: "", gallery: [] });
  expect(context.pdfReport?.property).toMatchObject({ hero_image_url: "", selected_image_urls: [] });
  expect(context.availablePhotos).toEqual(expect.arrayContaining([upload, older.url]));
});

it("keeps a manual home empty until an upload is selected and refreshes just the proposal library", async () => {
  const { listing, reopen } = setup();
  listing.scraped_listing_json = null;
  expect((await create(strPost, { selected: [], cover: null })).status).toBe(200);
  const inputs = mocks.rpc.mock.calls[0][1].p_inputs;
  expect(inputs.photosCleared).toBe(true);
  reopen(inputs);
  const before = await proposalContext(id);
  expect(before.availablePhotos).toEqual([]);
  listing.uploaded_image_urls = [upload];
  reopen(inputs);
  const after = await proposalContext(id);
  expect(after.availablePhotos).toEqual([upload]);
  expect(after.sourceFingerprint).not.toEqual(before.sourceFingerprint);
  expect(after.data).toEqual(before.data);
  expect((await loadProposalWorkspace(after)).photoHistory).toEqual({});
});

it("accepts a library upload as the only photo on a manual home", async () => {
  const { listing, reopen } = setup();
  listing.scraped_listing_json = null;
  listing.uploaded_image_urls = [upload];
  expect((await create(strPost, { selected: [upload], cover: upload })).status).toBe(200);
  reopen(mocks.rpc.mock.calls[0][1].p_inputs);
  expect((await proposalContext(id)).data.property).toMatchObject({ heroImageUrl: upload, gallery: [upload] });
});

it.each(["empty", "flat"])("preserves signed media for a manual home with an %s image library and no prior lookup", async mode => {
  const { listing, reopen } = setup();
  listing.scraped_listing_json = mode === "empty" ? null :
    { images: [older.url], agents: [], warnings: [], confidence: "low" };
  const original = structuredClone(listing);
  const { photoReviewToken: reviewToken } = await reviewSavedAppraisalPhotos(listing, { includeProfile: true });
  expect((await create(strPost, { reviewToken, selected: [photos[1]], cover: photos[1] })).status).toBe(200);
  const inputs = mocks.rpc.mock.calls[0][1].p_inputs;
  expect(listing).toEqual(original);
  listing.bedrooms = 3;
  listing.accommodates = 6;
  const working = reopen(inputs);
  expect(working.scraped_listing_json?.propertyLookup?.media).toContainEqual(plan);
  expect(appraisalPhotoGallery(working).latest.map(item => item.url)).toEqual(photos);
  expect(hasFreshPropertyProfile(working)).toBe(false);
  const editor = withReviewedStrProfile(working, inputs.listing);
  expect(hasFreshPropertyProfile(editor)).toBe(true);
  expect(editor).toMatchObject({ bedrooms: 3, accommodates: 6, hero_image_url: photos[1] });
  expect(editor.scraped_listing_json?.propertyLookup?.features).toEqual(["Pool"]);
  expect(editor.scraped_listing_json?.propertyLookup?.media).toContainEqual(plan);
  const context = await proposalContext(id);
  expect(context.availablePhotos).toEqual(expect.arrayContaining(photos));
  expect(context.availablePhotos).not.toContain(plan.url);
  expect(context.data.property.heroImageUrl).toBe(photos[1]);
  expect((await loadProposalWorkspace(context)).photoHistory?.[photos[0]]?.date).toBe("2026-06-01");
  expect(mocks.match).toHaveBeenCalledOnce();
});

it("returns a retryable conflict when a property changes during creation", async () => {
  setup();
  mocks.rpc.mockResolvedValueOnce({ error: { code: "PT409", message: "Reopen the property." } });
  const response = await create(strPost, { selected: [older.url], cover: older.url });
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "Reopen the property." });
});

it("passes a signed unsuccessful profile attempt to the STR draft without claiming fresh evidence", async () => {
  const { listing } = setup();
  mocks.match.mockResolvedValueOnce(listing);
  const { photoReviewToken: reviewToken } = await reviewSavedAppraisalPhotos(listing, { includeProfile: true });
  expect(reviewToken).toBeTruthy();
  expect((await create(strPost, { reviewToken, selected: [older.url], cover: older.url })).status).toBe(200);
  const inputs = mocks.rpc.mock.calls[0][1].p_inputs;
  expect(inputs.strProfileAttemptedAt).toEqual(expect.any(Number));
  expect(inputs.listing).not.toHaveProperty("strProfileAttemptedAt");
  expect(inputs.listing.scraped_listing_json.propertyLookup.matchedAt).toBe("2023-04-04");
  expect(mocks.match).toHaveBeenCalledOnce();
});

it("never carries a private cover, old draft edits or estimate to a different dwelling", async () => {
  const { listing, reopen } = setup();
  Object.assign(listing, { property_address: "2/115 Heaslip Street", suburb: "Mangerton", postcode: "2500" });
  expect((await create(sharedPost, { selected: [older.url], cover: older.url })).status).toBe(200);
  const inputs = mocks.rpc.mock.calls[0][1].p_inputs;
  listing.property_address = "2/115 Heaslip St";
  expect(reopen(inputs).hero_image_url).toBe(older.url);
  expect((await proposalContext(id)).data.property.heroImageUrl).toBe(older.url);
  listing.property_address = "3/115 Heaslip St";
  listing.hero_image_url = upload;
  listing.selected_image_urls = [upload];
  expect(reopen(inputs)).toBe(listing);
  await expect(proposalContext(id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("saved address changed") });
  const shared = new Request("https://app.test/api/appraisals/" + id + "/proposal/publish", { method: "POST" });
  await expect(proposalContext(id, shared)).rejects.toMatchObject({ status: 409 });
});

it("preserves legacy creation and reopening without a reviewed snapshot", async () => {
  const { listing, reopen } = setup();
  expect((await create(strPost)).status).toBe(200);
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("create_str_appraisal", expect.objectContaining({ p_source: "manual" }));
  expect(reopen(null)).toBe(listing);
  expect(await loadProposalWorkspace(await proposalContext(id))).not.toHaveProperty("photoHistory");
});

it("rejects cross-site, changed, invalid, unreviewed and non-photo selections before creating a draft", async () => {
  const { listing } = setup();
  const { photoReviewToken: reviewToken } = await reviewSavedAppraisalPhotos(listing, { includeProfile: true });
  const choice = { selected: [photos[0]], cover: photos[0], reviewToken };
  expect((await create(strPost, choice, "https://other.test")).status).toBe(403);
  expect((await create(strPost, { ...choice, cover: photos[1] })).status).toBe(400);
  for (const cover of [plan.url, "https://other.test/image.jpg"]) {
    expect((await create(strPost, { reviewToken, cover, selected: [cover] })).status).toBe(409);
  }
  expect((await create(sharedPost, { ...choice, reviewToken: undefined })).status).toBe(409);
  listing.updated_at = "2026-12-20T00:00:00Z";
  expect((await create(strPost, choice)).status).toBe(409);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
