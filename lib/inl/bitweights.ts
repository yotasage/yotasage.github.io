// Bit weights of a DAC from its measured levels (step L4b of docs/inl-dnl/milestones.md; research-methods.md §6; D9,
// D23 of decisions.md): least squares of the levels on the bits of the code (binary) or on thermometer segments and
// binary LSBs (segmented, the segment count typed), each weight's error against nominal in the line's LSB with its
// uncertainty, the residual INL the weights cannot explain, every run's own weights and their change between runs
// (which bit drifted). Framework-free; O(codes · unknowns²), one call.
import type { LinearityResult, LinearityTable, PooledLevel } from './linearityTypes';
import { studentT975 } from './studentT';
import { CHUNK, drain, type Work } from './work';

export interface BitWeightSettings {
  /** Bits of the code; null takes the fewest that hold the largest measured code. */
  bits: number | null;
  /** Thermometer-coded MSBs of a segmented DAC (typed): 2^s − 1 segment weights replace the top s bits; 0 for binary. */
  thermometerMsbs: number;
}

export const DEFAULT_BIT_WEIGHT_SETTINGS: Readonly<BitWeightSettings> = Object.freeze({ bits: null, thermometerMsbs: 0 });

export interface BitWeight {
  /** Binary `bit` i (nominal 2^i LSB) or thermometer `segment` j = 1 … 2^s − 1 (nominal 2^B LSB, B binary bits). */
  kind: 'bit' | 'segment';
  index: number;
  nominalLsb: number;
  weightV: number;
  /** Error against nominal in the line's LSB (w/Q − nominal) and its standard uncertainty (from `uV`). */
  errorLsb: number;
  errorU: number;
  /** The weight's standard uncertainty: the larger of `uLevelsV` and `uRunsV`. */
  uV: number;
  /** K6c (BL247): the standard uncertainty of the weight's error against the line (`errorLsb` in volts) under the run
   *  model (the runs' changes of every weight with their full covariance, and the pooled residual), and its 95 %
   *  coverage factor; `errorU` is this one in LSB when present. Absent without a run model. */
  uModelV?: number;
  k95?: number;
  /** From the levels' INL uncertainties (`uShape`, codes independent). */
  uLevelsV: number;
  /** Standard error of the mean of the runs' own weights (two or more runs fitted; NaN otherwise): the run-to-run change
   *  of a weight moves every code holding that bit together, which the levels' terms treat as independent. */
  uRunsV: number;
  /** From the residuals' scatter (s²·(XᵀX)⁻¹), for reference. */
  uResidualV: number;
}

export interface BitWeightFit {
  bits: number;
  thermometerMsbs: number;
  binaryBits: number;
  /** The line the errors and the residual INL are in (the combined table's terminal line): LSB (signed) and value at code 0. */
  lsbV: number;
  lineOffsetV: number;
  /** The fitted output at code 0 and its uncertainty from the levels. */
  offsetV: number;
  offsetU: number;
  weights: BitWeight[];
  codes: number[];
  /** What the weights cannot explain, per code (V and LSB). */
  residualV: Float64Array;
  residualLsb: Float64Array;
  rmsResidualLsb: number;
  maxResidual: { code: number; lsb: number };
  /** RMS of the INL against the line over the same codes, and the share the weights explain: 1 − rms residual / rms INL. */
  rmsInlLsb: number;
  explained: number;
  /** Codes − unknowns. */
  df: number;
}

export interface BitWeightChange {
  run: number;
  against: number;
  changes: Array<{ kind: BitWeight['kind']; index: number; deltaV: number; uV: number; deltaLsb: number; z: number }>;
  /** The offset at code 0 moved by. */
  offsetDeltaV: number;
  /** The weight that moved most (in LSB). */
  largest: { kind: BitWeight['kind']; index: number; deltaV: number; z: number } | null;
}

export interface BitWeightResult {
  settings: BitWeightSettings;
  combined: BitWeightFit | null;
  reason: string | null;
  /** Every included run's own levels on the same line (null with the reason when its codes cannot tell the weights apart). */
  runs: Array<{ run: number; fit: BitWeightFit | null; reason: string | null }>;
  /** Each included run against the one before it in time (the stage's run differences). */
  changes: BitWeightChange[];
  ms: number;
}

