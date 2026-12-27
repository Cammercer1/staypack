import { encode } from "jpeg-js";
import { afterEach, expect, it, vi } from "vitest";
import { availableProposalPhotos } from "@/lib/digital-proposals/photos";
import { createProposalFixture } from "@/lib/digital-proposals/fixtures";
import { parsedListingSchema } from "@/lib/validation/schemas";
import { appraisalPhotos, appraisalPhotoGallery } from "./appraisalPhotos";
import { detectFloorPlans } from "./detectFloorPlans";
import { createEmptyListingDraft } from "./emptyListingDraft";
import { looksLikeFloorPlan } from "./floorPlanPixels";
import { getMetaKeyForUrl } from "./listingImageMeta";
import { groupFloorPlans, groupListingPhotos } from "./photoGroups";
import { reviewSavedAppraisalPhotos, confirmedAppraisalPhotos } from "./savedAppraisalPhotos";

const url = (letter: string) => "https://i2.au.reastatic.net/1200x900-fit,format=webp/" + letter.repeat(64) + "/image.jpg";
const plan = url("a"), house = url("b");
function draft(images = [plan, house]) {
  return createEmptyListingDraft({
    hero_image_url: images[0], selected_image_urls: images,
    scraped_listing_json: {
      images, warnings: [], agents: [], confidence: "high",
      propertyLookup: { source: "url", matchedAt: "2026-12-23",
        media: images.map(url => ({ url, current: true, role: "photo" })) },
    },
  });
}

function sample(style: "plan" | "blinds" | "wall" | "room" | "blank", width = 200, height = 300, paper = 246) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside = x >= 30 && y >= 30 && x <= width - 30 && y <= height - 30;
      const ink = inside && (style === "plan" ? x % 35 < 3 || y % 40 < 3 :
        style === "blinds" ? x % 12 < 3 : style === "wall" ? y < 34 || x < 34 : false);
      const value = ink ? 45 : style === "room" ? 100 + Math.round(x / width * 155) : paper;
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

