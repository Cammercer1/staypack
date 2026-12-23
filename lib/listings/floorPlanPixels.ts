/** A small RGBA thumbnail, never the full-resolution source. */
type Thumbnail = { width: number; height: number; data: Uint8Array };

// Count separate lines of dark ink against a lighter background. A run has
// to be straight and uninterrupted, with a contrasting edge along its length.
function wallLines(light: Uint8Array, rows: number, columns: number, across: number, step: number) {
  let lines = 0;
  let previous = -2;
  const minLength = Math.ceil(columns * 0.05);
  for (let row = 3; row < rows - 3; row++) {
    let run = 0;
    for (let col = 0; col < columns; col++) {
      const i = row * across + col * step;
      const edge = Math.max(light[i - 3 * across], light[i + 3 * across]);
      run = light[i] < 150 && edge - light[i] > 65 ? run + 1 : 0;
      if (run >= minLength) {
        if (row > previous + 1) lines++;
        previous = row;
        break;
      }
    }
  }
  return lines;
}

/** Require both paper and linework. A bright room, portrait orientation,
 * a white border or a position at the end of a gallery is insufficient. */
export function looksLikeFloorPlan({ data, width, height }: Thumbnail) {
  const pixels = width * height;
  if (width < 100 || height < 100 || data.length !== pixels * 4) return false;
  const light = new Uint8Array(pixels);
  const tones = new Uint32Array(256);
  const border = new Uint32Array(256);
  let margin = 0;
  let ink = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const value = (r + 2 * g + b) >> 2;
      light[p] = value;
      if (value < 125) ink++;
      const outer = x < width * 0.08 || x >= width * 0.92 || y < height * 0.08 || y >= height * 0.92;
      if (outer) margin++;
      if (value < 220 || Math.max(r, g, b) - Math.min(r, g, b) > 42) continue;
      tones[value]++;
      if (outer) border[value]++;
    }
  }
  if (ink < pixels * 0.004 || ink > pixels * 0.38) return false;
  // Include off-white paper and a little compression noise.
  const peak = border.indexOf(Math.max(...border));
  let paper = 0, rim = 0;
  for (let tone = Math.max(0, peak - 6); tone <= Math.min(255, peak + 6); tone++) {
    paper += tones[tone];
    rim += border[tone];
  }
  if (peak < 230 || paper < pixels * 0.34 || rim < margin * 0.36) return false;
  // A blown-out window or white wall usually still contains tonal gradients.
  // Drawings have a large expanse of nearly identical paper between strokes.
  const solid = tones[peak] + tones[peak - 1] + (tones[peak + 1] ?? 0);
  if (solid < pixels * 0.23) return false;
  const horizontal = wallLines(light, height, width, width, 1);
  const vertical = wallLines(light, width, height, 1, width);
  return horizontal >= 2 && vertical >= 2 && horizontal + vertical >= 7;
}
