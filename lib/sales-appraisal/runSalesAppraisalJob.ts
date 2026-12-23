import { userFacingPropertyMessage } from "@/lib/listings/userFacingPropertyMessages";
import { appraisalJobFailure, claimAppraisalJob, finishedAppraisalJob } from "@/lib/appraisals/claimJob";
import { requireListingAgencyCountry } from "@/lib/property-market/requireAgencyCountry";
import { enrichWorkspaceAppraisal } from "@/lib/appraisals/enrichWorkspaceAppraisal";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enrichListingForSalesAppraisal } from "@/lib/sales-appraisal/enrichListingForSalesAppraisal";
import type { SalesAppraisalJob, Listing } from "@/lib/types";

type RunSalesAppraisalJobInput = {
  supabase: SupabaseClient;
  jobId: string;
  allowQueueRetry?: boolean;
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

export async function runSalesAppraisalJob({
  supabase,
  jobId,
  allowQueueRetry = false,
}: RunSalesAppraisalJobInput) {
  let ownedAttempt: number | undefined;
  let canRetry = false;
  try {
    const job = await loadJob(supabase, jobId);

    if (finishedAppraisalJob(job)) {
      return job;
    }

    const processingJob = await claimAppraisalJob(supabase, "sales_appraisal_jobs", job);
    ownedAttempt = processingJob.attempts;
    canRetry = allowQueueRetry && ownedAttempt === 1 && typeof job.request_json.appraisal_report_id === "string";

    const listing = await loadListing(
      supabase,
      processingJob as SalesAppraisalJob,
    );
    if (typeof job.request_json.appraisal_report_id !== "string") await requireListingAgencyCountry(supabase, listing);
    const result = typeof job.request_json.appraisal_report_id === "string"
      ? await enrichWorkspaceAppraisal({ supabase, reportId: job.request_json.appraisal_report_id, agencyId: job.agency_id, kind: "sales", expected: String(job.request_json.appraisal_updated_at) })
      : await enrichListingForSalesAppraisal({ supabase, listing, requestId: job.id });

    canRetry = false;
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
    if (ownedAttempt !== undefined) {
      const { error: saveError } = await supabase.from("sales_appraisal_jobs")
        .update(appraisalJobFailure(error, messageFromError(error), canRetry))
        .eq("id", jobId).eq("status", "processing").eq("attempts", ownedAttempt);
      if (saveError) throw new Error("Unable to record appraisal job status");
    }

    throw error;
  }
}
