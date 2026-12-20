import {
  matchesSubjectPropertyType,
  propertyTypeFamily,
} from "@/lib/rental/computeRentBand";
import { resolveRentalCompPropertyType } from "@/lib/rental/resolveRentalCompPropertyType";
import { MIN_RENT_COMPS_FOR_BAND } from "@/lib/rental/rentCompThresholds";
import { apartmentNumber, streetOnly } from "@/lib/listings/addressSearch";
import { propertyIdentity } from "@/lib/listings/propertyIdentity";
import type { ParsedListing } from "@/lib/types";
import { resolveRentSubjectPropertyType } from "./resolveRentSubjectPropertyType";
import { advertisedCondition, advertisedFloorArea, australianLocation } from "./rentalPropertyFacts";
import type { RentalComp } from "@/lib/rental/types";

export type RankRentalCompsInput = {
  address?: string;
  latitude?: number;
  longitude?: number;
  floorAreaSqm?: number;
  advertisedCondition?: RentalComp["advertisedCondition"];
  suburb?: string;
  bedrooms?: number;
  bathrooms?: number;
  carSpaces?: number;
  targetWeeklyRent?: number;
  subjectPropertyType?: string;
};

export type RentalCompSelectionTier =
  | "exact"
  | "upper_band_unit_fallback"
  | "other";

function normalizeSuburb(value?: string) {
  return value?.trim().toLowerCase() ?? "";
}

function relativeDifference(actual: number, target: number) {
  return target > 0 ? Math.abs(actual - target) / target : Number.POSITIVE_INFINITY;
}

export function rentalRankingInput(listing: ParsedListing): RankRentalCompsInput {
  const estimate = listing.domainAvm?.rentalEstimate;
  return {
    address: listing.address, suburb: listing.suburb,
    ...(australianLocation(listing) ?? australianLocation(listing.domainAvm)),
    floorAreaSqm: listing.floorAreaSqm ?? listing.domainAvm?.floorAreaSqm ?? advertisedFloorArea(listing),
    advertisedCondition: advertisedCondition(listing),
    bedrooms: listing.bedrooms, bathrooms: listing.bathrooms, carSpaces: listing.carSpaces,
    subjectPropertyType: resolveRentSubjectPropertyType(listing),
    targetWeeklyRent: estimate?.confidence === "high" || estimate?.confidence === "medium"
      ? estimate.weeklyRent : undefined,
  };
}

export function unidentifiedRental(comp: RentalComp) {
  const address = comp.address?.trim();
  return !address || normalizeSuburb(address.split(",")[0]) === normalizeSuburb(comp.suburb) ||
    normalizeSuburb(address.replace(/\s+(?:NSW|QLD|VIC|WA|ACT|SA|NT|TAS)(?:\s+\d{4})?$/i, "")) === normalizeSuburb(comp.suburb) ||
    /(?:address |location )?(?:available )?on request|withheld|undisclosed|contact agent/i.test(address);
}

function building(address: string, suburb?: string) {
  const street = streetOnly(address, suburb).replace(/^(?:(?:unit|apt|apartment|flat)\.?\s+)?[a-z]?\d+[a-z]?\s*[,/ ]\s*/i, "");
  return propertyIdentity({ property_address: street, suburb }).address;
}

export function sameRentalBuilding(comp: RentalComp, input: RankRentalCompsInput) {
  const subjectUnit = apartmentNumber(input.address ?? "");
  const unit = apartmentNumber(comp.address);
  return Boolean(subjectUnit && unit && subjectUnit !== unit && input.suburb &&
    normalizeSuburb(input.suburb) === normalizeSuburb(comp.suburb) &&
    building(input.address!, input.suburb) === building(comp.address, comp.suburb));
}

// Local straight-line distance. Missing or invalid coordinates leave suburb as the location signal.
export function rentalDistanceKm(comp: RentalComp, input: RankRentalCompsInput) {
  const { latitude: a, longitude: b } = input;
  const { latitude: c, longitude: d } = comp;
  if (a == null || b == null || c == null || d == null ||
      ![a, b, c, d].every(Number.isFinite) || Math.max(Math.abs(a), Math.abs(c)) > 90 ||
      Math.max(Math.abs(b), Math.abs(d)) > 180 || (!a && !b) || (!c && !d)) return null;
  return 111.2 * Math.hypot(a - c, (b - d) * Math.cos((a + c) * Math.PI / 360));
}

