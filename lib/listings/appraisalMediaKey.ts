import { normalizeReaImageUrl } from "@/lib/scraping/rea/normalizeReaImageUrl";
import { getMetaKeyForUrl } from "./listingImageMeta";

// Match public property assets only. The server constructs thumbnail requests
// from these IDs, never from the supplied origin, resize path or query string.
export function listingAsset(url: string) {
  const rea = url.match(/^https:\/\/i\d+\.au\.reastatic\.net\/(?:[^/?#]+\/)?([a-f0-9]{64})\/image\.(jpe?g|gif|png|webp)(?:[?#].*)?$/i);
  if (rea) return { source: "rea" as const, id: rea[1].toLowerCase(), extension: rea[2] };
  const domain = url.match(/^https:\/\/(?:rimh\d+\.domainstatic\.com\.au\/[\w=-]+\/fit-in\/\d+x\d+\/filters:[\w:(),-]+|bucket-api\.domain\.com\.au\/v1\/bucket\/image)\/((?:w\d+-h\d+-)?\d{6,12}_[\w-]{3,100})(?:\/\d+x\d+)?(?:[?#].*)?$/);
  if (domain) return { source: "domain" as const, id: domain[1] };
}

// Unknown endpoints may select the sheet using the query (or path case).
// The looser legacy photo key must not be used to discard a drawing.
export function appraisalMediaKey(url: string) {
  const asset = listingAsset(url);
  return asset ? asset.source + ":" + asset.id : url;
}

export function appraisalPhotoKey(url: string) {
  const key = appraisalMediaKey(url);
  return key === url ? getMetaKeyForUrl(normalizeReaImageUrl(url)) : key;
}
