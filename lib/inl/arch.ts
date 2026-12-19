/**
 * L13a (F19, F21, F27): the DAC architecture view of the INL & DNL analyser, framework-free, fed from the core's
 * results (docs/inl-dnl/milestones.md "L13a"; definitions in notes-L13a.md).
 *
 * - **Major carries**: for a binary DAC of n bits, the steps c − 1 → c where bit k carries (…0111 → …1000, c mod
 *   2^(k+1) = 2^k, k ≥ 1), grouped per bit with their DNL on the table's chosen line, its uncertainty, and the DNL the
 *   bit weights (lib/inl/bitweights.ts) predict there: step = w_k − Σ_{i<k} w_i, DNL = step / LSB − 1. With typed
 *   thermometer MSBs (s of them, B = n − s binary bits) the segment boundaries c = j·2^B are listed as well: step =
 *   w_seg(j) − Σ_{i<B} w_i.
 * - **Noise and effective resolution**: the per-code σ of one reading (L8c's `noisePoints`: the readings-weighted median
 *   of its visits' σ) and the effective resolution in bits = log2(span / σ), with span the measured output range from
 *   the lowest to the highest measured code. research-methods.md defines no effective resolution; this is the usual ADC
 *   datasheet convention (RMS noise), with the noise-free resolution log2(span / (6.6·σ)) beside it (peak to peak of
 *   Gaussian noise, 99.9 %), and the level resolution log2(span / u) from each pooled level's standard uncertainty u
 *   (what the averaged level resolves, run-to-run included). Overall σ is the RMS of the per-code σ.
 * - **Averaging time (F21)**: per code, the overlapping Allan deviation and the batch-means standard error of the mean
 *   against the averaging time τ = m·τ₀ (τ₀ the log's median reading interval) of its longest visits, on the longest
 *   contiguous kept stretch of each visit's settled readings (readings beyond the steps stage's clipping are kept: the
 *   stretch must be contiguous in time). Cost is bounded: at most `ALLAN_LIMITS.visitsPerCode` visits per code, each
 *   stretch cut to its middle `seriesMax` readings, and `totalMax` readings over all codes (codes thinned evenly when
 *   more, the ends and mid-scale kept); m on a grid of 2 per octave up to N/4: O(N · 2·log2 N) per series.
 * - **Polynomial INL (F27)**: least squares of the chosen line's INL (LSB) on 1, x, x² (and x³) with
 *   x = (code − centre)/half-range ∈ [−1, 1], the coefficients in x, the residual RMS and the share explained,
 *   1 − rms residual / rms INL (as the bit weights' `explained`).
 */
import type { BitWeightFit, BitWeightResult } from './bitweights';
import { archHints, type Hint } from './hints';
import type { LevelsResult } from './levelTypes';
import type { LinearityTable, LineResult } from './linearityTypes';
import { noiseFit, noisePoints, type NoiseFit } from './noise';
import type { PairResult } from './pairTypes';
import type { LogView, SampleMask, StepsResult } from './types';
import { allanCurve, allanGrid, NOISE_FREE_FACTOR } from './allanCore';
import { allanBounds, allanClip, allanCurveKept, allanNoiseId, type AllanCi } from './allanStats';
import { polyChoice, type PolyChoice } from './polyChoice';
import { drain, type Work } from './work';

export { allanCurve, allanGrid, NOISE_FREE_FACTOR } from './allanCore';

// ---- Major carries ----

export interface CarryStep {
  code: number;
  prevCode: number;
  /** DNL of the step on the chosen line (LSB), its standard uncertainty and 95 % coverage factor. */
  dnl: number;
  u: number;
  k: number;
  /** DNL minus the bit weights' prediction (NaN without weights). */
  residualLsb: number;
}

export interface CarryMove {
  run: number;
  against: number;
  deltaV: number;
  deltaLsb: number;
  z: number;
}

