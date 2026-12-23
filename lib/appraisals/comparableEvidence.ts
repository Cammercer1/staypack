/** Australian appraisal evidence. No writes or user overrides. */
import { propertyIdentity } from "@/lib/listings/propertyIdentity";
import { apartmentNumber, streetOnly } from "@/lib/listings/addressSearch";
import { propertyTypeFamily } from "@/lib/rental/computeRentBand";
import {
  rentalCompSubjectScore,
  rentalDistanceKm,
  sameRentalBuilding,
  unidentifiedRental,
} from "@/lib/rental/rankRentalCompsForSubject";
import { australianLocation } from "@/lib/rental/rentalPropertyFacts";
import type { RentalComp } from "@/lib/rental/types";
import { isRecentSoldComp } from "@/lib/sales/saleCompFreshness";
import type { SaleComp } from "@/lib/sales/types";
import type { DomainAvmConfidence } from "@/lib/domain-avm/types";

export type Home = Omit<RentalComp, "weeklyRent"> & { landAreaSqm?: number };
export type Observation = Home &
  (
    | {
        status: "sold";
        price: number;
        soldDate: string;
        provider?: SaleComp["provider"];
        verifiedType?: boolean;
      }
    | { status: "asking" | "leased"; price: number; ageDays?: number }
  );
export type Anchor = {
  value: number;
  confidence: DomainAvmConfidence;
  date?: string;
};
export type Segment = "lease" | "sale";
const clamp = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));
const positive = (x?: number): x is number =>
  x != null && Number.isFinite(x) && x > 0;
function identity(home: Home) {
  const street = streetOnly(home.address, home.suburb).replace(
    /^(?:unit|apartment|apt|flat)\.?\s+([a-z]?\d+[a-z]?)\s*[,/ ]\s*(?=\d)/i,
    "$1/",
  );
  const id = propertyIdentity({
    property_address: street,
    suburb: home.suburb,
  });
  return { ...id, key: id.suburb + "|" + id.address };
}

function ageDays(date: string, at: Date) {
  return (at.getTime() - Date.parse(date)) / 86400000;
}

function areaScore(subject?: number, comp?: number) {
  if (!positive(subject) || !positive(comp)) return 0;
  // A verified match beats missing data. Large discrepancies lose influence symmetrically.
  return clamp(9 - 47 * Math.abs(Math.log(comp / subject)), -25, 9);
}

function physicalFit(
  home: Home,
  row: Observation,
  segment: Segment,
  age?: number,
) {
  const rental = { ...row, weeklyRent: row.price };
  const sameBuilding = sameRentalBuilding(rental, home);
  const km =
    australianLocation(home) && australianLocation(row)
      ? rentalDistanceKm(rental, home)
      : null;
  const local =
    !!home.suburb &&
    home.suburb.toLowerCase().trim() === row.suburb?.toLowerCase().trim();
  const location = sameBuilding
    ? 34
    : (km == null ? 0 : 15 - 15 * Math.log1p(km)) + (local ? 10 : 0);
  const bathDiff =
    home.bathrooms == null || row.bathrooms == null
      ? undefined
      : Math.abs(home.bathrooms - row.bathrooms);
  const bath = bathDiff == null ? 0 : 8 - 15 * bathDiff;
  const car =
    home.carSpaces == null || row.carSpaces == null
      ? 0
      : 4 - 6 * Math.min(2, Math.abs(home.carSpaces - row.carSpaces));
  const size = areaScore(home.floorAreaSqm, row.floorAreaSqm);
  const land =
    segment === "sale" && propertyTypeFamily(home.propertyType) === "house"
      ? areaScore(home.landAreaSqm, row.landAreaSqm)
      : 0;
  const condition =
    !row.advertisedCondition || !home.advertisedCondition
      ? 0
      : row.advertisedCondition === home.advertisedCondition
        ? 6
        : [row.advertisedCondition, home.advertisedCondition].includes(
              "original",
            )
          ? -14
          : -3;
  const freshness =
    age == null ? 0 : segment === "sale" ? 5 - age / 30 : 4 - age / 10;
  const parts = { location, bath, car, size, land, condition, freshness };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  // Keep the established rental layout ranking for display. Do not feed the AVM to it.
  const display =
    segment === "lease"
      ? rentalCompSubjectScore(rental, {
          address: home.address,
          suburb: home.suburb,
          bedrooms: home.bedrooms,
          bathrooms: home.bathrooms,
          carSpaces: home.carSpaces,
          floorAreaSqm: home.floorAreaSqm,
          advertisedCondition: home.advertisedCondition,
          ...australianLocation(home),
          subjectPropertyType: home.propertyType,
        })
      : score;
  const areaGap =
    positive(row.floorAreaSqm) && positive(home.floorAreaSqm)
      ? (row.floorAreaSqm - home.floorAreaSqm) / home.floorAreaSqm
      : undefined;
  const differences: string[] = [];
  if (areaGap != null && Math.abs(areaGap) >= 0.2) {
    differences.push(
      `${Math.round(Math.abs(areaGap) * 100)}% ${areaGap < 0 ? "smaller" : "larger"} floor area`,
    );
  }
  if (condition < 0) differences.push("Different advertised condition");
  if (bathDiff) differences.push("Different bathroom count");
  if (car < 0) differences.push("Different parking");
  if (!local) differences.push("Different suburb");
  return { row, score, display, parts, sameBuilding, km, age, differences };
}

