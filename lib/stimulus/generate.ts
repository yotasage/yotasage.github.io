// Pure, zero-dependency engineering waveform synthesis engine:
// - Multi-tone (arbitrary or coherent prime-bin locked, Schroeder phase optimization)
// - PRBS (ITU-T O.150 LFSR with finite linear / raised-cosine edges and compact PWL corners)
// - Ramps (linear up/down, triangle, sawtooth, staircase with lead-in/lead-out dwell)
// - Optional additive noise (white, pink 1/f, uniform via Vrms / SNR dB / V/sqrt(Hz))
// - Optional timing jitter (random Gaussian RJ + sinusoidal periodic PJ)
// - Optional quantization and rail clamping
// - Live FFT spectrum preview using lib/fft/dsp/fft.ts.

import { fftReal } from '../fft/dsp/fft';
import { isPrime, nextPrime, prevPrime } from '../simsetup/primes';
import { computeRequiredBitWidth } from './bitstream';
import { generatePrbsBits, PRBS_SPECS } from './prbs';
import { createPrng, generateNoiseArray } from './prng';
import type {
  GeneratedStimulus,
  PrbsConfig,
  RampConfig,
  SpectrumPreview,
  StimulusConfig,
  StimulusStats,
  ToneSpec,
} from './types';

const TWO_PI = 2 * Math.PI;
export const MIN_SAMPLES = 16;
export const MAX_SAMPLES = 262144;

/** Clamps sample count to valid engineering bounds. */
export function clampSamples(n: number): number {
  if (!Number.isFinite(n)) return 4096;
  return Math.max(MIN_SAMPLES, Math.min(MAX_SAMPLES, Math.round(n)));
}

/** Resolves effective frequency for a tone (exact bin frequency when coherentSnap is on). */
export function resolveToneFreqHz(
  tone: ToneSpec,
  fs: number,
  nSamples: number,
  coherentSnap: boolean,
): number {
  if (coherentSnap) {
    const cyc = Math.max(1, Math.min(Math.floor(nSamples / 2) - 1, Math.round(tone.cycles)));
    return (cyc * fs) / nSamples;
  }
  return Math.max(0, tone.freqHz);
}

/**
 * Computes low-crest-factor phases (in degrees) for the enabled tones using Schroeder's
 * quadratic phase formula, followed by deterministic phase optimization so irregular
 * prime-bin multi-tone combs also achieve minimal Crest Factor / PAPR.
 */
