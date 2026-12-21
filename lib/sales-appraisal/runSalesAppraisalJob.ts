import { userFacingPropertyMessage } from "@/lib/listings/userFacingPropertyMessages";
import { claimAppraisalJob } from "@/lib/appraisals/claimJob";
import { requireListingAgencyCountry } from "@/lib/property-market/requireAgencyCountry";
import { enrichWorkspaceAppraisal } from "@/lib/appraisals/enrichWorkspaceAppraisal";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enrichListingForSalesAppraisal } from "@/lib/sales-appraisal/enrichListingForSalesAppraisal";
import type { SalesAppraisalJob, Listing } from "@/lib/types";

type RunSalesAppraisalJobInput = {
  supabase: SupabaseClient;
  jobId: string;
};

function messageFromError(error: unknown) {
  return error instanceof Error ? userFacingPropertyMessage(error.message) : "Unable to fetch sale comps";
}

async function loadJob(supabase: SupabaseClient, jobId: string) {
  const { data, error } = await supabase
    .from("sales_appraisal_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Sales appraisal job not found");
  }

  return data as SalesAppraisalJob;
}

async function loadListing(supabase: SupabaseClient, job: SalesAppraisalJob) {
  const { data, error } = await supabase
    .from("listings")
    .select("*")
    .eq("id", job.listing_id)
    .eq("agency_id", job.agency_id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Listing not found");
  }

  return data as Listing;
}

async function markJobFailed({
  supabase,
  jobId,
  message,
  attempt,
}: {
  supabase: SupabaseClient;
  jobId: string;
  message: string;
  attempt: number;
}) {
  await supabase
    .from("sales_appraisal_jobs")
    .update({
      status: "failed",
      error_message: message,
      failed_at: new Date().toISOString(),
      heartbeat_at: new Date().toISOString(),
    })
    .eq("id", jobId).eq("status", "processing").eq("attempts", attempt);
}

export async function runSalesAppraisalJob({
  supabase,
  jobId,
}: RunSalesAppraisalJobInput) {
  let ownedAttempt: number | undefined;
  try {
    const job = await loadJob(supabase, jobId);

    if (job.status === "completed") {
      return job;
    }

    const processingJob = await claimAppraisalJob(supabase, "sales_appraisal_jobs", job);
    ownedAttempt = processingJob.attempts;

    const listing = await loadListing(
      supabase,
      processingJob as SalesAppraisalJob,
    );
    if (typeof job.request_json.appraisal_report_id !== "string") await requireListingAgencyCountry(supabase, listing);
    const result = typeof job.request_json.appraisal_report_id === "string"
      ? await enrichWorkspaceAppraisal({ supabase, reportId: job.request_json.appraisal_report_id, agencyId: job.agency_id, kind: "sales", expected: String(job.request_json.appraisal_updated_at) })
      : await enrichListingForSalesAppraisal({ supabase, listing, requestId: job.id });

    const appraisal = result.parsed.salesAppraisal;
    const completedAt = new Date().toISOString();
    const { data: completedJob, error: completedError } = await supabase
      .from("sales_appraisal_jobs")
      .update({
        status: "completed",
        result_json: {
          listing_id: result.listing.id,
          comp_count: result.parsed.salesComps?.length ?? 0,
          appraisal_comp_count: appraisal?.compCount ?? null,
          featured_comp_count: appraisal?.featuredCompCount ?? null,
          sold_comp_count: appraisal?.soldCompCount ?? null,
          for_sale_comp_count: appraisal?.forSaleCompCount ?? null,
          price_min: appraisal?.priceMin ?? null,
          price_max: appraisal?.priceMax ?? null,
          price_midpoint: appraisal?.priceMidpoint ?? null,
          discovery: appraisal?.discovery ?? null,
          warnings: result.warnings,
        },
        completed_at: completedAt,
        heartbeat_at: completedAt,
        error_message: null,
      })
      .eq("id", job.id).eq("status", "processing").eq("attempts", ownedAttempt)
      .select("*")
      .single();

    if (completedError || !completedJob) {
      throw new Error(completedError?.message ?? "Unable to complete sales job");
    }

    return completedJob as SalesAppraisalJob;
  } catch (error) {
    if (ownedAttempt !== undefined) await markJobFailed({
      supabase,
      jobId,
      message: messageFromError(error),
      attempt: ownedAttempt,
    }).catch((saveError) => {
      console.error("Failed to mark sales appraisal job failed:", saveError);
    });

    throw error;
  }
}
