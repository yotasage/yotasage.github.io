/**
 * Gain and phase margins of a Bode pair (N6, BL222). Framework-free; the data core's `bodeMargins` analysis.
 *
 * The gain crossover is where the gain passes 0 dB (linear in dB against log f between two samples), the phase
 * crossover where the phase passes −180° + k·360° (linear in phase against log f; each pair of neighbours is unwrapped
 * on its own, so wrapped and unwrapped phase give the same answer). Gain margin = −gain at the phase crossover (dB),
 * phase margin = 180° + phase at the gain crossover, wrapped to (−180°, 180°]. With several crossings the one with the
 * smallest |margin| is the margin and the others are listed (up to `MAX_OTHERS`); with none the margin is `null`
 * (infinite). Frequencies ≤ 0 or not finite fall back to interpolation linear in f. The gain and the phase may lie on
 * different frequency grids (each looked up by binary search, rising or falling sweeps); on one grid they share the
 * neighbours' indices.
 *
 * The two scans are resumable (`bodeMarginsSl`, yielding every `sliceStep()` samples) so 10M samples never make a
 * task over a few ms; `bodeMargins` runs the same generator to its end.
 */

import type { PlotCursorItem } from './types';
import { sliceStep, type Sl } from './worker/sliced';

export interface MarginCrossing {
  /** Frequency of the crossover (the X unit of the traces, Hz for AC sweeps). */
  f: number;
  /** The margin there: dB for the gain margin, degrees for the phase margin. */
  margin: number;
  /** BL758: the run of the family it was found in (absent without runs). */
  run?: number;
}

export interface BodeMarginsResult {
  /** Gain margin at the phase crossover with the smallest |margin|; `null`: the phase never crosses −180° (infinite). */
  gm: MarginCrossing | null;
  /** Phase margin at the gain crossover with the smallest |margin|; `null`: the gain never crosses 0 dB (infinite). */
  pm: MarginCrossing | null;
  /** The other phase crossovers' gain margins, by frequency (at most `MAX_OTHERS`). */
  gmOthers: MarginCrossing[];
  /** The other gain crossovers' phase margins, by frequency (at most `MAX_OTHERS`). */
  pmOthers: MarginCrossing[];
  /** How many crossings of each kind were found in all. */
  gmCount: number;
  pmCount: number;
  /** BL758: nothing was measured: the traces are families of different runs, or no run is shown. */
  why?: 'apart' | 'hidden';
}

export interface BodeMarginsOptions {
  /** The gain is in dB (else a linear magnitude, taken as 20·log10|g|). */
  gainDb: boolean;
  /** The phase is in radians (else degrees). */
  phaseRad: boolean;
}

/** Crossings kept besides the margin (a noisy record can cross thousands of times). */
export const MAX_OTHERS = 16;
/** Crossings remembered by a scan (the margin is chosen among them). */
const MAX_FOUND = 4096;

const RAD = 180 / Math.PI;

/** The crossings a scan found, and how many there were in all. */
export interface Scan {
  at: At[];
  count: number;
}

/** Where a crossing lies: between samples `i` and `i + 1`, at fraction `t`. */
interface At {
  i: number;
  t: number;
}

/** The frequency at fraction `t` from `fa` to `fb` (log interpolation when both are positive). */
function fAt(fa: number, fb: number, t: number): number {
  if (fa > 0 && fb > 0) return t === 0 ? fa : t === 1 ? fb : Math.exp(Math.log(fa) + t * (Math.log(fb) - Math.log(fa)));
  return fa + t * (fb - fa);
}

/** The fraction of `f` from `fa` to `fb` (log when all are positive). */
function tOf(fa: number, fb: number, f: number): number {
  if (fb === fa) return 0;
  if (fa > 0 && fb > 0 && f > 0) return (Math.log(f) - Math.log(fa)) / (Math.log(fb) - Math.log(fa));
  return (f - fa) / (fb - fa);
}

