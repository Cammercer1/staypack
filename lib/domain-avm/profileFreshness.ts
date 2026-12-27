import { marketForCountry } from "@/lib/property-market";
import { sameReviewedProperty } from "@/lib/str-calculator/propertyReviewIdentity";
import { matchesUsProfile } from "@/lib/us-property/normalise";
import type { Listing } from "@/lib/types";

/** Give an unavailable profile a short cooldown. Agents can always retry. */
export function hasRecentStrProfileAttempt(attemptedAt?: number, now = Date.now()) {
  return attemptedAt !== undefined && now >= attemptedAt && now - attemptedAt < 10 * 60_000;
}

/** Shared with the browser so opening a verified property needs no extra request. */
export function hasFreshPropertyProfile(listing: Listing, now = Date.now()) {
  const profile = listing.scraped_listing_json?.propertyLookup;
  const us = marketForCountry(listing.country).country === "US";
  if (us && !matchesUsProfile(listing, listing.scraped_listing_json?.usProperty)) return false;
  const age = now - Date.parse(profile?.matchedAt ?? "");
  return profile?.source === (us ? "zillow" : "domain") && profile.advertisedSalePrice !== undefined && age >= 0 && age < 86400000;
}

/** New STR drafts can have newer verified evidence than the shared property.
 * Keep current facts, agent edits and photos, and prefer any later refresh. */
export function withReviewedStrProfile(listing: Listing, reviewed?: Listing, now = Date.now()): Listing {
  const evidence = reviewed?.scraped_listing_json;
  const profile = evidence?.propertyLookup;
  if (!reviewed || !evidence || !profile || profile.source !== "domain" || !hasFreshPropertyProfile(reviewed, now) ||
      listing.id !== reviewed.id || listing.agency_id !== reviewed.agency_id ||
      !sameReviewedProperty(listing, reviewed)) return listing;
  const current = listing.scraped_listing_json;
  if (current?.propertyLookup && hasFreshPropertyProfile(listing, now) &&
      Date.parse(current.propertyLookup.matchedAt) >= Date.parse(profile.matchedAt)) return listing;
  return {
    ...listing,
    scraped_listing_json: {
      ...(current ?? evidence),
      domainAvm: evidence.domainAvm,
      propertyLookup: {
        ...profile,
        media: current?.propertyLookup?.media ?? profile.media,
        originalAgents: current?.propertyLookup?.originalAgents ?? profile.originalAgents,
      },
    },
  };
}
