import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  fetchDomainJson: vi.fn(),
  hasDomainAvmConfig: () => true,
}));
import { fetchDomainJson } from "./client";
import {
  lookupDomainProperty,
  normalizePropertyLookup,
  searchDomainProperties,
} from "./propertyLookup";
import { createListingSchema } from "@/lib/validation/schemas";
import {
  newListingPayload,
  valuesFromListing,
} from "@/lib/listings/newListingDraft";
import { initialListingAgents } from "@/lib/reports/listingAgents";
import { resolveMasterPhotoSelection } from "@/lib/listings/collateralImages";
import { resolveListingImageRole } from "@/lib/listings/listingImageMeta";

const profile = {
  address: {
    unitNumber: "12",
    streetNumber: "22A",
    street: "New Street",
    suburbName: "Bondi",
    state: "NSW",
    postcode: "2026",
    displayAddress: "12/22A New Street, Bondi NSW 2026",
    geolocation: { latitude: -33.88, longitude: 151.26 },
  },
  bedrooms: 2,
  bathrooms: 1,
  parkingSpaces: 1,
  type: "Apartment",
  'internalArea({"unit":"SQUARE_METERS"})': 64,
  valuation: { lowerPrice: 1000000, midPrice: 1100000, upperPrice: 1200000, priceConfidence: "high", date: "2026-10-09" },
  rentalEstimate: { weeklyRentEstimate: 950, rentalFsdConfidence: "medium", estimateDate: "2026-10-09", percentYieldRentEstimate: 4.5 },
  listings: [{ status: "LIVE", type: "BUY", listingId: 2021107984 }],
  media: [
    {
      type: "photo",
      url: "https://example.com/thumb.jpg",
      'url({"width":2040})': "https://example.com/large.jpg",
      date: "2020-01-01T00:00:00Z",
    },
    {
      type: "floorplan",
      url: "https://example.com/plan.jpg",
      date: "2020-01-01",
    },
  ],
};
const active = {
  id: 2021107984,
  lifecycle_status: "Live",
  search_mode: "buy",
  seo_url:
    "https://www.domain.com.au/12-22a-new-street-bondi-nsw-2026-2021107984",
  metadata: {
    address_components: {
      unit_number: "12",
      street_number: "22A",
      street: "New Street",
      suburb: "Bondi",
      state_short: "NSW",
      postcode: "2026",
    },
  },
  bedroom_count: 2,
  bathroom_count: 1,
  dwelling_type: "Apartment",
  headline: "Current headline",
  description: "Current description",
  price: "For Sale $1,175,000",
  media: [
    {
      media_type: "image",
      type: "photo",
      image_url: "https://example.com/current.jpg",
    },
    {
      media_type: "image",
      type: "floor_plan",
      image_url: "https://example.com/current-plan.jpg",
    },
  ],
  advertiser: {
    name: "Listing Agency",
    agency_listing_contacts: [
      {
        display_full_name: "Example Agent",
        email_address: "agent@example.com",
        image_url: "https://example.com/agent.png",
        phone_numbers: [{ type: "Mobile", number: "0412345678" }],
      },
    ],
  },
};
const candidate = {
  source: "domain" as const,
  slug: "12-22a-new-street-bondi-nsw-2026",
  address: profile.address.displayAddress,
  streetAddress: "12/22A New Street",
  suburb: "Bondi",
  state: "NSW",
  postcode: "2026",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T00:00:00Z"));
});
afterEach(() => vi.useRealTimers());
it("uses current listing media, copy and agent portraits, keeping unknown parking blank", () => {
  const result = normalizePropertyLookup(profile, candidate.slug, active);
  expect(result).toMatchObject({
    bedrooms: 2,
    bathrooms: 1,
    car_spaces: null,
    display_price: active.price,
    listing_title: active.headline,
    latitude: -33.88,
  });
  expect(result.selected_image_urls).toEqual([
    "https://example.com/current.jpg",
  ]);
  expect(result.scraped_listing_json?.images).not.toContain(
    "https://example.com/large.jpg",
  );
  expect(result.scraped_listing_json?.agents[0]).toMatchObject({
    name: "Example Agent",
    photo_url: "https://example.com/agent.png",
    phone: "0412345678",
  });
  expect(
    resolveListingImageRole(
      result.listing_image_meta,
      "https://example.com/current-plan.jpg",
    ),
  ).toBe("floor_plan");
  const saved = createListingSchema.parse(
    newListingPayload(
      result,
      valuesFromListing(result),
      initialListingAgents(result.scraped_listing_json?.agents),
    ),
  );
  expect(saved.scraped_listing_json?.domainAvm).toMatchObject({
    valuation: { lowerPrice: 1000000, midPrice: 1100000, upperPrice: 1200000, confidence: "high", date: "2026-10-09" },
    rentalEstimate: { weeklyRent: 950, confidence: "medium", date: "2026-10-09", yieldPct: 4.5 },
  });
  expect(
    saved.scraped_listing_json?.propertyLookup?.originalAgents?.[0].photo_url,
  ).toBe("https://example.com/agent.png");
  expect(saved.listing_agents?.[0].photo_url).toBe(
    "https://example.com/agent.png",
  );
});
it("keeps historical media dated and unselected, without historical agents or asking prices", () => {
  const result = normalizePropertyLookup(
    {
      ...profile,
      listings: [
        { status: "SOLD", contacts: active.advertiser.agency_listing_contacts },
      ],
    },
    candidate.slug,
  );
  expect(result.scraped_listing_json?.images).toEqual([
    "https://example.com/large.jpg",
    "https://example.com/plan.jpg",
  ]);
  expect(result.scraped_listing_json?.propertyLookup?.media[0].date).toBe(
    "2020-01-01",
  );
  expect(result.scraped_listing_json?.agents).toEqual([]);
  expect(result.display_price).toBeNull();
  expect(result.selected_image_urls).toEqual([]);
  expect(resolveMasterPhotoSelection(result).selected_image_urls).toEqual([]);
});
it("preserves an explicit zero parking count", () => {
  expect(
    normalizePropertyLookup(profile, candidate.slug, {
      ...active,
      car_space_count: 0,
    }).car_spaces,
  ).toBe(0);
});
it.each([
  { ...active, lifecycle_status: "Sold" },
  {
    ...active,
    metadata: {
      address_components: {
        ...active.metadata.address_components,
        unit_number: "16",
      },
    },
  },
])("rejects a stale or different unit's listing and agents", (details) => {
  const result = normalizePropertyLookup(profile, candidate.slug, details);
  expect(
    result.scraped_listing_json?.propertyLookup?.activeListingId,
  ).toBeUndefined();
  expect(result.scraped_listing_json?.agents).toEqual([]);
  expect(result.display_price).toBeNull();
});
it("rejects a provider profile mismatch before fetching listing details", async () => {
  vi.mocked(fetchDomainJson).mockResolvedValue({
    data: {
      propertyDetails: {
        ...profile,
        address: {
          ...profile.address,
          displayAddress: "16/22A New Street, Bondi NSW 2026",
        },
      },
    },
  });
  await expect(lookupDomainProperty(candidate)).rejects.toThrow(
    "did not match",
  );
  expect(fetchDomainJson).toHaveBeenCalledTimes(1);
});
it("accepts the Glenelg profile with provider whitespace before the comma", async () => {
  // Address shape returned by the provider for this off-market property.
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({
    data: {
      propertyDetails: {
        ...profile,
        address: {
          unitNumber: null,
          streetNumber: "24",
          streetName: "South Esplanade",
          streetType: null,
          streetTypeLong: null,
          street: null,
          suburbName: "Glenelg",
          state: "SA",
          postcode: "5045",
          displayAddress: "24 South Esplanade , Glenelg SA 5045",
          geolocation: { latitude: -34.98516, longitude: 138.51086 },
        },
        listings: [],
      },
    },
  });
  const result = await lookupDomainProperty({
    source: "domain",
    slug: "24-south-esplanade-glenelg-sa-5045",
    address: "24 South Esplanade, Glenelg SA 5045",
    streetAddress: "24 South Esplanade",
    suburb: "Glenelg",
    state: "SA",
    postcode: "5045",
  });
  expect(result).toMatchObject({
    property_address: "24 South Esplanade",
    suburb: "Glenelg",
    state: "SA",
    postcode: "5045",
    latitude: -34.98516,
    longitude: 138.51086,
    selected_image_urls: [],
  });
  expect(fetchDomainJson).toHaveBeenCalledTimes(1);
});
it("preserves property facts when the live listing endpoint fails", async () => {
  vi.mocked(fetchDomainJson)
    .mockResolvedValueOnce({ data: { propertyDetails: profile } })
    .mockRejectedValueOnce(new Error("Provider unavailable"));
  const result = await lookupDomainProperty(candidate);
  expect(result.bedrooms).toBe(2);
  expect(result.scraped_listing_json?.agents).toEqual([]);
  expect(result.scraped_listing_json?.warnings.join(" ")).toContain(
    "could not be loaded",
  );
});

