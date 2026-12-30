// The S3a loggers' bench in Node (run by npm run check, or alone: npm run bench): the lab board's simulated day
// through four loggers (raw, text rotated at midnight, the temperature CSV, filtered JSON lines), and B-RATE-LOG's
// cost: the fire hose's lines (B-RATE's stream) through four loggers (raw, text, CSV with 3 captures, filtered JSON
// lines), measured against the same stream without loggers. V1a: captures built of steps against the same capture
// written by hand, and the cost of modifiers. V1b: a logger of ten values planned from the captures list on the fire
// hose, as CSV and as a text template. Prints one row per measurement and, last,
// `BENCH <json>` for check.mjs.
//
// usage: node bench-loggers.mjs [folder compileSerial made]

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { compileSerial } from './lib.mjs';

let dir = process.argv[2];
let cleanup = null;
if (!dir) {
  const c = compileSerial();
  dir = c.outDir;
  cleanup = c.cleanup;
}
const require = createRequire(join(dir, 'bench.js'));
const { BASE } = require('./logging/testbase.js');
const { Rig } = require('./serial/logger/testkit.js');
const { fromPreset } = require('./serial/logger/logger.js');
const { simulate } = require('./serial/devices/simulate.js');
const { deviceById } = require('./serial/devices/index.js');
const { fireHoseLine } = require('./serial/devices/fireHose.js');

const rows = [];
const row = (name, ok, detail) => {
  rows.push({ row: name, ok, detail });
  console.log(`${name.padEnd(44)} ${ok === null ? 'INFO' : ok ? 'PASS' : 'FAIL'}  ${detail}`);
};