export function computeSchroederPhases(
  tones: readonly ToneSpec[],
  fs?: number,
  nSamples?: number,
  coherentSnap = true,
): ToneSpec[] {
  const active = tones.filter((t) => t.enabled && t.amplitude > 0);
  if (active.length <= 1) return tones.map((t) => ({ ...t, phaseDeg: 0 }));

  const totalPow = active.reduce((acc, t) => acc + t.amplitude * t.amplitude, 0);
  const weights = active.map((t) => (t.amplitude * t.amplitude) / (totalPow || 1));

  // Analytical Schroeder phases (optimal for equally spaced tones)
  const schroederRad = new Float64Array(active.length);
  for (let k = 0; k < active.length; k++) {
    let sum = 0;
    for (let l = 0; l < k; l++) {
      sum += (k - l) * weights[l];
    }
    schroederRad[k] = -TWO_PI * sum;
  }

  // Evaluate candidate phase sets on a compact time grid to handle irregular prime-bin spacings too
  const evalN = Math.min(2048, Math.max(256, nSamples ?? 1024));
  const effFs = fs && fs > 0 ? fs : 1;
  const effN = nSamples && nSamples > 0 ? nSamples : evalN;
  const freqs = active.map((t) =>
    fs && nSamples ? resolveToneFreqHz(t, effFs, effN, coherentSnap) : t.freqHz || t.cycles,
  );
  const duration = fs && nSamples ? nSamples / effFs : 1;
  const amps = active.map((t) => t.amplitude);

  const measurePeak = (phases: Float64Array): number => {
    let peak = 0;
    for (let i = 0; i < evalN; i++) {
      const t = (i / evalN) * duration;
      let v = 0;
      for (let k = 0; k < active.length; k++) {
        v += amps[k] * Math.sin(TWO_PI * freqs[k] * t + phases[k]);
      }
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    return peak;
  };

  let bestPhases = new Float64Array(schroederRad);
  let bestPeak = measurePeak(bestPhases);

  // Newman quadratic phases candidate: phi_k = pi * k^2 / M
  const newmanRad = new Float64Array(active.length);
  for (let k = 0; k < active.length; k++) {
    newmanRad[k] = (Math.PI * k * k) / active.length;
  }
  const newmanPeak = measurePeak(newmanRad);
  if (newmanPeak < bestPeak) {
    bestPeak = newmanPeak;
    bestPhases = newmanRad;
  }

  // Deterministic multi-start search + coordinate descent (fast: < 3 ms for <= 16 tones)
  const rng = createPrng(0x5c40e123 ^ active.length);
  const cand = new Float64Array(active.length);
  const trials = active.length >= 3 ? 64 : 16;
  for (let trial = 0; trial < trials; trial++) {
    cand[0] = 0;
    for (let k = 1; k < active.length; k++) {
      cand[k] = (rng.next() * 2 - 1) * Math.PI;
    }
    const p = measurePeak(cand);
    if (p < bestPeak) {
      bestPeak = p;
      bestPhases = new Float64Array(cand);
    }
  }

  // Quick coordinate polish around best phase vector
  for (const step of [0.35, 0.12]) {
    for (let k = 1; k < active.length; k++) {
      const orig = bestPhases[k];
      for (const delta of [-step, step]) {
        bestPhases[k] = orig + delta;
        const p = measurePeak(bestPhases);
        if (p < bestPeak) {
          bestPeak = p;
        } else {
          bestPhases[k] = orig;
        }
      }
    }
  }

  const phaseById = new Map<string, number>();
  for (let k = 0; k < active.length; k++) {
    let deg = ((bestPhases[k] * 180) / Math.PI) % 360;
    if (deg < -180) deg += 360;
    if (deg > 180) deg -= 360;
    phaseById.set(active[k].id, Number(deg.toFixed(1)));
  }

  return tones.map((t) =>
    phaseById.has(t.id) ? { ...t, phaseDeg: phaseById.get(t.id)! } : { ...t },
  );
}

/** Nearest prime strictly inside [3, maxBin] not already in `used`. */
export function nearestUnusedPrimeBin(
  targetBin: number,
  maxBin: number,
  used: Set<number>,
): number {
  const clamped = Math.max(3, Math.min(maxBin, Math.round(targetBin)));
  if (clamped >= 3 && isPrime(BigInt(clamped)) && !used.has(clamped)) {
    return clamped;
  }
  let up: bigint = nextPrime(BigInt(Math.max(2, clamped - 1)));
  let down: bigint | null = prevPrime(BigInt(Math.min(maxBin + 1, clamped + 1)));

  while (true) {
    const upNum = Number(up);
    const downNum = down !== null ? Number(down) : -1;
    const upOk = upNum <= maxBin && !used.has(upNum);
    const downOk = downNum >= 3 && !used.has(downNum);

    if (upOk && downOk) {
      return Math.abs(upNum - clamped) <= Math.abs(clamped - downNum) ? upNum : downNum;
    }
    if (upOk) return upNum;
    if (downOk) return downNum;

    const canAdvanceUp = upNum < maxBin;
    const canAdvanceDown = downNum > 3;
    if (!canAdvanceUp && !canAdvanceDown) {
      // Fallback: pick any odd unused bin
      for (let b = 3; b <= maxBin; b += 2) {
        if (!used.has(b)) return b;
      }
      return Math.max(1, Math.min(maxBin, clamped));
    }
    if (canAdvanceUp) up = nextPrime(up);
    if (canAdvanceDown && down !== null) down = prevPrime(down);
  }
}

/** Snaps all tones to distinct prime coherent cycle counts below Nyquist. */
export function snapTonesToPrimeBins(
  tones: readonly ToneSpec[],
  fs: number,
  nSamples: number,
): ToneSpec[] {
  const maxBin = Math.max(3, Math.floor(nSamples / 2) - 1);
  const used = new Set<number>();
  return tones.map((tone) => {
    const rawBin = Math.round((tone.freqHz / (fs || 1)) * nSamples);
    const primeBin = nearestUnusedPrimeBin(rawBin || tone.cycles || 3, maxBin, used);
    used.add(primeBin);
    return {
      ...tone,
      cycles: primeBin,
      freqHz: (primeBin * fs) / nSamples,
    };
  });
}

/** Builds an evenly spaced prime-bin multitone comb with Schroeder phases. */
export function buildMultitoneComb(
  count: number,
  fs: number,
  nSamples: number,
  totalPeakV = 0.9,
): ToneSpec[] {
  const safeCount = Math.max(2, Math.min(16, Math.round(count)));
  const maxBin = Math.max(5, Math.floor(nSamples * 0.42));
  const minBin = Math.max(3, Math.floor(nSamples * 0.02));
  const used = new Set<number>();
  // Choose per-tone amplitude so Schroeder comb stays cleanly around ~totalPeakV
  const amp = Number((totalPeakV / Math.sqrt(safeCount * 1.8)).toPrecision(3));

  const tones: ToneSpec[] = [];
  for (let i = 0; i < safeCount; i++) {
    const frac = safeCount === 1 ? 0.5 : i / (safeCount - 1);
    const target = Math.round(minBin + frac * (maxBin - minBin));
    const bin = nearestUnusedPrimeBin(target, maxBin, used);
    used.add(bin);
    tones.push({
      id: `tone-${i + 1}`,
      enabled: true,
      cycles: bin,
      freqHz: (bin * fs) / nSamples,
      amplitude: amp,
      phaseDeg: 0,
    });
  }
  return computeSchroederPhases(tones, fs, nSamples, true);
}

/** Evaluates a continuous ramp waveform at normalized time u = (t - t0) / duration in [0, 1]. */
function evalRampNormalized(uRaw: number, cfg: RampConfig): number {
  const u = Math.max(0, Math.min(1, uRaw));
  const holdStart = Math.max(0, Math.min(40, cfg.holdStartPct)) / 100;
  const holdEnd = Math.max(0, Math.min(40, cfg.holdEndPct)) / 100;
  const activeSpan = Math.max(1e-6, 1 - holdStart - holdEnd);

  const v0 = cfg.vStart;
  const v1 = cfg.vEnd;

  if (u <= holdStart) {
    return cfg.mode === 'linear-down' ? v1 : v0;
  }
  if (u >= 1 - holdEnd) {
    if (cfg.mode === 'linear-down') return v0;
    if (cfg.mode === 'triangle') return v0;
    return v1;
  }

  const s = (u - holdStart) / activeSpan; // [0, 1] over active region
  const cycles = Math.max(0.25, cfg.cycles);

  switch (cfg.mode) {
    case 'linear-up': {
      const p = cycles === 1 ? s : (s * cycles) % 1;
      return v0 + (v1 - v0) * p;
    }
    case 'linear-down': {
      const p = cycles === 1 ? s : (s * cycles) % 1;
      return v1 + (v0 - v1) * p;
    }
    case 'sawtooth': {
      const p = (s * cycles) % 1;
      return v0 + (v1 - v0) * p;
    }
    case 'triangle': {
      const sym = Math.max(0.05, Math.min(0.95, cfg.symmetry));
      const p = (s * cycles) % 1;
      const frac = p < sym ? p / sym : (1 - p) / (1 - sym);
      return v0 + (v1 - v0) * frac;
    }
    case 'staircase': {
      const steps = Math.max(2, Math.min(4096, Math.round(cfg.steps)));
      const p = cycles === 1 ? s : (s * cycles) % 1;
      const idx = Math.min(steps - 1, Math.floor(p * steps));
      return v0 + ((v1 - v0) * idx) / (steps - 1);
    }
  }
}

/** Evaluates a continuous-time PRBS waveform with finite linear or raised-cosine edges. */
function evalPrbsAtRelTime(
  tRel: number,
  bits: Uint8Array,
  bitPeriod: number,
  edgeTime: number,
  cfg: PrbsConfig,
): number {
  const nBits = bits.length;
  if (nBits === 0) return cfg.vLow;

  const vLow = cfg.vLow;
  const vHigh = cfg.vHigh;
  const bitVal = (idx: number): number => {
    const clamped = Math.max(0, Math.min(nBits - 1, idx));
    return bits[clamped] === 1 ? vHigh : vLow;
  };

  const pos = tRel / bitPeriod;
  const bitIdx = Math.floor(pos);
  const frac = pos - bitIdx;
  const curV = bitVal(bitIdx);

  if (edgeTime <= 0) return curV;

  const halfEdgeFrac = Math.min(0.5, (0.5 * edgeTime) / bitPeriod);
  if (halfEdgeFrac <= 1e-12) return curV;

  // Transition arriving from previous bit centered at frac = 0
  if (frac < halfEdgeFrac && bitIdx > 0) {
    const prevV = bitVal(bitIdx - 1);
    if (prevV !== curV) {
      const u = 0.5 + frac / (2 * halfEdgeFrac); // 0.5 -> 1.0
      const w = cfg.edgeShape === 'cosine' ? 0.5 * (1 - Math.cos(Math.PI * u)) : u;
      return prevV + (curV - prevV) * w;
    }
  }

  // Transition departing to next bit centered at frac = 1
  if (frac > 1 - halfEdgeFrac && bitIdx + 1 < nBits) {
    const nextV = bitVal(bitIdx + 1);
    if (nextV !== curV) {
      const u = (frac - (1 - halfEdgeFrac)) / (2 * halfEdgeFrac); // 0 -> 0.5
      const w = cfg.edgeShape === 'cosine' ? 0.5 * (1 - Math.cos(Math.PI * u)) : u;
      return curV + (nextV - curV) * w;
    }
  }

  return curV;
}

/** Builds exact compact PWL corner points for clean linear-edge PRBS (no noise). */
function buildPrbsCorners(
  bits: Uint8Array,
  bitPeriod: number,
  edgeTime: number,
  tStart: number,
  durationSec: number,
  dcOffset: number,
  cfg: PrbsConfig,
  jitterFn: ((tRel: number) => number) | null,
): { time: Float64Array; values: Float64Array } {
  const ts: number[] = [];
  const vs: number[] = [];
  const level = (b: number) => (b === 1 ? cfg.vHigh : cfg.vLow) + dcOffset;
  const halfEdge = Math.min(0.499 * bitPeriod, Math.max(0, 0.5 * edgeTime));

  const pushPt = (t: number, v: number) => {
    const clampedT = Math.max(tStart, Math.min(tStart + durationSec, t));
    if (ts.length > 0 && clampedT <= ts[ts.length - 1]) {
      // Preserve strict monotonicity for SPICE PWL
      const eps = Math.max(1e-15, bitPeriod * 1e-6);
      ts.push(ts[ts.length - 1] + eps);
      vs.push(v);
      return;
    }
    ts.push(clampedT);
    vs.push(v);
  };

  pushPt(tStart, level(bits[0]));

  for (let i = 1; i < bits.length; i++) {
    if (bits[i] === bits[i - 1]) continue;
    const baseBoundary = i * bitPeriod;
    if (baseBoundary > durationSec) break;
    const jt = jitterFn ? jitterFn(baseBoundary) : 0;
    const boundary = baseBoundary + jt;
    const vPrev = level(bits[i - 1]);
    const vNext = level(bits[i]);
    if (halfEdge > 0) {
      pushPt(tStart + boundary - halfEdge, vPrev);
      pushPt(tStart + boundary + halfEdge, vNext);
    } else {
      const tiny = Math.max(1e-15, bitPeriod * 1e-4);
      pushPt(tStart + boundary - tiny, vPrev);
      pushPt(tStart + boundary, vNext);
    }
  }

  const endT = tStart + durationSec;
  if (ts[ts.length - 1] < endT) {
    pushPt(endT, vs[vs.length - 1]);
  }

  return { time: Float64Array.from(ts), values: Float64Array.from(vs) };
}

/** Synthesizes the complete time-domain stimulus waveform, ideal reference, and engineering KPIs. */
export function generateStimulus(config: StimulusConfig): GeneratedStimulus {
  const fs = Number.isFinite(config.fs) && config.fs > 0 ? config.fs : 48000;
  const n = clampSamples(config.nSamples);
  const tStart = Number.isFinite(config.tStart) ? config.tStart : 0;
  const dcOffset = Number.isFinite(config.dcOffset) ? config.dcOffset : 0;
  const dt = 1 / fs;
  const durationSec = (n - 1) * dt;
  const dfHz = fs / n;
  const nyquistHz = fs / 2;

  const time = new Float64Array(n);
  const idealValues = new Float64Array(n);
  const values = new Float64Array(n);

  const imp = config.impairments;
  const rng = createPrng(imp.rngSeed);

  // Precompute timing jitter delta-t array
  const jitterActive =
    imp.jitterEnabled &&
    ((Number.isFinite(imp.rjRmsSec) && imp.rjRmsSec > 0) ||
      (Number.isFinite(imp.pjAmpSec) && imp.pjAmpSec > 0));
  const rjRms = jitterActive && Number.isFinite(imp.rjRmsSec) ? Math.max(0, imp.rjRmsSec) : 0;
  const pjAmp = jitterActive && Number.isFinite(imp.pjAmpSec) ? Math.max(0, imp.pjAmpSec) : 0;
  const pjFreq = Number.isFinite(imp.pjFreqHz) ? Math.max(0, imp.pjFreqHz) : 0;

  const dtJitter = new Float64Array(n);
  if (jitterActive) {
    for (let i = 0; i < n; i++) {
      const tRel = i * dt;
      let d = 0;
      if (rjRms > 0) d += rng.nextGaussian() * rjRms;
      if (pjAmp > 0 && pjFreq > 0) d += pjAmp * Math.sin(TWO_PI * pjFreq * tRel);
      dtJitter[i] = d;
    }
  }

  // Build time axis (uniform or strictly monotonic perturbed)
  if (jitterActive && imp.jitterTimeAxis === 'perturbed') {
    const minStep = dt * 1e-4;
    for (let i = 0; i < n; i++) {
      let t = tStart + i * dt + dtJitter[i];
      if (i > 0 && t <= time[i - 1]) {
        t = time[i - 1] + minStep;
      }
      time[i] = t;
    }
  } else {
    for (let i = 0; i < n; i++) {
      time[i] = tStart + i * dt;
    }
  }

  // Synthesize ideal & jittered waveforms per kind
  let pwlCorners: { time: Float64Array; values: Float64Array } | null = null;
  let coherentStatus: StimulusStats['coherentStatus'] = 'na';
  let samplesPerBit: number | null = null;
  let prbsPeriodBits: number | null = null;
  let jitterSnrTheoryDb: number | null = null;

  if (config.kind === 'multitone') {
    const activeTones = config.multitone.tones
      .filter((t) => t.enabled && Number.isFinite(t.amplitude) && t.amplitude !== 0)
      .map((t) => ({
        freqHz: resolveToneFreqHz(t, fs, n, config.multitone.coherentSnap),
        amp: t.amplitude,
        phaseRad: (t.phaseDeg * Math.PI) / 180,
      }));

    if (activeTones.length > 0) {
      const allCoherent = activeTones.every((t) => {
        const bin = (t.freqHz * n) / fs;
        return Math.abs(bin - Math.round(bin)) < 1e-6 && Math.round(bin) > 0 && Math.round(bin) < n / 2;
      });
      coherentStatus = allCoherent ? 'coherent' : 'non-coherent';
    }

    for (let i = 0; i < n; i++) {
      const tRel = i * dt;
      const tEval = tRel + (jitterActive ? dtJitter[i] : 0);
      let sIdeal = dcOffset;
      let sJit = dcOffset;
      for (let k = 0; k < activeTones.length; k++) {
        const tone = activeTones[k];
        const w = TWO_PI * tone.freqHz;
        sIdeal += tone.amp * Math.sin(w * tRel + tone.phaseRad);
        sJit += tone.amp * Math.sin(w * tEval + tone.phaseRad);
      }
      idealValues[i] = sIdeal;
      values[i] = sJit;
    }

    // Theoretical multi-tone jitter-limited SNR:
    // Signal power = sum(A_k^2 / 2); Jitter noise power = (sigma_t^2 / 2) * sum((2*pi*f_k*A_k)^2)
    // where total effective RMS jitter sigma_eff = sqrt(rjRms^2 + pjAmp^2 / 2)
    const sigmaEff = Math.hypot(rjRms, pjAmp / Math.SQRT2);
    if (jitterActive && sigmaEff > 0 && activeTones.length > 0) {
      let sigPow = 0;
      let jitPow = 0;
      for (const tone of activeTones) {
        const a2 = tone.amp * tone.amp;
        sigPow += 0.5 * a2;
        const slope = TWO_PI * tone.freqHz * tone.amp;
        jitPow += 0.5 * slope * slope * sigmaEff * sigmaEff;
      }
      if (sigPow > 0 && jitPow > 0) {
        jitterSnrTheoryDb = 10 * Math.log10(sigPow / jitPow);
      }
    }
  } else if (config.kind === 'prbs') {
    const bitRate = Math.max(1e-3, Number.isFinite(config.prbs.bitRateHz) ? config.prbs.bitRateHz : fs / 8);
    const bitPeriod = 1 / bitRate;
    const edgeTime = Math.max(0, Math.min(bitPeriod, Number.isFinite(config.prbs.edgeTimeSec) ? config.prbs.edgeTimeSec : 0));
    samplesPerBit = fs / bitRate;
    prbsPeriodBits = PRBS_SPECS[config.prbs.order].periodBits;

    const totalBits = Math.max(2, Math.ceil((durationSec + bitPeriod * 2) * bitRate) + 2);
    const bits = generatePrbsBits(config.prbs.order, totalBits, config.prbs.seed, config.prbs.invert);

    for (let i = 0; i < n; i++) {
      const tRel = i * dt;
      const tEval = tRel + (jitterActive ? dtJitter[i] : 0);
      idealValues[i] = evalPrbsAtRelTime(tRel, bits, bitPeriod, edgeTime, config.prbs) + dcOffset;
      values[i] = evalPrbsAtRelTime(tEval, bits, bitPeriod, edgeTime, config.prbs) + dcOffset;
    }

    // Build compact PWL corner representation when noise, clipping, and quantization are off
    if (!imp.noiseEnabled && !imp.clipEnabled && imp.quantizeBits === 0 && config.prbs.edgeShape === 'linear') {
      const cornerRng = createPrng(imp.rngSeed ^ 0x51a7b3);
      const jitterFn = jitterActive
        ? (tBoundary: number) =>
            (rjRms > 0 ? cornerRng.nextGaussian() * rjRms : 0) +
            (pjAmp > 0 && pjFreq > 0 ? pjAmp * Math.sin(TWO_PI * pjFreq * tBoundary) : 0)
        : null;
      pwlCorners = buildPrbsCorners(bits, bitPeriod, edgeTime, tStart, durationSec, dcOffset, config.prbs, jitterFn);
    }
  } else {
    // Ramp
    const span = Math.max(dt, durationSec);
    for (let i = 0; i < n; i++) {
      const tRel = i * dt;
      const tEval = tRel + (jitterActive ? dtJitter[i] : 0);
      idealValues[i] = evalRampNormalized(tRel / span, config.ramp) + dcOffset;
      values[i] = evalRampNormalized(tEval / span, config.ramp) + dcOffset;
    }
  }

  // Compute ideal AC RMS (used for SNR-referenced noise specification)
  let idealSum = 0;
  for (let i = 0; i < n; i++) idealSum += idealValues[i];
  const idealMean = idealSum / n;
  let idealAcSq = 0;
  for (let i = 0; i < n; i++) {
    const d = idealValues[i] - idealMean;
    idealAcSq += d * d;
  }
  const idealAcRms = Math.sqrt(idealAcSq / n);

  // Additive noise
  let appliedNoiseRms = 0;
  if (imp.noiseEnabled && Number.isFinite(imp.noiseValue)) {
    if (imp.noiseSpecMode === 'rms') {
      appliedNoiseRms = Math.max(0, imp.noiseValue);
    } else if (imp.noiseSpecMode === 'snr') {
      const refRms = idealAcRms > 1e-12 ? idealAcRms : 1 / Math.SQRT2;
      appliedNoiseRms = refRms * Math.pow(10, -imp.noiseValue / 20);
    } else {
      // NSD in V/sqrt(Hz) integrated over Nyquist bandwidth [0, fs/2]
      appliedNoiseRms = Math.max(0, imp.noiseValue) * Math.sqrt(fs / 2);
    }

    if (appliedNoiseRms > 0) {
      const noise = generateNoiseArray(n, imp.noiseType, appliedNoiseRms, rng);
      for (let i = 0; i < n; i++) {
        values[i] += noise[i];
      }
    }
  }

  // Optional quantization
  if (imp.quantizeBits >= 4 && imp.quantizeBits <= 24) {
    let span = imp.quantizeFsVpp;
    if (!Number.isFinite(span) || span <= 0) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < n; i++) {
        if (values[i] < lo) lo = values[i];
        if (values[i] > hi) hi = values[i];
      }
      span = Math.max(1e-6, hi - lo);
    }
    const levels = Math.pow(2, Math.round(imp.quantizeBits));
    const lsb = span / levels;
    for (let i = 0; i < n; i++) {
      values[i] = Math.round(values[i] / lsb) * lsb;
    }
  }

  // Optional rail clipping
  let clippedCount = 0;
  if (imp.clipEnabled && Number.isFinite(imp.clipMin) && Number.isFinite(imp.clipMax)) {
    const lo = Math.min(imp.clipMin, imp.clipMax);
    const hi = Math.max(imp.clipMin, imp.clipMax);
    for (let i = 0; i < n; i++) {
      if (values[i] < lo) {
        values[i] = lo;
        clippedCount++;
      } else if (values[i] > hi) {
        values[i] = hi;
        clippedCount++;
      }
    }
  }

  // Optional linear normalization between two target levels (e.g., 0 and 63)
  if (
    imp.normalizeEnabled &&
    Number.isFinite(imp.normalizeMin) &&
    Number.isFinite(imp.normalizeMax)
  ) {
    let rawMin = Infinity;
    let rawMax = -Infinity;
    for (let i = 0; i < n; i++) {
      if (values[i] < rawMin) rawMin = values[i];
      if (values[i] > rawMax) rawMax = values[i];
    }
    const targetMin = imp.normalizeMin;
    const targetMax = imp.normalizeMax;
    const rawSpan = rawMax - rawMin;

    if (rawSpan > 1e-15) {
      const scale = (targetMax - targetMin) / rawSpan;
      for (let i = 0; i < n; i++) {
        values[i] = targetMin + (values[i] - rawMin) * scale;
        idealValues[i] = targetMin + (idealValues[i] - rawMin) * scale;
      }
      if (pwlCorners) {
        const cv = pwlCorners.values;
        for (let j = 0; j < cv.length; j++) {
          cv[j] = targetMin + (cv[j] - rawMin) * scale;
        }
      }
      idealAcSq *= scale * scale;
    } else {
      const mid = 0.5 * (targetMin + targetMax);
      for (let i = 0; i < n; i++) {
        values[i] = mid;
        idealValues[i] = mid;
      }
      if (pwlCorners) {
        pwlCorners.values.fill(mid);
      }
      idealAcSq = 0;
    }
  }

  // Optional integer-step quantization (for exact DAC input codes)
  if (imp.integerStepsEnabled) {
    for (let i = 0; i < n; i++) {
      const rounded = Math.round(values[i]);
      values[i] = rounded === 0 ? 0 : rounded;
    }
    // Compact smooth PWL edges no longer apply once samples are snapped to discrete integers
    pwlCorners = null;
  }

  // Final waveform statistics & measured SNR vs clean ideal
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let sumSq = 0;
  let allIntegers = true;
  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    sumSq += v * v;
    if (allIntegers && Math.abs(v - Math.round(v)) > 1e-9) {
      allIntegers = false;
    }
  }
  const mean = sum / n;
  const rms = Math.sqrt(sumSq / n);
  let acSq = 0;
  let errSq = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    acSq += d * d;
    const err = values[i] - idealValues[i];
    errSq += err * err;
  }
  const acRms = Math.sqrt(acSq / n);
  const peakAbs = Math.max(Math.abs(max - mean), Math.abs(min - mean));
  const crestFactorRatio = acRms > 1e-15 ? peakAbs / acRms : 1;
  const crestFactorDb = 20 * Math.log10(Math.max(1, crestFactorRatio));

  const anyImpairment =
    appliedNoiseRms > 0 ||
    jitterActive ||
    imp.quantizeBits >= 4 ||
    clippedCount > 0 ||
    imp.integerStepsEnabled;
  let measuredSnrDb: number | null = null;
  if (anyImpairment && idealAcSq > 1e-24) {
    if (errSq > 1e-30) {
      measuredSnrDb = 10 * Math.log10(idealAcSq / errSq);
    } else {
      measuredSnrDb = 300;
    }
  }

  const isInteger = imp.integerStepsEnabled || allIntegers;
  const suggestedEncoding: 'unsigned' | 'twos-complement' =
    min < -1e-9 ? 'twos-complement' : 'unsigned';
  const requiredBits = computeRequiredBitWidth(min, max, suggestedEncoding);

  const stats: StimulusStats = {
    nSamples: n,
    fs,
    durationSec,
    dtSec: dt,
    dfHz,
    nyquistHz,
    min,
    max,
    vpp: max - min,
    mean,
    rms,
    acRms,
    crestFactorRatio,
    crestFactorDb,
    measuredSnrDb,
    jitterSnrTheoryDb,
    appliedNoiseRms,
    clippedCount,
    coherentStatus,
    samplesPerBit,
    prbsPeriodBits,
    isInteger,
    requiredBits,
    suggestedEncoding,
  };

  return { time, values, idealValues, stats, pwlCorners };
}

