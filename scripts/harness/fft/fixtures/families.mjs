// The fixture families of docs/fft/accuracy.md §3: signals with a known answer, made with a fixed seed. Each
// fixture is { name, family, tier, fs, n, samples, time?, setup, truth, ref }. The truth is computed from the samples
// as made: the noise's power as added, the quantisation error's projections on the tone and its harmonics. Node only;
// check.mjs makes them in memory, generate.mjs writes them for the Python and MATLAB references.

import { gauss, ksum, u01 } from '../lib.mjs';

export const FS_PP = 2; // full scale, peak to peak (±1), as the tool's default fullScale
export const FS_HZ = 1e6;
const TWO_PI = 2 * Math.PI;

// --- building blocks ------------------------------------------------------------------------------------------
const cosTable = new Map();
function table(n) {
  let t = cosTable.get(n);
  if (!t) {
    t = new Float64Array(n);
    for (let j = 0; j < n; j++) t[j] = Math.cos((TWO_PI * j) / n);
    cosTable.set(n, t);
  }
  return t;
}
/** cos(2π j / n) and sin(2π j / n) for an integer j, exact to the table's rounding. */
const cosJ = (t, n, j) => t[((j % n) + n) % n];
const sinJ = (t, n, j) => t[((((j - n / 4) % n) + n) % n)];

/** A coherent sine at an integer number of cycles m: the phase taken exactly as (m·i mod n) / n. */
function coherentSine(n, m, amp, phase, out = new Float64Array(n)) {
  for (let i = 0; i < n; i++) out[i] += amp * Math.sin(TWO_PI * (((m * i) % n) / n) + phase);
  return out;
}
/** A sine at m = mi + delta cycles: the integer part exactly, the fraction added. */
function sineAt(n, mi, delta, amp, phase, out = new Float64Array(n)) {
  for (let i = 0; i < n; i++) out[i] += amp * Math.sin(TWO_PI * (((mi * i) % n) / n + (delta * i) / n) + phase);
  return out;
}
const fold = (b, n) => { const r = ((b % n) + n) % n; return r > n / 2 ? n - r : r; };
function meanVar(x) {
  const n = x.length;
  const mean = ksum(n, (i) => x[i]) / n;
  const v = ksum(n, (i) => (x[i] - mean) * (x[i] - mean)) / n;
  return { mean, v };
}
/** The coefficients (a, c) of x on cos and sin at integer bin b of an n-point record (0 < b < n/2): exact projections. */
function binCoeffs(x, b) {
  const n = x.length;
  if (b <= 0 || b >= n / 2 || b !== Math.round(b)) throw new Error(`binCoeffs: bin ${b} of ${n}`);
  const t = table(n);
  const a = ksum(n, (i) => x[i] * t[(b * i) % n]);
  const c = ksum(n, (i) => x[i] * t[((b * i) % n + n - n / 4) % n]);
  return [(2 / n) * a, (2 / n) * c];
}
/** Power (mean square, rms²) of x's component at integer bin b. */
function binPower(x, b) {
  const [a, c] = binCoeffs(x, b);
  return (a * a + c * c) / 2;
}
function quantise(x, bits, fsPp) {
  const lsb = fsPp / 2 ** bits;
  const lo = -(2 ** (bits - 1));
  const hi = 2 ** (bits - 1) - 1;
  const q = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) q[i] = Math.min(hi, Math.max(lo, Math.round(x[i] / lsb))) * lsb;
  return q;
}
const enobOf = (sinadDb, ampPk, fsPp) => (sinadDb - 1.7609125905568124 + 20 * Math.log10(fsPp / (2 * ampPk))) / 6.020599913279624;

/**
 * The IEEE 1241 numbers of a coherent record x at m cycles (m coprime with n) with H harmonics. x = ideal + e, ideal
 * = amp·sin(2π m i/n + phase): the error e (quantisation, noise) is projected on the fundamental and each harmonic,
 * so its tiny powers keep their precision (a 24-bit record's noise is 1e-15 of the signal). The fundamental is the
 * ideal sine plus e's part at f0; harmonics are e's parts at k·f0 folded; everything else is noise.
 */