export interface CarryGroup {
  /** `carry` of binary bit `index` (k ≥ 1) or `segment` boundary `index` j (c = j·2^B). */
  kind: 'carry' | 'segment';
  index: number;
  /** Bits that switch at the step (k + 1 for a carry; B + 1 for a segment boundary). */
  order: number;
  /** Transitions of this kind inside the measured code range, and those measured (both codes, no gap). */
  count: number;
  measured: number;
  /** The measured steps, sorted by code; the 64 with the largest |DNL| when more (`truncated`). */
  steps: CarryStep[];
  truncated: boolean;
  /** The step with the largest |DNL| and the mean DNL of the measured steps. */
  worst: CarryStep | null;
  meanDnl: number;
  /** DNL the combined bit weights predict at these steps (LSB; NaN without weights). */
  predictedLsb: number;
  /** The weight that explains it (bit k, or segment j): its error against nominal and uncertainty (LSB). */
  weightErrorLsb: number;
  weightErrorU: number;
  /** The weight's change between runs (each included run against the one before it). */
  moves: CarryMove[];
}

export interface CarryResult {
  bits: number;
  thermometerMsbs: number;
  binaryBits: number;
  /** Top bit first, then the segment boundaries (segmented: boundaries first, then the binary carries). */
  groups: CarryGroup[];
  /** The step of the table's largest |DNL| when it is a carry or segment step (else null). */
  maxDnlAt: { kind: CarryGroup['kind']; index: number; code: number; prevCode: number; dnl: number } | null;
  /** The line the DNL is on. */
  line: LineResult['kind'] | null;
}

const STEPS_MAX = 64;

function weightOf(fit: BitWeightFit | null, kind: 'bit' | 'segment', index: number) {
  return fit?.weights.find((w) => w.kind === kind && w.index === index) ?? null;
}

/** Major-carry steps and segment boundaries of a table, with the bit weights that explain them. */
export function carrySteps(table: LinearityTable, bw: BitWeightResult | null, settings: { bits?: number | null; thermometerMsbs?: number } = {}): CarryResult {
  const line = table.chosen ?? table.terminal;
  const codes = table.levels.map((l) => l.code);
  let lo = codes.length ? Infinity : 0;
  let hi = codes.length ? -Infinity : 0;
  for (const c of codes) {
    if (c < lo) lo = c;
    if (c > hi) hi = c;
  }
  const fit = bw?.combined ?? null;
  const bits = fit?.bits ?? settings.bits ?? Math.max(1, Math.ceil(Math.log2(hi + 1)));
  const s = fit?.thermometerMsbs ?? Math.max(0, Math.min(bits, settings.thermometerMsbs ?? 0));
  const B = bits - s;
  const out: CarryResult = { bits, thermometerMsbs: s, binaryBits: B, groups: [], maxDnlAt: null, line: line?.kind ?? null };
  if (!line) return out;
  const stepAt = new Map<number, number>();
  table.steps.forEach((st, i) => {
    if (st.prevCode === st.code - 1 && !st.gap) stepAt.set(st.code, i);
  });
  const lsb = line.lsb;
  const sumBelow = (k: number) => {
    let x = 0;
    for (let i = 0; i < k; i++) {
      const w = weightOf(fit, 'bit', i);
      if (!w) return NaN;
      x += w.weightV;
    }
    return x;
  };
  const group = (kind: CarryGroup['kind'], index: number, order: number, codeList: number[], topV: number, w: ReturnType<typeof weightOf>, below: number): CarryGroup => {
    const predictedLsb = fit && w ? (topV - below) / lsb - 1 : NaN;
    const all: CarryStep[] = [];
    for (const c of codeList) {
      const i = stepAt.get(c);
      if (i === undefined) continue;
      const dnl = line.dnl[i];
      all.push({ code: c, prevCode: c - 1, dnl, u: line.dnlU[i], k: line.dnlK[i], residualLsb: dnl - predictedLsb });
    }
    let worst: CarryStep | null = null;
    let sum = 0;
    for (const st of all) {
      sum += st.dnl;
      if (!worst || Math.abs(st.dnl) > Math.abs(worst.dnl)) worst = st;
    }
    const steps = all.length > STEPS_MAX ? [...all].sort((a, b) => Math.abs(b.dnl) - Math.abs(a.dnl)).slice(0, STEPS_MAX).sort((a, b) => a.code - b.code) : all;
    const moves: CarryMove[] = [];
    const wk = kind === 'carry' ? 'bit' : 'segment';
    for (const ch of bw?.changes ?? []) {
      const m = ch.changes.find((x) => x.kind === wk && x.index === index);
      if (m) moves.push({ run: ch.run, against: ch.against, deltaV: m.deltaV, deltaLsb: m.deltaLsb, z: m.z });
    }
    return {
      kind, index, order, count: codeList.length, measured: all.length, steps, truncated: all.length > STEPS_MAX, worst,
      meanDnl: all.length ? sum / all.length : NaN, predictedLsb, weightErrorLsb: w ? w.errorLsb : NaN, weightErrorU: w ? w.errorU : NaN, moves,
    };
  };
  // Segment boundaries c = j·2^B (j = 1 … 2^s − 1) inside the measured range.
  if (s > 0) {
    const below = sumBelow(B);
    for (let j = 2 ** s - 1; j >= 1; j--) {
      const c = j * 2 ** B;
      if (c <= lo || c > hi) continue;
      const w = weightOf(fit, 'segment', j);
      out.groups.push(group('segment', j, B + 1, [c], w ? w.weightV : NaN, w, below));
    }
  }
  // Binary carries of bit k ≥ 1: c mod 2^(k+1) = 2^k, top bit first (inside one segment when segmented).
  for (let k = B - 1; k >= 1; k--) {
    const list: number[] = [];
    const period = 2 ** (k + 1);
    const first = Math.ceil((lo + 1 - 2 ** k) / period) * period + 2 ** k;
    for (let c = Math.max(first, 2 ** k); c <= hi; c += period) if (c > lo) list.push(c);
    if (!list.length) continue;
    const w = weightOf(fit, 'bit', k);
    out.groups.push(group('carry', k, k + 1, list, w ? w.weightV : NaN, w, sumBelow(k)));
  }
  const m = line.maxDnl;
  if (m) {
    for (const g of out.groups) {
      if (g.steps.some((st) => st.code === m.code && st.prevCode === m.prevCode)) {
        out.maxDnlAt = { kind: g.kind, index: g.index, code: m.code, prevCode: m.prevCode, dnl: m.value };
        break;
      }
    }
  }
  return out;
}

