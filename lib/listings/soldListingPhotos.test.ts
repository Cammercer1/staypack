import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildComparableSearchCacheKey } from "@/lib/apify/comparableSearchCache";
import { rapidApiReaListingToRecord } from "@/lib/rapidapi/normalizeRea";
import type { ParsedListing } from "@/lib/types";
import { findSoldPhotos } from "./soldListingPhotos";

const subject: ParsedListing = {
  address: "22a Cowper Street", suburb: "Fairy Meadow", state: "NSW", postcode: "2519",
  propertyType: "Semi-Detached", bedrooms: 4, bathrooms: 2, carSpaces: 2,
  images: [], agents: [], confidence: "high", warnings: [],
};
const photo = "https://i3.au.reastatic.net/house/image.jpg";
const sale = {
  listing_id: "101", channel: "sold", sold_date: "2025-06-13", property_type: "duplex/semi-detached",
  address: { street: "22A Cowper St", suburb: "Fairy Meadow", state: "NSW", postcode: "2519" },
  beds: 4, baths: 2, parking: 2, images: [photo], price: "$1m", description: "Old listing copy",
};
const nextDoor = {
  ...sale, listing_id: "102", sold_date: "2025-06-16",
  address: { ...sale.address, street: "22B Cowper Street" },
  images: ["https://i3.au.reastatic.net/other.jpg"],
};
const expected = [{ url: photo, date: sale.sold_date, fromSale: true, role: "photo", current: false }];
const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T00:00:00Z"));
  vi.stubEnv("RAPIDAPI_REA_KEY", "test");
  vi.stubEnv("RAPIDAPI_REA_HOST", "test.invalid");
  vi.stubEnv("RAPIDAPI_REA_MAX_LISTINGS", "100");
  vi.stubEnv("REA_COMPARABLE_CACHE_ENABLED", "false");
  vi.stubGlobal("fetch", fetcher.mockReset().mockImplementation(async () => Response.json({ searchResults: [] })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("uses the primary sales cache key and only 22A's gallery even if 22B sold more recently", async () => {
  vi.stubEnv("REA_COMPARABLE_CACHE_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
  const base = "https://www.realestate.com.au/sold/with-4-bedrooms-in-fairy-meadow,+nsw+2519/list-1?maxBeds=4&activeSort=solddate&source=refinement";
  const key = buildComparableSearchCacheKey({
    provider: "rapidapi_rea", actorId: "test.invalid", maxItems: 100, includeSurroundingSuburbs: false,
    startUrls: [base + "&numBaths=2&numParkingSpaces=2", base + "&numBaths=2", base],
    datasetItemLimit: null, datasetFields: "rapidapi-rea-normalized-v1",
  });
  fetcher.mockResolvedValueOnce(Response.json([{
    records_json: [nextDoor, sale].map(ad => rapidApiReaListingToRecord(ad)),
  }]));
  expect(await findSoldPhotos(subject)).toEqual(expected);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const request = fetcher.mock.calls[0][0];
  const url = new URL(request instanceof Request ? request.url : request);
  expect(url.hostname).toBe("db.invalid");
  expect(url.searchParams.get("cache_key")).toBe("eq." + key);
});

it("performs just one street search on a cold cache, retaining labelled plans separately and filtering duplicates and off-site images", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [nextDoor, {
    ...sale, images: [photo, photo + "?size=2", "https://i2.au.reastatic.net/floorplan.jpg",
      "https://i3.au.reastatic.net.other.example/image.jpg", "http://i2.au.reastatic.net/a.jpg", "bad"],
  }] }));
  expect(await findSoldPhotos(subject)).toEqual([
    ...expected, { ...expected[0], role: "floor_plan", url: "https://i2.au.reastatic.net/floorplan.jpg" },
  ]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [request, options] = fetcher.mock.calls[0];
  const url = new URL(String(request));
  expect(url.searchParams.get("url")).toBe(
    "https://www.realestate.com.au/sold/in-cowper+st,+fairy+meadow,+nsw+2519/list-1?activeSort=solddate&source=refinement",
  );
  expect(url.searchParams.get("searchType")).toBe("Sold");
  expect(url.searchParams.get("resultCount")).toBe("25");
  expect(options?.signal).toBeInstanceOf(AbortSignal);
});