export type Match = ReturnType<typeof physicalFit>;
// Keep duplex evidence separate from detached houses without changing sale pricing.
export function evidenceFamily(type?: string) {
  return /\b(?:duplex|semi[- ]?detached)\b/i.test(type ?? "") ? "duplex" : propertyTypeFamily(type);
}

export function rankEvidence(
  home: Home,
  rows: Observation[],
  segment: Segment,
  at: Date,
) {
  const self = identity(home);
  const family = evidenceFamily(home.propertyType);
  const excluded: Record<string, number> = {};
  const reject = (reason: string) => {
    excluded[reason] = (excluded[reason] ?? 0) + 1;
  };
  const unique = new Map<string, Match>();
  for (const row of rows) {
    if (
      !Number.isFinite(at.getTime()) ||
      !positive(row.price) ||
      (segment === "sale"
        ? row.status !== "sold"
        : row.status !== "leased" && row.status !== "asking")
    ) {
      reject("wrong transaction or amount");
      continue;
    }
    if (
      row.status === "sold" &&
      row.provider === "domain_avm" &&
      !row.verifiedType
    ) {
      reject("unverified sale type");
      continue;
    }
    if (
      home.bathrooms != null &&
      row.bathrooms != null &&
      Math.abs(home.bathrooms - row.bathrooms) > 1
    ) {
      reject("bathrooms");
      continue;
    }
    if (
      family === "other" ||
      evidenceFamily(row.propertyType) !== family ||
      home.bedrooms == null ||
      home.bedrooms !== row.bedrooms
    ) {
      reject("type or bedrooms");
      continue;
    }
    const id = identity(row);
    if (
      (apartmentNumber(home.address) &&
        !apartmentNumber(row.address) &&
        self.suburb === id.suburb &&
        self.address.split("/").at(-1) === id.address) ||
      !id.address ||
      !id.suburb ||
      !/\d/.test(id.address) ||
      unidentifiedRental({ ...row, weeklyRent: row.price }) ||
      (self.address === id.address &&
        (!self.suburb || self.suburb === id.suburb))
    ) {
      reject("subject or unidentified");
      continue;
    }
    const age = row.status === "sold" ? ageDays(row.soldDate, at) : row.ageDays;
    if (
      (age != null && (!Number.isFinite(age) || age < 0)) ||
      (row.status === "sold"
        ? !isRecentSoldComp({ ...row, saleStatus: "sold" }, at)
        : (age != null && age > (row.status === "leased" ? 180 : 90)) ||
          (row.status === "leased" && age == null))
    ) {
      reject("stale or invalid date");
      continue;
    }
    const match = physicalFit(home, row, segment, age);
    if (
      (match.km != null && match.km > 5) ||
      (match.km == null && !match.sameBuilding && self.suburb !== id.suburb)
    ) {
      reject("outside local market");
      continue;
    }
    const previous = unique.get(id.key);
    if (previous) {
      reject("duplicate");
      if (
        previous.row.status !== row.status
          ? row.status === "asking"
          : (previous.age ?? Infinity) < (age ?? Infinity) ||
            (previous.age === age && previous.score >= match.score)
      )
        continue;
    }
    unique.set(id.key, match);
  }
  const matches = [...unique.values()].sort(
    (a, b) => b.score - a.score || a.row.address.localeCompare(b.row.address),
  );
  return { matches, excluded };
}

// The price model uses no AVM-dependent shortlist or cut-off.
function weightedMedian(values: { x: number; w: number }[]) {
  const sorted = [...values].sort((a, b) => a.x - b.x);
  let half = sorted.reduce((s, p) => s + p.w, 0) / 2;
  for (const [i, p] of sorted.entries()) {
    half -= p.w;
    if (Math.abs(half) < 1e-10) return (p.x + (sorted[i + 1]?.x ?? p.x)) / 2;
    if (half < 0) return p.x;
  }
  return sorted.at(-1)!.x;
}

