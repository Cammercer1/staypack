// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createProposalFixture } from "@/lib/digital-proposals/fixtures";
import { DEFAULT_PROPOSAL_DRAFT } from "@/lib/digital-proposals/template";
import { BRAND_DEFAULTS } from "@/lib/digital-proposals/brand";
import { ProposalTracking } from "../ProposalTracking";
import { PropertyProvidersProposal } from "./PropertyProvidersProposal";

const versionId = "00000000-0000-4000-8000-000000000001";
const signId = "00000000-0000-4000-8000-000000000002";
const fileId = "00000000-0000-4000-8000-000000000003";
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each(["agency-proposal", "property-providers"] as const)("captures displayed pages, comparisons and next steps on a public %s link", async templateId => {
  const request = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", request);
  const data = createProposalFixture();
  data.agency.email = "team@example.test";
  const draft = { ...DEFAULT_PROPOSAL_DRAFT, templateId, motion: false, pages: DEFAULT_PROPOSAL_DRAFT.pages.filter(page => ["comparison", "next_steps"].includes(page.kind)),
    links: [{ id: signId, label: "Review agreement", kind: "sign" as const, url: "https://example.test/agreement" }] };
  render(<ProposalTracking token="synthetic" versionId={versionId}><PropertyProvidersProposal data={data} draft={draft} brand={BRAND_DEFAULTS}
    initialPage="appraisal" pdfHref="/example.pdf" attachments={[{ id: fileId, name: "Guide.pdf", href: "/guide.pdf", byte_size: 50 }]} /></ProposalTracking>);
  await act(async () => vi.advanceTimersByTimeAsync(700));
  fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
  fireEvent.click(screen.getByRole("link", { name: "Next" }));
  await act(async () => vi.advanceTimersByTimeAsync(700));
  for (const name of ["Review agreement", "Guide.pdf", "Download proposal PDF", /Email Coast/]) {
    const link = screen.getByRole("link", { name });
    link.addEventListener("click", event => event.preventDefault(), { once: true });
    fireEvent.click(link);
  }
  const events = request.mock.calls.map(([, init]) => JSON.parse(init.body));
  expect(events.map(({ kind, target }) => [kind, target])).toEqual([
    ["open", "proposal"], ["page", "appraisal"], ["comparison", "monthly"], ["page", "next-steps"],
    ["agreement", signId], ["document", fileId], ["pdf", "proposal"], ["action", "contact-email"],
  ]);
  expect(new Set(events.map(event => event.versionId))).toEqual(new Set([versionId]));
  expect(JSON.stringify(events)).not.toContain("team@example.test");
});
