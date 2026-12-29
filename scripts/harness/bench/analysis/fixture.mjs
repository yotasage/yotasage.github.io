// Synthetic debug-log sessions for check.mjs, from one stream of SCPI tuples: four HMC8012s polled with FETC? about
// 38 times a second (reading changing 5 times a second), a state poll every 2 s, a write a minute, replies of 50-59 ms
// (folded) and 60-100 ms (written in full), three host stalls at the same instant on all four, two timeouts each
// followed by SYST:ERR?, and the trace's cap dropping a span in the middle. Written three ways:
//   f1/  format 1 (R4's shape): one file, events with send, reply and timeout lines, the dropped span missing;
//   f2/  format 2 (G6b): the events file (kept whole, with the `dropped` line naming the trace's span and the capture's
//        begin and end lines) and the trace file written by lib/debuglog/trace2.ts's own Trace2Writer (folded, ticked
//        every 3 s, reset at each part), plus one G7 capture file (every exchange of 30 s around a stall, unfolded);
//   f2gz/ the same with the trace gzipped.
// The lib's TypeScript is compiled with the repo's tsc into a temp folder (as scripts/run-unit-tests.mjs does).
//   node fixture.mjs <out folder>      (check.mjs calls makeFixture)
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../../..');

/** trace2.ts and format.ts compiled to CommonJS in a temp folder. */
export function loadLib() {
  const out = mkdtempSync(join(tmpdir(), 'debuglog-fixture-'));
  const files = ['lib/debuglog/trace2.ts', 'lib/debuglog/format.ts', 'lib/serial/logger/format.ts', 'lib/bench/worker/debugdownload.ts'].map((f) => join(root, f));
  const cfg = {
    compilerOptions: { target: 'ES2022', module: 'node16', moduleResolution: 'node16', isolatedModules: true, skipLibCheck: true, strict: false, outDir: out, rootDir: root, types: [], lib: ['ES2022', 'dom'] },
    files,
  };
  writeFileSync(join(out, 'tsconfig.json'), JSON.stringify(cfg));
  const r = spawnSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(out, 'tsconfig.json')], { cwd: root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
  writeFileSync(join(out, 'package.json'), '{"type":"commonjs"}\n');
  const req = createRequire(join(out, 'x.js'));
  return { dir: out, trace2: req('./lib/debuglog/trace2.js'), format: req('./lib/debuglog/format.js'), logfmt: req('./lib/serial/logger/format.js'), download: req('./lib/bench/worker/debugdownload.js') };
}

const KEYS = ['HMC8012:029970603', 'HMC8012:029645241', 'HMC8012:029677825', 'HMC8012:029781787'];
const T0 = Date.parse('2026-12-18T09:00:00.000+01:00');
const MIN = 60_000;

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (x) => Math.round(x * 10) / 10;