function coherentTruth(x, ideal, m, amp, phase, fsPp, H = 10) {
  const n = x.length;
  const e = new Float64Array(n);
  for (let i = 0; i < n; i++) e[i] = x[i] - ideal[i];
  const { v: ve } = meanVar(e);
  const [ae, ce] = binCoeffs(e, m);
  const a = amp * Math.sin(phase) + ae;
  const c = amp * Math.cos(phase) + ce;
  const ps = (a * a + c * c) / 2;
  const pef = (ae * ae + ce * ce) / 2;
  let ph = 0;
  for (let k = 2; k <= H; k++) {
    const b = fold(k * m, n);
    if (b > 0 && b < n / 2) ph += binPower(e, b);
  }
  const pn = ve - pef - ph;
  const ampPk = Math.sqrt(2 * ps);
  const sinad = 10 * Math.log10(ps / (ve - pef));
  return {
    mean: meanVar(x).mean, ampPk, signalPower: ps, noisePower: pn, harmonicPower: ph,
    snrDb: 10 * Math.log10(ps / pn), sinadDb: sinad, thdDb: 10 * Math.log10(Math.max(1e-300, ph) / ps),
    enob: enobOf(sinad, ampPk, fsPp), f0Bins: m,
  };
}

// --- a radix-2 FFT of the generator's own (for the pink noise only; independent of lib/fft) ------------------------
function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  const t = table(n);
  for (let len = 2; len <= n; len <<= 1) {
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = t[k * step];
        const wi = -t[(k * step + n - n / 4) % n];
        const a = i + k, b = a + len / 2;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

// --- the families ---------------------------------------------------------------------------------------------
const seedOf = (name) => { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const dbfsAmp = (dbfs) => (FS_PP / 2) * 10 ** (dbfs / 20);

function toneCoh(name, { n, m, dbfs, bits, snrDb = null }) {
  return {
    name, family: 'tone-coh', tier: 'fast',
    make() {
      const seed = seedOf(name);
      const amp = dbfsAmp(dbfs);
      const phase = TWO_PI * u01(0, seed);
      const ideal = coherentSine(n, m, amp, phase);
      let x = Float64Array.from(ideal);
      if (snrDb !== null) {
        const sigma = amp / Math.SQRT2 / 10 ** (snrDb / 20);
        for (let i = 0; i < n; i++) x[i] += sigma * gauss(i, seed + 1);
      }
      if (bits) x = quantise(x, bits, FS_PP);
      return {
        samples: x,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: bits ?? null },
        truth: { ...coherentTruth(x, ideal, m, amp, phase, FS_PP), f0Hz: (m * FS_HZ) / n, dbfs, bits: bits ?? null },
        ref: { window: 'boxcar', coherent: true },
      };
    },
  };
}

function adcCodes(name, { twos }) {
  const n = 16384, m = 1021, bits = 14;
  return {
    name, family: 'adc-codes', tier: 'fast',
    make() {
      const seed = seedOf(name);
      const half = 2 ** (bits - 1);
      const amp = 10 ** (-1 / 20) * half;
      const phase = TWO_PI * u01(0, seed);
      const ideal = coherentSine(n, m, amp, phase);
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const c = Math.min(half - 1, Math.max(-half, Math.round(ideal[i])));
        x[i] = twos ? c : c + half;
      }
      if (!twos) for (let i = 0; i < n; i++) ideal[i] += half;
      return {
        samples: x, unit: 'code',
        setup: { fs: FS_HZ, n, fullScale: 2 ** bits, bits },
        truth: { ...coherentTruth(x, ideal, m, amp, phase, 2 ** bits), f0Hz: (m * FS_HZ) / n, bits, coding: twos ? "two's complement" : 'offset binary' },
        ref: { window: 'boxcar', coherent: true, fullScale: 2 ** bits },
      };
    },
  };
}

