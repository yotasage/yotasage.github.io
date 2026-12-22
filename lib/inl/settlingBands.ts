/**
 * K2 (BL518): the settling trims per class of visit length. A log of two dwells (5 readings a code for a few runs, then
 * 120) had one lead and one trail trim for every visit, from the profile of all visits together: the rule of the more
 * numerous part (the short-visit rule under a median dwell of 16 readings, else the long one) decided for the other,
 * and a trail trim of 1 cheap on 120 readings cost a visit of 5 a quarter of its settled readings. Here the visits'
 * lengths fall into bands (as the dwell classes: sorted lengths apart by more than 1.5×, then bands of under
 * `MIN_BAND` whole visits or medians within a factor of 3 of a neighbour's joined to it), each band gets its own profile
 * and trims, and a visit takes the trims of the band its length falls in. A log of one band (the owner's logs) is
 * measured exactly as before: one profile of all its visits. Framework-free.
 */
import { settlingJob, settlingProfile, type SettlingSpan } from './settling';
import type { Edge, Segment, SettlingProfile, SettlingSetting, StepsResult, TrimBand } from './types';
import { CHUNK } from './work';

/** Whole visits (an edge at both ends) a band needs for a profile of its own. */
export const MIN_BAND = 32;

/** The trims the steps stage resolved: one pair, and with two bands or more the trims of each (`bands`). */
export interface Trims {
  leadTrim: number;
  trailTrim: number;
  bands?: TrimBand[];
}

/** The lead and trail trim of a visit of `len` readings (segment length). */
export function trimsAt(t: Trims, len: number): [number, number] {
  const b = t.bands;
  if (!b) return [t.leadTrim, t.trailTrim];
  let k = 0;
  while (k + 1 < b.length && len >= b[k + 1].from) k++;
  return [b[k].lead, b[k].trail];
}

/** Bands of the spans' lengths: the lower bound of each in readings (the first is 0); one band → `[0]`. */
export function lengthBands(spans: readonly SettlingSpan[]): number[] {
  const lens: number[] = [];
  for (const s of spans) if (Number.isFinite(s.stepIn) && Number.isFinite(s.stepOut)) lens.push(s.end - s.start);
  if (lens.length < 2 * MIN_BAND) return [0];
  lens.sort((a, b) => a - b);
  // Groups as the dwell classes: a length more than 1.5× the one before starts the next; [first, end) into `lens`.
  const g: Array<[number, number]> = [];
  for (let i = 0; i < lens.length; i++) {
    if (i && lens[i] <= 1.5 * lens[i - 1]) g[g.length - 1][1] = i + 1;
    else g.push([i, i + 1]);
  }
  const med = (k: number) => lens[(g[k][0] + g[k][1]) >> 1];
  const join = (k: number) => {
    g[k][1] = g[k + 1][1];
    g.splice(k + 1, 1);
  };
  for (;;) {
    // The smallest group under MIN_BAND joins its neighbour nearer in length.
    let s = -1;
    for (let k = 0; k < g.length; k++) if (g[k][1] - g[k][0] < MIN_BAND && (s < 0 || g[k][1] - g[k][0] < g[s][1] - g[s][0])) s = k;
    if (s >= 0 && g.length > 1) {
      const left = s > 0 ? Math.log(med(s) / med(s - 1)) : Infinity;
      const right = s + 1 < g.length ? Math.log(med(s + 1) / med(s)) : Infinity;
      join(left <= right ? s - 1 : s);
      continue;
    }
    // Then the two neighbours nearest in median length, while within a factor of 3.
    let best = -1;
    for (let k = 0; k + 1 < g.length; k++) if (med(k + 1) < 3 * med(k) && (best < 0 || med(k + 1) / med(k) < med(best + 1) / med(best))) best = k;
    if (best < 0) break;
    join(best);
  }
  // A band starts halfway (geometrically) between the longest of the band below and its own shortest.
  return g.map((r, k) => (k ? Math.ceil(Math.sqrt(lens[g[k - 1][1] - 1] * lens[r[0]])) : 0));
}

/**
 * K27a (BL591): the settling of one step: visit `i`'s own responses after the edge before it and before the edge after
 * it, against the level of its own middle (`settlingProfile` of that visit alone, so the median and the 10–90 % band
 * are its readings). Its σ is at least the log's quietest noise block, as a quiet stretch of a few equal readings says
 * nothing. Null for a visit under 4 readings. A single step has no fitted τ (the fit takes the median of three or more).
 */