/** The tuples, in time order (sends at their own time, replies and timeouts at theirs). */
export function makeTuples(minutes = 8) {
  const u = rng(20261218);
  const end = T0 + minutes * MIN;
  const stalls = [T0 + 70_000, T0 + 6.4 * MIN, T0 + 7.5 * MIN];
  const out = [];
  KEYS.forEach((key, k) => {
    let r = T0 + 7 * k; // the last reply (integer ms); a key's exchanges never overlap
    let nextState = T0 + 500 + 300 * k;
    let nextWrite = T0 + 30_000 + 5_000 * k;
    const timeouts = k === 3 ? [T0 + 100_000, T0 + 7 * MIN] : [];
    const stalled = new Set();
    for (;;) {
      let ms = r1(3 + 6 * u());
      const x = u();
      if (x < 0.002) ms = r1(50 + 9.9 * u());
      else if (x < 0.0026) ms = r1(60 + 40 * u());
      let reply = r + Math.max(26, Math.ceil(ms) + 18) + Math.round(2 * u());
      if (reply >= end) break;
      let send = reply - ms;
      // A host stall: the first reply of each instrument at or after S comes at S + 400 on all four.
      for (const S of stalls) if (reply >= S && !stalled.has(S)) { stalled.add(S); reply = S + 400; ms = r1(reply - send); send = reply - ms; }
      if (timeouts.length > 0 && send >= timeouts[0]) {
        timeouts.shift();
        out.push({ t: send, key, kind: 'send', cmd: 'FETC?', text: '', ms: NaN });
        out.push({ t: send + 500.3, key, kind: 'timeout', cmd: 'FETC?', text: '', ms: 500.3 });
        const s2 = Math.ceil(send + 502);
        out.push({ t: s2, key, kind: 'send', cmd: 'SYST:ERR?', text: '', ms: NaN });
        out.push({ t: s2 + 6, key, kind: 'reply', cmd: 'SYST:ERR?', text: '-410,"Query INTERRUPTED"', ms: 6 });
        r = s2 + 6;
        continue;
      }
      if (send >= nextWrite) {
        nextWrite += MIN;
        out.push({ t: r + 8, key, kind: 'send', cmd: 'SYST:BEEP:STAT OFF', text: '', ms: NaN });
      }
      let cmd = 'FETC?';
      let text = `+${(1.2 + k + 1e-5 * (Math.floor((reply - T0) / 200) % 997)).toExponential(8).toUpperCase().replace('E+', 'E+0')}`;
      if (send >= nextState) {
        nextState += 2000;
        cmd = 'CONF?;ADCR?;TRIG:MODE?';
        text = '"VOLT:DC 10,0.1";1;IMM';
      }
      out.push({ t: send, key, kind: 'send', cmd, text: '', ms: NaN });
      out.push({ t: reply, key, kind: 'reply', cmd, text, ms });
      r = reply;
    }
  });
  return out.sort((a, b) => a.t - b.t);
}

/** A time near `t` at which no instrument has a send without its answer (a part boundary as the cap leaves it). */
function quiet(tuples, t) {
  const busy = [];
  const open = new Map();
  for (const x of tuples) {
    if (x.t < t - 5000 || x.t > t + 5000) continue;
    const o = open.get(x.key);
    if (o !== undefined) busy.push([o, x.t]);
    open.set(x.key, x.kind === 'send' ? x.t : undefined);
    if (x.kind !== 'send') open.delete(x.key);
  }
  for (let c = t; c < t + 5000; c++) if (!busy.some(([a, b]) => a - 1 <= c && c <= b + 1)) return c;
  throw new Error('no quiet moment');
}

