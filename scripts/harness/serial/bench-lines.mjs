// The S2 engine's bench in Node (run by npm run check, or alone: npm run bench): ingest rate through decode → lines →
// ANSI → store, memory for 1 M lines of 80 characters (B-MEM's worker share), and find and filter over them (B-FIND).
// Prints one row per measurement and, last, `BENCH <json>` for check.mjs. Needs --expose-gc for the memory row.
//
// usage: node --expose-gc bench-lines.mjs [folder compileSerial made]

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
const { LineStore } = require('./serial/store.js');
const { LineSplitter } = require('./serial/lines.js');
const { compileQuery } = require('./serial/find.js');
const { FilterView, findNearest, Search } = require('./serial/scan.js');
const { fireHoseLine } = require('./serial/devices/fireHose.js');

const rows = [];
const row = (name, ok, detail) => {
  rows.push({ row: name, ok, detail });
  console.log(`${name.padEnd(44)} ${ok === null ? 'INFO' : ok ? 'PASS' : 'FAIL'}  ${detail}`);
};
const MB = 1e6;
const enc = new TextEncoder();
const gc = globalThis.gc ?? null;

/** One Uint8Array holding `count` lines made by `make(n)`, each followed by `end`. */
function stream(count, make, end = '\n') {
  const parts = [];
  for (let n = 0; n < count; n += 5000) {
    let s = '';
    for (let k = n; k < Math.min(count, n + 5000); k++) s += make(k) + end;
    parts.push(enc.encode(s));
  }
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function ingest(bytes, chunk) {
  const store = new LineStore({ lines: 2_000_000 });
  const sp = new LineSplitter(store);
  const t0 = performance.now();
  for (let i = 0, t = 0; i < bytes.length; i += chunk) sp.push(bytes.subarray(i, i + chunk), (t += 0.01));
  const ms = performance.now() - t0;
  return { ms, lines: store.size };
}

// --- 1. ingest rate --------------------------------------------------------------------------------------------------

const streams = [
  ['fire hose lines (67 B)', stream(200_000, fireHoseLine)],
  ['boot log with ANSI colours, CRLF', stream(100_000, (n) => `[${(n / 1000).toFixed(3).padStart(9)}] Starting sensor ${n % 97} ... ${n % 5 ? '\x1b[32mOK' : '\x1b[1;31mERROR'}\x1b[0m`, '\r\n')],
  ['UTF-8 text with °, Ω, µ', stream(150_000, (n) => `T${n % 4} ${(20 + (n % 997) / 100).toFixed(2)} °C  R=${n % 1000} Ω  t=${n} µs ✓`)],
];
ingest(streams[0][1].subarray(0, 2_000_000), 255); // warm up the JIT
let worst = Infinity;
for (const [name, bytes] of streams) {
  for (const chunk of [64, 255, 4096]) {
    let best = Infinity, lines = 0;
    for (let k = 0; k < 3; k++) {
      const r = ingest(bytes, chunk);
      best = Math.min(best, r.ms);
      lines = r.lines;
    }
    const rate = bytes.length / MB / (best / 1000);
    worst = Math.min(worst, rate);
    row(`ingest: ${name}, ${chunk} B chunks`, rate >= 10, `${rate.toFixed(0)} MB/s, ${((lines / best) * 1000 / 1e6).toFixed(2)} M lines/s (budget ≥ 10 MB/s, 10× B-RATE)`);
  }
}
streams.length = 0;

// --- 2. memory for 1 M lines of 80 characters ------------------------------------------------------------------------

const line80 = (n) => `${fireHoseLine(n)} ${`T1 ${(15 + ((n * 7919) % 1500) / 100).toFixed(2)} C`.padEnd(13)}`;
const used = () => {
  const m = process.memoryUsage();
  return m.heapUsed + m.external;
};
const settle = () => {
  if (gc) for (let k = 0; k < 3; k++) gc();
};
settle();
const base = used();
const store = new LineStore();
{
  const sp = new LineSplitter(store);
  const buf = new Uint8Array(81 * 50);
  const t0 = performance.now();
  for (let n = 0; n < 1_000_000; n += 50) {
    let s = '';
    for (let k = n; k < n + 50; k++) s += `${line80(k)}\n`;
    const { written } = enc.encodeInto(s, buf);
    sp.push(buf.subarray(0, written), n * 0.067);
  }
  row('store: 1 M lines of 80 characters added', store.size === 1_000_000 && store.text(999_999) === line80(999_999), `${store.size} lines in ${((performance.now() - t0) / 1000).toFixed(2)} s with making the text`);
}
settle();
const held = (used() - base) / MB;
row('B-MEM: 1 M lines of 80 characters (worker)', gc ? held <= 200 : null,
  `${held.toFixed(1)} MB above the empty store (heap + array buffers after GC; typed arrays ${(store.memory() / MB).toFixed(1)} MB; budget ≤ 200 MB, half of B-MEM's 400 MB for page and worker)${gc ? '' : ' — run with --expose-gc'}`);

// --- 3. find and filter over them ------------------------------------------------------------------------------------

const matcher = (q) => {
  const c = compileQuery(q);
  if (!c.matcher) throw new Error(c.error);
  return c.matcher;
};
// Warm up the scanner on another query.
new Search(store, matcher({ text: 'qqq' })).step(Infinity, 50_000);

const finds = [
  ['plain, one match in the oldest lines', { text: `${fireHoseLine(10).slice(0, 10)} ` }],
  ['plain, case off, many matches', { text: 'ABCDEFG', caseSensitive: false }],
  ['regex, about 1 line in 15', { text: 'T1 2\\d\\.\\d5 C', regex: true }],
  ['regex with lookbehind (line by line)', { text: '(?<=T1 )2[0-4]\\.\\d\\d', regex: true }],
  ['regex, no match', { text: 'T1 3\\d\\.', regex: true }],
];
for (const [name, q] of finds) {
  const m = matcher(q);
  let t0 = performance.now();
  const near = findNearest(store, m, store.end - 1, -1);
  const first = performance.now() - t0;
  t0 = performance.now();
  const s = new Search(store, m);
  const p = s.step();
  const all = performance.now() - t0;
  const ok = first <= 100 && all <= 1000 && p.done && (near.line === (s.matches.length ? s.matches.at(s.matches.length - 1) : -1));
  row(`B-FIND: ${name}`, ok, `first (nearest above the newest) ${first.toFixed(0)} ms, all ${all.toFixed(0)} ms, ${p.matches} lines (budget ≤ 100 ms, ≤ 1 s)`);
}
{
  const view = new FilterView(store, [
    { matcher: matcher({ text: 'T1 2[0-4]', regex: true }), mode: 'hide' },
    { matcher: matcher({ text: 'abc', caseSensitive: false }), mode: 'show' },
  ]);
  const t0 = performance.now();
  let first = -1;
  let p;
  do {
    p = view.step(performance.now() + 8);
    if (first < 0 && view.visible.length > 0) first = performance.now() - t0;
  } while (!p.done);
  const all = performance.now() - t0;
  row('B-FIND: filter, hide one regex and show another', first <= 100 && all <= 1000, `first visible line ${first.toFixed(0)} ms, all ${all.toFixed(0)} ms in 8 ms slices, ${p.matches} visible, ${view.hidden} hidden (budget ≤ 100 ms, ≤ 1 s)`);
}
row('ingest: slowest rate above', worst >= 10, `${worst.toFixed(0)} MB/s = ${(worst / 1.005).toFixed(0)}× the fire hose's 1.005 MB/s`);

console.log(`BENCH ${JSON.stringify(rows)}`);
cleanup?.();
