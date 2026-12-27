import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireStrAppraisalAccess } from "@/lib/str-appraisals/service";
import { hasPublishedProposal } from "@/lib/digital-proposals/publication";
import { AppraisalCustomerPanel } from "@/components/str-appraisals/AppraisalCustomerPanel";
import { AppraisalArchiveControl } from "@/components/str-appraisals/AppraisalArchiveControl";
import { reviewedStrAddressChanged } from "@/lib/appraisals/workspaceInputs";
import { ReportEditor } from "@/components/reports/ReportEditor";
import { Button } from "@/components/ui/button";
import { STR_REPORT_LABEL } from "@/lib/listings/collateralTypes";
import type { Listing, Report } from "@/lib/types";
import type { ProposalWorkspace } from "@/lib/digital-proposals/workspace";
import { requireAgency } from "@/lib/auth/requireUser";
import { calculatorPropertyReviewRequired } from "@/lib/str-calculator/propertyReviewRequired";
import { hasRecentStrProfileAttempt, withReviewedStrProfile } from "@/lib/domain-avm/profileFreshness";

export default async function ListingReportEditorPage({
  params, searchParams,
}: {
  params: Promise<{ reportId: string }>;
  searchParams?: Promise<{ review?: string }>;
}) {
  const { reportId } = await params;
  const reviewProperty = (await searchParams)?.review === "property";
  let appraisal;

  let agency;
  let listing: Listing;
  let report: Report;
  let addressChanged: boolean;
  let publishedProposal = false;
  let initialProposal: ProposalWorkspace | undefined;

  try {
    const agencyContext = await requireAgency();
    const [context, published] = await Promise.all([
      requireStrAppraisalAccess(reportId),
      hasPublishedProposal(agencyContext.supabase, agencyContext.agency.id, reportId),
    ]);
    ({ agency, report, appraisal } = context);
    addressChanged = report.status !== "archived" && reviewedStrAddressChanged(context.listing, appraisal);
    listing = withReviewedStrProfile(context.workingListing ?? context.listing, appraisal.inputs_json?.listing);
    if (report.status !== "archived" && !addressChanged) {
      publishedProposal = published;
      if (published && !reviewProperty && !calculatorPropertyReviewRequired(report, listing)) {
        const { proposalContext, loadProposalWorkspace } = await import("@/lib/digital-proposals/server");
        // Access is shared within this render. Deliver the initial workspace with
        // the page instead of starting another auth/query waterfall after hydration.
        initialProposal = await proposalContext(reportId).then(loadProposalWorkspace).catch(() => undefined);
      }
    }
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Error && ["STR appraisal not found", "Report not found", "Listing not found"].includes(error.message)) notFound();
    throw error;
  }
  if (addressChanged) return <div data-theme="staypack-workspace" className="max-w-2xl space-y-5">
    <Link className="du-btn du-btn-ghost min-h-11" href="/short-term-rentals"><ArrowLeft aria-hidden="true" />Short-Term Rentals</Link>
    <h1 className="font-display text-3xl">Check the saved property</h1>
    <p>The address has changed since this appraisal was created. Restore the original address to use its photos and estimate, or start a new appraisal for the new address.</p>
    <div className="flex flex-wrap gap-3">
      <Link className="du-btn du-btn-primary min-h-11" href={`/listings/${listing.id}`}>Check saved address</Link>
      <Link className="du-btn du-btn-outline min-h-11" href="/short-term-rentals/appraisals/new">New appraisal</Link>
    </div>
    <AppraisalArchiveControl reportId={report.id} />
  </div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/short-term-rentals">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4" />
            Short-Term Rentals
          </Button>
        </Link>
      </div>

      <div>
        <h1 className="heading-gradient text-3xl font-semibold">
          {STR_REPORT_LABEL}
        </h1>
        <p className="text-muted-foreground">
          Prepare a digital proposal for{" "}
          {listing.property_address ?? "this listing"}.
        </p>
      </div>

      {report.status === "archived" && <AppraisalCustomerPanel key={`${appraisal.updated_at}-${report.status}`} initialAppraisal={appraisal} archived />}
      {report.status === "archived" ? <p>This appraisal is archived. Restore it to continue editing. Restoring does not republish its public link.</p> : <ReportEditor
        calculatorReview={reviewProperty}
        deferProfileRefresh={hasRecentStrProfileAttempt(appraisal.inputs_json?.strProfileAttemptedAt)}
        appraisal={appraisal}
        initialListing={listing}
        initialReport={report}
        hasPublishedProposal={publishedProposal}
        agency={agency}
        initialProposal={initialProposal}
      />}
    </div>
  );
}
