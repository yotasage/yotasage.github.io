/**
 * K27c (BL591): what a settling figure of the Export tab is of, kept in its options: `of` '' (every visit; with several
 * bands of visit lengths the one with the most readings, as the Analyser's chart starts), 'band' with `bandLen` (a
 * visit length: the band that holds it, so the figure finds its band again when the bands move) or 'step' with `atMs`,
 * the middle of the visit as stamped in the file. A time and not a number, so the figure stays on its visit when the
 * log is split differently (another threshold, a range, a visit joined by hand) or its times are corrected
 * (timeCorrection.ts: `atMs` is before the correction).
 */
import { trimsAt } from '../settlingBands';
import { correctTime, stampedTime, type AppliedTime } from '../timeCorrection';
import type { SettlingProfile, StepsResult } from '../types';
import type { OptionValue } from '../exportTab/doc';

export type SettlingOptions = Readonly<Record<string, OptionValue>>;
export type SettlingOf = { k: 'all' } | { k: 'band'; band: number } | { k: 'step'; visit: number };

const mid = (v: { startMs: number; endMs: number }) => (v.startMs + v.endMs) / 2;

/** The bands a figure can choose from (none with visits of one length). */
export const bandsOf = (sr: StepsResult) => (sr.resolved.bands && sr.resolved.bands.length > 1 && sr.settlingBands ? sr.resolved.bands : null);

/** The band the chart of `''` shows. */
export const mainBand = (sr: StepsResult): number => Math.max(0, sr.settlingBands?.indexOf(sr.settling) ?? 0);

/** The visit a stamped time is in, else the nearest one; −1 without visits. */
export function visitAt(sr: StepsResult, atMs: number, time?: AppliedTime | null): number {
  const t = correctTime(atMs, time, time?.t0Ms ?? 0);
  let best = -1;
  let far = Infinity;
  sr.visits.forEach((v, i) => {
    const d = Math.max(v.startMs - t, t - v.endMs, 0);
    if (d < far) {
      far = d;
      best = i;
    }
  });
  return best;
}

/** What the figure's options mean on this result. */
export function settlingOf(sr: StepsResult, o: SettlingOptions, time?: AppliedTime | null): SettlingOf {
  if (o.of === 'step' && typeof o.atMs === 'number') {
    const visit = visitAt(sr, o.atMs, time);
    if (visit >= 0) return { k: 'step', visit };
  }
  const bands = bandsOf(sr);
  if (o.of === 'band' && typeof o.bandLen === 'number' && bands) {
    let band = 0;
    while (band + 1 < bands.length && o.bandLen >= bands[band + 1].from) band++;
    return { k: 'band', band };
  }
  return { k: 'all' };
}

/** The options for visit `i` (its middle, as stamped), for band `k`, and for every visit. */
export const stepOptions = (sr: StepsResult, o: SettlingOptions, i: number, time?: AppliedTime | null): Record<string, OptionValue> =>
  ({ ...allOptions(o), of: 'step', atMs: stampedTime(mid(sr.visits[i]), time, time?.t0Ms ?? 0) });
export const bandOptions = (sr: StepsResult, o: SettlingOptions, k: number): Record<string, OptionValue> => ({ ...allOptions(o), of: 'band', bandLen: sr.resolved.bands![k].medianLen });
export function allOptions(o: SettlingOptions): Record<string, OptionValue> {
  const { of: _of, bandLen: _len, atMs: _at, ...rest } = o;
  return rest;
}

/** The visit "One step" starts at: the first of the usual length with an edge at both ends (InspectorSettling.tsx'). */
export function firstStep(sr: StepsResult): number {
  const vs = sr.visits;
  const bands = bandsOf(sr);
  const usual = bands ? bands[mainBand(sr)].medianLen / 2 : 0;
  return Math.max(0, vs.findIndex((v, i) => i > 0 && i + 1 < vs.length && v.end - v.start >= usual && Number.isFinite(v.stepIn) && Number.isFinite(vs[i + 1].stepIn)));
}

/** The profile drawn and the trims beside it; null while one step's profile (`step`, from the core) is not there. */
export function settlingShown(sr: StepsResult, of: SettlingOf, step: SettlingProfile | null): { profile: SettlingProfile; lead: number; trail: number } | null {
  const r = sr.resolved;
  if (of.k === 'step') {
    const v = sr.visits[of.visit];
    const [lead, trail] = trimsAt(r, v.end - v.start);
    return step ? { profile: step, lead, trail } : null;
  }
  if (of.k === 'band') return { profile: sr.settlingBands![of.band], lead: r.bands![of.band].lead, trail: r.bands![of.band].trail };
  return { profile: sr.settling, lead: r.leadTrim, trail: r.trailTrim };
}
