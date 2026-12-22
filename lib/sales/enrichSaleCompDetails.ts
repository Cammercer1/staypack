import { sameProperty } from "@/lib/listings/propertyIdentity";
import { advertisedCondition, advertisedFloorArea, australianLocation } from "@/lib/rental/rentalPropertyFacts";
import {
  hasReaDataProviderConfig,
  scrapeReaListingUrls,
} from "@/lib/rea/client";
import type { ApifyReaListingRecord } from "@/lib/apify/types";
import type { SaleComp } from "@/lib/sales/types";
import { saleCompListingId } from "@/lib/sales-appraisal/saleCompIds";
import {
  resolveReaFloorAreaSqm,
  resolveReaLandAreaSqm,
  resolveReaSoldDate,
} from "@/lib/scraping/rea/parseReaPropertyFacts";

type ReaDetailRecord = ApifyReaListingRecord;

function parseCount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function recordPropertyType(record: ReaDetailRecord) {
  const raw = record as Record<string, unknown>;
  const value = raw.propertyType ?? raw.property_type ?? raw.house_type;
  return typeof value === "string" ? value.trim() || undefined : undefined;
}

function recordCarSpaces(record: ReaDetailRecord) {
  const raw = record as Record<string, unknown>;
  return parseCount(raw.carSpaces ?? raw.parking);
}

function listingNumber(value?: string) {
  if (!value) return undefined;
  const match = value.match(/(?:-|\/)(\d{6,})(?:\?.*)?$/);
  return match?.[1];
}

function recordUrl(record: ReaDetailRecord) {
  return record.url;
}

function recordListingNumber(record: ReaDetailRecord) {
  if ("listingId" in record && record.listingId) {
    return String(record.listingId);
  }
  return listingNumber(recordUrl(record));
}

function recordAddress(record: ReaDetailRecord) {
  const raw = record as Record<string, unknown>;
  const street =
    typeof raw.address === "string"
      ? raw.address
      : typeof raw.street_address === "string"
        ? raw.street_address
        : undefined;
  const suburb = typeof raw.suburb === "string" ? raw.suburb : undefined;
  return { property_address: street, suburb };
}

function isReaListingUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    return /(^|\.)realestate\.com\.au$/i.test(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function saleCompNeedsDetail(comp: SaleComp) {
  if (!isReaListingUrl(comp.listingUrl)) return false;
  if (!comp.propertyType?.trim() || comp.carSpaces == null) return true;
  if (comp.saleStatus === "sold" && !comp.soldDate?.trim()) return true;
  return !comp.floorAreaSqm || !comp.advertisedCondition;
}

function recordsForComp(records: ReaDetailRecord[], comp: SaleComp) {
  const compNumber = listingNumber(comp.listingUrl);
  const address = { property_address: comp.address, suburb: comp.suburb };
  return records.filter((record) => {
    const id = recordListingNumber(record);
    if (compNumber && id && id !== compNumber) return false;
    if (comp.bedrooms != null && record.bedrooms != null && comp.bedrooms !== record.bedrooms) return false;
    const detail = recordAddress(record);
    if (!detail.property_address) return Boolean(compNumber && id && !detail.suburb);
    return sameProperty(address, detail);
  });
}

export function mergeSaleCompDetailRecord(
  comp: SaleComp,
  record: ReaDetailRecord | undefined,
): SaleComp {
  if (!record) return comp;

  return {
    ...comp,
    soldDate:
      comp.saleStatus === "sold"
        ? resolveReaSoldDate(record) ?? comp.soldDate
        : undefined,
    landAreaSqm: resolveReaLandAreaSqm(record) ?? comp.landAreaSqm,
    ...(australianLocation(comp) ?? australianLocation(record)),
    advertisedCondition: advertisedCondition(record) ?? comp.advertisedCondition,
    floorAreaSqm: resolveReaFloorAreaSqm(record) ?? advertisedFloorArea(record) ?? comp.floorAreaSqm,
    carSpaces: recordCarSpaces(record) ?? comp.carSpaces,
    propertyType: recordPropertyType(record) ?? comp.propertyType,
  };
}

async function fetchDetailRecords(urls: string[]): Promise<ReaDetailRecord[]> {
  if (!hasReaDataProviderConfig()) return [];
  return (await scrapeReaListingUrls(urls)).records;
}

/** Bounded detail-page pass for the featured sales comparables only. */
export async function enrichSelectedSaleCompDetails(
  comps: SaleComp[],
  selectedCompListingIds: string[],
): Promise<SaleComp[]> {
  const selectedIds = new Set(selectedCompListingIds);
  const selected = comps.filter((comp, index) =>
    selectedIds.has(saleCompListingId(comp, index)),
  );
  const urls = [
    ...new Set(
      selected
        .filter(saleCompNeedsDetail)
        .map((comp) => comp.listingUrl?.trim())
        .filter(isReaListingUrl),
    ),
  ];

  if (urls.length === 0) return comps;

  const records = await fetchDetailRecords(urls);
  if (records.length === 0) return comps;

  return comps.map((comp, index) => {
    if (!selectedIds.has(saleCompListingId(comp, index))) return comp;
    const matchingRecords = recordsForComp(records, comp);
    return matchingRecords.reduce(mergeSaleCompDetailRecord, comp);
  });
}