export const NC = { n: 65536, mi: 1001, dbfs: -0.5, offset: 1e-3 };
function toneNc(delta, snrDb) {
  const name = `tone-nc-${delta}-${snrDb}`;
  return {
    name, family: 'tone-nc', tier: 'fast', delta, snrDb,
    make() {
      const seed = seedOf(name);
      const { n, mi, offset } = NC;
      const amp = dbfsAmp(NC.dbfs);
      const x = sineAt(n, mi, delta, amp, TWO_PI * u01(0, seed));
      const sigma = amp / Math.SQRT2 / 10 ** (snrDb / 20);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) noise[i] = sigma * gauss(i, seed + 1);
      for (let i = 0; i < n; i++) x[i] += offset + noise[i];
      const { v } = meanVar(noise);
      const snr = 10 * Math.log10((amp * amp) / 2 / v);
      return {
        samples: x,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null },
        truth: { ampPk: amp, offset, noisePower: v, snrDb: snr, sinadDb: snr, enob: enobOf(snr, amp, FS_PP), f0Bins: mi + delta, f0Hz: ((mi + delta) * FS_HZ) / n, nominalSnrDb: snrDb },
        ref: { window: 'kaiser38', coherent: false },
      };
    },
  };
}

export const HARM = { n: 16384, m: 2011, dbfs: -1, levels: [-60, -70, -80, -90, -100, -110, -120, -130], spurBin: 5000, spurDbc: -95 };
const toneHarm = {
  name: 'tone-harm', family: 'tone-harm', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const { n, m, levels, spurBin, spurDbc } = HARM;
    const a1 = dbfsAmp(HARM.dbfs);
    const x = coherentSine(n, m, a1, TWO_PI * u01(0, seed));
    const harmonics = levels.map((dbc, j) => {
      const k = j + 2;
      coherentSine(n, (k * m) % n, a1 * 10 ** (dbc / 20), TWO_PI * u01(k, seed), x);
      return { order: k, dbc, bin: fold(k * m, n), alias: k * m > n / 2 };
    });
    coherentSine(n, spurBin, a1 * 10 ** (spurDbc / 20), TWO_PI * u01(99, seed), x);
    const lin = (d) => 10 ** (d / 10);
    const thd = (h) => 10 * Math.log10(levels.slice(0, h - 1).reduce((s, d) => s + lin(d), 0));
    return {
      samples: x,
      setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null },
      truth: { harmonics, thdDb: thd(10), thd6Db: thd(6), sfdrDbc: -Math.max(...levels, spurDbc), sfdrNhDbc: -spurDbc, spurBin, spurDbc, f0Bins: m, f0Hz: (m * FS_HZ) / n, ampPk: a1 },
      ref: { window: 'boxcar', coherent: true },
    };
  },
};

