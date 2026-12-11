/**
 * L13a: plain observations from the architecture view (lib/inl/arch.ts) and the bit weights, as keys with the numbers
 * they rest on; the page (L13b) makes the words in English and Norwegian. Every hint is a fact read off the numbers
 * (severity 'fact'), never a verdict on the device; the thresholds that make a hint appear are in `HINT_THRESHOLDS`.
 */
import type { ArchResult } from './arch';
import type { BitWeightResult } from './bitweights';

export const HINT_THRESHOLDS = Object.freeze({
  /** A weight "moved" between runs: |Δ| ≥ z·u and ≥ this many LSB. */
  movedZ: 3,
  movedLsb: 0.001,
  /** Bit weights explain the INL well / poorly (1 − rms residual / rms INL). */
  bitsExplainWell: 0.9,
  bitsExplainPoorly: 0.5,
  /** Noise grows with the level: slope ≥ z·SE, R² ≥ this, at least `noiseCodes` codes; flat: slope < `flatZ`·SE. */
  noiseZ: 3,
  noiseR2: 0.5,
  noiseCodes: 5,
  flatZ: 2,
  /** INL is a bow when the 2nd-order fit explains this much; S-shaped when the 3rd order adds `sGain`; local below `local`. */
  bow: 0.5,
  sGain: 0.2,
  local: 0.3,
  /** Batch-means ratio at `slowBlock` readings above this: the noise is slower than white (research-methods.md §2). */
  slowBlock: 100,
  slowRatio: 1.3,
});

export type HintKey =
  | 'carryLargest'
  | 'bitMoved'
  | 'bitWeightsExplain'
  | 'bitWeightsPoor'
  | 'noiseGrows'
  | 'noiseFlat'
  | 'effectiveResolution'
  | 'inlBow'
  | 'inlS'
  | 'inlLocal'
  | 'averagingFloor'
  | 'averagingHelps'
  | 'slowNoise';

export interface Hint {
  key: HintKey;
  severity: 'fact';
  /** The numbers the hint rests on (V, LSB, ppm, s, shares 0–1, bits); `kind` is 'carry' | 'segment' or 'bit' | 'segment'. */
  params: Record<string, number | string>;
}