// ---- Noise and effective resolution ----

export interface ResolutionCode {
  code: number;
  /** σ of one reading (V), log2(span/σ), log2(span/(6.6σ)), and log2(span/u) of the pooled level (NaN when unknown). */
  sigmaV: number;
  bits: number;
  noiseFreeBits: number;
  levelBits: number;
}

export interface ResolutionResult {
  /** Measured output range from the lowest to the highest measured code (V, positive). */
  spanV: number;
  codes: ResolutionCode[];
  /** RMS of the per-code σ and the overall effective and noise-free resolution from it; the median level resolution. */
  sigmaV: number;
  bits: number;
  noiseFreeBits: number;
  levelBits: number;
  /** The per-code σ against |V| (L8c's fit), null with fewer than 3 codes. */
  fit: NoiseFit | null;
}

/** Effective resolution from per-code σ (codes sorted or not; NaN σ left out). */
export function resolution(table: LinearityTable, codes: ArrayLike<number>, codeX: ArrayLike<number>, codeSigma: ArrayLike<number>): ResolutionResult {
  const lv = table.levels;
  let spanV = NaN;
  if (lv.length >= 2) {
    let a = lv[0];
    let b = lv[0];
    for (const l of lv) {
      if (l.code < a.code) a = l;
      if (l.code > b.code) b = l;
    }
    spanV = Math.abs(b.value - a.value);
  }
  const uOf = new Map(lv.map((l) => [l.code, l.u]));
  const out: ResolutionCode[] = [];
  let s2 = 0;
  let n = 0;
  for (let i = 0; i < codes.length; i++) {
    const sg = codeSigma[i];
    if (!Number.isFinite(sg) || !(sg > 0)) continue;
    const u = uOf.get(codes[i]);
    out.push({ code: codes[i], sigmaV: sg, bits: Math.log2(spanV / sg), noiseFreeBits: Math.log2(spanV / (NOISE_FREE_FACTOR * sg)), levelBits: u !== undefined && u > 0 ? Math.log2(spanV / u) : NaN });
    s2 += sg * sg;
    n++;
  }
  out.sort((p, q) => p.code - q.code);
  const sigmaV = n ? Math.sqrt(s2 / n) : NaN;
  const lb = lv.map((l) => (l.u > 0 ? Math.log2(spanV / l.u) : NaN)).filter(Number.isFinite).sort((p, q) => p - q);
  const levelBits = lb.length ? (lb.length % 2 ? lb[(lb.length - 1) / 2] : (lb[lb.length / 2 - 1] + lb[lb.length / 2]) / 2) : NaN;
  return {
    spanV, codes: out, sigmaV, bits: Math.log2(spanV / sigmaV), noiseFreeBits: Math.log2(spanV / (NOISE_FREE_FACTOR * sigmaV)), levelBits,
    fit: noiseFit(codeX, codeSigma),
  };
}

