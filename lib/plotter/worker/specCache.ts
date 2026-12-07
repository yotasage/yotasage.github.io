/**
 * N7a: the spectrogram of the view, made once and kept for frames and exports (the eye's eyeFold.ts pattern): a
 * `SpecWant` is what a lane needs (the trace, its settings, the view's X range, the Y axis's frequency span and scale,
 * the lane's size in pixels), `spectrogramFor` makes its raster and picture in steps (the copies of copies.ts,
 * spectrogram.ts, specImage.ts) and keeps the newest four; a frame whose want is not kept draws the trace's last one
 * stretched to the new domain while the data core's `specPrep` job makes it (layout.ts `specNeeds`, core.ts).
 */

import { SPECTROGRAM_CONFIG_DEFAULTS } from '../specConfig';
import { spectrogramImageSl, type SpectrogramPicture } from '../specImage';
import { spectrogramSl, type SpectrogramParams, type SpectrogramResult } from '../spectrogram';
import type { ResolvedTrace, SpectrogramConfig } from '../types';
import { copiesToMake, samplesOf, timesOf } from './copies';
import { drain, scaledProgress, type Sl } from './sliced';

export interface SpecWant {
  trace: ResolvedTrace;
  config: SpectrogramConfig;
  params: SpectrogramParams;
  /** The X range drawn (the view). */
  lo: number;
  hi: number;
  key: string;
  /** The key without the size in pixels (an export reuses the view's spectrogram at its own size). */
  viewKey: string;
}

export interface SpecMade {
  key: string;
  viewKey: string;
  traceId: string;
  result: SpectrogramResult;
  picture: SpectrogramPicture;
  /** The colour range used (dB). */
  lo: number;
  hi: number;
  palette: SpectrogramConfig['palette'];
}

const ids = new WeakMap<object, number>();
let nextId = 1;
function idOf(o: object | undefined | null): number {
  if (!o) return 0;
  let id = ids.get(o);
  if (id === undefined) {
    id = nextId++;
    ids.set(o, id);
  }
  return id;
}

/** What a lane of `cols` × `rows` pixels over X [lo, hi] and frequency [fMin, fMax] (log or not) needs. */
export function specWant(trace: ResolvedTrace, config: SpectrogramConfig | undefined, lo: number, hi: number, fMin: number, fMax: number, yLog: boolean, cols: number, rows: number): SpecWant {
  const c = config ?? SPECTROGRAM_CONFIG_DEFAULTS;
  const params: SpectrogramParams = {
    window: c.window,
    segment: c.segment,
    overlap: c.overlap,
    scale: c.scale,
    fullScale: c.fullScale,
    reduce: c.reduce,
    detrend: true,
    yLog,
    fMin,
    fMax,
    cols: Math.max(1, Math.round(cols)),
    rows: Math.max(1, Math.round(rows)),
  };
  const t = trace.transform;
  const a = trace.axis;
  const axisId = a ? (a.kind === 'uniform' ? `u${a.t0},${a.dt},${a.n}` : `s${idOf(a.values)}`) : `x${idOf(trace.x)}`;
  const data = `${idOf(trace.values ?? trace.y)}|${axisId}|${t ? `${t.gain}|${t.offset}|${t.xOffset}` : ''}`;
  const { cols: _c, rows: _r, ...view } = params;
  const viewKey = `${trace.config.id}|${data}|${JSON.stringify(view)}|${lo}|${hi}|${c.palette}|${c.range ? c.range.join(',') : 'auto'}`;
  return { trace, config: c, params, lo, hi, key: `${viewKey}|${params.cols}|${params.rows}`, viewKey };
}

const kept: SpecMade[] = [];
const lastOf = new Map<string, SpecMade>();
const KEEP = 4;

export function cachedSpectrogram(want: SpecWant): SpecMade | null {
  return kept.find((m) => m.key === want.key) ?? null;
}

/** One kept for the same view at another size (an export of what the plot shows), or null. */
export function sameViewSpectrogram(want: SpecWant): SpecMade | null {
  for (let i = kept.length - 1; i >= 0; i--) if (kept[i].viewKey === want.viewKey) return kept[i];
  return null;
}

/** The trace's newest spectrogram (drawn stretched while its view's is made). */
export function lastSpectrogram(traceId: string): SpecMade | null {
  return lastOf.get(traceId) ?? null;
}

export function clearSpectrograms(): void {
  kept.length = 0;
  lastOf.clear();
}

/** Makes (or finds) the spectrogram of `want` in steps, reporting its share done, and keeps it. */
export function* spectrogramFor(want: SpecWant): Sl<SpecMade> {
  const hit = cachedSpectrogram(want);
  if (hit) return hit;
  const tr = want.trace;
  const ct = copiesToMake(tr, 'times');
  const cs = copiesToMake(tr, 'samples');
  const all = ct + cs + 6;
  const x = yield* scaledProgress(timesOf(tr), 0, ct / all);
  const y = yield* scaledProgress(samplesOf(tr), ct / all, (ct + cs) / all);
  const result = yield* scaledProgress(spectrogramSl(x, y, want.lo, want.hi, want.params), (ct + cs) / all, 0.97);
  const range = want.config.range;
  const lo = range ? range[0] : result.auto.lo;
  const hi = range ? range[1] : result.auto.hi;
  const picture = yield* scaledProgress(spectrogramImageSl(result, want.config.palette, lo, hi), 0.97, 1);
  const made: SpecMade = { key: want.key, viewKey: want.viewKey, traceId: tr.config.id, result, picture, lo, hi, palette: want.config.palette };
  kept.push(made);
  if (kept.length > KEEP) kept.shift();
  lastOf.set(tr.config.id, made);
  return made;
}

/** `spectrogramFor` in one call (exports, tests, the page's direct drawing). */
export function spectrogramNow(want: SpecWant): SpecMade {
  return drain(spectrogramFor(want));
}