export function rentalCompSubjectScore(comp: RentalComp, input: RankRentalCompsInput): number {
  // A matching bedroom count outranks a postcode boundary. Price can break close ties
  // but shouldn't hide evidence that challenges the automated estimate.
  let score = unidentifiedRental(comp) ? -100 : 0;
  const distance = rentalDistanceKm(comp, input);
  const sameBuilding = sameRentalBuilding(comp, input);
  const sameSuburb = input.suburb && normalizeSuburb(input.suburb) === normalizeSuburb(comp.suburb);
  const differentLayout = (input.bathrooms != null && comp.bathrooms != null && input.bathrooms !== comp.bathrooms) ||
    (input.bedrooms != null && comp.bedrooms != null && input.bedrooms !== comp.bedrooms);
  // Use one location signal. A nearby exact layout can beat a different unit in the building.
  if (sameBuilding) score += differentLayout ? 22 : 45;
  else if (distance != null) score += Math.max(-25, 23 - 5 * distance) + (sameSuburb ? 5 : 0);
  else if (sameSuburb) score += 14;
  if (input.bedrooms != null && comp.bedrooms != null) {
    const gap = Math.abs(comp.bedrooms - input.bedrooms);
    score += gap === 0 ? 40 : gap === 1 ? 2 : -45;
  }
  if (input.bathrooms != null && comp.bathrooms != null) {
    const gap = Math.abs(comp.bathrooms - input.bathrooms);
    score += gap === 0 ? 14 : gap <= 1 ? 3 : -18;
  }
  if (input.carSpaces != null && comp.carSpaces != null) {
    score += comp.carSpaces === input.carSpaces ? 8 : -2;
  }
  if (comp.floorAreaSqm && input.floorAreaSqm) {
    const gap = relativeDifference(comp.floorAreaSqm, input.floorAreaSqm);
    score += gap <= 0.15 ? 12 : gap > 0.4 ? -15 : gap > 0.25 ? -6 : 0;
  }
  if (comp.advertisedCondition && input.advertisedCondition) {
    if (comp.advertisedCondition === input.advertisedCondition) score += 6;
    else if ([comp.advertisedCondition, input.advertisedCondition].includes("original")) score -= 9;
  }
  if (comp.updateAgeDays != null) score += comp.updateAgeDays <= 14 ? 4 : comp.updateAgeDays > 90 ? -12 : 0;
  if (input.targetWeeklyRent && comp.weeklyRent > 0) {
    const gap = relativeDifference(comp.weeklyRent, input.targetWeeklyRent);
    score += gap <= 0.1 ? 3 : gap > 0.35 ? -5 : 0;
  }

  if (input.subjectPropertyType?.trim()) {
    const subjectFamily = propertyTypeFamily(input.subjectPropertyType);
    const compFamily = propertyTypeFamily(resolveRentalCompPropertyType(comp));
    if (subjectFamily !== "other" && compFamily === subjectFamily) {
      score += 80;
    } else if (compFamily !== "other" && compFamily !== subjectFamily) {
      score -= 200;
    }
  }

  return score;
}

/** Keep only comps that match subject property type when enough exist. */
export function filterRentalCompsForSubjectType(
  comps: RentalComp[],
  subjectPropertyType?: string,
): RentalComp[] {
  if (!subjectPropertyType?.trim()) {
    return comps;
  }
  const matched = comps.filter((comp) =>
    matchesSubjectPropertyType(comp, subjectPropertyType),
  );
  return matched.length >= MIN_RENT_COMPS_FOR_BAND ? matched : comps;
}