/** Columns of the design: 0 is the constant, then binary bits 0 … B − 1, then segments 1 … 2^s − 1. */
export function activeColumns(code: number, B: number, s: number, out: number[]): number {
  let n = 0;
  out[n++] = 0;
  for (let i = 0; i < B; i++) if ((code >> i) & 1) out[n++] = 1 + i;
  const seg = s > 0 ? Math.floor(code / 2 ** B) : 0;
  for (let j = 1; j <= seg; j++) out[n++] = B + j;
  return n;
}

/** Cholesky factor of a symmetric positive definite p×p matrix (row-major), or the first column that is (nearly) dependent. */
export function cholesky(a: Float64Array, p: number): { l: Float64Array | null; bad: number } {
  const l = new Float64Array(p * p);
  let scale = 0;
  for (let i = 0; i < p; i++) scale = Math.max(scale, a[i * p + i]);
  for (let j = 0; j < p; j++) {
    let d = a[j * p + j];
    for (let k = 0; k < j; k++) d -= l[j * p + k] ** 2;
    if (!(d > 1e-10 * scale)) return { l: null, bad: j };
    const ljj = Math.sqrt(d);
    l[j * p + j] = ljj;
    for (let i = j + 1; i < p; i++) {
      let x = a[i * p + j];
      for (let k = 0; k < j; k++) x -= l[i * p + k] * l[j * p + k];
      l[i * p + j] = x / ljj;
    }
  }
  return { l, bad: -1 };
}

/** (LLᵀ)⁻¹ from the Cholesky factor. */
export function inverse(l: Float64Array, p: number): Float64Array {
  const inv = new Float64Array(p * p);
  const col = new Float64Array(p);
  for (let c = 0; c < p; c++) {
    col.fill(0);
    col[c] = 1;
    for (let i = 0; i < p; i++) {
      let x = col[i];
      for (let k = 0; k < i; k++) x -= l[i * p + k] * col[k];
      col[i] = x / l[i * p + i];
    }
    for (let i = p - 1; i >= 0; i--) {
      let x = col[i];
      for (let k = i + 1; k < p; k++) x -= l[k * p + i] * col[k];
      col[i] = x / l[i * p + i];
    }
    for (let i = 0; i < p; i++) inv[i * p + c] = col[i];
  }
  return inv;
}

const columnName = (c: number, B: number): string => (c === 0 ? 'the offset' : c <= B ? `bit ${c - 1}` : `segment ${c - B}`);

