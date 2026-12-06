import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { activityLabels, type ProposalEvent } from "./activity";
import { comparablesByEstimate, proposalDataSchema } from "./data";
import { ProposalError } from "./errors";
import { resolveTokenText } from "./tokens";
import { contactTargetLabels } from "./contacts";

type Target = Pick<ProposalEvent, "kind" | "target"> & { versionId: string };
const key = (item: Target) => `${item.versionId}:${item.kind}:${item.target}`;
const pages = z.array(z.object({ id: z.string(), title: z.string() }));
const links = z.array(z.object({ id: z.string(), kind: z.string(), label: z.string() }));
const attachments = z.array(z.object({ id: z.string(), name: z.string() }));
const modes: Record<string, string> = { annual: "Annual", monthly: "Monthly", yield: "Gross yield" };

export async function loadActivityLabels(supabase: SupabaseClient, agencyId: string, reportId: string, versionIds: string[]) {
  const names = new Map<string, string>();
  if (versionIds.length) {
    // Omit the frozen PDF, branding and unrelated editorial content from this read.
    const result = await supabase.from("digital_proposal_versions")
      .select("id,data:final_report_json->data,pages:final_report_json->draft->pages,links:final_report_json->draft->links,attachments:final_report_json->attachments")
      .eq("agency_id", agencyId).eq("report_id", reportId).in("id", versionIds);
    if (result.error) throw new ProposalError("Unable to load activity labels.", 500);
    for (const version of result.data ?? []) {
      const data = proposalDataSchema.safeParse(version.data).data;
      function remember(kind: ProposalEvent["kind"], target: string, label: string) {
        if (label) names.set(key({ versionId: version.id, kind, target }), label);
      }
      for (const page of pages.safeParse(version.pages).data ?? []) {
        remember("page", page.id, data ? resolveTokenText(page.title, data).text : page.title.includes("{{") ? "" : page.title);
      }
      for (const link of links.safeParse(version.links).data ?? []) remember(link.kind === "sign" ? "agreement" : "action", link.id, link.label);
      for (const file of attachments.safeParse(version.attachments).data ?? []) remember("document", file.id, file.name);
      if (data) (data.appraisal?.comparables ?? comparablesByEstimate(data)).forEach((comp, index) => remember("comparable", String(index), comp.name));
    }
  }
  return (item: Target) => names.get(key(item))
    ?? (item.kind === "comparison" ? modes[item.target] : undefined)
    ?? (item.kind === "action" ? contactTargetLabels.get(item.target) : undefined)
    ?? (item.kind === "comparable" ? `Comparable ${Number(item.target) + 1}` : activityLabels[item.kind]);
}
