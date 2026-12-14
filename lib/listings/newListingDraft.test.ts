import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { newListingFormSchema, rentalListingFormSchema, valuesFromListing } from "./newListingDraft";

const values = valuesFromListing(createLintRegressionFixtures().listing);
it("requires complete appraisal details before creating a rental, leaving general drafts optional", () => {
  const incomplete = { ...values, postcode: "", state: " ", suburb: "", property_type: "", bedrooms: "0" };
  expect(newListingFormSchema.safeParse(incomplete).success).toBe(true);
  const result = rentalListingFormSchema.safeParse(incomplete);
  expect(result.error?.issues.map(issue => issue.path[0]).sort()).toEqual(["bedrooms", "postcode", "property_type", "state", "suburb"]);
  expect(rentalListingFormSchema.safeParse(values).success).toBe(true);
});
