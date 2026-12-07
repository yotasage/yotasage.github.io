// npm run check, section "stream: …" (step P4a of docs/plotter/plan.md): files read through the data core's
// streaming `load` in Node, with the core's pauses as real tasks (setImmediate). Times the large fixtures against the
// budgets B-OPEN-CSV (full ≤ 8 s, first overview ≤ 3 s) and B-OPEN-RAW (≤ 2 s); the longest task while loading
// (event-loop gap, so the conversion after the read counts too) against the 10 ms slice budget; the messy CSV's
// import error through the protocol; Cancel answered with `cancelled` and no dataset. Equality of the streaming and
// whole-file readers on every fixture is the unit test lib/waveforms/stream/stream.test.ts.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as importedCore from '../../../lib/plotter/worker/core.ts';
import * as importedRec from '../../../lib/plotter/render/recording.ts';
import * as importedTiming from '../../../lib/plotter/worker/timingTest.ts';
import { expect, guard, note, OUT, readAb, section, skip } from './lib.mjs';

const unwrap = (m) => m.default ?? m;
const C = unwrap(importedCore);
const R = unwrap(importedRec);
export const TT = unwrap(importedTiming);
const v = 1;

globalThis.ImageData ??= class {};

function core() {
  const replies = [];
  const surface = (width, height) => {
    const c = R.createRecordingCanvas(width, height, 1);
    return { ctx: c.getContext('2d'), frame: () => ({ width, height, ops: c.ops }) };
  };
  const c = new C.DataCore({ post: (m) => replies.push(m), surface, schedule: (fn) => setImmediate(fn) });
  const of = (type) => replies.filter((r) => r.type === type);
  return { c, replies, of };
}

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc');
let ballast = null;

/**
 * Loads through the core; the longest event-loop gap while loading is the longest task. The garbage the earlier
 * checks left is collected first (a worker's heap holds only its own datasets).
 */
export async function timedLoad(name, data, extra = {}, onReply) {
  ballast = null;
  gc();
  // F55: the memory of the arrays just collected is given back to the system later, and the next large allocation
  // waits for it (8–16 ms on Windows): without this one, the load's first column paid it in its first slice. Kept until
  // the next load, so it is no garbage of this one.
  ballast = new ArrayBuffer(1 << 27);
  const h = core();
  const t0 = performance.now();
  let last = t0;
  let maxGap = 0;
  let firstBuilt = NaN;
  let stop = false;
  const spin = () => {
    const t = performance.now();
    if (t - last > maxGap) maxGap = t - last;
    last = t;
    if (!stop) setImmediate(spin);
  };
  setImmediate(spin);
  h.c.handle({ v, type: 'load', job: 1, name, data, precision: 'auto', progress: true, ...extra });
  const deadline = t0 + 120_000;
  while (performance.now() < deadline) {
    if (Number.isNaN(firstBuilt) && h.of('loadProgress').some((p) => p.built > 0)) firstBuilt = performance.now() - t0;
    if (onReply) onReply(h);
    if (h.of('result').length + h.of('error').length + h.of('cancelled').length > 0) break;
    await new Promise((r) => setTimeout(r, 2));
  }
  const total = performance.now() - t0;
  stop = true;
  return { h, total, firstBuilt, maxGap, slices: h.c.loadStats };
}

/**
 * The time limits of a `timedLoad`: the whole load within `budget` ms, the first overview data within `first` (when
 * given), the reader's own slices within `sliceLimit` and the longest task (event-loop gap, which also holds Node's
 * pauses: garbage collection) within one 60 Hz frame. What users feel is B-LONG in the browser (no task over 50 ms).
 */
export function loadTiming(r, budget, first, sliceLimit = 10) {
  return [
    r.total > budget && `total ${r.total.toFixed(0)} ms over ${budget} ms`,
    first !== undefined && !(r.firstBuilt <= first) && `first overview data at ${r.firstBuilt.toFixed(0)} ms, over ${first} ms`,
    r.slices.maxSliceMs > sliceLimit && `longest reader slice ${r.slices.maxSliceMs.toFixed(1)} ms over ${sliceLimit} ms`,
    r.maxGap > 16 && `longest task ${r.maxGap.toFixed(1)} ms over 16 ms`,
  ];
}

