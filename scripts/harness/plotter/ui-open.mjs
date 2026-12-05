// npm run ui, area "open": each fixture the page reads is opened through the Data tab's file input on a fresh page;
// a trace must be drawn (coloured pixels on the canvas, and the canvas changed from the preset) and the trace list
// must name every channel the site's own reader finds in the file (parsed again in Node). The large fixture is
// timed with a 60 s limit (S1c measures it properly).

import { existsSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { OUT, REAL, expect, expectFail, note, parseLikeWorker, readAb, section, skip } from './lib.mjs';
import { applyFix, closeArea, diffBox, frames, openArea, openFiles, snap, traceListText } from './ui-lib.mjs';

const FILES = [
  { path: join(OUT, 'gen-1M-2ch.npz') },
  { path: join(OUT, 'gen-vcd-large.vcd') },
  { path: join(OUT, 'gen-xy-500k.csv') },
  { path: join(OUT, 'gen-raw-50MB.raw') },
  // Timestamp first column with decimal-comma fractions: every X value is NaN today, nothing is drawn (F44).
  // P4b: the first read stops at line 1042 (the error card); its "Skip lines" fix loads it.
  { path: join(OUT, 'gen-csv-messy.csv'), drawFinding: 'F44', fix: 'skip-bad-lines' },
  { path: join(REAL, 'ngspice_tran_binary.raw') },
  { path: join(REAL, 'ngspice_ac_ascii.raw') },
  { path: join(REAL, 'ngspice_loop_ascii.raw') },
  { path: join(REAL, 'py_savez_compressed.npz') },
  { path: join(REAL, 'py_1d_f8.npy') },
  { path: join(REAL, 'py_int16_stereo.wav') },
  { path: join(REAL, 'py_excel_no.csv') },
];
// 160 MB; opened only to time it (the reader's names are known: one channel v(out)).
const LARGE = { path: join(OUT, 'gen-10M-nonuniform.raw'), names: ['v(out)'], limit: 60000 };

async function openOne(browser, base, f) {
  const name = basename(f.path);
  if (!existsSync(f.path)) { skip(`${name} opens`, 'fixture missing: run npm run fixtures / npm run real'); return; }
  const names = f.names ?? (await parseLikeWorker(name, readAb(f.path))).channels.map((c) => c.name);
  const { context, page } = await openArea(browser, base, `open:${name}`);
  try {
    const before = await snap(page, 'preset');
    let r = await openFiles(page, [f.path], f.limit ?? 30000);
    if (f.fix && r.done && !r.done.ok && r.done.fixes?.includes(f.fix)) r = await applyFix(page, f.fix, 30000);
    const mb = (statSync(f.path).size / 1e6).toFixed(1);
    if (!r.done) {
      if (f.limit) note(`${name} (${mb} MB) opens within ${f.limit / 1000} s`, `not loaded after ${(r.ms / 1000).toFixed(1)} s (S1c measures it)`);
      else expect(`${name} opens`, [`not loaded after ${(r.ms / 1000).toFixed(1)} s`]);
      return;
    }
    if (!r.done.ok) { expect(`${name} opens`, [`refused: ${r.done.error}`]); return; }
    if (f.limit) note(`${name} (${mb} MB) open time`, `${(r.ms / 1000).toFixed(1)} s from setInputFiles to the "Loaded" toast`);
    await frames(page);
    const after = await snap(page, 'loaded');
    const d = await diffBox(page, 'preset', 'loaded');
    const drawn = [
      after.chromatic > 1500 ? '' : `only ${after.chromatic} coloured pixels on the canvas (preset had ${before.chromatic})`,
      d.count > 1000 ? '' : `canvas barely changed from the preset (${d.count} px)`,
    ];
    if (f.drawFinding) expectFail(f.drawFinding, `${name}: a trace is drawn`, drawn);
    else expect(`${name}: a trace is drawn`, drawn, `${after.chromatic} coloured px, opened in ${(r.ms / 1000).toFixed(1)} s`);
    const list = await traceListText(page);
    const missing = names.filter((n) => !list.includes(n));
    expect(`${name}: the trace list names its ${names.length} channel(s)`, missing.length ? [`missing ${missing.join(', ')}`] : [], names.slice(0, 6).join(', ') + (names.length > 6 ? ', …' : ''));
  } finally {
    await closeArea(`open:${name}`, context, page);
  }
}

export async function runOpen(browser, base) {
  section('open');
  for (const f of FILES) await openOne(browser, base, f);
  section('open large');
  await openOne(browser, base, LARGE);
}
