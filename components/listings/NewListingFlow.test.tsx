// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const navigation = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("./UnsavedListingGuard", () => ({ UnsavedListingGuard: () => null }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() },
}));
import { AgencyCountryProvider } from "@/components/properties/AgencyCountryProvider";
import { NewListingFlow } from "./NewListingFlow";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
const request = vi.fn();
const candidate = {
  source: "domain",
  address: "12/22A New Street, Bondi NSW 2026",
  streetAddress: "12/22A New Street",
  slug: "12-22a-new-street-bondi-nsw-2026",
  suburb: "Bondi",
  state: "NSW",
  postcode: "2026",
};
const photo = "https://example.com/property.jpg";
const portrait = "https://example.com/agent.jpg";
const draft = createEmptyListingDraft({
  property_address: candidate.streetAddress,
  suburb: "Bondi",
  state: "NSW",
  postcode: "2026",
  bedrooms: 2,
  bathrooms: 1,
  selected_image_urls: [photo],
  hero_image_url: photo,
  scraped_listing_json: {
    address: candidate.streetAddress,
    bedrooms: 2,
    images: [photo],
    agents: [{ name: "Listing Agent", photo_url: portrait }],
    confidence: "high",
    warnings: [],
    propertyLookup: {
      source: "domain",
      activeListingId: 2021107984,
      matchedAt: "2026-10-09",
      originalAgents: [{ name: "Listing Agent", photo_url: portrait }],
      media: [{ url: photo, role: "photo", current: true }],
    },
  },
});
const reply = (data: unknown, ok = true) => ({ ok, json: async () => data });
beforeEach(() => {
  vi.clearAllMocks();
  request.mockReset();
  sessionStorage.clear();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.startsWith("/api/properties?") ? Promise.resolve(Response.json({ properties: [] })) : request(url, init));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
async function lookup(includeAgents = true) {
  request
    .mockResolvedValueOnce(reply({ candidates: [candidate] }))
    .mockResolvedValueOnce(reply({ draft }));
  render(<NewListingFlow storageKey="draft-test" includeAgents={includeAgents} />);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), {
    target: { value: candidate.address },
  });
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByLabelText("Street address");
}
it("starts with the address transferred from the property library without looking it up automatically", async () => {
  const address = "7/2-4 Dolphin Street, Randwick, NSW 2031";
  const onQueryChange = vi.fn();
  render(<NewListingFlow storageKey="draft-test" initialQuery={address} onQueryChange={onQueryChange} />);
  const input = await screen.findByLabelText("Property address or listing link");
  expect(input).toHaveProperty("value", address);
  expect(request).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: `${address} Australia` } });
  expect(onQueryChange).toHaveBeenLastCalledWith(`${address} Australia`);
});
it("prefills a new library search while retaining the previous reviewed property draft", async () => {
  await lookup();
  fireEvent.change(screen.getByLabelText("Bedrooms"), { target: { value: "4" } });
  cleanup();
  const address = "7/2-4 Dolphin Street, Randwick, NSW 2031";
  render(<NewListingFlow storageKey="draft-test" initialQuery={address} />);
  expect(await screen.findByLabelText("Property address or listing link")).toHaveProperty("value", address);
  expect(screen.getByText(/Choosing another property will replace it/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Continue this draft" }));
  expect(screen.getByLabelText("Street address")).toHaveProperty("value", candidate.streetAddress);
  expect(screen.getByLabelText("Bedrooms")).toHaveProperty("value", "4");
});
it("opens an incoming library address in address mode after an earlier URL import", async () => {
  render(<NewListingFlow storageKey="draft-test" initialQuery={candidate.address} />);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), { target: { value: "https://example.com/listing" } });
  cleanup();
  render(<NewListingFlow storageKey="draft-test" initialQuery={candidate.address} />);
  expect(await screen.findByLabelText("Property address or listing link")).toHaveProperty("value", candidate.address);
  expect(screen.queryByLabelText("Listing URL")).toBeNull();
});
it("automatically looks up the completed unit/range address after choosing a suggestion", async () => {
  const address = "21/8-12 Ascot Street, Kensington NSW 2033";
  request.mockResolvedValueOnce(reply({ suggestions: [{ placeId: "building", address: "21/8-12 Ascot Street, Kensington NSW", mainText: "21/8-12 Ascot Street", secondaryText: "Kensington NSW" }] }))
    .mockResolvedValueOnce(reply({ address }))
    .mockResolvedValueOnce(reply({ candidates: [{ ...candidate, address, streetAddress: "21/8-12 Ascot Street" }] }));
  render(<NewListingFlow storageKey="draft-test" />);
  const input = await screen.findByLabelText("Property address or listing link");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "21/8-12 ascot st" } });
  fireEvent.click(await screen.findByRole("option", { name: /21\/8-12 Ascot Street/ }));
  await screen.findByRole("button", { name: /21\/8-12 Ascot Street.*Property profile available/ });
  const lookups = request.mock.calls.filter(([url]) => url === "/api/listings/lookup");
  expect(lookups).toHaveLength(1);
  expect(JSON.parse(lookups[0][1].body)).toEqual({ action: "search", query: address, country: "AU" });
  expect((input as HTMLInputElement).value).toBe(address);
});
it("previews an active property without creating records, then saves reviewed data and the agent portrait", async () => {
  await lookup();
  expect(
    request.mock.calls.every(([url]) => url === "/api/listings/lookup"),
  ).toBe(true);
  expect((screen.getByLabelText("Car spaces") as HTMLInputElement).value).toBe(
    "",
  );
  expect(screen.queryByLabelText("Photo URL")).toBeNull();
  expect(screen.getByRole("button", { name: "Change photo" })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Agent photo" }).querySelector("img")?.getAttribute("src")).toBe(portrait);
  fireEvent.change(screen.getByLabelText("Bedrooms"), {
    target: { value: "3" },
  });
  request.mockResolvedValueOnce(reply({ listing: { id: "saved" } }));
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await waitFor(() =>
    expect(navigation.push).toHaveBeenCalledWith("/listings/saved"),
  );
  const [url, options] = request.mock.calls[2];
  const body = JSON.parse(options.body);
  expect(url).toBe("/api/listings");
  expect(body.bedrooms).toBe(3);
  expect(body.car_spaces).toBeNull();
  expect(body.scraped_listing_json.bedrooms).toBe(2);
  expect(body.listing_agents[0].photo_url).toBe(portrait);
  expect(body).not.toHaveProperty("accommodates");
  expect(sessionStorage.getItem("draft-test")).toBeNull();
});
it("retains edits across Back, a failed save, and remounting", async () => {
  await lookup();
  fireEvent.change(screen.getByLabelText("Bedrooms"), {
    target: { value: "4" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Back to property search" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue this draft" }));
  expect((screen.getByLabelText("Bedrooms") as HTMLInputElement).value).toBe(
    "4",
  );
  request.mockRejectedValueOnce(new Error("Network unavailable"));
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await screen.findByText("Network unavailable");
  cleanup();
  render(<NewListingFlow storageKey="draft-test" />);
  await screen.findByText(/unfinished listing has been restored/);
  expect((screen.getByLabelText("Bedrooms") as HTMLInputElement).value).toBe(
    "4",
  );
  expect(screen.queryByLabelText("Photo URL")).toBeNull();
  expect(screen.getByRole("region", { name: "Agent photo" }).querySelector("img")?.getAttribute("src")).toBe(portrait);
  expect(navigation.push).not.toHaveBeenCalled();
});
it.each(["imported", "restored"])("omits agent selection and attachment for %s properties when agents belong to the proposal", async (source) => {
  await lookup(source === "restored");
  if (source === "restored") {
    cleanup();
    render(<NewListingFlow storageKey="draft-test" includeAgents={false} />);
    await screen.findByText(/unfinished listing has been restored/);
  }
  expect(screen.queryByText("Listing agents")).toBeNull();
  expect(screen.queryByRole("button", { name: "Add agent" })).toBeNull();
  request.mockResolvedValueOnce(reply({ listing: { id: "saved" } }));
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/listings/saved"));
  const saved = JSON.parse(request.mock.calls.find(([url]) => url === "/api/listings")![1].body);
  expect(saved.listing_agents).toEqual([]);
  expect(saved.scraped_listing_json.agents[0].name).toBe("Listing Agent");
});
it("keeps manual entry available after lookup failure and validates unknown counts", async () => {
  request.mockRejectedValueOnce(new Error("Lookup unavailable"));
  render(<NewListingFlow storageKey="draft-test" />);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), {
    target: { value: candidate.address },
  });
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByText("Lookup unavailable");
  fireEvent.click(
    screen.getByRole("button", { name: "Enter details manually" }),
  );
  expect(screen.getByText("Manual entry")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Bedrooms"), {
    target: { value: "-1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await screen.findByText(/whole number from 0 to 100/);
  expect(request).toHaveBeenCalledTimes(1);
});
it("opens a duplicate from the library without allowing another preview to create it", async () => {
  request
    .mockResolvedValueOnce(reply({ candidates: [candidate] }))
    .mockResolvedValueOnce(
      reply({
        duplicate: {
          id: "existing",
          property_address: candidate.streetAddress,
          suburb: "Bondi",
        },
      }),
    );
  render(<NewListingFlow storageKey="draft-test" />);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), {
    target: { value: candidate.address },
  });
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  expect(
    (
      await screen.findByRole("link", { name: "Open existing listing" })
    ).getAttribute("href"),
  ).toBe("/listings/existing");
  expect(screen.queryByRole("button", { name: "Create listing" })).toBeNull();
});
it("requires explicit selection of historical photos, keeping floor plans out of the count", async () => {
  const historical = structuredClone(draft);
  historical.hero_image_url = null;
  historical.selected_image_urls = [];
  historical.scraped_listing_json!.agents = [];
  historical.scraped_listing_json!.propertyLookup = {
    source: "domain",
    matchedAt: "2026-10-09",
    media: [
      { url: photo, role: "photo", current: false, date: "2026-06-09" },
      {
        url: "https://example.com/plan.jpg",
        role: "floor_plan",
        current: false,
        date: "2026-06-09",
      },
    ],
  };
  request.mockResolvedValueOnce(reply({ draft: historical }));
  render(<NewListingFlow storageKey="draft-test" />);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), {
    target: { value: "https://example.com/listing" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Import listing" }));
  await screen.findByText(/0 of 25 selected/);
  fireEvent.click(screen.getByRole("button", { name: "Select latest photos" }));
  await screen.findByText(/1 of 25 selected/);
  expect(screen.queryByLabelText("Photo URL")).toBeNull();
});
it("imports a pasted Zillow link directly from the address box without geocoding or changing modes", async () => {
  const url = "https://www.zillow.com/homedetails/616-N-Croft-Ave-APT-2/333350724_zpid/?utm_campaign=share";
  request.mockResolvedValueOnce(reply({ draft: createEmptyListingDraft({ country: "United States", property_address: "616 N Croft Ave Apt 2", suburb: "West Hollywood", state: "CA", postcode: "90048" }) }));
  render(<AgencyCountryProvider country="US"><NewListingFlow storageKey="draft-test" /></AgencyCountryProvider>);
  fireEvent.change(await screen.findByLabelText("Property address or listing link"), { target: { value: url } });
  fireEvent.click(screen.getByRole("button", { name: "Import listing" }));
  await screen.findByLabelText("Street address");
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ country: "US", action: "import", url });
  expect((screen.getByLabelText("Street address") as HTMLInputElement).value).toBe("616 N Croft Ave Apt 2");
});
it("labels a confirmed US profile correctly and keeps all address fields when entering details manually", async () => {
  const usCandidate = { ...candidate, partialMatch: true, source: "zillow", country: "US", address: "616 N Croft Ave Apt 2, West Hollywood CA 90048", streetAddress: "616 N Croft Ave Apt 2", suburb: "West Hollywood", state: "CA", postcode: "90048", zpid: "333350724" };
  request.mockResolvedValueOnce(reply({ candidates: [usCandidate] }));
  render(<AgencyCountryProvider country="US"><NewListingFlow storageKey="draft-test" /></AgencyCountryProvider>);
  await screen.findByLabelText("Property address or listing link");
  expect(screen.queryByLabelText("Country")).toBeNull();
  fireEvent.change(screen.getByLabelText("Property address or listing link"), { target: { value: usCandidate.address } });
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
  await screen.findByRole("button", { name: /616 N Croft.*Partial match/ });
  fireEvent.click(screen.getByRole("button", { name: "Enter details manually" }));
  expect((await screen.findByLabelText("Street address") as HTMLInputElement).value).toBe(usCandidate.streetAddress);
  expect((screen.getByLabelText("ZIP code") as HTMLInputElement).value).toBe("90048");
});

