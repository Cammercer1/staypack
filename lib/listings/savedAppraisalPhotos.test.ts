import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initialAppraisalInputs } from "@/lib/appraisals/workspaceInputs";
import { createAppraisalSchema } from "@/lib/appraisals/workspaceTypes";
import { lookupDomainProperty, searchDomainProperties } from "@/lib/domain-avm/propertyLookup";
import { createEmptyListingDraft } from "./emptyListingDraft";
import type { LookupMedia } from "./propertyLookupTypes";
import { confirmedAppraisalPhotos, reviewSavedAppraisalPhotos } from "./savedAppraisalPhotos";
import { appraisalPhotoGallery } from "./appraisalPhotos";

vi.mock("@/lib/domain-avm/propertyLookup", () => ({ lookupDomainProperty: vi.fn(), searchDomainProperties: vi.fn() }));
vi.mock("./soldListingPhotos", () => ({ findSoldPhotos: vi.fn() }));

const campaign = (tag: string, date?: string, count = 8): LookupMedia[] => Array.from({ length: count }, (_, i) => ({
  url: `https://img.test/${tag}/${i}.jpg`, current: !date, date, role: "photo",
}));
const recent = campaign("new", "2026-07-28");
const old = campaign("old", "2023-10-03");
const plan: LookupMedia = { ...recent[0], url: "https://img.test/drawing.jpg", role: "floor_plan" };
const property = (media: LookupMedia[], source: "domain" | "url" = "domain") => createEmptyListingDraft({
  id: "test", agency_id: "agency", property_address: "907/2-10 Greenslopes Street",
  suburb: "Cairns North", state: "QLD", postcode: "4870", bedrooms: 2,
  scraped_listing_json: { images: media.map(p => p.url), warnings: [], confidence: "high", agents: [],
    propertyLookup: { source, matchedAt: "2025-03-20", media, profileSlug: "subject" } },
});

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only");
  vi.useFakeTimers().setSystemTime(new Date("2026-12-23T01:00:00Z"));
  vi.mocked(lookupDomainProperty).mockResolvedValue({ ...property([...recent, plan, ...old]), bedrooms: 9 });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

it.each(["sales", "lease"] as const)("shows the newest verified %s set and carries only that review into a private draft", async kind => {
  const source = property(old);
  const copy = structuredClone(source);
  const review = await reviewSavedAppraisalPhotos(source);
  expect(review.hero_image_url).toBe(recent[0].url);
  expect(review.selected_image_urls).toEqual(recent.slice(0, 5).map(item => item.url));
  expect(appraisalPhotoGallery(review).older).toEqual(old);
  expect(review.bedrooms).toBe(2);
  const { photos } = createAppraisalSchema.parse({ kind,
    listing_id: "ee6f8eca-ffe0-4ddb-8dea-df6b8608a553", request_id: "a555bfe2-d14e-49d7-bf43-d37a1814c560",
    recipient: { mode: "general", name: "", phone: "", email: "" },
    photos: { cover: review.hero_image_url, selected: review.selected_image_urls, reviewToken: review.photoReviewToken },
  });
  const checked = await confirmedAppraisalPhotos(source, photos?.reviewToken);
  const inputs = initialAppraisalInputs(checked, photos);
  expect(inputs.listing.hero_image_url).toBe(recent[0].url);
  expect(inputs.listing).not.toHaveProperty("photoReviewToken");
  expect(lookupDomainProperty).toHaveBeenCalledTimes(1);
  expect(() => initialAppraisalInputs(checked, { cover: plan.url, selected: [plan.url] })).toThrow(/changed/);
  expect(() => initialAppraisalInputs(checked, { cover: "/foreign", selected: ["/foreign"] })).toThrow(/changed/);
  expect(initialAppraisalInputs(checked, { cover: null, selected: [] }).photosCleared).toBe(true);
  expect(source).toEqual(copy);
});

it("rejects changed, cross-property, cross-agency, outdated and expired reviews", async () => {
  const source = property(old);
  const token = (await reviewSavedAppraisalPhotos(source)).photoReviewToken!;
  await expect(confirmedAppraisalPhotos(source, token + "x")).rejects.toThrow(/expired/);
  for (const patch of [{ agency_id: "other" }, { id: "other" }, { updated_at: "later" }]) {
    await expect(confirmedAppraisalPhotos({ ...source, ...patch }, token)).rejects.toThrow(/expired/);
  }
  vi.advanceTimersByTime(3600001);
  await expect(confirmedAppraisalPhotos(source, token)).rejects.toThrow(/expired/);
});

it("preserves the saved library on a wrong unit, an older profile, a timeout or a recently verified address", async () => {
  const saved = property(old);
  vi.mocked(lookupDomainProperty)
    .mockResolvedValueOnce({ ...property(recent), property_address: "90/2-10 Greenslopes Street" })
    .mockResolvedValueOnce(property(campaign("older", "2021-04-05")))
    .mockRejectedValueOnce(new Error("timeout"));
  for (let i = 0; i < 3; i++) {
    const reviewed = await reviewSavedAppraisalPhotos(saved);
    expect(reviewed.hero_image_url).toBe(old[0].url);
    expect(reviewed.photoReviewToken).toBeUndefined();
  }
  saved.scraped_listing_json!.propertyLookup!.matchedAt = new Date().toISOString();
  await reviewSavedAppraisalPhotos(saved);
  expect(lookupDomainProperty).toHaveBeenCalledTimes(3);
  expect(searchDomainProperties).not.toHaveBeenCalled();
});

it.each([17, 26])("recognises a legacy %i-photo import and keeps the saved set accessible", async count => {
  const imported = campaign("import", undefined, count);
  const selected = imported.slice(0, 25).map(item => item.url);
  const source = { ...property(imported, "url"), selected_image_urls: selected, hero_image_url: selected[0] };
  const reviewed = await reviewSavedAppraisalPhotos(source);
  expect(reviewed.selected_image_urls).toEqual(recent.slice(0, 5).map(item => item.url));
  expect(reviewed.importedSelection).toEqual(selected);
  vi.mocked(lookupDomainProperty).mockRejectedValueOnce(new Error("unavailable"));
  expect((await reviewSavedAppraisalPhotos(source)).selected_image_urls).toEqual(selected.slice(0, 5));
  expect(source.selected_image_urls).toHaveLength(Math.min(count, 25));
});

it("keeps a different cover, subset, reordered selection and uploaded photo intact", async () => {
  const imported = campaign("import");
  const urls = imported.map(item => item.url);
  const upload = "https://img.test/upload.jpg";
  for (const patch of [
    { hero_image_url: urls[1] }, { selected_image_urls: urls.slice(0, -1) },
    { selected_image_urls: [urls[0], ...urls.slice(1).reverse()] },
    { hero_image_url: upload, selected_image_urls: [upload, ...urls], uploaded_image_urls: [upload] },
  ]) {
    const source = { ...property(imported, "url"), selected_image_urls: urls, hero_image_url: urls[0], ...patch };
    const result = await reviewSavedAppraisalPhotos(source);
    expect(result.hero_image_url).toEqual(source.hero_image_url);
    expect(result.selected_image_urls).toEqual(source.selected_image_urls);
    expect(result.importedSelection).toBeUndefined();
  }
});
