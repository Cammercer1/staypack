type Thumbnail = { width: number; height: number; data: Uint8Array };

/** Look for a typeset card with a uniform background and several separated
 * rows of short strokes. A logo or a caption on a photo is insufficient. */
export function looksLikePromotionalGraphic({ width, height, data }: Thumbnail) {
  const pixels = width * height;
  if (width < 100 || height < 100 || data.length !== pixels * 4) return false;
  const tones = new Uint32Array(256);
  const light = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    light[p] = (data[i] + 2 * data[i + 1] + data[i + 2]) >> 2;
    tones[light[p]]++;
  }

  // Allow for a little compression noise around the dominant paper colour.
  const paper = tones.indexOf(Math.max(...tones));
  let flat = 0;
  for (let v = Math.max(0, paper - 6); v <= Math.min(255, paper + 6); v++) flat += tones[v];
  if (flat < pixels * 0.5) return false;

  const columns = new Uint16Array(width);
  let lines = 0, textRows = 0, gap = 0;
  let bars = 0, inBar = false;
  // Ignore outside borders and the usual agency footer.
  for (let y = Math.floor(height * 0.05); y < height * 0.9; y++) {
    let run = 0, strokes = 0, ink = 0;
    for (let x = Math.floor(width * 0.05); x < width * 0.95; x++) {
      if (Math.abs(light[y * width + x] - paper) > 70) {
        ink++;
        run++;
        columns[x]++;
        // Long interior strokes can be the walls of a floor plan.
        if (columns[x] > height * 0.12) return false;
      } else {
        if (run > 0 && run < width * 0.035) strokes++;
        run = 0;
        columns[x] = 0;
      }
    }
    // Repeated solid stripes can be shutters or blinds.
    if (ink > width * 0.8 && !inBar) bars++;
    inBar = ink > width * 0.8;
    // Require two rows of glyph-like marks per line and clear space between lines.
    if (ink < width * 0.02) {
      gap++;
      if (gap >= 2) textRows = 0;
    } else {
      gap = 0;
      if (strokes >= Math.max(5, width * 0.025)) {
        textRows++;
        if (textRows === 2) lines++;
      }
    }
  }
  return lines >= 3 && bars <= 3;
}
