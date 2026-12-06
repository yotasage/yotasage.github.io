// npm run check, section "defaults" (X4, D24, ux.md §5): each example and each fixture opens with the expected
// lanes, axes (units per lane and side), digital lanes, Bode lanes, line width classes, log X and clock-time X, with
// no click: the page's own rules (lib/plotter/defaults.ts `ingestWithDefaults`) on the data the page's reader gives
// (lib/plotter/worker/load.ts `loadDataset`). Also F44 (the timestamp CSV reads with real times and the X axis shows
// dates) and F49 (two files with the same channel names give distinct trace names).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedDefaults from '../../../lib/plotter/defaults.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedShell from '../../../lib/plotter/data/shell.ts';
import * as importedLoad from '../../../lib/plotter/worker/load.ts';
import * as importedTicks from '../../../lib/plotter/ticks.ts';
import { expect, guard, OUT, REAL, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const Df = unwrap(importedDefaults);
const Pr = unwrap(importedPresets);
const Sh = unwrap(importedShell);
const Ld = unwrap(importedLoad);
const Tk = unwrap(importedTicks);

/** One line per figure: `<mode>; lanes; widths; flags`, lanes as `L[V] R[A]`, digital lanes as `D×n`. */
function summary(traces, figure, datasets) {
  const digital = new Set();
  for (const t of traces) {
    const ch = datasets.find((d) => d.id === t.datasetId)?.channels.find((c) => c.id === t.channelId);
    if (ch?.kind === 'digital') digital.add(t.id);
  }
  const d = Df.describeDefaults(traces, figure, digital);
  const lanes = d.lanes
    .map((l) => (l.lane < 0 ? `D×${l.digital}` : [l.left.length ? `L[${l.left.join(',')}]` : '', l.right.length ? `R[${l.right.join(',')}]` : ''].filter(Boolean).join(' ')))
    .join(' | ');
  const flags = [d.xLog ? 'logX' : '', d.timeAxis ? 'clock' : ''].filter(Boolean).join(',');
  return `${d.mode}; ${lanes}; ${d.widths.join(',')}${flags ? `; ${flags}` : ''}`;
}

/** Examples: the preset's own figure, as the gallery opens it. */
const EXAMPLES = [
  ['rlc-corners', 'line; L[V]; normal,custom'],
  ['serdes-eye', 'eye; L[V]; custom'],
  ['mixed-vcd', 'digital; D×5 | L[V]; custom'],
  ['bode-filter', 'line; L[dB] R[deg]; custom; logX'],
  ['sensor-fit', 'scatter; L[V]; normal'],
  ['spice-diffamp', 'line; L[V] R[A]; bold,custom'],
];

/** Fixtures: [label, path, options, expected summary, why]. */
const FIXTURES = [
  ['gen-csv-messy', join(OUT, 'gen-csv-messy.csv'), { badLines: 'skip' }, 'line; L[s] | L[V] | L[mA] | L[°C]; normal; clock', 'four units → four lanes; timestamps → clock time (F44)'],
  ['py_excel_no.csv', join(REAL, 'py_excel_no.csv'), {}, 'line; L[V] R[A]; bold', 'V and A → left and right axis'],
  ['gen-xy-500k', join(OUT, 'gen-xy-500k.csv'), {}, 'line; L[]; fine', 'no units → one axis; 500k points → 1 px lines'],
  ['gen-1M-2ch', join(OUT, 'gen-1M-2ch.npz'), {}, 'line; L[]; fine', 'no units → one axis; 1M points → 1 px lines'],
  ['gen-vcd-large', join(OUT, 'gen-vcd-large.vcd'), {}, 'digital; D×8; fine', 'digital channels → digital lanes'],
  ['ltspice_tran.raw', join(REAL, 'ltspice_tran.raw'), {}, 'line; L[V] R[A]; normal', 'V and A → left and right axis'],
  ['ltspice_ac.raw', join(REAL, 'ltspice_ac.raw'), {}, 'line; L[dB] | L[deg]; bold; logX', 'complex AC → magnitude lane over phase lane, log X'],
  ['ngspice_ac_binary.raw', join(REAL, 'ngspice_ac_binary.raw'), {}, 'line; L[dB] | L[deg]; bold; logX', 'complex AC → magnitude lane over phase lane, log X'],
  ['ngspice_ac_ascii.raw', join(REAL, 'ngspice_ac_ascii.raw'), {}, 'line; L[dB] | L[deg]; bold; logX', 'complex AC, ASCII'],
  ['ngspice_tran_ascii.raw', join(REAL, 'ngspice_tran_ascii.raw'), {}, 'line; L[V] R[A]; normal', 'V and A → left and right axis'],
  ['py_savez.npz', join(REAL, 'py_savez.npz'), {}, 'line; L[V] R[A]; bold', 'v and i → left and right axis'],
  ['py_int16_stereo.wav', join(REAL, 'py_int16_stereo.wav'), {}, 'line; L[FS]; bold', 'two WAV channels in full scale → one axis'],
];

const ab = (path) => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

async function open(path, opts) {
  const name = path.split(/[\\/]/).pop();
  return Ld.loadDataset({ name, data: ab(path), precision: 'auto', badLines: 'error', ...opts });
}

function ingest(pds, replace = true, prev = null) {
  return Df.ingestWithDefaults({
    existingDatasets: prev?.datasets ?? [],
    existingTraces: prev?.traces ?? [],
    incoming: pds.map((pd) => Sh.shellOf(pd)),
    figure: prev?.figure ?? Pr.createBaseFigure(),
    replace,
    palette: ['#0072b2', '#e69f00', '#009e73', '#cc79a7'],
  });
}

/** `expected` may override a fixture's expected summary by label (none do today). */
export async function runDefaultsChecks(expected = new Map()) {
  section('defaults: examples');
  for (const [id, want] of EXAMPLES) {
    await guard(`example ${id}`, () => {
      const p = Pr.PLOTTER_PRESETS.find((x) => x.id === id);
      const w = p.build();
      const got = summary(w.traces, w.figure, w.datasets);
      expect(`example ${id}: ${want}`, got === want ? [] : [`got "${got}"`], got);
    });
  }

  section('defaults: fixtures');
  const seen = new Map();
  for (const [label, path, opts, want0, why] of FIXTURES) {
    if (!existsSync(path)) {
      skip(`fixture ${label}`, 'fixture missing: run npm run fixtures / npm run real');
      continue;
    }
    await guard(`fixture ${label}`, async () => {
      const pd = await open(path, opts);
      const r = ingest([pd]);
      const got = summary(r.traces, r.figure, r.datasets);
      const want = expected.get(label) ?? want0;
      seen.set(label, { pd, r });
      expect(`fixture ${label} (${why}): ${want}`, got === want ? [] : [`got "${got}"`], `${got}; layout ${r.layout}`);
    });
  }

  section('defaults: F44 clock time, F49 names by file');
  const messy = seen.get('gen-csv-messy');
  if (messy) {
    await guard('F44', () => {
      const { pd, r } = messy;
      const problems = [];
      const want = new Date(2026, 11, 4, 10, 0, 0, 0).getTime() / 1000;
      if (pd.timeOrigin !== want) problems.push(`time origin ${pd.timeOrigin}, want ${want} (2026-12-04 10:00:00 local)`);
      // Line 1042 is skipped, so the axis has one 20 ms gap and is kept as samples.
      const x = pd.time.kind === 'uniform' ? null : pd.time.values;
      const last = x ? x[x.length - 1] : pd.time.t0 + pd.time.dt * (pd.time.n - 1);
      const step = x ? x[1] - x[0] : pd.time.dt;
      if (Math.abs(step - 0.01) > 1e-9 || Math.abs(last - 49.99) > 1e-6) problems.push(`X step ${step}, last ${last}; want 0.01 s and 49.99 s`);
      if (r.figure.xTimeOrigin !== want) problems.push('figure has no time origin');
      const ticks = Tk.linearTicks(0, last, { lengthPx: 900, fontPx: 11, timeOrigin: r.figure.xTimeOrigin });
      const first = ticks.ticks[0]?.label ?? '';
      if (!first.includes('2026-12-04')) problems.push(`first X tick "${first}" carries no date`);
      if (!ticks.ticks.slice(1).every((t) => /^\d\d:\d\d/.test(t.label))) problems.push(`later ticks ${ticks.ticks.map((t) => t.label).join(' ')}`);
      expect('F44: the timestamp CSV reads with real times (10 ms steps from 2026-12-04 10:00:00) and the X axis shows the date', problems, `${x ? x.length : pd.time.n} rows; ticks ${ticks.ticks.map((t) => t.label).join(' · ')}`);
    });
  }
  const a = join(REAL, 'py_savez.npz');
  const b = join(REAL, 'py_savez_compressed.npz');
  if (existsSync(a) && existsSync(b)) {
    await guard('F49', async () => {
      const pa = await open(a, {});
      const pb = await open(b, {});
      const together = ingest([pa, pb]);
      const later = ingest([pb], false, ingest([pa]));
      const problems = [];
      for (const [how, r] of [['opened together', together], ['opened one after the other', later]]) {
        const labels = r.traces.map((t) => t.label);
        if (new Set(labels).size !== labels.length) problems.push(`${how}: ${labels.join(', ')}`);
        if (!labels.every((l) => l.endsWith('(py_savez)') || l.endsWith('(py_savez_compressed)'))) problems.push(`${how}: not named by file: ${labels.join(', ')}`);
      }
      expect('F49: two files with the same channel names give distinct trace names, by file', problems, together.traces.map((t) => t.label).join(', '));
    });
  } else skip('F49', 'fixture missing: run npm run real');
}