const rangeProfile = {
  ...profile,
  address: { ...profile.address, unitNumber: "14A", streetNumber: "18", street: "Aubrey Street", suburbName: "Surfers Paradise", state: "QLD", postcode: "4217", displayAddress: "14A/18 Aubrey Street, Surfers Paradise QLD 4217" },
  features: ["Air Conditioning", "Pool"],
  listings: [{ status: "LIVE", type: "BUY", listingId: active.id, address: { displayAddress: "14A/18-24 Aubrey Street, Surfers Paradise QLD 4217" } }],
};
const rangeCandidate = { ...candidate, slug: "14a-18-aubrey-street-surfers-paradise-qld-4217", streetAddress: "14A/18-24 Aubrey Street", address: rangeProfile.listings[0].address.displayAddress, suburb: "Surfers Paradise", state: "QLD", postcode: "4217" };
const rangeActive = { ...active, metadata: { address_components: { unit_number: "14A", street_number: "18-24", street: "Aubrey Street", suburb: "Surfers Paradise", state_short: "QLD", postcode: "4217" } }, features: ["Balcony"], car_space_count: 1 };

it("searches the full address with an explicit trailing unit and preserves range and locality", async () => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: [] });
  await searchDomainProperties("18-24 Aubrey Street, Unit 14A, Surfers Paradise QLD 4217");
  expect(vi.mocked(fetchDomainJson).mock.calls[0][1].get("query")).toBe("14A/18-24 Aubrey Street, Surfers Paradise QLD 4217");
});
it.each([rangeCandidate.streetAddress, "Unit 14A, 18-24 Aubrey Street", "18-24 Aubrey Street, Unit 14A"])("keeps the verified listing alias including the full unit in %s", async streetAddress => {
  vi.mocked(fetchDomainJson)
    .mockResolvedValueOnce({ data: { propertyDetails: rangeProfile } })
    .mockResolvedValueOnce({ data: rangeActive });
  const result = await lookupDomainProperty({ ...rangeCandidate, streetAddress });
  expect(result).toMatchObject({ property_address: "14A/18-24 Aubrey Street", car_spaces: 1 });
  expect(result.scraped_listing_json?.propertyLookup).toMatchObject({ activeListingId: active.id, features: ["Air Conditioning", "Pool", "Balcony"] });
  expect(result.selected_image_urls).toEqual(["https://example.com/current.jpg"]);
  expect(result.scraped_listing_json?.domainAvm?.valuation?.midPrice).toBe(1100000);
});

