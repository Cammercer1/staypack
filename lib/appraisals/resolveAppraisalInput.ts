import { marketForCountry, monthlyToWeekly } from "@/lib/property-market";
import { z } from "zod";
import { getListingImagePool } from "@/lib/listings/collateralImages";
import type { Listing, ParsedListing } from "@/lib/types";

export type AppraisalKind = "lease" | "sales";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function number(value: unknown) {
  if (value == null || value === "") return undefined;
  const result = Number(value);
  return Number.isFinite(result) ? result : undefined;
}

/** Saved editable fields are authoritative, including deliberately cleared values. */
function subject(listing: Listing): ParsedListing {
  return {
    ...listing.scraped_listing_json,
    country: marketForCountry(listing.country).country,
    address: text(listing.property_address),
    latitude: number(listing.latitude),
    longitude: number(listing.longitude),
    suburb: text(listing.suburb),
    state: text(listing.state)?.toUpperCase(),
    postcode: text(listing.postcode),
    propertyType: text(listing.property_type),
    purpose: listing.listing_purpose,
    bedrooms: number(listing.bedrooms),
    bathrooms: number(listing.bathrooms),
    carSpaces: number(listing.car_spaces),
    title: text(listing.listing_title),
    description: text(listing.listing_description),
    displayPrice: text(listing.display_price),
    images: getListingImagePool(listing),
    agents: listing.scraped_listing_json?.agents ?? [],
    confidence: listing.scraped_listing_json?.confidence ?? "low",
    warnings: listing.scraped_listing_json?.warnings ?? [],
  };
}

const INPUT_FIELDS = [
  "address", "suburb", "state", "postcode", "propertyType", "purpose", "bedrooms",
  "bathrooms", "carSpaces", "title", "description", "displayPrice", "landAreaSqm", "floorAreaSqm", "country",
] as const;

export function appraisalInputFingerprint(listing: Listing) {
  const parsed = subject(listing);
  return JSON.stringify([listing.listing_url ?? null, ...INPUT_FIELDS.map((key) => parsed[key] ?? null)]);
}

function hasChangedLegacySubject(listing: Listing) {
  const stored = listing.scraped_listing_json;
  const current = subject(listing);
  return INPUT_FIELDS.some((key) => stored?.[key] != null && stored[key] !== current[key]);
}

export function hasStaleAppraisal(listing: Listing, kind: AppraisalKind) {
  const stored = listing.scraped_listing_json;
  const fingerprint = stored?.appraisalInputFingerprints?.[kind];
  if (fingerprint) return fingerprint !== appraisalInputFingerprint(listing);
  // Legacy evidence has no fingerprint. Detect corrections to imported subject fields.
  if (!(kind === "lease" ? stored?.rentalAppraisal : stored?.salesAppraisal)) return false;
  return hasChangedLegacySubject(listing);
}