// D48 (BL330): one tone with harmonics of known power in white noise of known power, where a noise fill of the
// harmonics' bins on top of their own power would show. A tone at `cycles` of n samples (coherent when whole), H2 … H10
// each at hDbc, Gaussian noise for snrDb. The truth is the record as made: SINAD from the mean square of everything
// added to the tone (harmonics, noise and their cross term, the mean taken out), which is IEEE 1241's noise and
// distortion in the time domain; `sinadNominalDb` is the closed form −10·log10(10^(−snr/10) + 9·10^(hDbc/10)).
export const HARM_NOISE = { n: 4096, cycles: 401, dbfs: -1, hDbc: -50, snrDb: 30, half: 8, many: { n: 1024, cycles: 101.37, hDbc: -60, snrDb: 40, records: 256 } };
export function toneHarmNoise(name, { n = HARM_NOISE.n, cycles = HARM_NOISE.cycles, hDbc = HARM_NOISE.hDbc, snrDb = HARM_NOISE.snrDb, seedName = name, ref = null } = {}) {
  return {
    name, family: 'tone-harm-noise', tier: 'fast',
    make() {
      const seed = seedOf(seedName);
      const amp = dbfsAmp(HARM_NOISE.dbfs);
      const sine = (f, a, ph, out) => (Number.isInteger(f) ? coherentSine(n, f % n, a, ph, out) : sineAt(n, Math.floor(f), f - Math.floor(f), a, ph, out));
      const tone = sine(cycles, amp, TWO_PI * u01(0, seed));
      const rest = new Float64Array(n);
      const ah = amp * 10 ** (hDbc / 20);
      const harmonics = [];
      for (let k = 2; k <= 10; k++) {
        sine(k * cycles, ah, TWO_PI * u01(k, seed), rest);
        harmonics.push({ order: k, dbc: hDbc, bins: fold(k * cycles, n) });
      }
      const sigma = amp / Math.SQRT2 / 10 ** (snrDb / 20);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) noise[i] = sigma * gauss(i, seed + 1);
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        rest[i] += noise[i];
        x[i] = tone[i] + rest[i];
      }
      const ps = (amp * amp) / 2;
      const ph = (9 * ah * ah) / 2;
      const v = meanVar(noise).v;
      const nad = meanVar(rest).v;
      const sinad = 10 * Math.log10(ps / nad);
      return {
        samples: x,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null },
        truth: {
          ampPk: amp, signalPower: ps, noisePower: v, harmonicPower: ph, nadPower: nad, harmonics,
          snrDb: 10 * Math.log10(ps / v), sinadDb: sinad, thdnDb: -sinad, sinadNominalDb: -10 * Math.log10(10 ** (-snrDb / 10) + 9 * 10 ** (hDbc / 10)),
          enob: enobOf(sinad, amp, FS_PP), f0Bins: cycles, f0Hz: (cycles * FS_HZ) / n,
        },
        ref,
      };
    },
  };
}
/** A tone-harm-noise record by its options, made now (not cached): the records of A-NAD's mean. */
export function makeToneHarmNoise(name, opts) {
  const def = toneHarmNoise(name, opts);
  const f = { name, family: def.family, tier: def.tier, unit: 'V', ...def.make() };
  f.n = f.samples.length;
  return f;
}

const toneOverlap = {
  // 6·m = n: the 5th harmonic folds onto the fundamental (and H3 to Nyquist, H4 onto H2, H6 to DC): only H2 and H5 made.
  name: 'tone-overlap', family: 'tone-overlap', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const n = 6000, m = 1000;
    const a1 = dbfsAmp(-1);
    const x = coherentSine(n, m, a1, TWO_PI * u01(0, seed));
    coherentSine(n, 2 * m, a1 * 10 ** (-70 / 20), TWO_PI * u01(2, seed), x);
    coherentSine(n, 5 * m, a1 * 10 ** (-50 / 20), TWO_PI * u01(5, seed), x);
    const ps = binPower(x, m);
    const p2 = binPower(x, 2 * m);
    return {
      samples: x,
      setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null },
      truth: { overlapOrder: 5, signalPower: ps, thdDb: 10 * Math.log10(p2 / ps), h2Dbc: 10 * Math.log10(p2 / ps), f0Bins: m },
      ref: { window: 'boxcar', coherent: true },
    };
  },
};

export const TWO = { n: 16384, b1: 1999, b2: 2111, dbfs: -7, im3Dbc: -80, im2Dbc: -90 };
const twoTone = {
  name: 'two-tone', family: 'two-tone', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const { n, b1, b2, im3Dbc, im2Dbc } = TWO;
    const a = dbfsAmp(TWO.dbfs);
    const x = coherentSine(n, b1, a, TWO_PI * u01(0, seed));
    coherentSine(n, b2, a, TWO_PI * u01(1, seed), x);
    const products = [
      { label: 'f2 − f1', order: 2, bin: b2 - b1, dbc: im2Dbc },
      { label: 'f1 + f2', order: 2, bin: b1 + b2, dbc: im2Dbc },
      { label: '2f1 − f2', order: 3, bin: 2 * b1 - b2, dbc: im3Dbc },
      { label: '2f2 − f1', order: 3, bin: 2 * b2 - b1, dbc: im3Dbc },
    ];
    products.forEach((p, j) => coherentSine(n, p.bin, a * 10 ** (p.dbc / 20), TWO_PI * u01(10 + j, seed), x));
    const toneDbm = 10 * Math.log10((a * a) / 2 / 50) + 30;
    return {
      samples: x,
      setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, twoToneMode: true },
      truth: { products, imd3Dbc: im3Dbc, imd2Dbc: im2Dbc, toneDbm, oip3Dbm: toneDbm - im3Dbc / 2, f1Hz: (b1 * FS_HZ) / n, f2Hz: (b2 * FS_HZ) / n },
      ref: { window: 'boxcar', coherent: true },
    };
  },
};

