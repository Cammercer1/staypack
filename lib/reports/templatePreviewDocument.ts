import { resolveReportEstimate } from "@/lib/reports/normalizeEstimate";
import {
  buildFinalReportJson,
  getMockAiCopy,
} from "@/lib/reports/buildFinalReportJson";
import { finalReportCopyToAiCopy } from "@/lib/reports/editable/strReportCopyAdapter";
import { preserveReportImages } from "@/lib/reports/invalidateReportPdf";
import { appraisalPhotos } from "@/lib/listings/appraisalPhotos";
import { resolveFinalReportForDisplay } from "@/lib/reports/resolveFinalReportForDisplay";
import type {
  Agency,
  AgentProfile,
  Listing,
  Report,
  StrEstimate,
} from "@/lib/types";

const pendingEstimate: StrEstimate = {
  annualRevenue: null,
  monthlyRevenue: null,
  weeklyRevenue: null,
  nightlyRate: null,
  occupancyRate: null,
  bookedNights: null,
  radiusM: null,
  raw: null,
};

export function buildStrTemplatePreview({
  agency,
  agencyAgents,
  listing,
  report,
  templateId,
  reviewedPhotos,
}: {
  agency: Agency;
  agencyAgents: AgentProfile[];
  listing: Listing;
  report: Report;
  templateId: string;
  reviewedPhotos?: Listing;
}) {
  // New STR appraisals own the reviewed gallery, even when the agent cleared
  // it or chose more than five images. Legacy documents retain their photos.
  const propertyImages = reviewedPhotos ? appraisalPhotos(reviewedPhotos,
    reviewedPhotos.scraped_listing_json, "str_report", {
      hero_image_url: reviewedPhotos.hero_image_url ?? "",
      selected_image_urls: reviewedPhotos.selected_image_urls ?? [],
    }) : preserveReportImages(report.final_report_json, report.user_overrides_json?.calculatorReview ? listing : undefined);
  return resolveFinalReportForDisplay(
    buildFinalReportJson({
      agency,
      agencyAgents,
      listing,
      report: { ...report, template_id: templateId },
      estimate: resolveReportEstimate(report) ?? pendingEstimate,
      copy:
        report.ai_copy_json ??
        (report.final_report_json
          ? finalReportCopyToAiCopy(report.final_report_json.copy, null)
          : getMockAiCopy(listing, agency)),
      propertyImages,
    }),
  );
}
