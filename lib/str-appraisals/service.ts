import { assertPropertyCountry } from "@/lib/property-market/agencyCountry";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAgency } from "@/lib/auth/requireUser";
import { requireAppraisalAccess } from "@/lib/appraisals/access";
import { listWorkspaceAppraisals } from "@/lib/appraisals/list";
import { initialAppraisalInputs } from "@/lib/appraisals/workspaceInputs";
import { checkAppraisalError } from "@/lib/appraisals/workspacePersistence";
import type { AppraisalPhotoChoice } from "@/lib/appraisals/workspaceTypes";
import { confirmedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { ProposalError } from "@/lib/digital-proposals/errors";
import type { Agency, Listing, Report } from "@/lib/types";
import { resolveAvailableTemplates } from "@/lib/templates/resolveAvailableTemplates";
import type { AgencyContact } from "./types";
import { generalRecipient, recipientPayload, type AppraisalQuery, type RecipientValues } from "./validation";
import { listClients } from "@/lib/clients/service";

/** Product entitlement seam: all existing agency members retain STR access. */
export async function requireStrWorkspaceAccess() {
  return requireAgency();
}

export async function requireStrAppraisalAccess(reportId: string) {
  const context = await requireAppraisalAccess(reportId).catch(error => {
    if (error instanceof ProposalError && error.status === 404) throw new Error("STR appraisal not found");
    throw error;
  });
  if (context.appraisal.kind !== "str") throw new Error("STR appraisal not found");
  return context;
}

export async function loadAgencyContacts(supabase: SupabaseClient, agencyId: string, search = "") {
  const { clients } = await listClients(supabase, agencyId, { q: search, page: 1, archived: "active" });
  return clients as AgencyContact[];
}

export async function createStrAppraisal({ supabase, agency, listing, requestId, recipient = generalRecipient, templateId, source = "manual", photos }: {
  supabase: SupabaseClient;
  agency: Agency;
  listing: Listing;
  requestId: string;
  recipient?: RecipientValues;
  templateId?: string;
  source?: "manual" | "managed_delivery";
  photos?: AppraisalPhotoChoice;
}): Promise<Report> {
  if (listing.agency_id !== agency.id || listing.status === "archived") throw new Error("Choose an active property in your agency.");
  assertPropertyCountry(agency, listing);
  const selectedTemplate = templateId ?? (await resolveAvailableTemplates(agency, "str")).defaultTemplateId;
  const params = {
    p_agency_id: agency.id, p_listing_id: listing.id, p_report_id: requestId,
    p_template_id: selectedTemplate, p_recipient: recipientPayload(recipient),
  };
  if (photos) {
    // Use the same agency-scoped, server-verified media as the other appraisals.
    // The transaction includes the recipient and snapshot. A retry cannot
    // attach a different gallery to a draft that already exists.
    const reviewed = await confirmedAppraisalPhotos(listing, photos.reviewToken, { includeProfile: true });
    const inputs = initialAppraisalInputs(reviewed, photos);
    // Even an empty library is a complete review. New shared images should
    // remain optional choices instead of becoming this draft's thumbnail.
    if (!photos.selected.length) inputs.photosCleared = true;
    const { error } = await supabase.rpc("create_reviewed_str_appraisal", {
      ...params, p_inputs: inputs,
    });
    checkAppraisalError(error);
  } else {
    const { error } = await supabase.rpc("create_str_appraisal", { ...params, p_source: source });
    if (error) throw new Error(error.message);
  }
  const { data, error: readError } = await supabase.from("reports").select("*")
    .eq("id", requestId).eq("agency_id", agency.id).single();
  if (readError) throw new Error(readError.message);
  return data as Report;
}

export const STR_PAGE_SIZE = 20;

export async function listStrAppraisals(supabase: SupabaseClient, agencyId: string, filters: AppraisalQuery) {
  // A security-invoker RPC performs cross-table search, exact pagination and
  // counts together, avoiding PostgREST OR interpolation and row-limit scans.
  return listWorkspaceAppraisals(supabase, agencyId, { ...filters, pageSize: STR_PAGE_SIZE, kind: "str" });
}
