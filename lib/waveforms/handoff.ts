/**
 * In-browser waveform hand-off bridge between the Plotter (/plotter/main)
 * and the FFT / Spectrum Analyzer (/fft/main).
 * Uses sessionStorage so waveform samples never leave the user's device.
 */

export const FFT_HANDOFF_STORAGE_KEY = 'yotasage:fft-handoff:v1';

export interface FftHandoffPayload {
  version: 1;
  createdAt: number;
  sourceLabel: string;
  unit: string;
  /** Sample rate in Hz (estimated or uniform). */
  sampleRateHz: number;
  /** Uniformly resampled or original samples (capped safely for sessionStorage). */
  samples: number[];
  /** Optional original time vector in seconds when non-uniform. */
  timeSec?: number[];
}

export const MAX_HANDOFF_SAMPLES = 65536;

export interface FftHandoffParams {
  x: Float64Array;
  y: Float64Array;
  xUnit: string;
  sourceLabel: string;
  unit: string;
  rangeMin?: number;
  rangeMax?: number;
}

export interface FftHandoffResult {
  ok: boolean;
  count: number;
  sampleRateHz: number;
  error?: string;
}

/** What `buildFftHandoff` gives: the result and, when it is `ok`, the payload to store. */
export interface FftHandoffBuild extends FftHandoffResult {
  payload?: FftHandoffPayload;
}

/**
 * The payload for the FFT tool (pure, so the plotter's data worker runs it, F39): the samples in
 * [rangeMin, rangeMax], resampled uniformly (linear interpolation) when they are not uniform or more than 65 536.
 */
export function buildFftHandoff(params: FftHandoffParams): FftHandoffBuild {
  const { x, y, xUnit, sourceLabel, unit, rangeMin, rangeMax } = params;
  const n = Math.min(x.length, y.length);
  if (n < 8) {
    return { ok: false, count: 0, sampleRateHz: 1, error: 'Need at least 8 samples for FFT analysis.' };
  }

  let scale = 1;
  const u = xUnit.toLowerCase();
  if (u === 'ms') scale = 1e-3;
  else if (u === 'us' || u === 'µs') scale = 1e-6;
  else if (u === 'ns') scale = 1e-9;
  else if (u === 'ps') scale = 1e-12;

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (rangeMin !== undefined && xv < rangeMin) continue;
    if (rangeMax !== undefined && xv > rangeMax) continue;
    xs.push(xv * scale);
    ys.push(yv);
  }

  if (xs.length < 8) {
    return { ok: false, count: 0, sampleRateHz: 1, error: 'Selected range has fewer than 8 valid samples.' };
  }

  const span = xs[xs.length - 1] - xs[0];
  let outSamples: number[] = ys;
  let sampleRateHz = 1000;

  if (span > 0) {
    // Check uniformity; resample uniformly if non-uniform or over storage cap
    let minDt = Infinity;
    let maxDt = -Infinity;
    for (let i = 1; i < xs.length; i++) {
      const dt = xs[i] - xs[i - 1];
      if (dt > 0) {
        if (dt < minDt) minDt = dt;
        if (dt > maxDt) maxDt = dt;
      }
    }
    const isUniform = minDt > 0 && maxDt / minDt < 1.05;
    const targetN = Math.min(MAX_HANDOFF_SAMPLES, xs.length);

    if (isUniform && xs.length <= MAX_HANDOFF_SAMPLES) {
      sampleRateHz = (xs.length - 1) / span;
      outSamples = ys;
    } else {
      sampleRateHz = (targetN - 1) / span;
      outSamples = new Array<number>(targetN);
      let j = 0;
      for (let i = 0; i < targetN; i++) {
        const t = xs[0] + (i / (targetN - 1)) * span;
        while (j + 1 < xs.length - 1 && xs[j + 1] < t) j++;
        const t0 = xs[j];
        const t1 = xs[j + 1];
        const alpha = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
        outSamples[i] = ys[j] + (ys[j + 1] - ys[j]) * Math.max(0, Math.min(1, alpha));
      }
    }
  } else {
    outSamples = ys.slice(0, MAX_HANDOFF_SAMPLES);
  }

  const payload: FftHandoffPayload = {
    version: 1,
    createdAt: Date.now(),
    sourceLabel,
    unit: unit || 'V',
    sampleRateHz: Number.isFinite(sampleRateHz) && sampleRateHz > 0 ? sampleRateHz : 1000,
    samples: outSamples,
  };

  return { ok: true, count: outSamples.length, sampleRateHz: payload.sampleRateHz, payload };
}

/** Stores a built payload in `sessionStorage` (the page's part: workers have none). */
export function writeFftHandoff(build: FftHandoffBuild): FftHandoffResult {
  if (!build.ok || !build.payload) return { ok: false, count: 0, sampleRateHz: 1, error: build.error };
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(FFT_HANDOFF_STORAGE_KEY, JSON.stringify(build.payload));
    }
    return { ok: true, count: build.count, sampleRateHz: build.sampleRateHz };
  } catch {
    return { ok: false, count: 0, sampleRateHz: 1, error: 'Browser session storage quota exceeded.' };
  }
}

/**
 * Uniformly resample (linear interpolation) if needed and store in sessionStorage.
 * Returns true if stored successfully.
 */
export function saveFftHandoff(params: FftHandoffParams): FftHandoffResult {
  return writeFftHandoff(buildFftHandoff(params));
}

/** Read and optionally clear a pending FFT hand-off payload. */
export function consumeFftHandoff(clearAfterRead = true): FftHandoffPayload | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    const raw = window.sessionStorage.getItem(FFT_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    if (clearAfterRead) window.sessionStorage.removeItem(FFT_HANDOFF_STORAGE_KEY);
    const parsed = JSON.parse(raw) as Partial<FftHandoffPayload>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.samples) ||
      parsed.samples.length < 8 ||
      typeof parsed.sampleRateHz !== 'number'
    ) {
      return null;
    }
    return parsed as FftHandoffPayload;
  } catch {
    return null;
  }
}
