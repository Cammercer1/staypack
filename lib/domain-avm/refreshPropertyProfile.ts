import { marketForCountry } from "@/lib/property-market";
import { lookupDomainProperty, searchDomainProperties } from "./propertyLookup";
import { selectProfileCandidate } from "./profileAddress";
import { normalizeAuUnitAddress, sameProperty } from "@/lib/listings/propertyIdentity";
import { streetOnly } from "@/lib/listings/addressSearch";
import type { Listing } from "@/lib/types";

export { hasFreshPropertyProfile } from "./profileFreshness";

/** Resolve the saved dwelling, including units, ranges and letter suffixes. */
export async function matchedPropertyProfile(listing: Listing, options?: Parameters<typeof lookupDomainProperty>[1]) {
  const slug = listing.scraped_listing_json?.propertyLookup?.profileSlug;
  const streetAddress = streetOnly(normalizeAuUnitAddress(listing.property_address ?? ""), listing.suburb);
  const query = [streetAddress, listing.suburb, listing.state, listing.postcode].filter(Boolean).join(" ");
  const candidate = slug ? {
    source: "domain" as const, slug, address: query,
    streetAddress, suburb: listing.suburb ?? "", state: listing.state ?? "", postcode: listing.postcode ?? "",
  } : selectProfileCandidate(options?.signal
    ? await searchDomainProperties(query, options.signal)
    : await searchDomainProperties(query), listing);
  if (!candidate) throw new Error("No matching property profile was found. You can enter the figures and amenities manually.");
  const imported = options ? await lookupDomainProperty(candidate, options) : await lookupDomainProperty(candidate);
  if (!sameProperty(listing, imported)) throw new Error("The imported profile did not match this property. Your saved details have been kept.");
  return imported;
}

/** Refresh provider evidence only; never replace edited property facts, prices or photos. */
export async function refreshPropertyProfile(listing: Listing) {
  if (marketForCountry(listing.country).country === "US") return (await import("@/lib/us-property/lookup")).refreshUsProperty(listing);
  const source = (await matchedPropertyProfile(listing)).scraped_listing_json!;
  return {
    ...(listing.scraped_listing_json ?? source),
    domainAvm: source.domainAvm,
    propertyLookup: {
      ...source.propertyLookup!,
      // Keep the provenance of already imported media and agents intact.
      media: listing.scraped_listing_json?.propertyLookup?.media ?? source.propertyLookup!.media,
      originalAgents: listing.scraped_listing_json?.propertyLookup?.originalAgents ?? source.propertyLookup!.originalAgents,
    },
  };
}
