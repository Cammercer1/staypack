// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, useImperativeHandle, type Ref, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AppraisalWorkspace } from "./AppraisalWorkspace";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import type { WorkspaceAppraisal } from "@/lib/appraisals/workspaceTypes";
import type { LeaseAppraisalJob } from "@/lib/types";
import { editAppraisalEvidence } from "@/lib/appraisals/workspaceInputs";
import { confirmRental, takeRentalConfirmation } from "@/lib/appraisals/rentalConfirmation";

const { savePendingEdits } = vi.hoisted(() => ({ savePendingEdits: vi.fn() }));

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/components/str-appraisals/AppraisalCustomerPanel", () => ({ AppraisalCustomerPanel: ({ layout }: { layout?: string }) => <button data-layout={layout}>Edit customer</button> }));
vi.mock("@/components/str-appraisals/AppraisalArchiveControl", () => ({ AppraisalArchiveControl: () => null }));
vi.mock("@/components/digital-proposals/ProposalWorkflow", () => ({
  ProposalWorkflow: ({ ref, onBusyChange, customerPanel }: { ref: Ref<{ savePendingEdits: () => Promise<boolean> }>; onBusyChange: (busy: boolean) => void; customerPanel?: ReactNode }) => {
    useImperativeHandle(ref, () => ({ savePendingEdits }));
    return <>{customerPanel}<p>Proposal editor</p><button onClick={() => onBusyChange(true)}>Begin publishing</button><button onClick={() => onBusyChange(false)}>Finish publishing</button></>;
  },
}));
beforeEach(() => { savePendingEdits.mockReset().mockResolvedValue(true); vi.stubGlobal("scrollTo", vi.fn()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(["lease", "sales"] as const)("%s: opens published proposals at sharing even when the estimate needs review", kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 2, document_revision: 1, document_json: fixture[kind].final_report_json };
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} hasPublishedProposal archived={false} />);
  expect(screen.getByRole("button", { name: kind === "lease" ? "3. Check proposal" : "4. Get link or PDF" }).getAttribute("aria-current")).toBe("step");
  expect(screen.getByRole("button", { name: "Edit customer" }).getAttribute("data-layout")).toBe("inline");
  expect(screen.queryByText("Edit property details")).toBeNull();
});

it.each(["lease", "sales"] as const)("%s: keeps the optional client in sharing and starts an unpublished prepared proposal at step 3", async kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  expect(screen.getByRole("button", { name: "3. Check proposal" }).getAttribute("aria-current")).toBe("step");
  if (kind === "lease") {
    expect(screen.queryByRole("button", { name: "4. Get link or PDF" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit customer" }).getAttribute("data-layout")).toBe("inline");
    return;
  }
  expect(screen.queryByRole("button", { name: "Edit customer" })).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "4. Get link or PDF" })); });
  expect(screen.getByRole("button", { name: "Edit customer" }).getAttribute("data-layout")).toBe("inline");
  expect(savePendingEdits).toHaveBeenCalledOnce();
});

it("keeps navigation in place after a save error and allows a successful retry", async () => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind: "lease", inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture.lease.final_report_json };
  savePendingEdits.mockRejectedValueOnce(new Error("Connection lost. Try again.")).mockResolvedValueOnce(true);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  expect(screen.getByRole("button", { name: "3. Check proposal" }).getAttribute("aria-current")).toBe("step");
  expect(screen.getByRole("alert").textContent).toBe("Connection lost. Try again.");
  expect(document.activeElement).toBe(screen.getByRole("alert"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "2. Review estimate" }).getAttribute("aria-current")).toBe("step");
});

it("saves once and locks navigation and client editing until a step change finishes", async () => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind: "sales", inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture.sales.final_report_json };
  let finishSave!: (saved: boolean) => void;
  savePendingEdits.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} hasPublishedProposal archived={false} />);
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: "3. Check proposal" }));
    fireEvent.click(screen.getByRole("button", { name: "1. Confirm property" }));
  });
  expect(savePendingEdits).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Edit customer" }).matches(":disabled")).toBe(true);
  await act(async () => finishSave(true));
  expect(screen.getByRole("button", { name: "3. Check proposal" }).getAttribute("aria-current")).toBe("step");
});

