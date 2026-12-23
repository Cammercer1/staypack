// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { PropertyStartFlow } from "./PropertyStartFlow";
import type { Listing } from "@/lib/types";
const fixtures = createLintRegressionFixtures();
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/components/listings/NewListingFlow", () => ({ NewListingFlow: ({ initialQuery, onQueryChange, onSaved }: { initialQuery: string; onQueryChange: (query: string) => void; onSaved: (id: string) => void }) => <><input aria-label="Property address" value={initialQuery} onChange={event => onQueryChange(event.target.value)} /><button onClick={() => onSaved("existing")}>Use matched property</button></> }));
vi.mock("./PropertySetup", () => ({ PropertySetup: ({ onDirtyChange, onUpdated }: { onDirtyChange: (dirty: boolean) => void; onUpdated: (listing: Listing) => void }) => <><button onClick={() => onDirtyChange(true)}>Edit property</button><button onClick={() => onDirtyChange(false)}>Save property</button><button onClick={() => onUpdated(fixtures.listing)}>Add required photos</button></> }));
vi.mock("@/components/str-appraisals/useRemoteOptions", async importOriginal => ({ ...await importOriginal<object>(), useRemoteOptions: () => ({ loading: false, error: null, data: [{ id: "existing", property_address: "Saved property", hero_image_url: null }] }) }));
beforeEach(() => { window.history.replaceState(null, "", "/social/new"); vi.stubGlobal("fetch", vi.fn(async () => Response.json({ listing: fixtures.listing }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("keeps property context in the URL and resumes a failed continuation", async () => {
  const proceed = vi.fn().mockRejectedValueOnce(new Error("Temporarily unavailable")).mockResolvedValue(undefined);
  render(<PropertyStartFlow initialListing={null} storageKey="test" continueLabel="Continue" onContinue={proceed} />);
  fireEvent.click(screen.getByRole("button", { name: /Saved property/ }));
  await screen.findByRole("button", { name: "Continue" });
  expect(new URLSearchParams(window.location.search).get("listing_id")).toBe(fixtures.listing.id);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Temporarily unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(proceed).toHaveBeenCalledTimes(2));
  expect(proceed).toHaveBeenLastCalledWith(fixtures.listing);
});
it("blocks navigation while property changes are unsaved, including repeated edit-details clicks", async () => {
  render(<PropertyStartFlow initialListing={fixtures.listing} storageKey="test" continueLabel="Continue" onContinue={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit details/photos" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit property" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit details/photos" }));
  expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Change property" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "Save property" }));
  expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", false);
});
it("keeps the import intent and uses a duplicate match without creating a second property", async () => {
  window.history.replaceState(null, "", "/appraisals/new?kind=lease");
  render(<PropertyStartFlow initialListing={null} storageKey="test" continueLabel="Continue" onContinue={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Import or add property" }));
  expect(window.location.search).toContain("kind=lease");
  expect(window.location.search).toContain("mode=import");
  fireEvent.click(screen.getByRole("button", { name: "Use matched property" }));
  await screen.findByRole("button", { name: "Continue" });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith("/api/listings/existing", { cache: "no-store" });
});
it("carries the address between saved-property search and import", () => {
  render(<PropertyStartFlow initialListing={null} storageKey="test" continueLabel="Continue" onContinue={vi.fn()} />);
  const address = "7/2-4 Dolphin Street, Randwick, NSW 2031";
  fireEvent.change(screen.getByRole("searchbox", { name: "Search saved properties" }), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: "Import or add property" }));
  expect(screen.getByLabelText("Property address")).toHaveProperty("value", address);
  fireEvent.change(screen.getByLabelText("Property address"), { target: { value: `${address} Australia` } });
  fireEvent.click(screen.getByRole("button", { name: "Saved properties" }));
  expect(screen.getByRole("searchbox", { name: "Search saved properties" })).toHaveProperty("value", `${address} Australia`);
  expect(fetch).not.toHaveBeenCalled();
});
it("starts an appraisal draft with no photos", async () => {
  const proceed = vi.fn();
  const listing = { ...fixtures.listing, hero_image_url: null, selected_image_urls: [], uploaded_image_urls: [], scraped_listing_json: null };
  render(<PropertyStartFlow initialListing={listing} storageKey="test" minimumPhotos={0} continueLabel="Create appraisal" onContinue={proceed} />);
  expect(screen.queryByText(/Add and save at least/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Create appraisal" }));
  await waitFor(() => expect(proceed).toHaveBeenCalledWith(listing));
});
it("allows other creation flows to reopen saved documents without enforcing new-document photo requirements", async () => {
  const proceed = vi.fn();
  const listing = { ...fixtures.listing, hero_image_url: null, selected_image_urls: [], uploaded_image_urls: [], scraped_listing_json: null };
  render(<PropertyStartFlow initialListing={listing} storageKey="test" continueLabel="Continue to brochure" onContinue={proceed} />);
  fireEvent.click(screen.getByRole("button", { name: "Continue to brochure" }));
  await waitFor(() => expect(proceed).toHaveBeenCalledWith(listing));
});

it.each(["sales", "lease"] as const)("defaults the cover on saved %s properties and keeps changes private", async kind => {
  const listing = structuredClone(fixtures.listing);
  listing.hero_image_url = null;
  listing.selected_image_urls = [];
  listing.scraped_listing_json!.propertyLookup = { matchedAt: "2026-12-22", source: "domain", media: [
    { role: "floor_plan", current: false, url: "https://example.com/plan.jpg" },
    { role: "photo", current: false, url: "https://example.com/1.jpg" },
    { role: "photo", current: false, url: "https://example.com/2.jpg" },
  ] };
  const proceed = vi.fn();
  render(<PropertyStartFlow initialListing={listing} storageKey="saved" minimumPhotos={0} appraisalKind={kind} continueLabel="Continue" onContinue={proceed} />);
  expect(screen.getByText("2 photos selected")).toBeTruthy();
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe("https://example.com/1.jpg");
  fireEvent.click(screen.getByText("Change photos"));
  fireEvent.click(screen.getByRole("button", { name: "Make photo 2 the cover" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(listing.hero_image_url).toBeNull();
  expect(listing.selected_image_urls).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(proceed).toHaveBeenCalledWith(expect.objectContaining({
    hero_image_url: "https://example.com/2.jpg", selected_image_urls: ["https://example.com/1.jpg", "https://example.com/2.jpg"],
  })));
});
