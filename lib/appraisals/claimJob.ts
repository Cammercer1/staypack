import type { SupabaseClient } from "@supabase/supabase-js";

export class AppraisalJobBusyError extends Error {
  constructor() { super("Appraisal job is already being processed"); }
}

/** A queued provider retry must remain active in the editor. Exposing a
 * failure here lets a second search race the automatic redelivery. */
export function appraisalJobFailure(error: unknown, message: string, canRetry: boolean) {
  const raw = error instanceof Error ? error.message : "";
  const retry = canRetry && !/quota|subscription|not configured|unauthori[sz]ed|forbidden/i.test(raw) &&
    /request failed \((408|429|50[0234])\)|fetch failed|network error|timed? out|temporarily unavailable|socket hang up|ECONNRESET/i.test(raw);
  const now = new Date().toISOString();
  return retry
    ? { status: "pending", error_message: null, failed_at: null, heartbeat_at: now }
    : { status: "failed", error_message: message, failed_at: now, heartbeat_at: now };
}

export function finishedAppraisalJob(job: { status: string; request_json: Record<string, unknown> }) {
  return job.status === "completed" ||
    (job.status === "failed" && typeof job.request_json.appraisal_report_id === "string");
}

/** Compare-and-swap the attempt so queue redelivery cannot run a job twice. */
export async function claimAppraisalJob<T extends {
  id: string; status: string; attempts: number; started_at: string | null; heartbeat_at: string | null;
}>(supabase: SupabaseClient, table: string, job: T): Promise<T> {
  const lastHeartbeat = Date.parse(job.heartbeat_at ?? job.started_at ?? "");
  if (job.status === "processing" && (!Number.isFinite(lastHeartbeat) || Date.now() - lastHeartbeat < 10 * 60_000)) {
    throw new AppraisalJobBusyError();
  }
  const now = new Date().toISOString();
  const { data, error } = await supabase.from(table).update({
    status: "processing", attempts: job.attempts + 1, started_at: now,
    heartbeat_at: now, error_message: null, failed_at: null,
  }).eq("id", job.id).eq("status", job.status).eq("attempts", job.attempts).select("*").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new AppraisalJobBusyError();
  return data as T;
}
