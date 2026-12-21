import { assessComparables } from "./assessComparables";
import { orderLeaseAppraisalCompPool } from "@/lib/lease-appraisal/leaseAppraisalData";
import { orderSalesAppraisalCompPool } from "@/lib/sales-appraisal/salesAppraisalData";
import type { ParsedListing } from "@/lib/types";
import type { AppraisalKind } from "./resolveAppraisalInput";

/** Run only on new searches, after detail enrichment. Reopening a draft never reselects evidence. */
export function finalizeComparables(
  parsed: ParsedListing,
  kind: AppraisalKind,
): ParsedListing {
  const sales = kind === "sales";
  const pool = sales
    ? { salesComps: orderSalesAppraisalCompPool(parsed) }
    : { rentalComps: orderLeaseAppraisalCompPool(parsed) };
  const assessment = assessComparables({ ...parsed, ...pool }, kind);
  if (!assessment) return parsed;
  const update = {
    assessment,
    selectedCompListingIds: assessment.suggestedIds,
    featuredCompCount: assessment.suggestedIds.length,
  };
  return sales
    ? { ...parsed, salesAppraisal: { ...parsed.salesAppraisal, ...update } }
    : { ...parsed, rentalAppraisal: { ...parsed.rentalAppraisal, ...update } };
}
