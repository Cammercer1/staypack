import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppraisalRoutes } from "@/components/appraisals/AppraisalRoutes";
import { ProposalActivity } from "@/components/digital-proposals/ProposalActivity";
import { requireAppraisalAccess } from "@/lib/appraisals/access";
import { appraisalKindLabels, appraisalPath } from "@/lib/appraisals/workspaceTypes";
import { ProposalError } from "@/lib/digital-proposals/errors";
import { hasPublishedProposal } from "@/lib/digital-proposals/publication";

export default async function AppraisalActivityPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  let context;
  try { context = await requireAppraisalAccess(reportId); }
  catch (error) {
    unstable_rethrow(error);
    if (error instanceof ProposalError && error.status === 404) notFound();
    throw error;
  }
  const { supabase, agency, report, listing, appraisal, workingListing } = context;
  const archived = report.status === "archived" || listing.status === "archived";
  const live = !archived && await hasPublishedProposal(supabase, agency.id, report.id);
  return <div data-theme="staypack-workspace" className="min-w-0 space-y-5 text-base-content">
    <Link href={appraisalPath(report.id, appraisal.kind)} className="du-btn du-btn-sm du-btn-ghost min-h-11"><ArrowLeft size={16} aria-hidden="true" />Back to appraisal</Link>
    <header><h1 className="font-display text-3xl">{workingListing.property_address || "Untitled property"}</h1>
      <p className="mt-1 text-sm text-base-content/75">{appraisalKindLabels[appraisal.kind]} appraisal</p></header>
    <div className="rounded-2xl border border-base-300 bg-base-100 p-4 sm:p-6"><AppraisalRoutes><ProposalActivity reportId={report.id} hasLiveLink={live} /></AppraisalRoutes></div>
  </div>;
}
