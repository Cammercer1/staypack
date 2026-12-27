import { decode, encode } from "jpeg-js";
import { expect, it } from "vitest";
import { looksLikePromotionalGraphic } from "./promotionalGraphic";

function thumbnail(style: "card" | "plan" | "photo" | "logo" | "blinds", dark = false) {
  const width = 320, height = 240;
  const data = new Uint8Array(width * height * 4);
  const green = [31, 78, 66], white = [252, 252, 252];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const text = y > 30 && y < 210 && y % 36 < 9 && x > 45 && x < 280 &&
        x % 45 < 35 && (x % 6 < 2 || y % 9 === 3);
      const walls = style === "plan" && x >= 32 && x < 290 && y >= 20 && y < 218 &&
        (x % 64 < 3 || y % 49 < 3);
      const slats = style === "blinds" && y % 12 < 3;
      const logo = y > 202 && y < 222 && x > 100 && x < 220 && x % 10 < 5;
      const border = x < 8 || x > 311 || y < 9 || y > 206;
      const ink = style === "logo" ? logo : walls || slats || text || border;
      const gradient = [110 + x % 120, 130 + y / 3, 190];
      const background = style === "photo" ? gradient : dark ? green : white;
      const foreground = dark ? white : green;
      data.set(ink ? foreground : background, (y * width + x) * 4);
      data[(y * width + x) * 4 + 3] = 255;
    }
  }
  return decode(encode({ data, width, height }, 75).data, { useTArray: true });
}

it("recognises repeated lines of advertising copy on light and dark JPEG cards", () => {
  expect(looksLikePromotionalGraphic(thumbnail("card"))).toBe(true);
  expect(looksLikePromotionalGraphic(thumbnail("card", true))).toBe(true);
});

it.each(["plan", "photo", "logo", "blinds"] as const)("retains a %s even with branding or text", style => {
  expect(looksLikePromotionalGraphic(thumbnail(style))).toBe(false);
});

it("retains unrecognisable thumbnails", () => {
  expect(looksLikePromotionalGraphic({ width: 200, height: 150, data: new Uint8Array(0) })).toBe(false);
});
