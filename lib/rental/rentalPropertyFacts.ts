import type { RentalComp } from "@/lib/rental/types";

type PropertyCopy = { title?: string; description?: string };

function copy(listing: PropertyCopy) {
  return [listing.title, listing.description].filter(Boolean).join(". ")
    .replace(/<br\s*\/?>|<\/(?:p|li)>|\r?\n/gi, ". ")
    .replace(/<[^>]*>|&nbsp;/gi, " ").replace(/&sup2;|&#178;/gi, "²")
    .replace(/[‐‑–—]/g, "-").replace(/\s+/g, " ").trim();
}

// Advertised claims about a dwelling, never an inspection or a room-specific upgrade.
const dwelling = "(?:home|house|residence|townhouse|unit|apartment|villa|duplex|cottage|property|studio)";
const modifier = "(?:(?:[a-z0-9]+[- ](?:bedroom|bed|storey|level)|family|modern|luxury|spacious|coastal|contemporary|brick|executive|freestanding) ){0,3}";
function wholeHome(claim: string) {
  return new RegExp("\\b(?:" + claim + ") " + modifier + dwelling + "\\b|\\b" + dwelling +
    " (?:is |was |has been |has just been |has recently been |presents as )?(?:(?:fully|beautifully|recently|completely|newly|tastefully) )?(?:" +
    claim + ")\\b", "i");
}
const newHome = wholeHome("brand[- ]new|newly built|newly constructed|never lived in");
const renovated = wholeHome("renovated|refurbished|remodelled");
const updated = wholeHome("updated|modernised|modernized");
const maintained = wholeHome("well[- ]maintained|meticulously maintained|immaculately maintained");
const original = wholeHome("unrenovated|un-renovated");
const part = /\b(?:kitchens?|bathrooms?|ensuites?|floors?|flooring|carpets?|garages?|lounge|laundry|balcon(?:y|ies)|interiors?|paint|gardens?|roof|pool|common areas?)\b/i;

export function advertisedCondition(listing: PropertyCopy): RentalComp["advertisedCondition"] {
  const claims = new Set<RentalComp["advertisedCondition"]>();
  for (const sentence of copy(listing).split(/[.!?;]/)) {
    if (/\b(?:not|never (?!lived in)|potential|proposed|plans?|opportunity|could|would|subject to|partly|partially|off[- ]the[- ]plan|to be built|under construction|once completed|will be|neighbouring)\b/i.test(sentence)) continue;
    if (newHome.test(sentence) || (!part.test(sentence) && /\b(?:brand[- ]new build|never (?:been )?lived in)\b/i.test(sentence))) claims.add("new");
    if (renovated.test(sentence) || (!part.test(sentence) &&
        /\b(?:renovated throughout|(?:complete|full|extensive) renovation (?:of (?:the |this )?(?:home|house|apartment)|completed)|has undergone a (?:complete|full) renovation)\b/i.test(sentence))) claims.add("renovated");
    if (updated.test(sentence) || (!part.test(sentence) && /\bupdated throughout\b/i.test(sentence))) claims.add("updated");
    if (maintained.test(sentence)) claims.add("well maintained");
    if (original.test(sentence) || (!part.test(sentence) &&
        /\b(?:in (?:its )?original condition|in need of renovation)\b/i.test(sentence))) claims.add("original");
  }
  if (claims.size > 1) claims.delete("well maintained");
  if (claims.has("renovated")) claims.delete("updated");
  return claims.size === 1 ? [...claims][0] : undefined;
}

export function advertisedFloorArea(listing: PropertyCopy) {
  const text = copy(listing).replace(/²/g, "2");
  const area = /([1-9]\d{1,3}(?:\.\d+)?)\s*(?:sq\.?\s*m(?:etres?)?|m2|square met(?:res|ers))\b/i.source;
  const label = /(?:internal (?:floor |living )?(?:area|space|size)|(?:internal |indoor )?floor area|internal living|internal space|internally|interior area|internal)\b/i.source;
  const approx = /(?:(?:approximately|approx\.?|circa|~)\s*)?/.source;
  const matches = text.matchAll(new RegExp(
    "\\b" + label + "\\s*(?:of|is|:|-)?\\s*" + approx + area +
    "|(?<![\\d.,-])" + area + "\\s+(?:of )?" + label, "gi",
  ));
  const sizes = new Set<number>();
  for (const match of matches) {
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + match[0].length);
    if (/\b(?:garage|balcony|courtyard|basement|outdoor|garden|shed|proposed|gross|strata|land|lot|external|parking|combined|maximum)\s*$/i.test(before) ||
        /(?:\d\s*(?:-|to)\s*)$/i.test(before) ||
        /^\s*(?:including|incl\.?|includes|incorporating|of land|of balcony|garage|balcony|parking|storage|courtyard)\b/i.test(after)) continue;
    sizes.add(Number(match[1] ?? match[2]));
  }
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