// D45 (U7h): two tones with noise and distortion, the truth as added: the signal both tones (a²/2 each), the
// distortion every product (2f1 − f2 and 2f2 − f1 at IM3, f2 − f1 and f1 + f2 at IM2, each tone's H2 and H3 at hDbc,
// dBc to a tone), the noise its mean square. Coherent at bins b1, b2 of n, non-coherent at nc1, nc2 (the same in a
// 2^18-sample Welch record: 16 × the bins, no segment holds whole cycles). `tilt` (dB) makes one tone stronger.
export const TWO_NOISE = { n: 16384, b1: 1999, b2: 2111, nc1: 1999.37, nc2: 2111.71, dbfs: -7, im3Dbc: -80, im2Dbc: -90, hDbc: -85, sigma: 1e-4, welchN: 1 << 18, welchSegments: 16 };
export function twoToneNoise(name, { nc = false, welch = false, tilt = [0, 0], ref = null } = {}) {
  return {
    name, family: 'two-tone-noise', tier: 'fast',
    make() {
      const seed = seedOf(name.replace(/-f[12]up$/, ''));
      const T = TWO_NOISE;
      const n = welch ? T.welchN : T.n;
      const scale = n / T.n;
      const [f1, f2] = nc || welch ? [T.nc1 * scale, T.nc2 * scale] : [T.b1, T.b2];
      const a = dbfsAmp(T.dbfs);
      const a1 = a * 10 ** (tilt[0] / 20), a2 = a * 10 ** (tilt[1] / 20);
      const comps = [
        { m: 1, k: 0, amp: a1 }, { m: 0, k: 1, amp: a2 },
        { m: 2, k: -1, dbc: T.im3Dbc }, { m: -1, k: 2, dbc: T.im3Dbc },
        { m: -1, k: 1, dbc: T.im2Dbc }, { m: 1, k: 1, dbc: T.im2Dbc },
        { m: 2, k: 0, dbc: T.hDbc }, { m: 3, k: 0, dbc: T.hDbc }, { m: 0, k: 2, dbc: T.hDbc }, { m: 0, k: 3, dbc: T.hDbc },
      ];
      const x = new Float64Array(n);
      comps.forEach((c, j) => {
        const f = c.m * f1 + c.k * f2;
        const amp = c.amp ?? a * 10 ** (c.dbc / 20);
        const ph = TWO_PI * u01(j, seed);
        if (Number.isInteger(f)) coherentSine(n, f, amp, ph, x);
        else sineAt(n, Math.floor(f), f - Math.floor(f), amp, ph, x);
      });
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) noise[i] = T.sigma * gauss(i, seed + 1);
      for (let i = 0; i < n; i++) x[i] += noise[i];
      const { v } = meanVar(noise);
      const ps = (a1 * a1 + a2 * a2) / 2;
      const products = comps.slice(2).map((c) => ({ m: c.m, n: c.k, bins: Math.abs(c.m * f1 + c.k * f2) / scale, dbc: c.dbc, power: (a * 10 ** (c.dbc / 20)) ** 2 / 2 }));
      const pd = products.reduce((s, p) => s + p.power, 0);
      const snr = 10 * Math.log10(ps / v);
      const sinad = 10 * Math.log10(ps / (v + pd));
      const est = welch ? { estimator: 'welch', welchSegments: T.welchSegments, welchOverlap: 0.5, window: 'hann' } : {};
      return {
        samples: x,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, twoToneMode: true, ...est },
        truth: {
          signalPower: ps, noisePower: v, distortionPower: pd, products, snrDb: snr, sinadDb: sinad, thdnDb: -sinad,
          enob: enobOf(sinad, Math.sqrt(2 * ps), FS_PP), imd3Dbc: T.im3Dbc, imd2Dbc: T.im2Dbc, f1Bins: f1, f2Bins: f2,
        },
        ref,
      };
    },
  };
}
/** A two-tone-noise record by its options, made now (not cached): the A-TWO swap rows' variants. */
export function makeTwoToneNoise(name, opts) {
  const def = twoToneNoise(name, opts);
  const f = { name, family: def.family, tier: def.tier, unit: 'V', ...def.make() };
  f.n = f.samples.length;
  return f;
}

