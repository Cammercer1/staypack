import { expect, it } from "vitest";
import { detectWatermarks, samplePhoto, SAMPLE_HEIGHT, SAMPLE_WIDTH } from "./photoWatermarks";

function sample(background: number, logo?: number, top = false, left = false) {
  const pixels = new Uint8ClampedArray(SAMPLE_WIDTH * SAMPLE_HEIGHT * 4);
  for (let y = 0; y < SAMPLE_HEIGHT; y++) {
    for (let x = 0; x < SAMPLE_WIDTH; x++) {
      const row = top ? y : SAMPLE_HEIGHT - y - 1;
      const col = left ? x : SAMPLE_WIDTH - x - 1;
      // A synthetic two-line wordmark with gaps between the glyphs.
      const marked = col >= 14 && col < 90 && col % 7 < 3 && row >= 10 && row < 47 && row % 20 < 12;
      const value = marked && logo !== undefined ? logo : background;
      const i = (y * SAMPLE_WIDTH + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  return samplePhoto(pixels);
}

it.each([
  [255, false, false, "bottom right"], [0, true, true, "top left"],
  [255, false, true, "bottom left"], [0, true, false, "top right"],
] as const)("locates a repeated corner mark (%i, %s, %s) and skips unrelated photos", (logo, top, left, corner) => {
  const photos = new Map([70, 100, 130, 160, 190].map(value => [String(value), sample(value, logo, top, left)]));
  photos.set("clean", sample(110));
  photos.set("other corner", sample(125, logo, !top, left));
  const result = detectWatermarks(photos);
  expect([...result.keys()]).toEqual(["70", "100", "130", "160", "190"]);
  expect(result.get("70")).toEqual({ corner, trim: 17 });
});

it("requires at least three distinct views and ignores flat light or dark backgrounds", () => {
  const marked = sample(70, 255);
  expect(detectWatermarks(new Map([["one", marked], ["copy", marked], ["second", sample(130, 255)]])).size).toBe(0);
  expect(detectWatermarks(new Map([0, 22, 145, 225, 255].map(value => [String(value), sample(value)]))).size).toBe(0);
});
