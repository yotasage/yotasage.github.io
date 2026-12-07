/**
 * Intensity-Graded Persistence Eye Diagram density heatmap renderer and
 * interactive Hexagonal Eye Mask compliance testing.
 */

import { EyeConfig, EyeMetrics, EyePaletteId } from './types';
import { eyeMaskInOpening, eyeOpeningSl, type EyeOpening, type EyeOpeningReason, type EyeOpeningResult } from './eyeOpening';
import { drain, reportProgress, sliceStep, type Sl } from './worker/sliced';

export interface EyeSegment {
  x: number[];
  y: number[];
}

export interface EyeMaskResult {
  polygon: Array<[number, number]>;
  violationCount: number;
  totalSamples: number;
  passed: boolean;
  /** O2a, `mask.place: 'opening'` only: the opening the mask sits in (`null`: none, then `polygon` is empty and `passed` false). */
  opening?: EyeOpening | null;
  /** O2a, `mask.place: 'opening'` only: why there is no mask (eyeOpening.ts), `null` when there is one. */
  reason?: EyeOpeningReason | null;
}

export function buildEyePaletteLut(palette: EyePaletteId): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 4);
  const stops: Record<EyePaletteId, Array<[number, number, number, number]>> = {
    phosphor: [
      [0.0, 6, 36, 48],
      [0.25, 16, 145, 130],
      [0.55, 74, 222, 128],
      [0.82, 250, 204, 21],
      [1.0, 255, 255, 235],
    ],
    viridis: [
      [0.0, 68, 1, 84],
      [0.28, 59, 82, 139],
      [0.55, 33, 145, 140],
      [0.8, 94, 201, 98],
      [1.0, 253, 231, 37],
    ],
    thermal: [
      [0.0, 20, 12, 62],
      [0.3, 132, 32, 107],
      [0.6, 229, 92, 48],
      [0.85, 251, 182, 26],
      [1.0, 252, 255, 210],
    ],
    ice: [
      [0.0, 10, 24, 58],
      [0.3, 14, 116, 144],
      [0.65, 56, 189, 248],
      [0.88, 186, 230, 253],
      [1.0, 255, 255, 255],
    ],
  };
  const table = stops[palette] ?? stops.phosphor;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = table[0];
    let s1 = table[table.length - 1];
    for (let k = 0; k < table.length - 1; k++) {
      if (t >= table[k][0] && t <= table[k + 1][0]) {
        s0 = table[k];
        s1 = table[k + 1];
        break;
      }
    }
    const span = Math.max(1e-6, s1[0] - s0[0]);
    const f = Math.max(0, Math.min(1, (t - s0[0]) / span));
    lut[i * 4] = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    lut[i * 4 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    lut[i * 4 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
    lut[i * 4 + 3] = i === 0 ? 0 : Math.min(255, Math.round(58 + 197 * Math.pow(t, 0.55)));
  }
  return lut;
}

/** O2e: a folded eye in flat arrays (worker/slicedMeasure.ts `FoldedEye`): segment `s` is `[starts[s], starts[s + 1])`. */
export interface FlatEye {
  px: ArrayLike<number>;
  py: ArrayLike<number>;
  starts: ArrayLike<number>;
  count: number;
}

/** The persistence picture of an eye over [xMin, xMax] × [yMin, yMax] (the pixel (0, 0) at xMin, yMax). */
export interface EyeImage {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  maxHits: number;
}

export function buildEyePersistenceImage(
  segments: EyeSegment[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  width: number,
  height: number,
  palette: EyePaletteId = 'phosphor'
): EyeImage {
  let total = 0;
  for (const seg of segments) total += Math.min(seg.x.length, seg.y.length);
  const px = new Float64Array(total);
  const py = new Float64Array(total);
  const starts = new Int32Array(segments.length + 1);
  let w = 0;
  segments.forEach((seg, s) => {
    starts[s] = w;
    const m = Math.min(seg.x.length, seg.y.length);
    for (let i = 0; i < m; i++) {
      px[w] = seg.x[i];
      py[w++] = seg.y[i];
    }
  });
  starts[segments.length] = w;
  return drain(eyePersistenceSl({ px, py, starts, count: segments.length }, xMin, xMax, yMin, yMax, width, height, palette));
}

/**
 * The persistence picture (log hit density in the palette) of a flat folded eye as a resumable computation (O2e: the
 * data core builds it in steps of about `sliceStep()` pixels drawn, then colours it in steps).
 */
export function* eyePersistenceSl(
  f: FlatEye,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  width: number,
  height: number,
  palette: EyePaletteId = 'phosphor'
): Sl<EyeImage> {
  const w = Math.max(16, Math.min(1200, Math.round(width)));
  const h = Math.max(16, Math.min(720, Math.round(height)));
  // Each pixel a line passes adds 2 to itself and 1 to its right and lower neighbours (inside the picture). O2e: the
  // lines only count their pixels (`hits`); the density is made from the counts afterwards, the same integers.
  const hits = new Uint32Array(w * h);
  const xSpan = Math.max(1e-18, xMax - xMin);
  const ySpan = Math.max(1e-18, yMax - yMin);
  const sx = (w - 1) / xSpan;
  const sy = (h - 1) / ySpan;
  const st = sliceStep();
  const { px: ex, py: ey, starts } = f;
  let work = 0;

  for (let s = 0; s < f.count; s++) {
    const b = starts[s + 1];
    // Each point's pixel is rounded once: a line's end is the next line's start.
    let px1 = Math.round((ex[starts[s]] - xMin) * sx);
    let py1 = Math.round((yMax - ey[starts[s]]) * sy);
    for (let i = starts[s] + 1; i < b; i++) {
      let x0 = px1;
      let y0 = py1;
      const x1 = Math.round((ex[i] - xMin) * sx);
      const y1 = Math.round((yMax - ey[i]) * sy);
      px1 = x1;
      py1 = y1;
      const dx = Math.abs(x1 - x0);
      const dy = Math.abs(y1 - y0);
      const stepX = x0 < x1 ? 1 : -1;
      const stepY = y0 < y1 ? 1 : -1;
      let err = dx - dy;
      let guard = dx + dy + 2;
      work += guard;
      while (guard-- > 0) {
        if (x0 >= 0 && x0 < w && y0 >= 0 && y0 < h) hits[y0 * w + x0]++;
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += stepX; }
        if (e2 < dx) { err += dx; y0 += stepY; }
      }
      if (work >= st) {
        work = 0;
        reportProgress((0.9 * s) / f.count);
        yield;
      }
    }
  }

  const density = new Uint32Array(w * h);
  let maxHits = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const d = 2 * hits[i] + (x > 0 ? hits[i - 1] : 0) + (y > 0 ? hits[i - w] : 0);
      density[i] = d;
      if (d > maxHits) maxHits = d;
    }
  }
  yield;

  const lut = buildEyePaletteLut(palette);
  const pixels = new Uint8ClampedArray(w * h * 4);
  if (maxHits === 0) return { pixels, width: w, height: h, maxHits: 0 };

  const logDenom = Math.log1p(maxHits);
  for (let s = 0; s < density.length; s += st) {
    const e = Math.min(density.length, s + st);
    for (let i = s; i < e; i++) {
      const d = density[i];
      if (d === 0) continue;
      const norm = Math.log1p(d) / logDenom;
      const cIdx = Math.max(1, Math.min(255, Math.round(norm * 255))) * 4;
      const pIdx = i * 4;
      pixels[pIdx] = lut[cIdx];
      pixels[pIdx + 1] = lut[cIdx + 1];
      pixels[pIdx + 2] = lut[cIdx + 2];
      pixels[pIdx + 3] = lut[cIdx + 3];
    }
    if (e < density.length) yield;
  }

  return { pixels, width: w, height: h, maxHits };
}

