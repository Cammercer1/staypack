import { expect, it } from "vitest";
import { addressSearch, exactAddressCandidate } from "./addressSearch";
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
