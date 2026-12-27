import { sameReviewedProperty } from "@/lib/str-calculator/propertyReviewIdentity";
import type { FinalReportJson, Listing } from "@/lib/types";

/** Content changes invalidate both references used by delivery and the saved document. */
export function invalidateReportPdf<
  T extends { assets?: Record<string, unknown> },
>(document: T): T {
  return { ...document, assets: { ...document.assets, pdf_url: "" } };
}

export function preserveReportImages(document: FinalReportJson | null, reviewedListing?: Listing) {
  // Rebuilding an older enquiry can follow a correction to a different unit.
  // Keep the agent's selection only when it belongs to the reviewed dwelling.
  if (reviewedListing && document?.property) {
    const { address, suburb, state, postcode } = document.property;
    const saved = { property_address: address, suburb, state, postcode, country: document.market?.country ?? reviewedListing.country };
    if (!sameReviewedProperty(saved, reviewedListing)) return null;
  }
  return document?.property
    ? {
        hero_image_url: document.property.hero_image_url,
        selected_image_urls: document.property.selected_image_urls,
      }
    : null;
}
