// Deterministic signals of the generated fixtures. Every sample is a pure function of its index (hash-based noise,
// no running PRNG state), so check.mjs can recompute any sample of any fixture without reading the whole file.
// Bump GEN_VERSION whenever a signal or a format changes: generate.mjs then rewrites every file.

export const GEN_VERSION = 1;

/** murmur3-style 32-bit mix of (seed, i). */
export function hash32(seed, i) {
  let h = Math.imul(i ^ 0x5bd1e995, 0x85ebca6b) ^ Math.imul(seed + 0x27d4eb2f, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
export const u01 = (seed, i) => (hash32(seed, i) + 0.5) / 4294967296;
export function gauss(seed, i) {
  const a = u01(seed, 2 * i);
  const b = u01(seed, 2 * i + 1);
  return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
}

const TAU = 2 * Math.PI;

// --- gen-1M-2ch: 1 MS/s, 1 s; sine 1 kHz + noise, square 1 kHz (±1) ---
export const S1M = {
  n: 1_000_000,
  fs: 1e6,
  t: (i) => i / 1e6,
  sine: (i) => Math.sin(TAU * 1e3 * (i / 1e6)) + 0.05 * gauss(11, i),
  square: (i) => ((Math.floor(i / 500) & 1) ? -1 : 1),
};

// --- gen-10M-4ch: 100 MS/s (the WAV byte-rate field caps 4 float32 channels near 268 MS/s), 100 ms;
// sine 1 MHz, chirp 0.1→5 MHz, noisy square 500 kHz, PRBS7 at 5 Mb/s (20 samples per UI) ---
const PRBS7 = (() => {
  const bits = [];
  let s = 0x7f;
  for (let k = 0; k < 127; k++) {
    const b = ((s >> 6) ^ (s >> 5)) & 1;
    s = ((s << 1) | b) & 0x7f;
    bits.push(b);
  }
  return bits;
})();
const prbsLevel = (k) => (PRBS7[((k % 127) + 127) % 127] ? 0.4 : -0.4);
const N10 = 10_000_000;
const FS10 = 1e8;
const T10 = N10 / FS10;
export const S10M = {
  n: N10,
  fs: FS10,
  t: (i) => i / FS10,
  sine: (i) => 0.8 * Math.sin(TAU * 1e6 * (i / FS10)),
  chirp: (i) => {
    const t = i / FS10;
    return 0.8 * Math.sin(TAU * (1e5 * t + ((5e6 - 1e5) * t * t) / (2 * T10)));
  },
  square: (i) => ((Math.floor(i / 100) & 1) ? -0.5 : 0.5) + 0.05 * gauss(21, i),
  prbs: (i) => {
    const k = Math.floor(i / 20);
    const j = i % 20;
    const cur = prbsLevel(k);
    const prev = k > 0 ? prbsLevel(k - 1) : cur;
    return j < 4 ? prev + ((cur - prev) * (j + 1)) / 4 : cur;
  },
};
export const S10M_NAMES = ['sine', 'chirp', 'square', 'prbs'];

// --- gen-10M-nonuniform: 10M points, steps of 1 ns ± 20 % jitter (SPICE-like), one channel ---
export const SNU = {
  n: 10_000_000,
  t: (i) => (i === 0 ? 0 : 1e-9 * (i + 0.4 * (u01(31, i) - 0.5))),
  v: (t) => Math.sin(TAU * 1e3 * t) * Math.exp(-t / 5e-3) + 0.2 * Math.sin(TAU * 50e3 * t),
};

// --- gen-xy-500k: spiral, 40 turns, radius 0.05 → 1 ---
export const SXY = {
  n: 500_000,
  tText: (i) => (i * 1e-6).toExponential(6),
  xText: (i) => {
    const r = 0.05 + (0.95 * i) / 500_000;
    return (r * Math.cos((TAU * 40 * i) / 500_000)).toFixed(8);
  },
  yText: (i) => {
    const r = 0.05 + (0.95 * i) / 500_000;
    return (r * Math.sin((TAU * 40 * i) / 500_000)).toFixed(8);
  },
};

// --- gen-csv-100MB: rows of gen-10M-4ch until the file reaches 100 MB ---
export const SCSV = {
  targetBytes: 100_000_000,
  header: 'time [s],sine [V],chirp [V],square [V],prbs [V]',
  row: (i) =>
    `${(i / FS10).toExponential(9)},${S10M.sine(i).toFixed(6)},${S10M.chirp(i).toFixed(6)},${S10M.square(i).toFixed(6)},${S10M.prbs(i).toFixed(6)}`,
};

// --- gen-csv-messy: semicolons, decimal commas, a timestamp column, units in the header, broken line 1042 ---
export const SMESSY = {
  rows: 5000,
  brokenLine: 1042, // 1-based line number in the file (line 1 is the header)
  header: 'Tidspunkt;Tid [s];Spenning [V];Strøm [mA];Temp (°C)',
  stamp: (i) => {
    const ms = i * 10;
    const s = Math.floor(ms / 1000);
    const hh = 10 + Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    const p2 = (v) => String(v).padStart(2, '0');
    return `2026-12-04 ${p2(hh)}:${p2(mm)}:${p2(ss)},${String(ms % 1000).padStart(3, '0')}`;
  },
  t: (i) => i * 0.01,
  v: (i) => Math.sin(TAU * 0.5 * i * 0.01) * 2.5,
  a: (i) => 120 * Math.cos(TAU * 0.5 * i * 0.01) + 3 * gauss(61, i),
  temp: (i) => 23 + i * 0.0004,
  comma: (x, d) => x.toFixed(d).replace('.', ','),
  line: (i) =>
    `${SMESSY.stamp(i)};${SMESSY.comma(SMESSY.t(i), 2)};${SMESSY.comma(SMESSY.v(i), 6)};${SMESSY.comma(SMESSY.a(i), 3)};${SMESSY.comma(SMESSY.temp(i), 4)}`,
  broken: (i) => `${SMESSY.stamp(i)};${SMESSY.comma(SMESSY.t(i), 2)};#REF!`,
};

// --- gen-raw-50MB: LTspice-style binary .raw, 4 variables, time float64 + 3 × float32 = 20 bytes per point ---
export const SRAW = {
  n: Math.floor((50 * 1024 * 1024) / 20),
  vars: [['time', 'time'], ['V(in)', 'voltage'], ['V(out)', 'voltage'], ['I(R1)', 'device_current']],
  t: (i) => (i === 0 ? 0 : 1e-8 * (i + 0.3 * (u01(41, i) - 0.5))),
  vin: (t) => Math.sin(TAU * 10e3 * t),
  vout: (t) => 0.7 * Math.sin(TAU * 10e3 * t - 0.8),
  ir1: (t) => (Math.sin(TAU * 10e3 * t) - 0.7 * Math.sin(TAU * 10e3 * t - 0.8)) / 1000,
};

// --- gen-vcd-large: 24 wires + 8 eight-bit buses, 250 000 time steps × 4 changes = 1M transitions ---
export const SVCD = {
  steps: 250_000,
  perStep: 4,
  signals: Array.from({ length: 32 }, (_, k) => ({
    id: String.fromCharCode(33 + k),
    name: k < 24 ? `w${k}` : `bus${k - 24}`,
    width: k < 24 ? 1 : 8,
    scope: k < 16 ? 'tb.dut' : 'tb.io',
  })),
};

/** Walk the VCD events: onStep(time) before each step's changes, onChange(sigIndex, value) for each change. */
export function vcdEvents(onStep, onChange) {
  const state = SVCD.signals.map((s, k) => (s.width === 1 ? k & 1 : k * 7));
  for (let s = 0; s < SVCD.steps; s++) {
    onStep((s + 1) * 10);
    const used = new Set();
    for (let k = 0; k < SVCD.perStep; k++) {
      let sig = hash32(51, 4 * s + k) % 32;
      while (used.has(sig)) sig = (sig + 1) % 32;
      used.add(sig);
      if (SVCD.signals[sig].width === 1) state[sig] ^= 1;
      else {
        let v = hash32(52, 4 * s + k) & 0xff;
        if (v === state[sig]) v ^= 1;
        state[sig] = v;
      }
      onChange(sig, state[sig]);
    }
  }
  return state;
}
export const vcdInitial = () => SVCD.signals.map((s, k) => (s.width === 1 ? k & 1 : k * 7));

// --- gen-npz-bomb: one entry whose ZIP64 size claims 50 GB and whose .npy header claims 6.25e9 float64 ---
export const SBOMB = { claimBytes: 50_000_000_000, claimShape: 6_250_000_000 };

/**
 * R&S RTB2000 pairs (N1r): `flt` 10M REAL32 volts at 1.25 GS/s (as WFMSS01.FLT), `bin` 20M UINT16 codes (as
 * WFMSS01.BIN), both little-endian. Header numbers as the header writes them; checks recompute any sample.
 */
const clampCode = (c) => Math.max(0, Math.min(65535, Math.round(c)));
export const SRTB = {
  flt: {
    n: 10_000_000, source: 'C3', xStart: -4e-3, dt: 8e-10, yStart: -7.99512, yStop: 1.99512,
    v: (i) => Math.fround(1.5 * Math.sin((2 * Math.PI * i) / 12_500) + 0.02 * gauss(71, i)),
  },
  bin: {
    n: 20_000_000, source: 'C2', xStart: -8e-3, dt: 8e-10, yStart: -3.995117, yStop: 6.00473,
    code: (i) => clampCode(32_768 + 20_000 * Math.sin((2 * Math.PI * i) / 25_000) + 300 * gauss(72, i)),
  },
};
