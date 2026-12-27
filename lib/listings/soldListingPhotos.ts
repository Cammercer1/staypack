import type { ApifyReaListingRecord } from "@/lib/apify/types";
import { evidenceFamily } from "@/lib/appraisals/comparableEvidence";
import { hasRapidApiReaConfig, scrapeRapidApiReaSearchUrls } from "@/lib/rapidapi/client";
import { parseListingPremiumSignals } from "@/lib/rental/parseListingPremiumSignals";
import { buildSaleDiscoverAttemptsForChannel, MAX_SALE_PRIMARY_BATCH_URLS } from "@/lib/sales/buildSaleDiscoverAttempts";
import { soldCompCutoff } from "@/lib/sales/saleCompFreshness";
import { normalizeReaImageUrls } from "@/lib/scraping/rea/normalizeReaImageUrl";
import type { ParsedListing } from "@/lib/types";
import { apartmentNumber, streetOnly } from "./addressSearch";
import { dedupeImageUrls } from "./dedupeImageUrls";
import { isFloorPlanUrlHeuristic } from "./listingImageMeta";
import { normalizeAuUnitAddress, propertyIdentity, sameProperty } from "./propertyIdentity";
import type { LookupMedia } from "./propertyLookupTypes";

function isListingImage(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      url.hostname.endsWith(".reastatic.net");
  } catch {
    return false;
  }
}

// Never rank nearby homes as substitutes or combine two campaigns' galleries.
function matchingPhotos(subject: ParsedListing, records: ApifyReaListingRecord[]): LookupMedia[] {
  const target = { ...subject, property_address: subject.address };
  const now = new Date();
  const oldest = soldCompCutoff(now, 24).toISOString().slice(0, 10);
  const newest = now.toISOString().slice(0, 10);
  const matches = records.filter(row =>
    row.source === "rapidapi_rea" && row.country === "AU" && row.channel === "sold" &&
    row.listingId && row.address && row.suburb?.trim() && row.state?.trim() && row.postcode?.trim() &&
    row.soldDate && /^\d{4}-\d{2}-\d{2}$/.test(row.soldDate) &&
    row.soldDate >= oldest && row.soldDate <= newest &&
    !streetOnly(normalizeAuUnitAddress(row.address), row.suburb).includes(",") &&
    sameProperty(target, { ...row, property_address: row.address }),
  ).sort((a, b) => b.soldDate!.localeCompare(a.soldDate!));
  const sale = matches[0];
  if (!sale || matches.some(row => row.soldDate === sale.soldDate && row.listingId !== sale.listingId)) return [];
  if (evidenceFamily(subject.propertyType) !== evidenceFamily(sale.propertyType)) return [];
  if (subject.bedrooms != null && sale.bedrooms !== subject.bedrooms) return [];
  if (subject.bathrooms != null && sale.bathrooms !== subject.bathrooms) return [];

  return dedupeImageUrls(normalizeReaImageUrls(sale.images ?? []))
    .filter(isListingImage)
    .map(url => ({ url, role: isFloorPlanUrlHeuristic(url) ? "floor_plan" : "photo",
      current: false, fromSale: true, date: sale.soldDate! }));
}

/** Called only after an authenticated address selection with missing or stale historical photos. */
export async function findSoldPhotos(subject: ParsedListing, signal?: AbortSignal): Promise<LookupMedia[]> {
  const deadline = (ms: number) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
  const { address, suburb, state, postcode } = propertyIdentity({ ...subject, property_address: subject.address });
  const street = address.match(/^(?:[a-z]?\d+[a-z]?\/)?\d+[a-z]?(?:-\d+[a-z]?)?\s+(.+)$/)?.[1];
  if (!street || !suburb || !/^(nsw|vic|act|qld|nt|wa|tas|sa)$/.test(state) || !/^\d{4}$/.test(postcode)) return [];
  const family = evidenceFamily(subject.propertyType);
  if (family === "other" || (family === "unit" && !apartmentNumber(address))) return [];

  try {
    // Reuse the full sales batch or an earlier single filtered search. Never
    // run the entire discovery ladder just to find historical photos.
    let filteredUrl: string | undefined;
    if (subject.bedrooms) {
      const attempts = buildSaleDiscoverAttemptsForChannel(subject, parseListingPremiumSignals(subject), "sold");
      const searchUrls = attempts.slice(0, MAX_SALE_PRIMARY_BATCH_URLS).map(attempt => attempt.searchUrl);
      let cached = await scrapeRapidApiReaSearchUrls({ searchUrls, cacheOnly: true });
      if (!cached.length && searchUrls.length > 1) {
        cached = await scrapeRapidApiReaSearchUrls({ searchUrls: [searchUrls[0]], cacheOnly: true });
      }
      const photos = matchingPhotos(subject, cached);
      if (photos.length) return photos;
      if (!cached.length) filteredUrl = searchUrls[0];
    }

    if (signal?.aborted || !hasRapidApiReaConfig()) return [];
    // The provider wraps this URL in URLSearchParams. Keep the location
    // delimiters literal, as in the working suburb searches.
    const location = [street, suburb, state + " " + postcode]
      .map(part => part.split(/\s+/).map(encodeURIComponent).join("+"))
      .join(",+");
    const streetResults = await scrapeRapidApiReaSearchUrls({
      searchUrls: ["https://www.realestate.com.au/sold/in-" + location + "/list-1?activeSort=solddate&source=refinement"],
      maxItems: 25,
      signal: deadline(3500),
    }).catch(() => []);
    const photos = matchingPhotos(subject, streetResults);
    if (photos.length || !filteredUrl || signal?.aborted) return photos;

    // Some streets return no usable results. Search one tightly filtered
    // suburb page and match the full street address locally. Keep both sets
    // of evidence so a conflicting sale cannot be hidden by the filters.
    const localSales = await scrapeRapidApiReaSearchUrls({
      searchUrls: [filteredUrl],
      signal: deadline(6000),
    });
    return matchingPhotos(subject, [...localSales, ...streetResults]);
  } catch {
    // A slow or unavailable gallery must never block use of a verified profile.
    return [];
  }
}
