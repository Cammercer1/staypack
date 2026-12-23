import type { RentalComp } from "@/lib/rental/types";

export type SuburbRentFloorSource = "rea_bed_median";

export type SuburbRentFloor = {
  weeklyRent: number;
  source: SuburbRentFloorSource;
};

function percentile(sorted: number[], p: number) {
  if (!sorted.length) {
    return 0;
  }
  const index = Math.floor((sorted.length - 1) * p);
  return sorted[index] ?? sorted[0]!;
}

function bedroomRents(comps: RentalComp[], bedrooms: number) {
  return comps
    .filter((comp) => comp.weeklyRent > 0 && comp.bedrooms === bedrooms)
    .map((comp) => comp.weeklyRent)
    .sort((a, b) => a - b);
}

/** Median weekly rent for listings matching subject bedrooms (before premium trimming). */
export function computeReaBedroomRentMedian(
  comps: RentalComp[],
  bedrooms: number,
): number | null {
  const rents = bedroomRents(comps, bedrooms);
  if (rents.length < 5) {
    return null;
  }
  return percentile(rents, 0.5);
}

export function computeReaBedroomRentPercentile(
  comps: RentalComp[],
  bedrooms: number,
  p: number,
): number | null {
  const rents = bedroomRents(comps, bedrooms);
  if (rents.length < 5) {
    return null;
  }
  return percentile(rents, p);
}

export function resolveSuburbRentFloor(input: {
  reaBedMedian: number | null;
  reaBedP75?: number | null;
  premium: boolean;
}): SuburbRentFloor | null {
  const reaFloor =
    input.premium && input.reaBedP75 != null
      ? input.reaBedP75
      : input.reaBedMedian;

  if (reaFloor != null) {
    return {
      weeklyRent: Math.round(reaFloor),
      source: "rea_bed_median",
    };
  }

  return null;
}
