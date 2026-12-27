import { afterEach, expect, it, vi } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { lookupDomainProperty, searchDomainProperties } from "./propertyLookup";
import { hasFreshPropertyProfile, refreshPropertyProfile } from "./refreshPropertyProfile";
import { withReviewedStrProfile } from "./profileFreshness";
vi.mock("./propertyLookup", () => ({ lookupDomainProperty: vi.fn(), searchDomainProperties: vi.fn() }));
afterEach(() => vi.resetAllMocks());
function setup() {
  const { listing } = createLintRegressionFixtures();
  listing.scraped_listing_json = { ...listing.scraped_listing_json!, propertyLookup: { source: "domain", profileSlug: "test-property", matchedAt: new Date().toISOString(), media: [{ url: "https://example.test/kept.jpg", role: "photo", current: true }] } };
  const imported = { ...listing, listing_description: "Unreviewed description", scraped_listing_json: { ...listing.scraped_listing_json!, images: ["https://example.test/new.jpg"], propertyLookup: { source: "domain" as const, profileSlug: "test-property", matchedAt: new Date().toISOString(), advertisedSalePrice: "$1,200,000", media: [], features: ["pool"] } } };
  vi.mocked(lookupDomainProperty).mockResolvedValue(imported);
  return { listing, imported };
}
it("refreshes source evidence while preserving listing edits, images and LTR evidence", async () => {
  const { listing } = setup();
  const before = structuredClone(listing);
  const result = await refreshPropertyProfile(listing);
  expect(result.propertyLookup.features).toEqual(["pool"]);
  expect(result.images).toEqual(before.scraped_listing_json!.images);
  expect(result.rentalAppraisal).toEqual(before.scraped_listing_json!.rentalAppraisal);
  expect(result.propertyLookup.media).toEqual(before.scraped_listing_json!.propertyLookup!.media);
  expect(listing).toEqual(before);
  expect(searchDomainProperties).not.toHaveBeenCalled();
});
it("rejects a different property's profile rather than replacing local evidence", async () => {
  const { listing, imported } = setup();
  vi.mocked(lookupDomainProperty).mockResolvedValue({ ...imported, property_address: "999 Different Street" });
  await expect(refreshPropertyProfile(listing)).rejects.toThrow("did not match");
});
it("uses the verified address when there is no stored Domain slug", async () => {
  const { listing } = setup();
  listing.scraped_listing_json!.propertyLookup = undefined;
  vi.mocked(searchDomainProperties).mockResolvedValue([{ source: "domain", slug: "correct-property", streetAddress: listing.property_address!, address: listing.property_address!, suburb: listing.suburb!, state: listing.state!, postcode: listing.postcode! }]);
  await refreshPropertyProfile(listing);
  expect(lookupDomainProperty).toHaveBeenCalledWith(expect.objectContaining({ slug: "correct-property" }));
});
it.each(["Unit 4, 28A Example Street, Manly", "28A Example Street, Unit 4, Manly NSW 2095"])("keeps the full unit and suffix in a saved profile lookup of %s", async address => {
  const { listing, imported } = setup();
  listing.property_address = address;
  listing.scraped_listing_json!.propertyLookup = undefined;
  const streetAddress = "4/28A Example Street";
  vi.mocked(searchDomainProperties).mockResolvedValueOnce([{
    source: "domain", slug: "unit-4", streetAddress, address: streetAddress + ", Manly NSW 2095",
    suburb: "Manly", state: "NSW", postcode: "2095",
  }]);
  vi.mocked(lookupDomainProperty).mockResolvedValueOnce({ ...imported, property_address: streetAddress });
  await refreshPropertyProfile(listing);
  expect(searchDomainProperties).toHaveBeenCalledWith("4/28A Example Street Manly NSW 2095");
  expect(lookupDomainProperty).toHaveBeenCalledWith(expect.objectContaining({ streetAddress }));
});
it("guards a stored profile slug against the building or another trailing unit", async () => {
  const { listing, imported } = setup();
  listing.property_address = "28A Example Street, Unit 4";
  vi.mocked(lookupDomainProperty).mockResolvedValueOnce({ ...imported, property_address: "4/28A Example Street" });
  await refreshPropertyProfile(listing);
  expect(lookupDomainProperty).toHaveBeenCalledWith(expect.objectContaining({ streetAddress: "4/28A Example Street", slug: "test-property" }));
  expect(searchDomainProperties).not.toHaveBeenCalled();
  for (const property_address of ["28A Example Street", "28A Example Street, Unit 5"]) {
    vi.mocked(lookupDomainProperty).mockResolvedValueOnce({ ...imported, property_address });
    await expect(refreshPropertyProfile(listing)).rejects.toThrow("did not match");
  }
});
it("uses reviewed evidence for an equivalent slash unit only", () => {
  const { listing, imported } = setup();
  listing.property_address = "28A Example Street, Unit 4";
  const now = Date.parse(imported.scraped_listing_json.propertyLookup.matchedAt);
  expect(withReviewedStrProfile(listing, { ...imported, property_address: "4/28A Example Street" }, now)).not.toBe(listing);
  for (const property_address of ["28A Example Street", "28A Example Street, Unit 5"]) {
    expect(withReviewedStrProfile(listing, { ...imported, property_address }, now)).toBe(listing);
  }
});
it("caches complete profiles for 24 hours, but refreshes legacy or stale profiles", () => {
  const { listing } = setup();
  expect(hasFreshPropertyProfile(listing)).toBe(false);
  listing.scraped_listing_json!.propertyLookup!.advertisedSalePrice = null;
  expect(hasFreshPropertyProfile(listing)).toBe(true);
  expect(hasFreshPropertyProfile(listing, Date.now() + 86400001)).toBe(false);
});
it("applies only newer evidence from this draft's exact property while preserving its working media", () => {
  const { listing, imported } = setup();
  const now = Date.parse(imported.scraped_listing_json.propertyLookup.matchedAt);
  const shared = structuredClone(listing);
  const merged = withReviewedStrProfile(listing, imported, now);
  expect(merged.scraped_listing_json?.propertyLookup?.features).toEqual(["pool"]);
  expect(merged.scraped_listing_json?.propertyLookup?.media).toEqual(shared.scraped_listing_json?.propertyLookup?.media);
  expect(merged.listing_description).toBe(shared.listing_description);
  expect(listing).toEqual(shared);
  for (const change of [{ agency_id: "other" }, { id: "other" }, { property_address: "999 Other Street" }, { postcode: "9999" }]) {
    expect(withReviewedStrProfile(listing, { ...imported, ...change }, now)).toBe(listing);
  }
  expect(withReviewedStrProfile(listing, imported, now + 86400000)).toBe(listing);
  expect(withReviewedStrProfile(listing, imported, now - 1)).toBe(listing);
  Object.assign(listing.scraped_listing_json!.propertyLookup!, {
    matchedAt: new Date(now + 1).toISOString(), advertisedSalePrice: null, features: ["spa"],
  });
  expect(withReviewedStrProfile(listing, imported, now + 2)).toBe(listing);
});
it("never reuses STR evidence across different comma-separated street addresses in the same unit", () => {
  const { listing, imported } = setup();
  listing.property_address = "Unit 4, 28 Example Street";
  imported.property_address = "Unit 4, 42 Example Street";
  expect(withReviewedStrProfile(listing, imported)).toBe(listing);
});
it("requires lookup to verify the original ranged address, including on later refreshes", async () => {
  const { listing, imported } = setup();
  Object.assign(listing, { property_address: "14A/18-24 Aubrey Street", suburb: "Surfers Paradise", state: "QLD", postcode: "4217" });
  listing.scraped_listing_json!.propertyLookup = undefined;
  vi.mocked(searchDomainProperties).mockResolvedValue([{ source: "domain", slug: "14a-18-aubrey-street", streetAddress: "14A/18 Aubrey Street", address: "14A/18 Aubrey Street, Surfers Paradise QLD 4217", suburb: "Surfers Paradise", state: "QLD", postcode: "4217" }]);
  vi.mocked(lookupDomainProperty).mockResolvedValue({ ...imported, ...listing, scraped_listing_json: imported.scraped_listing_json });
  await refreshPropertyProfile(listing);
  expect(lookupDomainProperty).toHaveBeenLastCalledWith(expect.objectContaining({ slug: "14a-18-aubrey-street", streetAddress: "14A/18-24 Aubrey Street" }));
  listing.scraped_listing_json!.propertyLookup = { ...imported.scraped_listing_json!.propertyLookup!, profileSlug: "14a-18-aubrey-street" };
  await refreshPropertyProfile(listing);
  expect(lookupDomainProperty).toHaveBeenLastCalledWith(expect.objectContaining({ slug: "14a-18-aubrey-street", streetAddress: "14A/18-24 Aubrey Street" }));
  expect(searchDomainProperties).toHaveBeenCalledTimes(1);
});
