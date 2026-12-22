import { fetchDomainAvmForListing, fetchMatchedDomainProfile, hasDomainAvmConfig } from "@/lib/domain-avm/client";
import { resolveSelectedRentalComps } from "@/lib/lease-appraisal/leaseAppraisalData";
import { sameProperty } from "@/lib/listings/propertyIdentity";
import { marketForCountry } from "@/lib/property-market";
import { hasRapidApiReaConfig, scrapeRapidApiReaListingUrl } from "@/lib/rapidapi/client";
import { propertyTypeFamily } from "@/lib/rental/computeRentBand";
import { rentalRankingInput, unidentifiedRental } from "@/lib/rental/rankRentalCompsForSubject";
import { advertisedCondition, advertisedFloorArea, australianLocation } from "@/lib/rental/rentalPropertyFacts";
import type { RentalComp } from "@/lib/rental/types";
import { resolveSelectedSaleComps } from "@/lib/sales-appraisal/salesAppraisalData";
import type { SaleComp } from "@/lib/sales/types";
import { resolveReaFloorAreaSqm } from "@/lib/scraping/rea/parseReaPropertyFacts";
import type { ParsedListing } from "@/lib/types";
import { finalizeComparables } from "./finalizeComparables";
import type { AppraisalKind } from "./resolveAppraisalInput";

type Comp = SaleComp | RentalComp;
const MAX_LOOKUPS = 10;

function identified(comp: Comp) {
  return comp.suburb && /\d/.test(comp.address) &&
    !unidentifiedRental({ ...comp, weeklyRent: 0 });
}

function matches(comp: Comp, address?: string, suburb?: string, state?: string, expectedState?: string) {
  return sameProperty(
    { property_address: comp.address, suburb: comp.suburb, state: expectedState },
    { property_address: address, suburb, state },
  );
}

// Only restore missing measurements of the same listing and layout. Condition
// must come from the current advert, and a price never comes from a profile.
function retainMeasurements<T extends Comp>(rows: T[], previous: Comp[]): T[] {
  const byUrl = new Map(previous.filter(c => c.listingUrl?.trim()).map(c => [c.listingUrl, c]));
  let changed = false;
  const restored = rows.map(comp => {
    const old = byUrl.get(comp.listingUrl);
    if (!old || !identified(old) || !identified(comp) ||
        old.propertyType !== comp.propertyType || old.bedrooms !== comp.bedrooms ||
        old.bathrooms !== comp.bathrooms || old.carSpaces !== comp.carSpaces ||
        !matches(comp, old.address, old.suburb)) return comp;
    const location = !australianLocation(comp) ? australianLocation(old) : undefined;
    const area = !comp.floorAreaSqm && old.floorAreaSqm && old.floorAreaSqm > 0 ? old.floorAreaSqm : undefined;
    if (!location && !area) return comp;
    changed = true;
    return { ...comp, ...location, floorAreaSqm: area ?? comp.floorAreaSqm };
  });
  return changed ? restored : rows;
}

