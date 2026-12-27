// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { requireListingAccess } from "@/lib/auth/requireUser";
import { reviewSavedAppraisalPhotos } from "@/lib/listings/savedAppraisalPhotos";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import NewAppraisalPage from "@/app/(app)/appraisals/new/page";
import NewStrAppraisalPage from "@/app/(app)/short-term-rentals/appraisals/new/page";
import ListingReportEditorPage from "@/app/(app)/short-term-rentals/appraisals/[reportId]/page";

const savedProperty = vi.hoisted(() => vi.fn());
const savedAppraisal = vi.hoisted(() => vi.fn());
vi.mock("@/lib/digital-proposals/publication", () => ({ hasPublishedProposal: async () => false }));
vi.mock("@/components/str-appraisals/AppraisalArchiveControl", () => ({ AppraisalArchiveControl: () => null }));
vi.mock("@/components/reports/ReportEditor", () => ({ ReportEditor: ({ deferProfileRefresh }: { deferProfileRefresh: boolean }) =>
  <p>{deferProfileRefresh ? "Manual retry" : "Automatic lookup"}</p> }));
vi.mock("@/lib/listings/savedAppraisalPhotos", () => ({ reviewSavedAppraisalPhotos: vi.fn(async listing => listing) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), notFound: () => { throw new Error("not found"); } }));
vi.mock("@/lib/auth/requireUser", () => ({ requireAgency: async () => ({ supabase: {}, agency: { id: "agency" }, user: { id: "user" } }), requireListingAccess: vi.fn() }));
vi.mock("@/lib/str-appraisals/service", () => ({ requireStrAppraisalAccess: savedAppraisal, requireStrWorkspaceAccess: async () => {
  const query = { select: () => query, eq: () => query, neq: () => query, maybeSingle: savedProperty };
  return { supabase: { from: () => query }, agency: { id: "agency" }, user: { id: "user" } };
} }));
vi.mock("@/components/properties/PropertyStartFlow", () => ({ PropertyStartFlow: () => <p>Choose property</p> }));
vi.mock("@/lib/clients/sourceRecipient", () => ({ loadRecipientFromSource: async (_db: unknown, _agency: string, id: string) => ({ mode: "named", name: id === "source-a" ? "Jordan Taylor" : "Sam Taylor", email: "", phone: "" }) }));
afterEach(cleanup);

it.each(["str", "lease", "sales"] as const)("resets the selected contact when navigation changes the explicit source report for %s", async kind => {
  async function page(source: string) {
    return kind === "str" ? NewStrAppraisalPage({ searchParams: Promise.resolve({ source_report_id: source }) }) : NewAppraisalPage({ searchParams: Promise.resolve({ kind, source_report_id: source }) });
  }
  const view = render(await page("source-a"));
  expect(screen.getByText("Jordan Taylor")).toBeTruthy();
  view.rerender(await page("source-b"));
  expect(screen.getByText("Sam Taylor")).toBeTruthy();
  expect(screen.queryByText("Jordan Taylor")).toBeNull();
});

it.each(["str", "lease", "sales"] as const)("reviews saved photos and plans for appraisal deep links (%s)", async kind => {
  const listing = createEmptyListingDraft({ id: "saved" });
  vi.mocked(reviewSavedAppraisalPhotos).mockClear();
  vi.mocked(requireListingAccess).mockResolvedValueOnce({ listing } as Awaited<ReturnType<typeof requireListingAccess>>);
  await NewAppraisalPage({ searchParams: Promise.resolve({ kind, listing_id: "saved" }) });
  if (kind === "str") expect(reviewSavedAppraisalPhotos).toHaveBeenCalledWith(listing, { includeProfile: true });
  else expect(reviewSavedAppraisalPhotos).toHaveBeenCalledWith(listing);
});

it("reviews a direct STR link using the same profile handoff", async () => {
  const listing = createEmptyListingDraft({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" });
  savedProperty.mockResolvedValueOnce({ data: listing });
  vi.mocked(reviewSavedAppraisalPhotos).mockClear();
  await NewStrAppraisalPage({ searchParams: Promise.resolve({ listing_id: listing.id }) });
  expect(reviewSavedAppraisalPhotos).toHaveBeenCalledExactlyOnceWith(listing, { includeProfile: true });
});

it.each(["archived", "other country"])("rejects an %s direct link before any paid property lookup", async scenario => {
  const listing = createEmptyListingDraft({
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ...(scenario === "archived" ? { status: "archived" as const } : { country: "United States" }),
  });
  savedProperty.mockResolvedValueOnce({ data: listing });
  vi.mocked(requireListingAccess).mockResolvedValueOnce({ listing } as Awaited<ReturnType<typeof requireListingAccess>>);
  vi.mocked(reviewSavedAppraisalPhotos).mockClear();
  const searchParams = Promise.resolve({ kind: "str", listing_id: listing.id });
  await expect(NewAppraisalPage({ searchParams })).rejects.toThrow("not found");
  await expect(NewStrAppraisalPage({ searchParams })).rejects.toThrow("not found");
  expect(reviewSavedAppraisalPhotos).not.toHaveBeenCalled();
});

function openDraft(attemptedAt?: number, address = "4/28 Example Street") {
  const listing = createEmptyListingDraft({ id: "saved", property_address: address });
  savedAppraisal.mockResolvedValueOnce({
    listing, agency: { id: "agency" }, report: { id: "report", status: "draft" },
    appraisal: { kind: "str", inputs_json: { listing: { ...listing, property_address: "4/28 Example Street" }, strProfileAttemptedAt: attemptedAt } },
  });
  return ListingReportEditorPage({ params: Promise.resolve({ reportId: "report" }) });
}

it("only defers an automatic STR retry after a recent verified failed attempt", async () => {
  const now = Date.now();
  const view = render(await openDraft(now));
  expect(screen.getByText("Manual retry")).toBeTruthy();
  for (const attemptedAt of [undefined, now - 10 * 60_000, now + 60_000]) {
    view.rerender(await openDraft(attemptedAt));
    expect(screen.getByText("Automatic lookup")).toBeTruthy();
  }
});

it("offers recovery before the estimate when a saved STR unit has changed", async () => {
  render(await openDraft(Date.now(), "5/28 Example Street"));
  expect(screen.getByRole("link", { name: "Check saved address" }).getAttribute("href")).toBe("/listings/saved");
  expect(screen.getByRole("link", { name: "New appraisal" }).getAttribute("href")).toBe("/short-term-rentals/appraisals/new");
  expect(screen.queryByText(/Automatic lookup|Manual retry/)).toBeNull();
});