/** Per-code σ of a pair's differential: the count-weighted median of its consistent paired visits' σ of P − N. */
export function pairDiffNoise(pair: PairResult): { codes: Float64Array; codeX: Float64Array; codeSigma: Float64Array } {
  const codes: number[] = [];
  const xs: number[] = [];
  const ss: number[] = [];
  for (const pc of pair.codes) {
    const v: number[] = [];
    const w: number[] = [];
    let sx = 0;
    for (const i of pc.pairs) {
      const p = pair.pairs[i];
      if (!p || !(p.count >= 3) || !Number.isFinite(p.diffSigma)) continue;
      v.push(p.diffSigma);
      w.push(p.count - 1);
      sx += p.diff;
    }
    if (!v.length) continue;
    const idx = v.map((_, i) => i).sort((p, q) => v[p] - v[q]);
    const total = w.reduce((a, b) => a + b, 0);
    let acc = 0;
    let med = v[idx[idx.length - 1]];
    for (const i of idx) {
      acc += w[i];
      if (acc >= total / 2) {
        med = v[i];
        break;
      }
    }
    codes.push(pc.code);
    xs.push(sx / v.length);
    ss.push(med);
  }
  return { codes: Float64Array.from(codes), codeX: Float64Array.from(xs), codeSigma: Float64Array.from(ss) };
}

// ---- Averaging time: Allan deviation and batch means (F21) ----

export const ALLAN_LIMITS = Object.freeze({ visitsPerCode: 3, seriesMin: 16, seriesMax: 32768, totalMax: 1 << 20 });

export interface AllanSeriesSpec {
  code: number;
  visit: number;
  run: number;
  /** Sample range [from, to) of the view: the middle of the visit's longest contiguous kept settled stretch. */
  from: number;
  to: number;
  /** Readings of the whole stretch before the cut. */
  stretch: number;
}

export interface AllanCurve {
  code: number;
  visit: number;
  run: number;
  n: number;
  stretch: number;
  /** τ₀ (s; NaN without times) and the σ of the series' readings (V). */
  tau0S: number;
  sigmaV: number;
  m: Int32Array;
  tauS: Float64Array;
  /** Overlapping Allan deviation (V), batch-means SE of the mean (V) and its ratio to σ/√N (1 for white noise). */
  adev: Float64Array;
  bmSe: Float64Array;
  bmRatio: Float64Array;
  /** The smallest Allan deviation; `atEdge` when it is at the largest m (averaging still helps there). */
  min: { m: number; tauS: number; adev: number; atEdge: boolean };
  /** K7 (BL286): noise type, equivalent degrees of freedom and 95 % bounds per m, and the clipping (allanStats.ts). */
  ci?: AllanCi;
}

/** K7 (BL286): the steps stage's clipping on the series (`clipSigma`, 5 as its default) is counted always and applied
 *  only with `clip` (off by default, so the curves are those of L13a); `level` the bounds' coverage (0.95). */
export interface AllanOptions {
  clipSigma?: number;
  clip?: boolean;
  level?: number;
}

export interface AllanResult {
  /** Per code (sorted), its curves, longest visit first. */
  codes: Array<{ code: number; curves: AllanCurve[] }>;
  /** The mid-scale code (the measured code nearest ⌈(lo + hi)/2⌉) and the readings used over all series. */
  midCode: number | null;
  readings: number;
  /** Codes left out to keep `totalMax`, series cut to `seriesMax`. */
  thinned: number;
  cut: number;
}

/** The longest contiguous run of samples kept by `mask` inside [a, b) with finite values. */
function longestKept(view: LogView, mask: SampleMask, a: number, b: number): [number, number] {
  let best: [number, number] = [a, a];
  for (let r = 0; r < mask.starts.length; r++) {
    const s0 = Math.max(a, mask.starts[r]);
    const e0 = Math.min(b, mask.ends[r]);
    if (e0 <= s0) continue;
    let s = s0;
    for (let i = s0; i <= e0; i++) {
      if (i === e0 || !Number.isFinite(view.values[i])) {
        if (i - s > best[1] - best[0]) best = [s, i];
        s = i + 1;
      }
    }
  }
  return best;
}