export const ILV = { n: 16384, m: 1013, ch: 4, offsets: [1e-3, -5e-4, 3e-4, -8e-4], gains: [0, 2e-3, -1e-3, 1.5e-3], skews: [0, 1e-3, -7e-4, 4e-4] };
const interleave4 = {
  name: 'interleave-4', family: 'interleave-4', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const { n, m, ch, offsets, gains, skews } = ILV;
    const a = dbfsAmp(-1);
    const phase = TWO_PI * u01(0, seed);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const c = i % ch;
      x[i] = (1 + gains[c]) * a * Math.sin(TWO_PI * ((((m * i) % n) / n) + (m * skews[c]) / n) + phase) + offsets[c];
    }
    // Spurs (analytic): offsets at k·fs/M with 2|O_k| (|O_k| at fs/2); the tone's images at f0 + k·fs/M with A·|G_k|.
    const spurs = [];
    const G = (k) => {
      let re = 0, im = 0;
      for (let c = 0; c < ch; c++) {
        const ph = (TWO_PI * m * skews[c]) / n - (TWO_PI * k * c) / ch;
        re += (1 + gains[c]) * Math.cos(ph); im += (1 + gains[c]) * Math.sin(ph);
      }
      return Math.hypot(re, im) / ch;
    };
    const O = (k) => {
      let re = 0, im = 0;
      for (let c = 0; c < ch; c++) { re += offsets[c] * Math.cos((TWO_PI * k * c) / ch); im -= offsets[c] * Math.sin((TWO_PI * k * c) / ch); }
      return Math.hypot(re, im) / ch;
    };
    const g0 = G(0);
    const ps = (a * g0) ** 2 / 2;
    for (let k = 1; k < ch; k++) {
      spurs.push({ kind: 'gain-timing', k, bin: fold(m + (k * n) / ch, n), dbc: 20 * Math.log10(G(k) / g0) });
      if (k <= ch / 2) {
        const amp = k === ch / 2 ? O(k) : 2 * O(k);
        const pw = k === ch / 2 ? amp * amp : (amp * amp) / 2;
        spurs.push({ kind: 'offset', k, bin: (k * n) / ch, dbc: 10 * Math.log10(pw / ps) });
      }
    }
    return {
      samples: x,
      setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, interleaveChannels: ch },
      truth: { spurs, f0Bins: m },
      ref: { window: 'boxcar', coherent: true },
    };
  },
};

function noiseWhite(name, { n, f32, tier = 'fast' }) {
  return {
    name, family: 'noise-white', tier,
    make() {
      const seed = seedOf(name);
      const sigma = 1e-3;
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = f32 ? Math.fround(sigma * gauss(i, seed)) : sigma * gauss(i, seed);
      const { v } = meanVar(x);
      const psd = (2 * v) / FS_HZ;
      return {
        samples: x, f32: !!f32,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, estimator: 'welch', welchSegments: 64, welchOverlap: 0.5, window: 'hann' },
        truth: { variance: v, psdV2Hz: psd, bandPower: (f1, f2) => psd * (f2 - f1) },
        ref: null,
      };
    },
  };
}

