import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ProposalError } from "@/lib/digital-proposals/errors";
import { matchedPropertyProfile } from "@/lib/domain-avm/refreshPropertyProfile";
import { hasFreshPropertyProfile } from "@/lib/domain-avm/profileFreshness";
import { domainAvmSchema } from "@/lib/domain-avm/schema";
import { marketForCountry } from "@/lib/property-market";
import { MAX_REPORT_IMAGES } from "@/lib/reports/constants";
import type { Listing } from "@/lib/types";
import type { AppraisalInputs } from "@/lib/appraisals/workspaceTypes";
import { appraisalPhotoGallery, withAppraisalPhotoDefaults, type ReviewedProperty } from "./appraisalPhotos";
import { MAX_LANDING_IMAGES } from "./collateralImageLimits";
import { detectFloorPlans, type MediaInspections } from "./detectFloorPlans";
import { appraisalMediaKey } from "./appraisalMediaKey";
import { lookupMediaSchema, propertyLookupSourceSchema, type LookupMedia } from "./propertyLookupTypes";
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

// A saved STR address has just been verified during media lookup. Carry the
// evidence needed for the next step without another paid lookup or library write.
const strProfile = z.object({
  propertyLookup: propertyLookupSourceSchema.pick({
    source: true, profileSlug: true, matchedAt: true, features: true,
    advertisedSalePrice: true, advertisedWeeklyRent: true,
  }),
  domainAvm: domainAvmSchema.optional(),
});
type PhotoReviewOptions = { includeProfile?: boolean };