/** Computes a single-sided FFT magnitude spectrum (dBV peak-referenced) for live preview. */
export function computeSpectrumPreview(
  values: Float64Array,
  fs: number,
  window: 'rect' | 'hann' = 'hann',
  maxFftPoints = 32768,
): SpectrumPreview {
  // Cap live preview FFT length to keep UI sub-10ms even at 262k export lengths
  const n = Math.min(values.length, maxFftPoints);
  const buf = new Float64Array(n);

  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n || 1;

  let cg = 0;
  if (window === 'hann') {
    for (let i = 0; i < n; i++) {
      const w = 0.5 * (1 - Math.cos((TWO_PI * i) / n));
      buf[i] = (values[i] - mean) * w;
      cg += w;
    }
  } else {
    for (let i = 0; i < n; i++) {
      buf[i] = values[i] - mean;
    }
    cg = n;
  }

  const { re, im } = fftReal(buf);
  const bins = re.length;
  const freqs = new Float64Array(bins);
  const magDb = new Float64Array(bins);
  const df = fs / n;
  const scale = cg > 0 ? 2 / cg : 1;

  let peakDb = -Infinity;
  let peakFreqHz = 0;

  for (let k = 0; k < bins; k++) {
    freqs[k] = k * df;
    const binScale = k === 0 || (n % 2 === 0 && k === bins - 1) ? scale * 0.5 : scale;
    const amp = Math.hypot(re[k], im[k]) * binScale;
    const db = 20 * Math.log10(Math.max(amp, 1e-12));
    magDb[k] = db;
    if (k > 0 && db > peakDb) {
      peakDb = db;
      peakFreqHz = freqs[k];
    }
  }

  return { freqs, magDb, peakFreqHz, peakDb: Number.isFinite(peakDb) ? peakDb : -240, window };
}
