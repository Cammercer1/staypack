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
        [name], [streetOnly(name ?? "", suburb), suburb, state, postcode], [name, suburb, state, postcode], [name, suburb, postcode], [name, state, postcode],
      ].some(parts => pattern.test(parts.filter(Boolean).join(" ")));
    },
  };
}

/** Compare whole addresses, including unit and locality, never just a street prefix. */
export function exactSavedAddress(query: string, row: SavedAddress) {
  if (!row.property_address || !row.suburb || !row.state || !row.postcode || !query.trim()) return false;
  const address = [streetOnly(row.property_address, row.suburb), row.suburb, row.state, row.postcode].join(" ");
  return new RegExp("^(?:" + propertyAddressSearchPattern(clean(query)) + ")$", "i").test(address);
}

/** REA sometimes supplies the locality in both the street and suburb fields. */
export function streetOnly(address: string, suburb?: string | null) {
  if (!suburb?.trim()) return address;
  const escaped = suburb.trim().replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const ending = new RegExp("[,\\s]+" + escaped + "(?:[,\\s]+(?:NSW|QLD|VIC|WA|ACT|SA|NT|TAS)(?:\\s+\\d{4})?)?(?:,?\\s+Australia)?$", "i");
  const street = address.trim().replace(ending, "").replace(ending, "");
  return street && /\d/.test(street) ? street : address;
}

export function apartmentNumber(address: string) {
  const match = address.trim().match(/^(?:(?:unit|apartment|apt|flat)\.?\s+([a-z]?\d+[a-z]?)\b|([a-z]?\d+[a-z]?)\s*\/\s*\d)/i);
  return (match?.[1] ?? match?.[2])?.toUpperCase();
}

/** A fuzzy, partial or ambiguous result must still go through the chooser. */
export function exactAddressCandidate(query: string, candidates: PropertyCandidate[]) {
  const matches = candidates.filter(candidate => exactSavedAddress(query, {
    ...candidate, property_address: candidate.streetAddress,
  }));
  if (matches.length !== 1 || matches[0].partialMatch) return null;
  if (apartmentNumber(matches[0].address) !== apartmentNumber(matches[0].streetAddress)) return null;
  // A building profile in a list of individual units isn't a confirmed home.
  if (!apartmentNumber(query) && candidates.some(c => {
    if (!apartmentNumber(c.streetAddress)) return false;
    const building = c.streetAddress.replace(/^(?:(?:unit|apartment|apt|flat)\.?\s+)?[a-z]?\d+[a-z]?\s*[,/]?\s*/i, "");
    return exactSavedAddress(query, { ...c, property_address: building });
  })) return null;
  return matches[0];
}