it.each(["lease", "sales"] as const)("%s: saves proposal edits before explicitly refreshing wording without publishing", async kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  const events: string[] = [];
  savePendingEdits.mockImplementation(async () => { events.push("save"); return true; });
  const fetcher = vi.fn().mockImplementation(async () => {
    events.push("refresh");
    return Response.json({ appraisal: { ...appraisal, updated_at: "2026-10-16T01:00:00Z" } });
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  fireEvent.click(screen.getByText("More options"));
  fireEvent.click(screen.getByRole("button", { name: "Refresh proposal wording" }));
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  expect(events).toEqual(["save", "refresh"]);
  expect(fetcher.mock.calls[0][0]).toBe(`/api/appraisals/${appraisal.report_id}/prepare`);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ expected_updated_at: fixture.listing.updated_at, refresh_copy: true });
});

it("does not refresh wording when pending proposal edits fail to save", async () => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind: "lease", inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture.lease.final_report_json };
  savePendingEdits.mockResolvedValue(false);
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  fireEvent.click(screen.getByText("More options"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh proposal wording" })); });
  expect(savePendingEdits).toHaveBeenCalledOnce();
  expect(fetcher).not.toHaveBeenCalled();
});

it.each(["lease", "sales"] as const)("%s: disables customer controls for the full sharing operation", async kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  if (kind === "sales") await act(async () => { fireEvent.click(screen.getByRole("button", { name: "4. Get link or PDF" })); });
  const customer = screen.getByRole("button", { name: "Edit customer" });
  expect(customer.matches(":disabled")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Begin publishing" }));
  expect(customer.matches(":disabled")).toBe(true);
  expect((screen.getByRole("button", { name: "1. Confirm property" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Finish publishing" }));
  expect(customer.matches(":disabled")).toBe(false);
});

it.each(["lease", "sales"] as const)("%s: waits between job polls when a pending response refreshes workspace state", async kind => {
  vi.useFakeTimers();
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  const job: LeaseAppraisalJob = { id: "pending-job", agency_id: fixture.agency.id, listing_id: fixture.listing.id, created_by: null, status: "pending", attempts: 0, request_json: {}, result_json: null, error_message: null, started_at: null, heartbeat_at: null, completed_at: null, failed_at: null, created_at: fixture.listing.updated_at, updated_at: fixture.listing.updated_at };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ listing: fixture.listing, job })).mockImplementation(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} initialJob={job} archived={false} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toBe(`/api/appraisals/${appraisal.report_id}/evidence/jobs/pending-job`);
  await act(async () => { await vi.advanceTimersByTimeAsync(1999); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each(["lease", "sales"] as const)("%s: keeps pending evidence in place until it is saved, then prepares with the saved revision", async kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  const timestamp = "2026-10-15T12:00:00Z";
  const fetcher = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
    if (url.endsWith("/evidence/data")) {
      const body = JSON.parse(init.body as string);
      return Response.json({ listing: { ...editAppraisalEvidence(fixture.listing, kind, body), updated_at: timestamp } });
    }
    if (url.endsWith("/prepare")) return Response.json({ appraisal: { ...appraisal, input_revision: 2, document_revision: 2, updated_at: "2026-10-15T12:00:01Z" } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  const label = kind === "lease" ? "Weekly min ($)" : "Price min ($)";
  const value = kind === "lease" ? "1250" : "2450000";
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "1. Confirm property" }));
  expect(screen.getByRole("dialog", { name: "Return to property details?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
  expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: kind === "lease" ? "Review proposal" : "Use this estimate" }));
  await screen.findByText("Proposal editor");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({ expected_updated_at: fixture.listing.updated_at, [kind === "lease" ? "weekly_min" : "price_min"]: Number(value) });
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ expected_updated_at: timestamp });
});

it.each(["lease", "sales"] as const)("%s: a failed evidence save keeps figures and selection available for retry", async kind => {
  const fixture = createLintRegressionFixtures();
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing: fixture.listing }, input_revision: 1, document_revision: 1, document_json: fixture[kind].final_report_json };
  const fetcher = vi.fn().mockImplementation(async () => Response.json({ error: "Unable to save evidence" }, { status: 500 }));
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={fixture.listing} archived={false} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  const label = kind === "lease" ? "Weekly min ($)" : "Price min ($)";
  const value = kind === "lease" ? "1250" : "2450000";
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  if (kind === "sales") fireEvent.click(screen.getByRole("tab", { name: "Comparables" }));
  fireEvent.click(screen.getByRole("button", { name: /20 Coast Street/ }));
  fireEvent.click(screen.getByRole("button", { name: kind === "lease" ? "Review proposal" : "Use this estimate" }));
  await waitFor(() => expect((screen.getByRole("button", { name: "3. Check proposal" }) as HTMLButtonElement).disabled).toBe(false));
  expect(fetcher).toHaveBeenCalledOnce();
  expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
  expect(screen.getByRole("button", { name: /20 Coast Street/ }).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "3. Check proposal" }));
  expect(screen.getByText(/Choose ‘(Use this estimate|Review proposal)’ to save your evidence changes/).getAttribute("role")).toBe("alert");
  expect(screen.queryByText("Proposal editor")).toBeNull();
});

