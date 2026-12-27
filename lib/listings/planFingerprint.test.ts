import { decode, encode } from "jpeg-js";
import { expect, it } from "vitest";
import { planFingerprint, samePlan } from "./planFingerprint";

function sheet(scale = 1, divider = 56) {
  const width = 128 * scale, height = 180 * scale;
  const data = new Uint8Array(width * height * 4).fill(255);
  function line(left: number, top: number, w: number, h: number) {
    for (let y = top * scale; y < (top + h) * scale; y++) {
      for (let x = left * scale; x < (left + w) * scale; x++) {
        const i = (y * width + x) * 4;
        data.fill(35, i, i + 3);
      }
    }
  }
  line(0, 153, 128, 12); // Same agency banner on different drawings
  for (const x of [20, 108]) line(x, 24, 2, 110);
  for (const y of [24, 73, 100, 132]) line(20, y, 90, 2);
  line(80, 74, 2, 58);
  line(divider, 25, 2, 48);
  return { width, height, data };
}

it("matches copies at different resolutions and JPEG qualities", () => {
  const a = planFingerprint(decode(encode(sheet(), 60).data));
  const b = planFingerprint(decode(encode(sheet(2), 95).data));
  expect(a).toBeDefined();
  expect(b).toBeDefined();
  expect(samePlan(a!, b!)).toBe(true);
  expect(samePlan(b!, a!)).toBe(true);
});

it("preserves a second sheet with the same branding and a different interior wall", () => {
  const a = planFingerprint(sheet(2))!;
  expect(samePlan(a, a)).toBe(true);
  expect(samePlan(a, planFingerprint(sheet(2, 58))!)).toBe(false);
});

it("keeps the annotated version of the same layout", () => {
  const annotated = sheet();
  const original = planFingerprint(annotated)!;
  for (let y = 16; y < 140; y++) {
    for (let x = 12; x < 116; x++) {
      if (x === 12 || x === 115 || y === 16 || y === 139 || x === 58 || y === 71) {
        annotated.data.set([255, 130, 130], (y * annotated.width + x) * 4);
      }
    }
  }
  expect(samePlan(original, planFingerprint(annotated)!)).toBe(false);
});

it("doesn't collapse blank or malformed sheets", () => {
  const sample = sheet();
  expect(planFingerprint({ ...sample, width: 50 })).toBeUndefined();
  expect(planFingerprint({ ...sample, data: new Uint8Array(0) })).toBeUndefined();
  sample.data.fill(255);
  expect(planFingerprint(sample)).toBeUndefined();
  expect(samePlan("", "")).toBe(false);
});
