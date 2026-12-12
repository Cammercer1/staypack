import type { ProposalData } from "./data";

export type ComparisonMode = "annual" | "monthly" | "yield";
export function proposalAppraisalLabel(kind?: "lease" | "sales" | "str") {
  if (kind === "lease") return "Rental appraisal";
  if (kind === "sales") return "Sales appraisal";
  return "Short-term rental appraisal";
}

export type ScenarioId = "ltr" | "market" | "managed";

export function managedScenarioLabel(data: ProposalData): string {
  return data.agency.name.trim() || "Professionally managed";
}

/** Presentation order only: keep the saved selection intact and preserve ties. */
export function comparablesByEstimate(data: ProposalData): ProposalData["comparables"] {
  const estimate = data.str.managed.annualRevenue ?? data.str.market.annualRevenue;
  const comparables = [...data.comparables];
  if (estimate === null) return comparables;
  return comparables.sort((a, b) => {
    if (a.annualRevenue === null) return b.annualRevenue === null ? 0 : 1;
    if (b.annualRevenue === null) return -1;
    return Math.abs(a.annualRevenue - estimate) - Math.abs(b.annualRevenue - estimate);
  });
}

export function comparisonRows(data: ProposalData, mode: ComparisonMode) {
  const value = data.property.estimatedValue;
  return ([
    { id: "ltr", label: "Long-term rental", annual: data.ltr.annualRent },
    { id: "market", label: "Market short-term rental", annual: data.str.market.annualRevenue },
    { id: "managed", label: managedScenarioLabel(data), annual: data.str.managed.annualRevenue },
  ] as const).filter(row => row.id !== "ltr" || row.annual !== null).map(row => ({ ...row, value: row.annual === null ? null
    : mode === "yield" ? value !== null && value > 0 ? row.annual / value * 100 : null
    : mode === "monthly" ? row.annual / 12 : row.annual }));
}

export function coverStreet(title: string, property: ProposalData["property"]) {
  const place = [property.suburb, property.state, property.postcode].filter(Boolean).join(" ");
  // Many listings already include the suburb on the street line.
  const comma = title.lastIndexOf(",");
  const suffix = title.slice(comma + 1).trim().toLowerCase();
  const split = comma > 0 && [property.suburb, place].some(value => value && value.toLowerCase() === suffix);
  return split ? title.slice(0, comma) : title;
}