/** The series to analyse: up to `visitsPerCode` longest visits per measured code, bounded in readings (see the header). */
export function allanPlan(view: LogView, mask: SampleMask, steps: StepsResult, levels: LevelsResult): { specs: AllanSeriesSpec[]; midCode: number | null; thinned: number; cut: number } {
  const L = ALLAN_LIMITS;
  const byCode = new Map<number, AllanSeriesSpec[]>();
  let cut = 0;
  for (let i = 0; i < steps.visits.length; i++) {
    const a = levels.visits[i];
    if (!a || a.level < 0 || a.role === 'excluded' || a.role === 'empty') continue;
    const code = levels.levels[a.level]?.code;
    if (code === undefined) continue;
    const v = steps.visits[i];
    const [s, e] = longestKept(view, mask, v.settledStart, v.settledEnd);
    const len = e - s;
    if (len < L.seriesMin) continue;
    const list = byCode.get(code) ?? [];
    list.push({ code, visit: i, run: a.run, from: s, to: e, stretch: len });
    byCode.set(code, list);
  }
  const codes = [...byCode.keys()].sort((p, q) => p - q);
  for (const c of codes) {
    const list = byCode.get(c)!.sort((p, q) => q.stretch - p.stretch || p.visit - q.visit).slice(0, L.visitsPerCode);
    for (const sp of list) {
      if (sp.to - sp.from > L.seriesMax) {
        const mid = (sp.from + sp.to) >> 1;
        sp.from = mid - (L.seriesMax >> 1);
        sp.to = sp.from + L.seriesMax;
        cut++;
      }
    }
    byCode.set(c, list);
  }
  const midCode = codes.length ? codes.reduce((b, c) => (Math.abs(c - Math.ceil((codes[0] + codes[codes.length - 1]) / 2)) < Math.abs(b - Math.ceil((codes[0] + codes[codes.length - 1]) / 2)) ? c : b), codes[0]) : null;
  const total = codes.reduce((t, c) => t + byCode.get(c)!.reduce((u, sp) => u + sp.to - sp.from, 0), 0);
  let keep = codes;
  if (total > L.totalMax) {
    // Thin evenly by a stride; the ends and the mid-scale code stay.
    const stride = Math.ceil(total / L.totalMax);
    keep = codes.filter((c, i) => i % stride === 0 || i === codes.length - 1 || c === midCode);
  }
  const specs: AllanSeriesSpec[] = [];
  for (const c of keep) specs.push(...byCode.get(c)!);
  return { specs, midCode, thinned: codes.length - keep.length, cut };
}

/** One series' curve. */
export function allanOf(view: LogView, spec: AllanSeriesSpec, opts: AllanOptions = {}): AllanCurve {
  return allanOfSeries(view.values.subarray(spec.from, spec.to), spec, view.intervalMs, opts);
}

/** The curve of a series y read every `intervalMs` (a log's stretch, or a pair's P − N: pairAllan.ts). */
export function allanOfSeries(y: Float64Array, spec: { code: number; visit: number; run: number; stretch: number }, intervalMs: number, opts: AllanOptions = {}): AllanCurve {
  const ms = allanGrid(y.length);
  const clipSigma = opts.clipSigma ?? 5;
  const cl = allanClip(y, clipSigma);
  const keep = opts.clip && cl.beyond > 0 ? cl.keep : null;
  const r = keep ? allanCurveKept(y, keep, ms) : allanCurve(y, ms);
  const terms = keep ? (r as ReturnType<typeof allanCurveKept>).terms : Float64Array.from(ms, (m) => y.length - 2 * m + 1);
  const alpha = allanNoiseId(y, keep, ms);
  const level = opts.level ?? 0.95;
  const b = allanBounds(r.adev, ms, alpha, terms, level);
  const tau0S = intervalMs > 0 ? intervalMs / 1000 : NaN;
  const tauS = Float64Array.from(ms, (m) => m * tau0S);
  let best = 0;
  for (let q = 1; q < ms.length; q++) if (r.adev[q] < r.adev[best]) best = q;
  return {
    code: spec.code, visit: spec.visit, run: spec.run, n: y.length, stretch: spec.stretch, tau0S, sigmaV: r.sigma, m: ms, tauS,
    adev: r.adev, bmSe: r.bmSe, bmRatio: r.bmRatio,
    min: ms.length ? { m: ms[best], tauS: tauS[best], adev: r.adev[best], atEdge: best === ms.length - 1 } : { m: NaN, tauS: NaN, adev: NaN, atEdge: false },
    ci: { alpha, edf: b.edf, lo: b.lo, hi: b.hi, level, beyond: cl.beyond, clipped: keep !== null, clipSigma },
  };
}

