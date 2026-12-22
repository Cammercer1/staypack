import { expect, it } from "vitest";
import { advertisedCondition, advertisedFloorArea, australianLocation } from "./rentalPropertyFacts";
import { apifyReaRecordToRentalComp } from "./parseApifyReaListings";
import { rankRentalCompsForSubject, rentalRankingInput } from "./rankRentalCompsForSubject";
import { rentalEvidenceSummary } from "@/lib/lease-appraisal/rentalEvidenceSummary";

it("only uses explicit, consistent whole-home condition and internal area claims", () => {
  expect(advertisedCondition({ title: "Brand-new 2-bedroom apartment" })).toBe("new");
  expect(advertisedCondition({ title: "Beautifully renovated home" })).toBe("renovated");
  expect(advertisedCondition({ description: "In its original condition." })).toBe("original");
  for (const description of ["Not a renovated home", "Brand new kitchen. Original floors.", "Kitchen in original condition.", "Potential for a brand new house", "Brand new house. In original condition."]) {
    expect(advertisedCondition({ description })).toBeUndefined();
  }
  for (const description of ["1,213 m² of land", "72 sqm balcony", "Floor area 80 m2. Internal area 70 sqm.", "Lot of 612 m² with a pool"]) {
    expect(advertisedFloorArea({ description })).toBeUndefined();
  }
  expect(advertisedFloorArea({ description: "Internal floor area: 72.5 m² on 1,213 sqm of land" })).toBe(72.5);
  expect(advertisedFloorArea({ description: "72 sqm of internal living" })).toBe(72);
  const record = { address: "3 Test St", price: "$900 per week", title: "Renovated throughout", description: "Floor area 88m²", landSize: 650 };
  expect(apifyReaRecordToRentalComp(record)).toMatchObject({ floorAreaSqm: 88, advertisedCondition: "renovated" });
  expect(apifyReaRecordToRentalComp({ ...record, floorArea: 84 })?.floorAreaSqm).toBe(84);
});

it("compares physical facts from one valid pin and an exact subject profile", () => {
  const input = rentalRankingInput({
    address: "34/68-82 Graham Road", suburb: "Highett", latitude: -33, bedrooms: 2, bathrooms: 1,
    description: "Renovated throughout", landAreaSqm: 1213, images: [], agents: [], warnings: [], confidence: "high",
    domainAvm: { latitude: -37.95, longitude: 145.04, floorAreaSqm: 72, address: "34/68-82 Graham Road", urlSlug: "test", matchedAt: "", comparableSales: [] },
  });
  expect(input).toMatchObject({ latitude: -37.95, longitude: 145.04, floorAreaSqm: 72, advertisedCondition: "renovated" });
  expect(australianLocation({ latitude: 0, longitude: 0 })).toBeUndefined();
  const near = { address: "1 Test Street", suburb: "Cheltenham", bedrooms: 2, bathrooms: 1, latitude: -37.953, longitude: 145.04, weeklyRent: 600 };
  const far = { ...near, address: "2 Other Road", suburb: "Highett", latitude: -38 };
  const match = { ...near, address: "3 Other Road", floorAreaSqm: 75, advertisedCondition: "renovated" as const };
  const smaller = { ...near, floorAreaSqm: 38 };
  const original = { ...near, advertisedCondition: "original" as const };
  expect(rankRentalCompsForSubject([far, original, smaller, near, match], input)).toEqual([match, near, original, smaller, far]);
  expect(rentalEvidenceSummary(match, input)).toContain("0.3 km away · Matching beds and baths · 75 m² · Advertised as renovated");
});

it("keeps same-building evidence visible without putting an extra bathroom ahead of a nearby exact layout", () => {
  const input = { address: "907/2-10 Greenslopes Street", suburb: "Cairns North", bedrooms: 2, bathrooms: 1, latitude: -16.91, longitude: 145.75 };
  const same = { ...input, address: "2/2-10 Greenslopes St", weeklyRent: 700, bathrooms: 2 };
  const near = { ...input, address: "1/22 Other Street", weeklyRent: 425, latitude: -16.911 };
  expect(rankRentalCompsForSubject([same, near], input)).toEqual([near, same]);
  expect(rentalEvidenceSummary(same, input, 440)).toBe("Same building · 1 extra bathroom · 59% above selected median");
  expect(rentalEvidenceSummary({ ...near, weeklyRent: 925 }, input, 1600)).toContain("42% below selected median");
});

it("calls out a material size difference only when the subject and rental both have floor areas", () => {
  const unit = { address: "13/68-82 Graham Road", suburb: "Highett", weeklyRent: 510, floorAreaSqm: 48 };
  const subject = { address: "34/68-82 Graham Road", suburb: "Highett", floorAreaSqm: 72 };
  expect(rentalEvidenceSummary(unit, subject)).toBe("Same building · 48 m² (33% smaller)");
  expect(rentalEvidenceSummary(unit, {})).toBe("48 m²");
  expect(rentalEvidenceSummary({ ...unit, floorAreaSqm: 305 }, { floorAreaSqm: 236 })).toBe("305 m² (29% larger)");
  expect(rentalEvidenceSummary({ ...unit, floorAreaSqm: 187 }, { floorAreaSqm: 236 })).toBe("187 m² (21% smaller)");
});

it("recognises whole-property descriptions and internal measurements without inferring from rooms or land", () => {
  expect(advertisedCondition({ title: "Brand-new family home" })).toBe("new");
  expect(advertisedCondition({ description: "The home has been fully renovated" })).toBe("renovated");
  expect(advertisedCondition({ title: "Well maintained apartment" })).toBe("well maintained");
  expect(advertisedCondition({ title: "Updated throughout" })).toBe("updated");
  expect(advertisedFloorArea({ description: "<b>Internal area:</b> approx. 72&nbsp;m&sup2;" })).toBe(72);
  expect(advertisedFloorArea({ description: "72m² internal" })).toBe(72);
  for (const description of ["New kitchen", "Could be a brand-new home", "Updated bathroom", "New house next door", "Partially renovated apartment"]) {
    expect(advertisedCondition({ description })).toBeUndefined();
  }
  for (const description of ["Garage floor area 24 sqm", "92 sqm internal courtyard", "Gross floor area 220m²", "Internal area 95m² including parking"]) {
    expect(advertisedFloorArea({ description })).toBeUndefined();
  }
});
