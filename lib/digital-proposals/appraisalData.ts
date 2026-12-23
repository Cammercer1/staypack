import { suburbInsightsSchema } from "@/lib/appraisals/suburbInsights";
import { reportableSaleArea } from "@/lib/sales/reportableSaleArea";
import { assetUrlSchema } from "./assets";
import { z } from "zod";
import type { FinalReportJson } from "@/lib/types";
// Public allowlist: never include provider payloads, the unused comparable pool or customer contact details.
const figure = z.number().finite().nonnegative().nullable();
const comparable = z.object({ id: z.string(), name: z.string(), imageUrl: assetUrlSchema, bedrooms: figure, bathrooms: figure, carSpaces: figure.optional(),
  area: z.object({ kind: z.enum(["floor", "land"]), value: z.number().positive() }).nullable().optional(),
  price: figure, priceDisplay: z.string().nullable(), status: z.enum(["rental", "sold", "for_sale"]), soldDate: z.string().nullable(), suburb: z.string().nullable() });
const base = { suburbInsights: suburbInsightsSchema.optional(), minimum: figure, maximum: figure, midpoint: figure, summary: z.string(), evidenceNote: z.string(), methodology: z.string(),
  highlights: z.array(z.string()), comparables: z.array(comparable).max(6) };
export const appraisalProposalDataSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("lease"), ...base, reviewedCount: z.number().int().nonnegative().optional(), market: z.object({ suburb: z.string(), segment: z.enum(["house", "unit"]).optional(), vacancyRate: figure, medianWeeklyRent: figure, renterPercent: figure, asOf: z.string().nullable() }).nullable() }),
  z.object({ kind: z.literal("sales"), ...base, evidenceDisclaimer: z.string().optional() }),
]);
export type AppraisalProposalData = z.infer<typeof appraisalProposalDataSchema>;
export function appraisalProposalData(report: FinalReportJson, kind: "lease" | "sales", includePropertyDetails = false): AppraisalProposalData {
  const copy = report.copy;
  const common = { ...(report.suburb_insights && { suburbInsights: report.suburb_insights }), summary: copy.blurb, evidenceNote: copy.comparable_evidence ?? "", methodology: copy.methodology_note.replace(/\bon page 2\b/gi, "in the comparable evidence"), highlights: copy.appeal_points };
  if (kind === "lease") {
    const market = report.suburb_insights ? null : report.ltr_enrichment?.suburb_market;
    return appraisalProposalDataSchema.parse({ ...common, kind, reviewedCount: report.ltr_enrichment?.comp_count ?? undefined, minimum: report.ltr.weekly_min, maximum: report.ltr.weekly_max, midpoint: report.ltr.weekly_midpoint,
      comparables: (report.ltr_enrichment?.comps ?? []).slice(0, 6).map(c => ({ id: c.listing_id, name: c.name, imageUrl: assetUrlSchema.safeParse(c.thumbnail_url).success ? c.thumbnail_url : "", bedrooms: c.bedrooms, bathrooms: c.bathrooms, ...(includePropertyDetails && { carSpaces: c.car_spaces }), price: c.weekly_rent, priceDisplay: null, status: "rental", soldDate: null, suburb: c.suburb })),
      market: market ? { suburb: market.suburb, ...(includePropertyDetails && { segment: market.property_segment }), vacancyRate: market.vacancy_rate_pct, medianWeeklyRent: market.median_weekly_rent, renterPercent: market.renter_pct, asOf: market.as_of } : null });
  }
  return appraisalProposalDataSchema.parse({ ...common, kind, minimum: report.sale_estimate?.price_min ?? null, maximum: report.sale_estimate?.price_max ?? null, midpoint: report.sale_estimate?.price_midpoint ?? null,
    ...(includePropertyDetails && { evidenceDisclaimer: copy.comparable_disclaimer }),
    comparables: (report.sales_enrichment?.comps ?? []).slice(0, 6).map(c => ({ id: c.listing_id, name: c.name, imageUrl: assetUrlSchema.safeParse(c.thumbnail_url).success ? c.thumbnail_url : "", bedrooms: c.bedrooms, bathrooms: c.bathrooms,
      ...(includePropertyDetails && { carSpaces: c.car_spaces, area: reportableSaleArea({
        propertyType: c.property_type, landAreaSqm: c.land_area_sqm, floorAreaSqm: c.floor_area_sqm,
      }) }),
      price: c.price, priceDisplay: c.price_display, status: c.sale_status, soldDate: c.sold_date, suburb: c.suburb })) });
}
