/** The gate's grid: 8 columns by 6 rows, 40 by 40 pixel cells at 320 by 240. */
export const GATE_COLUMNS = 8;
export const GATE_ROWS = 6;

/**
 * The largest mean RGB change among the parts of the picture, on a 0–100 scale.
 * The 8 × 6 grid gives 40 × 40 pixel cells at the detectors' default size.
 */
export function subjectMotionLevel(current: ImageData, previous: ImageData | null): number {
  const { width, height, data } = current;
  if (!previous || previous.width !== width || previous.height !== height) return 0;

  const before = previous.data;
  const columns = Math.min(GATE_COLUMNS, width);
  const rows = Math.min(GATE_ROWS, height);
  let largestMean = 0;

  for (let row = 0; row < rows; row++) {
    const top = Math.floor(row * height / rows);
    const bottom = Math.floor((row + 1) * height / rows);
    for (let column = 0; column < columns; column++) {
      const left = Math.floor(column * width / columns);
      const right = Math.floor((column + 1) * width / columns);
      let change = 0;
      for (let y = top; y < bottom; y++) {
        const start = (y * width + left) * 4;
        const end = start + (right - left) * 4;
        for (let i = start; i < end; i += 4) {
          change += Math.abs(data[i] - before[i])
            + Math.abs(data[i + 1] - before[i + 1])
            + Math.abs(data[i + 2] - before[i + 2]);
        }
      }
      const mean = change / ((bottom - top) * (right - left) * 3);
      largestMean = Math.max(largestMean, mean);
    }
  }

  return largestMean * 100 / 255;
}