export function pointInPolygon(px: number, py: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-30) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function buildEyeMaskPolygon(
  eye: EyeConfig,
  metrics: EyeMetrics
): Array<[number, number]> {
  const ui = Math.max(1e-18, eye.uiPeriod);
  const rawCenter = metrics.eyeCenterPhase ?? 0.5 * ui;
  const centerX = rawCenter < 0.25 * ui && eye.uiSpan >= 2 ? rawCenter + ui : rawCenter;
  const centerY = 0.5 * (metrics.highMean + metrics.lowMean);
  const amp = Math.max(1e-12, Math.abs(metrics.highMean - metrics.lowMean));
  const halfX = Math.max(0.05, Math.min(0.45, eye.mask?.marginX ?? 0.22)) * ui;
  const halfY = Math.max(0.05, Math.min(0.45, eye.mask?.marginY ?? 0.24)) * amp;
  const flatX = halfX * 0.52;

  return [
    [centerX - halfX, centerY],
    [centerX - flatX, centerY + halfY],
    [centerX + flatX, centerY + halfY],
    [centerX + halfX, centerY],
    [centerX + flatX, centerY - halfY],
    [centerX - flatX, centerY - halfY],
  ];
}

/** O2a: the measured opening (eyeOpening.ts) over the segments, the same points in the same order as the worker's flat fold. */
export function eyeOpeningOfSegments(segments: EyeSegment[], eye: EyeConfig, metrics: EyeMetrics | null): EyeOpeningResult {
  let count = 0;
  for (const seg of segments) count += Math.min(seg.x.length, seg.y.length);
  const px = new Float64Array(count);
  const py = new Float64Array(count);
  let w = 0;
  for (const seg of segments) {
    const m = Math.min(seg.x.length, seg.y.length);
    for (let i = 0; i < m; i++) {
      px[w] = seg.x[i];
      py[w++] = seg.y[i];
    }
  }
  return drain(eyeOpeningSl(px, py, count, segments.length, eye, metrics));
}

export function evaluateEyeMask(
  segments: EyeSegment[],
  eye: EyeConfig,
  metrics: EyeMetrics | null
): EyeMaskResult | null {
  if (!eye.mask?.enabled) return null;
  let polygon: Array<[number, number]>;
  let placed: Pick<EyeMaskResult, 'opening' | 'reason'> | null = null;
  if (eye.mask.place === 'opening') {
    const o = eyeOpeningOfSegments(segments, eye, metrics);
    if (!o.opening) {
      let count = 0;
      for (const seg of segments) count += Math.min(seg.x.length, seg.y.length);
      return { polygon: [], violationCount: 0, totalSamples: count, passed: false, opening: null, reason: o.reason };
    }
    polygon = eyeMaskInOpening(eye, o.opening);
    placed = { opening: o.opening, reason: null };
  } else {
    if (!metrics) return null;
    polygon = buildEyeMaskPolygon(eye, metrics);
  }
  let violations = 0;
  let total = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [vx, vy] of polygon) {
    if (vx < minX) minX = vx;
    if (vx > maxX) maxX = vx;
    if (vy < minY) minY = vy;
    if (vy > maxY) maxY = vy;
  }

  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    const m = Math.min(seg.x.length, seg.y.length);
    for (let i = 0; i < m; i++) {
      total++;
      const px = seg.x[i];
      const py = seg.y[i];
      if (px < minX || px > maxX || py < minY || py > maxY) continue;
      if (pointInPolygon(px, py, polygon)) violations++;
    }
  }

  const result: EyeMaskResult = {
    polygon,
    violationCount: violations,
    totalSamples: total,
    passed: violations === 0,
  };
  return placed ? { ...result, ...placed } : result;
}