async function advertFacts(comp: Comp, state: string, signal: AbortSignal) {
  const url = comp.listingUrl;
  if (!url || !/^https:\/\/(?:www\.)?realestate\.com\.au\/(?:sold\/)?property-[^?#]+-\d{6,}(?:[?#].*)?$/i.test(url)) return;
  const detail = await scrapeRapidApiReaListingUrl(url, signal);
  if (!detail?.address || !detail.suburb || !matches(comp, detail.address, detail.suburb, detail.state, state) ||
      (detail.listingId && detail.listingId !== url.match(/-(\d{6,})(?:[?#].*)?$/)?.[1]) ||
      (detail.bedrooms != null && detail.bedrooms !== comp.bedrooms) ||
      (detail.propertyType && propertyTypeFamily(comp.propertyType) !== propertyTypeFamily(detail.propertyType))) return;
  return {
    floorAreaSqm: resolveReaFloorAreaSqm(detail) ?? advertisedFloorArea(detail),
    advertisedCondition: advertisedCondition(detail),
  };
}

async function lookup(comp: Comp, state: string, signal: AbortSignal, checkAdvert: boolean) {
  const needsProfile = !australianLocation(comp) || !comp.floorAreaSqm;
  const [profile, ad] = await Promise.all([
    needsProfile && hasDomainAvmConfig() ? fetchDomainAvmForListing({
      address: comp.address, suburb: comp.suburb, state, propertyType: comp.propertyType,
      bedrooms: comp.bedrooms, images: [], agents: [], warnings: [], confidence: "low",
    }, signal).catch(() => null) : null,
    checkAdvert && hasRapidApiReaConfig() && (!comp.advertisedCondition || !comp.floorAreaSqm)
      ? advertFacts(comp, state, signal).catch(() => null) : null,
  ]);
  const exact = profile && matches(comp, profile.address, comp.suburb, undefined, state) ? profile : null;
  const location = !australianLocation(comp) && exact ? australianLocation(exact) : undefined;
  const area = !comp.floorAreaSqm ? ad?.floorAreaSqm ??
    (exact && comp.bedrooms != null && exact.bedrooms === comp.bedrooms ? exact.floorAreaSqm : undefined) : undefined;
  const condition = !comp.advertisedCondition ? ad?.advertisedCondition : undefined;
  if (!location && !area && !condition) return comp;
  return {
    ...comp, ...location, floorAreaSqm: area ?? comp.floorAreaSqm,
    advertisedCondition: condition ?? comp.advertisedCondition,
  };
}

/** Workspace only, after pricing. Recheck replacements under one time and request budget. */
export async function enrichComparableFacts(
  fresh: ParsedListing, kind: AppraisalKind, previous: Comp[] = [],
): Promise<ParsedListing> {
  if (marketForCountry(fresh.country).country !== "AU") return fresh;
  const sales = kind === "sales";
  const rows = sales ? fresh.salesComps : fresh.rentalComps;
  if (!rows?.length) return fresh;
  const restored = retainMeasurements<Comp>(rows, previous);
  const apply = (parsed: ParsedListing, comps: Comp[]) => finalizeComparables(sales
    ? { ...parsed, salesComps: comps as SaleComp[] }
    : { ...parsed, rentalComps: comps as RentalComp[] }, kind);
  let parsed = restored === rows ? fresh : apply(fresh, restored);
  const state = parsed.state;
  if (!state || (!hasDomainAvmConfig() && !hasRapidApiReaConfig())) return parsed;

  const signal = AbortSignal.timeout(8500);
  const avm = parsed.domainAvm;
  const subject = avm?.urlSlug && hasDomainAvmConfig() && !australianLocation(rentalRankingInput(parsed))
    ? fetchMatchedDomainProfile(parsed, avm.urlSlug, signal).catch(() => null) : null;
  const tried = new Set<string>();
  for (let pass = 0; pass < 2 && !signal.aborted; pass++) {
    const selected = sales ? resolveSelectedSaleComps(parsed) : resolveSelectedRentalComps(parsed);
    const queue: Comp[] = [];
    for (const comp of selected) {
      if (!identified(comp) || tried.size >= MAX_LOOKUPS) continue;
      const id = comp.listingUrl || comp.address;
      if (tried.has(id)) continue;
      tried.add(id);
      queue.push(comp);
    }
    const updates = new Map<Comp, Comp>();
    async function worker() {
      while (!signal.aborted) {
        const row = queue.shift();
        if (!row) break;
        // Sales discovery already fetched the first set of listing details.
        const next = await lookup(row, state!, signal, !sales || pass > 0);
        if (next !== row) updates.set(row, next);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    const profile = pass === 0 ? await subject : null;
    const location = profile && sameProperty(
      { property_address: parsed.address, suburb: parsed.suburb, state, postcode: parsed.postcode },
      { property_address: profile.address, suburb: parsed.suburb },
    ) ? australianLocation(profile) : undefined;
    if (!updates.size && !location) break;
    const comps = sales ? parsed.salesComps! : parsed.rentalComps!;
    parsed = apply(location && avm ? { ...parsed, domainAvm: { ...avm, ...location } } : parsed,
      comps.map(c => updates.get(c) ?? c));
  }
  return parsed;
}
