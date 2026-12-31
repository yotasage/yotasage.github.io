// The S4c rows (engine additions for the page steps) in headless Edge on 127.0.0.1:3053, through the fake Web Serial:
//  - D110 repeats in the worker: timed against the fake device's receive times (each send's first byte; paced and
//    unpaced), stopped by a close and by an unplug, and resumed by neither a reopen nor a replug.
//  - D112 commands on connect with raw bytes, byte-exact at the open and again after a replug.
//  - D113 the regex trial: a normal pattern over 200 lines within B-PREVIEW (50 ms, warm), a catastrophic one stopped at
//    the 1 s limit with the line it stalled on while the serial worker and the page carry on, and no worker (untried).
// The repeat and trial unit tests run first (lib/serial/worker/repeats.test.ts, lib/logging/worker/trial.test.ts). `node check-s4c.mjs` alone, or
// `node check.mjs --s4c`, or as part of `npm run check`.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { bundleSerial, devicesBundle, fakeSerialScript, HERE, launchEdge, LIB_DIR, LOGGING_DIR, printSummary, record, ROOT, serve, SERIAL_DIR as SERIAL, timeLimit } from './lib.mjs';

export const S4C_PORT = 3053;

/** lib/serial/worker (not spawn.ts) and client.ts with what they import (lib/logging/worker too), the trial's files there, and with
 * `tests` the S4c tests. */
function compileAll({ tests = false } = {}) {
  const outDir = mkdtempSync(join(tmpdir(), 'serial-s4c-'));
  const worker = readdirSync(join(SERIAL, 'worker')).filter((f) => f.endsWith('.ts') && f !== 'spawn.ts' && (!f.endsWith('.test.ts') || (tests && f === 'repeats.test.ts')));
  const trial = readdirSync(join(LOGGING_DIR, 'worker')).filter((f) => /^trial.*\.ts$/.test(f) && (!f.endsWith('.test.ts') || (tests && f === 'trial.test.ts')));
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
      isolatedModules: true, skipLibCheck: true, strict: true, noEmit: false, outDir, rootDir: LIB_DIR,
      typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'],
    },
    files: [join(SERIAL, 'client.ts'), ...worker.map((f) => join(SERIAL, 'worker', f)), ...trial.map((f) => join(LOGGING_DIR, 'worker', f))],
  };
  const cfg = join(outDir, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify(tsconfig));
  const r = spawnSync(process.execPath, [join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', cfg], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
  writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n');
  const testsIn = (dir) => readdirSync(join(outDir, dir)).filter((f) => f.endsWith('.test.js')).map((f) => join(outDir, dir, f));
  const tfiles = tests ? [...testsIn('serial/worker'), ...testsIn('logging/worker')] : [];
  return { outDir, tests: tfiles, cleanup: () => rmSync(outDir, { recursive: true, force: true }) };
}
const PORTS = [{ device: 'command-console', granted: true }];

/** Logs every byte a fake device receives ({ t, hex } in __devInput), in each realm that loads the fake. */
const DEVICE_LOG = `
;(function () {
  const D = globalThis.__serialDevices;
  const log = (globalThis.__devInput = []);
  const W = Object.assign(Object.create(null), D);
  W.run = function (program, options) {
    const r = D.run(program, options);
    const input = r.input;
    r.input = function (data) {
      const b = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      let hex = '';
      for (let i = 0; i < b.length; i++) hex += (b[i] < 16 ? '0' : '') + b[i].toString(16);
      log.push({ t: performance.now(), hex });
      return input.call(this, data);
    };
    return r;
  };
  globalThis.__serialDevices = W;
})();
`;

const WORKER = `importScripts('/fake.js', '/serial-lib.js');
self.__serialLib.load('serial/worker/serial.worker');
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === '__rx') self.postMessage({ type: '__rx', id: e.data.id, log: self.__devInput.splice(0) });
});
`;

function unitRows() {
  const c = compileAll({ tests: true });
  try {
    const files = c.tests.filter((f) => /(repeats|trial)\.test\.js$/.test(f));
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-timeout=60000', ...files], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 });
    const groups = new Map();
    for (const line of (run.stdout ?? '').split('\n')) {
      const m = /^\s*(not ok|ok) \d+ - (.+?)(?:\s+#\s.*)?$/.exec(line);
      if (!m || !m[2].includes(': ')) continue;
      const key = m[2].slice(0, m[2].indexOf(': '));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ok: m[1] === 'ok', name: m[2] });
    }
    for (const [key, list] of groups) {
      const failed = list.filter((x) => !x.ok);
      record('s4c', `unit: ${key}`, failed.length === 0, failed.length ? `failed: ${failed.map((x) => x.name).join(' | ')}` : `${list.length} tests`);
    }
    record('s4c', 'unit: all ran', run.status === 0 && groups.size === 2, `node --test exit ${run.status}${run.status ? `: ${(run.stderr || run.stdout).slice(-300)}` : ''}`);
  } finally {
    c.cleanup();
  }
}

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : String(x));
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));

