import "server-only";
import { decode } from "jpeg-js";
import type { Listing } from "@/lib/types";
import { appraisalMediaKey, listingAsset } from "./appraisalMediaKey";
import { looksLikeFloorPlan } from "./floorPlanPixels";
import { getMetaKeyForUrl, resolveListingImageRole } from "./listingImageMeta";
import { orderedFloorPlans } from "./photoGroups";
import { planFingerprint, samePlan } from "./planFingerprint";
import { looksLikePromotionalGraphic } from "./promotionalGraphic";
import type { LookupMedia } from "./propertyLookupTypes";

type Asset = NonNullable<ReturnType<typeof listingAsset>>;
type Inspection = { role: LookupMedia["role"]; fingerprint?: string };
export type MediaInspections = Map<string, Inspection>;
type Candidate = { key: string; asset: Asset; plan: boolean; date?: string };

async function thumbnail(asset: Asset, signal: AbortSignal) {
  const options = { redirect: "manual", signal, headers: { Accept: "image/jpeg" } } as const;
  if (asset.source === "rea") {
    return fetch("https://i3.au.reastatic.net/360x360-fit,format=jpeg/" + asset.id + "/image." + asset.extension, options);
  }
  const response = await fetch("https://bucket-api.domain.com.au/v1/bucket/image/" + asset.id + "/360x360", options);
  if (response.status !== 307 && response.status !== 302) return response;
  await response.body?.cancel();
  // The resize service selects a rendition on its CDN. Only accept the same
  // asset there and reconstruct the URL. No arbitrary redirects or queries.
  const location = response.headers.get("location") ?? "";
  const prefix = "https://b.domainstatic.com.au/" + asset.id.replace(/^w\d+-h\d+-/, "");
  if (!location.startsWith(prefix)) return;
  const size = location.slice(prefix.length);
  if (size && !/^-w\d{1,4}-h\d{1,4}$/.test(size)) return;
  return fetch(prefix + size, options);
}

const maxBytes = 192 * 1024;
async function inspect({ asset, plan }: Candidate, signal: AbortSignal): Promise<Inspection | undefined> {
  const response = await thumbnail(asset, signal);
  if (!response?.body) return;
  const reader = response.body.getReader();
  try {
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/jpeg") ||
        Number(response.headers.get("content-length")) > maxBytes) return;
    const bytes = new Uint8Array(maxBytes);
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > maxBytes) return;
      bytes.set(value, size);
      size += value.length;
    }
    signal.throwIfAborted();
    const sample = decode(bytes.subarray(0, size), {
      useTArray: true, maxResolutionInMP: 0.2, maxMemoryUsageInMB: 8, tolerantDecoding: false,
    });
    if (plan || looksLikeFloorPlan(sample)) return { role: "floor_plan", fingerprint: planFingerprint(sample) };
    return { role: looksLikePromotionalGraphic(sample) ? "promotional" : "photo" };
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// Prefer known drawings, both ends of unlabelled galleries, and the lead
// image of each dated campaign. Never infer the image type from its position.
function priorities(candidates: Candidate[]) {
  const plans = candidates.filter(c => c.plan);
  const photos = candidates.filter(c => !c.plan);
  if (!photos.length && plans.length < 2) return [];
  const byDate = new Map<string, Candidate>();
  for (const item of photos) {
    if (item.date && !byDate.has(item.date)) byDate.set(item.date, item);
  }
  return [...new Set([...plans, ...photos.slice(-5).reverse(), ...photos.slice(0, 5),
    ...byDate.values(), ...photos])].slice(0, 40);
}

function markDuplicates(media: LookupMedia[], results: Map<string, Inspection>) {
  const seen = new Set<string>();
  const fingerprints: string[] = [];
  const duplicates = new Set<LookupMedia>();
  for (const item of orderedFloorPlans(media)) {
    const key = appraisalMediaKey(item.url);
    const fingerprint = results.get(key)?.fingerprint;
    if (seen.has(key) || (fingerprint && fingerprints.some(other => samePlan(fingerprint, other)))) {
      duplicates.add(item);
    } else {
      seen.add(key);
      if (fingerprint) fingerprints.push(fingerprint);
    }
  }
  // Keep the original URLs classified so a flat library or old cover cannot
  // put a hidden drawing back in the photo picker.
  return media.map(item => duplicates.has(item) ? { ...item, duplicatePlan: true as const } : item);
}

/** Only classify an appraisal copy. Share decoded results within one saved
 * property review, never across agencies or through the signed browser payload. */
export async function detectFloorPlans(listing: Listing, results: MediaInspections = new Map()): Promise<Listing> {
  const scraped = listing.scraped_listing_json;
  const lookup = scraped?.propertyLookup;
  if (!scraped || !lookup?.media.length) return listing;

  const roles = new Map<string, LookupMedia["role"]>();
  const candidates = new Map<string, Candidate>();
  for (const item of lookup.media) {
    const key = appraisalMediaKey(item.url);
    if (item.role === "floor_plan" || resolveListingImageRole(listing.listing_image_meta, item.url) === "floor_plan") {
      roles.set(key, "floor_plan");
    } else if (item.role === "promotional" && !roles.has(key)) roles.set(key, item.role);
  }
  for (const item of lookup.media) {
    const key = appraisalMediaKey(item.url);
    const plan = roles.get(key) === "floor_plan";
    if (item.duplicatePlan || (!plan && (item.planCheck || roles.has(key)))) continue;
    const asset = listingAsset(item.url);
    if (asset) candidates.set(key, { key, asset, plan, date: item.date });
  }
  const queue = priorities([...candidates.values()]).filter(c => !results.has(c.key));
  if (queue.length) {
    const signal = AbortSignal.timeout(2500);
    async function next() {
      while (!signal.aborted && queue.length) {
        const candidate = queue.shift()!;
        const result = await inspect(candidate, signal).catch(() => undefined);
        if (result) results.set(candidate.key, result);
      }
    }
    await Promise.all(Array.from({ length: Math.min(queue.length, 5) }, next));
  }
  for (const key of candidates.keys()) {
    const result = results.get(key);
    if (result && !roles.has(key)) roles.set(key, result.role);
  }
  if (!roles.size) return listing;

  const meta = { ...listing.listing_image_meta };
  const classified = lookup.media.map(item => {
    const key = appraisalMediaKey(item.url);
    const role = roles.get(key);
    if (!role || item.role === "floor_plan") return item;
    if (role === "floor_plan") meta[getMetaKeyForUrl(item.url)] = { role, label: "Floor plan" };
    return { ...item, role, planCheck: role !== "promotional" && results.has(key) ? role : item.planCheck };
  });
  const media = markDuplicates(classified, results);
  const photo = (url: string) => (roles.get(appraisalMediaKey(url)) ?? "photo") === "photo";
  const selected = listing.selected_image_urls?.filter(photo) ?? listing.selected_image_urls;
  const hero = listing.hero_image_url;
  return {
    ...listing,
    selected_image_urls: selected,
    hero_image_url: hero && !photo(hero) ? selected?.[0] ?? null : hero,
    listing_image_meta: meta,
    scraped_listing_json: { ...scraped, propertyLookup: { ...lookup, media } },
  };
}
