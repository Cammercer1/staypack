import type { AppraisalProposalData } from "./appraisalData";

export type SalesAppraisal = Extract<AppraisalProposalData, { kind: "sales" }>;
type Comparable = SalesAppraisal["comparables"][number];
type Money = (amount: number) => string;

export function saleEstimate({ minimum, maximum, midpoint }: SalesAppraisal, money: Money) {
  if (minimum && maximum && minimum <= maximum) {
    const low = money(minimum), high = money(maximum);
    return low === high ? low : `${low} – ${high}`;
  }
  return midpoint ? money(midpoint) : null;
}

// Preserve qualifiers like "Offers over" on advertised prices. Never infer a result from prose.
export function comparablePrice(item: Comparable, money: Money) {
  const display = item.priceDisplay?.trim();
  if (item.status === "for_sale" && display) return display;
  return item.price ? money(item.price) : display || "Price not disclosed";
}

export function salePosition(price: number, { minimum, maximum }: SalesAppraisal, money: Money) {
  if (!minimum || !maximum || minimum > maximum) return null;
  const target = maximum === minimum ? "your estimate" : "your estimated range";
  if (price < minimum) return `${money(minimum - price)} below ${target}`;
  if (price > maximum) return `${money(price - maximum)} above ${target}`;
  return maximum === minimum ? "Matches your estimate" : "Within your estimated range";
}

/** The bounds reflect this selection, never a suburb-wide distribution or a new estimate. */
export function selectedSales(appraisal: SalesAppraisal) {
  const { minimum, maximum } = appraisal;
  if (!minimum || !maximum || minimum >= maximum) return null;
  const sales = appraisal.comparables.flatMap(item =>
    item.status === "sold" && item.price ? [{ ...item, price: item.price }] : []
  ).sort((a, b) => a.price - b.price);
  if (!sales.length) return null;
  const low = Math.min(minimum, sales[0].price);
  const high = Math.max(maximum, sales[sales.length - 1].price);
  const position = (amount: number) => `${100 * (amount - low) / (high - low)}%`;
  const within = sales.filter(sale => sale.price >= minimum && sale.price <= maximum).length;
  const centre = (minimum + maximum) / 2;
  const nearest = sales.reduce((a, b) => Math.abs(a.price - centre) <= Math.abs(b.price - centre) ? a : b);
  return { sales, low, high, within, nearest, start: position(minimum), end: position(maximum), position };
}

export const saleSteps = [
  ["Walk through together", "Show us the improvements you’ve made. We’ll check the appraisal against the home as it stands and identify any work worth doing before photos."],
  ["Agree on costs and timing", "We’ll set out our commission, marketing costs and proposed dates in writing so you can review them before you appoint us."],
  ["Prepare for the first inspection", "Once appointed, we’ll coordinate photos and viewings with you. After inspections we’ll discuss buyer feedback and any offers together."],
];
