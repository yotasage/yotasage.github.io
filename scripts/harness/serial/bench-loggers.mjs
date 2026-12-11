// The S3a loggers' bench in Node (run by npm run check, or alone: npm run bench): the lab board's simulated day
// through four loggers (raw, text rotated at midnight, the temperature CSV, filtered JSON lines), and B-RATE-LOG's
// cost: the fire hose's lines (B-RATE's stream) through four loggers (raw, text, CSV with 3 captures, filtered JSON
// lines), measured against the same stream without loggers. V1a: captures built of steps against the same capture
// written by hand, and the cost of modifiers. Prints one row per measurement and, last,
// `BENCH <json>` for check.mjs.
//
// usage: node bench-loggers.mjs [folder of compiled lib/serial]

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
const { BASE, Rig } = require('./logger/testkit.js');
const { fromPreset } = require('./logger/logger.js');
const { simulate } = require('./devices/simulate.js');
const { deviceById } = require('./devices/index.js');
const { fireHoseLine } = require('./devices/fireHose.js');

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
  const { createCapture } = require('./logger/capture.js');
  const { compileSteps } = require('./logger/stepsCompile.js');
  require('./logger/mods.js'); // runs the modifiers, as the worker does (D532)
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

console.log(`BENCH ${JSON.stringify(rows)}`);
cleanup?.();
