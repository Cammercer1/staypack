// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { NewStrAppraisalFlow } from "@/components/str-appraisals/NewStrAppraisalFlow";
import { PropertyStartFlow } from "./PropertyStartFlow";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));

const street = "5/22A Sample Street";
const address = street + ", Manly NSW 2095";
const location = { suburb: "Manly", state: "NSW", postcode: "2095" };
const candidate = { ...location, source: "domain", streetAddress: street, address };
const cover = "https://example.test/latest.jpg";
const plan = "https://example.test/plan.png";
const listing = createEmptyListingDraft({ ...location, id: "existing", agency_id: "agency", property_address: street,
  bedrooms: 0, bathrooms: 1, property_type: "Apartment", scraped_listing_json: {
    warnings: [], agents: [], images: [plan, cover], confidence: "high",
    propertyLookup: { source: "domain", matchedAt: new Date().toISOString(), media: [
      { role: "floor_plan", current: false, url: plan, date: "2026-12-08" },
      { role: "photo", current: false, url: cover, date: "2026-12-06" },
      { role: "photo", current: false, url: "https://example.test/old.jpg", date: "2021-01-04" },
    ] },
  } });

const request = vi.fn();
const button = (name: string) => screen.getByRole("button", { name });
beforeEach(() => {
  window.history.replaceState(null, "", "/short-term-rentals/appraisals/new");
  request.mockReset();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => request(url, init?.body ? JSON.parse(String(init.body)) : null));
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each(["sales", "lease", "str"] as const)("keeps the %s address without announcing a draft on Change property", async kind => {
  request.mockImplementation(async (path: string) => path.startsWith("/api/properties?")
    ? Response.json({ properties: [listing] }) : Response.json({ listing }));
  render(<NewStrAppraisalFlow initialListing={null} kind={kind} storageKey="test" />);
  fireEvent.change(await screen.findByRole("combobox", { name: /Property address/ }), { target: { value: address } });
  fireEvent.click(await screen.findByRole("button", { name: "Use saved property" }));
  fireEvent.click(await screen.findByRole("button", { name: "Change property" }));
  expect(await screen.findByRole("combobox", { name: /Property address/ })).toHaveProperty("value", address);
  expect(screen.queryByText(/unfinished listing has been restored/)).toBeNull();
});

it("restores a real appraisal review on reload but keeps it optional when changing a preselected property", async () => {
  request.mockImplementation(async (path: string, body) => {
    if (path.startsWith("/api/properties?")) return Response.json({ properties: [] });
    return Response.json(body.action === "search" ? { candidates: [candidate] } : { draft: listing });
  });
  const flow = <NewStrAppraisalFlow initialListing={null} storageKey="test" />;
  const first = render(flow);
  fireEvent.change(await screen.findByRole("combobox", { name: /Property address/ }), { target: { value: address } });
  fireEvent.click(button("Find property"));
  await screen.findByText(/Studio/);
  first.unmount();
  const resumed = render(flow);
  await screen.findByText(/unfinished listing has been restored/);
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(cover);
  resumed.unmount();
  render(<NewStrAppraisalFlow initialListing={{ ...listing, id: "other", property_address: "1 Other Street" }} storageKey="test" />);
  fireEvent.click(button("Change property"));
  const resume = await screen.findByRole("button", { name: "Continue this draft" });
  expect(screen.queryByText(/unfinished listing has been restored/)).toBeNull();
  fireEvent.click(resume);
  expect(screen.getByLabelText("Street address")).toHaveProperty("value", street);
});

it.each([undefined, "str"] as const)("opens a saved studio, preserving the reviewed photo token with route kind %s", async kind => {
  request.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/properties?")) return Response.json({ properties: [listing] });
    if (path === "/api/listings/existing?appraisal=str") return Response.json({ listing: { ...listing, photoReviewToken: "receipt" } });
    return Response.json({ report: { id: "private" } });
  });
  render(<NewStrAppraisalFlow initialListing={null} kind={kind} storageKey="test" />);
  fireEvent.change(await screen.findByRole("combobox", { name: /Property address/ }), { target: { value: address } });
  fireEvent.click(await screen.findByRole("button", { name: "Use saved property" }));
  await screen.findByText(/Studio/);
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(cover);
  fireEvent.click(button("Create appraisal"));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/short-term-rentals/appraisals/private"));
  // Autocomplete can start while the library query is still in flight.
  const calls = request.mock.calls.map(([path]) => path);
  expect(calls.filter(path => path === "/api/listings/address-suggestions").length).toBeLessThanOrEqual(1);
  expect(calls.filter(path => path !== "/api/listings/address-suggestions")).toEqual([
    expect.stringContaining("/api/properties?"), "/api/listings/existing?appraisal=str", kind ? "/api/appraisals" : "/api/str/appraisals",
  ]);
  expect(request.mock.calls.at(-1)?.[1]).toMatchObject({
    listing_id: listing.id, photos: { cover, selected: [cover], reviewToken: "receipt" },
  });
});

