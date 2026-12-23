import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { isSalesAppraisalJobActive } from "@/lib/sales-appraisal/salesAppraisalJobs";
import { isLeaseAppraisalJobActive } from "@/lib/lease-appraisal/leaseAppraisalJobs";
import { AppraisalJobBusyError, claimAppraisalJob, appraisalJobFailure, finishedAppraisalJob } from "./claimJob";

it("allows exactly one concurrent claim and recovers an expired attempt", async () => {
  const initial = { id: "job", status: "pending", attempts: 0, started_at: null, heartbeat_at: null };
  let row: Record<string, unknown> = { ...initial };
  const db = { from: () => ({ update: (values: Record<string, unknown>) => {
    const filters: Record<string, unknown> = {};
    const query = { eq: (key: string, value: unknown) => { filters[key] = value; return query; }, select: () => query,
      maybeSingle: async () => {
        if (!Object.entries(filters).every(([key, value]) => row[key] === value)) return { data: null, error: null };
        row = { ...row, ...values };
        return { data: { ...row }, error: null };
      } };
    return query;
  } }) } as unknown as SupabaseClient;
  const attempts = await Promise.allSettled([claimAppraisalJob(db, "jobs", initial), claimAppraisalJob(db, "jobs", initial)]);
  expect(attempts.map(a => a.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(row.attempts).toBe(1);
  await expect(claimAppraisalJob(db, "jobs", row as unknown as typeof initial)).rejects.toBeInstanceOf(AppraisalJobBusyError);
  row.heartbeat_at = new Date(Date.now() - 11 * 60_000).toISOString();
  await claimAppraisalJob(db, "jobs", row as unknown as typeof initial);
  expect(row.attempts).toBe(2);
});

it.each([["sales", isSalesAppraisalJobActive], ["lease", isLeaseAppraisalJobActive]] as const)(
  "keeps a %s retry active and makes terminal failures safe to redeliver", (_, active) => {
    const error = new Error("RapidAPI REA request failed (503)");
    const retry = appraisalJobFailure(error, "Unavailable", true);
    expect(retry).toMatchObject({ status: "pending", error_message: null, failed_at: null });
    const request_json = { appraisal_report_id: "test" };
    expect(finishedAppraisalJob({ ...retry, request_json })).toBe(false);
    expect(active({ status: "pending", started_at: null, heartbeat_at: retry.heartbeat_at,
      created_at: "2020-01-01T00:00:00Z" })).toBe(true);
    const failed = appraisalJobFailure(error, "Unavailable", false);
    expect(failed).toMatchObject({ status: "failed", error_message: "Unavailable" });
    expect(finishedAppraisalJob({ ...failed, request_json })).toBe(true);
    expect(finishedAppraisalJob({ ...failed, request_json: {} })).toBe(false);
    expect(appraisalJobFailure(new Error("This appraisal changed while the search was queued."), "Changed", true).status).toBe("failed");
    expect(appraisalJobFailure(new Error("request failed (429) daily quota"), "Limit", true).status).toBe("failed");
  });
