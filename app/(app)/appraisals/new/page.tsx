import { loadRecipientFromContact, loadRecipientFromSource } from "@/lib/clients/sourceRecipient";
import { notFound } from "next/navigation";
import { requireAgency, requireListingAccess } from "@/lib/auth/requireUser";
import { appraisalKindSchema } from "@/lib/appraisals/workspaceTypes";
import { NewStrAppraisalFlow } from "@/components/str-appraisals/NewStrAppraisalFlow";
import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { assertPropertyCountry } from "@/lib/property-market/agencyCountry";
import { CreateOptions } from "@/components/properties/CreateOptions";
export default async function NewAppraisalPage({ searchParams }: { searchParams: Promise<{ kind?: string; listing_id?: string; source_report_id?: string; contact_id?: string }> }) {
  const { supabase, agency, user } = await requireAgency(); const query = await searchParams;
  const kind = appraisalKindSchema.safeParse(query.kind);
  const saved = query.listing_id ? (await requireListingAccess(query.listing_id)).listing : null;
  if (saved) {
    if (saved.status !== "active") notFound();
    try { assertPropertyCountry(agency, saved); } catch { notFound(); }
  }
  const listing = saved && kind.success
    ? kind.data === "str" ? await reviewSavedAppraisalPhotos(saved, { includeProfile: true }) : await reviewSavedAppraisalPhotos(saved)
    : saved;
  const recipient = query.source_report_id ? await loadRecipientFromSource(supabase, agency.id, query.source_report_id) : query.contact_id ? await loadRecipientFromContact(supabase, agency.id, query.contact_id) : null;
  if (query.contact_id && !query.source_report_id && !recipient) notFound();
  if (kind.success) return <NewStrAppraisalFlow key={`${kind.data}:${query.listing_id ?? ""}:${query.source_report_id ?? ""}:${query.contact_id ?? ""}`} kind={kind.data} initialRecipient={recipient ?? undefined} initialListing={listing} storageKey={`property-import:${agency.id}:${user.id}`} />;
  return <div data-theme="staypack-workspace" className="max-w-6xl space-y-7 text-base-content"><header><h1 className="font-display text-3xl">Create an appraisal</h1><p className="mt-3 text-base-content/65">Choose an appraisal type.</p></header><CreateOptions listingId={listing?.id} sourceReportId={query.source_report_id} appraisalsOnly /></div>;
}
