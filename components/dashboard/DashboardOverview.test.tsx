// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { DashboardOverview } from "./DashboardOverview";

afterEach(cleanup);

it("opens activity directly from a published appraisal", () => {
  const { appraisal, report, listing } = createLintRegressionFixtures();
  render(<DashboardOverview agencyName="Agency" counts={{}} loadError={false} appraisals={[{ ...appraisal, kind: "str",
    proposal_status: "Published", report: { ...report, listing } }]} />);
  expect(screen.getByRole("link", { name: /View client activity for/ }).getAttribute("href")).toBe(`/appraisals/${appraisal.report_id}/activity`);
});

it("starts work in appraisals and keeps property marketing in Brochures", () => {
  render(<DashboardOverview agencyName="Agency" appraisals={[]} counts={{ draft: 4, ready: 2, published: 1 }} loadError={false} />);
  expect(screen.queryByRole("link", { name: "New listing" })).toBeNull();
  expect(screen.getByRole("link", { name: "New appraisal" }).getAttribute("href")).toBe("/appraisals/new");
  expect(screen.getByRole("link", { name: /Draft 4/ }).getAttribute("href")).toBe("/appraisals?status=draft");
  expect(screen.getByRole("link", { name: /Brochures.*Open brochures/ }).getAttribute("href")).toBe("/brochures");
});
