import {
  fetchDomainJson,
  hasDomainAvmConfig,
  normalizeDomainAvm,
} from "./client";
import { createEmptyListingDraft } from "@/lib/listings/emptyListingDraft";
import { buildScrapedListingFields } from "@/lib/listings/buildScrapedListingFields";
import { getMetaKeyForUrl } from "@/lib/listings/listingImageMeta";
import { soldCompCutoff } from "@/lib/sales/saleCompFreshness";
import { normalizeAuUnitAddress, sameProperty } from "@/lib/listings/propertyIdentity";
import { isProfileRangeAliasCandidate, selectProfileCandidate } from "./profileAddress";
import { normalizeAdvertisedPrice } from "@/lib/listings/pricing";
import type {
  LookupMedia,
  PropertyCandidate,
} from "@/lib/listings/propertyLookupTypes";
import type { Listing, ParsedListing } from "@/lib/types";

type Obj = Record<string, unknown>;
const object = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const string = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;
const count = (v: unknown): number | undefined =>
  (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) &&
  Number.isFinite(Number(v)) &&
  Number(v) >= 0
    ? Number(v)
    : undefined;
function httpUrl(v: unknown) {
  const text = string(v);
  if (!text) return undefined;
  try {
    const url = new URL(text);
    return ["https:", "http:"].includes(url.protocol) ? text : undefined;
  } catch {
    return undefined;
  }
}

export async function searchDomainProperties(
  query: string, signal?: AbortSignal,
): Promise<PropertyCandidate[]> {
  if (!hasDomainAvmConfig()) return [];
  const response = object(
    await fetchDomainJson(
      "/estimates/auto-complete",
      new URLSearchParams({ query: normalizeAuUnitAddress(query) }), signal,
    ),
  );
  return array(response.data)
    .map(object)
    .flatMap((candidate) => {
      const slug = string(candidate.urlSlug);
      const address = string(candidate.address);
      const streetNumber = string(candidate.streetNumber);
      const streetName = string(candidate.streetName);
      if (
        !slug ||
        !/^[a-z0-9-]+$/.test(slug) ||
        !address ||
        !streetNumber ||
        !streetName
      )
        return [];
      const unit = string(candidate.unitNumber);
      return [
        {
          source: "domain" as const,
          slug,
          address,
          streetAddress:
            `${unit ? `${unit}/` : ""}${streetNumber} ${streetName} ${string(candidate.streetTypeLong) ?? string(candidate.streetType) ?? ""}`.trim(),
          suburb: string(candidate.suburb) ?? "",
          state: string(candidate.state) ?? "",
          postcode: string(candidate.postcode) ?? "",
        },
      ];
    })
    .slice(0, 8);
}

function mediaDate(value: unknown) {
  const day = string(value)?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
  const timestamp = Date.parse(day);
  if (timestamp <= Date.now() && new Date(timestamp).toISOString().startsWith(day)) return day;
}

function latestPhotoDate(media: LookupMedia[]) {
  return media.filter(item => item.role === "photo" && item.date)
    .map(item => item.date!).sort().at(-1);
}

function profileMedia(profile: Obj): LookupMedia[] {
  return array(profile.media)
    .map(object)
    .flatMap((item) => {
      // The plain `url` is often only a 150px thumbnail. Prefer the supplied full-size variant.
      const full = Object.entries(item).find(([key]) =>
        key.includes('"width":2040'),
      )?.[1];
      const url = httpUrl(full) ?? httpUrl(item.url);
      if (!url) return [];
      return [
        {
          url,
          role:
            item.type === "floorplan"
              ? ("floor_plan" as const)
              : ("photo" as const),
          date: mediaDate(item.date),
          current: false,
        },
      ];
    });
}
function listingMedia(details: Obj): LookupMedia[] {
  return array(details.media)
    .map(object)
    .flatMap((item) => {
      const url = httpUrl(item.image_url);
      if (
        !url ||
        item.media_type !== "image" ||
        !["photo", "floor_plan"].includes(String(item.type))
      )
        return [];
      return [
        {
          url,
          role:
            item.type === "floor_plan"
              ? ("floor_plan" as const)
              : ("photo" as const),
          current: true,
        },
      ];
    });
}
function activeAgents(details: Obj): ParsedListing["agents"] {
  return array(object(details.advertiser).agency_listing_contacts)
    .map(object)
    .flatMap((contact) => {
      const name =
        string(contact.display_full_name) ??
        [string(contact.first_name), string(contact.last_name)]
          .filter(Boolean)
          .join(" ");
      if (!name) return [];
      const phones = array(contact.phone_numbers).map(object);
      const phone =
        string(phones.find((p) => p.type === "Mobile")?.number) ??
        string(phones.find((p) => p.type === "General")?.number);
      return [
        {
          name,
          email: string(contact.email_address),
          phone,
          photo_url: httpUrl(contact.image_url),
        },
      ];
    })
    .slice(0, 2);
}
function liveAddress(details: Obj) {
  const a = object(object(details.metadata).address_components);
  const unit = string(a.unit_number);
  return {
    property_address:
      a.street_number && a.street
        ? `${unit ? `${unit}/` : ""}${a.street_number} ${a.street}`
        : string(details.address),
    suburb: string(a.suburb),
    state: string(a.state_short),
    postcode: string(a.postcode),
  };
}

