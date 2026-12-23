import { formatEvidenceDate } from "./formatEvidenceDate";
import { formatCurrency } from "@/lib/reports/formatters";
import { z } from "zod";
import { marketForCountry } from "@/lib/property-market";
import type { ParsedListing } from "@/lib/types";

// Public snapshot. The date is the time we retrieved the profile, not a statistics period.
const positive = z.number().finite().positive();
export const suburbInsightsSchema = z.object({
  suburb: z.string().trim().min(1),
  source: z.literal("domain"),
  retrievedAt: z.iso.datetime({ offset: true }).optional(),
  medianSoldPrice: positive.optional(),
  medianWeeklyRent: positive.optional(),
  daysOnMarket: positive.optional(),
});
export type SuburbInsights = z.infer<typeof suburbInsightsSchema>;

/** Use the matched profile from resolveAppraisalInput. Never infer a segment, yield or vacancy rate. */
export function suburbInsights(parsed: ParsedListing): SuburbInsights | undefined {
  const suburb = parsed.suburb?.trim();
  const profile = parsed.domainAvm;
  const market = profile?.suburbMarket;
  if (!suburb || !market || marketForCountry(parsed.country).country !== "AU") return;

  const medianSoldPrice = positive.safeParse(market.medianSoldPrice).data;
  const medianWeeklyRent = positive.safeParse(market.medianWeeklyRent).data;
  const daysOnMarket = positive.safeParse(market.daysOnMarket).data;
  if (!medianSoldPrice && !medianWeeklyRent && !daysOnMarket) return;

  return {
    suburb,
    source: "domain",
    retrievedAt: suburbInsightsSchema.shape.retrievedAt.safeParse(profile.matchedAt).data,
    medianSoldPrice,
    medianWeeklyRent,
    daysOnMarket,
  };
}

export function suburbDisplay(insights: SuburbInsights, kind: "lease" | "sales") {
  const { suburb, medianSoldPrice, medianWeeklyRent, daysOnMarket, retrievedAt } = insights;
  const sale = medianSoldPrice && { label: "Median sold price", value: formatCurrency(medianSoldPrice) };
  const rent = medianWeeklyRent && { label: "Median advertised rent", value: formatCurrency(medianWeeklyRent) + "/wk" };
  const days = daysOnMarket && { label: "Days on market", value: String(daysOnMarket) };
  const metrics = kind === "lease" ? [rent, sale, days] : [sale, days, rent];
  const source = retrievedAt ? `Domain · Retrieved ${formatEvidenceDate(retrievedAt)}` : "Domain";
  const title = `${suburb} suburb insights`;

  return { source, title, metrics: metrics.filter((metric): metric is { label: string; value: string } => !!metric) };
}