/** `only`: scenario names (unit, timing, stops, connect, preview, runaway, noworker); all when absent. */
export async function runS4c({ only = null } = {}) {
  const want = (n) => !only || only.includes(n);
  if (want('unit')) unitRows();
  const compiled = compileAll();
  let server, browser;
  try {
    const lib = bundleSerial(compiled.outDir);
    const fake = fakeSerialScript(`${devicesBundle()}\n${DEVICE_LOG}`, { ports: PORTS });
    server = await serve(join(HERE, 'page'), S4C_PORT, {
      '/s4c.html': '<!DOCTYPE html><meta charset="utf-8"><title>Serial S4c check</title><script src="/fake.js"></script><script src="/serial-lib.js"></script><script src="/s4c-check.js"></script>',
      '/fake.js': fake,
      '/serial-lib.js': lib,
      '/worker.js': WORKER,
      '/trial-worker.js': "importScripts('/serial-lib.js');\nself.__serialLib.load('logging/worker/trial.worker');\n",
    });
    browser = await launchEdge();
    const scenario = async (name, row, ms, check) => {
      if (!want(name)) return;
      const ctx = await browser.newContext();
      try {
        const p = await ctx.newPage();
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(`http://127.0.0.1:${S4C_PORT}/s4c.html`);
        await p.waitForFunction(() => window.s4c && window.s4c.ready());
        const fn = { timing: 'repeatTiming', stops: 'repeatStops', connect: 'connectRaw', preview: 'trialNormal', runaway: 'trialRunaway', noworker: 'trialNoWorker' }[name];
        const r = await timeLimit(p.evaluate((f) => window.s4c[f](), fn), ms, row);
        check(r, errors);
      } catch (e) {
        record('s4c', row, false, e.message);
      } finally {
        await ctx.close();
      }
    };

    await scenario('timing', 'D110: repeat timed against the device', 60_000, (r) => {
      const rows = ['paced', 'unpaced', 'slow'].map((k) => r[k]);
      const ok = rows.every((x) => x.sends === x.count && x.sent === x.count && x.skipped === 0 && x.worst <= 2) && r.listed === 0;
      // Each send as k:take/write, ms: the worker's take against the grid, then its first byte at the device after it.
      if (!ok) for (const x of rows) console.log(`every ${x.every}: worst ${f2(x.worst)}; ${x.dbg}`);
      record('s4c', 'D110: repeat timed against the device', ok, rows.map((x) => `every ${x.every} ms × ${x.count}${x === r.paced ? ' (pacing 1 ms a character, 3 ms a line)' : ''}: ${x.sends} sends received, gaps mean error ${f2(x.mean)} ms, worst ${f2(x.worst)} ms (≤ 2), skipped ${x.skipped}`).join('; ') + `; list empty after done: ${r.listed === 0}`);
    });
    await scenario('stops', 'D110: repeat stopped on close and on unplug', 60_000, (r) => {
      const ok = r.afterClose === 0 && r.afterReopen === 0 && r.afterReplug === 0 && r.listed === 0 && r.ends.join() === 'a:closed,b:lost' && r.lostMs < 500;
      record('s4c', 'D110: repeat stopped on close and on unplug', ok, `close ended "a" after ${r.sentA} sends, then 0 bytes in 300 ms (${r.afterClose}) and none after the reopen (${r.afterReopen}); an unplug ended "b" as lost ${f1(r.lostMs)} ms after it, and nothing was sent after the replug (${r.afterReplug} bytes in 300 ms); ends ${r.ends.join(', ')}`);
    });
    await scenario('connect', 'D112: raw connect commands byte-exact after a replug', 60_000, (r) => {
      const ok = JSON.stringify(r.first) === JSON.stringify(r.want) && JSON.stringify(r.second) === JSON.stringify(r.want);
      record('s4c', 'D112: raw connect commands byte-exact after a replug', ok, `the device received ${r.first.join(' + ')} at the open and ${r.second.join(' + ')} after the replug (want ${r.want.join(' + ')})`);
    });
    await scenario('preview', 'D113: trial of a normal regex (B-PREVIEW)', 60_000, (r) => {
      const ok = r.cold === 'ok' && r.matches === 200 && r.kinds.join() === 'ok' && r.max <= 50 && r.made === 1;
      record('s4c', 'D113: trial of a normal regex (B-PREVIEW)', ok, `200 lines: cold ${f1(r.coldMs)} ms (worker start included), then 30 tries as keystrokes p50 ${f2(r.p50)} ms, max ${f2(r.max)} ms (≤ 50); ${r.matches} lines matched; one worker kept warm (${r.made})`);
    });
    await scenario('runaway', 'D113: a catastrophic regex stopped at 1 s', 60_000, (r) => {
      const ok = r.kind === 'timeout' && r.line === 150 && /^a{32}b$/.test(r.text) && r.ms >= 1000 && r.ms <= 1100 && r.wall <= 1200 && r.killed === 1 && r.next === 'ok' && r.nextMs <= 50;
      record('s4c', 'D113: a catastrophic regex stopped at 1 s', ok, `(a+)+$ over 200 lines with a{32}b at line 150: ${r.kind} on line ${r.line} after ${f1(r.ms)} ms (${f1(r.wall)} ms from the call), worker terminated (${r.killed}); the next try on the fresh worker ${r.next} in ${f1(r.nextMs)} ms`);
      const ok2 = !r.stalled && r.batches >= 30 && r.batchGap <= 100 && r.pageGap <= 50;
      record('s4c', 'D113: the serial worker and the page unaffected meanwhile', ok2, `${r.batches} batches with the console's answers to a 20 ms repeat during the trial, longest gap ${f1(r.batchGap)} ms (≤ 100), watchdog ${r.stalled ? 'stalled' : 'quiet'}; page timer longest gap ${f1(r.pageGap)} ms (≤ 50)`);
    });
    await scenario('noworker', 'D113: no worker, no trial', 60_000, (r) => {
      const ok = r.a === 'untried' && r.b === 'error' && r.c === 'untried' && r.cMs < 6000;
      record('s4c', 'D113: no worker, no trial', ok, `worker refused: ${r.a} ("${r.aReason}"), a bad pattern still ${r.b}; a script that does not load: ${r.c} in ${f1(r.cMs)} ms ("${r.cReason}")`);
    });
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((r) => (server ? server.close(r) : r()));
    compiled.cleanup();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = performance.now();
  const o = process.argv.indexOf('--only');
  await runS4c({ only: o > 0 ? process.argv[o + 1].split(',') : null });
  process.exit(printSummary(t0) ? 1 : 0);
}