/** Curves grouped by code, longest visit first. */
export function allanResult(curves: AllanCurve[], plan: { midCode: number | null; thinned: number; cut: number }): AllanResult {
  const by = new Map<number, AllanCurve[]>();
  let readings = 0;
  for (const c of curves) {
    readings += c.n;
    const l = by.get(c.code) ?? [];
    l.push(c);
    by.set(c.code, l);
  }
  const codes = [...by.keys()].sort((p, q) => p - q).map((code) => ({ code, curves: by.get(code)!.sort((p, q) => q.stretch - p.stretch || p.visit - q.visit) }));
  return { codes, midCode: plan.midCode, readings, thinned: plan.thinned, cut: plan.cut };
}

// ---- Polynomial INL (F27) ----

export interface PolyFit {
  degree: 2 | 3;
  /** INL (LSB) ≈ Σ coef[j]·x^j, x = (code − centre)/half. */
  coef: number[];
  centre: number;
  half: number;
  rmsResidual: number;
  rmsInl: number;
  /** 1 − rms residual / rms INL. */
  explained: number;
  /** Residual INL per level (LSB), in the table's level order. */
  residual: Float64Array;
}

export interface PolyResult {
  line: LineResult['kind'] | null;
  fits: PolyFit[];
  /** K7 (BL287): the fit weighted by each code's INL uncertainty, its order by the F-test (polyChoice.ts). */
  chosen?: PolyChoice | null;
}

/** Least squares of y on 1, x, …, x^d by the normal equations in the scaled x (well conditioned for d ≤ 3). */
function polyLsq(x: number[], y: number[], d: number): number[] | null {
  const p = d + 1;
  const a = new Float64Array(p * p);
  const r = new Float64Array(p);
  const pw = new Float64Array(2 * d + 1);
  for (let i = 0; i < x.length; i++) {
    let t = 1;
    for (let k = 0; k <= 2 * d; k++) {
      pw[k] = t;
      t *= x[i];
    }
    for (let j = 0; j < p; j++) {
      r[j] += pw[j] * y[i];
      for (let k = 0; k < p; k++) a[j * p + k] += pw[j + k];
    }
  }
  // Gaussian elimination with partial pivoting.
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let i = c + 1; i < p; i++) if (Math.abs(a[i * p + c]) > Math.abs(a[piv * p + c])) piv = i;
    if (!(Math.abs(a[piv * p + c]) > 1e-12 * Math.abs(a[0]))) return null;
    if (piv !== c) {
      for (let k = 0; k < p; k++) [a[c * p + k], a[piv * p + k]] = [a[piv * p + k], a[c * p + k]];
      [r[c], r[piv]] = [r[piv], r[c]];
    }
    for (let i = c + 1; i < p; i++) {
      const f = a[i * p + c] / a[c * p + c];
      for (let k = c; k < p; k++) a[i * p + k] -= f * a[c * p + k];
      r[i] -= f * r[c];
    }
  }
  const b = new Array<number>(p).fill(0);
  for (let i = p - 1; i >= 0; i--) {
    let s = r[i];
    for (let k = i + 1; k < p; k++) s -= a[i * p + k] * b[k];
    b[i] = s / a[i * p + i];
  }
  return b;
}

/** K7p (BL286, BL287): the averaging and polynomial choices the page sends (protocol `arch`); each left out is the
 *  default (no clipping on the Allan series, the F-test, free ends). */
export interface ArchSettings {
  allanClip?: boolean;
  polySelect?: 'ftest' | 'aic';
  polyEnds?: boolean;
}

