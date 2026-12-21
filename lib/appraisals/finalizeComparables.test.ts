import { expect, it } from "vitest";
import { finalizeComparables } from "./finalizeComparables";
import { resolveSelectedRentalComps } from "@/lib/lease-appraisal/leaseAppraisalData";
import { resolveSelectedSaleComps } from "@/lib/sales-appraisal/salesAppraisalData";
import { salesEnrichmentFromParsed } from "@/lib/sales-appraisal/salesEnrichmentFromParsed";
import type { ParsedListing } from "@/lib/types";

function sample(): ParsedListing {
  const date = new Date(Date.now() - 86400000).toISOString();
  const rows = Array.from({ length: 8 }, (_, i) => ({
    address: i + 1 + " Local Street",
    suburb: "Manly",
    bedrooms: 3,
    bathrooms: 2,
    propertyType: "house",
    listingUrl: "https://example.test/" + i,
    weeklyRent: 800 + i * 10,
    price: 1350000 + i * 10000,
    saleStatus: "sold" as const,
    soldDate: date,
  }));
  return {
    address: "12 Local Street",
    suburb: "Manly",
    bedrooms: 3,
    bathrooms: 2,
    propertyType: "house",
    country: "AU",
    images: [],
    agents: [],
    warnings: [],
    confidence: "high",
    domainAvm: {
      address: "12 Local Street",
      urlSlug: "manly",
      matchedAt: date,
      comparableSales: [],
      valuation: {
        lowerPrice: 900000,
        midPrice: 1000000,
        upperPrice: 1100000,
        confidence: "high",
        date,
      },
      rentalEstimate: { weeklyRent: 600, confidence: "medium", date },
    },
    rentalComps: rows,
    rentalAppraisal: { weeklyMidpoint: 600 },
    salesAppraisal: { priceMidpoint: 1000000 },
    salesComps: [
      { ...rows[0], saleStatus: "for_sale" },
      { ...rows[1], provider: "domain_avm" },
      ...rows.slice(2),
    ],
  };
}

it("uses confirmed sales and keeps trial figures out of guides and proposal evidence", () => {
  const parsed = sample();
  const result = finalizeComparables(parsed, "sales");
  expect(result.salesAppraisal?.assessment).toMatchObject({
    eligible: 6,
    sample: 6,
    trialMidpoint: 1100000,
  });
  expect(result.salesAppraisal?.priceMidpoint).toBe(1000000);
  expect(resolveSelectedSaleComps(result)).toHaveLength(6);
  expect(
    resolveSelectedSaleComps(result).every(
      (c) => c.saleStatus === "sold" && !c.provider,
    ),
  ).toBe(true);
  expect(JSON.stringify(salesEnrichmentFromParsed(result))).not.toMatch(
    /assessment|trialMidpoint/,
  );
  expect(result.rentalAppraisal).toBe(parsed.rentalAppraisal);
});

it("does not fill empty sales selections with asking prices", () => {
  const parsed = sample();
  parsed.salesComps = parsed.salesComps?.slice(0, 2);
  const result = finalizeComparables(parsed, "sales");
  expect(result.salesAppraisal?.assessment?.suggestedIds).toEqual([]);
  expect(resolveSelectedSaleComps(result)).toEqual([]);
  result.salesAppraisal!.selectedCompListingIds = [
    parsed.salesComps![0].listingUrl!,
  ];
  expect(resolveSelectedSaleComps(result)).toHaveLength(1);
});

it("uses independent rental evidence and respects an explicit saved selection", () => {
  const parsed = sample();
  const result = finalizeComparables(parsed, "lease");
  const assessment = result.rentalAppraisal!.assessment!;
  expect(result.rentalAppraisal!.weeklyMidpoint).toBe(600);
  expect(assessment.local).toBeGreaterThan(800);
  expect(assessment.trialMidpoint).toBeUndefined();
  expect(resolveSelectedRentalComps(result)).toHaveLength(6);
  result.rentalAppraisal!.selectedCompListingIds = [
    parsed.rentalComps![7].listingUrl!,
  ];
  expect(resolveSelectedRentalComps(result).map((c) => c.weeklyRent)).toEqual([
    870,
  ]);
  expect(
    finalizeComparables({ ...parsed, country: "US" }, "lease").rentalAppraisal
      ?.assessment,
  ).toBeUndefined();
});