it.each([
  { listings: [] },
  { listings: [{ ...rangeProfile.listings[0], address: { displayAddress: "14B/18-24 Aubrey Street, Surfers Paradise QLD 4217" } }] },
  { listings: [{ ...rangeProfile.listings[0], address: { displayAddress: "14A/18-24 Aubrey Street, Surfers Paradise QLD 4000" } }] },
])("rejects range aliases without matching linked evidence", async ({ listings }) => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: { ...rangeProfile, listings } } });
  await expect(lookupDomainProperty(rangeCandidate)).rejects.toThrow("did not match");
  expect(fetchDomainJson).toHaveBeenCalledTimes(1);
});

it("rejects the wrong unit even if the profile links its address", async () => {
  const wrong = { ...rangeCandidate, streetAddress: "14B/18-24 Aubrey Street" };
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: { ...rangeProfile, listings: [{ ...rangeProfile.listings[0], address: { displayAddress: "14B/18-24 Aubrey Street, Surfers Paradise QLD 4217" } }] } } });
  await expect(lookupDomainProperty(wrong)).rejects.toThrow("did not match");
});

it("keeps the verified alias and profile amenities when the live endpoint fails", async () => {
  vi.mocked(fetchDomainJson)
    .mockResolvedValueOnce({ data: { propertyDetails: rangeProfile } })
    .mockRejectedValueOnce(new Error("Provider unavailable"));
  const result = await lookupDomainProperty(rangeCandidate);
  expect(result.property_address).toBe(rangeCandidate.streetAddress);
  expect(result.scraped_listing_json?.propertyLookup?.features).toEqual(["Air Conditioning", "Pool"]);
});

