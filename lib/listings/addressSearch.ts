import { normalizeAuUnitAddress, propertyAddressSearchPattern } from "./propertyIdentity";
import { usUnit } from "@/lib/us-property/address";
import type { PropertyCandidate } from "./propertyLookupTypes";

type SavedAddress = {
  property_address: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
};

function clean(value: string, country: "AU" | "US" = "AU") {
  return (country === "AU" ? normalizeAuUnitAddress(value) : value.trim()).replace(/[,\s]+(?:australia|united states(?: of america)?|usa)$/i, "");
}

/** Narrow the database read by street, then match across the separately stored fields. */
export function addressSearch(query: string, country: "AU" | "US" = "AU") {
  const term = clean(query, country);
  const street = term
    .split(",")[0].replace(/\s+(?:nsw|vic|qld|sa|wa|tas|nt|act)(?:\s+\d{4})?$/i, "")
    .replace(/(\b(?:street|st|road|rd|avenue|ave|parade|pde|crescent|cres|drive|dr|court|ct|place|pl|lane|ln|circuit|cct|close|cl)\.?)\s+.+$/i, "$1").trim();
  const fullPattern = propertyAddressSearchPattern(term);
  const streetPattern = propertyAddressSearchPattern(street || term);
  // Some saved Australian properties retain "24 Street, Unit 2". The SQL
  // filter sees raw text before matches() can normalize either side.
  const apartment = country === "AU" && street.match(/^([a-z]?\d+[a-z]?)\s*\/\s*(\d.*)$/i);
  const trailingUnit = apartment && propertyAddressSearchPattern(apartment[2]) + "[^,]*,\\s*(unit|apt|apartment|flat)\\.?\\s+" + apartment[1] + "(?=\\s*(,|$))";
  const filterLocality = fullPattern !== streetPattern;
  // In a full pasted street address, 78 Main St is not the unit 6/78 Main St.
  const anchor = filterLocality && /^\d/.test(term) ? "^\\s*" : "";
  const pattern = new RegExp(anchor + fullPattern, "i");
  return {
    street: street || term,
    streetPattern: trailingUnit ? streetPattern + "|" + trailingUnit : streetPattern,
    filterLocality,
    matches(row: SavedAddress) {
      const { suburb, state, postcode } = row;
      const name = country === "AU" ? normalizeAuUnitAddress(row.property_address ?? "") : row.property_address ?? "";
      return [
        [name], [streetOnly(name, suburb), suburb, state, postcode], [name, suburb, state, postcode], [name, suburb, postcode], [name, state, postcode],
      ].some(parts => pattern.test(parts.filter(Boolean).join(" ")));
    },
  };
}

/** Compare whole addresses, including unit and locality, never just a street prefix. */
export function exactSavedAddress(query: string, row: SavedAddress, country: "AU" | "US" = "AU") {
  if (!row.property_address || !row.suburb || !row.state || !row.postcode || !query.trim()) return false;
  const street = country === "AU" ? normalizeAuUnitAddress(row.property_address) : row.property_address;
  const address = [streetOnly(street, row.suburb), row.suburb, row.state, row.postcode].join(" ");
  return new RegExp("^(?:" + propertyAddressSearchPattern(clean(query, country)) + ")$", "i").test(address);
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
  const match = normalizeAuUnitAddress(address).match(/^(?:(?:unit|apartment|apt|flat)\.?\s+([a-z]?\d+[a-z]?)\b|([a-z]?\d+[a-z]?)\s*\/\s*\d)/i);
  return (match?.[1] ?? match?.[2])?.toUpperCase();
}

/** A building and the units inside it are distinct properties. All finders
 * use the same grouping before an agent chooses a result. */
export function propertyCandidates(query: string, candidates: PropertyCandidate[], protectUnits: boolean) {
  const requestedUnit = protectUnits ? apartmentNumber(query) : undefined;
  return {
    requestedUnit,
    matchingUnits: requestedUnit ? candidates.filter(c => apartmentNumber(c.streetAddress) === requestedUnit) : candidates,
    otherUnits: requestedUnit ? candidates.filter(c => apartmentNumber(c.streetAddress) !== requestedUnit) : [],
    needsUnit: protectUnits && !requestedUnit && candidates.some(c => apartmentNumber(c.streetAddress)),
  };
}

export function candidateUnitConflict(candidate: PropertyCandidate) {
  if (candidate.country === "US") return usUnit(candidate.address) !== usUnit(candidate.streetAddress);
  if ([candidate.address, candidate.streetAddress].some(value => /,\s*(?:unit|apt|apartment|flat)\b/i.test(normalizeAuUnitAddress(value)))) return true;
  return apartmentNumber(candidate.address) !== apartmentNumber(candidate.streetAddress);
}

/** A fuzzy, partial or ambiguous result must still go through the chooser. */
export function exactAddressCandidate(query: string, candidates: PropertyCandidate[]) {
  const matches = candidates.filter(candidate => exactSavedAddress(query, {
    ...candidate, property_address: candidate.streetAddress,
  }, candidate.country));
  if (matches.length !== 1 || matches[0].partialMatch) return null;
  if (candidateUnitConflict(matches[0])) return null;
  // A building profile in a list of individual units isn't a confirmed home.
  if (!apartmentNumber(query) && candidates.some(c => {
    if (!apartmentNumber(c.streetAddress)) return false;
    const building = normalizeAuUnitAddress(c.streetAddress).replace(/^(?:(?:unit|apartment|apt|flat)\.?\s+)?[a-z]?\d+[a-z]?\s*[,/]?\s*/i, "");
    return exactSavedAddress(query, { ...c, property_address: building });
  })) return null;
  return matches[0];
}