// --- the lab board's day -------------------------------------------------------------------------------------------
{
  const lab = deviceById('lab-board');
  let t0 = performance.now();
  const sim = await simulate(lab.program, { seconds: 86_400, seed: 1, lineEnd: '\r\n' });
  const simMs = performance.now() - t0;
  const time = (loggers) => {
    const rig = new Rig();
    rig.now = BASE;
    if (loggers) {
      rig.set.add({ name: 'raw', format: 'raw' });
      rig.set.add({ name: 'text', format: 'text', rotate: { midnight: true } });
      rig.set.add(fromPreset(lab.loggers[0]));
      rig.set.add({
        name: 'filtered', format: 'json', rule: { steps: [{ kind: 'include', text: 'clock locked' }, { kind: 'exclude', text: 'not ready' }] },
        capture: { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` }, columns: ['time', 'temp', 'line'], throttle: { every: 60 },
      });
    }
    const t = performance.now();
    rig.feed(sim, BASE);
    rig.set.stopAll();
    return [performance.now() - t, rig.store.end];
  };
  time(true);
  const [plain] = time(false);
  const [all, lines] = time(true);
  row('loggers: lab board 24 h, four loggers', all < 3000, `${all.toFixed(0)} ms for ${lines} lines (lines alone ${plain.toFixed(0)} ms; the simulation itself ${simMs.toFixed(0)} ms) (budget: well under a few seconds)`);
}

// --- B-RATE-LOG: the fire hose through four loggers ------------------------------------------------------------------
{
  const LINES = 300_000;
  const enc = new TextEncoder();
  const chunks = [];
  for (let n = 0; n < LINES; n += 150) {
    let s = '';
    for (let k = n; k < n + 150; k++) s += `${fireHoseLine(k)}\n`;
    chunks.push(enc.encode(s));
  }
  const run = (loggers) => {
    const rig = new Rig();
    rig.now = BASE;
    if (loggers) {
      rig.set.add({ name: 'raw', format: 'raw' });
      rig.set.add({ name: 'text', format: 'text' });
      rig.set.add({ name: 'csv', format: 'csv', capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d+) (?<first>\S)\S*?(?<last>\S)$` } });
      rig.set.add({
        name: 'json', format: 'json', rule: { steps: [{ kind: 'include', text: String.raw`^\d*0 `, regex: true }] },
        capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d+)` }, columns: ['time', 'seq', 'line'],
      });
    }
    const t = performance.now();
    for (let k = 0; k < chunks.length; k++) rig.push(chunks[k], BASE + k * 10);
    rig.set.stopAll();
    const ms = performance.now() - t;
    const recs = rig.set.loggers.map((l) => l.records);
    return [ms, recs, rig.set.loggers.map((l) => l.state)];
  };
  run(true);
  run(false);
  let best = Infinity;
  let plainBest = Infinity;
  let recs = [];
  let states = [];
  for (let k = 0; k < 3; k++) {
    plainBest = Math.min(plainBest, run(false)[0]);
    const r = run(true);
    if (r[0] < best) [best, recs, states] = r;
  }
  const loggerMs = Math.max(best - plainBest, 1e-3);
  const rate = LINES / (loggerMs / 1000);
  const complete = recs[1] === LINES && recs[2] === LINES && recs[3] === LINES / 10 && states.every((s) => s === 'stopped');
  row('B-RATE-LOG: four loggers on the fire hose (Node)', rate >= 150_000 && complete, `${(rate / 1000).toFixed(0)} k lines/s through the four loggers alone (${loggerMs.toFixed(0)} ms for ${LINES} lines, ${(loggerMs * 1000 / LINES).toFixed(2)} µs a line); with lines and store ${(LINES / (best / 1000) / 1000).toFixed(0)} k lines/s; records ${recs.join('/')}; = ${(rate / 15_000).toFixed(0)}× B-RATE's 15 000 lines/s (budget ≥ 10×)`);
}

// --- V1a: captures built of steps against the hand-written regex (D502, D531) ---------------------------------------
{
  const { createCapture } = require('./serial/logger/capture.js');
  const { compileSteps } = require('./serial/logger/stepsCompile.js');
  require('./serial/logger/mods.js'); // runs the modifiers, as the worker does (D532)
  const lab = deviceById('lab-board');
  const gps = deviceById('gps-receiver');
  const labLines = (await simulate(lab.program, { seconds: 3600, seed: 1, lineEnd: '\r\n' })).text.split(/\r?\n/);
  const gpsLines = (await simulate(gps.program, { seconds: 600, seed: 3, lineEnd: '\r\n' })).text.split(/\r?\n/);
  /** ns a line for a capture's exec over `lines`, best of 5 runs of `reps` passes. */
  const cost = (spec, lines, reps) => {
    const c = createCapture(spec);
    let hits = 0;
    let best = Infinity;
    for (let run = 0; run < 6; run++) {
      hits = 0;
      const t = performance.now();
      for (let r = 0; r < reps; r++) for (let i = 0; i < lines.length; i++) if (c.exec(lines[i])) hits++;
      const ns = ((performance.now() - t) * 1e6) / (reps * lines.length);
      if (run > 0) best = Math.min(best, ns);
    }
    return [best, hits];
  };
  const pairs = [
    ['lab board temperature (between, a number)', labLines, String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp' }, 1.5],
    ['lab board, any case (contains t1, between)', labLines, String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, { steps: [{ kind: 'contains', text: 't1', ignoreCase: true }, { kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp' }, null],
    ['GPS latitude (starts with, field 3)', gpsLines, String.raw`^\$GPGGA,[^,]*,(?<lat>[^,]*)`, { steps: [{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n: 3, sep: ',' }], name: 'lat' }, null],
  ];
  for (const [what, lines, hand, steps, budget] of pairs) {
    const compiled = compileSteps(steps);
    const [h, hHits] = cost({ kind: 'regex', pattern: hand }, lines, 20);
    const [c, cHits] = cost(compiled, lines, 20);
    const ratio = c / h;
    row(`steps: ${what}`, budget === null ? null : ratio <= budget && hHits === cHits, `${c.toFixed(0)} ns a line compiled (${compiled.pattern}) vs ${h.toFixed(0)} ns hand-written (${hand}): ${ratio.toFixed(2)}×${budget === null ? '' : ` (budget ≤ ${budget}×)`}; ${cHits / 20} and ${hHits / 20} values`);
  }
  const plain = { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` };
  const modded = { ...plain, columns: [{ name: 'temp', mods: [{ kind: 'scale', factor: 1.8, offset: 32 }, { kind: 'decimals', places: 1 }] }] };
  const [p] = cost(plain, labLines, 20);
  const [m] = cost(modded, labLines, 20);
  row('steps: modifiers (× 1.8 + 32, 1 decimal) on the lab board', null, `${m.toFixed(0)} ns a line with modifiers vs ${p.toFixed(0)} ns without (a capture without modifiers is not wrapped: the loop it ran before V1a)`);
}

// --- V1b: a logger of ten values (captures built of steps, planned from the list) on the fire hose (D501, D554) ------
{
  const { planCaptures } = require('./serial/page/capturePlan.js');
  const { compileSteps } = require('./serial/logger/stepsCompile.js');
  const LINES = 150_000;
  const enc = new TextEncoder();
  const chunks = [];
  for (let n = 0; n < LINES; n += 150) {
    let s = '';
    for (let k = n; k < n + 150; k++) s += `${fireHoseLine(k)}\n`;
    chunks.push(enc.encode(s));
  }
  const steps = [
    ['seq', [{ kind: 'word', n: 1 }, { kind: 'read', as: 'integer' }]],
    ['tail', [{ kind: 'word', n: 2 }]],
    ['num', [{ kind: 'number', n: 1 }]],
    ['rest', [{ kind: 'after', text: ' ' }]],
    ['digits', [{ kind: 'before', text: ' ' }, { kind: 'read', as: 'digits', digits: 10 }]],
    ['f1', [{ kind: 'field', n: 1, sep: ' ' }, { kind: 'read', as: 'integer' }]],
    ['f2', [{ kind: 'field', n: 2, sep: ' ' }]],
    ['zero', [{ kind: 'startsWith', text: '0' }, { kind: 'word', n: 1 }]],
    ['anyA', [{ kind: 'contains', text: 'a', ignoreCase: true }, { kind: 'word', n: 2 }]],
    ['nohash', [{ kind: 'notContains', text: '#' }, { kind: 'number', n: 1 }]],
  ];
  const list = steps.map(([name, st], i) => ({ id: `c${i + 1}`, kind: 'steps', steps: st, name }));
  const values = steps.map(([name]) => name);
  const base = { port: 'p', portName: 'p', on: true, colour: '#000000', dest: 'browser' };
  const plan = planCaptures(list, [
    { ...base, id: 'l1', spec: { name: 'ten', format: 'csv' }, values },
    { ...base, id: 'l2', spec: { name: 'tentext', format: 'text', template: `{time} ${values.map((v) => `{${v}}`).join(' ')}` }, values },
  ], [], compileSteps);
  const run = (specs) => {
    const rig = new Rig();
    rig.now = BASE;
    for (const sp of specs) rig.set.add(sp);
    const t = performance.now();
    for (let k = 0; k < chunks.length; k++) rig.push(chunks[k], BASE + k * 10);
    rig.set.stopAll();
    return [performance.now() - t, rig.set.loggers.map((l) => [l.records, l.state])];
  };
  const [csv, text] = plan.entries.map((e) => e.spec);
  const plainText = { name: 'whole', format: 'text' };
  run([csv]);
  let best = { none: Infinity, csv: Infinity, text: Infinity, whole: Infinity };
  let recs = [];
  for (let k = 0; k < 3; k++) {
    best.none = Math.min(best.none, run([])[0]);
    const c = run([csv]);
    if (c[0] < best.csv) [best.csv, recs] = [c[0], c[1]];
    best.text = Math.min(best.text, run([text])[0]);
    best.whole = Math.min(best.whole, run([plainText])[0]);
  }
  const rate = (ms) => LINES / (Math.max(ms - best.none, 1e-3) / 1000);
  const complete = recs.length === 1 && recs[0][0] === LINES && recs[0][1] === 'stopped';
  row('V1b: ten values (steps) on the fire hose, CSV', rate(best.csv) >= 45_000 && complete, `${(rate(best.csv) / 1000).toFixed(0)} k lines/s through the logger alone (${((best.csv - best.none) * 1000 / LINES).toFixed(2)} µs a line, ${plan.entries[0].spec.captures.length} captures); records ${recs.map((r) => r[0]).join('/')} of ${LINES}; = ${(rate(best.csv) / 15_000).toFixed(1)}× B-RATE's 15 000 lines/s (budget ≥ 3×, no line lost)`);
  row('V1b: the same ten values as a text template', rate(best.text) >= 45_000, `${(rate(best.text) / 1000).toFixed(0)} k lines/s (${((best.text - best.none) * 1000 / LINES).toFixed(2)} µs a line); a whole-line text logger ${(Math.max(best.whole - best.none, 0) * 1000 / LINES).toFixed(2)} µs a line (budget ≥ 3× B-RATE)`);
  // V2a (D561): ten tiles of those ten values on one port: one hidden watch per port and capture (ten watches of one
  // capture each) against V1b's one watch per port holding all ten with "Keep the last value"
  const tiles = values.map((v, i) => ({ kind: 'value', id: `t${i + 1}`, port: 'p', portName: 'p', value: v, label: v, unit: '', decimals: null, si: null, staleMs: null }));
  const watches = planCaptures(list, [], tiles, compileSteps).entries.map((e) => e.spec);
  const one = { name: '\u0001watch p', format: 'csv', save: false, keepLast: true, captures: watches.flatMap((w) => w.captures) };
  let bw = { many: Infinity, one: Infinity };
  for (let k = 0; k < 3; k++) {
    bw.many = Math.min(bw.many, run(watches)[0]);
    bw.one = Math.min(bw.one, run([one])[0]);
  }
  row('V2a: ten tiles on one port, a watch per capture', rate(bw.many) >= 45_000, `${(rate(bw.many) / 1000).toFixed(0)} k lines/s (${((bw.many - best.none) * 1000 / LINES).toFixed(2)} µs a line, ${watches.length} watches) vs one watch of ten captures ${(rate(bw.one) / 1000).toFixed(0)} k lines/s (${((bw.one - best.none) * 1000 / LINES).toFixed(2)} µs a line): ${((bw.many - best.none) / Math.max(bw.one - best.none, 1e-3)).toFixed(2)}× (budget ≥ 3× B-RATE)`);
}

console.log(`BENCH ${JSON.stringify(rows)}`);
cleanup?.();
