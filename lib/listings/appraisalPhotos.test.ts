import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { appraisalListing, initialAppraisalInputs } from "@/lib/appraisals/workspaceInputs";
import { createAppraisalSchema } from "@/lib/appraisals/workspaceTypes";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import { buildProposalPdfReport } from "@/lib/digital-proposals/pdfReport";
import { proposalPhotoHistory } from "@/lib/digital-proposals/photos";
import { appraisalPhotoGallery, withAppraisalDocumentPhotos, withAppraisalPhotoDefaults } from "./appraisalPhotos";
import { createEmptyListingDraft } from "./emptyListingDraft";
import { getMetaKeyForUrl } from "./listingImageMeta";
import type { LookupMedia } from "./propertyLookupTypes";

const photo = (id: string, date?: string, current = false): LookupMedia =>
  ({ role: "photo", url: "https://property.test/" + id + ".jpg", current, date });
const old = Array.from({ length: 35 }, (_, i) => photo("old-" + i, "2024-09-11"));
const recent = Array.from({ length: 11 }, (_, i) => photo("new-" + i, "2026-09-11"));
const plan = { ...photo("drawing", "2026-12-01"), role: "floor_plan" as const };
const listing = (media: LookupMedia[]) => createEmptyListingDraft({
  scraped_listing_json: { confidence: "high", images: media.map(m => m.url), agents: [], warnings: [],
    propertyLookup: { source: "domain", matchedAt: "2026-12-20", media } },
});
const expected = recent.slice(0, 5).map(item => item.url);

it("chooses the first five of the 11 newest photos, excluding all 35 older photos and a newer drawing", () => {
  const source = listing([...old, plan, ...recent]);
  const before = structuredClone(source);
  const inputs = initialAppraisalInputs(source);
  expect(inputs.listing).toMatchObject({ hero_image_url: expected[0], selected_image_urls: expected });
  expect(source).toEqual(before);
  const history = proposalPhotoHistory(source);
  expect(history[old[0].url].older).toBe(true);
  expect(history[expected[0]]).toEqual({ date: "2026-09-11", older: false });
  expect(history[plan.url]).toBeUndefined();
});

it("prefers a current listing and never pads a small gallery with older photos", () => {
  const current = photo("current", undefined, true);
  expect(withAppraisalPhotoDefaults(listing([...recent, current])).selected_image_urls).toEqual([current.url]);
  expect(withAppraisalPhotoDefaults(listing([...old, recent[0]])).selected_image_urls).toEqual([expected[0]]);
  const imported = listing(recent.map(item => ({ ...item, current: true })));
  imported.selected_image_urls = recent.map(item => item.url);
  expect(withAppraisalPhotoDefaults(imported, true).selected_image_urls).toEqual(expected);
});

it("preserves an agent's gallery and cover and repairs a missing cover without replacing a selection", () => {
  const selected = [old[0].url, expected[3]];
  const source = { ...listing([...old, ...recent]), selected_image_urls: selected };
  expect(withAppraisalPhotoDefaults(source)).toMatchObject({ hero_image_url: selected[0], selected_image_urls: selected });
  expect(withAppraisalPhotoDefaults({ ...source, hero_image_url: selected[1] })).toMatchObject({
    hero_image_url: selected[1], selected_image_urls: selected,
  });
  expect(initialAppraisalInputs(source, { cover: expected[1], selected: [expected[1]] }).listing.hero_image_url).toBe(expected[1]);
  expect(source.selected_image_urls).toEqual(selected);
});

it("excludes recognised plans, video thumbnails, broken URL schemes and resized copies", () => {
  const source = listing([plan, { ...plan, role: "photo" }, { ...recent[1], url: "javascript:void(0)" }, { ...recent[2], url: "https://" },
    { ...recent[2], url: "https://img.youtube.com/vi/x.jpg" }, recent[0], { ...recent[0], url: expected[0] + "?size=small" }, recent[3]]);
  source.listing_image_meta = { [getMetaKeyForUrl(expected[3])]: { role: "floor_plan" } };
  expect(appraisalPhotoGallery(source).latest).toEqual([recent[0]]);
  expect(withAppraisalPhotoDefaults(listing([plan]))).toMatchObject({ hero_image_url: null, selected_image_urls: [] });
  expect(withAppraisalPhotoDefaults({ ...listing([plan]), uploaded_image_urls: [expected[2]] }).hero_image_url).toBe(expected[2]);
});

it("retains the chosen cover within the limit on a large legacy selection", () => {
  const last = old.at(-1)!.url;
  const source = { ...listing(old), selected_image_urls: old.map(item => item.url), hero_image_url: last };
  const defaults = withAppraisalPhotoDefaults(source);
  expect(defaults.selected_image_urls).toHaveLength(25);
  expect(defaults.selected_image_urls).toContain(last);
  expect(defaults.hero_image_url).toBe(last);
});

it("does not accept drawings, foreign photos, duplicates or a cover outside the selection", () => {
  const source = listing([plan, recent[0]]);
  for (const url of [plan.url, expected[2]]) {
    expect(() => initialAppraisalInputs(source, { cover: url, selected: [url] })).toThrow(/available property photos changed/);
  }
  const schema = createAppraisalSchema.shape.photos;
  expect(schema.safeParse({ cover: expected[0], selected: [expected[1]] }).success).toBe(false);
  expect(schema.safeParse({ cover: expected[0], selected: [expected[0], expected[0]] }).success).toBe(false);
  expect(schema.safeParse({ cover: old[0].url, selected: old.map(item => item.url) }).success).toBe(false);
});

it.each(["sales", "lease"] as const)("repairs a blank private %s document and PDF while preserving a deliberate clear", kind => {
  const f = createLintRegressionFixtures();
  const source = listing([...old, ...recent]);
  const report = structuredClone(f[kind].final_report_json!);
  report.property.hero_image_url = "";
  report.property.selected_image_urls = [];
  const repaired = withAppraisalDocumentPhotos(report, source);
  expect(proposalFromAppraisalReport(repaired, kind).property).toMatchObject({ heroImageUrl: expected[0], gallery: expected });
  expect(buildProposalPdfReport(repaired)?.property).toMatchObject({ hero_image_url: expected[0], selected_image_urls: expected });
  expect(report.property.hero_image_url).toBe("");
  const appraisal = { ...f.appraisal, kind, input_revision: 1, document_json: report, document_revision: 1,
    inputs_json: initialAppraisalInputs(source, { cover: null, selected: [] }) };
  expect(appraisalListing(source, appraisal)).toMatchObject({ hero_image_url: null, selected_image_urls: [] });
  expect(appraisalListing(source, { ...appraisal, inputs_json: null }).hero_image_url).toBe(expected[0]);
});