export function visitSettling(x: Float64Array, steps: StepsResult, i: number, intervalMs: number, tolLsb = 0.1): SettlingProfile | null {
  const v = steps.visits[i];
  if (!v || v.end - v.start < 4) return null;
  const stepV = (at: number) => steps.edges.find((e) => e.at === at)?.stepV ?? NaN;
  const own = Number.isFinite(v.stepIn) ? v.stepIn : stepV(v.start);
  return settlingProfile(x, [{ start: v.start, end: v.end, stepIn: own, stepOut: stepV(v.end) }], { tolLsb, sigmaFloor: steps.noise.min, intervalMs });
}

export interface SettlingStageResult {
  /** The profile shown: that of the band with the most readings (all visits with one band). */
  settling: SettlingProfile;
  /** K27a (BL591): every band's profile, with two bands or more. */
  settlingBands?: SettlingProfile[];
  trims: Trims;
}

/**
 * The settling stage of the steps job: the visit segments' spans, their bands, a profile per band (yielding the
 * share done), and the trims: per band in `auto`, from the times when `fixed`.
 */
export function* settlingStage(
  x: Float64Array, segments: readonly Segment[], edges: readonly Edge[], setting: SettlingSetting, opts: { sigmaFloor: number; intervalMs: number },
): Generator<number, SettlingStageResult, void> {
  // K25b (BL248): a yield every `CHUNK` edges and segments.
  const at = new Map<number, Edge>();
  for (let k = 0; k < edges.length; k++) {
    if (k % CHUNK === CHUNK - 1) yield 0;
    at.set(edges[k].at, edges[k]);
  }
  const spans: SettlingSpan[] = [];
  for (let k = 0; k < segments.length; k++) {
    if (k % CHUNK === CHUNK - 1) yield 0;
    const s = segments[k];
    if (s.kind !== 'visit') continue;
    spans.push({ start: s.start, end: s.end, stepIn: at.get(s.start)?.stepV ?? NaN, stepOut: at.get(s.end)?.stepV ?? NaN });
  }
  yield 0;
  const auto = setting.mode === 'auto';
  const so = { tolLsb: auto ? setting.tolLsb : 0.1, sigmaFloor: opts.sigmaFloor, intervalMs: opts.intervalMs };
  const from = auto ? lengthBands(spans) : [0];
  yield 0;
  const parts: SettlingSpan[][] = from.map(() => []);
  for (const sp of spans) {
    let k = 0;
    while (k + 1 < from.length && sp.end - sp.start >= from[k + 1]) k++;
    parts[k].push(sp);
  }
  const profiles: SettlingProfile[] = [];
  const reads = parts.map((p) => p.reduce((a, s) => a + s.end - s.start, 0));
  const total = reads.reduce((a, b) => a + b, 0) || 1;
  let done = 0;
  for (let k = 0; k < parts.length; k++) {
    const job = settlingJob(x, parts[k], so);
    for (;;) {
      const r = job.next();
      if (r.done) {
        profiles.push(r.value as SettlingProfile);
        break;
      }
      yield (done + (r.value as number) * reads[k]) / total;
    }
    done += reads[k];
  }
  let dom = 0;
  for (let k = 1; k < reads.length; k++) if (reads[k] > reads[dom]) dom = k;
  const settling = profiles[dom];
  if (!auto) {
    const iv = opts.intervalMs > 0 ? opts.intervalMs : 1000;
    const lead = Math.max(0, Math.ceil((setting.leadS * 1000) / iv - 1e-9));
    const trail = Math.max(0, Math.ceil((setting.trailS * 1000) / iv - 1e-9));
    return { settling, trims: { leadTrim: lead, trailTrim: trail } };
  }
  if (profiles.length === 1) return { settling, trims: { leadTrim: settling.leadTrim, trailTrim: settling.trailTrim } };
  const bands: TrimBand[] = profiles.map((p, k) => {
    const lens = Float64Array.from(parts[k], (s) => s.end - s.start).sort();
    return { from: from[k], medianLen: lens.length ? lens[lens.length >> 1] : 0, visits: parts[k].length, lead: p.leadTrim, trail: p.trailTrim };
  });
  // The longer visits' profile sees more offsets and takes each level from more settled readings: a band trims at
  // least the lead and at most the trail of the bands above it (a short band's own rule, its level from two or three
  // readings, took a slow edge's second reading for settled and its own last readings for unsettled).
  for (let k = bands.length - 2; k >= 0; k--) {
    bands[k].lead = Math.max(bands[k].lead, bands[k + 1].lead);
    bands[k].trail = Math.min(bands[k].trail, bands[k + 1].trail);
  }
  return { settling, settlingBands: profiles, trims: { leadTrim: bands[dom].lead, trailTrim: bands[dom].trail, bands } };
}
