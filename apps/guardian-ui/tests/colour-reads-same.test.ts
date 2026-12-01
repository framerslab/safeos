/**
 * The watch's two colour reads, the colour histogram and the dominant colours, give the same
 * answer as the reads they replaced, which made a string key or an object for each pixel, in a
 * fraction of their time. Those reads held the page's main thread for most of each comparison.
 * The reads below are copied as they were, except that a bucket's share is of the pixels that
 * show, as the module counts it since a photo can have a hidden part (see-through pixels take no
 * share); each case compares their answer with the module's, field by field, and the last
 * compares their time.
 */

import { performance } from 'node:perf_hooks';
import {
  colorDistance,
  extractColorHistogram,
  extractDominantColors,
  histogramLevels,
  KMEANS_ROUNDS,
  type ColorBucket,
  type RGB,
} from '../src/lib/visual-fingerprint';

// =============================================================================
// The reads as they were
// =============================================================================

function quantizeColor(r: number, g: number, b: number, levels: number): string {
  const step = 256 / levels;
  const qr = Math.floor(r / step);
  const qg = Math.floor(g / step);
  const qb = Math.floor(b / step);
  return `${qr}-${qg}-${qb}`;
}

function readHistogramByPixel(
  imageData: ImageData,
  buckets: number = 32
): ColorBucket[] {
  const colorCounts = new Map<string, { color: RGB; count: number }>();
  const levels = histogramLevels(buckets); // Levels per channel
  
  const { data } = imageData;
  let totalPixels = 0;
  
  // Count colors
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    
    // Skip transparent pixels
    if (a < 128) continue;
    totalPixels++;
    
    const key = quantizeColor(r, g, b, levels);
    const existing = colorCounts.get(key);
    
    if (existing) {
      existing.count++;
      // Running average for representative color
      existing.color.r = Math.round((existing.color.r * (existing.count - 1) + r) / existing.count);
      existing.color.g = Math.round((existing.color.g * (existing.count - 1) + g) / existing.count);
      existing.color.b = Math.round((existing.color.b * (existing.count - 1) + b) / existing.count);
    } else {
      colorCounts.set(key, { color: { r, g, b }, count: 1 });
    }
  }
  
  // Convert to array and sort by count
  const histogram = Array.from(colorCounts.values())
    .map(({ color, count }) => ({
      color,
      count,
      percentage: (count / totalPixels) * 100,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, buckets);
  
  return histogram;
}

function readDominantColorsByPixel(
  imageData: ImageData,
  count: number = 5
): RGB[] {
  const { data } = imageData;
  const pixels: RGB[] = [];
  
  // Sample pixels (skip every 4th for performance)
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] >= 128) { // Skip transparent
      pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
    }
  }
  
  if (pixels.length === 0) {
    return [{ r: 128, g: 128, b: 128 }];
  }
  
  // Simple k-means clustering
  let centroids: RGB[] = [];
  
  // Initialize centroids with evenly spaced pixels
  const step = Math.floor(pixels.length / count);
  for (let i = 0; i < count && i * step < pixels.length; i++) {
    centroids.push({ ...pixels[i * step] });
  }
  
  // Run k-means iterations
  for (let iter = 0; iter < KMEANS_ROUNDS; iter++) {
    const clusters: RGB[][] = centroids.map(() => []);
    
    // Assign pixels to nearest centroid
    for (const pixel of pixels) {
      let minDist = Infinity;
      let minIdx = 0;
      
      for (let i = 0; i < centroids.length; i++) {
        const dist = colorDistance(pixel, centroids[i]);
        if (dist < minDist) {
          minDist = dist;
          minIdx = i;
        }
      }
      
      clusters[minIdx].push(pixel);
    }
    
    // Update centroids
    centroids = clusters.map((cluster, i) => {
      if (cluster.length === 0) return centroids[i];
      
      const sum = cluster.reduce(
        (acc, p) => ({ r: acc.r + p.r, g: acc.g + p.g, b: acc.b + p.b }),
        { r: 0, g: 0, b: 0 }
      );
      
      return {
        r: Math.round(sum.r / cluster.length),
        g: Math.round(sum.g / cluster.length),
        b: Math.round(sum.b / cluster.length),
      };
    });
  }
  
  return centroids;
}

// =============================================================================
// Pictures to read
// =============================================================================

/** The same numbers on every run, from one seed. */
function numbers(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A picture of random colours; `seeThrough` of its pixels have an alpha under 128. */
function noise(width: number, height: number, seed: number, seeThrough = 0.1): ImageData {
  const next = numbers(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.floor(next() * 256);
    data[i + 1] = Math.floor(next() * 256);
    data[i + 2] = Math.floor(next() * 256);
    data[i + 3] = next() < seeThrough ? Math.floor(next() * 128) : 128 + Math.floor(next() * 128);
  }
  return new ImageData(data, width, height);
}

/** A picture of a few colours, each `run` pixels in a row, in the order given, again and again. */
function blocks(width: number, height: number, colours: RGB[], run: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const { r, g, b } = colours[Math.floor(pixel / run) % colours.length];
    data.set([r, g, b, 255], pixel * 4);
  }
  return new ImageData(data, width, height);
}

const sizes: Array<[number, number]> = [[1, 1], [2, 3], [7, 5], [16, 16], [33, 17], [64, 48], [160, 120]];
const bucketCounts = [1, 8, 16, 27, 32, 64];
const colourCounts = [1, 3, 5, 8];

