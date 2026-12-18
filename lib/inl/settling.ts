/**
 * Settling of the INL & DNL analyser (step L2; docs/inl-dnl/research-steps.md §4, decision D7): the average
 * edge-aligned response of the visits, normalised by their steps, the z-score rule for the lead and trail trims, and an
 * exponential fit A·e^(−j/τ) of the median lead response for logs that settle over several readings. Framework-free.
 */
import { median, quantile } from './robust';
import type { AlignedResponse, SettlingProfile } from './types';

/** One visit for the profile: readings [start, end), the signed step into it and out of it (NaN at a boundary). */
export interface SettlingSpan {
  start: number;
  end: number;
  stepIn: number;
  stepOut: number;
}

export interface SettlingOptions {
  /** Tolerance of the settling time, in LSB (a step of the median size counts as one LSB); default 0.1. */
  tolLsb?: number;
  /** Lower bound of a visit's σ (the readings' resolution), so quantised quiet levels do not give infinite z. */
  sigmaFloor?: number;
  /** J at most (default 200). */
  maxOffsets?: number;
  intervalMs: number;
}

const emptyResponse = (J: number): AlignedResponse => ({
  median: new Float64Array(J + 1), p10: new Float64Array(J + 1), p90: new Float64Array(J + 1), outside: new Float64Array(J + 1), zMedian: new Float64Array(J + 1), visits: 0,
});

/**
 * The settling profile of a log's visits. Each long visit (at least 2J readings) gets a level line fitted by least
 * squares over its middle (the first and last min(J, len/4) readings left out, so slow drift is followed) and the σ of
 * its residuals within 5 robust σ (which also holds the low-frequency noise the line does not follow). For offsets
 * j = 0 … J after the edge (lead) and before the next edge (trail) the readings give z = (x − line)/σ_pred (σ widened
 * by the line's own uncertainty where it is extrapolated) and the remaining fraction of the step. The rule's trim
 * is the first j from which three offsets in a row have at most max(1 %, twice the share of the settled offsets, the
 * Poisson expectation + 3 of its σ + 1 visit) of the visits beyond 3σ and a median z, signed toward the other level,
 * within ±max(0.25, 3 standard errors of that median). With a median dwell under 16 readings the level has no slope,
 * a visit's σ is at least the visits' median σ, the rule looks at the offsets there are (j … min(j + 2, J)) and counts
 * the share beyond 3σ toward the other level less the share away from it.
 */
/**
 * K2 (BL519): the bar of |t| with ν degrees of freedom passed as often as |z| > 3 of a Gaussian (two-sided 0.27 %):
 * the Cornish–Fisher expansion of Student's t quantile in the normal one, z = 3, to the fourth order in 1/ν (within
 * 1 % of the exact quantile from ν = 4; ν under 4 is taken as 4). A visit's σ from a few dozen readings is itself
 * uncertain, so its extrapolated offsets pass 3σ several times as often as 0.27 % (1 % at 16 readings in the fit, 2.4 %
 * at 8):
 * against the bar of 3 the long rule took a settled reading for an unsettled one and trimmed 4–7 readings of a visit
 * of 30.
 */
export function tBar(nu: number): number {
  const v = Math.max(4, nu);
  return 3 + 7.5 / v + 17.25 / (v * v) + 30.1875 / (v * v * v) + 38.6016 / (v * v * v * v);
}

/** Readings of work between two yields of `settlingJob` (as the steps job's slices). */
const SETTLING_SLICE = 65_536;

/** Runs `settlingJob` to the end. */
export function settlingProfile(x: Float64Array, spans: readonly SettlingSpan[], opts: SettlingOptions): SettlingProfile {
  const job = settlingJob(x, spans, opts);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value as SettlingProfile;
  }
}

/**
 * L5: the settling profile in slices: yields its share done (0–1) after about `SETTLING_SLICE` readings or offsets of
 * work, so the steps job (and the worker's core) can pause; the same arithmetic in the same order as one call.
 */
