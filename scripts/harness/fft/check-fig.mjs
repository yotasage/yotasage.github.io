// FIG (U2a-2, U2a-3b): the FFT figure builder (lib/fft/plot/figure.ts) per view and fixture, one row per aspect (axes,
// series, markers, floors, spans, legend) against fixed values (fixtures/fig-golden.json, through
// lib/fft/plot/figureCheck.ts). The values were taken at 36a450f, where these 20 cases matched the old engine's
// buildPlotSpec within 1e-9 relative in every aspect (notes-U2a-2.md, notes-U2a-3b.md). `--write-fig-golden` writes
// them again from the builder (only on purpose, with the reason in the step's notes). FIG-T times the builder on a
// 2^20-point spectrum (first build of a unit ≤ 30 ms, a build with the unit cached ≤ 5 ms).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedFigure from '../../../lib/fft/plot/figure.ts';
import * as importedCheck from '../../../lib/fft/plot/figureCheck.ts';
import * as importedWindows from '../../../lib/dsp/windows.ts';
import { fixture } from './fixtures/families.mjs';
import { analyse } from './check-tone.mjs';
import { ARGS, HERE, guard, row, unwrap } from './lib.mjs';

const FIG = unwrap(importedFigure);
const CHK = unwrap(importedCheck);
const WIN = unwrap(importedWindows);
const GOLDEN = join(HERE, 'fixtures', 'fig-golden.json');

export const VIEW = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: true,
  noiseFloor: true,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

const cache = new Map();
function result(name, over = {}) {
  const key = `${name}|${JSON.stringify(over)}`;
  if (!cache.has(key)) cache.set(key, analyse(fixture(name), over));
  return cache.get(key);
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** The 21 cases (20 since U2a-2, one with pinned markers and cursors since U3c): name, the result, the view's changes from VIEW. */
export function figCases() {
  const BH = { kind: 'blackman-harris', params: WIN.DEFAULT_WINDOW_PARAMS };
  const WELCH = { estimator: 'welch', welchSegments: 16 };
  return [
    ['coh12 spec', () => result('tone-coh-12', { band: [1e3, 4e5] }), {}],
    ['coh12 log f0w', () => result('tone-coh-12', { band: [1e3, 4e5] }), { xScale: 'log', windowAtF0: true }],
    ['coh12 dBV noise', () => result('tone-coh-12'), { yUnit: 'dBV', scale: 'noise' }],
    ['nc Auto f0w', () => result('tone-nc-0.25-96'), { windowAtF0: true }],
    ['nc Auto NSD', () => result('tone-nc-0.25-96'), { yUnit: 'nsd' }],
    ['welch1M ASD', () => result('noise-white-1M', WELCH), { yUnit: 'asd' }],
    ['welch1M time w', () => result('noise-white-1M', WELCH), { tab: 'time', windowed: true }],
    ['welch1M int log', () => result('noise-white-1M', WELCH), { tab: 'intnoise', xScale: 'log' }],
    ['harm harmonics', () => result('tone-harm'), { tab: 'harmonics' }],
    ['harm spec', () => result('tone-harm'), {}],
    ['harm time', () => result('tone-harm'), { tab: 'time' }],
    ['coh12 time w', () => result('tone-coh-12'), { tab: 'time', windowed: true }],
    ['nc shape', () => result('tone-nc-0.25-96'), { tab: 'window', windowView: 'shape' }],
    ['nc resp', () => result('tone-nc-0.25-96'), { tab: 'window', windowView: 'response' }],
    ['nc shape +BH', () => result('tone-nc-0.25-96'), { tab: 'window', windowView: 'shape', windowCompare: BH }],
    ['nc resp +BH', () => result('tone-nc-0.25-96'), { tab: 'window', windowView: 'response', windowCompare: BH }],
    ['coh12 intnoise', () => result('tone-coh-12'), { tab: 'intnoise' }],
    ['cmp3', () => result('tone-coh-12'), { compare: [result('tone-coh-8'), result('tone-harm')] }],
    ['cmp3 log dBV', () => result('tone-coh-12'), { compare: [result('tone-coh-8'), result('tone-harm')], xScale: 'log', yUnit: 'dBV' }],
    ['ideal1M spec', () => result('tone-coh-ideal'), {}],
    // U3c: two pinned markers and cursors A and B (a new case; the 20 above are unchanged).
    ['harm pinned+AB', () => result('tone-harm'), { pinned: [{ id: 'm1', bin: 4022, label: 'M1' }, { id: 'm2', bin: 6033, label: 'probe' }], cursors: { a: 1900, b: 2200 } }],
  ];
}

export async function runFigChecks() {
  if (ARGS.has('--write-fig-golden')) {
    const out = {};
    for (const [name, make, over] of figCases()) out[name] = CHK.figureSummary(FIG.buildFftFigure(make(), { ...VIEW, ...over }));
    writeFileSync(GOLDEN, `${JSON.stringify(out)}\n`);
    console.log(`wrote ${GOLDEN}`);
  }
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8'));
  for (const [name, make, over] of figCases()) {
    await guard('FIG', name, () => {
      const want = golden[name];
      if (!want) throw new Error(`no fixed values for ${name} in fixtures/fig-golden.json`);
      for (const p of CHK.compareSummary(FIG.buildFftFigure(make(), { ...VIEW, ...over }), want)) {
        row({ budget: 'FIG', fixture: `${name}: ${p.aspect}`, ok: p.ok, detail: p.detail });
      }
    });
  }

  // FIG-T: a 2^20-point spectrum (tone-coh-ideal: 524 289 bins), each unit's first build and builds with it cached.
  await guard('FIG-T', 'ideal-1M', () => {
    const r = result('tone-coh-ideal');
    FIG.buildFftFigure(result('tone-coh-12'), VIEW); // warm the code
    const first = [];
    const cached = [];
    for (const [yUnit, scale] of [['dBV', 'tone'], ['dBm', 'tone'], ['asd', 'tone'], ['nsd', 'tone'], ['dBFS', 'noise']]) {
      const view = { ...VIEW, yUnit, scale };
      let t = performance.now();
      FIG.buildFftFigure(r, view);
      first.push(performance.now() - t);
      for (let i = 0; i < 5; i++) {
        t = performance.now();
        FIG.buildFftFigure(r, view);
        cached.push(performance.now() - t);
      }
    }
    const f = Math.max(...first);
    const c = median(cached);
    row({ budget: 'FIG-T', fixture: 'ideal1M first of unit', value: f, truth: 30, ok: f <= 30, detail: `ms, max of 5 units (median ${median(first).toFixed(1)} ms)` });
    row({ budget: 'FIG-T', fixture: 'ideal1M unit cached', value: c, truth: 5, ok: c <= 5, detail: `ms, median of 25 builds (max ${Math.max(...cached).toFixed(2)} ms)` });
  });
}