/** A working view only: never persist this over the original imported subject. */
export function resolveAppraisalInput(listing: Listing, options: { applyOverrides?: boolean } = {}): ParsedListing {
  const parsed = subject(listing);
  const staleLease = hasStaleAppraisal(listing, "lease");
  const staleSales = hasStaleAppraisal(listing, "sales");
  if (staleLease) {
    delete parsed.rentalAppraisal;
    delete parsed.rentalComps;
    delete parsed.ltrSuburbMarket;
  }
  if (staleSales) {
    delete parsed.salesAppraisal;
    delete parsed.salesComps;
  }
  const avmFingerprint = parsed.domainAvmInputFingerprint;
  // Advertising copy and asking prices do not change the property matched by the AVM.
  const avmFields = INPUT_FIELDS.filter((key) => !["purpose", "title", "description", "displayPrice"].includes(key));
  let staleAvm: boolean;
  if (avmFingerprint) {
    try {
      const previous = JSON.parse(avmFingerprint) as unknown[];
      staleAvm = !Array.isArray(previous) || previous.length !== INPUT_FIELDS.length + 1 ||
        avmFields.some((key) => (previous[INPUT_FIELDS.indexOf(key) + 1] ?? null) !== (parsed[key] ?? null));
    } catch { staleAvm = true; }
  } else {
    staleAvm = avmFields.some((key) => listing.scraped_listing_json?.[key] != null && listing.scraped_listing_json[key] !== parsed[key]);
  }
  if (staleAvm) { delete parsed.domainAvm; delete parsed.usProperty; }
  if (marketForCountry(listing.country).country === "US") {
    delete parsed.domainAvm;
    const us = parsed.usProperty;
    if (us?.rentMonthly && !parsed.rentalAppraisal?.weeklyMidpoint) parsed.rentalAppraisal = { weeklyMidpoint: monthlyToWeekly(us.rentMonthly.mid), weeklyMin: us.rentMonthly.low == null ? undefined : monthlyToWeekly(us.rentMonthly.low), weeklyMax: us.rentMonthly.high == null ? undefined : monthlyToWeekly(us.rentMonthly.high), source: "zillow" };
    if (us?.valuation && !parsed.salesAppraisal?.priceMidpoint) parsed.salesAppraisal = { priceMidpoint: us.valuation.mid, priceMin: us.valuation.low, priceMax: us.valuation.high, source: "zillow" };
  }
  const rental = parsed.domainAvm?.rentalEstimate;
  if (rental?.weeklyRent && !parsed.rentalAppraisal?.weeklyMidpoint) {
    parsed.rentalAppraisal = { ...parsed.rentalAppraisal, weeklyMidpoint: rental.weeklyRent };
  }
  const sale = parsed.domainAvm?.valuation;
  if (sale?.midPrice && !parsed.salesAppraisal?.priceMidpoint) {
    parsed.salesAppraisal = { ...parsed.salesAppraisal, priceMin: sale.lowerPrice, priceMax: sale.upperPrice, priceMidpoint: sale.midPrice };
  }
  if (options.applyOverrides !== false) {
    if (listing.appraisal_overrides_json?.lease) parsed.rentalAppraisal = { ...parsed.rentalAppraisal, ...Object.fromEntries(Object.entries(listing.appraisal_overrides_json.lease).map(([key, value]) => [key, value ?? undefined])) };
    if (listing.appraisal_overrides_json?.sales) parsed.salesAppraisal = { ...parsed.salesAppraisal, ...Object.fromEntries(Object.entries(listing.appraisal_overrides_json.sales).map(([key, value]) => [key, value ?? undefined])) };
  }
  return parsed;
}

const requiredFields = z.object({
  suburb: z.string().trim().min(1),
  state: z.string().trim().min(1),
  postcode: z.string().trim().min(1),
  bedrooms: z.number().int().positive(),
});

export function appraisalInputError(listing: Listing): string | null {
  const result = requiredFields.safeParse(resolveAppraisalInput(listing));
  if (result.success) return null;
  const labels: Record<string, string> = { suburb: "suburb", state: "state", postcode: "postcode", bedrooms: "a valid bedroom count" };
  const missing = result.error.issues.map((issue) => labels[String(issue.path[0])]);
  return `Add ${missing.join(", ")} in property details before fetching comparables.`;
}

export function assertAppraisalInput(listing: Listing) {
  const error = appraisalInputError(listing);
  if (error) throw new Error(error);
}

/** Replace only this appraisal's results; retain imported fields and the other appraisal. */
export function mergeAppraisalResults(listing: Listing, kind: AppraisalKind, result: ParsedListing): ParsedListing {
  const stored: ParsedListing = listing.scraped_listing_json ?? { images: [], agents: [], confidence: "low", warnings: [] };
  const next: ParsedListing = {
    ...stored,
    warnings: result.warnings,
    country: marketForCountry(listing.country).country,
    usProperty: result.usProperty,
    domainAvm: result.domainAvm,
    domainAvmInputFingerprint: (result.domainAvm || result.usProperty) ? appraisalInputFingerprint(listing) : undefined,
    appraisalInputFingerprints: { ...stored.appraisalInputFingerprints, [kind]: appraisalInputFingerprint(listing) },
  };
  if (kind === "lease") {
    next.rentalAppraisal = result.rentalAppraisal;
    next.rentalComps = result.rentalComps;
    next.ltrSuburbMarket = result.ltrSuburbMarket;
    next.leaseAppraisalEnrichment = result.leaseAppraisalEnrichment;
  } else {
    next.salesAppraisal = result.salesAppraisal;
    next.salesComps = result.salesComps;
    next.salesAppraisalEnrichment = result.salesAppraisalEnrichment;
  }
  return next;
}
