// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProposalError } from "@/lib/digital-proposals/errors";
import AppraisalActivityPage from "./page";

const mocks = vi.hoisted(() => ({ access: vi.fn(), published: vi.fn() }));
vi.mock("@/lib/appraisals/access", () => ({ requireAppraisalAccess: mocks.access }));
vi.mock("@/lib/digital-proposals/publication", () => ({ hasPublishedProposal: mocks.published }));
vi.mock("@/components/digital-proposals/ProposalActivity", () => ({
  ProposalActivity: ({ hasLiveLink }: { hasLiveLink: boolean }) => createElement("p", null, hasLiveLink ? "Live proposal" : "Historical activity"),
}));
const params = Promise.resolve({ reportId: "report-a" });
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it.each(["str", "lease", "sales"])("links the activity page back to its %s appraisal editor", async kind => {
  mocks.access.mockResolvedValue({ supabase: {}, agency: { id: "agency-a" }, report: { id: "report-a" },
    listing: {}, appraisal: { kind }, workingListing: { property_address: "12 Example Street" } });
  mocks.published.mockResolvedValue(true);
  render(await AppraisalActivityPage({ params }));
  expect(screen.getByRole("heading", { name: "12 Example Street" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to appraisal" }).getAttribute("href"))
    .toBe(kind === "str" ? "/short-term-rentals/appraisals/report-a" : "/appraisals/report-a");
  expect(screen.getByText("Live proposal")).toBeTruthy();
});

it("preserves historical activity when the listing is archived", async () => {
  mocks.access.mockResolvedValue({ supabase: {}, agency: { id: "agency-a" }, report: { id: "report-a" },
    listing: { status: "archived" }, appraisal: { kind: "str" }, workingListing: {} });
  render(await AppraisalActivityPage({ params }));
  expect(screen.getByText("Historical activity")).toBeTruthy();
  expect(mocks.published).not.toHaveBeenCalled();
});

it("checks appraisal access before loading publication details", async () => {
  mocks.access.mockRejectedValue(new ProposalError("Appraisal not found.", 404));
  await expect(AppraisalActivityPage({ params })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  expect(mocks.published).not.toHaveBeenCalled();
});
