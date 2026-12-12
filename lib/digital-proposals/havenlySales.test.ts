import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { havenlySalesExample } from "@/lib/sales-appraisal/havenlySalesExample";
import { SALES_APPRAISAL_DISCLAIMER } from "@/lib/sales-appraisal/salesAppraisalDisclaimer";
import { formatCurrency } from "@/lib/reports/formatters";
import { applyAssignment, assignmentBrand, defaultAssignment } from "./assignment";
import { proposalFromAppraisalReport, proposalFromReport } from "./data";
import { validateProposalDraft } from "./template";
import { viewerSnapshotSchema } from "./viewerSnapshot";
import { proposalPrintHtml } from "./print";
import { comparablePrice, saleEstimate, salePosition, selectedSales } from "./salesPresentation";

const { agency } = createLintRegressionFixtures();
const havenly = { ...agency, id: "55e0a778-9604-4725-975f-657cb83b17e2" };
const assignment = defaultAssignment(havenly, "sales");
const brand = assignmentBrand(assignment);
const report = havenlySalesExample(true);
const data = proposalFromAppraisalReport(report, "sales", null, assignment.defaults.templateId);

it("matches the Havenly account and sales kind, with no name-based assignment", () => {
  expect(assignment.defaults.templateId).toBe("havenly-sales");
  expect(brand).toMatchObject({ primary: "#009eca", headingFont: "Manrope, Arial, sans-serif", radius: 0 });
  expect(defaultAssignment({ ...agency, name: "Havenly Property" }, "sales").defaults.templateId).toBe("appraisal-base");
  expect(validateProposalDraft(assignment.defaults, data).errors).toEqual([]);
  expect(validateProposalDraft(assignment.defaults, proposalFromReport(report)).draft).toBeNull();
  expect(validateProposalDraft(assignment.defaults, proposalFromAppraisalReport(report, "lease")).draft).toBeNull();
  expect(validateProposalDraft(defaultAssignment(havenly, "lease").defaults, data).draft).toBeNull();
});

it("upgrades editable pages while preserving choices, old snapshots and generic sales projections", () => {
  const generic = defaultAssignment(agency, "sales");
  const previous = proposalFromAppraisalReport(report, "sales", null, generic.defaults.templateId);
  expect(previous.appraisal!.comparables[0]).not.toHaveProperty("area");
  expect(previous.appraisal!.comparables[0]).not.toHaveProperty("carSpaces");
  const snapshot = viewerSnapshotSchema.parse({ version: 1, data: previous, draft: generic.defaults,
    brand: assignmentBrand(generic), attachments: [] });
  const legacy = structuredClone(generic.defaults);
  legacy.agentIds = [crypto.randomUUID()];
  legacy.attachmentIds = [crypto.randomUUID()];
  legacy.propertyImages = { heroImageUrl: data.property.gallery[1], gallery: data.property.gallery };
  legacy.links = [{ id: crypto.randomUUID(), label: "Review terms", kind: "sign", url: "https://example.com" }];
  legacy.pages.find(page => page.id === "evidence")!.enabled = false;
  const draft = applyAssignment(legacy, assignment);
  expect(draft.pages.filter(page => page.enabled).map(page => page.id)).toEqual(["property", "appraisal", "service", "campaign", "next-steps"]);
  for (const key of ["agentIds", "attachmentIds", "links", "propertyImages"] as const) expect(draft[key]).toEqual(legacy[key]);
  draft.pages.find(page => page.id === "campaign")!.enabled = false;
  expect(applyAssignment(draft, assignment).pages).toEqual(draft.pages);
  expect(snapshot.draft).toEqual(generic.defaults);
  expect(snapshot.draft.pages.some(page => page.id === "campaign")).toBe(false);
  expect(proposalPrintHtml(snapshot)).not.toContain("Private treaty");
});

it("exposes relevant areas and parking only, even if a unit has a land measurement", () => {
  const source = structuredClone(report);
  const [unit, townhouse, house] = source.sales_enrichment!.comps;
  Object.assign(unit, { land_area_sqm: 9000, listing_url: "https://example.com/private" });
  Object.assign(townhouse, { property_type: "townhouse", land_area_sqm: 85 });
  Object.assign(house, { property_type: "house", land_area_sqm: 520 });
  const items = proposalFromAppraisalReport(source, "sales", null, assignment.defaults.templateId).appraisal!.comparables;
  expect(items[0]).toMatchObject({ carSpaces: 1, area: { kind: "floor", value: 95 } });
  expect(items[1].area).toBeNull();
  expect(items[2].area).toEqual({ kind: "land", value: 520 });
  expect(JSON.stringify(items)).not.toMatch(/9000|private|listing_url/);
});

it("compares prices against the reviewed range, ignoring unsold and undisclosed prices", () => {
  const appraisal = structuredClone(data.appraisal);
  if (appraisal?.kind !== "sales") throw Error("Missing sales data");
  const items = appraisal.comparables;
  items[0].price = null;
  items[1].price = 0;
  items[4].price = 1_400_000;
  const chart = selectedSales(appraisal)!;
  expect(chart.sales.map(item => item.price)).toEqual([1_280_000, 1_365_000]);
  expect(chart.start).toBe("0%");
  expect(chart.end).toBe("100%");
  expect(comparablePrice(items[4], formatCurrency)).toBe("Offers over $1,400,000");
  expect(comparablePrice(items[1], formatCurrency)).toBe("Price not disclosed");
  expect(salePosition(1_220_000, appraisal, formatCurrency)).toBe("Within your estimated range");
  expect(salePosition(1_380_000, appraisal, formatCurrency)).toBe("Within your estimated range");
  expect(salePosition(1_390_000, appraisal, formatCurrency)).toBe("$10,000 above your estimated range");
  expect(salePosition(1_110_000, appraisal, formatCurrency)).toBe("$110,000 below your estimated range");
  appraisal.minimum = appraisal.maximum;
  expect(selectedSales(appraisal)).toBeNull();
  expect(saleEstimate(appraisal, formatCurrency)).toBe("$1,380,000");
  appraisal.maximum = null;
  expect(saleEstimate(appraisal, formatCurrency)).toBe("$1,300,000");
  expect(salePosition(1_220_000, appraisal, formatCurrency)).toBeNull();
});

it("prints frozen sales copy, both campaign options and the vendor disclaimer, with hidden estimates respected", () => {
  const draft = applyAssignment(null, assignment);
  const snapshot = viewerSnapshotSchema.parse({ version: 1, draft, data, brand, attachments: [] });
  draft.pages.find(page => page.id === "campaign")!.sellingMethods![0].headline = "Later revision";
  expect(data.disclaimer).toBe(SALES_APPRAISAL_DISCLAIMER);
  const html = proposalPrintHtml(snapshot);
  expect(html).toContain("Private treaty");
  expect(html).toContain("confidential reserve");
  expect(html).toContain("Agree on costs and timing");
  expect(html).toContain("Offers over $1,400,000");
  expect(html).toContain("95 m² floor");
  expect(html).toContain("$140,000 below your estimated range");
  expect(html).not.toMatch(/Later revision|our management|STR revenue|rental income|short-term rental/i);
  snapshot.draft.pages.find(page => page.kind === "comparison")!.enabled = false;
  expect(proposalPrintHtml(snapshot)).not.toContain("below your estimated range");
});
