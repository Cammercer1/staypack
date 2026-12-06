import { Activity } from "lucide-react";
import { IntentLink } from "@/components/app-shell/IntentLink";
import type { StrAppraisalRow } from "@/lib/str-appraisals/types";

export function AppraisalActivityLink({ row }: { row: StrAppraisalRow }) {
  if (!row.proposal_opens && row.proposal_status !== "Published") return null;
  return <IntentLink href={`/appraisals/${row.report_id}/activity`}
    aria-label={`View client activity for ${row.report.listing.property_address || "this appraisal"}`}
    className="du-btn du-btn-sm du-btn-ghost min-h-11 justify-self-start text-primary">
    <Activity size={16} aria-hidden="true" />View activity
  </IntentLink>;
}