export function makeFixture(outDir, lib = loadLib()) {
  const { Trace2Writer } = lib.trace2;
  const { detailsText, headerText } = lib.format;
  const zone = lib.logfmt.fixedZone(60);
  const iso = (t) => lib.logfmt.isoLocal(t, zone);
  const tuples = makeTuples();
  const B1 = quiet(tuples, T0 + 2 * MIN), B2 = quiet(tuples, T0 + 5 * MIN);
  const kept = (t) => t < B1 || t >= B2;
  const cats = ['lag', 'page', 'clocks', 'storage', 'links', 'scpi'];
  const pair = { wall: T0 - 1000, stamp: T0 - 1000 + 0.25 };
  const line = (t, src, kind, d) => `${iso(t)}\t${src}\t${kind}\t${typeof d === 'string' ? d : detailsText(d)}`;

  // The events (not the trace): per instrument a link-minute line, the worker's late line at each stall.
  const events = [];
  for (let m = 1; m <= 8; m++) for (const key of KEYS) events.push([T0 + m * MIN + 3, line(T0 + m * MIN + 3, key, 'link-minute', { replies: 2270, lat_med_ms: 5.9 })]);
  for (const S of [T0 + 70_000, T0 + 6.4 * MIN, T0 + 7.5 * MIN]) events.push([S + 405, line(S + 405, 'worker', 'late', { late_ms: 412, due: iso(S - 7) })]);

  // Format 1: events and every send, reply and timeout line in one file; the span [B1, B2) is gone.
  const f1 = [...events];
  for (const x of tuples) {
    const t = x.t;
    if (x.kind === 'send') f1.push([t, line(t, x.key, 'send', { cmd: x.cmd })]);
    else if (x.kind === 'reply') f1.push([t, line(t, x.key, 'reply', { cmd: x.cmd.slice(0, 128), ms: x.ms, text: x.text })]);
    else f1.push([t, line(t, x.key, 'timeout', { cmd: x.cmd, waited_ms: x.ms })]);
  }
  f1.sort((a, b) => a[0] - b[0]);
  const name = 'InstrumentControl_debug_2026-12-18_085959';
  const f1Text = headerText('Instrument control', pair, zone, cats, { session: 'fixture' }).replace('format 2', 'format 1') + f1.filter(([t]) => kept(t)).map((x) => x[1] + '\n').join('');

  // Format 2's trace: Trace2Writer, ticked every 3 s, reset at both part boundaries; the part between is dropped.
  const trace = [];
  let dropping = false;
  const w = new Trace2Writer((t, key, kind, d) => { if (!dropping) trace.push(line(t, key, kind, d)); });
  let nextTick = T0 + 3000;
  for (const x of tuples) {
    while (x.t >= nextTick) { w.tick(nextTick); nextTick += 3000; }
    if (dropping !== !kept(x.t)) { w.reset(); dropping = !kept(x.t); }
    w.add(x);
  }
  w.flush();
  const traceText = headerText('Instrument control', pair, zone, cats, { session: 'fixture' }, 'trace')
    + '# trace: mode=folded; slow_ms=60; fold_ms=5000; status_fold_ms=60000; lines as docs/debug-log/notes-G6a.md\n'
    + trace.map((l) => l + '\n').join('') + `# trace end: ${iso(T0 + 8 * MIN)}; lines=${trace.length}\n`;

  // One capture: every exchange 30 s either side of the stall at 6.4 min, unfolded (as capture.ts writes it).
  const S = T0 + 6.4 * MIN + 400, from = S - 30_000, until = S + 30_000;
  const cl = [];
  const cw = new Trace2Writer((t, key, kind, d) => cl.push(line(t, key, kind, d)), { fold: false });
  let ct = 0;
  for (const x of tuples) if (x.t >= from && x.t < until) { cw.add(x); ct++; }
  cw.flush();
  const capName = 'capture-0001-worker-late';
  const capText = '# debug capture, format 2\n# columns: time\tsource\tkind\tdetails\n'
    + line(from, 'capture', 'capture-begin', { id: 1, reason: 'worker-late', source: 'worker', severity: 'warning', at: iso(S), before_s: 30, after_s: 30 }) + '\n'
    + cl.map((l) => l + '\n').join('')
    + line(until, 'capture', 'capture-end', { id: 1, reasons: 'worker-late worker x1', triggers: 1, severity: 'warning', from: iso(from), span_s: 60, exchanges: ct, lines: cl.length }) + '\n';

  // Format 2's events: kept whole, with the log's own lines.
  const ev2 = [...events,
    [B2 + 6000, line(B2 + 6000, 'debuglog', 'dropped', { file: 'trace', bytes: 10485760, stored_bytes: 10485760, parts: 1, from: iso(B1), to: iso(B2 - 1), span_s: Math.round((B2 - B1) / 1000), total_bytes: 10485760, cap_mb: 200, why: 'the oldest part went to keep the cap, counted in stored bytes' })],
    [S, line(S, 'capture', 'capture-begin', { name: capName, reason: 'worker-late', source: 'worker', severity: 'warning', from: iso(from), to: iso(until) })],
    [until + 1000, line(until + 1000, 'capture', 'capture-end', { name: capName, id: 1, span_s: 60, exchanges: ct, lines: cl.length, stored_bytes: 0, first: true })],
  ].sort((a, b) => a[0] - b[0]);
  const ev2Text = headerText('Instrument control', pair, zone, cats, { session: 'fixture' }, 'events') + line(T0 - 1000, 'debuglog', 'start', { trace: 'folded' }) + '\n' + ev2.map((x) => x[1] + '\n').join('');

  for (const d of ['f1', 'f2', 'f2gz']) mkdirSync(join(outDir, d), { recursive: true });
  const p = {
    f1: join(outDir, 'f1', `${name}.txt`),
    events: join(outDir, 'f2', `${name}.txt`), trace: join(outDir, 'f2', `${name}_trace.txt`), capture: join(outDir, 'f2', `${capName}.txt`),
    eventsGz: join(outDir, 'f2gz', `${name}.txt`), traceGz: join(outDir, 'f2gz', `${name}_trace.txt.gz`),
  };
  writeFileSync(p.f1, f1Text);
  writeFileSync(p.events, ev2Text);
  writeFileSync(p.trace, traceText);
  writeFileSync(p.capture, capText);
  writeFileSync(p.eventsGz, ev2Text);
  writeFileSync(p.traceGz, gzipSync(traceText));
  return { paths: p, tuples, B1, B2, capture: { from, until }, traceText, counts: w.counts, name, capName, evText: ev2Text, capText, T0 };
}

