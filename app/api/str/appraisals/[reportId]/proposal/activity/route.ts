import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { ProposalError, requireProposalAppraisalAccess } from "@/lib/digital-proposals/server";
import { privateJson } from "@/lib/str-appraisals/api";
import { proposalApiError } from "@/lib/digital-proposals/http";
import type { ActivitySummary } from "@/lib/digital-proposals/activity";
import { loadActivityLabels } from "@/lib/digital-proposals/activityLabels";
import { VISITS_PER_PAGE, type StoredVisitActivity, type VisitActivity } from "@/lib/digital-proposals/visitActivity";

const querySchema = z.object({
  period: z.enum(["7", "30", "all"]).default("all"),
  version: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(400_000_000).default(1),
  through: z.iso.datetime({ offset: true }).optional(),
  targetVersion: z.uuid().optional(),
  kind: z.enum(["page", "pdf", "document", "action", "agreement"]).optional(),
  target: z.string().min(1).max(100).optional(),
}).refine(value => !value.target && !value.kind && !value.targetVersion || Boolean(value.target && value.kind && value.targetVersion),
  { message: "Choose a page or action from the activity breakdown." });

export async function GET(request: Request, { params }: { params: Promise<{ reportId: string }> }) {
  try {
    const { agency, report, supabase } = await requireProposalAppraisalAccess((await params).reportId, request);
    const search = new URL(request.url).searchParams;
    if (search.get("view") !== "visits") {
      const result = await createAdminClient().rpc("proposal_activity_summary", { p_agency_id: agency.id, p_report_id: report.id });
      if (result.error) throw new ProposalError("Unable to load activity.", 500);
      const summary = result.data as ActivitySummary;
      const label = await loadActivityLabels(supabase, agency.id, report.id, [...new Set(summary.items.map(item => item.versionId))]);
      return privateJson({ ...summary, items: summary.items.map(item => ({ ...item, label: label(item) })) });
    }

    const { period, version, page, through: requestedTime, targetVersion, kind, target } = querySchema.parse(Object.fromEntries(search));
    const through = new Date(Math.min(Date.now(), requestedTime ? Date.parse(requestedTime) : Infinity)).toISOString();
    const since = period === "all" ? null : new Date(Date.parse(through) - Number(period) * 86_400_000).toISOString();
    const result = await supabase.rpc("proposal_visit_activity", {
      p_agency_id: agency.id, p_report_id: report.id, p_version_id: version ?? null,
      p_since: since, p_through: through, p_offset: (page - 1) * VISITS_PER_PAGE,
      p_target_version: targetVersion ?? null, p_kind: kind ?? null, p_target: target ?? null,
    });
    if (result.error) throw new ProposalError("Unable to load visit history.", 500);
    const activity = result.data as StoredVisitActivity;
    const versionIds = new Set([...activity.targets, ...activity.visits.flatMap(visit => visit.events)].map(item => item.versionId));
    if (activity.latest) versionIds.add(activity.latest.versionId);
    const label = await loadActivityLabels(supabase, agency.id, report.id, [...versionIds]);
    const response: VisitActivity = {
      ...activity, through, latest: activity.latest && { ...activity.latest, label: label(activity.latest) },
      targets: activity.targets.map(item => ({ ...item, label: label(item) })),
      visits: activity.visits.map(visit => ({
        ...visit, events: visit.events.map(event => ({ ...event, label: label(event) })),
      })),
    };
    return privateJson(response);
  } catch (error) { return proposalApiError(error); }
}
