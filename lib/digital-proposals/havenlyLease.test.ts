import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { LEASE_APPRAISAL_DISCLAIMER } from "@/lib/lease-appraisal/leaseAppraisalDisclaimer";
import { getLeaseAppraisalPlaygroundReport } from "@/lib/lease-appraisal/leaseAppraisalPlayground";
import { DEFAULT_DISCLAIMER } from "@/lib/types";
import { applyAssignment, assignmentBrand, defaultAssignment } from "./assignment";
import { proposalFromAppraisalReport, proposalFromReport } from "./data";
import { validateProposalDraft } from "./template";
import { viewerSnapshotSchema } from "./viewerSnapshot";
import { proposalPrintHtml } from "./print";

const { agency } = createLintRegressionFixtures();
const havenly = { ...agency, id: "55e0a778-9604-4725-975f-657cb83b17e2" };
const report = getLeaseAppraisalPlaygroundReport();
const assignment = defaultAssignment(havenly, "lease");
const data = proposalFromAppraisalReport(report, "lease", null, assignment.defaults.templateId);

it("uses the reviewed design only for the Havenly rental account", () => {
  expect(assignment.defaults.templateId).toBe("havenly-lease");
  expect(assignment.version).toBe(1);
  expect(assignmentBrand(assignment)).toMatchObject({ primary: "#009eca", headingFont: "Manrope, Arial, sans-serif", radius: 0 });
  expect(defaultAssignment({ ...agency, name: "havenly property" }, "lease").defaults.templateId).toBe("appraisal-base");
  expect(defaultAssignment(havenly, "sales").defaults.templateId).toBe("appraisal-base");
  expect(defaultAssignment(havenly, "str").defaults.templateId).toBe("editorial-base");
  expect(validateProposalDraft(assignment.defaults, data).errors).toEqual([]);
  expect(validateProposalDraft(assignment.defaults, proposalFromReport(report)).draft).toBeNull();
  expect(validateProposalDraft(assignment.defaults, proposalFromAppraisalReport(report, "sales")).draft).toBeNull();
});

it("upgrades the old empty service page once and retains agent choices and frozen publications", () => {
  const previous = defaultAssignment(agency, "lease");
  const legacy = structuredClone(previous.defaults);
  const priorData = proposalFromAppraisalReport(report, "lease", null, previous.defaults.templateId);
  expect(priorData.appraisal).not.toHaveProperty("market.segment");
  expect(priorData.appraisal?.comparables[0]).not.toHaveProperty("carSpaces");
  const original = viewerSnapshotSchema.parse({ version: 1, data: priorData, draft: legacy, brand: assignmentBrand(previous), attachments: [] });
  legacy.agentIds = [crypto.randomUUID()];
  legacy.attachmentIds = [crypto.randomUUID()];
  legacy.links = [{ id: crypto.randomUUID(), kind: "sign", label: "Review agreement", url: "https://example.com" }];
  legacy.propertyImages = { heroImageUrl: data.property.gallery[1], gallery: data.property.gallery };
  legacy.pages.reverse();
  const next = applyAssignment(legacy, assignment);
  expect(next.pages.map(p => p.id)).toEqual(legacy.pages.map(p => p.id));
  expect(next.pages.find(p => p.id === "service")).toMatchObject({ enabled: true, kind: "service" });
  for (const key of ["agentIds", "attachmentIds", "links", "propertyImages"] as const) expect(next[key]).toEqual(legacy[key]);
  next.pages.find(p => p.id === "service")!.enabled = false;
  expect(applyAssignment(next, assignment).pages.find(p => p.id === "service")!.enabled).toBe(false);
  expect(original.draft).toEqual(previous.defaults);
  expect(original.draft.pages.find(p => p.id === "service")).toMatchObject({ enabled: false, kind: "text" });
});

it("keeps the rental service, market segment and owner disclaimer in a frozen snapshot", () => {
  const source = structuredClone(report);
  source.copy.disclaimer = DEFAULT_DISCLAIMER;
  source.ltr_enrichment!.comps[0].car_spaces = 1;
  const draft = applyAssignment(null, assignment);
  const snapshot = viewerSnapshotSchema.parse({ version: 1, data: proposalFromAppraisalReport(source, "lease", null, draft.templateId), draft,
    brand: assignmentBrand(assignment), attachments: [] });
  expect(snapshot.draft.pages.filter(p => p.enabled).map(p => p.kind)).toEqual(["hero", "comparison", "evidence", "service", "next_steps"]);
  expect(snapshot.data.appraisal).toMatchObject({ kind: "lease", market: { segment: "unit", medianWeeklyRent: 785 } });
  expect(snapshot.data.appraisal!.comparables[0].carSpaces).toBe(1);
  expect(snapshot.data.disclaimer).toBe(LEASE_APPRAISAL_DISCLAIMER);
  expect(data.disclaimer).toBe(report.copy.disclaimer);
  expect(snapshot.data.agents).toEqual([]);
  draft.pages.find(p => p.kind === "service")!.service!.headline = "Later edit";
  const html = proposalPrintHtml(snapshot);
  expect(html).toContain("Thoughtfully managed.");
  expect(html).toContain("Finding the right tenant");
  expect(html).not.toMatch(/Later edit|Great stays|Short-term rental|STR revenue|turnovers|booking/i);
});