const building = { ...candidate, slug: "building", address: "22A New Street, Bondi NSW 2026", streetAddress: "22A New Street" };
const neighbour = { ...candidate, slug: "other", address: "6/22A New Street, Bondi NSW 2026", streetAddress: "6/22A New Street" };
async function rentalSearch(matches: typeof candidate[], selected = draft) {
  request.mockResolvedValueOnce(reply({ candidates: matches })).mockResolvedValueOnce(reply({ draft: selected }));
  render(<NewListingFlow appraisalKind="lease" includeAgents={false} initialQuery={candidate.address} />);
  await screen.findByLabelText("Property address or listing link");
  fireEvent.click(screen.getByRole("button", { name: "Find property" }));
}

it("opens an exact rental unit among neighbours directly, while retaining the property review", async () => {
  await rentalSearch([building, neighbour, candidate]);
  expect(await screen.findByLabelText("Street address")).toHaveProperty("value", candidate.streetAddress);
  expect(JSON.parse(request.mock.calls[1][1].body).candidate).toEqual(candidate);
  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("button", { name: "Import listing URL" })).toBeNull();
});

it("keeps the requested unit for manual entry when only a building or neighbour is found", async () => {
  await rentalSearch([building, neighbour]);
  fireEvent.click(await screen.findByText(/Other properties/));
  expect(await screen.findByRole("button", { name: /Building only/ })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: /Different unit/ }));
  expect(await screen.findByRole("dialog", { name: "Change unit 12?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Keep unit 12" }));
  fireEvent.click(screen.getByRole("button", { name: "Enter details manually" }));
  expect(await screen.findByLabelText("Street address")).toHaveProperty("value", candidate.streetAddress);
  expect(screen.getByLabelText("Suburb")).toHaveProperty("value", candidate.suburb);
  expect(screen.getByLabelText("Postcode")).toHaveProperty("value", candidate.postcode);
  expect(request).toHaveBeenCalledTimes(1);
});

