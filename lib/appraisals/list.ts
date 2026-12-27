import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ProposalError } from "@/lib/digital-proposals/errors";
import { assetUrlSchema } from "@/lib/digital-proposals/assets";
import { appraisalPhotoGallery } from "@/lib/listings/appraisalPhotos";
import { lookupMediaSchema } from "@/lib/listings/propertyLookupTypes";
import { updateListingSchema } from "@/lib/validation/schemas";
import { normalizeReaImageUrl } from "@/lib/scraping/rea/normalizeReaImageUrl";
import { sameReviewedProperty } from "@/lib/str-calculator/propertyReviewIdentity";
import type { Listing } from "@/lib/types";
import type { appraisalStatuses } from "@/lib/str-appraisals/types";
import type { WorkspaceAppraisalKind, WorkspaceAppraisalRow } from "./workspaceTypes";

type DraftCover = { cover: string | null };
type Address = Pick<Listing, "property_address" | "suburb" | "state" | "postcode" | "country">;
type CoverRow = Address & {
  report_id: string;
  reviewed_id: string | null;
  report: { listing: Address & { id: string }; drafts: DraftCover | DraftCover[] | null };
  cleared: string | null;
  prepared: string | null;
  prepared_first: string | null;
  chosen: string | null;
  chosen_first: string | null;
};

const legacyPhotos = z.object({
  report_id: z.string(),
  media: z.array(lookupMediaSchema).nullish(),
  images: z.array(z.string()).nullish(),
  uploads: z.array(z.string()).nullish(),
  meta: updateListingSchema.shape.listing_image_meta.nullish(),
});

// Fetch only image fields for this page. The list RPC supplies the shared
// property thumbnail, but two appraisals for it can have different covers.
async function appraisalCovers(supabase: SupabaseClient, agencyId: string, rows: WorkspaceAppraisalRow[]) {
  const covers = new Map<string, string | null>();
  const ids = rows.map(row => row.report_id);
  const str = new Set(rows.filter(row => row.kind === "str").map(row => row.report_id));
  if (!ids.length) return covers;
  const result = await supabase.from("appraisals").select(`
    report_id, report:reports!inner(id,listing:listings!inner(id,property_address,suburb,state,postcode,country),
      drafts:digital_proposal_drafts(cover:draft_json->propertyImages->>heroImageUrl)),
    reviewed_id:inputs_json->listing->>id, property_address:inputs_json->listing->>property_address,
    suburb:inputs_json->listing->>suburb, state:inputs_json->listing->>state,
    postcode:inputs_json->listing->>postcode, country:inputs_json->listing->>country,
    cleared:inputs_json->>photosCleared,
    prepared:document_json->property->>hero_image_url, prepared_first:document_json->property->selected_image_urls->>0,
    chosen:inputs_json->listing->>hero_image_url, chosen_first:inputs_json->listing->selected_image_urls->>0
  `).eq("agency_id", agencyId).in("report_id", ids).overrideTypes<CoverRow[], { merge: false }>();
  if (result.error) {
    console.error("Unable to load appraisal covers", result.error.code);
    return covers;
  }
  const missing: string[] = [];
  for (const item of result.data) {
    const { drafts, listing } = item.report;
    if (str.has(item.report_id) && item.reviewed_id && (
      item.reviewed_id !== listing.id || !sameReviewedProperty(listing, item)
    )) {
      covers.set(item.report_id, null);
      continue;
    }
    const draft = Array.isArray(drafts) ? drafts[0] : drafts;
    // A later proposal upload wins even if the initial selection was cleared.
    const cleared = item.cleared === "true";
    const choices = cleared ? [draft?.cover] : [draft?.cover, item.prepared, item.prepared_first, item.chosen, item.chosen_first];
    const cover = choices.find(url => url && assetUrlSchema.safeParse(url).success);
    if (cover) covers.set(item.report_id, normalizeReaImageUrl(cover));
    else if (cleared) covers.set(item.report_id, null);
    // Legacy STR reports have no private input snapshot. Leave their
    // existing property thumbnail alone and avoid a second media query.
    else if (!str.has(item.report_id)) missing.push(item.report_id);
  }
  if (!missing.length) return covers;

  // Older drafts can predate automatic selection. Match the private preview's
  // newest-photo fallback without downloading full appraisal documents.
  const legacy = await supabase.from("appraisals").select(`
    report_id, media:inputs_json->listing->scraped_listing_json->propertyLookup->media,
    images:inputs_json->listing->scraped_listing_json->images,
    uploads:inputs_json->listing->uploaded_image_urls, meta:inputs_json->listing->listing_image_meta
  `).eq("agency_id", agencyId).in("report_id", missing);
  if (legacy.error) console.error("Unable to load older appraisal photos", legacy.error.code);
  for (const row of legacy.data ?? []) {
    const parsed = legacyPhotos.safeParse(row);
    if (!parsed.success) continue;
    const item = parsed.data;
    const { latest } = appraisalPhotoGallery({
      scraped_listing_json: { images: item.images ?? [], propertyLookup: { media: item.media ?? [] } },
      listing_image_meta: item.meta ?? {}, uploaded_image_urls: item.uploads,
    });
    if (latest.length) covers.set(item.report_id, normalizeReaImageUrl(latest[0].url));
  }
  return covers;
}

export async function listWorkspaceAppraisals(supabase: SupabaseClient, agencyId: string, filters: { q: string; status: string; listing_id?: string; page: number; kind?: WorkspaceAppraisalKind; pageSize?: number }) {
  const result = await supabase.rpc("list_appraisals", { p_agency_id: agencyId, p_search: filters.q, p_status: filters.status, p_listing_id: filters.listing_id ?? null, p_page: filters.page, p_page_size: filters.pageSize ?? 20, p_kind: filters.kind ?? null });
  if (result.error) throw new ProposalError("Unable to load appraisals.", 500);
  const page = result.data as { rows: WorkspaceAppraisalRow[]; total: number; counts: Record<keyof typeof appraisalStatuses, number> };
  const covers = await appraisalCovers(supabase, agencyId, page.rows);
  return { ...page, rows: page.rows.map(row => covers.has(row.report_id)
    ? { ...row, cover_image_url: covers.get(row.report_id) } : row) };
}
