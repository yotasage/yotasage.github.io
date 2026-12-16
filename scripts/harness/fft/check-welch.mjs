// U7d (BL320, BL321; notes-U7d-research.md §3): a tone's level and frequency on a Welch average and a weak tone's on one
// DFT, through runAnalysis (the worker's entry), against the fixture's truth, and no "coherent" claim unless every
// segment is (one length L for all, so whole cycles in one are whole cycles in all: |δ| ≤ 0.0551 bin, D7 as amended).
// Rows A-WELCH-TONE, A-WELCH-COH and A-LEVEL-LOW of accuracy.md §4. U7e (BL325): A-NOISE-COH, records of white noise
// alone at several seeds, one DFT and Welch, are never called coherent (no peak above D11's false-alarm level).

import * as importedWelch from '../../../lib/dsp/welch.ts';
import * as importedPresets from '../../../lib/fft/data/presetGen.ts';
import { analyse } from './check-tone.mjs';
import { WELCH_FIXTURES, WELCH_TONE, fixture } from './fixtures/families.mjs';
import { gauss, guard, row, unwrap } from './lib.mjs';

const WL = unwrap(importedWelch);
const PRESETS = unwrap(importedPresets);
const WINDOWS = [['auto', 'Auto'], ['hann', 'Hann'], ['blackman-harris', 'BH4']];
/** |δ| of a coherent reading at most (1 − sinc²δ ≤ 1 %). */
const COH_DELTA = 0.0551;

/** Level error (dB), frequency error (bins of the transform) and the coherence claim of `name` with `window`. */
function reading(name, window) {
  const fx = fixture(name);
  const r = analyse(fx, { window });
  const t = fx.truth;
  return {
    name, window, r, delta: fx.delta,
    dDb: 20 * Math.log10(r.tone.peakAmplitude / t.ampPk),
    dBin: (r.tone.refinedFreqHz - t.f0Hz) / t.df,
    coherent: r.tone.isCoherent,
    used: r.resolvedWindow,
  };
}

const worst = (res, k) => res.reduce((a, b) => (Math.abs(b[k]) > Math.abs(a[k]) ? b : a));
const said = (x) => `δ ${x.delta} ${x.dDb >= 0 ? '+' : ''}${x.dDb.toFixed(3)} dB ${x.dBin >= 0 ? '+' : ''}${x.dBin.toFixed(4)} bin${x.coherent ? ' coh' : ''}${x.window === 'auto' ? ` (${x.used})` : ''}`;

