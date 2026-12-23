import type { ReportPropertyImageSelection } from "@/lib/reports/editable/reportImageSlots";
import { normalizeReaImageUrl } from "@/lib/scraping/rea/normalizeReaImageUrl";
import type { Listing, ParsedListing } from "@/lib/types";
import { isPropertyPhoto, resolveCollateralImageSelection } from "./collateralImages";
import { getMetaKeyForUrl, resolveListingImageRole } from "./listingImageMeta";

type PhotoSource = Pick<Listing, "scraped_listing_json" | "listing_image_meta">;

/** Apply the appraisal's classifications even when the saved property predates detection. */
export function appraisalPhotoFilter(listing: PhotoSource, parsed = listing.scraped_listing_json) {
  const plans = new Set<string>();
  for (const source of [listing.scraped_listing_json, parsed]) {
    for (const item of source?.propertyLookup?.media ?? []) {
      if (item.role === "floor_plan") plans.add(getMetaKeyForUrl(normalizeReaImageUrl(item.url)));
    }
  }
  return (url: string) => isPropertyPhoto(url) &&
    !plans.has(getMetaKeyForUrl(normalizeReaImageUrl(url))) &&
    resolveListingImageRole(listing.listing_image_meta, url) !== "floor_plan";
}

export function appraisalPhotos(
  listing: Listing, parsed: ParsedListing, channel: "sales_appraisal" | "str_report",
  override?: ReportPropertyImageSelection,
): ReportPropertyImageSelection {
  const images = override ?? resolveCollateralImageSelection(listing, channel);
  const photo = appraisalPhotoFilter(listing, parsed);
  // An empty review selection is intentional. Legacy imports without a
  // reviewed gallery may still need the parsed image fallback.
  const fallback = !override && !listing.scraped_listing_json?.propertyLookup;
  const urls = fallback && !images.selected_image_urls.length ? parsed.images : images.selected_image_urls;
  const selected = (urls ?? []).filter(photo).map(normalizeReaImageUrl);
  const hero = images.hero_image_url;
  return {
    hero_image_url: hero && photo(hero) ? normalizeReaImageUrl(hero) : (hero || fallback) ? selected[0] ?? "" : "",
    selected_image_urls: selected,
  };
}