export function localEstimate(matches: Match[], scale = 14, count = 12) {
  const confirmed = matches.filter((m) => m.row.status !== "asking");
  const candidates =
    confirmed.length >= 3
      ? confirmed
      : matches.filter((m) => m.row.status === "asking");
  const pool = candidates.slice(0, count);
  if (pool.length < 3) return;
  const values = pool.map((m) => ({
    x: Math.log(m.row.price),
    w: Math.exp((m.score - pool[0].score) / scale),
  }));
  const sum = values.reduce((s, p) => s + p.w, 0);
  const effective = sum ** 2 / values.reduce((s, p) => s + p.w ** 2, 0);
  const centre = weightedMedian(values);
  const mad = weightedMedian(
    values.map((p) => ({ x: Math.abs(p.x - centre), w: p.w })),
  );
  const limit = clamp(2.5 * mad, 0.08, 0.25);
  const logMean =
    values.reduce((s, p) => s + p.w * clamp(p.x - centre, -limit, limit), 0) /
      sum +
    centre;
  return {
    value: Math.exp(logMean),
    median: Math.exp(centre),
    effective,
    mad,
    pool,
    asking: confirmed.length < 3,
  };
}

export function usableAnchor(anchor: Anchor | undefined, at: Date) {
  if (
    !anchor ||
    !["medium", "high"].includes(anchor.confidence) ||
    !positive(anchor.value)
  )
    return;
  const age = anchor.date ? ageDays(anchor.date, at) : NaN;
  if (!Number.isFinite(age) || age < 0 || age > 90) return;
  return anchor;
}

// Presentation only. Keep the best physical match and never remove contrary evidence from pricing.
export function shortlist(matches: Match[], anchor?: Anchor, bonus = 12) {
  const primary = matches.filter((m) => m.row.status !== "asking");
  const subset = primary.length >= 3 ? primary : matches;
  const ranked = [...subset].sort(
    (a, b) =>
      b.display - a.display || a.row.address.localeCompare(b.row.address),
  );
  const score = (m: Match) =>
    m.display +
    (anchor
      ? bonus *
        Math.max(0, 1 - Math.abs(Math.log(m.row.price / anchor.value)) / 0.25)
      : 0);
  const sorted = ranked.slice(2).sort((a, b) => score(b) - score(a));
  return [...ranked.slice(0, 2), ...sorted.slice(0, 4)];
}

/** A testable challenger, kept separate from the saved guide. */
export function evaluate(
  matches: Match[],
  segment: Segment,
  at: Date,
  avm?: Anchor,
) {
  const anchor = usableAnchor(avm, at);
  const local = localEstimate(matches);
  const review: string[] = [];
  const shortlistRows = shortlist(matches, anchor);
  if (!anchor)
    review.push("We couldn’t confirm a current estimate for this property.");
  if (!local || local.effective < 4)
    review.push("There are too few close matches to verify the guide.");
  if (local && local.mad > 0.15)
    review.push("Prices vary widely across similar properties.");
  const gap = local && anchor ? local.value / anchor.value - 1 : undefined;
  const disagreement =
    gap != null && Math.abs(gap) > (segment === "sale" ? 0.15 : 0.1);
  if (disagreement) {
    const evidence =
      segment === "sale"
        ? "Recent sales"
        : local?.asking
          ? "Local asking rents"
          : "Recent lease prices";
    review.push(
      `${evidence} differ from the starting estimate. Review the ${segment === "sale" ? "sale price" : "rent"} guide.`,
    );
  }
  // Asking prices are supporting context. They cannot independently verify a lease.
  let weight = 0;
  if (local && !local.asking && anchor) {
    // Fade smoothly when a handful of comps dominate or local prices disagree.
    const reliability =
      Math.min(1, local.effective / 6) *
      clamp(0.18 / Math.max(0.001, local.mad), 0.5, 1);
    const maximum =
      segment === "sale" ? (anchor.confidence === "high" ? 1 / 3 : 0.4) : 0.1;
    weight = maximum * reliability;
  }
  const limit = segment === "sale" ? 0.1 : 0.02;
  const candidate =
    anchor && local && weight
      ? anchor.value *
        clamp((local.value / anchor.value) ** weight, 1 - limit, 1 + limit)
      : (anchor?.value ?? (local && !local.asking ? local.value : undefined));
  return {
    anchor,
    local,
    candidate,
    gap,
    disagreement,
    review,
    weight,
    shortlist: shortlistRows,
  };
}
