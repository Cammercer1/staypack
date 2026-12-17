import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { privateJson } from "@/lib/str-appraisals/api";
import { requireProposalAppraisalAccess, ProposalError } from "@/lib/digital-proposals/server";
import { proposalApiError, proposalRequest } from "@/lib/digital-proposals/http";
export async function POST(request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  try {
    const context = await requireProposalAppraisalAccess((await params).reportId, request);
    const { versionId, linkId } = z.object({ versionId: z.uuid(), linkId: z.uuid().optional() }).strict().parse(await proposalRequest(request));
    const {data, error} = await createAdminClient().rpc("team_revoke_proposal", {
      p_actor: context.user.id, p_member: context.membershipId, p_agency: context.agency.id,
      p_report: context.report.id, p_link: linkId ?? null, p_version: versionId,
    });
    if (error?.code === "42501") throw new ProposalError("Your workspace access changed. Sign in again.",403);
    if (error?.code === "PT404") throw new ProposalError("Share link not found.",404);
    if (error || !data) throw new ProposalError("Unable to revoke the share link. Please try again.",503);
    return privateJson({ revokedAt: data });
  } catch (error) { return proposalApiError(error); }
}
