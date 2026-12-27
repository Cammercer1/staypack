import { marketForCountry } from "@/lib/property-market";
import { normaliseUsStreet } from "@/lib/us-property/normalise";
import type { ExistingProperty } from "./propertyLookupTypes";

type Address = Partial<Omit<ExistingProperty, "id">>;
const suffixes: Record<string, string> = {
  street: "st",
  road: "rd",
  avenue: "ave",
  parade: "pde",
  crescent: "cres",
  drive: "dr",
  court: "ct",
  place: "pl",
  lane: "ln",
  circuit: "cct",
  close: "cl",
};

/** Attach an explicit unit immediately before or after a numbered Australian
 * street. Keep the locality and never infer a unit from bare comma segments. */
export function normalizeAuUnitAddress(input: string) {
  const address = input.trim();
  if (/[\r\n]/.test(address)) return address;
  return address
    .replace(/^(?:unit|apartment|apt|flat)\.?\s+([a-z]?\d+[a-z]?)\s*,\s*(?=\d+[a-z]?(?:\s*[-‐‑‒–—−]\s*\d+[a-z]?)?\s+\p{L})/iu, "$1/")
    .replace(/^(\d+[a-z]?(?:\s*[-‐‑‒–—−]\s*\d+[a-z]?)?\s+\p{L}[^,/]*?),\s*(?:unit|apartment|apt|flat)\.?\s+([a-z]?\d+[a-z]?)\s*(?=,|$)/iu, "$2/$1");
}

/** Build a literal Postgres search pattern, allowing the usual address punctuation and street suffixes. */
export function propertyAddressSearchPattern(query: string) {
  const address = query.trim().toLowerCase()
    .replace(/^(?:unit|apartment|apt)\.?\s+(\d+[a-z]?)(?:\s*[,/]\s*|\s+(?=\d)|$)/, "$1/")
    .replace(/\s*([/‐‑‒–—−-])\s*/g, "$1");
  const tokens = address.match(/[\p{L}\p{N}]+\.?|[,\s]+|[^\p{L}\p{N},\s]/gu) ?? [];
  const parts = tokens.map(token => {
    if (token === "/") return "\\s*[/,]\\s*";
    if (/^[‐‑‒–—−-]$/.test(token)) return "\\s*[-‐‑‒–—−]\\s*";
    if (/^[,\s]+$/.test(token)) return "[,\\s]+";
    const word = token.replace(/\.$/, "");
    const suffix = Object.entries(suffixes).find(([name, short]) => word === name || word === short);
    if (suffix) return `(${suffix.join("|")})\\.?(?=$|\\W)`;
    return token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  // A complete unit number must not match the tail of another unit, e.g. 16/ vs 116/.
  return (/^\d/.test(address) ? "(^|\\W)" : "") + parts.join("");
}
function normalize(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim();
}
export function propertyIdentity(input: Address) {
  if (marketForCountry(input.country).country === "US") return { address: normaliseUsStreet(input.property_address ?? ""), suburb: normalize(input.suburb), state: normalize(input.state), postcode: normalize(input.postcode).slice(0,5) };
  let address = normalize(normalizeAuUnitAddress(input.property_address ?? "")).replace(
    /^(?:unit|apartment|apt|flat)\s+(?=[a-z]?\d+[a-z]?\s*\/)/,
    "",
  );
  const full = address;
  // Unparsed or conflicting units must not collapse to the building or a unit alone.
  if (!/(?:^|,\s*)(?:unit|apartment|apt|flat)\b/.test(address)) address = address.split(",")[0].trim();
  // Also accept a full address entered without commas, keeping unit/range intact.
  const suburb = normalize(input.suburb);
  if (suburb && address.endsWith(suburb))
    address = address.slice(0, -suburb.length).trim();
  address = address.replace(
    /\s+(?:nsw|vic|qld|sa|wa|tas|nt|act)(?:\s+\d{4})?(?:\s+australia)?$/,
    "",
  );
  if (suburb && address.endsWith(suburb))
    address = address.slice(0, -suburb.length).trim();
  address = address
    .replace(/\s*([/-])\s*/g, "$1")
    .replace(
      /\b(street|road|avenue|parade|crescent|drive|court|place|lane|circuit|close)\b/g,
      (word) => suffixes[word],
    );
  const state =
    normalize(input.state) ||
    full.match(/\b(nsw|vic|qld|sa|wa|tas|nt|act)\b/)?.[1] ||
    "";
  const postcode =
    normalize(input.postcode) ||
    full.match(/\b\d{4}\b(?=\s*(?:australia)?$)/)?.[0] ||
    "";
  return { address, suburb, state, postcode };
}
export function sameProperty(left: Address, right: Address) {
  if (marketForCountry(left.country).country !== marketForCountry(right.country).country) return false;
  // Use known locality to strip a full display address on either side.
  const a = propertyIdentity({ ...left, suburb: left.suburb || right.suburb });
  const b = propertyIdentity({ ...right, suburb: right.suburb || left.suburb });
  if (!a.address || a.address !== b.address) return false;
  if (a.state && b.state && a.state !== b.state) return false;
  if (a.postcode && b.postcode && a.postcode !== b.postcode) return false;
  if (a.suburb && b.suburb && a.suburb !== b.suburb) return false;
  return Boolean((a.postcode && b.postcode) || (a.suburb && b.suburb));
}
