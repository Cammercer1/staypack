import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { newListingFormSchema, appraisalListingFormSchema, newListingPayload, valuesFromListing } from "./newListingDraft";

const values = valuesFromListing(createLintRegressionFixtures().listing);
it("requires complete appraisal details before creating a rental, leaving general drafts optional", () => {
  const incomplete = { ...values, postcode: "", state: " ", suburb: "", property_type: "", bedrooms: "0" };
  expect(newListingFormSchema.safeParse(incomplete).success).toBe(true);
  const result = appraisalListingFormSchema.safeParse(incomplete);
  expect(result.error?.issues.map(issue => issue.path[0]).sort()).toEqual(["bedrooms", "postcode", "property_type", "state", "suburb"]);
  expect(appraisalListingFormSchema.safeParse(values).success).toBe(true);
});

it("cleans imported fields without losing original source text or treating formatting as a move", () => {
  const listing = createLintRegressionFixtures().listing;
  listing.property_address = "7/19 Pine Street, Randwick";
  listing.suburb = "Randwick";
  listing.longitude = 151.24;
  listing.listing_description = "<p>Two bedrooms<br />One bathroom</p><p>Parking &amp; storage</p>";
  listing.scraped_listing_json!.description = listing.listing_description;
  const review = valuesFromListing(listing);
  expect(review.property_address).toBe("7/19 Pine Street");
  expect(review.listing_description).toBe("Two bedrooms\nOne bathroom\n\nParking & storage");
  const saved = newListingPayload(listing, review, []);
  expect(saved.longitude).toBe(151.24);
  expect(saved.scraped_listing_json?.description).toContain("<br />");
  expect(newListingPayload(listing, { ...review, property_address: "8/19 Pine Street" }, []).longitude).toBeNull();
});