/** Least-squares bit weights of `levels` against the line `lsb`, `offsetV` (research-methods.md §6). */
export function fitBitWeights(levels: ReadonlyArray<PooledLevel>, line: { lsb: number; offsetV: number }, settings: Partial<BitWeightSettings> = {}): { fit: BitWeightFit | null; reason: string | null } {
  const set = { ...DEFAULT_BIT_WEIGHT_SETTINGS, ...settings };
  const lv = levels.filter((l) => Number.isFinite(l.value)).slice().sort((a, b) => a.code - b.code);
  if (!lv.length || !Number.isFinite(line.lsb) || line.lsb === 0) return { fit: null, reason: 'No line to measure the weights against.' };
  if (lv.some((l) => !Number.isInteger(l.code) || l.code < 0)) return { fit: null, reason: 'Bit weights need codes that are whole numbers from 0.' };
  const maxCode = lv[lv.length - 1].code;
  const bits = set.bits ?? Math.max(1, Math.ceil(Math.log2(maxCode + 1)));
  if (maxCode >= 2 ** bits) return { fit: null, reason: `Code ${maxCode} does not fit in ${bits} bits.` };
  const s = Math.max(0, Math.min(Math.floor(set.thermometerMsbs), 8, bits));
  const B = bits - s;
  const p = 1 + B + (2 ** s - 1);
  const L = lv.length;
  if (L < p) return { fit: null, reason: `${L} codes cannot give ${p} unknowns.` };
  const Q = line.lsb;
  const q = Math.abs(Q);
  // y: the levels against the line, so the weights' errors are fitted (well conditioned) and w = nominal·Q + c.
  const y = Float64Array.from(lv, (l) => l.value - (line.offsetV + l.code * Q));
  const A = new Float64Array(p * p);
  const M = new Float64Array(p * p);
  const b = new Float64Array(p);
  const cols = new Array<number>(p);
  for (let k = 0; k < L; k++) {
    const n = activeColumns(lv[k].code, B, s, cols);
    const u2 = lv[k].uShape ** 2;
    for (let a = 0; a < n; a++) {
      b[cols[a]] += y[k];
      for (let c = 0; c < n; c++) {
        A[cols[a] * p + cols[c]] += 1;
        M[cols[a] * p + cols[c]] += u2;
      }
    }
  }
  const ch = cholesky(A, p);
  if (!ch.l) return { fit: null, reason: `The measured codes cannot tell ${columnName(ch.bad, B)} apart from the others.` };
  const inv = inverse(ch.l, p);
  const coef = new Float64Array(p);
  for (let i = 0; i < p; i++) {
    let x = 0;
    for (let j = 0; j < p; j++) x += inv[i * p + j] * b[j];
    coef[i] = x;
  }
  // Covariance from the levels: A⁻¹ M A⁻¹; from the residuals: s²·A⁻¹.
  const tmp = new Float64Array(p * p);
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) {
    let x = 0;
    for (let k = 0; k < p; k++) x += inv[i * p + k] * M[k * p + j];
    tmp[i * p + j] = x;
  }
  const covDiag = new Float64Array(p);
  for (let i = 0; i < p; i++) {
    let x = 0;
    for (let k = 0; k < p; k++) x += tmp[i * p + k] * inv[k * p + i];
    covDiag[i] = Math.max(0, x);
  }
  const residualV = new Float64Array(L);
  const residualLsb = new Float64Array(L);
  let rr = 0;
  let yy = 0;
  let worst = 0;
  for (let k = 0; k < L; k++) {
    const n = activeColumns(lv[k].code, B, s, cols);
    let f = 0;
    for (let a = 0; a < n; a++) f += coef[cols[a]];
    residualV[k] = y[k] - f;
    residualLsb[k] = residualV[k] / Q;
    rr += residualLsb[k] ** 2;
    yy += (y[k] / Q) ** 2;
    if (Math.abs(residualLsb[k]) > Math.abs(residualLsb[worst])) worst = k;
  }
  const df = L - p;
  const s2 = df > 0 ? (rr * q * q) / df : NaN;
  const weights: BitWeight[] = [];
  for (let c = 1; c < p; c++) {
    const kind: BitWeight['kind'] = c <= B ? 'bit' : 'segment';
    const nominalLsb = kind === 'bit' ? 2 ** (c - 1) : 2 ** B;
    const uLevelsV = Math.sqrt(covDiag[c]);
    weights.push({
      kind, index: kind === 'bit' ? c - 1 : c - B, nominalLsb, weightV: nominalLsb * Q + coef[c], errorLsb: coef[c] / Q, errorU: uLevelsV / q,
      uV: uLevelsV, uLevelsV, uRunsV: NaN, uResidualV: Math.sqrt(s2 * inv[c * p + c]),
    });
  }
  const rmsResidualLsb = Math.sqrt(rr / L);
  const rmsInlLsb = Math.sqrt(yy / L);
  return {
    fit: {
      bits, thermometerMsbs: s, binaryBits: B, lsbV: Q, lineOffsetV: line.offsetV, offsetV: line.offsetV + coef[0], offsetU: Math.sqrt(covDiag[0]), weights,
      codes: lv.map((l) => l.code), residualV, residualLsb, rmsResidualLsb, maxResidual: { code: lv[worst].code, lsb: residualLsb[worst] }, rmsInlLsb,
      explained: rmsInlLsb > 0 ? 1 - rmsResidualLsb / rmsInlLsb : NaN, df,
    },
    reason: null,
  };
}

/** The bit weights of a linearity result: the combined table, every included run, and their changes between runs. */
export function analyseBitWeights(res: LinearityResult, settings: Partial<BitWeightSettings> = {}): BitWeightResult {
  return drain(analyseBitWeightsJob(res, settings));
}

