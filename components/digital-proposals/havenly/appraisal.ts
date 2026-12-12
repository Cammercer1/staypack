import type { ProposalData } from "@/lib/digital-proposals/data";
import type { ProposalDraft } from "@/lib/digital-proposals/template";

export function havenlyAppraisal(template: ProposalDraft["templateId"], appraisal: ProposalData["appraisal"]) {
  if (template === "havenly-lease" && appraisal?.kind === "lease") return appraisal;
  if (template === "havenly-sales" && appraisal?.kind === "sales") return appraisal;
  return null;
}
