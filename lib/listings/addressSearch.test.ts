import { expect, it } from "vitest";
import { addressSearch, apartmentNumber, candidateUnitConflict, exactAddressCandidate, exactSavedAddress, propertyCandidates, streetOnly } from "./addressSearch";
import type { PropertyCandidate } from "./propertyLookupTypes";

const row = { property_address: "78 Sample Street", suburb: "Manly", state: "NSW", postcode: "2095" };
const address = "78 Sample Street, Manly, NSW 2095";
const profile: PropertyCandidate = { ...row, source: "domain", address, streetAddress: row.property_address };

it("matches an explicit trailing unit in a search, saved row or candidate without treating it as a building", () => {
  const unitAddress = "78 Sample Street, Unit 6";
  const full = unitAddress + ", Manly NSW 2095";
  const slash = "6/78 Sample St, Manly NSW 2095";
  const unit = { ...profile, streetAddress: unitAddress, address: full };
  expect(apartmentNumber(full)).toBe("6");
  expect(propertyCandidates(full, [profile, unit], true).matchingUnits).toEqual([unit]);
  expect(exactAddressCandidate(full, [profile, unit])).toBe(unit);
  expect(exactAddressCandidate(slash, [profile, unit])).toBe(unit);
  expect(exactAddressCandidate(address, [profile, unit])).toBeNull();
  expect(exactSavedAddress(slash, { ...row, property_address: unitAddress })).toBe(true);
  expect(candidateUnitConflict({ ...unit, streetAddress: "6/78 Sample Street" })).toBe(false);
  expect(candidateUnitConflict({ ...unit, streetAddress: "7/78 Sample Street" })).toBe(true);
  expect(candidateUnitConflict({ ...unit, streetAddress: "6/78 Sample Street, Unit 7" })).toBe(true);
  for (const query of [full, slash]) {
    const search = addressSearch(query);
    const filter = new RegExp(search.streetPattern, "i");
    for (const property_address of [unitAddress, "6/78 Sample Street", "Unit 6, 78 Sample Street"]) {
      expect(filter.test(property_address)).toBe(true);
      expect(search.matches({ ...row, property_address })).toBe(true);
    }
    for (const wrong of ["78 Sample Street", "78 Sample Street, Unit 16", "78 Sample Street, Unit 6A", "76 Sample Street, Unit 6"]) {
      expect(filter.test(wrong)).toBe(false);
    }
  }
});
it("keeps the US building first in a saved ZIP+4 lookup", () => {
  const search = addressSearch("616 N Croft Ave, Apt 2, West Hollywood CA 90048-1234", "US");
  expect(search.street).toBe("616 N Croft Ave");
  expect(search.matches({ property_address: "616 N Croft Ave Apt 2", suburb: "West Hollywood", state: "CA", postcode: "90048-1234" })).toBe(true);
});

it.each(["78 Sample", "78 SAMPLE St.", address, "78 Sample St Manly NSW 2095", address + ", Australia"])("finds a saved address for %s", term => {
  const query = addressSearch(term);
  expect(query.matches(row)).toBe(true);
  expect(query.street.toLowerCase()).not.toContain("manly");
});
it("checks suburb, postcode and unit number without merging neighbours", () => {
  const query = addressSearch(address);
  expect(query.matches({ ...row, suburb: "East Manly" })).toBe(false);
  expect(query.matches({ ...row, postcode: "2519" })).toBe(false);
  expect(query.matches({ ...row, property_address: "6/" + row.property_address })).toBe(false);
  expect(query.matches({ ...row, property_address: "78 Sample Street, Manly" })).toBe(true);
  expect(addressSearch("Unit 6, 78 Sample St, Manly NSW 2095").matches({ ...row, property_address: "16/78 Sample Street" })).toBe(false);
  expect(addressSearch("Unit 6, 78 Sample St, Manly NSW 2095").matches({ ...row, property_address: "6/78 Sample Street" })).toBe(true);
});
it("only imports one exact, complete profile without a second choice", () => {
  expect(exactAddressCandidate("78 Sample St, Manly NSW 2095", [profile])).toBe(profile);
  expect(exactAddressCandidate(address, [{ ...profile, partialMatch: true }])).toBeNull();
  expect(exactAddressCandidate(address, [{ ...profile, postcode: "" }])).toBeNull();
  expect(exactAddressCandidate(address, [{ ...profile, streetAddress: "6/" + profile.streetAddress }])).toBeNull();
  expect(exactAddressCandidate(address, [profile, profile])).toBeNull();
  expect(exactAddressCandidate("78 Sample", [profile])).toBeNull();
  expect(exactAddressCandidate("78 Sample Street, Manly NSW 2519", [profile])).toBeNull();
  expect(exactAddressCandidate(address, [{ ...profile, address: "6/" + address, streetAddress: "6/78 Sample Street" }])).toBeNull();
});

it("chooses one exact unit among neighbours without guessing a building, reversed unit or conflicting postcode", () => {
  const unit = { ...profile, streetAddress: "34/68-82 Graham Road", suburb: "Highett", state: "VIC", postcode: "3190", address: "34/68-82 Graham Road, Highett VIC 3190" };
  const building = { ...unit, streetAddress: "68-82 Graham Road" };
  const other = { ...unit, streetAddress: "134/68-82 Graham Road" };
  const matches = [other, building, unit];
  expect(exactAddressCandidate("Unit 34, 68–82 Graham Rd, Highett VIC 3190", matches)).toBe(unit);
  expect(exactAddressCandidate("68–82 Graham Rd, Highett VIC 3190", matches)).toBeNull();
  expect(exactAddressCandidate("34/68-82 Graham Rd Highett VIC 3191", matches)).toBeNull();
  expect(exactAddressCandidate("68/34 Graham Rd Highett VIC 3190", matches)).toBeNull();
  expect(exactAddressCandidate(address, [profile, { ...profile, streetAddress: "79 Sample Street" }])).toBe(profile);
  expect(apartmentNumber("Unit 907, 2-10 Greenslopes St")).toBe("907");
  expect(apartmentNumber("G04/12 Major Street")).toBe("G04");
  expect(apartmentNumber("16A Monmouth Street")).toBeUndefined();
  expect(streetOnly("23/261 Sheridan St, Cairns North QLD 4870, Australia, Cairns North", "Cairns North")).toBe("23/261 Sheridan St");
});

it("distinguishes a lettered house from the neighbour, parent number and unrelated units", () => {
  const cowper = (number: string) => ({ ...profile, streetAddress: number + " Cowper Street", suburb: "Fairy Meadow", postcode: "2519", address: number + " Cowper Street, Fairy Meadow NSW 2519" });
  const exact = cowper("22a");
  const results = [cowper("22"), cowper("22B"), cowper("2/24"), exact];
  expect(exactAddressCandidate("22A Cowper St, Fairy Meadow NSW 2519", results)).toBe(exact);
  expect(exactAddressCandidate(exact.address, [...results, cowper("1/22A")])).toBeNull();
  expect(exactAddressCandidate(exact.address, results.slice(0, 3))).toBeNull();
});
