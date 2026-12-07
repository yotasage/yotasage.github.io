/**
 * O2e: the eye's fold, made once per (trace data, transform, UI, span, trigger offset, threshold) and shared by
 * everything that reads it: the data core's frame (layout.ts, scene/figure.ts), its preparation job (core.ts
 * `eyePrep`), the dock's `eye` job (analysis.ts) and the exports. Before O2e the frame folded the trace in one unsliced
 * step (`computeEyeDiagram`, 1.2 s on 10 M samples, with 10 M numbers in `number[]` lists) and the dock's job folded it
 * again (`eyeDiagramSl`). Now:
 * - `eyeFoldSl` folds in steps of `sliceStep()` samples on the trace's own times and samples (no float64 copy of a
 *   uniform axis) and keeps the result; a second asker while it runs waits for it (its job parked on a promise,
 *   woken at every 1 % of the fold with the fold's share done) instead of folding again.
 * - `eyeOpeningFor` / `eyeMaskFor` keep the measured opening and the mask (by its settings) beside the fold.
 * - `eyeImageFor` keeps the persistence picture by (domain, size, palette), the newest two; `lastEyeImage` is the
 *   newest, which a frame draws stretched to its domain while the new one is made.
 * - `cachedEyeFold`, `cachedEyeMask`, `cachedEyeImage`: lookups only, for the frame, which never folds or draws the
 *   picture itself in the data core (`eyeAsync`), and `eyeFoldNow` etc.: the same in one call, for exports and tests.
 * Folds are kept while their points add up to at most `MAX_FOLD_POINTS` (the newest always): about 200 MB.
 */

import type { EyeOpeningResult } from '../eyeOpening';
import { eyePersistenceSl, type EyeImage, type EyeMaskResult } from '../eyePersistence';
import type { Steps } from '../scene/steps';
import type { EyeConfig, EyeMetrics, EyePaletteId, ResolvedTrace } from '../types';
import { copiesToMake, samplesOf, timesOf } from './copies';
import { drain, reportProgress, scaledProgress, setProgressSink, sliceStep, type Sl } from './sliced';
import { eyeDiagramSl, eyeMaskSl, eyeOpeningOf, type FoldedEye } from './slicedEye';

/** A folded eye with its metrics and the range of its values. */
export interface EyeFold {
  folded: FoldedEye;
  metrics: EyeMetrics | null;
  /** The smallest and largest folded value (Infinity and −Infinity when none). */
  yMin: number;
  yMax: number;
}

/** The persistence picture a frame wants: its domain, size in pixels and palette. */
export interface EyeImageWant {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  width: number;
  height: number;
  palette: EyePaletteId;
}

/** A picture with the domain and size it was made for. */
export interface EyeImageMade extends EyeImageWant {
  image: EyeImage;
}

interface Pending {
  done: number;
  waiters: Array<() => void>;
}

interface Entry {
  src: object;
  axis: object;
  key: string;
  fold: EyeFold | null;
  pending: Pending | null;
  opening: EyeOpeningResult | null;
  masks: Map<string, EyeMaskResult | null>;
  images: EyeImageMade[];
}

/** Folds kept while their points add up to at most this many (the newest is always kept). */
export const MAX_FOLD_POINTS = 12_000_000;
const MAX_MASKS = 4;
const MAX_IMAGES = 2;

/** Newest first. */
let entries: Entry[] = [];
/** Folds begun (for the checks: one switch to the Eye folds once). */
let foldsBegun = 0;

/** How many folds were begun since the module loaded (the checks compare before and after). */
export function eyeFoldsBegun(): number {
  return foldsBegun;
}

/** The data a trace's fold depends on: its stored values (else its samples) and its axis (else its times). */
function sources(tr: ResolvedTrace): { src: object; axis: object } {
  return { src: tr.values ?? tr.y, axis: tr.axis ?? tr.x };
}

/** The fold's settings: the transform and the eye settings `eyeDiagramSl` reads. */
export function eyeFoldKey(tr: ResolvedTrace, eye: EyeConfig): string {
  const t = tr.transform;
  return `${t ? `${t.xOffset},${t.gain},${t.offset}` : ''}|${eye.uiPeriod}|${eye.uiSpan}|${eye.triggerOffset}|${eye.threshold ?? ''}`;
}