it("rejects a different unit returned by the profile provider", async () => {
  await rentalSearch([candidate], { ...draft, property_address: neighbour.streetAddress });
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("different unit"));
  expect(screen.queryByLabelText("Street address")).toBeNull();
});

it("requires confirmation before importing another unit and updates the search to match", async () => {
  await rentalSearch([building, neighbour], { ...draft, property_address: neighbour.streetAddress });
  fireEvent.click(await screen.findByText(/Other properties/));
  fireEvent.click(screen.getByRole("button", { name: /Different unit/ }));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole("button", { name: "Use unit 6" }));
  expect(await screen.findByLabelText("Street address")).toHaveProperty("value", neighbour.streetAddress);
  fireEvent.click(screen.getByRole("button", { name: /Back to property search/ }));
  expect(await screen.findByLabelText("Property address or listing link")).toHaveProperty("value", neighbour.address);
});

it("keeps a URL import readable and its technical source collapsed", async () => {
  const url = "https://www.realestate.com.au/sold/property-apartment-nsw-bondi-152572280";
  request.mockResolvedValueOnce(reply({ draft: {
    ...draft, listing_url: url, property_address: candidate.streetAddress + ", Bondi", listing_description: "Living<br />Dining",
    scraped_listing_json: { ...draft.scraped_listing_json, warnings: ["Imported from realestate.com.au via RapidAPI: " + url],
      propertyLookup: { source: "url", matchedAt: "2026-12-15", media: [] } },
  } }));
  render(<NewListingFlow appraisalKind="lease" initialQuery={url} includeAgents={false} />);
  const input = await screen.findByLabelText("Property address or listing link");
  fireEvent.submit(input.closest("form")!);
  expect(await screen.findByLabelText("Street address")).toHaveProperty("value", candidate.streetAddress);
  expect(screen.getByLabelText("Description")).toHaveProperty("value", "Living\nDining");
  expect(screen.getByText("RapidAPI").closest("details")?.open).toBe(false);
  expect(screen.queryByText(/Imported from realestate/)).toBeNull();
});

