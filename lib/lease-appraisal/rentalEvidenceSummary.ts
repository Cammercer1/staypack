import {
  rentalDistanceKm, sameRentalBuilding, unidentifiedRental, type RankRentalCompsInput,
} from "@/lib/rental/rankRentalCompsForSubject";
import type { RentalComp } from "@/lib/rental/types";

export function rentalFactsLabel(property: RankRentalCompsInput, subjectArea?: number) {
  const gap = property.floorAreaSqm && subjectArea && subjectArea > 0
    ? (property.floorAreaSqm - subjectArea) / subjectArea : 0;
  const sizeNote = Math.abs(gap) >= 0.2
    ? " (" + Math.round(Math.abs(gap) * 100) + "% " + (gap < 0 ? "smaller" : "larger") + ")" : "";
  return [
    property.floorAreaSqm && property.floorAreaSqm + " m²" + sizeNote,
    property.advertisedCondition && "Advertised as " + property.advertisedCondition,
  ].filter(Boolean).join(" · ");
}

export function rentalEvidenceSummary(comp: RentalComp, subject: RankRentalCompsInput, medianRent?: number | null) {
  if (unidentifiedRental(comp)) return "Address unavailable · verify";
  const sameBeds = comp.bedrooms != null && comp.bedrooms === subject.bedrooms;
  const bathGap = comp.bathrooms != null && subject.bathrooms != null ? comp.bathrooms - subject.bathrooms : null;
  const distance = rentalDistanceKm(comp, subject);
  const building = sameRentalBuilding(comp, subject);
  const difference = medianRent ? (comp.weeklyRent - medianRent) / medianRent : 0;
  const layout = bathGap === 1 ? "1 extra bathroom" : bathGap === -1 ? "1 fewer bathroom"
    : sameBeds && !building ? (bathGap === 0 ? "Matching beds and baths" : "Matching bedrooms") : null;
  return [
    building ? "Same building" : distance != null && (distance < 0.1 ? "Within 100 m" : distance.toFixed(1) + " km away"),
    layout,
    rentalFactsLabel(comp, subject.floorAreaSqm),
    Math.abs(difference) >= 0.30 && Math.round(Math.abs(difference) * 100) + "% " +
      (difference < 0 ? "below" : "above") + " selected median",
  ].filter(Boolean).join(" · ");
}