it("keeps an imported studio and retries just the private draft after a failed handoff", async () => {
  let attempts = 0;
  request.mockImplementation(async (path: string, body) => {
    if (path.startsWith("/api/properties?")) return Response.json({ properties: [] });
    if (path === "/api/listings/lookup") return Response.json(body.action === "search" ? { candidates: [candidate] } : { draft: listing });
    if (path === "/api/listings") return Response.json({ listing: { ...listing, ...body, id: "created" } });
    if (path === "/api/str/appraisals") return ++attempts === 1 ? Response.json({ error: "Try again" }, { status: 503 }) : Response.json({ report: { id: "private" } });
    throw new Error("Unexpected request to " + path);
  });
  render(<NewStrAppraisalFlow initialListing={null} storageKey="test" />);
  fireEvent.change(await screen.findByRole("combobox", { name: /Property address/ }), { target: { value: address } });
  fireEvent.click(button("Find property"));
  await screen.findByText(/Studio/);
  expect(screen.queryByLabelText("Bedrooms")).toBeNull();
  fireEvent.click(button("Create appraisal"));
  await screen.findByText("Try again");
  expect(window.location.search).toBe("?listing_id=created");
  fireEvent.click(button("Create appraisal"));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/short-term-rentals/appraisals/private"));
  const saves = request.mock.calls.filter(([path]) => path === "/api/listings");
  expect(saves).toHaveLength(1);
  expect(saves[0][1]).toMatchObject({ bedrooms: 0, hero_image_url: cover, selected_image_urls: [cover] });
  const drafts = request.mock.calls.filter(([path]) => path === "/api/str/appraisals");
  expect(drafts).toHaveLength(2);
  expect(drafts[1][1]).toEqual(drafts[0][1]);
  expect(drafts[1][1]).toMatchObject({ listing_id: "created", photos: { cover, selected: [cover] } });
});

it("keeps a failed duplicate selection recoverable and clears its draft only after opening the match", async () => {
  let attempts = 0;
  request.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/properties?")) return Response.json({ properties: [] });
    if (path === "/api/listings/lookup") return Response.json({ duplicate: listing });
    return ++attempts === 1 ? Response.json({ error: "Could not load the saved property" }, { status: 503 }) : Response.json({ listing });
  });
  render(<PropertyStartFlow initialListing={null} minimumPhotos={1} openReady storageKey="duplicate" continueLabel="Continue" onContinue={vi.fn()} />);
  fireEvent.change(await screen.findByRole("combobox", { name: /Property address/ }), { target: { value: address } });
  fireEvent.click(button("Find property"));
  fireEvent.click(await screen.findByRole("button", { name: "Use this property" }));
  await screen.findByText("Could not load the saved property");
  expect(sessionStorage.getItem("duplicate:AU")).toContain(address);
  fireEvent.click(button("Use this property"));
  await screen.findByRole("button", { name: "Change property" });
  expect(sessionStorage.getItem("duplicate:AU")).toBeNull();
  expect(attempts).toBe(2);
});
