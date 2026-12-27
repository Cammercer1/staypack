type Thumbnail = { width: number; height: number; data: Uint8Array };

const side = 20;
const levels = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Compare drawings already identified as plans. Distribute ink over adjacent
 * cells so a wall moving one pixel on resize doesn't jump to another cell. */
export function planFingerprint({ width, height, data }: Thumbnail): string | undefined {
  if (width < 100 || height < 100 || data.length !== width * height * 4) return;
  const cells = new Float32Array(side * side);
  const dx = (side - 1) / width, dy = (side - 1) / height;
  for (let y = 0; y < height; y++) {
    const row = (y + 0.5) * dy;
    const top = Math.floor(row), fy = row - top;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // The darkest channel picks up coloured annotations such as zone boundaries.
      const ink = 235 - Math.min(data[i], data[i + 1], data[i + 2]);
      if (ink <= 0) continue;
      const column = (x + 0.5) * dx;
      const left = Math.floor(column), fx = column - left;
      const cell = top * side + left;
      cells[cell] += ink * (1 - fx) * (1 - fy);
      cells[cell + 1] += ink * fx * (1 - fy);
      cells[cell + side] += ink * (1 - fx) * fy;
      cells[cell + side + 1] += ink * fx * fy;
    }
  }

  // Cap heavy fills so a shared banner can't outweigh differences in the rooms.
  let result = Math.round(1000 * width / (width + height)).toString().padStart(3, "0");
  let inkCells = 0, paperCells = 0;
  for (const cell of cells) {
    const tone = Math.min(63, Math.round(cell * dx * dy));
    if (tone >= 8) inkCells++;
    if (tone <= 4) paperCells++;
    result += levels[tone];
  }
  // Keep sparse or blank sheets separate when there is too little evidence.
  if (inkCells >= 12 && paperCells >= 12) return result;
}

export function samePlan(a: string, b: string): boolean {
  if (a.length !== 3 + side * side || b.length !== a.length) return false;
  const aspectDifference = Math.abs(Number(a.slice(0, 3)) - Number(b.slice(0, 3)));
  if (!Number.isFinite(aspectDifference) || aspectDifference > 4) return false;
  let error = 0, energy = 0;
  for (let i = 3; i < a.length; i++) {
    const x = levels.indexOf(a[i]), y = levels.indexOf(b[i]);
    // Reject a local change (e.g. a new wall) even when the rest matches.
    if (x < 0 || y < 0 || Math.abs(x - y) > 8) return false;
    error += (x - y) ** 2;
    energy += x * x + y * y;
  }
  return energy > 0 && error <= 0.005 * energy;
}
