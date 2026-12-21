import { saleCompListingId } from "@/lib/sales-appraisal/saleCompIds";
import {
  filterSaleCompsForSubjectType,
  rankSaleCompsForSubject,
  resolveSaleSubjectPropertyType,
} from "@/lib/sales/rankSaleCompsForSubject";
import { filterRecentSaleComps } from "@/lib/sales/saleCompFreshness";
import type { SaleComp } from "@/lib/sales/types";
import type { ParsedListing } from "@/lib/types";
import { marketForCountry } from "@/lib/property-market";
import { orderUsComparablePool } from "@/lib/us-property/comparablePresentation";

/** Page 2 comparable grid (2×3). */
export const MAX_SALES_APPRAISAL_FEATURED_COMPS = 6;

function saleCompPool(parsed: ParsedListing): SaleComp[] {
  return (parsed.salesComps ?? []) as SaleComp[];
}

export function hasSalesAppraisalSelectedComps(
  parsed: ParsedListing | null | undefined,
): boolean {
  const ids = parsed?.salesAppraisal?.selectedCompListingIds;
  return Boolean(ids && ids.length > 0);
}

export function buildSaleCompIdLookup(parsed: ParsedListing) {
  const fullPool = saleCompPool(parsed);
  const ordered = orderSalesAppraisalCompPool(parsed);
  const map = new Map<string, SaleComp>();

  const register = (comp: SaleComp, index: number) => {
    map.set(saleCompListingId(comp, index), comp);
    const url = comp.listingUrl?.trim();
    if (url) {
      map.set(url, comp);
    }
  };

  fullPool.forEach((comp, index) => register(comp, index));
  ordered.forEach((comp, index) => register(comp, index));

  return map;
}

export function defaultSelectedSaleCompListingIds(
  parsed: ParsedListing,
): string[] {
  if (parsed.salesAppraisal?.assessment) return parsed.salesAppraisal.assessment.suggestedIds;
  const ordered = orderSalesAppraisalCompPool(parsed);
  return ordered
    .slice(0, MAX_SALES_APPRAISAL_FEATURED_COMPS)
    .map((comp, index) => saleCompListingId(comp, index));
}

export function orderSalesAppraisalCompPool(parsed: ParsedListing): SaleComp[] {
  const pool = saleCompPool(parsed);
  const subjectPropertyType = resolveSaleSubjectPropertyType(parsed);
  const eligible = filterRecentSaleComps(
    filterSaleCompsForSubjectType(pool, subjectPropertyType),
  );
  if (marketForCountry(parsed.country).country === "US" && eligible.some((comp) => comp.usMatch)) return orderUsComparablePool(eligible);
  return rankSaleCompsForSubject(eligible, {
    suburb: parsed.suburb,
    bedrooms: parsed.bedrooms ?? undefined,
    bathrooms: parsed.bathrooms ?? undefined,
    carSpaces: parsed.carSpaces ?? undefined,
    floorAreaSqm: parsed.floorAreaSqm ?? parsed.domainAvm?.floorAreaSqm,
    subjectAddress: parsed.address,
    targetPrice:
      parsed.domainAvm?.valuation?.confidence === "high" ||
      parsed.domainAvm?.valuation?.confidence === "medium"
        ? parsed.domainAvm.valuation.midPrice
        : undefined,
    subjectPropertyType,
  });
}

export function resolveSelectedSaleComps(parsed: ParsedListing): SaleComp[] {
  const pool = orderSalesAppraisalCompPool(parsed);
  const selectedIds = parsed.salesAppraisal?.selectedCompListingIds;

  if (!selectedIds?.length) {
    return parsed.salesAppraisal?.assessment ? [] : pool.slice(0, MAX_SALES_APPRAISAL_FEATURED_COMPS);
  }

  const byId = buildSaleCompIdLookup(parsed);
  const eligible = new Set(pool);
  const seen = new Set<SaleComp>();
  const ordered = selectedIds
    .map((id) => byId.get(id))
    .filter((comp): comp is NonNullable<typeof comp> => {
      if (!comp || !eligible.has(comp) || seen.has(comp)) {
        return false;
      }
      seen.add(comp);
      return true;
    })
    .slice(0, MAX_SALES_APPRAISAL_FEATURED_COMPS);

  return ordered.length > 0 || parsed.salesAppraisal?.assessment
    ? ordered
    : pool.slice(0, MAX_SALES_APPRAISAL_FEATURED_COMPS);
}

export function applySalesAppraisalPriceOverrides(
  parsed: ParsedListing,
  overrides: {
    priceMin?: number | null;
    priceMax?: number | null;
    priceMidpoint?: number | null;
  },
): ParsedListing {
  const appraisal = parsed.salesAppraisal ?? {};
  return {
    ...parsed,
    salesAppraisal: {
      ...appraisal,
      priceMin: overrides.priceMin ?? appraisal.priceMin,
      priceMax: overrides.priceMax ?? appraisal.priceMax,
      priceMidpoint: overrides.priceMidpoint ?? appraisal.priceMidpoint,
    },
  };
}

export function applySalesAppraisalAgentReviewConfirmation(
  parsed: ParsedListing,
  confirmed: boolean,
): ParsedListing {
  const review = parsed.salesAppraisal?.agencyGuideReview;
  if (!review) {
    return parsed;
  }

  return {
    ...parsed,
    salesAppraisal: {
      ...parsed.salesAppraisal,
      agencyGuideReview: {
        ...review,
        confirmed,
      },
    },
  };
}

export function applySalesAppraisalCompSelection(
  parsed: ParsedListing,
  selectedCompListingIds: string[],
): ParsedListing {
  const unique = [
    ...new Set(
      selectedCompListingIds
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ].slice(0, MAX_SALES_APPRAISAL_FEATURED_COMPS);

  return {
    ...parsed,
    salesAppraisal: {
      ...parsed.salesAppraisal,
      selectedCompListingIds: unique,
      compCount:
        orderSalesAppraisalCompPool(parsed).length ||
        parsed.salesAppraisal?.compCount,
      featuredCompCount: unique.length,
    },
  };
}