function withMedia(listing: Listing, media: LookupMedia[], profile?: z.infer<typeof strProfile>): Listing {
  const source = listing.scraped_listing_json;
  const lookup = profile?.propertyLookup ?? source?.propertyLookup;
  if (!lookup) throw new ProposalError("Reopen the property to review the photos.", 409);
  return { ...listing, scraped_listing_json: {
    ...(source ?? { images: [], agents: [], warnings: [], confidence: "low" as const }),
    ...(profile && { domainAvm: profile.domainAvm }),
    propertyLookup: { ...lookup, originalAgents: source?.propertyLookup?.originalAgents, media },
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
  for (const item of incoming) merged.set(appraisalMediaKey(item.url), item);
  for (const item of saved.media) {
    const key = appraisalMediaKey(item.url);
    const current = merged.get(key);
    if (!current) merged.set(key, { ...item, current: false });
    else if (item.role !== "photo" && current.role === "photo") {
      merged.set(key, { ...current, role: item.role, planCheck: item.planCheck });
    }
  }
  return [...merged.values()];
}

// Carry server-verified media and STR evidence through confirmation, avoiding another paid
// search or a write to the property. Bind it to the agency, property and revision.
function sign(listing: Listing, payload: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(JSON.stringify(["appraisal-media-v1", listing.agency_id, listing.id, listing.updated_at, payload])).digest();
}

const snapshot = z.object({
  expires: z.number(), media: z.array(lookupMediaSchema).optional(), profile: strProfile.optional(),
  strProfileAttemptedAt: z.number().optional(),
});

function signedReview(listing: Listing, fields: Omit<z.infer<typeof snapshot>, "expires">) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  const verified = snapshot.safeParse({ ...fields, expires: Date.now() + 3600000 });
  if (!verified.success) return;
  const payload = Buffer.from(JSON.stringify(verified.data)).toString("base64url");
  if (payload.length < 180000) return sign(listing, payload).toString("base64url") + "." + payload;
}

export async function confirmedAppraisalPhotos(listing: Listing, token?: string, { includeProfile }: PhotoReviewOptions = {}): Promise<Listing & Pick<AppraisalInputs, "strProfileAttemptedAt">> {
  if (!token) return detectFloorPlans(listing);
  const invalid = new ProposalError("The property photos changed or expired. Reopen the property to review them.", 409);
  const [signature, payload, extra] = token.split(".");
  if (extra !== undefined || !payload ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY) throw invalid;
  const expected = sign(listing, payload);
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid;
  const review = snapshot.parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
  if (review.expires <= Date.now()) throw invalid;
  const checked = review.media ? withMedia(listing, review.media, includeProfile ? review.profile : undefined) : listing;
  return includeProfile && review.strProfileAttemptedAt !== undefined
    ? { ...checked, strProfileAttemptedAt: review.strProfileAttemptedAt } : checked;
}

export async function reviewSavedAppraisalPhotos(listing: Listing, { includeProfile }: PhotoReviewOptions = {}): Promise<ReviewedProperty> {
  const lookup = listing.scraped_listing_json?.propertyLookup;
  const legacy = importedAll(listing);
  const inspections: MediaInspections = new Map();
  let refresh: ReturnType<typeof matchedPropertyProfile> | undefined;
  let strProfileAttemptedAt: number | undefined;
  const age = Date.now() - Date.parse(lookup?.matchedAt ?? "");
  const checkedRecently = includeProfile ? hasFreshPropertyProfile(listing) : lookup?.source === "domain" && age >= 0 && age < 86400000;
  if ((lookup || includeProfile) && !checkedRecently && listing.status === "active" && listing.property_address &&
      listing.suburb && listing.state && listing.postcode && marketForCountry(listing.country).country === "AU" &&
      process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const signal = AbortSignal.timeout(9500);
    if (includeProfile) strProfileAttemptedAt = Date.now();
    refresh = matchedPropertyProfile(listing, { signal, findSoldPhotos: subject => findSoldPhotos(subject, signal) });
  }
  // The remote match and the library scan are independent. Only inspect
  // newly encountered thumbnails when the two galleries are combined.
  const [original, match] = await Promise.all([
    detectFloorPlans(listing, inspections),
    refresh?.catch(() => {
      console.warn("Using saved appraisal photos after an unavailable refresh");
      return undefined;
    }),
  ]);
  let reviewed: ReviewedProperty = original;
  if (match) {
    try {
      const profile = includeProfile && hasFreshPropertyProfile(match) ? strProfile.parse(match.scraped_listing_json) : undefined;
      // A manually added home may have an undated image pool and no lookup metadata.
      const existing = original.scraped_listing_json?.propertyLookup?.media ?? (original.scraped_listing_json?.images ?? []).map((url): LookupMedia =>
        ({ url, role: "photo", current: false }));
      const subject = lookup ? original : withMedia(original, existing, profile);
      const media = combineMedia(subject, match.scraped_listing_json?.propertyLookup?.media ?? []);
      if (profile || (media && JSON.stringify(media) !== JSON.stringify(existing))) {
        const checked = await detectFloorPlans(withMedia(original, media ?? existing, profile), inspections);
        const photoReviewToken = signedReview(listing, {
          media: checked.scraped_listing_json!.propertyLookup!.media, profile,
          strProfileAttemptedAt: profile ? undefined : strProfileAttemptedAt,
        });
        if (photoReviewToken) reviewed = { ...checked, photoReviewToken };
      }
    } catch {
      // A slow provider, partial address or mismatched unit must never block the saved library.
      console.warn("Using saved appraisal photos after an unavailable refresh");
    }
  }
  // Keep any new plan classifications across confirmation. A failed STR
  // refresh is recorded separately, never as a successful property match.
  if (!reviewed.photoReviewToken) {
    const media = original.scraped_listing_json?.propertyLookup?.media;
    const classified = media !== lookup?.media && JSON.stringify(media) !== JSON.stringify(lookup?.media);
    if (classified || strProfileAttemptedAt !== undefined) {
      const photoReviewToken = signedReview(listing, { media: classified ? media : undefined, strProfileAttemptedAt });
      if (photoReviewToken) reviewed = { ...original, photoReviewToken };
    }
  }
  const previous = withAppraisalPhotoDefaults(reviewed);
  if (!legacy) return previous;
  return { ...withAppraisalPhotoDefaults(reviewed, true), importedSelection: previous.selected_image_urls ?? [] };
}