export function* settlingJob(x: Float64Array, spans: readonly SettlingSpan[], opts: SettlingOptions): Generator<number, SettlingProfile, void> {
  const tolLsb = opts.tolLsb ?? 0.1;
  const floor = opts.sigmaFloor ?? 0;
  const lens = new Float64Array(spans.length);
  for (let k = 0; k < spans.length; k++) lens[k] = spans[k].end - spans[k].start;
  const medDwell = spans.length ? median(lens, spans.length) : 0;
  // Visits of under 16 readings: too few for a line and a σ of their own (see the rule below).
  const short = medDwell < 16;
  const J = Math.max(0, Math.min(opts.maxOffsets ?? 200, Math.floor(medDwell / 2)));
  const empty: SettlingProfile = {
    J, lead: emptyResponse(J), trail: emptyResponse(J), leadRule: 0, trailRule: 0, tauReadings: null, amplitude: null, settleReadings: null, settleS: null, tolLsb, leadTrim: 0, trailTrim: 0,
  };
  if (J < 1) return empty;
  // Level lines of the long visits.
  const used: number[] = [];
  for (let k = 0; k < spans.length; k++) if (spans[k].end - spans[k].start >= Math.max(4, 2 * J)) used.push(k);
  const V = used.length;
  if (!V) return empty;
  const A = new Float64Array(V);
  const B = new Float64Array(V);
  const C = new Float64Array(V);
  const S = new Float64Array(V);
  const D = new Float64Array(V);
  const Mn = new Float64Array(V);
  // K2 (BL519): the bar of |z| a settled reading passes as often as a Gaussian one passes 3 (0.27 %), per visit.
  const Zb = new Float64Array(V).fill(3);
  let maxLen = 0;
  for (const k of used) maxLen = Math.max(maxLen, spans[k].end - spans[k].start);
  const res = new Float64Array(maxLen);
  let work = 0;
  for (let u = 0; u < V; u++) {
    const sp = spans[used[u]];
    const len = sp.end - sp.start;
    work += 4 * len;
    if (work >= SETTLING_SLICE) {
      work = 0;
      yield (0.8 * u) / V;
    }
    const q = Math.min(J, len >> 2);
    const a = sp.start + q;
    const b = sp.end - q;
    const m = b - a;
    const c = (a + b - 1) / 2;
    let sx = 0;
    let sxy = 0;
    let sxx = 0;
    for (let i = a; i < b; i++) {
      const d = i - c;
      sx += x[i];
      sxy += d * x[i];
      sxx += d * d;
    }
    const level = sx / m;
    const slope = sxx > 0 && !short ? sxy / sxx : 0;
    for (let i = a; i < b; i++) res[i - a] = Math.abs(x[i] - level - slope * (i - c));
    let s = 1.4826 * median(res, m);
    if (!(s > 0)) {
      let sum = 0;
      for (let i = a; i < b; i++) sum += Math.abs(x[i] - level - slope * (i - c));
      s = (1.2533 * sum) / m;
    }
    // σ of the residuals within 5 robust σ (more efficient than the MAD alone).
    let s2 = 0;
    let k2 = 0;
    for (let i = a; i < b; i++) {
      const r = x[i] - level - slope * (i - c);
      if (Math.abs(r) <= 5 * s) {
        s2 += r * r;
        k2++;
      }
    }
    if (k2 > 2 && s2 > 0) s = Math.sqrt(s2 / (k2 - 2));
    if (!short) Zb[u] = tBar(k2 > 2 && s2 > 0 ? k2 - 2 : m);
    A[u] = level;
    B[u] = slope;
    C[u] = c;
    S[u] = Math.max(s, floor, 1e-300);
    D[u] = short ? 0 : sxx;
    Mn[u] = m;
  }
  if (short) {
    const pooled = median(Float64Array.from(S), V);
    for (let u = 0; u < V; u++) if (S[u] < pooled) S[u] = pooled;
  }
  const colR = new Float64Array(V);
  const colZ = new Float64Array(V);
  const excess = new Map<AlignedResponse, Float64Array>();
  function* side(lead: boolean): Generator<number, AlignedResponse, void> {
    const r = emptyResponse(J);
    const ex = new Float64Array(J + 1);
    excess.set(r, ex);
    let vis = 0;
    for (let u = 0; u < V; u++) {
      const sp = spans[used[u]];
      if (Number.isFinite(lead ? sp.stepIn : sp.stepOut)) vis++;
    }
    r.visits = vis;
    if (!vis) return r;
    for (let j = 0; j <= J; j++) {
      work += 8 * V;
      if (work >= SETTLING_SLICE) {
        work = 0;
        yield 0.8 + (0.1 * j) / (J + 1) + (lead ? 0 : 0.1);
      }
      let m = 0;
      let out = 0;
      let net = 0;
      for (let u = 0; u < V; u++) {
        const sp = spans[used[u]];
        // Remaining fraction of the step: (x − level)/(other level − level); other − level = −stepIn before, stepOut after.
        const toward = lead ? -sp.stepIn : sp.stepOut;
        if (!Number.isFinite(toward) || toward === 0) continue;
        const i = lead ? sp.start + j : sp.end - 1 - j;
        const dev = x[i] - (A[u] + B[u] * (i - C[u]));
        // z against the prediction interval of the extrapolated line.
        const d = i - C[u];
        const z = dev / (S[u] * Math.sqrt(1 + 1 / Mn[u] + (D[u] > 0 ? (d * d) / D[u] : 0)));
        if (Math.abs(z) > Zb[u]) {
          out++;
          net += z > 0 === toward > 0 ? 1 : -1;
        }
        colR[m] = dev / toward;
        colZ[m] = toward > 0 ? z : -z;
        m++;
      }
      r.outside[j] = out / m;
      ex[j] = net / m;
      r.zMedian[j] = median(colZ, m);
      r.median[j] = median(colR, m);
      r.p10[j] = quantile(colR, m, 0.1);
      r.p90[j] = quantile(colR, m, 0.9);
    }
    return r;
  }
  const lead = yield* side(true);
  const trail = yield* side(false);
  const rule = (r: AlignedResponse): number => {
    if (!r.visits) return 0;
    // The share beyond 3σ once settled (the second half of the offsets) sets the bar when the noise is not Gaussian.
    const tail = r.outside.slice(J >> 1);
    const base = median(tail, tail.length);
    // Counts beyond 3σ are Poisson-like: allow three of their standard deviations (and one more) above the expectation.
    const lambda = Math.max(0.0027, base) * r.visits;
    const allowed = Math.max(0.01, 2 * base, (lambda + 3 * Math.sqrt(lambda) + 1) / r.visits) + 1e-12;
    // The median of V standard normal z has a standard error of 1.2533/√V.
    const zTol = Math.max(0.25, (3 * 1.2533) / Math.sqrt(r.visits));
    const good = (j: number) => r.outside[j] <= allowed && Math.abs(r.zMedian[j]) <= zTol;
    if (short) {
      // A short visit's first and last readings are outside the few its level is taken from, so their share beyond
      // 3σ cannot be held against the inner offsets'; what tells a reading still on its way is that it lies toward
      // the other level: the share beyond 3σ toward it less the share beyond 3σ away from it.
      const ex = excess.get(r)!;
      // Leaving an offset out costs every visit a sixteenth of its readings or more, so it takes over 5 % of them.
      const bar = Math.max(0.05, (0.0027 * r.visits + 3 * Math.sqrt(0.0027 * r.visits) + 1) / r.visits);
      const good = (j: number) => ex[j] <= bar && Math.abs(r.zMedian[j]) <= zTol;
      for (let j = 0; j <= J; j++) if (good(j) && (j + 1 > J || good(j + 1)) && (j + 2 > J || good(j + 2))) return j;
      return J;
    }
    for (let j = 0; j + 2 <= J; j++) if (good(j) && good(j + 1) && good(j + 2)) return j;
    return J;
  };
  const leadRule = rule(lead);
  const trailRule = rule(trail);
  // Exponential fit of the median lead response while it stands clear of its own noise.
  let tauReadings: number | null = null;
  let amplitude: number | null = null;
  let settleReadings: number | null = null;
  if (lead.visits >= 3) {
    let m = 0;
    for (let u = 0; u < V; u++) {
      const sp = spans[used[u]];
      if (Number.isFinite(sp.stepIn) && sp.stepIn !== 0) colR[m++] = S[u] / Math.abs(sp.stepIn);
    }
    const noise = (1.2533 * median(colR, m)) / Math.sqrt(m);
    let sj = 0;
    let sy = 0;
    let sjj = 0;
    let sjy = 0;
    let pts = 0;
    for (let j = 0; j <= J; j++) {
      const y = lead.median[j];
      if (!(y > 3 * noise) || (j > 0 && y >= lead.median[j - 1])) break;
      const ly = Math.log(y);
      sj += j;
      sy += ly;
      sjj += j * j;
      sjy += j * ly;
      pts++;
    }
    if (pts >= 3) {
      const den = pts * sjj - sj * sj;
      const slope = den > 0 ? (pts * sjy - sj * sy) / den : 0;
      if (slope < 0) {
        tauReadings = -1 / slope;
        amplitude = Math.exp((sy - slope * sj) / pts);
        settleReadings = Math.max(0, tauReadings * Math.log(amplitude / tolLsb));
      }
    }
  }
  const settleS = settleReadings === null ? null : ((settleReadings + 0.5) * opts.intervalMs) / 1000;
  return {
    J, lead, trail, leadRule, trailRule, tauReadings, amplitude, settleReadings, settleS, tolLsb,
    leadTrim: Math.max(leadRule, settleReadings === null ? 0 : Math.ceil(settleReadings)),
    trailTrim: trailRule,
  };
}
