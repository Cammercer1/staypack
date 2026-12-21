import type { RentalComp } from "@/lib/rental/types";

type PropertyCopy = { title?: string; description?: string };

function copy(listing: PropertyCopy) {
  return [listing.title, listing.description].filter(Boolean).join(". ")
    .replace(/<[^>]*>|&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

// Only whole-home claims. A new kitchen, original floors or a proposed renovation
// say little about the overall condition of a rental.
export function advertisedCondition(listing: PropertyCopy): RentalComp["advertisedCondition"] {
  const claims = new Set<RentalComp["advertisedCondition"]>();
  for (const sentence of copy(listing).split(/[.!?;\n]/)) {
    if (/\b(?:not|never|potential|proposed|plans?|opportunity|could|would|subject to)\b/i.test(sentence)) continue;
    if (/\b(?:brand[- ]new|newly built|newly constructed) (?:\w+[- ]bedroom )?(?:home|house|residence|townhouse|unit|apartment|villa|build)\b/i.test(sentence)) claims.add("new");
    if (/\brenovated throughout\b|\b(?:fully |newly |recently |completely |beautifully )?renovated (?:\w+[- ]bedroom )?(?:home|house|residence|townhouse|unit|apartment|villa)\b/i.test(sentence)) claims.add("renovated");
    if (/\b(?:in (?:its )?original condition|unrenovated (?:home|house|apartment|unit)|in need of renovation)\b/i.test(sentence) &&
        !/\b(?:kitchen|bathrooms?|flooring|carpet|garage|laundry)\b/i.test(sentence)) claims.add("original");
  }
  return claims.size === 1 ? [...claims][0] : undefined;
}

export function advertisedFloorArea(listing: PropertyCopy) {
  const text = copy(listing).replace(/²/g, "2");
  const area = /([1-9]\d{1,3}(?:\.\d+)?)\s*(?:sq\s*m|m2|square met(?:res|ers))\b/i.source;
  const label = /(?:internal (?:floor |living )?(?:area|space|size)|floor area|internal living)\b/i.source;
  const matches = [...text.matchAll(new RegExp(
    "\\b" + label + "\\s*(?:of|is|:|-)?\\s*" + area + "|(?<![\\d.,])" + area + "\\s+(?:of )?" + label, "gi",
  ))];
  const sizes = new Set(matches.map(match => Number(match[1] ?? match[2])));
  return sizes.size === 1 ? [...sizes][0] : undefined;
}

// Never combine one source's latitude with another's longitude or use a placeholder pin.
export function australianLocation(value?: { latitude?: number; longitude?: number }) {
  const { latitude, longitude } = value ?? {};
  if (typeof latitude === "number" && typeof longitude === "number" &&
      latitude >= -45 && latitude <= -9 && longitude >= 112 && longitude <= 154) {
    return { latitude, longitude };
  }
}
