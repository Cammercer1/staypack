import { describe, expect, it } from "vitest";
import { applyLeaseAppraisalCompSelection, defaultSelectedCompListingIds, orderLeaseAppraisalCompPool, resolveSelectedRentalComps } from "@/lib/lease-appraisal/leaseAppraisalData";
import type { ParsedListing } from "@/lib/types";

function parsedWithRentalComps(count: number): ParsedListing {
  return {
    address: "1/32-38 Dutruc Street, Randwick",
    suburb: "Randwick",
    propertyType: "apartment",
    bedrooms: 3,
    bathrooms: 2,
    images: [],
    agents: [],
    confidence: "high",
    warnings: [],
    rentalComps: Array.from({ length: count }, (_, index) => ({
      address: `${index + 1}/10 Example Street, Randwick`,
      suburb: "Randwick",
      propertyType: "apartment",
      weeklyRent: 900 + index * 10,
      listingUrl: `https://example.com/rent-${index}`,
    })),
  };
}

describe("applyLeaseAppraisalCompSelection", () => {
  it("retains saved relisting selections as one canonical property", () => {
    const parsed = parsedWithRentalComps(6);
    const first = parsed.rentalComps![0]!;
    parsed.rentalComps!.push({ ...first, listingUrl: "https://example.com/relisted" });
    const result = applyLeaseAppraisalCompSelection(parsed, [first.listingUrl!, "https://example.com/relisted"]);
    expect(result.rentalAppraisal?.selectedCompListingIds).toEqual([first.listingUrl]);
    expect(orderLeaseAppraisalCompPool(result)).toHaveLength(6);
    expect(resolveSelectedRentalComps(result)).toHaveLength(1);
  });
  it("prioritises local matching properties over cheaper nearby properties", () => {
    const parsed = parsedWithRentalComps(6);
    parsed.domainAvm = { rentalEstimate: { weeklyRent: 565, confidence: "high" } } as ParsedListing["domainAvm"];
    parsed.rentalComps!.push(...[600, 610, 640, 670].map((weeklyRent, i) => ({
      ...parsed.rentalComps![0]!, address: `${i + 1}/20 Nearby Street`, suburb: "Another suburb", weeklyRent, listingUrl: `https://example.com/nearby-${i}`,
    })));
    expect(defaultSelectedCompListingIds(parsed)).toEqual(expect.arrayContaining(Array.from({ length: 6 }, (_, i) => `https://example.com/rent-${i}`)));
  });
  it("keeps candidate pool count separate from the six featured comps", () => {
    const parsed = parsedWithRentalComps(18);
    const selected = Array.from(
      { length: 6 },
      (_, index) => `https://example.com/rent-${index}`,
    );

    const result = applyLeaseAppraisalCompSelection(parsed, selected);

    expect(result.rentalAppraisal?.compCount).toBe(18);
    expect(result.rentalAppraisal?.featuredCompCount).toBe(6);
    expect(result.rentalAppraisal?.selectedCompListingIds).toHaveLength(6);
  });
});

describe("rental shortlists", () => {
  it("keeps identifiable five-bedroom houses, including a local rent well outside the guide, without padding", () => {
    const listing: ParsedListing = {
      ...parsedWithRentalComps(0), address: "11 Dalmont Street", propertyType: "house", suburb: "Highett",
      bedrooms: 5, bathrooms: 3, carSpaces: 2,
      domainAvm: { rentalEstimate: { weeklyRent: 1850, confidence: "high" } } as ParsedListing["domainAvm"],
      rentalComps: [590, 925, 1750, 1995, 1800, 1695].map((weeklyRent, i) => ({
        address: i === 4 ? "Address available on request, Highett" : `${i + 1} Example Street`,
        suburb: [2,3].includes(i) ? "Cheltenham" : "Highett", propertyType: "house",
        bedrooms: i === 0 || i === 5 ? 4 : 5, bathrooms: i === 0 ? 1 : 3, carSpaces: 2, weeklyRent,
      })),
    };
    const ids = defaultSelectedCompListingIds(listing);
    expect(ids).toHaveLength(3);
    expect(orderLeaseAppraisalCompPool(listing)).toHaveLength(6);
    const result = applyLeaseAppraisalCompSelection(listing, ids);
    expect(resolveSelectedRentalComps(result).map(c => c.weeklyRent)).toEqual([925, 1750, 1995]);
  });

  it("prioritises other units in the same building and uses proximity, size and freshness when known", () => {
    const listing = parsedWithRentalComps(4);
    Object.assign(listing, { latitude: -33.91, longitude: 151.24, floorAreaSqm: 85 });
    const [stale, near, same, far] = listing.rentalComps!;
    Object.assign(stale, { floorAreaSqm: 45, updateAgeDays: 123 });
    Object.assign(near, { latitude: -33.911, longitude: 151.24, floorAreaSqm: 87, updateAgeDays: 2 });
    same.address = "8/32–38 Dutruc St, Randwick";
    Object.assign(far, { latitude: -34.12, longitude: 151.21 });
    expect(orderLeaseAppraisalCompPool(listing).map(c => c.address)).toEqual([same, near, stale, far].map(c => c.address));
  });
});
