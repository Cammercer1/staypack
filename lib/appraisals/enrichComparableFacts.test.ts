import { afterEach, expect, it, vi } from "vitest";
import { enrichComparableFacts } from "./enrichComparableFacts";
import { resolveSelectedRentalComps } from "@/lib/lease-appraisal/leaseAppraisalData";
import type { ParsedListing } from "@/lib/types";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function subject(): ParsedListing {
  return {
    address: "34/68-82 Graham Road", suburb: "Highett", state: "VIC", bedrooms: 2, bathrooms: 1,
    propertyType: "apartment", images: [], agents: [], warnings: [], confidence: "high",
    domainAvm: { urlSlug: "subject", address: "34/68-82 Graham Road, Highett VIC 3190", floorAreaSqm: 72, matchedAt: "", comparableSales: [] },
    rentalAppraisal: { weeklyMin: 480, weeklyMax: 550, weeklyMidpoint: 515, compCount: 8 },
    rentalComps: Array.from({ length: 8 }, (_, i) => ({
      address: (i + 1) + "/8 Test Road, Highett", suburb: "Highett", bedrooms: 2, bathrooms: 1,
      propertyType: "apartment", weeklyRent: 600, listingUrl: "https://example.test/" + i,
    })),
  };
}

it("fills only missing physical facts on the first six and their replacement, re-ranks them and keeps the original guide", async () => {
  const listing = subject();
  const fetcher = vi.fn(async (url: string) => {
    const query = new URL(url).searchParams.get("query")!;
    const unit = query.split("/")[0];
    if (unit === "2") throw new Error("timeout");
    if (url.includes("auto-complete")) {
      return Response.json({ data: [{ address: query, suburb: "Highett", state: "VIC", relativeScore: 100, urlSlug: query }] });
    }
    const displayAddress = query === "subject" ? "34/68-82 Graham Road, Highett VIC 3190"
      : unit === "3" ? "33/8 Test Road, Highett VIC 3190" : query;
    return Response.json({ data: { propertyDetails: {
      address: { displayAddress, suburbName: "Highett", state: "VIC", geolocation: { latitude: -37.95, longitude: 145.04 } },
      bedrooms: 2, type: "apartment", 'internalArea({"unit":"SQUARE_METERS"})': unit === "1" ? 135 : 73,
      rentalEstimate: { weeklyRentEstimate: 1600, rentalFsdConfidence: "High" },
    } } });
  });
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  vi.stubGlobal("fetch", fetcher);
  const result = await enrichComparableFacts(listing, "lease");
  expect(fetcher).toHaveBeenCalledTimes(14);
  expect(result.domainAvm).toMatchObject({ latitude: -37.95, longitude: 145.04, floorAreaSqm: 72 });
  expect(result.rentalComps?.map(c => c.floorAreaSqm)).toEqual([135, undefined, undefined, 73, 73, 73, 73, undefined]);
  expect(result.rentalComps?.[3]).toMatchObject({ weeklyRent: 600, longitude: 145.04 });
  expect(resolveSelectedRentalComps(result)[0].floorAreaSqm).toBe(73);
  expect(result.rentalAppraisal).toMatchObject(listing.rentalAppraisal!);
  expect(listing.rentalComps![0].floorAreaSqm).toBeUndefined();
});

it("skips unsupported or hidden addresses and tolerates failed profile lookups", async () => {
  const listing = subject();
  const fetcher = vi.fn().mockRejectedValue(new Error("unavailable"));
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  const hidden = { ...listing, domainAvm: undefined, rentalComps: [{ ...listing.rentalComps![0], address: "Address withheld, Highett" }] };
  expect(await enrichComparableFacts(hidden, "lease")).toBe(hidden);
  await enrichComparableFacts({ ...listing, country: "US" }, "lease");
  expect(fetcher).not.toHaveBeenCalled();
  expect(await enrichComparableFacts(listing, "lease")).toBe(listing);
  expect(fetcher).toHaveBeenCalledTimes(7);
});

it("keeps a missing floor measurement on refresh without reviving old prices or crossing unit numbers", async () => {
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  const fetcher = vi.fn().mockRejectedValue(new Error("timeout"));
  vi.stubGlobal("fetch", fetcher);
  const fresh = subject();
  const comps = fresh.rentalComps!;
  const previous = comps.map(comp => ({
    ...comp, floorAreaSqm: 48, latitude: -37.95, longitude: 145.04, weeklyRent: 500,
    advertisedCondition: "new" as const,
  }));
  comps[0].address = "1/8 Test Rd, Highett";
  comps[1].address = "19/8 Test Road, Highett";
  comps[2].listingUrl = "https://example.test/relisted";
  comps[3].bathrooms = 2;
  comps[4].floorAreaSqm = 75;
  comps[5].suburb = "Sandringham";
  comps[6].address = "Address withheld, Highett";
  Object.assign(comps[7], { latitude: -37.96, longitude: 145.05 });
  const result = await enrichComparableFacts(fresh, "lease", previous);
  expect(result.rentalComps?.map(c => c.floorAreaSqm)).toEqual([48, undefined, undefined, undefined, 75, undefined, undefined, 48]);
  expect(result.rentalComps![0]).toMatchObject({ latitude: -37.95, longitude: 145.04, weeklyRent: 600 });
  expect(result.rentalComps![0].advertisedCondition).toBeUndefined();
  expect(result.rentalComps![7]).toMatchObject({ latitude: -37.96, longitude: 145.05 });
  expect(result.rentalAppraisal!.weeklyMidpoint).toBe(515);
  expect(comps[0].floorAreaSqm).toBeUndefined();
});

it("skips complete matches on a repeat search and makes no extra profile requests", async () => {
  const fresh = subject();
  Object.assign(fresh, { latitude: -37.95, longitude: 145.04 });
  const previous = fresh.rentalComps!.map(comp => ({
    ...comp, floorAreaSqm: 72, latitude: -37.96, longitude: 145.04,
  }));
  const fetcher = vi.fn();
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  vi.stubGlobal("fetch", fetcher);
  const result = await enrichComparableFacts(fresh, "lease", previous);
  expect(resolveSelectedRentalComps(result).map(c => c.floorAreaSqm)).toEqual(Array(6).fill(72));
  expect(fetcher).not.toHaveBeenCalled();
});

it("adds measurements to sales while preserving the guide and ignoring another unit", async () => {
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  const listing = subject();
  const salesComps = listing.rentalComps!.slice(0, 2).map(c => ({
    ...c, provider: "rea" as const, saleStatus: "sold" as const, soldDate: new Date().toISOString(), price: 598000,
  }));
  const salesAppraisal = { priceMin: 510000, priceMidpoint: 545000, priceMax: 580000,
    selectedCompListingIds: salesComps.map(c => c.listingUrl!) };
  const fresh = { ...listing, salesComps, salesAppraisal };
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
  const previous = salesComps.map((c, i) => ({ ...c, address: i ? "12/8 Test Road, Highett" : c.address,
    price: 650000, floorAreaSqm: 74, advertisedCondition: "new" as const }));
  const result = await enrichComparableFacts(fresh, "sales", previous);
  expect(result.salesComps?.map(c => c.floorAreaSqm)).toEqual([74, undefined]);
  expect(result.salesComps?.[0].price).toBe(598000);
  expect(result.salesComps?.[0].advertisedCondition).toBeUndefined();
  expect(result.salesAppraisal).toMatchObject({ priceMin: 510000, priceMidpoint: 545000, priceMax: 580000 });
});
