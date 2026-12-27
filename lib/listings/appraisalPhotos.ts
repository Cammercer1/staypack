import type { ReportPropertyImageSelection } from "@/lib/reports/editable/reportImageSlots";
import { normalizeReaImageUrl } from "@/lib/scraping/rea/normalizeReaImageUrl";
import type { FinalReportJson, Listing, ParsedListing } from "@/lib/types";
import { MAX_REPORT_IMAGES } from "@/lib/reports/constants";
import { MAX_LANDING_IMAGES } from "./collateralImageLimits";
import { groupListingPhotos } from "./photoGroups";
import type { LookupMedia } from "./propertyLookupTypes";
import { isPropertyPhoto, resolveCollateralImageSelection } from "./collateralImages";
import { getMetaKeyForUrl, resolveListingImageRole } from "./listingImageMeta";

/** Private review fields only. Never persist these on the shared listing. */
export type ReviewedProperty = Listing & { photoReviewToken?: string; importedSelection?: string[] };

type PhotoSource = Pick<Listing, "listing_image_meta"> & {
  scraped_listing_json: { images: string[]; propertyLookup?: { media: LookupMedia[] } } | null;
};
type PhotoLibrary = PhotoSource & Partial<Pick<Listing, "uploaded_image_urls" | "selected_image_urls" | "hero_image_url">>;
const photoKey = (url: string) => getMetaKeyForUrl(normalizeReaImageUrl(url));

/** Apply the appraisal's classifications even when the saved property predates detection. */
export function appraisalPhotoFilter(listing: PhotoSource, parsed = listing.scraped_listing_json) {
  const plans = new Set<string>();
  for (const source of [listing.scraped_listing_json, parsed]) {
    for (const item of source?.propertyLookup?.media ?? []) {
      if (item.role === "floor_plan") plans.add(photoKey(item.url));
    }
  }
  return (url: string) => isPropertyPhoto(url) &&
    !plans.has(photoKey(url)) &&
    resolveListingImageRole(listing.listing_image_meta, url) !== "floor_plan";
}

/** Use the dated lookup as the source of truth. Older properties may only
 * have a flat image list. Never fill gaps in one campaign with another. */
export function appraisalPhotoGallery(listing: PhotoLibrary) {
  const photo = appraisalPhotoFilter(listing);
  const parsed = listing.scraped_listing_json;
  const media = parsed?.propertyLookup?.media ?? [];
  const pool: LookupMedia[] = media.length ? media : (parsed?.images ?? []).map(url => ({
    url, role: "photo", current: false,
  }));
  const valid = (url: string) => (/^\/(?!\/)/.test(url) || (/^https?:\/\//i.test(url) && URL.canParse(url))) && photo(url);
  const seen = new Set<string>();
  const unique = (item: LookupMedia) => {
    const key = photoKey(item.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  // Group before deduplication so a resized copy from an older sale cannot
  // displace a current photo. Keep the listing's original order within a set.
  const grouped = groupListingPhotos(pool.filter(item => item.role === "photo" && valid(item.url)));
  const latest = grouped.latest.filter(unique);
  const older = grouped.older.filter(unique);
  const additional = [...(listing.uploaded_image_urls ?? []), ...(listing.selected_image_urls ?? []), listing.hero_image_url]
    .filter((url): url is string => !!url && valid(url))
    .map((url): LookupMedia => ({ url, role: "photo", current: true })).filter(unique);
  return {
    ...groupListingPhotos(latest.length ? [...latest, ...older] : additional),
    additional: latest.length ? additional : [],
  };
}

/** Run once when entering a new appraisal. An explicit choice (including
 * clearing the gallery) must survive later renders, edits and preparation. */
export function withAppraisalPhotoDefaults(listing: Listing, freshLookup = false): Listing {
  const { latest, older, additional } = appraisalPhotoGallery(listing);
  const items = [...latest, ...older, ...additional];
  const byKey = new Map(items.map(item => [photoKey(item.url), item.url]));
  const match = (url: string) => byKey.get(photoKey(url));
  const selected = freshLookup ? [] : [...new Set((listing.selected_image_urls ?? []).map(match).filter((url): url is string => !!url))];
  const hero = !freshLookup && listing.hero_image_url ? match(listing.hero_image_url) : undefined;
  if (!selected.length) {
    const source = hero && !latest.some(item => item.url === hero) ? [] : latest;
    if (hero) selected.push(hero);
    for (const item of source) {
      if (selected.length === MAX_REPORT_IMAGES) break;
      if (item.url !== hero) selected.push(item.url);
    }
  } else if (hero && !selected.includes(hero)) selected.unshift(hero);
  const gallery = selected.slice(0, MAX_LANDING_IMAGES);
  if (hero && !gallery.includes(hero)) gallery[MAX_LANDING_IMAGES - 1] = hero;
  return { ...listing, hero_image_url: hero ?? gallery[0] ?? null, selected_image_urls: gallery };
}

/** Repair a missing cover on an older private preview without mutating its
 * saved report or any previously published proposal snapshot. */
export function withAppraisalDocumentPhotos(document: FinalReportJson, listing: Listing): FinalReportJson {
  if (document.property.hero_image_url) return document;
  const existing = document.property.selected_image_urls;
  const images = withAppraisalPhotoDefaults(existing.length
    ? { ...listing, hero_image_url: null, selected_image_urls: existing } : listing);
  if (!images.hero_image_url) return document;
  return { ...document, property: { ...document.property,
    hero_image_url: normalizeReaImageUrl(images.hero_image_url),
    selected_image_urls: (images.selected_image_urls ?? []).map(normalizeReaImageUrl),
  } };
}

export function appraisalPhotos(
  listing: Listing, parsed: ParsedListing | null, channel: "sales_appraisal" | "str_report",
  override?: ReportPropertyImageSelection,
): ReportPropertyImageSelection {
  const images = override ?? resolveCollateralImageSelection(listing, channel);
  const photo = appraisalPhotoFilter(listing, parsed);
  // An empty review selection is intentional. Legacy imports without a
  // reviewed gallery may still need the parsed image fallback.
  const fallback = !override && !listing.scraped_listing_json?.propertyLookup;
  const urls = fallback && !images.selected_image_urls.length ? parsed?.images : images.selected_image_urls;
  const selected = (urls ?? []).filter(photo).map(normalizeReaImageUrl);
  const hero = images.hero_image_url;
  return {
    hero_image_url: hero && photo(hero) ? normalizeReaImageUrl(hero) : (hero || fallback) ? selected[0] ?? "" : "",
    selected_image_urls: selected,
  };
}
