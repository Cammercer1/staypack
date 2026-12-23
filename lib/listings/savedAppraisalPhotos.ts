import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ProposalError } from "@/lib/digital-proposals/errors";
import { matchedPropertyProfile } from "@/lib/domain-avm/refreshPropertyProfile";
import { marketForCountry } from "@/lib/property-market";
import { MAX_REPORT_IMAGES } from "@/lib/reports/constants";
import type { Listing } from "@/lib/types";
import { appraisalPhotoGallery, withAppraisalPhotoDefaults, type ReviewedProperty } from "./appraisalPhotos";
import { MAX_LANDING_IMAGES } from "./collateralImageLimits";
import { detectFloorPlans } from "./detectFloorPlans";
import { getMetaKeyForUrl } from "./listingImageMeta";
import { lookupMediaSchema, type LookupMedia } from "./propertyLookupTypes";
import { findSoldPhotos } from "./soldListingPhotos";

// Older importers selected the entire ordered prefix, including
// unclassified plans. Check before classification. An edited set stays intact.
function importedAll(listing: Listing) {
  const lookup = listing.scraped_listing_json?.propertyLookup;
  const selected = listing.selected_image_urls ?? [];
  if (!lookup || (lookup.source !== "url" && !lookup.activeListingId) || selected.length <= MAX_REPORT_IMAGES ||
      listing.hero_image_url !== selected[0]) return false;
  const original = lookup.media.filter(item => item.role === "photo" && item.current).slice(0, MAX_LANDING_IMAGES);
  return original.length === selected.length && original.every((item, i) => item.url === selected[i]);
}

function withMedia(listing: Listing, media: LookupMedia[]): Listing {
  const source = listing.scraped_listing_json!;
  return { ...listing, scraped_listing_json: { ...source,
    propertyLookup: { ...source.propertyLookup!, media },
  } };
}

function combineMedia(listing: Listing, incoming: LookupMedia[]) {
  const saved = listing.scraped_listing_json!.propertyLookup!;
  const { latest, date } = appraisalPhotoGallery(withMedia({ ...listing, selected_image_urls: [],
    uploaded_image_urls: [], hero_image_url: null }, incoming));
  const oldDate = appraisalPhotoGallery(listing).date;
  if (!latest.length) return;
  // An undated URL import may be an active advert. Keep its selected gallery
  // available, and don't replace a live listing with an old historical sale.
  if (!latest[0].current && (!date || (oldDate && date < oldDate) || saved.activeListingId ||
      (saved.source === "url" && Date.parse(date) < Date.now() - 365 * 86400000))) return;
  const merged = new Map<string, LookupMedia>();
  for (const item of incoming) merged.set(getMetaKeyForUrl(item.url), item);
  for (const item of saved.media) {
    const key = getMetaKeyForUrl(item.url);
    if (!merged.has(key) || item.role === "floor_plan") merged.set(key, { ...item, current: false });
  }
  return [...merged.values()];
}

// Carry only server-verified media through confirmation, avoiding another paid
// search or a write to the property. Bind it to the agency, property and revision.
function sign(listing: Listing, payload: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(JSON.stringify(["appraisal-media-v1", listing.agency_id, listing.id, listing.updated_at, payload])).digest();
}

const snapshot = z.object({ expires: z.number(), media: z.array(lookupMediaSchema) });

export async function confirmedAppraisalPhotos(listing: Listing, token?: string): Promise<Listing> {
  if (!token) return detectFloorPlans(listing);
  const invalid = new ProposalError("The property photos changed or expired. Reopen the property to review them.", 409);
  const [signature, payload, extra] = token.split(".");
  if (extra !== undefined || !payload || !listing.scraped_listing_json?.propertyLookup ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY) throw invalid;
  const expected = sign(listing, payload);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid;
  const review = snapshot.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  if (review.expires <= Date.now()) throw invalid;
  return withMedia(listing, review.media);
}

export async function reviewSavedAppraisalPhotos(listing: Listing): Promise<ReviewedProperty> {
  const lookup = listing.scraped_listing_json?.propertyLookup;
  const legacy = importedAll(listing);
  const original = await detectFloorPlans(listing);
  let reviewed: ReviewedProperty = original;
  const age = Date.now() - Date.parse(lookup?.matchedAt ?? "");
  const checkedRecently = lookup?.source === "domain" && age >= 0 && age < 86400000;
  if (lookup && !checkedRecently && listing.status === "active" && listing.property_address &&
      listing.suburb && listing.state && listing.postcode && marketForCountry(listing.country).country === "AU" &&
      process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const signal = AbortSignal.timeout(9500);
    try {
      const match = await matchedPropertyProfile(listing, { signal, findSoldPhotos: subject => findSoldPhotos(subject, signal) });
      const media = combineMedia(original, match.scraped_listing_json?.propertyLookup?.media ?? []);
      if (media && JSON.stringify(media) !== JSON.stringify(lookup.media)) {
        const checked = await detectFloorPlans(withMedia(original, media));
        const verified = snapshot.parse({ expires: Date.now() + 3600000, media: checked.scraped_listing_json!.propertyLookup!.media });
        const payload = Buffer.from(JSON.stringify(verified)).toString("base64url");
        if (payload.length < 180000) reviewed = { ...checked, photoReviewToken: sign(listing, payload).toString("base64url") + "." + payload };
      }
    } catch {
      // A slow provider, partial address or mismatched unit must never block the saved library.
      console.warn("Using saved appraisal photos after an unavailable refresh");
    }
  }
  const previous = withAppraisalPhotoDefaults(reviewed);
  if (!legacy) return previous;
  return { ...withAppraisalPhotoDefaults(reviewed, true), importedSelection: previous.selected_image_urls ?? [] };
}