/** 2nd- and 3rd-order fits of the chosen line's INL against code (a fit needs at least degree + 2 codes). */
export function polyInl(table: LinearityTable, s: ArchSettings = {}): PolyResult {
  const line = table.chosen ?? table.terminal;
  const out: PolyResult = { line: line?.kind ?? null, fits: [], chosen: null };
  if (!line) return out;
  const codes = table.levels.map((l) => l.code);
  let lo = Infinity;
  let hi = -Infinity;
  for (const c of codes) {
    if (c < lo) lo = c;
    if (c > hi) hi = c;
  }
  const centre = (lo + hi) / 2;
  const half = (hi - lo) / 2 || 1;
  const x = codes.map((c) => (c - centre) / half);
  const y = Array.from(line.inl);
  let s2 = 0;
  for (const v of y) s2 += v * v;
  const rmsInl = Math.sqrt(s2 / y.length);
  for (const d of [2, 3] as const) {
    if (y.length < d + 2) continue;
    const coef = polyLsq(x, y, d);
    if (!coef) continue;
    const residual = new Float64Array(y.length);
    let r2 = 0;
    for (let i = 0; i < y.length; i++) {
      let f = 0;
      for (let j = d; j >= 0; j--) f = f * x[i] + coef[j];
      residual[i] = y[i] - f;
      r2 += residual[i] ** 2;
    }
    const rmsResidual = Math.sqrt(r2 / y.length);
    out.fits.push({ degree: d, coef, centre, half, rmsResidual, rmsInl, explained: rmsInl > 0 ? 1 - rmsResidual / rmsInl : NaN, residual });
  }
  out.chosen = polyChoice(table, { ...(s.polySelect ? { select: s.polySelect } : {}), ...(s.polyEnds ? { endpoints: true } : {}) });
  return out;
}

// ---- Together ----

export interface ArchResult {
  carries: CarryResult;
  resolution: ResolutionResult;
  /** Null for a pair's differential (its curves are in `diffAllan`, K7). */
  allan: AllanResult | null;
  /** K7 (BL285): a pair's differential, P − N of its paired readings (pairAllan.ts); absent for a log. */
  diffAllan?: AllanResult | null;
  poly: PolyResult;
  /** Plain observations as keys with their numbers (lib/inl/hints.ts). */
  hints: Hint[];
  ms: number;
}

/** A log's architecture view from its steps, levels, linearity table and bit weights (Allan curves given). */
export function analyseArch(input: { table: LinearityTable; bitWeights: BitWeightResult | null; steps: StepsResult; levels: LevelsResult; allan: AllanResult | null; settings?: ArchSettings }): ArchResult {
  return drain(analyseArchJob(input));
}

/** `analyseArch` with a yield between its parts (K4): the noise points, the carries, the resolution, the polynomial. */
export function* analyseArchJob(input: { table: LinearityTable; bitWeights: BitWeightResult | null; steps: StepsResult; levels: LevelsResult; allan: AllanResult | null; settings?: ArchSettings }): Work<ArchResult> {
  const t0 = performance.now();
  const pts = noisePoints(input.steps, input.levels);
  yield 0.4;
  const carries = carrySteps(input.table, input.bitWeights, input.bitWeights?.settings ?? {});
  yield 0.6;
  const res = resolution(input.table, pts.codes, pts.codeX, pts.codeSigma);
  yield 0.8;
  const out: ArchResult = { carries, resolution: res, allan: input.allan, poly: polyInl(input.table, input.settings), hints: [], ms: 0 };
  out.hints = archHints(input.bitWeights, out);
  out.ms = performance.now() - t0;
  return out;
}

/** A pair's differential: carries and polynomial on the matched table, noise from the paired readings' σ of P − N. */
export function analysePairArch(table: LinearityTable, bitWeights: BitWeightResult | null, pair: PairResult, diffAllan: AllanResult | null = null, settings: ArchSettings = {}): ArchResult {
  return drain(analysePairArchJob(table, bitWeights, pair, diffAllan, settings));
}

/** `analysePairArch` with a yield between its parts (K4). */
export function* analysePairArchJob(table: LinearityTable, bitWeights: BitWeightResult | null, pair: PairResult, diffAllan: AllanResult | null = null, settings: ArchSettings = {}): Work<ArchResult> {
  const t0 = performance.now();
  const nz = pairDiffNoise(pair);
  yield 0.4;
  const carries = carrySteps(table, bitWeights, bitWeights?.settings ?? {});
  yield 0.6;
  const res = resolution(table, nz.codes, nz.codeX, nz.codeSigma);
  yield 0.8;
  const out: ArchResult = { carries, resolution: res, allan: null, diffAllan, poly: polyInl(table, settings), hints: [], ms: 0 };
  out.hints = archHints(bitWeights, out);
  out.ms = performance.now() - t0;
  return out;
}