function expectSameReads(picture: ImageData, buckets = bucketCounts, counts = colourCounts): void {
  for (const bucketCount of buckets) {
    const read: ColorBucket[] = extractColorHistogram(picture, bucketCount);
    expect(read).toEqual(readHistogramByPixel(picture, bucketCount));
  }
  for (const count of counts) {
    expect(extractDominantColors(picture, count)).toEqual(readDominantColorsByPixel(picture, count));
  }
}

describe('the colour reads give the answers of the per-pixel reads they replaced', () => {
  it.each(sizes)('on random colours, %i by %i, some pixels see-through', (width, height) => {
    for (let seed = 1; seed <= 4; seed++) expectSameReads(noise(width, height, seed * 7919 + width));
  });

  it('on colours at the edges of the buckets, where 256 does not divide by the levels', () => {
    // 3 levels a channel cut at 85.33 and 170.67; 4 at 64, 128 and 192.
    const edges = [0, 63, 64, 85, 86, 127, 128, 170, 171, 191, 192, 255];
    const colours = edges.flatMap((r) => edges.map((g) => ({ r, g, b: edges[(r + g) % edges.length] })));
    expectSameReads(blocks(48, 36, colours, 3));
  });

  it('reads one pixel without allocating a full 256-level grid', () => {
    const picture = blocks(1, 1, [{ r: 23, g: 45, b: 67 }], 1);
    const buckets = 256 ** 3;
    const original = globalThis.Uint32Array;
    globalThis.Uint32Array = new Proxy(original, {
      construct(target, args) {
        if (typeof args[0] === 'number' && args[0] >= buckets) {
          throw new Error('Allocated a full 256-level histogram grid for one pixel');
        }
        return Reflect.construct(target, args);
      },
    });
    try {
      expectSameReads(picture, [buckets], []);
    } finally {
      globalThis.Uint32Array = original;
    }
  });

  it('keeps black and pure red separate when the red level is 256', () => {
    const picture = blocks(2, 1, [{ r: 0, g: 0, b: 0 }, { r: 255, g: 0, b: 0 }], 1);
    expectSameReads(picture, [258 ** 3], []);
  });

  it('on sparse grids with repeated colours, see-through pixels and very wide level values', () => {
    expectSameReads(noise(31, 17, 20), [17 ** 3, 32 ** 3, Number.MAX_VALUE], []);
  });

  it('on buckets of equal size, which keep the order their first pixel came in', () => {
    const colours = [{ r: 250, g: 10, b: 10 }, { r: 10, g: 250, b: 10 }, { r: 10, g: 10, b: 250 }, { r: 120, g: 120, b: 120 }];
    expectSameReads(blocks(16, 16, colours, 4));
    expectSameReads(blocks(16, 16, [...colours].reverse(), 4));
  });

  it('on a picture with fewer pixels read than colours asked for, and on one with none to read', () => {
    expectSameReads(noise(3, 1, 11, 0));
    expectSameReads(noise(12, 12, 13, 1));
  });

  it('on a camera-sized frame, at the 16 buckets a region is read with and the 3 colours a frame is', () => {
    expectSameReads(noise(640, 480, 17), [16], [3]);
  });
});

// =============================================================================
// Their time
// =============================================================================

/** A camera-like frame: soft gradients, a darker shape and a little noise. */
function cameraLike(width: number, height: number, seed: number): ImageData {
  const next = numbers(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inShape = (x - width * 0.6) ** 2 + (y - height * 0.55) ** 2 < (height * 0.3) ** 2;
      const noise = Math.floor(next() * 9) - 4;
      const at = (y * width + x) * 4;
      data[at] = (inShape ? 90 : 150 + (x * 60) / width) + noise;
      data[at + 1] = (inShape ? 70 : 140 + (y * 50) / height) + noise;
      data[at + 2] = (inShape ? 60 : 120) + noise;
      data[at + 3] = 255;
    }
  }
  return new ImageData(data, width, height);
}

function median(times: number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

it('reads a frame in at most a quarter of the time the per-pixel reads take', () => {
  // The reads the watch makes of each region and of the whole frame, on a 320 by 240 frame. The
  // per-pixel reads take the same frame in turn with them, so a slower runner slows both.
  const frame = cameraLike(320, 240, 29);
  const reads = () => [extractColorHistogram(frame, 16), extractDominantColors(frame, 3)];
  const byPixel = () => [readHistogramByPixel(frame, 16), readDominantColorsByPixel(frame, 3)];
  const time = (read: () => unknown) => {
    const start = performance.now();
    read();
    return performance.now() - start;
  };
  for (let warm = 0; warm < 3; warm++) {
    reads();
    byPixel();
  }
  // Each run takes the two in turn, the reads first in one run and second in the next, so neither
  // always meets the collector or the processor in the same state.
  const taken = { reads: [] as number[], byPixel: [] as number[] };
  const runs: string[] = [];
  for (let run = 0; run < 9; run++) {
    const order: ReadonlyArray<'reads' | 'byPixel'> = run % 2 === 0 ? ['reads', 'byPixel'] : ['byPixel', 'reads'];
    const times = order.map((name) => time(name === 'reads' ? reads : byPixel));
    order.forEach((name, index) => taken[name].push(times[index]));
    runs.push(order.map((name, index) => `${name} ${times[index].toFixed(2)} ms`).join(', then '));
  }
  const timesRead = `medians ${median(taken.reads).toFixed(2)} and ${median(taken.byPixel).toFixed(2)} ms; ${runs.join('; ')}`;
  // A failure shows each run's times in the order they were taken.
  const within = median(taken.reads) <= median(taken.byPixel) / 4;
  expect(within ? 'within a quarter' : timesRead).toBe('within a quarter');
});