function jpeg(style: Parameters<typeof sample>[0]) {
  return new Response(new Uint8Array(encode(sample(style), 80).data), { headers: { "content-type": "image/jpeg" } });
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("carries a newly identified plan through confirmation without rescanning a recent saved home", async () => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only");
  const fetcher = vi.fn(async () => jpeg("plan"));
  vi.stubGlobal("fetch", fetcher);
  const original = draft([plan]);
  Object.assign(original.scraped_listing_json!.propertyLookup!, {
    source: "domain", matchedAt: new Date().toISOString(), advertisedSalePrice: null,
  });
  const review = await reviewSavedAppraisalPhotos(original, { includeProfile: true });
  expect(review.photoReviewToken).toBeTruthy();
  expect(review.hero_image_url).toBeNull();
  const checked = await confirmedAppraisalPhotos(original, review.photoReviewToken, { includeProfile: true });
  expect(checked.scraped_listing_json?.propertyLookup?.media[0].role).toBe("floor_plan");
  expect(checked.strProfileAttemptedAt).toBeUndefined();
  expect(original.scraped_listing_json?.propertyLookup?.media[0].role).toBe("photo");
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each(["wall", "blinds", "room", "blank"] as const)("keeps a bright %s in the photo gallery", style => {
  expect(looksLikeFloorPlan(sample(style))).toBe(false);
});
it.each([[200, 300, 255], [300, 200, 235], [256, 256, 246]])("recognises linework on neutral paper %i x %i", (w, h, paper) => {
  expect(looksLikeFloorPlan(sample("plan", w, h, paper))).toBe(true);
});

it.each(["sales_appraisal", "str_report"] as const)("separates a leading plan in a %s appraisal, including report fallbacks", async channel => {
  const fetcher = vi.fn(async (src: string) => jpeg(src.includes("a".repeat(64)) ? "plan" : "room"));
  vi.stubGlobal("fetch", fetcher);
  const original = draft();
  const listing = await detectFloorPlans(original);
  expect(original.hero_image_url).toBe(plan);
  expect(original.scraped_listing_json?.propertyLookup?.media[0].role).toBe("photo");
  expect(listing.selected_image_urls).toEqual([house]);
  expect(listing.hero_image_url).toBe(house);
  expect(listing.listing_image_meta[getMetaKeyForUrl(plan)]).toMatchObject({ role: "floor_plan" });
  const parsed = parsedListingSchema.parse(listing.scraped_listing_json);
  expect(parsed.images).toEqual([plan, house]);
  expect(parsed.propertyLookup?.media[0]).toMatchObject({ role: "floor_plan", planCheck: "floor_plan" });
  expect(groupListingPhotos(parsed.propertyLookup?.media).latest.map(item => item.url)).toEqual([house]);
  const stale = { selected_image_urls: [plan, house], hero_image_url: plan };
  const clean = { selected_image_urls: [house], hero_image_url: house };
  expect(appraisalPhotos(listing, listing.scraped_listing_json!, channel, stale)).toEqual(clean);
  expect(appraisalPhotos(listing, listing.scraped_listing_json!, channel)).toEqual(clean);
  const data = createProposalFixture();
  data.property.heroImageUrl = plan;
  data.property.gallery = [plan, house];
  expect(availableProposalPhotos(original, data, listing)).toEqual([house]);
  await detectFloorPlans(listing);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("checks the middle of the gallery without selecting historical photos or rescanning an override", async () => {
  const listing = draft([house, plan, url("c")]);
  listing.hero_image_url = null;
  listing.selected_image_urls = [];
  const media = listing.scraped_listing_json!.propertyLookup!.media;
  media.forEach(item => { item.current = false; item.fromSale = true; });
  media[0].planCheck = "photo";
  media[2].role = "floor_plan";
  const fetcher = vi.fn(async () => jpeg("plan"));
  vi.stubGlobal("fetch", fetcher);
  const result = await detectFloorPlans(listing);
  // Compare the supplied plan with the newly detected one, leaving the manual photo alone.
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).not.toHaveBeenCalledWith(expect.stringContaining("b".repeat(64)), expect.anything());
  expect(groupFloorPlans(result.scraped_listing_json!.propertyLookup!.media).remaining).toHaveLength(0);
  expect(result.scraped_listing_json?.propertyLookup?.media.map(item => item.role)).toEqual(["photo", "floor_plan", "floor_plan"]);
  expect(result).toMatchObject({ selected_image_urls: [], hero_image_url: null });
  expect(appraisalPhotos(result, result.scraped_listing_json!, "sales_appraisal")).toEqual({ selected_image_urls: [], hero_image_url: "" });
});

it("will not fetch unrecognised hosts, paths, credentials or redirects, or forward query strings", async () => {
  const fetcher = vi.fn(async () => new Response(jpeg("plan").body, {
    status: 302, headers: { location: "https://example.org/", "content-type": "image/jpeg" },
  }));
  vi.stubGlobal("fetch", fetcher);
  const listing = draft([plan + "?foo=1", plan.replace("i2.", "someone@i2."), plan.replace(".net/", ".net.other/"),
    plan.replace("https:", "http:"), plan.replace("image.jpg", "other.jpg"), "https://example.org/home.jpg"]);
  expect(await detectFloorPlans(listing)).toEqual(listing);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith("https://i3.au.reastatic.net/360x360-fit,format=jpeg/" + "a".repeat(64) + "/image.jpg",
    expect.objectContaining({ redirect: "manual", signal: expect.any(AbortSignal) }));
});

it("keeps originals on timeout, wrong content, corrupt or oversized data, and still checks the other images", async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(new Response("not an image"))
    .mockResolvedValueOnce(new Response("invalid", { headers: { "content-type": "image/jpeg" } }))
    .mockResolvedValueOnce(new Response(new Uint8Array(200_000), { headers: { "content-type": "image/jpeg" } }))
    .mockResolvedValueOnce(jpeg("plan"));
  vi.stubGlobal("fetch", fetcher);
  const listing = draft([plan, house, url("c"), url("d"), url("e")]);
  const checked = await detectFloorPlans(listing);
  expect(checked.selected_image_urls).toEqual(listing.selected_image_urls?.slice(1));
  expect(checked.scraped_listing_json?.propertyLookup?.media.slice(1)).toEqual(listing.scraped_listing_json?.propertyLookup?.media.slice(1));
});

const assetId = "2012345678_2_1_200111_122751-w1431-h1200";
const profile = "https://rimh2.domainstatic.com.au/abc-xyz_=/fit-in/2040x1440/filters:format(webp):quality(80):no_upscale()/" + assetId;
const resize = "https://bucket-api.domain.com.au/v1/bucket/image/" + assetId + "/360x360";
const cdn = "https://b.domainstatic.com.au/" + assetId + "-w312-h390";
const smaller = "https://b.domainstatic.com.au/" + assetId + "-w272-h340";
const redirect = (location: string) => new Response(null, { status: 307, headers: { location } });

function card() {
  const { data, width, height } = sample("blank");
  for (let y = 35; y < 240; y++) {
    for (let x = 20; x < 180; x++) {
      if (y % 37 < 8 && x % 6 < 2) data.set([15, 65, 50, 255], (y * width + x) * 4);
    }
  }
  return new Response(new Uint8Array(encode({ data, width, height }, 85).data), { headers: { "content-type": "image/jpeg" } });
}

it.each(["sales", "lease", "str"])("keeps just the newer drawing and excludes advertising through %s confirmation", async kind => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "unit-test-only");
  const duplicate = url("c");
  const source = draft([profile, duplicate, plan, house]);
  const lookup = source.scraped_listing_json!.propertyLookup!;
  Object.assign(lookup, { source: "domain", matchedAt: new Date().toISOString(), advertisedSalePrice: null });
  Object.assign(lookup.media[1], { current: false, role: "floor_plan" });
  Object.assign(lookup.media[2], { current: false, date: "2026-04-01", role: "floor_plan" });
  const original = structuredClone(source);
  const fetcher = vi.fn(async (src: string) => {
    if (src === cdn) return new Response(null, { status: 404 });
    if (src === smaller) return card();
    return jpeg(src.includes("b".repeat(64)) ? "room" : "plan");
  });
  vi.stubGlobal("fetch", fetcher);
  const options = { includeProfile: kind === "str" };
  const review = await reviewSavedAppraisalPhotos(source, options);
  expect(review.photoReviewToken).toBeTruthy();
  expect(review.selected_image_urls).toEqual([house]);
  expect(review.hero_image_url).toBe(house);
  const checked = await confirmedAppraisalPhotos(source, review.photoReviewToken, options);
  const media = parsedListingSchema.parse(checked.scraped_listing_json).propertyLookup!.media;
  expect(media[0].role).toBe("promotional");
  expect(media[1]).toMatchObject({ role: "floor_plan", duplicatePlan: true });
  expect(groupFloorPlans(media)).toMatchObject({ first: { url: plan }, remaining: [] });
  expect(groupListingPhotos(media).latest.map(i => i.url)).toEqual([house]);
  expect(appraisalPhotoGallery(checked).additional).toEqual([]);
  const data = createProposalFixture();
  data.property.heroImageUrl = resize;
  data.property.gallery = [duplicate.replace("i2.", "i3."), profile, plan, house];
  expect(availableProposalPhotos(source, data, checked)).toEqual([house]);
  expect(appraisalPhotos(checked, checked.scraped_listing_json, kind === "str" ? "str_report" : "sales_appraisal"))
    .toEqual({ hero_image_url: house, selected_image_urls: [house] });
  expect(source).toEqual(original);
  expect(fetcher).toHaveBeenCalledTimes(5);
});

