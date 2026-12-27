import { expect, it } from "vitest";
import { normalizeAuUnitAddress, propertyAddressSearchPattern, sameProperty } from "./propertyIdentity";
const ascot = {
  property_address: "18/8-12 Ascot Street",
  suburb: "Kensington",
  state: "NSW",
  postcode: "2033",
};
it.each([
  "Unit 18 / 8–12 Ascot St.",
  "Unit 18, 8–12 Ascot St., Kensington NSW 2033",
  "Apt. 18, 8–12 Ascot Street",
  "8–12 Ascot Street, Unit 18",
  "8-12 Ascot St., Apartment 18, Kensington NSW 2033",
  "18/8-12 Ascot Street, Kensington NSW 2033",
  "18/8-12 Ascot Street , Kensington NSW 2033",
  "18/8-12 Ascot Street Kensington NSW 2033 Australia",
])("recognizes the same unit: %s", (property_address) => {
  expect(
    sameProperty(ascot, {
      property_address,
      suburb: "Kensington",
      postcode: "2033",
    }),
  ).toBe(true);
});
it("matches provider whitespace before the locality separator in either direction", () => {
  const selected = {
    property_address: "24 South Esplanade",
    suburb: "Glenelg",
    state: "SA",
    postcode: "5045",
  };
  const returned = {
    property_address: "24 South Esplanade , Glenelg SA 5045",
  };
  expect(sameProperty(selected, returned)).toBe(true);
  expect(sameProperty(returned, selected)).toBe(true);
  expect(
    sameProperty(selected, {
      property_address: "25 South Esplanade , Glenelg SA 5045",
    }),
  ).toBe(false);
  expect(
    sameProperty(selected, {
      property_address: "1/24 South Esplanade , Glenelg SA 5045",
    }),
  ).toBe(false);
  expect(
    sameProperty(selected, {
      property_address: "24 South Esplanade , Glenelg SA 5046",
    }),
  ).toBe(false);
});
it.each([
  "6/8-12 Ascot Street",
  "18/8 Ascot Street",
  "8-12 Ascot Street",
  "18A/8-12 Ascot Street",
  "Unit 18, 8A-12 Ascot Street",
  "Unit 18, 8-12 Ashton Street",
  "Unit 18, 8 Ascot Street",
  "Unit 18, 12 Ascot Street",
  "Unit 18, Ascot Street",
  "8-12 Ascot Street, Unit 19",
  "8-12 Ascot Street, Unit 18B",
  "8-12 Ascot Street, Unit 18, Apt 19",
  "18/8-12 Ascot Street, Unit 19",
])("does not merge distinct addresses: %s", (property_address) => {
  expect(sameProperty(ascot, { ...ascot, property_address })).toBe(false);
});
it("retains the full street for a comma-separated unit, even when both homes have the same unit number", () => {
  const first = { property_address: "Unit 2, 22A Cowper Street", suburb: "Fairy Meadow", postcode: "2519" };
  expect(sameProperty(first, { ...first, property_address: "2/22A Cowper Street" })).toBe(true);
  for (const street of ["Unit 2, 22 Cowper Street", "Unit 2, 22A Cowper Road", "Unit 2, 24 Cowper Street", "22A Cowper Street"]) {
    expect(sameProperty(first, { ...first, property_address: street })).toBe(false);
  }
  expect(normalizeAuUnitAddress("22A Cowper Street, Fairy Meadow NSW 2519")).toBe("22A Cowper Street, Fairy Meadow NSW 2519");
  expect(normalizeAuUnitAddress("Unit 2, Building A")).toBe("Unit 2, Building A");
  expect(sameProperty({ ...first, property_address: "Unit 2, Building A" }, { ...first, property_address: "Unit 2, Building B" })).toBe(false);
});
it("keeps the apartment in a US ZIP+4 address", () => {
  const us = { country: "US", property_address: "616 N Croft Ave, Apt 2", suburb: "West Hollywood", state: "CA", postcode: "90048-1234" };
  expect(sameProperty(us, { ...us, property_address: "616 N Croft Avenue Apartment 2", postcode: "90048" })).toBe(true);
  expect(sameProperty(us, { ...us, property_address: "616 N Croft Ave, Apt 12" })).toBe(false);
  expect(sameProperty(us, { ...us, property_address: "616 N Croft Ave" })).toBe(false);
});
it("never interprets an explicit trailing unit as the whole building", () => {
  const house = { ...ascot, property_address: "22A Cowper Street" };
  for (const unit of ["Unit 2", "Apt. 2", "Apartment G04", "Unit Two", "Unit 2/3", "Unit 2 extra"]) {
    expect(sameProperty(house, { ...house, property_address: house.property_address + ", " + unit })).toBe(false);
  }
  expect(normalizeAuUnitAddress("22A Cowper Street, Apt. G04, Fairy Meadow NSW 2519")).toBe("G04/22A Cowper Street, Fairy Meadow NSW 2519");
  expect(normalizeAuUnitAddress("22A Cowper Street, 2")).toBe("22A Cowper Street, 2");
  expect(normalizeAuUnitAddress("22A Cowper Street, Unit Two")).toBe("22A Cowper Street, Unit Two");
});
it("requires compatible locality and preserves lettered street numbers", () => {
  expect(sameProperty(ascot, { ...ascot, postcode: "3031" })).toBe(false);
  expect(
    sameProperty(
      { property_address: "12/22A New Street", suburb: "Bondi" },
      { property_address: "12/22 New St", suburb: "Bondi" },
    ),
  ).toBe(false);
  expect(
    sameProperty(
      { property_address: "1 Main St" },
      { property_address: "1 Main Street" },
    ),
  ).toBe(false);
});

it.each(["16 / 8–12 Ashcott St.", "Unit 16, 8-12 Ashcott Street", "16/8‑12 ASHCOTT ST"])("finds a saved address using %s and keeps the unit distinct", query => {
  const search = new RegExp(propertyAddressSearchPattern(query), "i");
  expect(search.test("16/8-12 Ashcott Street")).toBe(true);
  expect(search.test("Unit 16, 8—12 Ashcott St.")).toBe(true);
  expect(search.test("116/8-12 Ashcott Street")).toBe(false);
  expect(search.test("18/8-12 Ashcott Street")).toBe(false);
  expect(search.test("16/8-12 Ashcott Station Road")).toBe(false);
});

it.each([".*", "(Ashcott|Coast)", "%", "A+B", "[1-9]"])("treats punctuation in %s as literal input", query => {
  const search = new RegExp(propertyAddressSearchPattern(query), "i");
  expect(search.test("16/8-12 Ashcott Street")).toBe(false);
  expect(search.test(query)).toBe(true);
});

it("recognizes a unit prefix while the street address is still being typed", () => {
  const search = new RegExp(propertyAddressSearchPattern("Unit 16"), "i");
  expect(search.test("16/8-12 Ashcott Street")).toBe(true);
  expect(search.test("116/8-12 Ashcott Street")).toBe(false);
});
