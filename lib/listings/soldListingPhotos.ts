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
import { propertyIdentity, sameProperty } from "./propertyIdentity";
import type { LookupMedia } from "./propertyLookupTypes";

function isListingPhoto(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      url.hostname.endsWith(".reastatic.net") && !isFloorPlanUrlHeuristic(value);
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
    !streetOnly(row.address, row.suburb).includes(",") &&
    sameProperty(target, { ...row, property_address: row.address }),
  ).sort((a, b) => b.soldDate!.localeCompare(a.soldDate!));
  const sale = matches[0];
  if (!sale || matches.some(row => row.soldDate === sale.soldDate && row.listingId !== sale.listingId)) return [];
  if (evidenceFamily(subject.propertyType) !== evidenceFamily(sale.propertyType)) return [];
  if (subject.bedrooms != null && sale.bedrooms !== subject.bedrooms) return [];
  if (subject.bathrooms != null && sale.bathrooms !== subject.bathrooms) return [];

  return dedupeImageUrls(normalizeReaImageUrls(sale.images ?? []))
    .filter(isListingPhoto)
    .map(url => ({ url, role: "photo", current: false, date: sale.soldDate! }));
}

/** Called only after an authenticated address selection with no usable profile photos. */
export async function findSoldPhotos(subject: ParsedListing): Promise<LookupMedia[]> {
  const { address, suburb, state, postcode } = propertyIdentity({ ...subject, property_address: subject.address });
  const street = address.match(/^(?:[a-z]?\d+[a-z]?\/)?\d+[a-z]?(?:-\d+[a-z]?)?\s+(.+)$/)?.[1];
  if (!street || !suburb || !/^(nsw|vic|act|qld|nt|wa|tas|sa)$/.test(state) || !/^\d{4}$/.test(postcode)) return [];
  const family = evidenceFamily(subject.propertyType);
  if (family === "other" || (family === "unit" && !apartmentNumber(address))) return [];

  try {
    // Reuse the sales discovery cache before it excludes the subject from pricing.
    // A miss must never start a multi-query suburb search during address entry.
    if (subject.bedrooms) {
      const attempts = buildSaleDiscoverAttemptsForChannel(subject, parseListingPremiumSignals(subject), "sold");
      const cached = await scrapeRapidApiReaSearchUrls({
        searchUrls: attempts.slice(0, MAX_SALE_PRIMARY_BATCH_URLS).map(attempt => attempt.searchUrl),
        cacheOnly: true,
      });
      const photos = matchingPhotos(subject, cached);
      if (photos.length) return photos;
    }

    if (!hasRapidApiReaConfig()) return [];
    const location = encodeURIComponent([street, suburb, state + " " + postcode].join(", ").replace(/\s+/g, "+"));
    const records = await scrapeRapidApiReaSearchUrls({
      searchUrls: ["https://www.realestate.com.au/sold/in-" + location + "/list-1"],
      signal: AbortSignal.timeout(3500),
    });
    return matchingPhotos(subject, records);
  } catch {
    // A slow or unavailable gallery must never block use of a verified profile.
    return [];
  }
}
