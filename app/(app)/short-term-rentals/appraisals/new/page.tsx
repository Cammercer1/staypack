import { loadRecipientFromContact, loadRecipientFromSource } from "@/lib/clients/sourceRecipient";
import { notFound } from "next/navigation";
import { z } from "zod";
import { NewStrAppraisalFlow } from "@/components/str-appraisals/NewStrAppraisalFlow";
import { requireStrWorkspaceAccess } from "@/lib/str-appraisals/service";
import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { assertPropertyCountry } from "@/lib/property-market/agencyCountry";
import type { Listing } from "@/lib/types";

export default async function NewStrAppraisalPage({ searchParams }: { searchParams: Promise<{ listing_id?: string; source_report_id?: string; contact_id?: string }> }) {
  const { supabase,agency,user } = await requireStrWorkspaceAccess();
  const { listing_id, source_report_id, contact_id } = await searchParams;
  let listing: Listing | null = null;
  if (listing_id) {
    if (!z.string().uuid().safeParse(listing_id).success) notFound();
    const { data,error } = await supabase.from("listings").select("*").eq("id",listing_id).eq("agency_id",agency.id).neq("status","archived").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data || data.status !== "active") notFound();
    try { assertPropertyCountry(agency, data); } catch { notFound(); }
    listing = await reviewSavedAppraisalPhotos(data as Listing, { includeProfile: true });
  }
  const recipient = source_report_id ? await loadRecipientFromSource(supabase, agency.id, source_report_id) : contact_id ? await loadRecipientFromContact(supabase, agency.id, contact_id) : null;
  if (contact_id && !source_report_id && !recipient) notFound();
  return <NewStrAppraisalFlow key={`str:${listing_id ?? ""}:${source_report_id ?? ""}:${contact_id ?? ""}`} initialRecipient={recipient ?? undefined} initialListing={listing} storageKey={`property-import:${agency.id}:${user.id}`} />;
}