function find(tr: ResolvedTrace, key: string): Entry | undefined {
  const { src, axis } = sources(tr);
  return entries.find((e) => e.src === src && e.axis === axis && e.key === key);
}

function touch(e: Entry): void {
  if (entries[0] === e) return;
  entries = [e, ...entries.filter((o) => o !== e)];
}

/** N5: how many of the newest folds are always kept (the eye's lanes of the last layout, eyeLanes.ts). */
let inUse = 1;

/** N5: the layout draws `n` folds at once (one per eye lane): the `n` newest are kept whatever their size. */
export function eyeFoldsInUse(n: number): void {
  inUse = Math.max(1, Math.floor(n));
}

function evict(): void {
  let points = 0;
  entries = entries.filter((e, i) => {
    if (e.pending) return true;
    if (!e.fold) return false;
    points += e.fold.folded.starts[e.fold.folded.count];
    return i < inUse || points <= MAX_FOLD_POINTS;
  });
}

function entryOfFold(fold: EyeFold): Entry | undefined {
  return entries.find((e) => e.fold === fold);
}

/** The folded eye of `tr` with these settings if it is kept (the frame's lookup: it never folds). */
export function cachedEyeFold(tr: ResolvedTrace, eye: EyeConfig): EyeFold | null {
  const e = find(tr, eyeFoldKey(tr, eye));
  if (!e?.fold) return null;
  touch(e);
  return e.fold;
}

/** Forgets every kept fold (tests). */
export function clearEyeFolds(): void {
  entries = [];
}

/** The kept folds, for the checks: their keys and whether each is done. */
export function eyeFoldsKept(): { key: string; done: boolean; points: number }[] {
  return entries.map((e) => ({ key: e.key, done: !!e.fold, points: e.fold ? e.fold.folded.starts[e.fold.folded.count] : 0 }));
}

/**
 * The folded eye of `tr`, made in steps and kept, or the kept one. With `wait` (the data core's jobs) a fold of the
 * same settings already running is waited for (the job parked; its share done reported as the fold's) instead of made
 * again; without (one-call drains, which cannot wait) it is made here.
 */
export function* eyeFoldSl(tr: ResolvedTrace, eye: EyeConfig, wait = true): Steps<EyeFold> {
  const key = eyeFoldKey(tr, eye);
  for (;;) {
    const e = find(tr, key);
    if (e?.fold) {
      touch(e);
      return e.fold;
    }
    if (!e?.pending || !wait) break;
    const p = e.pending;
    reportProgress(p.done);
    yield new Promise<void>((resolve) => p.waiters.push(resolve));
  }
  const { src, axis } = sources(tr);
  let e = find(tr, key);
  if (!e) {
    e = { src, axis, key, fold: null, pending: null, opening: null, masks: new Map(), images: [] };
    entries.unshift(e);
  } else touch(e);
  const p: Pending = { done: 0, waiters: [] };
  const mine = !e.pending;
  if (mine) e.pending = p;
  const wake = () => {
    for (const w of p.waiters.splice(0)) w();
  };
  let fold: EyeFold | null = null;
  foldsBegun++;
  try {
    // O3: the copies still to make (one pass each) as the first part of the share done; the fold about six passes.
    const ct = copiesToMake(tr, 'times');
    const cs = copiesToMake(tr, 'samples');
    const c0 = (0.95 * ct) / (ct + cs + 6);
    const c1 = (0.95 * (ct + cs)) / (ct + cs + 6);
    const x = yield* scaledProgress(timesOf(tr), 0, c0);
    const y = yield* scaledProgress(samplesOf(tr), c0, c1);
    // The fold's own share done goes to the caller and to those waiting (woken at every 1 %).
    const g = eyeDiagramSl(x, y, eye);
    let woke = 0;
    let r: IteratorResult<void, { folded: FoldedEye; metrics: EyeMetrics | null }>;
    for (;;) {
      const outer = setProgressSink(null);
      setProgressSink((f) => {
        p.done = c1 + (0.95 - c1) * f;
        outer?.(p.done);
      });
      try {
        r = g.next();
      } finally {
        setProgressSink(outer);
      }
      if (r.done) break;
      if (p.done - woke >= 0.01) {
        woke = p.done;
        wake();
      }
      yield;
    }
    const { folded, metrics } = r.value;
    const yv = folded.py;
    const n = folded.starts[folded.count];
    const st = sliceStep() * 4;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let s = 0; s < n; s += st) {
      const end = Math.min(n, s + st);
      for (let i = s; i < end; i++) {
        const v = yv[i];
        if (v < yMin) yMin = v;
        if (v > yMax) yMax = v;
      }
      if (end < n) yield;
    }
    fold = { folded, metrics, yMin, yMax };
    e.fold = fold;
    reportProgress(1);
    return fold;
  } finally {
    if (mine && e.pending === p) e.pending = null;
    if (!e.fold && !e.pending) entries = entries.filter((o) => o !== e);
    wake();
    evict();
  }
}