it("opens a unique sales match with a historical cover ready", async () => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.propertyLookup = { source: "domain", matchedAt: "2026-12-22", media: [
    { url: "https://example.com/plan.jpg", role: "floor_plan", current: false },
    { url: photo, role: "photo", current: false, date: "2026-05-19" },
  ] };
  request.mockResolvedValueOnce(reply({ candidates: [neighbour, building, candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind="sales" includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  expect(await screen.findByText("1 photo selected")).toBeTruthy();
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(photo);
  expect(screen.getByText(/1 of 25 selected/)).toBeTruthy();
  expect(JSON.parse(request.mock.calls[1][1].body).candidate).toEqual(candidate);
  fireEvent.click(screen.getByText("Change photos"));
  expect(screen.getByRole("button", { name: "Make photo 1 the cover" }).getAttribute("aria-pressed")).toBe("true");
});
it("offers a listing import for an empty profile without saving anything", async () => {
  const empty = structuredClone(draft);
  empty.hero_image_url = null;
  empty.selected_image_urls = [];
  empty.scraped_listing_json!.images = [];
  empty.scraped_listing_json!.propertyLookup!.media = [];
  request.mockResolvedValueOnce(reply({ candidates: [neighbour, candidate] })).mockResolvedValueOnce(reply({ draft: empty }));
  render(<NewListingFlow appraisalKind="sales" includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  await screen.findByText(/No photos found by address/);
  fireEvent.click(screen.getByRole("button", { name: "Import listing URL" }));
  expect(await screen.findByLabelText("Listing URL")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Continue this draft" }));
  expect(await screen.findByText(/No photos found by address/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Import listing URL" })).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});

it("waits for the historical gallery to open before downloading images for watermark checks", async () => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.propertyLookup = {
    source: "domain", matchedAt: "2026-12-22",
    media: [1, 2, 3].map(n => ({
      url: "https://i2.au.reastatic.net/" + n + "/image.jpg", role: "photo", current: false, date: "2025-06-13",
    })),
  };
  request.mockResolvedValueOnce(reply({ candidates: [candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind="sales" includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  const openGallery = await screen.findByText("Change photos");
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.click(openGallery);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(5));
  expect(request.mock.calls[2][0]).toContain("/api/collateral/export-image");
});

it.each(["sales", "lease", "str"] as const)("keeps the correct unit in %s autocomplete and rejects a reversed resolution", async kind => {
  const suggestions = ["19/7", "7/19"].map(unit => ({
    address: unit + " Pine Street, Randwick NSW 2031", placeId: unit,
    mainText: unit + " Pine Street", secondaryText: "Randwick NSW 2031",
  }));
  request.mockResolvedValueOnce(reply({ suggestions })).mockResolvedValueOnce(reply({ address: suggestions[0].address }));
  render(<NewListingFlow appraisalKind={kind} includeAgents={false} />);
  const input = await screen.findByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: suggestions[1].address } });
  const match = await screen.findByRole("option", { name: /7\/19 Pine/ });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.click(match);
  expect(await screen.findByText(/changed the unit/)).toBeTruthy();
  expect(input).toHaveProperty("value", suggestions[1].address);
  expect(request).toHaveBeenCalledTimes(2);
});

it.each(["sales", "lease", "str"] as const)("shows only the latest gallery up front and lets %s users review older photos", async kind => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.propertyLookup = { source: "domain", matchedAt: "2026-12-22", media: [
    { role: "photo", current: false, date: "2023-10-03", url: "https://example.com/older.jpg" },
    { role: "floor_plan", current: false, date: "2026-12-01", url: "https://example.com/plan.jpg" },
    ...Array.from({ length: 16 }, (_, n) => ({
      role: "photo" as const, current: false, date: "2026-07-28", fromSale: true, url: photo + "/" + n,
    })),
  ] };
  request.mockResolvedValueOnce(reply({ candidates: [candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind={kind} includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  expect(await screen.findByText("5 photos selected")).toBeTruthy();
  expect(screen.getByText(/Cover · 28 July? 2026/)).toBeTruthy();
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(photo + "/0");
  fireEvent.click(screen.getByText("Change photos"));
  expect(screen.getAllByRole("button", { name: /^Select photo / })).toHaveLength(11);
  expect(screen.getAllByRole("button", { name: /^Deselect photo / })).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "Select all 16" }));
  expect(screen.getByText(/16 of 25 selected/)).toBeTruthy();
  fireEvent.click(screen.getByText("Older photos (1)"));
  expect(await screen.findByRole("button", { name: /Select photo 1 from 3 Oct 2023/ })).toBeTruthy();
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(photo + "/0");
});

it.each(["sales", "lease", "str"] as const)("reviews historical photos once and sets a cover directly for %s", async kind => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.warnings = [
    "Historical photos are dated 2025-06-13. Review them before use.",
    "Check the bedroom count.",
  ];
  old.scraped_listing_json!.propertyLookup = { source: "domain", matchedAt: "2026-12-22", media: [
    { url: photo, role: "photo", current: false, date: "2025-06-13", fromSale: true },
    { url: photo + "/2", role: "photo", current: false, date: "2025-06-13", fromSale: true },
  ] };
  request.mockResolvedValueOnce(reply({ candidates: [candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind={kind} includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  const trigger = (await screen.findByText("Change photos")).closest("summary")!;
  expect(screen.getByText("Check the bedroom count.")).toBeTruthy();
  expect(screen.queryByText(/Historical photos are dated/)).toBeNull();
  fireEvent.click(trigger);
  expect(screen.getByRole("note").textContent).toMatch(/Sale photos from 13 June? 2025/);
  expect(screen.getByRole("note").classList.contains("du-alert-soft")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
  fireEvent.click(screen.getByRole("button", { name: "Make photo 2 the cover" }));
  expect(screen.getByText("1 of 25 selected")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Select all 2" }));
  expect(screen.getByText("2 of 25 selected")).toBeTruthy();
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(photo + "/2");
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(trigger.closest("details")?.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

it.each(["sales", "lease", "str"] as const)("replaces a failed %s cover only from the selected set", async kind => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.propertyLookup = { source: "domain", matchedAt: "2026-12-22", media: [
    { role: "photo", current: false, date: "2025-01-02", url: photo + "/older" },
    { role: "photo", current: false, date: "2026-09-01", url: photo },
    { role: "floor_plan", current: false, date: "2026-09-01", url: photo + "/plan" },
    { role: "photo", current: false, date: "2026-09-01", url: photo + "/2" },
  ] };
  request.mockResolvedValueOnce(reply({ candidates: [candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind={kind} includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  fireEvent.error(await screen.findByAltText("Selected cover"));
  expect(screen.getByAltText("Selected cover").getAttribute("src")).toBe(photo + "/2");
  expect(screen.getByText("1 photo selected")).toBeTruthy();
  fireEvent.error(screen.getByAltText("Selected cover"));
  expect(screen.getByText("No photos selected")).toBeTruthy();
  expect(screen.queryByAltText("Selected cover")).toBeNull();
});

it.each(["sales", "lease", "str"] as const)("allows correction of an automatically detected plan in %s without selecting it", async kind => {
  const old = structuredClone(draft);
  old.hero_image_url = null;
  old.selected_image_urls = [];
  old.scraped_listing_json!.propertyLookup = { source: "domain", matchedAt: "2026-12-22", media: [
    { role: "photo", current: false, url: photo, date: "2026-07-08" },
    { role: "floor_plan", current: false, url: "https://example.com/2.jpg", date: "2026-07-08", planCheck: "floor_plan" },
    { role: "floor_plan", current: false, url: "https://example.com/3.jpg", date: "2025-01-02" },
  ] };
  request.mockResolvedValueOnce(reply({ candidates: [candidate] })).mockResolvedValueOnce(reply({ draft: old }));
  render(<NewListingFlow appraisalKind={kind} includeAgents={false} initialQuery={candidate.address} />);
  fireEvent.click(await screen.findByRole("button", { name: "Find property" }));
  fireEvent.click(await screen.findByText("Change photos"));
  fireEvent.click(screen.getByText("Floor plans (2)"));
  fireEvent.click(screen.getByRole("button", { name: /Move to photos/ }));
  expect(screen.getByText("Floor plans (1)")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Make photo 2 the cover" }).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByText(/1 of 25 selected/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Move to photos/ })).toBeNull();
});

it.each([
  ["Street address", "12/22B New Street"],
  ["Street address", "13/22A New Street"],
  ["Street address", "12/24 New Street"],
  ["Suburb", "Manly"],
  ["Postcode", "2095"],
])("prevents transferring imported evidence when %s changes to %s", async (label, value) => {
  await lookup(false);
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await screen.findByText(/differs from the imported property/);
  expect(request.mock.calls.some(([path]) => path === "/api/listings")).toBe(false);
});

it("accepts a harmless unit and street spelling change during review", async () => {
  await lookup(false);
  fireEvent.change(screen.getByLabelText("Street address"), { target: { value: "Unit 12, 22A New St." } });
  request.mockResolvedValueOnce(reply({ listing: { id: "same" } }));
  fireEvent.click(screen.getByRole("button", { name: "Create listing" }));
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/listings/same"));
});

it.each(["www.realestate.com.au/sold/property-test", "domain.com.au/1-example-street"])(
  "imports %s as a listing without address suggestions", async url => {
    request.mockResolvedValueOnce(reply({ draft }));
    render(<NewListingFlow storageKey="link-test" />);
    fireEvent.change(await screen.findByLabelText("Property address or listing link"), { target: { value: url } });
    fireEvent.click(screen.getByRole("button", { name: "Import listing" }));
    await screen.findByLabelText("Street address");
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ country: "AU", action: "import", url: "https://" + url });
  });
