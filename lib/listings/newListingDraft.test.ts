import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { newListingFormSchema, appraisalListingFormSchema, valuesFromListing } from "./newListingDraft";

const values = valuesFromListing(createLintRegressionFixtures().listing);
it("requires complete appraisal details before creating a rental, leaving general drafts optional", () => {
  const incomplete = { ...values, postcode: "", state: " ", suburb: "", property_type: "", bedrooms: "0" };
  expect(newListingFormSchema.safeParse(incomplete).success).toBe(true);
  const result = appraisalListingFormSchema.safeParse(incomplete);
  expect(result.error?.issues.map(issue => issue.path[0]).sort()).toEqual(["bedrooms", "postcode", "property_type", "state", "suburb"]);
  expect(appraisalListingFormSchema.safeParse(values).success).toBe(true);
});
