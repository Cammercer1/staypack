import { describe, expect, it, vi } from "vitest";
import {
  buildRentCompAnchors,
  clampPositionedRentBand,
  deriveRentCompAwareBounds,
  normalizePositionedRentBand,
  positionLeaseAppraisal,
  subjectFromParsedListing,
} from "@/lib/lease-appraisal/positionLeaseAppraisal";
import type { RentalComp } from "@/lib/rental/types";

const COMPS: RentalComp[] = [
  { address: "1 A St", suburb: "Coogee", weeklyRent: 1400, bedrooms: 4, bathrooms: 2 },
  { address: "2 B St", suburb: "Coogee", weeklyRent: 1500, bedrooms: 4, bathrooms: 3 },
  { address: "3 C St", suburb: "Coogee", weeklyRent: 1600, bedrooms: 4, bathrooms: 3 },
  { address: "4 D St", suburb: "Coogee", weeklyRent: 1550, bedrooms: 4, bathrooms: 2 },
  { address: "5 E St", suburb: "Coogee", weeklyRent: 1700, bedrooms: 4, bathrooms: 4 },
  { address: "6 F St", suburb: "Randwick", weeklyRent: 1200, bedrooms: 3, bathrooms: 2 },
];

describe("buildRentCompAnchors", () => {
  it("derives same-bedroom anchors from comps", () => {
    const anchors = buildRentCompAnchors(COMPS, 4, false);
    expect(anchors.same_bed_count).toBe(5);
    expect(anchors.same_bed_min).toBe(1400);
    expect(anchors.same_bed_max).toBe(1700);
    expect(anchors.suggested_target).toBeGreaterThan(1400);
    expect(anchors.suggested_ceiling).toBeLessThanOrEqual(Math.round(1700 * 1.08));
  });
});

describe("deriveRentCompAwareBounds", () => {
  it("falls back to statistical mid when too few same-bed comps", () => {
    const bounds = deriveRentCompAwareBounds({
      sameBedCount: 1,
      sameBedMin: 1400,
      sameBedMedian: 1400,
      sameBedP75: 1400,
      sameBedMax: 1400,
      premiumTier: false,
      statisticalMid: 1500,
    });
    expect(bounds.target).toBe(1500);
    expect(bounds.floor).toBeLessThan(1500);
    expect(bounds.ceiling).toBeGreaterThan(1500);
  });

  it("never produces a premium ceiling below its target or strongest comp", () => {
    const bounds = deriveRentCompAwareBounds({
      sameBedCount: 13,
      sameBedMin: 550,
      sameBedMedian: 600,
      sameBedP75: 660,
      sameBedMax: 1200,
      premiumTier: true,
      statisticalMid: 600,
    });

    expect(bounds.ceiling).toBeGreaterThanOrEqual(bounds.target!);
    expect(bounds.ceiling).toBeGreaterThanOrEqual(1200);
  });
});

describe("clampPositionedRentBand", () => {
  it("clamps an aggressive LLM band to comp anchors", () => {
    const anchors = buildRentCompAnchors(COMPS, 4, false);
    const { band, wasClamped } = clampPositionedRentBand(
      { weeklyMin: 1100, weeklyMidpoint: 2000, weeklyMax: 2200 },
      anchors,
    );

    expect(wasClamped).toBe(true);
    expect(band.weeklyMin).toBeGreaterThanOrEqual(anchors.suggested_floor!);
    expect(band.weeklyMax).toBeLessThanOrEqual(anchors.suggested_ceiling!);
    expect(band.weeklyMin).toBeLessThanOrEqual(band.weeklyMidpoint);
    expect(band.weeklyMidpoint).toBeLessThanOrEqual(band.weeklyMax);
  });
});

describe("normalizePositionedRentBand", () => {
  it("orders min/mid/max and caps spread", () => {
    const band = normalizePositionedRentBand({
      weeklyMin: 1600,
      weeklyMidpoint: 1400,
      weeklyMax: 1500,
    });
    expect(band.weeklyMin).toBeLessThanOrEqual(band.weeklyMidpoint);
    expect(band.weeklyMidpoint).toBeLessThanOrEqual(band.weeklyMax);
  });
});

const complete = vi.hoisted(() => vi.fn());
vi.mock("openai", () => ({ default: class { chat = { completions: { create: complete } }; } }));

it("centres the fallback inside the final rent range after applying a ceiling", () => {
  const anchors = { ...buildRentCompAnchors(COMPS, 4, false), suggested_floor: 1000, suggested_ceiling: 1200 };
  expect(clampPositionedRentBand({ weeklyMin: 1100, weeklyMidpoint: 1200, weeklyMax: 1300 }, anchors).band)
    .toMatchObject({ weeklyMin: 1100, weeklyMidpoint: 1150, weeklyMax: 1200 });
});

it("reuses an unchanged rental fallback, never the override, and reprices changed evidence", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test");
  try {
    complete.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({
      weekly_min: 1450, weekly_midpoint: 1600, weekly_max: 1650, confidence: "medium",
      rationale: "Similar homes", featured_comp_indices: [1],
    }) } }] });
    const input = {
      subject: subjectFromParsedListing({ images: [], agents: [], warnings: [], confidence: "high", bedrooms: 4 }, false),
      comps: COMPS,
      band: { weeklyMin: 1450, weeklyMax: 1650, weeklyMidpoint: 1550, compCount: 6, featuredComps: [] },
    };
    const first = await positionLeaseAppraisal(input);
    expect(first.fallbackBasis).toHaveLength(64);
    const previous = { ...first.band, weeklyMidpoint: 2000, fallbackBasis: first.fallbackBasis, positioning: first.positioning! };
    const repeat = await positionLeaseAppraisal({ ...input, comps: [...COMPS].reverse(), previous });
    expect(repeat.band.weeklyMidpoint).toBe(first.band.weeklyMidpoint);
    expect(repeat.selectedCompListingIds).toBeNull();
    expect(complete).toHaveBeenCalledTimes(1);
    await positionLeaseAppraisal({ ...input, comps: [{ ...COMPS[0], weeklyRent: 1600 }, ...COMPS.slice(1)], previous });
    expect(complete).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllEnvs();
  }
});