it.each(["lease", "sales"] as const)("%s: starts the comparable search from the toolbar and offers a route back after no matches", async kind => {
  const fixture = createLintRegressionFixtures();
  const listing = { ...fixture.listing, scraped_listing_json: null, appraisal_overrides_json: undefined };
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind, inputs_json: { version: 1, listing }, input_revision: 1, document_revision: null, document_json: null };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ job: { id: "empty-search", status: "pending" } }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ job: { id: "empty-search", status: "completed" }, listing }));
  vi.stubGlobal("fetch", fetcher);
  render(<AppraisalWorkspace initialAppraisal={appraisal} initialListing={listing} archived={false} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "2. Review estimate" })); });
  fireEvent.click(screen.getByRole("button", { name: "Find comparables" }));
  expect(await screen.findByText(/No suitable (rentals|sales) found/)).toBeTruthy();
  expect(screen.queryByText(/No comparables yet/)).toBeNull();
  expect(fetcher.mock.calls.map(call => call[0])).toEqual([
    `/api/appraisals/${appraisal.report_id}/evidence/enrich`,
    `/api/appraisals/${appraisal.report_id}/evidence/jobs/empty-search`,
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Review property details" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "1. Confirm property" }).getAttribute("aria-current")).toBe("step"));
});

it("consumes a rental confirmation once, uses the working revision, and offers retry if the search fails", async () => {
  const fixture = createLintRegressionFixtures();
  const listing = { ...fixture.listing, scraped_listing_json: null, appraisal_overrides_json: undefined };
  const appraisal: WorkspaceAppraisal = { ...fixture.appraisal, kind: "lease", inputs_json: { version: 1, listing }, input_revision: 1, document_revision: null, document_json: null };
  const working = { ...listing, updated_at: "2026-10-15T12:00:00Z" };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ error: "Search temporarily unavailable" }, { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  confirmRental(appraisal.report_id, listing);
  const editor = <StrictMode><AppraisalWorkspace initialAppraisal={appraisal} initialListing={working} archived={false} /></StrictMode>;
  const view = render(editor);
  expect(await screen.findByText("Search temporarily unavailable")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0][0]).toBe(`/api/appraisals/${appraisal.report_id}/evidence/enrich`);
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ expected_updated_at: working.updated_at });
  expect(screen.getByRole("button", { name: "Find comparables" }).matches(":disabled")).toBe(false);
  view.unmount();
  render(editor);
  expect(screen.getByRole("button", { name: "1. Confirm property" }).getAttribute("aria-current")).toBe("step");
  expect(fetcher).toHaveBeenCalledOnce();
});

it.each(["expired", "changed", "different report", "different property"] as const)("requires fresh confirmation for a %s rental", reason => {
  vi.useFakeTimers();
  const { listing } = createLintRegressionFixtures();
  confirmRental("confirmed", listing);
  if (reason === "expired") vi.advanceTimersByTime(121_000);
  const current = { ...listing };
  if (reason === "changed") current.updated_at = "2026-10-15T12:00:00Z";
  if (reason === "different property") current.id = "unconfirmed";
  expect(takeRentalConfirmation(reason === "different report" ? "other" : "confirmed", current)).toBe(false);
  expect(takeRentalConfirmation("confirmed", listing)).toBe(reason === "different report");
});
