import "server-only";
import { decode } from "jpeg-js";
import type { Listing } from "@/lib/types";
import { looksLikeFloorPlan } from "./floorPlanPixels";
import { getMetaKeyForUrl, resolveListingImageRole } from "./listingImageMeta";
import type { LookupMedia } from "./propertyLookupTypes";

// Only request a small rendition of a known public listing asset. Never
// forward the supplied host, query, credentials, redirects or image size.
function thumbnail(value: string) {
  const match = value.match(/^https:\/\/i\d+\.au\.reastatic\.net\/(?:[^/?#]+\/)?([a-f0-9]{64})\/image\.(jpe?g|gif|png|webp)(?:[?#].*)?$/i);
  return match && "https://i3.au.reastatic.net/360x360-fit,format=jpeg/" + match[1] + "/image." + match[2];
}

const maxBytes = 192 * 1024;
async function inspect(url: string, signal: AbortSignal) {
  // Workers reject redirect: "error" before sending the request. Never follow
  // redirects, and reject any 3xx via response.ok before reading the body.
  const response = await fetch(url, { redirect: "manual", signal, headers: { Accept: "image/jpeg" } });
  if (!response.body) return;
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
    return looksLikeFloorPlan(sample) ? "floor_plan" : "photo";
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** Classify an appraisal copy. Never rewrite the saved property or its original image pool. */
export async function detectFloorPlans(listing: Listing): Promise<Listing> {
  const scraped = listing.scraped_listing_json;
  const lookup = scraped?.propertyLookup;
  if (!scraped || !lookup?.media.length) return listing;

  const results = new Map<string, LookupMedia["role"]>();
  const candidates = new Map<string, string>();
  for (const item of lookup.media) {
    const key = getMetaKeyForUrl(item.url);
    if (item.role === "floor_plan" || resolveListingImageRole(listing.listing_image_meta, item.url) === "floor_plan") {
      results.set(key, "floor_plan");
    } else if (!item.planCheck) {
      const url = thumbnail(item.url);
      if (url) candidates.set(key, url);
    }
  }
  // Prioritise both ends of long galleries without inferring a role from
  // position. Slow or unsupported images retain their original classification.
  const entries = [...candidates].filter(([key]) => !results.has(key));
  const queue = [...entries.slice(-5).reverse(), ...entries.slice(0, -5)].slice(0, 40);
  if (queue.length) {
    const signal = AbortSignal.timeout(2500);
    async function next() {
      while (!signal.aborted && queue.length) {
        const [key, url] = queue.shift()!;
        const role = await inspect(url, signal).catch(() => undefined);
        if (role) results.set(key, role);
      }
    }
    await Promise.all(Array.from({ length: Math.min(queue.length, 5) }, next));
  }
  if (!results.size) return listing;

  const meta = { ...listing.listing_image_meta };
  const media = lookup.media.map(item => {
    const key = getMetaKeyForUrl(item.url);
    const role = results.get(key);
    if (!role || item.role === "floor_plan") return item;
    if (role === "floor_plan") meta[key] = { role, label: "Floor plan" };
    return { ...item, role, planCheck: candidates.has(key) ? role : item.planCheck };
  });
  const photo = (url: string) => results.get(getMetaKeyForUrl(url)) !== "floor_plan";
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