function matchesProfileAddress(
  source: Parameters<typeof sameProperty>[0],
  expected: Parameters<typeof sameProperty>[0],
  linkedListings: Obj[],
) {
  if (sameProperty(source, expected)) return true;
  if (!isProfileRangeAliasCandidate(source, expected)) return false;
  return linkedListings.some((listing) => {
    const address = object(listing.address);
    return Number.isSafeInteger(listing.listingId) && sameProperty(expected, {
      property_address: string(address.displayAddress),
      suburb: string(address.suburbName),
      state: string(address.state),
      postcode: string(address.postcode),
    });
  });
}

export function normalizePropertyLookup(
  profile: Obj,
  slug: string,
  activeDetails?: Obj,
  pastPhotos: LookupMedia[] = [],
): Listing {
  const a = object(profile.address);
  const unit = string(a.unitNumber);
  const street = [
    string(a.streetNumber),
    string(a.street) ??
      [string(a.streetName), string(a.streetTypeLong)]
        .filter(Boolean)
        .join(" "),
  ]
    .filter(Boolean)
    .join(" ");
  const address = `${unit ? `${unit}/` : ""}${street}`;
  const sourceAddress = {
    property_address: address,
    suburb: string(a.suburbName),
    state: string(a.state),
    postcode: string(a.postcode),
  };
  if (!street || !sourceAddress.suburb)
    throw new Error(
      "The property profile has no complete address. Enter the details manually.",
    );
  const live = activeDetails
    ? array(profile.listings)
        .map(object)
        .find(
          (l) =>
            l.status === "LIVE" && Number(l.listingId) === Number(activeDetails.id),
        )
    : undefined;
  const current = live && activeDetails?.lifecycle_status === "Live" &&
    matchesProfileAddress(sourceAddress, liveAddress(activeDetails), [live])
    ? activeDetails
    : undefined;
  const listingUrl = current
    ? (httpUrl(current.seo_url) ??
      httpUrl(live?.seoUrl) ??
      `https://www.domain.com.au/${slug}-${current.id}`)
    : null;
  let history = profileMedia(profile);
  if (pastPhotos.length) {
    // Recovered campaigns are newest first. Keep an existing plan classified
    // as a plan even if its URL was also returned as unlabelled sale media.
    const seen = new Set(history.filter(item => item.role === "floor_plan").map(item => getMetaKeyForUrl(item.url)));
    const recovered = pastPhotos.filter(item => {
      const key = getMetaKeyForUrl(item.url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const originals = history.filter(item => item.role === "floor_plan" || !seen.has(getMetaKeyForUrl(item.url)));
    history = [...recovered, ...originals];
  }
  const activeMedia = current ? listingMedia(current) : [];
  const media = activeMedia.some(m => m.role === "photo") ? activeMedia : [...activeMedia, ...history];
  const selectedDate = latestPhotoDate(media);
  // Historical images need explicit selection; active listing photos are ready to review.
  const selected = current
    ? activeMedia
        .filter((m) => m.role === "photo")
        .map((m) => m.url)
        .slice(0, 25)
    : [];
  const agents = current ? activeAgents(current) : [];
  const lookup = {
    source: "domain" as const,
    matchedAt: new Date().toISOString(),
    profileSlug: slug,
    activeListingId: current ? Number(current.id) : undefined,
    advertisedSalePrice: current && current.search_mode !== "rent" ? normalizeAdvertisedPrice(string(current.price), "sale") : null,
    advertisedWeeklyRent: current?.search_mode === "rent" ? normalizeAdvertisedPrice(string(current.price), "lease") : null,
    agencyName: current ? string(object(current.advertiser).name) : undefined,
    features: [...new Set([...array(profile.features), ...array(current?.features)].filter(
      (v): v is string => typeof v === "string",
    ))],
    media,
    originalAgents: agents,
  };
  const parsed: ParsedListing = {
    address,
    suburb: sourceAddress.suburb,
    state: sourceAddress.state,
    postcode: sourceAddress.postcode,
    propertyType: string(current?.dwelling_type) ?? string(profile.type),
    purpose: current
      ? current.search_mode === "rent"
        ? "lease"
        : "sale"
      : undefined,
    bedrooms: current
      ? (count(current.bedroom_count) ?? count(profile.bedrooms))
      : count(profile.bedrooms),
    bathrooms: current
      ? (count(current.bathroom_count) ?? count(profile.bathrooms))
      : count(profile.bathrooms),
    // A missing current parking count is unknown, not zero or an old profile value.
    carSpaces: current
      ? count(
          current.parking_count ??
            current.car_space_count ??
            current.car_spaces,
        )
      : count(profile.parkingSpaces),
    title: string(current?.headline),
    description: string(current?.description),
    displayPrice: string(current?.price),
    floorAreaSqm:
      count(profile['internalArea({"unit":"SQUARE_METERS"})']) || undefined,
    images: media.map((m) => m.url),
    agents,
    confidence: "high",
    warnings: [],
    domainAvm: normalizeDomainAvm(profile, slug),
    propertyLookup: lookup,
  };
  const coordinates = object(current?.geo_location ?? a.geolocation);
  const fields = buildScrapedListingFields(listingUrl ?? "", parsed);
  return createEmptyListingDraft({
    ...fields,
    listing_url: listingUrl,
    latitude:
      typeof coordinates.latitude === "number" &&
      Number.isFinite(coordinates.latitude)
        ? coordinates.latitude
        : null,
    longitude:
      typeof coordinates.longitude === "number" &&
      Number.isFinite(coordinates.longitude)
        ? coordinates.longitude
        : null,
    hero_image_url: selected[0] ?? null,
    selected_image_urls: selected,
    listing_image_meta: Object.fromEntries(
      media.map((m) => [
        getMetaKeyForUrl(m.url),
        {
          role: m.role === "floor_plan" ? "floor_plan" : "photo",
          label:
            m.role === "floor_plan"
              ? "Floor plan"
              : m.date
                ? `Photo · ${m.date}`
                : "Listing photo",
        },
      ]),
    ),
    // Used by the UI for grouping only; historical photos remain unselected.
    scraped_listing_json: {
      ...parsed,
      warnings:
        !current && selectedDate
          ? [
              `Historical photos are dated ${selectedDate}. Review them before use.`,
            ]
          : [],
    },
  });
}

export async function lookupDomainProperty(
  candidate: PropertyCandidate,
  { suppliedDetails, findSoldPhotos, signal }: {
    signal?: AbortSignal;
    suppliedDetails?: Obj;
    findSoldPhotos?: (subject: ParsedListing) => Promise<LookupMedia[]>;
  } = {},
): Promise<Listing> {
  if (!hasDomainAvmConfig() || !candidate.slug)
    throw new Error(
      "Property lookup is unavailable. You can enter the details manually.",
    );
  const response = object(
    await fetchDomainJson(
      "/estimates/details",
      new URLSearchParams({ query: candidate.slug }), signal,
    ),
  );
  const profile = object(object(response.data).propertyDetails);
  const a = object(profile.address);
  const requestedAddress = {
    property_address: candidate.streetAddress,
    suburb: candidate.suburb,
    state: candidate.state,
    postcode: candidate.postcode,
  };
  const profileAddress = {
    property_address: string(a.displayAddress),
    suburb: string(a.suburbName),
    state: string(a.state),
    postcode: string(a.postcode),
  };
  if (
    !matchesProfileAddress(profileAddress, requestedAddress, array(profile.listings).map(object))
  )
    throw new Error(
      "The returned profile did not match the selected address. Try another result or enter the details manually.",
    );
  const live = array(profile.listings)
    .map(object)
    .filter(
      (l) =>
        l.status === "LIVE" &&
        ["BUY", "RENT"].includes(String(l.type)) &&
        Number.isSafeInteger(l.listingId),
    );
  let details: Obj | undefined;
  let warning: string | undefined;
  if (live.length) {
    try {
      const data =
        suppliedDetails &&
        Number(suppliedDetails.id) === Number(live[0].listingId)
          ? suppliedDetails
          : object(
              object(
                await fetchDomainJson(
                  "/properties/details",
                  new URLSearchParams({ id: String(live[0].listingId) }), signal,
                ),
              ).data,
            );
      if (Number(data.id) === Number(live[0].listingId)) details = data;
      else
        warning =
          "The active listing could not be verified. Review the property profile and historical photos below.";
    } catch {
      warning =
        "The active listing could not be loaded. Property details are available; you can retry or continue manually.";
    }
  }
  // Prefer a sold advert linked by the profile. An id alone is not proof of
  // the dwelling. Never import historical agents, copy, pricing or a cover.
  const pastPhotos: LookupMedia[] = [];
  if (!live.length && !profileMedia(profile).some(item => item.role === "photo")) {
    const sold = array(profile.listings).map(object).find(l =>
      l.status === "SOLD" && Number.isSafeInteger(l.listingId));
    if (sold) {
      try {
        const response = await fetchDomainJson("/properties/details",
          new URLSearchParams({ id: String(sold.listingId) }), signal ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500));
        const ad = object(object(response).data);
        const address = liveAddress(ad);
        if (Number(ad.id) === sold.listingId && string(ad.lifecycle_status)?.toLowerCase() === "sold" &&
            address.suburb && address.state && address.postcode && sameProperty(requestedAddress, address)) {
          const date = mediaDate(ad.sold_date);
          for (const item of listingMedia(ad)) {
            if (item.role === "photo") pastPhotos.push({ ...item, current: false, fromSale: true, date });
          }
        }
      } catch {
        // Historical media is optional. Keep the verified address usable.
      }
    }
  }
  let draft = normalizePropertyLookup(profile, candidate.slug, details, pastPhotos);
  const subject = draft.scraped_listing_json;
  if (findSoldPhotos && !live.length && subject && sameProperty(requestedAddress, draft)) {
    const latest = latestPhotoDate(subject.propertyLookup?.media ?? []);
    // Keep fresh profiles fast. A sale can close months after the photos were
    // listed, so a slightly later sale date alone doesn't prove a new campaign.
    if (!latest || latest <= soldCompCutoff(new Date(), 12).toISOString().slice(0, 10)) {
      const photos = await findSoldPhotos(subject).catch(() => []);
      const sold = mediaDate(photos[0]?.date);
      if (sold && (!latest || Date.parse(sold) - Date.parse(latest) >= 120 * 86_400_000)) {
        draft = normalizePropertyLookup(profile, candidate.slug, details, [...photos, ...pastPhotos]);
      }
    }
  }
  if (!sameProperty(profileAddress, requestedAddress)) {
    // Keep the verified listing alias; original profile data retains its canonical address.
    draft.property_address = normalizeAuUnitAddress(candidate.streetAddress).split(",")[0].trim();
  }
  if (
    live.length &&
    !draft.scraped_listing_json?.propertyLookup?.activeListingId &&
    !warning
  )
    warning =
      "The active listing no longer matches this property. Review the profile details below.";
  if (warning) draft.scraped_listing_json!.warnings.push(warning);
  if (live.length > 1)
    draft.scraped_listing_json!.warnings.push(
      "More than one active listing was found. Check the sale or lease purpose and imported details.",
    );
  return draft;
}

export async function importDomainProperty(url: string) {
  const parsed = new URL(url);
  const id = parsed.pathname.match(/(?:\/|-)(\d{6,})\/?$/)?.[1];
  if (!id || !["domain.com.au", "www.domain.com.au"].includes(parsed.hostname))
    return null;
  const details = object(
    object(
      await fetchDomainJson("/properties/details", new URLSearchParams({ id })),
    ).data,
  );
  const address = liveAddress(details);
  const query = [
    address.property_address,
    address.suburb,
    address.state,
    address.postcode,
  ]
    .filter(Boolean)
    .join(" ");
  const candidates = await searchDomainProperties(query);
  const candidate = selectProfileCandidate(candidates, address);
  if (!candidate) return null;
  return lookupDomainProperty(candidate, { suppliedDetails: details });
}