it("does not accept a live range alias using evidence from a different listing ID", () => {
  const result = normalizePropertyLookup({ ...rangeProfile, listings: [profile.listings[0], { ...rangeProfile.listings[0], listingId: active.id + 1 }] }, rangeCandidate.slug, rangeActive);
  expect(result.scraped_listing_json?.propertyLookup?.activeListingId).toBeUndefined();
  expect(result.selected_image_urls).toEqual([]);
});

const soldProfile = { ...profile, media: [], listings: [{ status: "SOLD", listingId: active.id }] };
const soldAd = { ...active, lifecycle_status: "Sold", sold_date: "2025-06-13" };
it("recovers only photos from a linked, verified sale when the profile has none", async () => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: soldProfile } }).mockResolvedValueOnce({ data: soldAd });
  const draft = await lookupDomainProperty(candidate);
  expect(draft.scraped_listing_json?.propertyLookup?.media).toEqual([
    { role: "photo", current: false, fromSale: true, date: "2025-06-13", url: "https://example.com/current.jpg" },
  ]);
  expect(draft).toMatchObject({ hero_image_url: null, selected_image_urls: [], display_price: null, listing_url: null });
  expect(draft.scraped_listing_json?.agents).toEqual([]);
  expect(draft.scraped_listing_json?.description).not.toBe(active.description);
});
it.each([
  { ...soldAd, id: active.id + 1 }, active,
  ...[{ unit_number: "1" }, { street_number: "22" }, { street_number: "22B" }, { postcode: "2000" }].map(change =>
    ({ ...soldAd, metadata: { address_components: { ...active.metadata.address_components, ...change } } })),
])("rejects other dwellings or mismatched historical ads", async ad => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: soldProfile } }).mockResolvedValueOnce({ data: ad });
  expect((await lookupDomainProperty(candidate)).scraped_listing_json?.images).toEqual([]);
});
it("still allows manual review after a failed sold listing request", async () => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: soldProfile } }).mockRejectedValueOnce(new Error("timeout"));
  expect(await lookupDomainProperty(candidate)).toMatchObject({ property_address: candidate.streetAddress, selected_image_urls: [] });
});
it("keeps profile photos available but unselected when a live listing has no photos", () => {
  const draft = normalizePropertyLookup(profile, candidate.slug, { ...active, media: [] });
  expect(draft.scraped_listing_json?.images).toContain("https://example.com/large.jpg");
  expect(draft.selected_image_urls).toEqual([]);
});

it("uses an independent historical gallery only if the linked sale has no verified photos", async () => {
  const photo = { url: "https://i2.au.reastatic.net/home.jpg", current: false, role: "photo", date: "2025-06-13" };
  const findSoldPhotos = vi.fn().mockResolvedValue([photo]);
  vi.mocked(fetchDomainJson)
    .mockResolvedValueOnce({ data: { propertyDetails: soldProfile } })
    .mockRejectedValueOnce(new Error("unavailable"));
  const draft = await lookupDomainProperty(candidate, { findSoldPhotos });
  expect(findSoldPhotos).toHaveBeenCalledWith(expect.objectContaining({ address: candidate.streetAddress }));
  expect(draft.scraped_listing_json?.propertyLookup?.media).toEqual([photo]);
  expect(draft.scraped_listing_json?.images).toEqual([photo.url]);
  expect(draft.scraped_listing_json?.agents).toEqual([]);
  expect(draft).toMatchObject({ hero_image_url: null, selected_image_urls: [], display_price: null, listing_url: null });
});

