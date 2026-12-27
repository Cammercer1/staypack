// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import type { PropertyCandidate } from "@/lib/listings/propertyLookupTypes";
import { CalculatorPropertyReview } from "./CalculatorPropertyReview";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const unit = (streetAddress: string): PropertyCandidate => ({
  source: "domain", country: "AU", streetAddress, address: streetAddress + ", Cairns North QLD 4870",
  suburb: "Cairns North", state: "QLD", postcode: "4870",
});
const exact = unit("907/2-10 Greenslopes Street");
const neighbour = unit("908/2-10 Greenslopes Street");
const building = unit("2-10 Greenslopes Street");

function openReview(query = exact.address) {
  const profile = createLintRegressionFixtures().listing;
  const onLookup = vi.fn().mockResolvedValue(profile);
  const onEditingChange = vi.fn();
  render(<CalculatorPropertyReview profile={profile} loading={false} error={null} addressUpdated={false}
    onLookup={onLookup} onEditingChange={onEditingChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Check or correct address" }));
  const input = screen.getByRole("combobox", { name: "Search property address" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: query } });
  return { input, onLookup, onEditingChange };
}

it("offers just the exact unit and waits for a deliberate choice before correcting an enquiry", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ candidates: [neighbour, building, unit("907/4 Hardy Road"), exact] }));
  vi.stubGlobal("fetch", fetch);
  const { onLookup, onEditingChange } = openReview();
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  expect(await screen.findByText(/Check the exact match/)).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  expect(onLookup).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toBe("/api/listings/lookup");
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ country: "AU", action: "search", query: exact.address });
  fireEvent.click(screen.getByRole("button", { name: /907\/2-10 Greenslopes/ }));
  await waitFor(() => expect(onEditingChange).toHaveBeenLastCalledWith(false));
  expect(onLookup).toHaveBeenCalledExactlyOnceWith({ candidate: exact });
});

it("requires a specific unit when the result set also contains a building", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ candidates: [building, neighbour, exact] })));
  const { onLookup } = openReview(building.address);
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByText(/Choose the correct unit/);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.queryByText(building.address)).toBeNull();
  expect(onLookup).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /907\/2-10 Greenslopes/ }));
  expect(onLookup).toHaveBeenCalledExactlyOnceWith({ candidate: exact });
});

it.each([exact.address, "2-10 Greenslopes Street, Unit 907, Cairns North QLD 4870"])("does not offer a building, neighbour, inconsistent result or partial result for %s", async query => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ candidates: [
    building, neighbour, { ...exact, address: neighbour.address }, { ...exact, partialMatch: true },
  ] })));
  const { onLookup } = openReview(query);
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  expect(await screen.findByText(/No complete match for unit 907/)).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Matching properties" })).toBeNull();
  expect(onLookup).not.toHaveBeenCalled();
});

it.each([exact.address, "Unit 907, 2-10 Greenslopes Street, Cairns North QLD 4870"])("retains manual edits across Back after a failed lookup of %s", async query => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const { onLookup } = openReview(query);
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByText(/connection was interrupted/);
  fireEvent.click(screen.getByRole("button", { name: "Enter address manually" }));
  expect((screen.getByLabelText("Street address") as HTMLInputElement).value).toBe(exact.streetAddress);
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: neighbour.streetAddress } });
  fireEvent.click(screen.getByRole("button", { name: "Back to search" }));
  fireEvent.click(screen.getByRole("button", { name: "Enter address manually" }));
  expect(onLookup).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Use this address" }));
  await waitFor(() => expect(onLookup).toHaveBeenCalledExactlyOnceWith({ address: {
    property_address: neighbour.streetAddress, suburb: "Cairns North", state: "QLD", postcode: "4870",
  } }));
});

it("keeps the mobile action above autocomplete options and searches the completed address only once", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ suggestions: [{ placeId: "exact", address: exact.address, mainText: exact.streetAddress }] }))
    .mockResolvedValueOnce(Response.json({ address: exact.address }))
    .mockResolvedValueOnce(Response.json({ candidates: [exact] }));
  vi.stubGlobal("fetch", fetch);
  const { onLookup } = openReview("907/2-10 Greenslopes");
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  const option = screen.getByRole("option");
  const action = screen.getByRole("button", { name: "Find property" });
  expect(action.compareDocumentPosition(option) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await act(async () => { fireEvent.click(option); });
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/listings/address-suggestions", "/api/listings/address-suggestions", "/api/listings/lookup",
  ]);
  expect(JSON.parse(fetch.mock.calls[2][1].body).query).toBe(exact.address);
  expect(screen.getByText(/Check the exact match/)).toBeTruthy();
  expect(onLookup).not.toHaveBeenCalled();
});

it("cancels a pending correction search so its old results cannot replace new ones", async () => {
  let resolve!: (response: Response) => void;
  const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(done => { resolve = done; }))
    .mockResolvedValueOnce(Response.json({ candidates: [neighbour] }));
  vi.stubGlobal("fetch", fetch);
  const { onLookup } = openReview();
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Check or correct address" }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: neighbour.address } });
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByText(neighbour.address);
  await act(async () => { resolve(Response.json({ candidates: [exact] })); });
  expect(screen.getByText(neighbour.address)).toBeTruthy();
  expect(screen.queryByText(exact.address)).toBeNull();
  expect(onLookup).not.toHaveBeenCalled();
});