const noisePink = {
  // A sum of sines at every bin of the whole record, amplitudes ∝ 1/√k, random phases: Gaussian-like noise whose
  // power in any band is known exactly (Σ a_k²/2 over the bins in it).
  name: 'noise-pink-1M', family: 'noise-pink', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const n = 1 << 20;
    const c = 1e-3 * Math.sqrt(2 / 13.7);
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let k = 1; k < n / 2; k++) {
      const a = c / Math.sqrt(k);
      const ph = TWO_PI * u01(k, seed);
      re[k] = a * Math.cos(ph); im[k] = -a * Math.sin(ph); // conjugate, so the forward FFT gives Σ a cos(2πkn/N + φ)
    }
    fftInPlace(re, im);
    const df = FS_HZ / n;
    const cum = new Float64Array(n / 2 + 1); // cum[k] = Σ_{j<k} a_j²/2
    for (let k = 1; k <= n / 2; k++) cum[k] = cum[k - 1] + (k - 1 >= 1 ? (c * c) / (k - 1) / 2 : 0);
    const at = (f) => { const k = Math.max(0, Math.min(n / 2, Math.ceil(f / df - 1e-9))); return cum[k]; };
    return {
      samples: re,
      setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, estimator: 'welch', welchSegments: 64, welchOverlap: 0.5, window: 'hann' },
      truth: { bandPower: (f1, f2) => at(f2) - at(f1), psdAt: (f) => (c * c) / (f / df) / 2 / df },
      ref: null,
    };
  },
};

export const NONUNI = { n: 1 << 21, f0Hz: 10007.3, amp: 0.9, jitter: 0.25 };
const toneNonuniform = {
  name: 'tone-nonuniform', family: 'tone-nonuniform', tier: 'fast',
  make() {
    const seed = seedOf(this.name);
    const { n, f0Hz, amp, jitter } = NONUNI;
    const dt = 1 / FS_HZ;
    const t = new Float64Array(n), x = new Float64Array(n);
    const phase = TWO_PI * u01(0, seed);
    for (let i = 0; i < n; i++) {
      t[i] = (i + (i > 0 && i < n - 1 ? jitter * (u01(i, seed + 1) - 0.5) : 0)) * dt;
      x[i] = amp * Math.sin(TWO_PI * f0Hz * t[i] + phase);
    }
    return {
      samples: x, time: t,
      setup: { fs: FS_HZ, n: 1 << 20, fullScale: FS_PP, bits: null, resampleFs: FS_HZ, resampleMethod: 'cubic' },
      truth: { f0Hz, dbfs: 20 * Math.log10(amp / (FS_PP / 2)), aliasLimitDbc: -100 },
      ref: null,
    };
  },
};

// U7d (BL320, BL321; notes-U7d-research.md §3): the bench's T2, a tone near 234.5678 kHz δ bin off the transform's grid
// in white Gaussian noise of 200 nV/√Hz (σ 141.4 µV) at 1 MS/s, weak (30 µVpk, 16.5 dB under the total noise) or strong
// (30 mVpk), on a Welch average of 2^20 samples in 32 segments of 62 500 (df 16 Hz; check-welch.mjs asserts the layout)
// or, for the one-DFT row, on 2^18 samples. Not in FIXTURES: the Python and MATLAB references do not read them.
export const WELCH_TONE = { n: 1 << 20, segments: 32, segLen: 62500, nDft: 1 << 18, f0Near: 234567.8, nvHz: 200e-9, amps: { weak: 30e-6, strong: 30e-3 } };
function toneWelch(delta, level, dft = false) {
  const name = dft ? `tone-${level}-dft-${delta}` : `tone-welch-${delta}-${level}`;
  return {
    name, family: dft ? 'tone-dft' : 'tone-welch', tier: 'fast', delta, level,
    make() {
      const seed = seedOf(name);
      const n = dft ? WELCH_TONE.nDft : WELCH_TONE.n;
      const df = FS_HZ / (dft ? n : WELCH_TONE.segLen);
      const f0Bins = Math.round(WELCH_TONE.f0Near / df) + delta;
      const f0Hz = f0Bins * df;
      const amp = WELCH_TONE.amps[level];
      const sigma = WELCH_TONE.nvHz * Math.sqrt(FS_HZ / 2);
      const phase = TWO_PI * u01(0, seed);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) noise[i] = sigma * gauss(i, seed + 1);
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = amp * Math.sin((TWO_PI * f0Hz * i) / FS_HZ + phase) + noise[i];
      const { v } = meanVar(noise);
      const welch = dft ? {} : { estimator: 'welch', welchSegments: WELCH_TONE.segments, welchOverlap: 0.5 };
      return {
        samples: x,
        setup: { fs: FS_HZ, n, fullScale: FS_PP, bits: null, ...welch },
        truth: { ampPk: amp, f0Hz, f0Bins, df, noisePower: v, toneUnderNoiseDb: 10 * Math.log10((amp * amp) / 2 / v) },
        ref: null,
      };
    },
  };
}
export const WELCH_FIXTURES = [
  ...[0, 0.23, 0.5].flatMap((d) => [toneWelch(d, 'weak'), toneWelch(d, 'strong')]),
  toneWelch(0.23, 'weak', true),
];

