import { Activity } from "lucide-react";
import { IntentLink } from "@/components/app-shell/IntentLink";
import type { StrAppraisalRow } from "@/lib/str-appraisals/types";

export function AppraisalActivityLink({ row, published }: { row: StrAppraisalRow; published: boolean }) {
  if (!row.proposal_opens && !published) return <span aria-hidden="true" className="hidden text-base-content/55 @min-[46rem]/appraisals:inline">—</span>;
  const count = row.proposal_opens == null ? null : `${row.proposal_opens} ${row.proposal_opens === 1 ? "open" : "opens"}`;
  return <IntentLink href={`/appraisals/${row.report_id}/activity`}
    aria-label={`View client activity for ${row.report.listing.property_address || "this appraisal"}${row.recipient_name ? `, prepared for ${row.recipient_name}` : ""}${count ? `, ${count}` : ""}`}
    className="group/activity relative z-10 inline-flex min-h-11 flex-col justify-center rounded-sm text-left text-sm text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
    <span className="flex items-center gap-1.5 font-semibold underline-offset-4 group-hover/activity:underline">
      <Activity size={15} aria-hidden="true" />View activity
    </span>
    {count && <span className="mt-0.5 text-xs tabular-nums text-base-content/70">{count}</span>}
  </IntentLink>;
}
