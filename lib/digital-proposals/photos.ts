import { z } from "zod";
import { appraisalPhotoFilter } from "@/lib/listings/appraisalPhotos";
import { getListingImagePool } from "@/lib/listings/collateralImages";
import { MAX_LANDING_IMAGES } from "@/lib/listings/collateralImageLimits";
import type { Listing } from "@/lib/types";
import { assetUrlSchema } from "./assets";
import type { ProposalData } from "./data";

const photoUrlSchema = assetUrlSchema.refine(value => value.trim().length > 0, "Choose a property photo.");
// imageUrl is a presentation field, rewritten alongside gallery URLs on publication.
const frameSchema = z.object({
  imageUrl: photoUrlSchema,
  edge: z.enum(["top", "bottom"]),
  trim: z.number().int().min(1).max(35),
  focus: z.number().int().min(0).max(100),
}).strict();
export const proposalPhotoSelectionSchema = z.object({
  heroImageUrl: photoUrlSchema,
  gallery: z.array(photoUrlSchema).min(1, "Select at least one property photo.").max(MAX_LANDING_IMAGES),
  frames: z.array(frameSchema).max(MAX_LANDING_IMAGES).optional(),
}).strict().superRefine((selection, ctx) => {
  if (selection.frames?.some(frame => !selection.gallery.includes(frame.imageUrl))) {
    ctx.addIssue({ code: "custom", path: ["frames"], message: "Frame only selected property photos." });
  }
  if (!selection.gallery.includes(selection.heroImageUrl)) ctx.addIssue({ code: "custom", path: ["heroImageUrl"], message: "Include the cover photo in your selected photos." });
});
export type ProposalPhotoSelection = z.infer<typeof proposalPhotoSelectionSchema>;

/** Preserve the report's saved images as choices alongside the current property library. */
export function availableProposalPhotos(
  listing: Pick<Listing, "scraped_listing_json" | "uploaded_image_urls">, data: ProposalData,
  appraisal?: Pick<Listing, "scraped_listing_json" | "listing_image_meta">,
): string[] {
  const plans = new Set(listing.scraped_listing_json?.propertyLookup?.media
    .filter(item => item.role === "floor_plan").map(item => item.url));
  const library = getListingImagePool(listing).filter(url => !plans.has(url));
  const photo = appraisal && appraisalPhotoFilter(appraisal, listing.scraped_listing_json);
  return [...new Set([data.property.heroImageUrl, ...data.property.gallery, ...library])]
    .filter(url => photoUrlSchema.safeParse(url).success && (!photo || photo(url)));
}

/** Only the proposal draft changes; the property library and published versions stay untouched. */
export function withProposalPhotos(data: ProposalData, selection?: ProposalPhotoSelection): ProposalData {
  if (!selection) return data;
  return { ...data, property: { ...data.property, heroImageUrl: selection.heroImageUrl, gallery: [...selection.gallery] } };
}