it("skips independent discovery for active listings, recent profiles and recent linked sales", async () => {
  const findSoldPhotos = vi.fn();
  vi.mocked(fetchDomainJson)
    .mockResolvedValueOnce({ data: { propertyDetails: { ...profile, media: [] } } })
    .mockResolvedValueOnce({ data: { ...active, media: [] } })
    .mockResolvedValueOnce({ data: { propertyDetails: { ...profile, listings: [],
      media: [...profile.media, { ...profile.media[0], date: "2025-12-24" }],
    } } })
    .mockResolvedValueOnce({ data: { propertyDetails: soldProfile } })
    .mockResolvedValueOnce({ data: { ...soldAd, sold_date: "2026-07-01" } });
  for (let i = 0; i < 3; i++) await lookupDomainProperty(candidate, { findSoldPhotos });
  expect(findSoldPhotos).not.toHaveBeenCalled();
});

const recovered = {
  url: "https://i2.au.reastatic.net/new.jpg", role: "photo" as const, current: false, fromSale: true, date: "2026-07-08",
};
it.each(["2023-10-03", "2025-09-21", "2025-12-23", undefined, "unknown", "2027-01-01"])(
  "adds a newer exact sale to a stale or undated profile (%s) without changing the appraisal", async date => {
    const propertyDetails = { ...profile, listings: [], media: [
      { ...profile.media[0], date }, { ...profile.media[1], date: "2026-12-01" },
    ] };
    vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails } });
    const findSoldPhotos = vi.fn().mockResolvedValue([recovered]);
    const draft = await lookupDomainProperty(candidate, { findSoldPhotos });
    expect(findSoldPhotos).toHaveBeenCalledTimes(1);
    expect(draft).toMatchObject({
      hero_image_url: null, selected_image_urls: [], display_price: null, listing_url: null,
      bedrooms: 2, bathrooms: 1, car_spaces: 1,
    });
    expect(draft.scraped_listing_json?.propertyLookup?.media).toMatchObject([
      recovered, { url: "https://example.com/large.jpg", role: "photo" }, { role: "floor_plan" },
    ]);
    expect(draft.scraped_listing_json?.domainAvm).toEqual(normalizePropertyLookup(propertyDetails, candidate.slug).scraped_listing_json?.domainAvm);
    expect(createListingSchema.safeParse(newListingPayload(draft, valuesFromListing(draft), [])).success).toBe(true);
  },
);

it.each(["2025-09-20", "2025-09-21", "2026-01-18", "2026-02-31", "2027-01-01", "timeout"])(
  "retains the original gallery when the sale date is too close, older or unavailable (%s)", async date => {
    const propertyDetails = { ...profile, listings: [], media: [{ ...profile.media[0], date: "2025-09-21" }] };
    vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails } });
    const findSoldPhotos = date === "timeout" ? vi.fn().mockRejectedValue(new Error("timeout"))
      : vi.fn().mockResolvedValue([{ ...recovered, date }]);
    const draft = await lookupDomainProperty(candidate, { findSoldPhotos });
    expect(draft.scraped_listing_json?.images).toEqual(["https://example.com/large.jpg"]);
  },
);

it("keeps only one copy of an existing image reused in a more recent sale", async () => {
  vi.mocked(fetchDomainJson).mockResolvedValueOnce({ data: { propertyDetails: { ...profile, listings: [] } } });
  const findSoldPhotos = vi.fn().mockResolvedValue([{ ...recovered, url: "https://example.com/large.jpg?size=2" }]);
  const draft = await lookupDomainProperty(candidate, { findSoldPhotos });
  expect(draft.scraped_listing_json?.images).toEqual(["https://example.com/large.jpg?size=2", "https://example.com/plan.jpg"]);
});

it("preserves an explicitly classified floor plan if the sale includes it as an unlabelled image", () => {
  const draft = normalizePropertyLookup(profile, candidate.slug, undefined, [
    recovered, { ...recovered, url: "https://example.com/plan.jpg" },
  ]);
  const plans = draft.scraped_listing_json?.propertyLookup?.media.filter(item => item.url.endsWith("plan.jpg"));
  expect(plans).toEqual([expect.objectContaining({ role: "floor_plan" })]);
});