/** `timedLoad` judged by `loadTiming`, loaded again up to three times while a limit is missed (F55, timingTest.ts). */
export function timedLoadRetry(load, budget, first, sliceLimit = 10) {
  return TT.timedRetry(load, (r) => loadTiming(r, budget, first, sliceLimit));
}

function monotonic(list) {
  for (let i = 1; i < list.length; i++) if (list[i].bytes < list[i - 1].bytes || list[i].rows < list[i - 1].rows) return `step ${i} went back`;
  return '';
}

export async function runStreamChecks() {
  section('stream: streaming load through the core');

  for (const [file, budget, first] of [['gen-csv-100MB.csv', 8000, 3000], ['gen-raw-50MB.raw', 2000, 2000]]) {
    await guard(`stream ${file}`, async () => {
      const path = join(OUT, file);
      if (!existsSync(path)) return skip(file, 'fixture missing: run npm run fixtures');
      const t = await timedLoadRetry(() => timedLoad(file, readAb(path)), budget, first);
      const r = t.value;
      const prog = r.h.of('loadProgress');
      const p = [...t.problems];
      if (r.h.of('error').length) p.push(`error ${JSON.stringify(r.h.of('error')[0])}`);
      if (!r.h.of('result').length) p.push('no result');
      const mono = monotonic(prog);
      if (mono) p.push(mono);
      if (prog.length && prog[prog.length - 1].bytes !== prog[prog.length - 1].total) p.push('progress does not reach the file size');
      const detail = `total ${r.total.toFixed(0)} ms, first pyramid data ${r.firstBuilt.toFixed(0)} ms, longest task ${r.maxGap.toFixed(1)} ms (reader slices ${r.slices.slices}, longest ${r.slices.maxSliceMs.toFixed(1)} ms), ${prog.length} progress replies${t.runs > 1 ? ` (${t.report})` : ''}`;
      note(`${file} timing`, detail);
      expect(`${file}: loads within budget, reader slices ≤ 10 ms, tasks ≤ 16 ms, progress monotonic`, p, detail);
    });
  }

  await guard('stream messy', async () => {
    const path = join(OUT, 'gen-csv-messy.csv');
    if (!existsSync(path)) return skip('gen-csv-messy', 'fixture missing');
    const r = await timedLoad('gen-csv-messy.csv', readAb(path), { badLines: 'error' });
    const e = r.h.of('error')[0];
    const p = [];
    if (!e || e.code !== 'importLine') p.push(`no importLine error: ${JSON.stringify(e)}`);
    else if (e.params.line !== '1042' || e.params.column !== '3' || !e.params.fixes.includes('skip-bad-lines')) p.push(JSON.stringify(e.params));
    const fixed = await timedLoad('gen-csv-messy.csv', readAb(path), { badLines: 'skip', decimalComma: true, delimiter: ';' });
    if (!fixed.h.of('result').length) p.push(`with the fixes: ${JSON.stringify(fixed.h.of('error')[0])}`);
    expect('gen-csv-messy: error at line 1042, column 3 with "skip bad lines"; loads with the fixes (D29)', p, e?.message ?? '');
  });

  await guard('stream cancel', async () => {
    const path = join(OUT, 'gen-csv-100MB.csv');
    if (!existsSync(path)) return skip('stream cancel', 'fixture missing');
    let sent = false;
    const r = await timedLoad('gen-csv-100MB.csv', readAb(path), {}, (h) => {
      if (!sent && h.of('loadProgress').length >= 5) {
        sent = true;
        h.c.handle({ v, type: 'cancel', job: 1 });
      }
    });
    const p = [];
    if (r.h.of('cancelled').length !== 1) p.push('no cancelled reply');
    if (r.h.of('result').length || r.h.of('meta').length) p.push('a dataset was added');
    note('stream cancel', `cancelled after ${r.total.toFixed(0)} ms`);
    expect('Cancel during a streaming load answers cancelled and adds nothing', p);
  });
}
