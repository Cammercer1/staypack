import type { LookupMedia } from "./propertyLookupTypes";
import { appraisalMediaKey } from "./appraisalMediaKey";

export function photoDate(date?: string) {
  const timestamp = date ? Date.parse(date) : NaN;
  return Number.isFinite(timestamp)
    ? new Date(timestamp).toLocaleDateString("en-AU", {
        day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
      })
    : "Date unknown";
}

/** Prefer a current listing, then the newest date. Tied or undated
 * drawings may be additional sheets, not older versions. */
export function orderedFloorPlans(media: LookupMedia[]) {
  return media.filter(item => item.role === "floor_plan" && !item.duplicatePlan).sort((a, b) =>
    Number(b.current) - Number(a.current) || (b.date ?? "").localeCompare(a.date ?? ""),
  );
}

export function groupFloorPlans(media: LookupMedia[] = []) {
  const seen = new Set<string>();
  const plans = orderedFloorPlans(media).filter(item => {
    const key = appraisalMediaKey(item.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const [first, ...remaining] = plans;
  const allOlder = remaining.every(item => !item.current && item.date &&
    (first.current || (first.date && item.date < first.date)));
  return { first, remaining, allOlder };
}

/** Keep the preview, count and bulk selection on the same campaign. */
export function groupListingPhotos(media: LookupMedia[] = []) {
  const unique = new Map<string, LookupMedia>();
  for (const item of media) {
    if (item.role !== "photo") continue;
    const previous = unique.get(item.url);
    if (!previous || (item.current && !previous.current) ||
        (item.current === previous.current && (item.date ?? "") > (previous.date ?? ""))) {
      unique.set(item.url, item);
    }
  }
  const photos = [...unique.values()];
  const historical = photos.length > 0 && !photos.some(item => item.current);
  const date = historical ? photos.map(item => item.date ?? "").sort().at(-1) : undefined;
  const latest: LookupMedia[] = [];
  const older: LookupMedia[] = [];
  for (const item of photos) {
    const preferred = historical ? (item.date ?? "") === date : item.current;
    (preferred ? latest : older).push(item);
  }
  const month = date && Number.isFinite(Date.parse(date))
    ? new Date(date).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" })
    : "";
  const sale = latest[0]?.fromSale;
  const name = sale ? "image" : "photo";
  const countLabel = latest.length + " " + name + (latest.length === 1 ? "" : "s") + " available";
  const detail = [
    sale && month ? month + " sale" : month,
    older.length ? older.length + (older.length === 1 ? " older photo" : " older photos") : "",
  ].filter(Boolean).join(" · ");
  return { latest, older, date, historical, countLabel, detail };
}