/** `eyeFoldSl` in one call (exports, tests): the kept fold, else made here and kept. */
export function eyeFoldNow(tr: ResolvedTrace, eye: EyeConfig): EyeFold {
  return drain(eyeFoldSl(tr, eye, false) as Sl<EyeFold>);
}

/** The measured opening of a fold (eyeOpening.ts), made in steps and kept beside it. */
export function* eyeOpeningFor(fold: EyeFold, eye: EyeConfig): Sl<EyeOpeningResult> {
  const e = entryOfFold(fold);
  if (e?.opening) return e.opening;
  const o = yield* eyeOpeningOf(fold.folded, eye, fold.metrics);
  if (e) e.opening = o;
  return o;
}

const maskKey = (eye: EyeConfig): string => JSON.stringify(eye.mask ?? null);

/** The mask's result over a fold if it is kept (`undefined` when not; `null`: no mask). */
export function cachedEyeMask(fold: EyeFold, eye: EyeConfig): EyeMaskResult | null | undefined {
  if (!eye.mask?.enabled) return null;
  return entryOfFold(fold)?.masks.get(maskKey(eye));
}

/** The mask over a fold (eyeMaskSl, in the measured opening with `place: 'opening'`), made in steps and kept. */
export function* eyeMaskFor(fold: EyeFold, eye: EyeConfig): Sl<EyeMaskResult | null> {
  if (!eye.mask?.enabled) return null;
  const e = entryOfFold(fold);
  const k = maskKey(eye);
  const hit = e?.masks.get(k);
  if (hit !== undefined) return hit;
  const opening = eye.mask.place === 'opening' ? yield* scaledProgress(eyeOpeningFor(fold, eye), 0, 0.5) : undefined;
  const m = yield* scaledProgress(eyeMaskSl(fold.folded, eye, fold.metrics, opening), opening ? 0.5 : 0, 1);
  if (e) {
    e.masks.delete(k);
    e.masks.set(k, m);
    while (e.masks.size > MAX_MASKS) e.masks.delete(e.masks.keys().next().value as string);
  }
  return m;
}

const sameWant = (a: EyeImageWant, b: EyeImageWant): boolean =>
  a.xMin === b.xMin && a.xMax === b.xMax && a.yMin === b.yMin && a.yMax === b.yMax && a.width === b.width && a.height === b.height && a.palette === b.palette;

/** The persistence picture of a fold for `want` if it is kept. */
export function cachedEyeImage(fold: EyeFold, want: EyeImageWant): EyeImageMade | null {
  return entryOfFold(fold)?.images.find((m) => sameWant(m, want)) ?? null;
}

/** The newest picture kept of a fold (any domain or size), for a frame to stretch while the new one is made. */
export function lastEyeImage(fold: EyeFold, palette: EyePaletteId): EyeImageMade | null {
  return entryOfFold(fold)?.images.find((m) => m.palette === palette) ?? null;
}

/** The persistence picture of a fold for `want`, made in steps and kept (the newest two). */
export function* eyeImageFor(fold: EyeFold, want: EyeImageWant): Sl<EyeImageMade> {
  const hit = cachedEyeImage(fold, want);
  if (hit) return hit;
  const image = yield* eyePersistenceSl(fold.folded, want.xMin, want.xMax, want.yMin, want.yMax, want.width, want.height, want.palette);
  const made: EyeImageMade = { ...want, image };
  const e = entryOfFold(fold);
  if (e) e.images = [made, ...e.images.filter((m) => !sameWant(m, want))].slice(0, MAX_IMAGES);
  return made;
}
