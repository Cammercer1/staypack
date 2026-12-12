import type { CollateralListingSlice } from "../templates/types";

export const socialDesigns = [
  "cover",
  "gallery",
  "editorial",
  "panel",
] as const;
export type SocialDesign = (typeof socialDesigns)[number];

// Keep custom copy intact. Only give the locality its own line when it is
// actually in the supplied address, never append scraped fields to a headline.
export function artworkAddress(
  text: string,
  listing: Pick<CollateralListingSlice, "address" | "suburb">,
) {
  const title = text.trim() || listing.address.trim();
  const single = { headline: title, street: "" };
  if (title !== listing.address.trim()) return single;
  const suburb = listing.suburb?.trim();
  if (suburb) {
    const start = title.toLowerCase().lastIndexOf(suburb.toLowerCase());
    if (start > 0 && /[,\s]/.test(title[start - 1])) {
      const rest = title.slice(start + suburb.length);
      if (!rest || /^[,\s]+(?:[A-Z]{2,3}\s*)?\d{4,5}$/i.test(rest)) {
        const street = title.slice(0, start).replace(/[,\s]+$/, "");
        if (street) return { headline: title.slice(start), street };
      }
    }
  }
  const parts = title.split(/,\s*/);
  if (parts.length === 2 && /\d/.test(parts[0]) && /^\p{L}/u.test(parts[1])) {
    return { headline: parts[1], street: parts[0] };
  }
  return single;
}

// These stops are shared by the live CSS artwork and the PNG painter. A hint
// of the agency hue in the shadows keeps even a bright brand legible on white.
export function photoShade(primary: string, editorial: boolean) {
  const tint = [1, 3, 5].map((i) =>
    Math.round(parseInt(primary.slice(i, i + 2), 16) * 0.12 + 6),
  );
  const stops = editorial
    ? [
        [0, 0.52],
        [0.29, 0.44],
        [0.55, 0.61],
        [0.75, 0.57],
        [1, 0.35],
      ]
    : [
        [0, 0],
        [0.16, 0.11],
        [0.43, 0.57],
        [1, 0.91],
      ];
  return stops.map(([offset, opacity]) => ({
    offset,
    colour: "rgba(" + tint.join(",") + "," + opacity + ")",
  }));
}
