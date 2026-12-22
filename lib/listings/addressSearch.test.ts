import { expect, it } from "vitest";
import { addressSearch, apartmentNumber, exactAddressCandidate, streetOnly } from "./addressSearch";
import type { PropertyCandidate } from "./propertyLookupTypes";

const row = { property_address: "78 Sample Street", suburb: "Manly", state: "NSW", postcode: "2095" };
const address = "78 Sample Street, Manly, NSW 2095";
const profile: PropertyCandidate = { ...row, source: "domain", address, streetAddress: row.property_address };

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
