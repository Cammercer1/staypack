import { propertyAddressSearchPattern } from "./propertyIdentity";
import type { PropertyCandidate } from "./propertyLookupTypes";

type SavedAddress = {
  property_address: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
};

function clean(value: string) {
  return value.trim().replace(/[,\s]+(?:australia|united states(?: of america)?|usa)$/i, "");
}

/** Narrow the database read by street, then match across the separately stored fields. */
export function addressSearch(query: string) {
  const term = clean(query);
  const street = term.replace(/^(?:unit|apartment|apt)\.?\s+(\d+[a-z]?)\s*,\s*/i, "$1/")
    .split(",")[0].replace(/\s+(?:nsw|vic|qld|sa|wa|tas|nt|act)(?:\s+\d{4})?$/i, "")
    .replace(/(\b(?:street|st|road|rd|avenue|ave|parade|pde|crescent|cres|drive|dr|court|ct|place|pl|lane|ln|circuit|cct|close|cl)\.?)\s+.+$/i, "$1").trim();
  const fullPattern = propertyAddressSearchPattern(term);
  const streetPattern = propertyAddressSearchPattern(street || term);
  const filterLocality = fullPattern !== streetPattern;
  // In a full pasted street address, 78 Main St is not the unit 6/78 Main St.
  const anchor = filterLocality && /^\d/.test(term) ? "^\\s*" : "";
  const pattern = new RegExp(anchor + fullPattern, "i");
  return {
    street: street || term,
    streetPattern,
    filterLocality,
    matches(row: SavedAddress) {
      const { property_address: name, suburb, state, postcode } = row;
      return [
        [name], [name, suburb, state, postcode], [name, suburb, postcode], [name, state, postcode],
      ].some(parts => pattern.test(parts.filter(Boolean).join(" ")));
    },
  };
}

/** A fuzzy, partial or ambiguous result must still go through the chooser. */
export function exactAddressCandidate(query: string, candidates: PropertyCandidate[]) {
  if (candidates.length !== 1 || candidates[0].partialMatch) return null;
  const candidate = candidates[0];
  if (!candidate.suburb || !candidate.state || !candidate.postcode) return null;
  const address = [candidate.streetAddress, candidate.suburb, candidate.state, candidate.postcode].join(" ");
  const pattern = new RegExp("^(?:" + propertyAddressSearchPattern(clean(query)) + ")$", "i");
  return pattern.test(address) ? candidate : null;
}