it.each([
  nextDoor, { channel: "buy" }, { listing_id: null }, { sold_date: null },
  { sold_date: "2027-01-01" }, { sold_date: "2019-01-01" },
  { property_type: "House" }, { beds: 3 }, { baths: 1 },
  ...[{ street: "22 Cowper St" }, { street: "1/22A Cowper St" }, { street: "22A Cowper Rd" },
    { street: "22A Cowper Street, Unit 2" },
    { show_address: false }, { postcode: "" }, { state: "VIC" }, { suburb: "Wollongong" }]
    .map(change => ({ address: { ...sale.address, ...change } })),
])("rejects a different, hidden, incomplete or stale sale %#", async change => {
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [{ ...sale, ...change }] }));
  expect(await findSoldPhotos(subject)).toEqual([]);
});

it.each(["Unit 4, 22A Cowper St", "22A Cowper Street, Unit 4"])("accepts sold photos only from the exact unit identified by %s", async street => {
  const unit = { ...subject, propertyType: "Unit", address: "4/22A Cowper Street" };
  const apartment = { ...sale, property_type: "Apartment", address: { ...sale.address, street } };
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [
    { ...apartment, listing_id: "102", sold_date: "2025-06-16", address: { ...sale.address, street: "22A Cowper Street, Unit 14" }, images: nextDoor.images },
    apartment,
  ] }));
  expect(await findSoldPhotos(unit)).toEqual(expected);
});
it("does not guess between two competing sales or reuse a different unit", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [sale, { ...sale, listing_id: "103" }] }));
  expect(await findSoldPhotos(subject)).toEqual([]);
  const unit = { ...subject, propertyType: "Unit", address: "4/22A Cowper Street" };
  const other = { ...sale, property_type: "Apartment", address: { ...sale.address, street: "14/22A Cowper Street" } };
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [other] }));
  expect(await findSoldPhotos(unit)).toEqual([]);
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [{ ...other, address: { ...other.address, street: unit.address } }] }));
  expect(await findSoldPhotos(unit)).toEqual(expected);
});

it.each(["empty", "timeout", "neighbour"])("recovers a missing street result (%s) from a single local sales search", async mode => {
  if (mode === "timeout") fetcher.mockRejectedValueOnce(new DOMException("Timeout", "TimeoutError"));
  else fetcher.mockResolvedValueOnce(Response.json({ searchResults: mode === "empty" ? [] : [nextDoor] }));
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [nextDoor, sale] }));
  expect(await findSoldPhotos(subject)).toEqual(expected);
  expect(fetcher).toHaveBeenCalledTimes(2);
  const [request, options] = fetcher.mock.calls[1];
  const url = new URL(String(request));
  expect(url.searchParams.get("url")).toBe(
    "https://www.realestate.com.au/sold/with-4-bedrooms-in-fairy-meadow,+nsw+2519/list-1?maxBeds=4&activeSort=solddate&source=refinement&numBaths=2&numParkingSpaces=2",
  );
  expect(url.searchParams.get("bedsRange")).toBe("min:4,max:4");
  expect(options?.signal).toBeInstanceOf(AbortSignal);
});

it("keeps the gallery empty if both distinct searches time out", async () => {
  fetcher.mockRejectedValue(new DOMException("Timeout", "TimeoutError"));
  expect(await findSoldPhotos(subject)).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("cannot conceal conflicting sales by narrowing the filters", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [{ ...sale, listing_id: "103", beds: 3 }] }));
  fetcher.mockResolvedValueOnce(Response.json({ searchResults: [sale] }));
  expect(await findSoldPhotos(subject)).toEqual([]);
});

it("reuses the single cached local search without a second provider request", async () => {
  vi.stubEnv("REA_COMPARABLE_CACHE_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.invalid");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
  fetcher.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json([{
    records_json: [rapidApiReaListingToRecord(sale)],
  }]));
  expect(await findSoldPhotos(subject)).toEqual(expected);
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [req] of fetcher.mock.calls) {
    expect(new URL(req instanceof Request ? req.url : req).hostname).toBe("db.invalid");
  }
});

it("does not widen to the whole suburb without a bedroom count", async () => {
  expect(await findSoldPhotos({ ...subject, bedrooms: undefined })).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