export async function runWelchChecks() {
  await guard('A-WELCH-TONE', 'layout', () => {
    const l = WL.welchLayout(WELCH_TONE.n, WELCH_TONE.segments, 0.5);
    if (l.segLen !== WELCH_TONE.segLen || l.count !== WELCH_TONE.segments) throw new Error(`welchLayout gives L ${l.segLen}, ${l.count} segments; the fixture assumes ${WELCH_TONE.segLen}`);
  });
  const all = [];
  for (const [window, short] of WINDOWS) {
    for (const level of ['weak', 'strong']) {
      await guard('A-WELCH-TONE', `${short} ${level}`, () => {
        const res = WELCH_FIXTURES.filter((d) => d.family === 'tone-welch' && d.level === level).map((d) => reading(d.name, window));
        all.push(...res);
        const w = worst(res, 'dDb');
        const ok = res.every((x) => Math.abs(x.dDb) <= 0.2 && Math.abs(x.dBin) <= 0.1);
        row({ budget: 'A-WELCH-TONE', fixture: `${short} ${level} (δ 0, .23, .5)`, value: w.dDb, truth: 0, diff: w.dDb, ok, detail: `level ±0.2 dB, f0 ±0.1 bin of the segment: ${res.map(said).join('; ')}` });
      });
    }
    await guard('A-LEVEL-LOW', short, () => {
      const x = reading('tone-weak-dft-0.23', window);
      all.push(x);
      row({ budget: 'A-LEVEL-LOW', fixture: `tone-weak-dft-0.23 ${short}`, value: x.dDb, truth: 0, diff: x.dDb, ok: Math.abs(x.dDb) <= 0.2 && Math.abs(x.dBin) <= 0.1, detail: `one DFT of 2^18, 16.5 dB under the noise: ${said(x)}` });
    });
  }
  await guard('A-WELCH-COH', 'claims', () => {
    // Plus one DFT of a strong tone off the grid (tone-nc at δ 0.25 and 0.5, 96 dB): never coherent either.
    const nc = ['tone-nc-0.25-96', 'tone-nc-0.5-96'].flatMap((name) => WINDOWS.map(([window]) => {
      const fx = fixture(name);
      const r = analyse(fx, { window });
      return { name, window, delta: fx.delta, coherent: r.tone.isCoherent };
    }));
    const cases = [...all, ...nc];
    const bad = cases.filter((x) => (x.coherent && Math.abs(x.delta) > COH_DELTA) || (x.delta === 0 && x.name.includes('strong') && !x.coherent));
    const claimed = cases.filter((x) => x.coherent).length;
    row({ budget: 'A-WELCH-COH', fixture: 'Welch, DFT and tone-nc', value: bad.length, truth: 0, diff: bad.length, ok: bad.length === 0, detail: `"coherent" only when |δ| ≤ ${COH_DELTA} (every segment then has whole cycles); a strong tone at δ 0 is; ${claimed} of ${cases.length} readings claimed${bad.length ? `; wrong: ${bad.map((x) => `${x.name} ${x.window}`).join(', ')}` : ''}` });
  });
  await guard('A-WELCH-COH', 'cycles row', () => {
    const on = (name, window) => analyse(fixture(name), { window }).metrics.find((m) => m.id === 'M-CYCLES');
    const w = on('tone-welch-0.23-strong', 'hann');
    const d = on('tone-weak-dft-0.23', 'hann');
    const ok = w?.label === 'Cycles per segment (M)' && w?.words?.label?.key === 'fft.m.cyclesSegment' && w.unit === 'non-coherent' && d?.label === 'Cycles in record (M)' && d?.words?.label?.key === 'fft.m.cycles';
    row({ budget: 'A-WELCH-COH', fixture: 'M-CYCLES on Welch', value: null, truth: null, diff: null, ok, detail: `Welch "${w?.label}" ${w?.formatted} ${w?.unit}; one DFT "${d?.label}"` });
  });
  await guard('A-NOISE-COH', 'claims', () => {
    // White noise alone (σ 1 mV, fs 1 MHz): one DFT of 8192 for Auto, Rectangular and Hann at seeds 1–8, and Welch of
    // 2^16 in 15 segments for Auto and Hann at seeds 1–4. Its "tone" is the largest noise bin; before BL325 any with
    // |δ| ≤ 0.0551 bin was called coherent (`near` counts them).
    const cases = [];
    const make = (n, seed) => {
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) x[i] = 1e-3 * gauss(i, 7919 * seed);
      return x;
    };
    for (let seed = 1; seed <= 8; seed++) {
      const fx = { name: `noise-${seed}`, samples: make(8192, seed), setup: { fs: 1e6, n: 8192, fullScale: 2, bits: null } };
      for (const window of ['auto', 'rectangular', 'hann']) cases.push({ seed, window, est: 'DFT', r: analyse(fx, { window }) });
    }
    for (let seed = 1; seed <= 4; seed++) {
      const fx = { name: `noise-w-${seed}`, samples: make(1 << 16, seed), setup: { fs: 1e6, n: 1 << 16, fullScale: 2, bits: null, estimator: 'welch', welchSegments: 15, welchOverlap: 0.5 } };
      for (const window of ['auto', 'hann']) cases.push({ seed, window, est: 'Welch', r: analyse(fx, { window }) });
    }
    const bad = cases.filter((c) => c.r.tone.isCoherent);
    const near = cases.filter((c) => Math.abs(c.r.conditions.tone.deltaBins) <= COH_DELTA).length;
    row({ budget: 'A-NOISE-COH', fixture: 'white noise, 8 + 4 seeds', value: bad.length, truth: 0, diff: bad.length, ok: bad.length === 0, detail: `${cases.length} readings (DFT 8192 Auto, Rect, Hann; Welch 2^16 Auto, Hann), ${bad.length} called coherent; ${near} have |δ| ≤ ${COH_DELTA}${bad.length ? `; wrong: ${bad.map((c) => `${c.est} ${c.window} seed ${c.seed}`).join(', ')}` : ''}` });
  });
  await guard('A-NOISE-COH', 'skirt in a band', () => {
    // The owner's case (U7e): the SPICE var-step example (317 kHz) with the band 0–100.77 kHz kept from another record.
    // The band's largest bin is the tone's skirt; before BL325 Hann and Blackman–Harris called it "6 coherent".
    const ds = PRESETS.generateBuiltinPreset('variable-step');
    const fx = { name: 'variable-step', samples: Float64Array.from(ds.data[1]), time: Float64Array.from(ds.data[0]), setup: { fs: 10e6, n: 4096, fullScale: 1.8, bits: 12 } };
    const res = [['auto', 'Auto'], ['rectangular', 'Rect'], ['hann', 'Hann'], ['blackman-harris', 'BH4'], ['flattop', 'Flat top']].map(([window, short]) => {
      const r = analyse(fx, { window, band: [0, 100.77e3] });
      return { short, coherent: r.tone.isCoherent, f: r.tone.refinedFreqHz };
    });
    const bad = res.filter((x) => x.coherent);
    row({ budget: 'A-NOISE-COH', fixture: 'var-step, band 0–100.77 kHz', value: bad.length, truth: 0, diff: bad.length, ok: bad.length === 0, detail: `the tone's skirt in the band is no tone: ${res.map((x) => `${x.short} ${(x.f / 1e3).toFixed(2)} kHz${x.coherent ? ' coh' : ''}`).join(', ')}` });
  });
}
