// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProposalActivity } from "./ProposalActivity";
import { createActivityExample } from "@/components/dev/proposalActivityFixture";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const fixture = () => createActivityExample(Date.now());
it("shows the whole visit behind an agreement click and restores the full history", async () => {
  const example = fixture();
  const fetchMock = vi.fn(async (path: string) => Response.json(example(new URL(path, "http://localhost").searchParams, true)));
  vi.stubGlobal("fetch", fetchMock);
  render(<ProposalActivity reportId="test-report" hasLiveLink />);
  const history = await screen.findByRole("region", { name: "Visit history" });
  expect(within(history).getByText("Visits 1–5 of 8")).toBeTruthy();
  fireEvent.click(within(screen.getByRole("region", { name: "Link and file clicks" })).getByRole("button", { name: /Review management agreement/ }));
  await within(history).findByRole("button", { name: "Clear" });
  expect(history.querySelectorAll("details")).toHaveLength(1);
  expect(within(history).getByText("Viewed “Rental appraisal”")).toBeTruthy();
  expect(within(history).getByText("Clicked document “Management services guide.pdf”")).toBeTruthy();
  fireEvent.click(within(history).getByRole("button", { name: "Clear" }));
  await within(history).findByText("Visits 1–5 of 8");
  fireEvent.click(within(history).getByRole("button", { name: "Older" }));
  await within(history).findByText("Visits 6–8 of 8");
  const request = new URL(fetchMock.mock.calls.at(-1)![0], "http://localhost");
  expect(request.searchParams.get("through")).toBeTruthy();
  expect(request.searchParams.get("target")).toBeNull();
});

it("clears the old report immediately and ignores late responses from a different report", async () => {
  const example = fixture();
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json(example(new URLSearchParams(), false))));
  const view = render(<ProposalActivity reportId="first" hasLiveLink />);
  view.rerender(<ProposalActivity reportId="second" hasLiveLink={false} />);
  await screen.findByRole("heading", { name: "Share your proposal to see visits" });
  await act(() => finish(Response.json(example(new URLSearchParams(), true))));
  expect(screen.queryByRole("region", { name: "Visit history" })).toBeNull();
});

it("offers retry on failure and sends an unshared proposal back to sharing", async () => {
  const share = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ error: "Activity unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json(fixture()(new URLSearchParams(), false))));
  render(<ProposalActivity reportId="test-report" hasLiveLink={false} onShare={share} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Activity unavailable");
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
  fireEvent.click(await screen.findByRole("button", { name: "Go to sharing" }));
  expect(share).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});

it("keeps separately timed steps and agreement clicks visible in a single visit", async () => {
  const data = fixture()(new URLSearchParams(), true);
  const visit = data.visits[0];
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...data, visitCount: 1, matchingVisits: 1, visits: [visit] })));
  render(<ProposalActivity reportId="one-visit" hasLiveLink />);
  const history = await screen.findByRole("region", { name: "Visit history" });
  const steps = within(history).getByRole("list", { name: "Actions in time order" });
  expect(within(steps).getAllByRole("listitem")).toHaveLength(visit.eventCount);
  expect(within(steps).getByText("Opened the proposal")).toBeTruthy();
  expect(within(steps).getByText("Clicked agreement link “Review management agreement”")).toBeTruthy();
  expect(screen.queryByText("No link or file clicks recorded.")).toBeNull();
});
