/**
 * BL758: the Bode margins (bodeMargins.ts) beside a family of runs, whose frequency goes back at every run start. Each
 * shown run is measured on its own: its crossings are looked for within it, never between one run's end and the next
 * one's start, and the gain or phase at a crossing is read in the same run. A family beside a plain trace is measured
 * against that trace run by run; two families need the same runs (`runsMatch`), run k with run k, else nothing is
 * measured and `why` says so. The margin is the one with the smallest |margin| over the runs, and names its run.
 */
import type { SweepInfo } from '../waveforms/spiceSweep';
import { runsMatch } from './alignRuns';
import { gainCrossingsSl, marginsAt, phaseCrossingsSl, pick, type BodeMarginsOptions, type BodeMarginsResult, type MarginCrossing, type Scan } from './bodeMargins';
import { chosenRuns } from './sweep';
import { isFamily } from './sweepView';
import { sliceStep, type Sl } from './worker/sliced';

/** A trace's frequencies, values and runs. */
export interface BodeRecord {
  x: Float64Array;
  y: Float64Array;
  sweep?: SweepInfo;
}

const nothing = (why: BodeMarginsResult['why']): BodeMarginsResult => ({ gm: null, pm: null, gmOthers: [], pmOthers: [], gmCount: 0, pmCount: 0, why });

/** The margins of the runs `include` (absent: every run) of gain `g` and phase `p`, at least one of them a family. */
export function* bodeRunsSl(g: BodeRecord, p: BodeRecord, include: readonly number[] | null, opts: BodeMarginsOptions): Sl<BodeMarginsResult> {
  const gf = isFamily(g.sweep) ? g.sweep : null;
  const pf = isFamily(p.sweep) ? p.sweep : null;
  if (gf && pf && !runsMatch(gf, pf)) return nothing('apart');
  const runs = chosenRuns((gf ?? pf)!.runs, include);
  if (runs.length === 0) return nothing('hidden');
  const cut = (r: BodeRecord, f: SweepInfo | null, k: number) => (f ? { x: r.x.subarray(f.runs[k].start, f.runs[k].start + f.runs[k].count), y: r.y.subarray(f.runs[k].start, f.runs[k].start + f.runs[k].count) } : r);
  const gms: MarginCrossing[] = [];
  const pms: MarginCrossing[] = [];
  let gmCount = 0;
  let pmCount = 0;
  // A plain trace is scanned once.
  let gx: Scan | null = null;
  let px: Scan | null = null;
  let work = 0;
  for (const k of runs) {
    const a = cut(g, gf, k);
    const b = cut(p, pf, k);
    if (gf || !gx) gx = yield* gainCrossingsSl(a.y, Math.min(a.x.length, a.y.length), opts.gainDb);
    if (pf || !px) px = yield* phaseCrossingsSl(b.y, Math.min(b.x.length, b.y.length), opts.phaseRad);
    const m = marginsAt(a.x, a.y, b.x, b.y, opts, gx, px, false);
    for (const c of m.gms) gms.push({ ...c, run: k });
    for (const c of m.pms) pms.push({ ...c, run: k });
    gmCount += px.count;
    pmCount += gx.count;
    work += (gf ? a.y.length : 0) + (pf ? b.y.length : 0) + gx.at.length + px.at.length;
    if (work >= sliceStep()) {
      work = 0;
      yield;
    }
  }
  const G = pick(gms);
  const P = pick(pms);
  return { gm: G.best, pm: P.best, gmOthers: G.others, pmOthers: P.others, gmCount, pmCount };
}