it("prioritises older campaign leads in a long history without scanning the entire gallery", async () => {
  const images = Array.from({ length: 80 }, (_, i) => profile.replace("2012345678", String(2023456789 + i)));
  images[37] = profile;
  const source = draft(images);
  source.scraped_listing_json!.propertyLookup!.media.forEach((item, i) => {
    item.current = false;
    item.date = i === 37 ? "2020-02-19" : "2026-07-28";
  });
  const fetcher = vi.fn(async (value: string) => value === cdn ? card() : new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  const checked = await detectFloorPlans(source);
  expect(checked.scraped_listing_json?.propertyLookup?.media[37].role).toBe("promotional");
  expect(fetcher).toHaveBeenCalledTimes(40);
});

it("does not follow arbitrary redirects, send private URL components or inspect unrelated hosts", async () => {
  for (const location of [cdn + "?x", cdn + "/a", cdn.replace(assetId, "123456789_other"),
    cdn.replace("b.", "evil."), cdn.replace("https:", "http:")]) {
    const fetcher = vi.fn(async () => redirect(location));
    vi.stubGlobal("fetch", fetcher);
    const original = draft([profile + "?x", profile.replace("rimh2.", "u@rimh2."),
      profile.replace(".au/", ".au.invalid/"), profile.replace(assetId, "../not-an-id")]);
    expect(await detectFloorPlans(original)).toEqual(original);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(cdn, expect.objectContaining({ redirect: "manual" }));
  }
});

it("collapses alternate sizes of one plan without network access and prefers the live version", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const live = plan.replace("i2.", "i3.").replace("1200x900", "720x540");
  const source = draft([plan, live]);
  const media = source.scraped_listing_json!.propertyLookup!.media;
  media[0] = { ...media[0], role: "floor_plan", current: false, date: "2026-01-20" };
  const checked = await detectFloorPlans(source);
  expect(groupFloorPlans(checked.scraped_listing_json!.propertyLookup!.media)).toMatchObject({ first: { url: live }, remaining: [] });
  expect(checked.selected_image_urls).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
});
