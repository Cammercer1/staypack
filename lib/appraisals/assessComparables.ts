import {
  evaluate,
  rankEvidence,
  usableAnchor,
  type Home,
  type Observation,
} from "./comparableEvidence";
import { marketForCountry } from "@/lib/property-market";
import { rentalRankingInput } from "@/lib/rental/rankRentalCompsForSubject";
import { resolveRentalCompPropertyType } from "@/lib/rental/resolveRentalCompPropertyType";
import { resolveSaleSubjectPropertyType } from "@/lib/sales/rankSaleCompsForSubject";
import { rentalCompListingId } from "@/lib/lease-appraisal/rentalCompIds";
import { saleCompListingId } from "@/lib/sales-appraisal/saleCompIds";
import type { ParsedListing } from "@/lib/types";
import type { AppraisalKind } from "./resolveAppraisalInput";

/** Saved at discovery. The agent's visible guide and selected rows can change independently. */
export type EvidenceAssessment = {
  assessedAt: string;
  suggestedIds: string[];
  eligible: number;
  sample: number;
  local?: number;
  thin: boolean;
  scattered: boolean;
  startingEstimate?: number;
  // For later outcome validation only. Never use in published copy, overrides or price fields.
  trialMidpoint?: number;
  trialWeight?: number;
};

export function appraisalAnchor(
  parsed: ParsedListing,
  kind: AppraisalKind,
  at = new Date(),
) {
  const avm = parsed.domainAvm;
  const estimate = kind === "sales" ? avm?.valuation : avm?.rentalEstimate;
  return usableAnchor(
    estimate && {
      value: "midPrice" in estimate ? estimate.midPrice : estimate.weeklyRent,
      date: estimate.date,
      confidence: estimate.confidence,
    },
    at,
  );
}

/** Accept the picker pool in its original order so URL-less ids survive ranking. */
export function assessComparables(
  parsed: ParsedListing,
  kind: AppraisalKind,
  at = new Date(),
): EvidenceAssessment | undefined {
  if (marketForCountry(parsed.country).country !== "AU") return;
  const sales = kind === "sales";
  const facts = rentalRankingInput(parsed);
  const home: Home = {
    ...facts,
    address: parsed.address ?? "",
    propertyType: sales
      ? resolveSaleSubjectPropertyType(parsed)
      : facts.subjectPropertyType,
    landAreaSqm: parsed.landAreaSqm ?? parsed.domainAvm?.landAreaSqm,
  };
  const rows: Observation[] = [];
  const ids = new Map<Observation, string>();
  if (sales) {
    parsed.salesComps?.forEach((c, i) => {
      if (c.saleStatus !== "sold" || !c.soldDate) return;
      const row: Observation = { ...c, status: "sold", soldDate: c.soldDate };
      rows.push(row);
      ids.set(row, saleCompListingId(c, i));
    });
  } else {
    parsed.rentalComps?.forEach((c, i) => {
      const row: Observation = {
        ...c,
        status: "asking",
        ageDays: c.updateAgeDays,
        propertyType: resolveRentalCompPropertyType(c),
        price: c.weeklyRent,
      };
      rows.push(row);
      ids.set(row, rentalCompListingId(c, i));
    });
  }
  const segment = sales ? "sale" : "lease";
  const { matches } = rankEvidence(home, rows, segment, at);
  const result = evaluate(
    matches,
    segment,
    at,
    appraisalAnchor(parsed, kind, at),
  );
  const local = result.local;
  return {
    assessedAt: at.toISOString(),
    suggestedIds: result.shortlist.map((m) => ids.get(m.row)!),
    eligible: matches.length,
    sample: local?.pool.length ?? 0,
    local: local && Math.round(local.value),
    thin: !local || local.effective < 4,
    scattered: !!local && local.mad > 0.15,
    startingEstimate: result.anchor?.value,
    ...(sales && local && result.candidate
      ? {
          trialMidpoint: Math.round(result.candidate),
          trialWeight: result.weight,
        }
      : {}),
  };
}
