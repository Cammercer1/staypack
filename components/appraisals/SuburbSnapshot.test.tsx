import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { suburbInsights } from "@/lib/appraisals/suburbInsights";
import { resolveAppraisalInput } from "@/lib/appraisals/resolveAppraisalInput";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { createEmptyReportDraft } from "@/lib/reports/emptyReportDraft";
import { buildLeaseAppraisalReport } from "@/lib/lease-appraisal/buildLeaseAppraisalReport";
import { buildSalesAppraisalReport } from "@/lib/sales-appraisal/buildSalesAppraisalReport";
import { proposalFromAppraisalReport } from "@/lib/digital-proposals/data";
import { defaultAssignment } from "@/lib/digital-proposals/assignment";
import { BRAND_DEFAULTS } from "@/lib/digital-proposals/brand";
import { buildProposalPdfReport } from "@/lib/digital-proposals/pdfReport";
import { proposalSnapshotSchema } from "@/lib/digital-proposals/workspace";
import { proposalPrintHtml } from "@/lib/digital-proposals/print";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { SuburbSnapshot } from "./SuburbSnapshot";

const { agency } = createLintRegressionFixtures();
const stats = { medianSoldPrice: 475000, medianWeeklyRent: 500, daysOnMarket: 27 };
function subject() {
  return createEmptyListingDraft({
    property_address: "1 Example Road", suburb: "Swan Hill", state: "VIC", postcode: "3585", bedrooms: 3,
    scraped_listing_json: {
      images: [], agents: [], confidence: "high", warnings: [], suburb: "Swan Hill",
      domainAvm: {
        address: "1 Example Road", urlSlug: "private-id", matchedAt: "2026-12-23T06:28:13Z",
        comparableSales: [], suburbMarket: { ...stats },
        rentalEstimate: { weeklyRent: 525, confidence: "medium", date: new Date().toISOString() },
        valuation: { lowerPrice: 440000, midPrice: 510000, upperPrice: 580000, confidence: "medium", date: new Date().toISOString() },
      },
    },
  });
}

it.each(["lease", "sales"] as const)("freezes the matched suburb figures independently of the %s guide", kind => {
  const listing = subject();
  const parsed = resolveAppraisalInput(listing);
  const build = kind === "sales" ? buildSalesAppraisalReport : buildLeaseAppraisalReport;
  const args = { agency, listing, parsed, report: createEmptyReportDraft() };
  const report = build(args);
  expect(report.suburb_insights).toMatchObject(stats);
  delete parsed.domainAvm!.suburbMarket;
  const without = build(args);
  expect(without.suburb_insights).toBeUndefined();
  expect(report.sale_estimate).toEqual(without.sale_estimate);
  expect(report.ltr).toEqual(without.ltr);
  const data = proposalFromAppraisalReport(report, kind);
  const pdfReport = buildProposalPdfReport(report);
  const snapshot = proposalSnapshotSchema.parse({ version: 1, data, pdfReport,
    draft: defaultAssignment(agency, kind).defaults, brand: BRAND_DEFAULTS, attachments: [] });
  const insights = snapshot.data.appraisal?.suburbInsights;
  expect(insights).toMatchObject(stats);
  expect(snapshot.pdfReport?.suburb_insights).toEqual(insights);
  expect(JSON.stringify(snapshot)).not.toContain("private-id");
  expect(proposalPrintHtml(snapshot)).toContain("Median advertised rent");
  for (const view of ["editor", "proposal", "print"] as const) {
    const html = renderToStaticMarkup(<SuburbSnapshot insights={insights} view={view} kind={kind} />);
    for (const value of ["Swan Hill", "$475,000", "$500/wk", "Days on market", "27", "Domain", "23 Dec 2026"]) expect(html).toContain(value);
    expect(html.indexOf("$500/wk") < html.indexOf("$475,000")).toBe(kind === "lease");
  }
});

it("suppresses absent, invalid, mismatched and non-Australian evidence without losing valid fields", () => {
  const listing = subject();
  expect(suburbInsights(resolveAppraisalInput({ ...listing, suburb: "Bendigo" }))).toBeUndefined();
  const parsed = resolveAppraisalInput(listing);
  expect(suburbInsights({ ...parsed, country: "US" })).toBeUndefined();
  parsed.domainAvm!.suburbMarket = { medianSoldPrice: NaN, daysOnMarket: -1, medianWeeklyRent: 500 };
  parsed.domainAvm!.matchedAt = "unknown";
  const html = renderToStaticMarkup(<SuburbSnapshot insights={suburbInsights(parsed)} kind="sales" view="proposal" />);
  expect(html).toContain("$500/wk");
  expect(html).not.toMatch(/Median sold|Days on market|Retrieved|undefined|NaN/);
  parsed.domainAvm!.suburbMarket = {};
  expect(suburbInsights(parsed)).toBeUndefined();
  expect(renderToStaticMarkup(<SuburbSnapshot kind="lease" view="editor" />)).toBe("");
});
