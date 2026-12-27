// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddressAutocomplete } from "./AddressAutocomplete";
const request = vi.fn();
const suggestion = { placeId: "property", address: "18/8 Ascot Street, Kensington NSW", mainText: "18/8 Ascot Street", secondaryText: "Kensington NSW" };
const reply = (data: unknown) => ({ ok: true, json: async () => data });
function Harness({ onSelect, protectUnits }: { protectUnits?: boolean; onSelect?: (address: string) => void }) {
  const [value, setValue] = useState("");
  const [resolving, setResolving] = useState(false);
  return <><label htmlFor="address">Property address</label><AddressAutocomplete id="address" protectUnits={protectUnits} value={value} onChange={setValue} onResolvingChange={setResolving} onSelect={onSelect} /><button disabled={resolving}>Find property</button></>;
}
beforeEach(() => { vi.useFakeTimers(); request.mockReset(); vi.stubGlobal("fetch", request); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
async function advance() { await act(async () => { await vi.advanceTimersByTimeAsync(300); }); }
it("cancels a pending suggestion when the complete address resolves in the library", async () => {
  const field = (savedMatch: boolean) => <AddressAutocomplete id="address" appearance="appraisal" savedMatch={savedMatch}
    value="" onChange={vi.fn()} onResolvingChange={vi.fn()} />;
  const view = render(field(false));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: suggestion.address } });
  view.rerender(field(true));
  await advance();
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText("Finding addresses…")).toBeNull();
});
it.each(["debounce", "request"])("clears the address spinner after a submitted search cancels the %s", async stage => {
  request.mockImplementationOnce(() => new Promise(() => {}));
  const input = (disabled: boolean) => <AddressAutocomplete id="address" appearance="appraisal" disabled={disabled}
    value="18/8 Ascot" onChange={vi.fn()} onResolvingChange={vi.fn()} />;
  const view = render(input(false));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "18/8 Ascot St" } });
  if (stage === "request") await advance();
  expect(screen.getByText("Finding addresses…")).toBeTruthy();
  view.rerender(input(true));
  view.rerender(input(false));
  await advance();
  expect(request).toHaveBeenCalledTimes(stage === "request" ? 1 : 0);
  expect(screen.queryByText("Finding addresses…")).toBeNull();
});
it("debounces typing and selects via keyboard using the same session, then starts a fresh session", async () => {
  request.mockResolvedValueOnce(reply({ suggestions: [suggestion] })).mockResolvedValueOnce(reply({ address: `${suggestion.address} 2033` })).mockResolvedValueOnce(reply({ suggestions: [] }));
  const onSelect = vi.fn();
  render(<Harness onSelect={onSelect} />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "18/8 Asc" } });
  fireEvent.change(input, { target: { value: "18/8 Ascot" } });
  expect(request).not.toHaveBeenCalled();
  await advance();
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("listbox")).toBeTruthy();
  expect(screen.getByText("Google Maps")).toBeTruthy();
  fireEvent.keyDown(input, { key: "ArrowDown" });
  await act(async () => { fireEvent.keyDown(input, { key: "Enter" }); });
  expect((input as HTMLInputElement).value).toBe(`${suggestion.address} 2033`);
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(`${suggestion.address} 2033`);
  expect(screen.queryByRole("listbox")).toBeNull();
  const first = JSON.parse(request.mock.calls[0][1].body);
  expect(JSON.parse(request.mock.calls[1][1].body).sessionToken).toBe(first.sessionToken);
  fireEvent.change(input, { target: { value: "12/22A New St" } });
  await advance();
  expect(JSON.parse(request.mock.calls[2][1].body).sessionToken).not.toBe(first.sessionToken);
});
it("ignores a stale response after the address changes and keeps manual input available on failure", async () => {
  let resolveOld!: (value: unknown) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; })).mockRejectedValueOnce(new Error("Offline"));
  render(<Harness />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "18/8 Ascot" } });
  await advance();
  fireEvent.change(input, { target: { value: "12/22A New" } });
  await act(async () => resolveOld(reply({ suggestions: [suggestion] })));
  expect(screen.queryByRole("listbox")).toBeNull();
  await advance();
  expect(screen.getByText(/suggestions are unavailable/)).toBeTruthy();
  expect((input as HTMLInputElement).value).toBe("12/22A New");
  expect((screen.getByRole("button", { name: "Find property" }) as HTMLButtonElement).disabled).toBe(false);
});
it("supports mouse selection and Escape closes the suggestions", async () => {
  request.mockResolvedValueOnce(reply({ suggestions: [suggestion] })).mockResolvedValueOnce(reply({ address: `${suggestion.address} 2033` }));
  const onSelect = vi.fn();
  render(<Harness onSelect={onSelect} />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "18/8 Ascot" } });
  await advance();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.focus(input);
  await act(async () => { fireEvent.click(screen.getByRole("option")); });
  expect((input as HTMLInputElement).value).toBe(`${suggestion.address} 2033`);
  expect(onSelect).toHaveBeenCalledExactlyOnceWith(`${suggestion.address} 2033`);
});
it("keeps manual lookup available without automatically searching an unresolved address", async () => {
  request.mockResolvedValueOnce(reply({ suggestions: [suggestion] })).mockRejectedValueOnce(new Error("Offline"));
  const onSelect = vi.fn();
  render(<Harness onSelect={onSelect} />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "18/8 Ascot" } });
  await advance();
  await act(async () => { fireEvent.click(screen.getByRole("option")); });
  expect(onSelect).not.toHaveBeenCalled();
  expect((screen.getByRole("button", { name: "Find property" }) as HTMLButtonElement).disabled).toBe(false);
  expect(screen.getByText(/Check the selected address/)).toBeTruthy();
});
it("does not search after a pending selection is unmounted", async () => {
  let finish!: (value: unknown) => void;
  request.mockResolvedValueOnce(reply({ suggestions: [suggestion] })).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const onSelect = vi.fn();
  const view = render(<Harness onSelect={onSelect} />);
  fireEvent.focus(screen.getByRole("combobox"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "18/8 Ascot" } });
  await advance();
  fireEvent.click(screen.getByRole("option"));
  view.unmount();
  await act(async () => { finish(reply({ address: `${suggestion.address} 2033` })); });
  expect(onSelect).not.toHaveBeenCalled();
});

it("removes building and other-unit suggestions and refuses to resolve an apartment to the building", async () => {
  const building = "8 Ascot Street, Kensington NSW 2033";
  request.mockResolvedValueOnce(reply({ suggestions: [
    { ...suggestion, placeId: "other", address: "19/" + building },
    { ...suggestion, placeId: "building", address: building },
    suggestion,
  ] })).mockResolvedValueOnce(reply({ address: building }));
  const onSelect = vi.fn();
  render(<Harness protectUnits onSelect={onSelect} />);
  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "18/8 Ascot" } });
  await advance();
  await act(async () => { fireEvent.click(screen.getByRole("option")); });
  expect(input).toHaveProperty("value", suggestion.address);
  expect(screen.getByText(/changed the unit/)).toBeTruthy();
  expect(onSelect).not.toHaveBeenCalled();
});