/** Phase in degrees of sample `i`. */
function degAt(p: ArrayLike<number>, i: number, rad: boolean): number {
  return rad ? p[i] * RAD : p[i];
}

/** Gain in dB of sample `i`. */
function dbAt(g: ArrayLike<number>, i: number, db: boolean): number {
  return db ? g[i] : 20 * Math.log10(Math.abs(g[i]));
}

/** Wraps degrees into (−180, 180]. */
export function wrap180(d: number): number {
  const w = d - 360 * Math.round(d / 360);
  return w === -180 ? 180 : w;
}

/** The index `j` with `f` between `fs[j]` and `fs[j + 1]` (rising or falling), or −1 outside the sweep. */
function locate(fs: ArrayLike<number>, n: number, f: number): number {
  if (n < 2) return -1;
  const rising = fs[n - 1] >= fs[0];
  const lo0 = rising ? fs[0] : fs[n - 1];
  const hi0 = rising ? fs[n - 1] : fs[0];
  if (!(f >= lo0 && f <= hi0)) return -1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (rising ? fs[mid] <= f : fs[mid] >= f) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Scan for 0 dB crossings of the gain, in steps. */
export function* gainCrossingsSl(g: ArrayLike<number>, n: number, db: boolean): Sl<Scan> {
  const at: At[] = [];
  let count = 0;
  const step = sliceStep();
  let ga = n > 0 ? dbAt(g, 0, db) : NaN;
  for (let i0 = 0; i0 < n - 1; i0 += step) {
    const i1 = Math.min(n - 1, i0 + step);
    for (let i = i0; i < i1; i++) {
      const gb = dbAt(g, i + 1, db);
      // Finite on both sides and on opposite sides of 0 dB (a sample exactly at 0 counts once, on its rising side).
      if (ga - ga === 0 && gb - gb === 0 && (ga <= 0 ? gb > 0 : gb <= 0)) {
        count++;
        if (at.length < MAX_FOUND) at.push({ i, t: ga === gb ? 0 : ga / (ga - gb) });
      }
      ga = gb;
    }
    if (i1 < n - 1) yield;
  }
  return { at, count };
}

/** Scan for −180° + k·360° crossings of the phase (each neighbour pair unwrapped on its own), in steps. */
export function* phaseCrossingsSl(p: ArrayLike<number>, n: number, rad: boolean): Sl<Scan> {
  const at: At[] = [];
  let count = 0;
  const step = sliceStep();
  let pa = n > 0 ? degAt(p, 0, rad) : NaN;
  for (let i0 = 0; i0 < n - 1; i0 += step) {
    const i1 = Math.min(n - 1, i0 + step);
    for (let i = i0; i < i1; i++) {
      const raw = degAt(p, i + 1, rad);
      if (pa - pa === 0 && raw - raw === 0) {
        let d = raw - pa;
        d -= 360 * Math.round(d / 360);
        const ma = (pa + 180) / 360;
        const mb = (pa + d + 180) / 360;
        // The line k with lo < k ≤ hi (|d| ≤ 180°, so at most one).
        const k = Math.floor(Math.max(ma, mb));
        if (k > Math.min(ma, mb) && d !== 0) {
          count++;
          if (at.length < MAX_FOUND) at.push({ i, t: (k * 360 - 180 - pa) / d });
        }
      }
      pa = raw;
    }
    if (i1 < n - 1) yield;
  }
  return { at, count };
}

/** The gain (dB) at sample pair `j` and fraction `t`. */
function gainAt(g: ArrayLike<number>, j: number, t: number, db: boolean): number {
  const a = dbAt(g, j, db);
  return t === 0 ? a : a + t * (dbAt(g, j + 1, db) - a);
}

/** The phase (degrees) at sample pair `j` and fraction `t`, the pair unwrapped on its own. */
function phaseAt(p: ArrayLike<number>, j: number, t: number, rad: boolean): number {
  const a = degAt(p, j, rad);
  if (t === 0) return a;
  let d = degAt(p, j + 1, rad) - a;
  d -= 360 * Math.round(d / 360);
  return a + t * d;
}

/** The crossing with the smallest |margin| and the others by frequency (finite ones only). */
export function pick(list: MarginCrossing[]): { best: MarginCrossing | null; others: MarginCrossing[] } {
  let best = -1;
  for (let k = 0; k < list.length; k++) {
    const m = list[k].margin;
    if (m - m !== 0) continue;
    if (best < 0 || Math.abs(m) < Math.abs(list[best].margin)) best = k;
  }
  if (best < 0) return { best: null, others: [] };
  const others = list.filter((c, k) => k !== best && c.margin - c.margin === 0).sort((a, b) => a.f - b.f);
  return { best: list[best], others: others.slice(0, MAX_OTHERS) };
}

/**
 * The margins of gain `g` over frequencies `fg` and phase `p` over `fp` (often the same array), in steps of
 * `sliceStep()` samples.
 */
export function* bodeMarginsSl(
  fg: ArrayLike<number>,
  g: ArrayLike<number>,
  fp: ArrayLike<number>,
  p: ArrayLike<number>,
  opts: BodeMarginsOptions
): Sl<BodeMarginsResult> {
  const ng = Math.min(fg.length, g.length);
  const np = Math.min(fp.length, p.length);
  const same = fg === fp && ng === np;
  const gx = yield* gainCrossingsSl(g, ng, opts.gainDb);
  const px = yield* phaseCrossingsSl(p, np, opts.phaseRad);
  const { gms, pms } = marginsAt(fg, g, fp, p, opts, gx, px, same);
  const G = pick(gms);
  const P = pick(pms);
  return { gm: G.best, pm: P.best, gmOthers: G.others, pmOthers: P.others, gmCount: px.count, pmCount: gx.count };
}

/** Every margin of the crossings found: the phase at each gain crossover and the gain at each phase crossover (`same`: on one grid). */
export function marginsAt(
  fg: ArrayLike<number>,
  g: ArrayLike<number>,
  fp: ArrayLike<number>,
  p: ArrayLike<number>,
  opts: BodeMarginsOptions,
  gx: Scan,
  px: Scan,
  same: boolean
): { gms: MarginCrossing[]; pms: MarginCrossing[] } {
  const ng = Math.min(fg.length, g.length);
  const np = Math.min(fp.length, p.length);
  const pms: MarginCrossing[] = [];
  for (const { i, t } of gx.at) {
    const f = fAt(fg[i], fg[i + 1], t);
    let ph: number;
    if (same) ph = phaseAt(p, i, t, opts.phaseRad);
    else {
      const j = locate(fp, np, f);
      ph = j < 0 ? NaN : phaseAt(p, j, tOf(fp[j], fp[j + 1], f), opts.phaseRad);
    }
    pms.push({ f, margin: wrap180(180 + ph) });
  }
  const gms: MarginCrossing[] = [];
  for (const { i, t } of px.at) {
    const f = fAt(fp[i], fp[i + 1], t);
    let gain: number;
    if (same) gain = gainAt(g, i, t, opts.gainDb);
    else {
      const j = locate(fg, ng, f);
      gain = j < 0 ? NaN : gainAt(g, j, tOf(fg[j], fg[j + 1], f), opts.gainDb);
    }
    gms.push({ f, margin: -gain });
  }
  return { gms, pms };
}

/** `bodeMarginsSl` in one go. */
export function bodeMargins(fg: ArrayLike<number>, g: ArrayLike<number>, fp: ArrayLike<number>, p: ArrayLike<number>, opts: BodeMarginsOptions): BodeMarginsResult {
  const it = bodeMarginsSl(fg, g, fp, p, opts);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

// ------------------------------------------------------------------------------------------------- the pair to use

/** A phase unit: degrees or radians. */
export const isPhaseUnit = (u: string | undefined): boolean => u === 'deg' || u === '°' || u === 'rad';

/** What `findBodePair` reads of a trace. */
export interface BodeCandidate {
  id: string;
  datasetId: string;
  label: string;
  unit: string;
  visible: boolean;
  analog: boolean;
}

/** A channel's name without its unit in brackets and a file suffix in parentheses: "v(out) [dB] (run)" → "v(out)". */
function baseName(label: string): string {
  return label
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .trim()
    .replace(/\s+\([^()]*\)$/, '')
    .toLowerCase();
}

/**
 * The gain (dB) and phase traces whose margins are shown: the active trace's pair when it is one of them, else the
 * first shown dB trace with the phase trace that matches it best (same name, then same file). `null` without both.
 */
export function findBodePair<T extends BodeCandidate>(traces: readonly T[], activeId: string | null): { gain: T; phase: T } | null {
  const shown = traces.filter((t) => t.visible && t.analog);
  const gains = shown.filter((t) => t.unit === 'dB');
  const phases = shown.filter((t) => isPhaseUnit(t.unit));
  if (gains.length === 0 || phases.length === 0) return null;
  const score = (g: T, p: T) => (baseName(g.label) === baseName(p.label) ? 4 : 0) + (g.datasetId === p.datasetId ? 2 : 0);
  const bestPhase = (g: T) => phases.reduce((b, p) => (score(g, p) > score(g, b) ? p : b), phases[0]);
  const bestGain = (p: T) => gains.reduce((b, g) => (score(g, p) > score(b, p) ? g : b), gains[0]);
  const active = activeId === null ? undefined : shown.find((t) => t.id === activeId);
  if (active && active.unit === 'dB') return { gain: active, phase: bestPhase(active) };
  if (active && isPhaseUnit(active.unit)) return { gain: bestGain(active), phase: active };
  return { gain: gains[0], phase: bestPhase(gains[0]) };
}

// ---------------------------------------------------------------------------------------------- the two cursors

/** The ids of the margins' cursors among `CursorState.extraCursors`. */
export const BODE_GM_ID = 'bode-gm';
export const BODE_PM_ID = 'bode-pm';
/** Their colours when placed (a colour the visitor picks later is kept). */
export const BODE_GM_COLOR = '#0e7490';
export const BODE_PM_COLOR = '#be185d';

/**
 * The `extraCursors` patch that puts the gain margin's cursor at the phase crossover and the phase margin's at the
 * gain crossover of `result` (vertical, so they span every lane), or takes them away (`result` null, or a margin with
 * no crossing). `null` when nothing changes, so the page can call it on every answer without a loop.
 */
export function bodeCursorPatch(
  extra: readonly PlotCursorItem[] | undefined,
  result: BodeMarginsResult | null,
  labels: { gm: string; pm: string }
): { extraCursors: PlotCursorItem[] } | null {
  const list = extra ?? [];
  const want: Array<[string, MarginCrossing | null, string, string]> = [
    [BODE_GM_ID, result?.gm ?? null, labels.gm, BODE_GM_COLOR],
    [BODE_PM_ID, result?.pm ?? null, labels.pm, BODE_PM_COLOR],
  ];
  let changed = false;
  const next = list.filter((c) => {
    const w = want.find(([id]) => id === c.id);
    if (w && !w[1]) changed = true;
    return !w || w[1] !== null;
  });
  for (const [id, at, label, color] of want) {
    if (!at) continue;
    const k = next.findIndex((c) => c.id === id);
    if (k < 0) {
      next.push({ id, orientation: 'v', value: at.f, label, color });
      changed = true;
    } else if (next[k].value !== at.f || next[k].orientation !== 'v' || next[k].label !== label) {
      next[k] = { ...next[k], orientation: 'v', value: at.f, label };
      changed = true;
    }
  }
  return changed ? { extraCursors: next } : null;
}