/** `analyseBitWeights` sliced (K4): a yield after every `CHUNK` levels of run fits and changes. */
export function* analyseBitWeightsJob(res: LinearityResult, settings: Partial<BitWeightSettings> = {}): Work<BitWeightResult> {
  const t0 = performance.now();
  const set: BitWeightSettings = { ...DEFAULT_BIT_WEIGHT_SETTINGS, ...settings };
  const T = res.table.terminal;
  const out: BitWeightResult = { settings: set, combined: null, reason: null, runs: [], changes: [], ms: 0 };
  if (!T) {
    out.reason = 'Fewer than two codes.';
    out.ms = performance.now() - t0;
    return out;
  }
  const line = { lsb: T.lsb, offsetV: T.offsetV };
  // Bits from the combined table's codes, so every run is fitted with the same model.
  const maxCode = res.table.levels.reduce((m, l) => Math.max(m, l.code), 0);
  const model = { ...set, bits: set.bits ?? Math.max(1, Math.ceil(Math.log2(maxCode + 1))) };
  const combined = fitBitWeights(res.table.levels, line, model);
  out.combined = combined.fit;
  out.reason = combined.reason;
  const runFit = new Map<number, BitWeightFit>();
  let work = 0;
  for (let i = 0; i < res.runs.length; i++) {
    const r = res.runs[i];
    if (!r.included || !r.table.levels.length) continue;
    if ((work += r.table.levels.length) >= CHUNK) {
      work = 0;
      yield (0.8 * i) / res.runs.length;
    }
    const f = fitBitWeights(r.table.levels, line, model);
    out.runs.push({ run: r.run, fit: f.fit, reason: f.reason });
    if (f.fit) runFit.set(r.run, f.fit);
  }
  // The runs' spread of each weight: its standard error enters the combined weights' uncertainty (D23).
  const fits = [...runFit.values()];
  if (out.combined && fits.length >= 2) {
    out.combined.weights.forEach((w, i) => {
      const xs = fits.map((f) => f.weights[i].weightV);
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
      w.uRunsV = sd / Math.sqrt(xs.length);
      w.uV = Math.max(w.uLevelsV, w.uRunsV);
      w.errorU = w.uV / Math.abs(line.lsb);
    });
  }
  // K6c: the run model's bars, when the stage fitted it with this bit model (the same columns, in the same order).
  const rm = res.table.runToRun.runModel;
  const s = Math.max(0, Math.min(Math.floor(model.thermometerMsbs), 8, model.bits));
  if (out.combined && rm?.weights && rm.bits === model.bits && rm.thermometerMsbs === s && rm.weights.uV.length === out.combined.weights.length) {
    out.combined.weights.forEach((w, i) => {
      w.uModelV = rm.weights!.uV[i];
      w.k95 = studentT975(rm.weights!.df[i]);
      w.errorU = w.uModelV / Math.abs(line.lsb);
    });
  }
  for (let i = 0; i < res.differences.length; i++) {
    const d = res.differences[i];
    if ((work += 64) >= CHUNK) {
      work = 0;
      yield 0.8 + (0.2 * i) / res.differences.length;
    }
    const a = runFit.get(d.run);
    const b = runFit.get(d.against);
    if (!a || !b) continue;
    const changes = a.weights.map((w, i) => {
      const deltaV = w.weightV - b.weights[i].weightV;
      const uV = Math.hypot(w.uLevelsV, b.weights[i].uLevelsV);
      return { kind: w.kind, index: w.index, deltaV, uV, deltaLsb: deltaV / Math.abs(line.lsb), z: uV > 0 ? deltaV / uV : NaN };
    });
    let largest: BitWeightChange['largest'] = null;
    for (const c of changes) if (!largest || Math.abs(c.deltaV) > Math.abs(largest.deltaV)) largest = { kind: c.kind, index: c.index, deltaV: c.deltaV, z: c.z };
    out.changes.push({ run: d.run, against: d.against, changes, offsetDeltaV: a.offsetV - b.offsetV, largest });
  }
  out.ms = performance.now() - t0;
  return out;
}

/** The fit of a table alone (no runs): for N on P's codes, the pooled-separately differential or a run's own table. */
export function tableBitWeights(table: LinearityTable, settings: Partial<BitWeightSettings> = {}): { fit: BitWeightFit | null; reason: string | null } {
  const T = table.terminal;
  return T ? fitBitWeights(table.levels, { lsb: T.lsb, offsetV: T.offsetV }, settings) : { fit: null, reason: 'Fewer than two codes.' };
}
