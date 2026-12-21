import {
  fetchDomainAvmForListing,
  fetchMatchedDomainProfile,
  hasDomainAvmConfig,
} from "@/lib/domain-avm/client";
import { sameProperty } from "@/lib/listings/propertyIdentity";
import { marketForCountry } from "@/lib/property-market";
import { rentalRankingInput, unidentifiedRental } from "@/lib/rental/rankRentalCompsForSubject";
import { australianLocation } from "@/lib/rental/rentalPropertyFacts";
import type { RentalComp } from "@/lib/rental/types";
import type { ParsedListing } from "@/lib/types";
import {
  applyLeaseAppraisalCompSelection,
  defaultSelectedCompListingIds,
  resolveSelectedRentalComps,
} from "./leaseAppraisalData";

function eligible(comp: RentalComp) {
  return !unidentifiedRental(comp) && comp.suburb && /\d/.test(comp.address) &&
    (!australianLocation(comp) || !comp.floorAreaSqm);
}

// A refresh can time out for an address we already measured. Only carry physical
// facts within this appraisal, for the very same advert, address and layout.
function retainMeasurements(parsed: ParsedListing, previous: RentalComp[]) {
  if (!previous.length || !parsed.rentalComps) return parsed;
  const byUrl = new Map(previous.filter(comp => comp.listingUrl?.trim()).map(comp => [comp.listingUrl, comp]));
  let changed = false;
  const rentalComps = parsed.rentalComps.map(comp => {
    const old = byUrl.get(comp.listingUrl);
    if (!old?.suburb || !eligible(comp) || unidentifiedRental(old) ||
        old.propertyType !== comp.propertyType || old.bedrooms !== comp.bedrooms ||
        old.bathrooms !== comp.bathrooms || old.carSpaces !== comp.carSpaces ||
        !sameProperty(
          { property_address: old.address, suburb: old.suburb },
          { property_address: comp.address, suburb: comp.suburb },
        )) return comp;

    const location = !australianLocation(comp) ? australianLocation(old) : undefined;
    const area = !comp.floorAreaSqm && old.floorAreaSqm && old.floorAreaSqm > 0 ? old.floorAreaSqm : undefined;
    if (!location && !area) return comp;
    changed = true;
    return { ...comp, ...location, floorAreaSqm: area ?? comp.floorAreaSqm };
  });
  if (!changed) return parsed;
  const restored = { ...parsed, rentalComps };
  return applyLeaseAppraisalCompSelection(restored, defaultSelectedCompListingIds(restored));
}

// Workspace searches only. Use at most the initial six choices, with a shared
// deadline. Profile prices never feed back into either the guide or selection.
export async function enrichRentalEvidence(fresh: ParsedListing, previous: RentalComp[] = []): Promise<ParsedListing> {
  if (marketForCountry(fresh.country).country !== "AU") return fresh;
  const parsed = retainMeasurements(fresh, previous);
  if (!parsed.rentalComps?.length || !parsed.state || !hasDomainAvmConfig()) return parsed;

  const candidates = resolveSelectedRentalComps(parsed).filter(eligible);
  const avm = parsed.domainAvm;
  const needsPin = avm?.urlSlug && !australianLocation(rentalRankingInput(parsed));
  if (!candidates.length && !needsPin) return parsed;
  const signal = AbortSignal.timeout(4500);
  const updates = new Map<RentalComp, RentalComp>();
  const subject = needsPin
    ? fetchMatchedDomainProfile(parsed, avm.urlSlug, signal).catch(() => null)
    : null;

  async function lookup(comp: RentalComp) {
    const profile = await fetchDomainAvmForListing({
      address: comp.address, suburb: comp.suburb, state: parsed.state,
      propertyType: comp.propertyType, bedrooms: comp.bedrooms,
      images: [], agents: [], warnings: [], confidence: "low",
    }, signal).catch(() => null);
    if (!profile || !sameProperty(
      { property_address: comp.address, suburb: comp.suburb, state: parsed.state },
      { property_address: profile.address, suburb: comp.suburb },
    )) return;
    const floor = comp.bedrooms != null && profile.bedrooms !== comp.bedrooms ? undefined : profile.floorAreaSqm;
    updates.set(comp, {
      ...comp, ...(australianLocation(comp) ?? australianLocation(profile)),
      floorAreaSqm: comp.floorAreaSqm ?? floor,
    });
  }

  // Keep requests bounded without waiting for the slowest lookup in each batch.
  async function nextCandidate() {
    while (!signal.aborted) {
      const comp = candidates.shift();
      if (!comp) break;
      await lookup(comp);
    }
  }
  await Promise.all([nextCandidate(), nextCandidate()]);
  const profile = await subject;
  const location = profile && sameProperty(
    { property_address: parsed.address, suburb: parsed.suburb, state: parsed.state, postcode: parsed.postcode },
    { property_address: profile.address, suburb: parsed.suburb },
  ) ? australianLocation(profile) : undefined;
  if (!updates.size && !location) return parsed;
  const enriched = {
    ...parsed,
    domainAvm: avm && location ? { ...avm, ...location } : avm,
    rentalComps: parsed.rentalComps.map(comp => updates.get(comp) ?? comp),
  };
  return applyLeaseAppraisalCompSelection(enriched, defaultSelectedCompListingIds(enriched));
}
