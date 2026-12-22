export type RentalComp = {
  usMatch?: import("@/lib/us-property/comparableTypes").UsComparableMatch;
  floorAreaSqm?: number;
  advertisedCondition?: "new" | "renovated" | "original" | "updated" | "well maintained";
  latitude?: number;
  longitude?: number;
  /** Age of the last advert update at discovery, so saved ordering is stable. */
  updateAgeDays?: number;
  address: string;
  suburb?: string;
  weeklyRent: number;
  bedrooms?: number;
  bathrooms?: number;
  carSpaces?: number;
  propertyType?: string;
  imageUrl?: string;
  listingUrl?: string;
};

export type RentalAppraisalSource =
  /** @deprecated Historical persisted reports only. */
  | "rea_discover"
  | "apify_rea"
  | "rapidapi_rea";

export type SuburbRentFloorSource =
  /** @deprecated Historical persisted reports only; no longer produced. */
  | "domain_bed_median"
  | "rea_bed_median"
  | "propradar_house_median";

export type RentalAppraisalMeta = {
  weeklyMin?: number;
  weeklyMax?: number;
  weeklyMidpoint?: number;
  source?: RentalAppraisalSource;
  compCount?: number;
  searchUrl?: string;
  premiumTier?: boolean;
  premiumReasons?: string[];
  rentFloorWeekly?: number;
  rentFloorSource?: SuburbRentFloorSource;
};