export function rankRentalCompsForSubject(
  comps: RentalComp[],
  input: RankRentalCompsInput,
): RentalComp[] {
  return [...comps].sort((a, b) => {
    const scoreDiff =
      rentalCompSubjectScore(b, input) - rentalCompSubjectScore(a, input);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    if (input.targetWeeklyRent != null && input.targetWeeklyRent > 0) {
      return (
        Math.abs(a.weeklyRent - input.targetWeeklyRent) -
        Math.abs(b.weeklyRent - input.targetWeeklyRent)
      );
    }
    return 0;
  });
}

function percentile(sorted: number[], proportion: number) {
  if (sorted.length === 0) {
    return null;
  }
  const index = Math.floor((sorted.length - 1) * proportion);
  return sorted[index] ?? sorted[0] ?? null;
}

function upperBandUnitFallbacks(
  comps: RentalComp[],
  exactComps: RentalComp[],
  input: RankRentalCompsInput,
) {
  const unitComps = comps.filter(
    (comp) =>
      propertyTypeFamily(resolveRentalCompPropertyType(comp)) === "unit" &&
      (input.bedrooms == null ||
        comp.bedrooms == null ||
        comp.bedrooms === input.bedrooms),
  );

  if (unitComps.length === 0) {
    return [];
  }

  const unitRents = unitComps
    .map((comp) => comp.weeklyRent)
    .filter((rent) => Number.isFinite(rent) && rent > 0)
    .sort((a, b) => a - b);
  const exactRents = exactComps
    .map((comp) => comp.weeklyRent)
    .filter((rent) => Number.isFinite(rent) && rent > 0)
    .sort((a, b) => a - b);
  const unitMedian = percentile(unitRents, 0.5) ?? 0;
  const exactLowerQuartile = percentile(exactRents, 0.25) ?? 0;
  const fallbackFloor = Math.max(unitMedian, exactLowerQuartile);
  const referenceRent = percentile(exactRents, 0.5) ?? unitMedian;

  return unitComps
    .filter((comp) => comp.weeklyRent >= fallbackFloor)
    .sort((a, b) => {
      const scoreInput = { ...input, subjectPropertyType: undefined };
      const scoreDiff =
        rentalCompSubjectScore(b, scoreInput) -
        rentalCompSubjectScore(a, scoreInput);
      if (scoreDiff !== 0) {
        return scoreDiff;
      }
      return (
        Math.abs(a.weeklyRent - referenceRent) -
        Math.abs(b.weeklyRent - referenceRent)
      );
    });
}

/**
 * Picker/report pool: exact type first. Townhouses may use upper-band units only
 * as secondary display evidence when there are fewer than six exact matches.
 */
export function buildRentalCompSelectionPool(
  comps: RentalComp[],
  input: RankRentalCompsInput,
  targetCount = 6,
): RentalComp[] {
  if (!input.subjectPropertyType?.trim()) {
    return rankRentalCompsForSubject(comps, input);
  }

  const exact = rankRentalCompsForSubject(
    comps.filter((comp) =>
      matchesSubjectPropertyType(comp, input.subjectPropertyType),
    ),
    input,
  );

  if (propertyTypeFamily(input.subjectPropertyType) !== "townhouse") {
    return exact;
  }

  if (exact.length >= targetCount) {
    return exact;
  }

  return [
    ...exact,
    ...upperBandUnitFallbacks(comps, exact, input),
  ];
}

export function rentalCompSelectionTier(
  comp: RentalComp,
  subjectPropertyType?: string,
): RentalCompSelectionTier {
  if (
    !subjectPropertyType?.trim() ||
    matchesSubjectPropertyType(comp, subjectPropertyType)
  ) {
    return "exact";
  }
  if (
    propertyTypeFamily(subjectPropertyType) === "townhouse" &&
    propertyTypeFamily(resolveRentalCompPropertyType(comp)) === "unit"
  ) {
    return "upper_band_unit_fallback";
  }
  return "other";
}

export function countSameSuburbComps(
  comps: RentalComp[],
  suburb?: string,
): number {
  const subjectSuburb = normalizeSuburb(suburb);
  if (!subjectSuburb) {
    return comps.length;
  }
  return comps.filter((comp) => normalizeSuburb(comp.suburb) === subjectSuburb).length;
}
