/** Downsample once in the editor. No image data or detection results enter a report. */
export const SAMPLE_WIDTH = 480;
export const SAMPLE_HEIGHT = 320;
const WIDTH = SAMPLE_WIDTH / 4;
const HEIGHT = SAMPLE_HEIGHT / 4;
const AREA = WIDTH * HEIGHT;
const corners = ["bottom right", "bottom left", "top right", "top left"] as const;
export type Watermark = { corner: typeof corners[number]; trim: number };
export type PhotoSample = { edges: Uint8Array; signature: string };

// Look for light or dark lettering with the same edge directions at the same
// positions across different photos. Flat white walls alone are not evidence.
export function samplePhoto(rgba: Uint8ClampedArray): PhotoSample {
  const edges = new Uint8Array(4 * AREA);
  const stride = SAMPLE_WIDTH * 4;
  const offsets = [-8, 8, -2 * stride, 2 * stride];
  const light = (i: number) => (rgba[i] + 2 * rgba[i + 1] + rgba[i + 2]) / 4;
  let signature = "";
  for (let y = 20; y < SAMPLE_HEIGHT; y += 40) {
    for (let x = 20; x < SAMPLE_WIDTH; x += 40) {
      signature += String.fromCharCode(Math.round(light(y * stride + x * 4) / 16));
    }
  }
  corners.forEach((corner, c) => {
    const left = corner.endsWith("left");
    const top = corner.startsWith("top");
    for (let y = 2; y < HEIGHT; y++) {
      for (let x = 2; x < WIDTH; x++) {
        const i = (top ? y : SAMPLE_HEIGHT - 1 - y) * stride + (left ? x : SAMPLE_WIDTH - 1 - x) * 4;
        if (rgba[i + 3] < 240) continue;
        const bright = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) >= 210;
        if (!bright && Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) > 45) continue;
        const value = light(i);
        let mask = 0;
        for (let d = 0; d < 4; d++) {
          if ((light(i + offsets[d]) - value) * (bright ? -1 : 1) > 32) mask |= 1 << d;
        }
        edges[c * AREA + y * WIDTH + x] = bright ? mask : mask << 4;
      }
    }
  });
  return { signature, edges };
}

export function detectWatermarks(samples: Map<string, PhotoSample>) {
  const result = new Map<string, Watermark>();
  // The same image may appear both in a saved appraisal and in its source library.
  const unique = [...new Map([...samples.values()].map(s => [s.signature, s.edges])).values()];
  if (unique.length < 3) return result;
  const quorum = Math.max(3, Math.ceil(unique.length * 0.55));
  const votes = new Uint8Array(8);
  const strongest = new Map<string, number>();
  corners.forEach((corner, c) => {
    const pattern: { index: number; mask: number }[] = [];
    const rows = new Uint16Array(HEIGHT);
    for (let k = 0; k < AREA; k++) {
      const index = c * AREA + k;
      votes.fill(0);
      let mask = 0;
      for (const edges of unique) {
        const bits = edges[index];
        if (!bits) continue;
        for (let d = 0; d < 8; d++) {
          if ((bits & (1 << d)) && ++votes[d] === quorum) mask |= 1 << d;
        }
      }
      if (mask) {
        pattern.push({ index, mask });
        rows[Math.floor(k / WIDTH)]++;
      }
    }
    // Require detail across multiple rows, not a border or a single horizon.
    const occupied = Array.from(rows.keys()).filter(y => rows[y] >= 3);
    if (pattern.length < 65 || occupied.length < 8) return;
    const trim = Math.ceil((occupied[occupied.length - 1] + 1) * 100 / SAMPLE_HEIGHT) + 2;
    for (const [url, sample] of samples) {
      let matches = 0;
      for (const { index, mask } of pattern) if (sample.edges[index] & mask) matches++;
      if (matches >= pattern.length * 0.38 && matches > (strongest.get(url) ?? 0)) {
        result.set(url, { corner, trim });
        strongest.set(url, matches);
      }
    }
  });
  return result;
}