/** Every fixture, in the order of accuracy.md §3. `--all` adds the slow tier (10 M samples). */
export const FIXTURES = [
  toneCoh('tone-coh-8', { n: 4096, m: 127, dbfs: -0.5, bits: 8 }),
  toneCoh('tone-coh-12', { n: 8192, m: 1009, dbfs: -0.5, bits: 12 }),
  toneCoh('tone-coh-12-m60', { n: 8192, m: 1009, dbfs: -60, bits: 12 }),
  toneCoh('tone-coh-16', { n: 65536, m: 4099, dbfs: -0.5, bits: 16 }),
  toneCoh('tone-coh-24', { n: 1 << 18, m: 20001, dbfs: -0.5, bits: 24 }),
  toneCoh('tone-coh-ideal', { n: 1 << 20, m: 100003, dbfs: -0.5, bits: null, snrDb: 120 }),
  ...[1e-5, 1e-4, 5e-4, 9e-4, 1e-2, 0.25, 0.5].map((d) => toneNc(d, 96)),
  ...[1e-5, 1e-4, 0.25, 0.5].flatMap((d) => [toneNc(d, 60), toneNc(d, 130)]),
  toneHarm,
  toneHarmNoise('tone-harm-noise', { ref: { window: 'boxcar', coherent: true, R: HARM_NOISE.half } }),
  toneOverlap,
  twoTone,
  twoToneNoise('two-tone-noise', { ref: { window: 'boxcar', coherent: true, twoTone: true, H: 5 } }),
  twoToneNoise('two-tone-nc', { nc: true, ref: { window: 'blackmanharris', coherent: false, twoTone: true, H: 5, R: 8 } }),
  twoToneNoise('two-tone-welch', { welch: true }),
  noiseWhite('noise-white-1M', { n: 1 << 20 }),
  noiseWhite('noise-white-1M-f32', { n: 1 << 20, f32: true }),
  noiseWhite('noise-white-10M', { n: 10_000_000, tier: 'slow' }),
  noisePink,
  toneNonuniform,
  interleave4,
  adcCodes('adc-codes-ob', { twos: false }),
  adcCodes('adc-codes-tc', { twos: true }),
];

const cache = new Map();
/** The fixture by name, made once. */
export function fixture(name) {
  let f = cache.get(name);
  if (!f) {
    const def = FIXTURES.find((d) => d.name === name) ?? WELCH_FIXTURES.find((d) => d.name === name);
    if (!def) throw new Error(`no fixture ${name}`);
    f = { name, family: def.family, tier: def.tier, delta: def.delta, snrDb: def.snrDb, unit: 'V', ...def.make() };
    f.n = f.samples.length;
    cache.set(name, f);
  }
  return f;
}
export const forget = (name) => cache.delete(name);
/** Sum and sum of squares of the samples (Neumaier): the stamp the references carry to prove they saw the same data. */
export function stamp(x) {
  return { sum: ksum(x.length, (i) => x[i]), sumsq: ksum(x.length, (i) => x[i] * x[i]) };
}