const median = (xs: number[]): number => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** The hints of one source (a log, or a pair's differential), in a fixed order: steps, weights, INL shape, noise. */
export function archHints(bw: BitWeightResult | null, arch: ArchResult): Hint[] {
  const T = HINT_THRESHOLDS;
  const out: Hint[] = [];
  const add = (key: HintKey, params: Hint['params']) => out.push({ key, severity: 'fact', params });
  const car = arch.carries;

  // The largest step error is a major carry (or a segment boundary).
  const m = car.maxDnlAt;
  let carryBit = -1;
  if (m) {
    const g = car.groups.find((x) => x.kind === m.kind && x.index === m.index)!;
    const st = g.steps.find((x) => x.code === m.code)!;
    carryBit = m.kind === 'carry' ? m.index : -1;
    add('carryLargest', {
      kind: m.kind, index: m.index, code: m.code, prevCode: m.prevCode, dnl: m.dnl, u: st.u, k: st.k, predicted: g.predictedLsb,
      midScale: m.kind === 'carry' && m.index === car.binaryBits - 1 && car.thermometerMsbs === 0 ? 1 : 0, bits: car.bits,
    });
  }

  // The weight that moved most between runs, when clearly.
  let moved: { kind: string; index: number; deltaV: number; deltaLsb: number; z: number; run: number; against: number } | null = null;
  for (const ch of bw?.changes ?? []) {
    for (const c of ch.changes) {
      if (!(Math.abs(c.z) >= T.movedZ && Math.abs(c.deltaLsb) >= T.movedLsb)) continue;
      if (!moved || Math.abs(c.deltaV) > Math.abs(moved.deltaV)) moved = { kind: c.kind, index: c.index, deltaV: c.deltaV, deltaLsb: c.deltaLsb, z: c.z, run: ch.run, against: ch.against };
    }
  }
  if (moved) add('bitMoved', { ...moved, sameAsCarry: moved.kind === 'bit' && moved.index === carryBit ? 1 : 0 });

  // How much of the INL the bit weights explain.
  const fit = bw?.combined ?? null;
  if (fit && Number.isFinite(fit.explained)) {
    if (fit.explained >= T.bitsExplainWell) add('bitWeightsExplain', { explained: fit.explained, residualRms: fit.rmsResidualLsb, inlRms: fit.rmsInlLsb });
    else if (fit.explained < T.bitsExplainPoorly) add('bitWeightsPoor', { explained: fit.explained, residualRms: fit.rmsResidualLsb, inlRms: fit.rmsInlLsb });
  }

  // The INL's smooth shape.
  const p2 = arch.poly.fits.find((f) => f.degree === 2);
  const p3 = arch.poly.fits.find((f) => f.degree === 3);
  if (p2 && p2.explained >= T.bow) add('inlBow', { explained: p2.explained, rmsInl: p2.rmsInl, rmsResidual: p2.rmsResidual, curvature: p2.coef[2] });
  if (p2 && p3 && p3.explained >= T.bow && p3.explained - p2.explained >= T.sGain) add('inlS', { explained3: p3.explained, explained2: p2.explained, cubic: p3.coef[3] });
  if (p3 && p3.explained < T.local) add('inlLocal', { explained3: p3.explained, rmsInl: p3.rmsInl });

  // Noise against the level.
  const res = arch.resolution;
  const nf = res.fit;
  if (nf && nf.n >= T.noiseCodes && nf.b > 0 && nf.b >= T.noiseZ * nf.seB && nf.r2 >= T.noiseR2) add('noiseGrows', { ppm: nf.ppm, ppmU: nf.seB * 1e6, offsetV: nf.a, r2: nf.r2, codes: nf.n });
  else if (nf && nf.n >= T.noiseCodes && Math.abs(nf.b) < T.flatZ * nf.seB) add('noiseFlat', { sigmaV: res.sigmaV, codes: nf.n });
  if (Number.isFinite(res.bits)) add('effectiveResolution', { bits: res.bits, noiseFreeBits: res.noiseFreeBits, levelBits: res.levelBits, dacBits: car.bits, sigmaV: res.sigmaV, spanV: res.spanV });

  // Averaging time at mid-scale, and noise slower than white over all codes.
  const al = arch.allan;
  if (al && al.midCode !== null) {
    const c = al.codes.find((x) => x.code === al.midCode)?.curves[0];
    if (c && c.m.length) {
      if (c.min.atEdge) add('averagingHelps', { code: c.code, tauS: c.min.tauS, m: c.min.m, adev: c.min.adev, readings: c.n });
      else add('averagingFloor', { code: c.code, tauS: c.min.tauS, m: c.min.m, adev: c.min.adev, readings: c.n });
    }
    const ratios: number[] = [];
    const blocks: number[] = [];
    for (const code of al.codes) {
      // The grid point nearest `slowBlock` (in log), when the series holds at least 4 blocks of it.
      const cv = code.curves[0];
      if (!cv) continue;
      let q = -1;
      for (let i = 0; i < cv.m.length; i++) if (q < 0 || Math.abs(Math.log(cv.m[i] / T.slowBlock)) < Math.abs(Math.log(cv.m[q] / T.slowBlock))) q = i;
      if (q >= 0 && Math.abs(Math.log(cv.m[q] / T.slowBlock)) < 0.35) {
        ratios.push(cv.bmRatio[q]);
        blocks.push(cv.m[q]);
      }
    }
    const r = median(ratios);
    if (r >= T.slowRatio) add('slowNoise', { block: median(blocks), ratio: r, codes: ratios.length });
  }
  return out;
}