/** G9a: the same session as the worker downloads it (lib/bench/worker/debugdownload.ts's own `eventsDownload`, over an
 * in-memory folder): `f2dl/<name>.txt`, one text with a contents block, the events file (two parts, the second kept
 * compressed) and the capture, and the trace beside it as `<name>_trace.txt.gz`. */
export async function makeDownload(outDir, lib, fx) {
  const ses = 'fixture';
  const cut = fx.evText.indexOf('\n', fx.evText.length >> 1) + 1;
  const p1 = fx.evText.slice(0, cut), p2 = fx.evText.slice(cut);
  const capFile = `${ses}_${fx.capName}.txt`;
  const blobs = new Map([[`${ses}_part-1.txt`, new Blob([p1])], [`${ses}_part-2.txt.gz`, new Blob([gzipSync(p2)])], [capFile, new Blob([fx.capText])]]);
  const dir = {
    async getFileHandle(n) {
      const b = blobs.get(n);
      if (b === undefined) throw Object.assign(new Error(`${n} is not there`), { name: 'NotFoundError' });
      return { getFile: async () => b };
    },
  };
  const enc = (x) => Buffer.byteLength(x);
  const base = { session: ses, folder: fx.name, current: false, state: 'ready', started: fx.T0 - 1000, ended: fx.T0 + 8 * MIN, sink: null, sizes: new Map(), caps: new Map() };
  const events = {
    ...base, which: 'events', id: `debug:${fx.name}`, name: `${fx.name}.txt`, size: enc(fx.evText), lines: fx.evText.split('\n').length - 1, parts: [`${ses}_part-1.txt`, `${ses}_part-2.txt`],
    gz: new Map([[`${ses}_part-2.txt`, blobs.get(`${ses}_part-2.txt.gz`).size]]),
    infos: [{ name: `${ses}_part-1.txt`, n: 1, bytes: enc(p1), stored: null, first: fx.T0 - 1000, last: null }, { name: `${ses}_part-2.txt`, n: 2, bytes: enc(p2), stored: blobs.get(`${ses}_part-2.txt.gz`).size, first: null, last: fx.T0 + 8 * MIN }],
    caps: new Map([[fx.capName, { stem: fx.capName, file: capFile, plain: enc(fx.capText), stored: null, done: true }]]),
  };
  const trace = { ...base, which: 'trace', id: `debug:${fx.name}_trace`, name: `${fx.name}_trace.txt`, size: enc(fx.traceText), lines: 0, parts: [`${ses}_trace-1.txt`, `${ses}_trace-3.txt`], gz: new Map(), infos: [] };
  const blob = await lib.download.eventsDownload({
    dir, events, trace, eventsParts: events.parts, traceParts: trace.parts, eventsDropped: null, traceDropped: null, capturesBudget: null, traceMode: null,
    zone: lib.logfmt.fixedZone(60), wall: fx.T0 + 9 * MIN, pause: async () => {},
  });
  mkdirSync(join(outDir, 'f2dl'), { recursive: true });
  const paths = { download: join(outDir, 'f2dl', `${fx.name}.txt`), trace: join(outDir, 'f2dl', `${fx.name}_trace.txt.gz`) };
  writeFileSync(paths.download, Buffer.from(await blob.arrayBuffer()));
  writeFileSync(paths.trace, gzipSync(fx.traceText));
  return paths;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = process.argv[2];
  if (!out) throw new Error('node fixture.mjs <out folder>');
  const f = makeFixture(out);
  console.log(JSON.stringify({ ...f.paths, counts: f.counts }, null, 1));
}
