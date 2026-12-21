import type { DomainAvm, DomainAvmConfidence } from "@/lib/domain-avm/types";
import type { RentBandResult } from "@/lib/rental/computeRentBand";
import type { RentalComp } from "@/lib/rental/types";
import {
  roundSalePrice,
  type SalePriceBandResult,
} from "@/lib/sales/computeSalePriceBand";
import type { SaleComp } from "@/lib/sales/types";

export function isTrustedDomainConfidence(
  value?: DomainAvmConfidence,
): value is "high" | "medium" {
  return value === "high" || value === "medium";
}

function roundWeeklyRent(value: number) {
  return Math.round(value / 5) * 5;
}

export function median(values: number[]) {
  const sorted = values
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1]! + sorted[middle]!) / 2;
  }
  return sorted[middle]!;
}

export function filterSaleCompsAroundDomainAvm(
  comps: SaleComp[],
  avm?: DomainAvm,
): SaleComp[] {
  const valuation = avm?.valuation;
  if (
    !valuation ||
    !isTrustedDomainConfidence(valuation.confidence)
  ) {
    return comps;
  }
  const near = comps.filter(
    (comp) =>
      comp.price >= valuation.midPrice * 0.65 &&
      comp.price <= valuation.midPrice * 1.35,
  );
  return near.length >= 4 ? near : comps;
}

export function anchorSaleBandToDomainAvm(
  band: SalePriceBandResult,
  avm?: DomainAvm,
): SalePriceBandResult {
  const valuation = avm?.valuation;
  if (!valuation || !isTrustedDomainConfidence(valuation.confidence)) {
    return band;
  }

  const evidenceMidpoint = median([band.priceMidpoint]);
  const midpoint = roundSalePrice(
    valuation.confidence === "high" || evidenceMidpoint == null
      ? valuation.midPrice
      : (valuation.midPrice * 2 + evidenceMidpoint) / 3,
  );
  const spread = valuation.confidence === "high" ? 0.05 : 0.08;
  const priceMin = roundSalePrice(
    Math.max(valuation.lowerPrice, midpoint * (1 - spread)),
  );
  const priceMax = roundSalePrice(
    Math.min(valuation.upperPrice, midpoint * (1 + spread)),
  );

  return {
    ...band,
    priceMin: Math.min(priceMin, priceMax),
    priceMax: Math.max(priceMin, priceMax),
    priceMidpoint: midpoint,
  };
}

export function filterRentalCompsAroundDomainAvm(
  comps: RentalComp[],
  avm?: DomainAvm,
): RentalComp[] {
  const estimate = avm?.rentalEstimate;
  if (!estimate || !isTrustedDomainConfidence(estimate.confidence)) {
    return comps;
  }
  const near = comps.filter(
    (comp) =>
      comp.weeklyRent >= estimate.weeklyRent * 0.75 &&
      comp.weeklyRent <= estimate.weeklyRent * 1.25,
  );
  return near.length >= 4 ? near : comps;
}

export function anchorRentBandToDomainAvm(
  band: RentBandResult,
  avm?: DomainAvm,
): RentBandResult {
  const estimate = avm?.rentalEstimate;
  if (!estimate || !isTrustedDomainConfidence(estimate.confidence)) {
    return band;
  }

  // Asking rents provide context, never an adjustment to a trusted estimate.
  const weeklyMidpoint = roundWeeklyRent(estimate.weeklyRent);
  const spread = estimate.confidence === "high" ? 0.04 : 0.07;
  const weeklyMin = roundWeeklyRent(weeklyMidpoint * (1 - spread));
  const weeklyMax = roundWeeklyRent(weeklyMidpoint * (1 + spread));

  return {
    ...band,
    weeklyMin: Math.min(weeklyMin, weeklyMax),
    weeklyMax: Math.max(weeklyMin, weeklyMax),
    weeklyMidpoint,
  };
}
