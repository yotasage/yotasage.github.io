// npm run check: the serial monitor's checks. (1) The device unit tests (lib/serial/devices/*.test.ts, also run by
// the site's npm test) compiled here and run with node:test, one row per device; (2) the S2 engine's unit tests
// (lib/serial/*.test.ts: decode, ansi, lines, store, find), one row per module, and its bench in Node (bench-lines.mjs:
// ingest rate, B-MEM's worker share for 1 M lines, B-FIND), and the S3a loggers' tests (lib/serial/logger/*.test.ts and
// lib/logging/*.test.ts, one row per part) and bench (bench-loggers.mjs: the lab board's day through four loggers, B-RATE-LOG in Node);
// (3) the fake Web Serial in a plain Edge page served on 127.0.0.1:3050 and in that page's dedicated worker: open,
// read, write, signals, errors, unplug and replug; (4) the S3b storage in Edge started by path (storage.mjs): recovery
// after a killed renderer and the disk copy into the real test folder (B-JOURNAL, B-COPY). Prints one line per row
// (row, PASS/FAIL/SKIP, detail); exit 1 on any FAIL. `node check.mjs --storage` runs only the storage's tests and rows.
// (5) the port layer (S4a, ports.mjs): lib/serial/port.ts and ports.ts in a dedicated worker over the fake;
// `node check.mjs --ports` runs only those rows and the port unit tests.
// (6) the worker (S4b, check-worker.mjs, port 3052): its unit tests and the shared LogHost's (lib/logging/worker/), B-RATE
// at full speed and at 4×, B-RATE-LOG, B-LATENCY's worker part, the D45 watchdog and the page core; `node check.mjs
// --worker` runs only those (about 6 min).
// (7) the S4c engine additions (check-s4c.mjs, port 3053): repeats in the worker, raw commands on connect, the regex
// trial worker; `node check.mjs --s4c` runs only those (about 15 s).

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { runPorts } from './ports.mjs';
import { runStorage } from './storage.mjs';
import { runWorker } from './check-worker.mjs';
import { runS4c } from './check-s4c.mjs';
import {
  bundleDevices, bundleSerial, compileDevices, compileSerial, devicesBundle, HERE, installFakeSerial, launchEdge, PORT, printSummary, record, ROOT, serve, timeLimit,
} from './lib.mjs';

/** Runs compiled node:test files and records one row per test-name prefix ("lines: …" → lines). */
function testRows(group, files, order) {
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 });
  const tests = [];
  for (const line of (run.stdout ?? '').split('\n')) {
    const m = /^\s*(not ok|ok) \d+ - (.+?)(?:\s+#\s.*)?$/.exec(line);
    if (m && m[2].includes(': ')) tests.push({ ok: m[1] === 'ok', name: m[2] });
  }
  const groups = new Map();
  for (const t of tests) {
    const key = t.name.slice(0, t.name.indexOf(': '));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  for (const [key, list] of [...groups].sort((x, y) => rank(x[0]) - rank(y[0]))) {
    const failed = list.filter((t) => !t.ok);
    record(group, key, failed.length === 0, failed.length === 0 ? `${list.length} test${list.length === 1 ? '' : 's'}` : `failed: ${failed.map((t) => t.name).join(' | ')}`);
  }
  record(group, 'all tests ran', run.status === 0 && tests.length > 0, `${tests.length} tests, node --test exit ${run.status}${run.status ? `: ${(run.stderr || run.stdout).slice(-300)}` : ''}`);
}

const t0 = performance.now();
const storageOnly = process.argv.includes('--storage');
const portsOnly = process.argv.includes('--ports');
const workerOnly = process.argv.includes('--worker');
if (workerOnly) {
  await runWorker();
  process.exit(printSummary(t0) ? 1 : 0);
}
if (process.argv.includes('--s4c')) {
  await runS4c();
  process.exit(printSummary(t0) ? 1 : 0);
}
let bundle;
let serialBundle;
if (!storageOnly && !portsOnly) {
const compiled = compileDevices();
try {
  // --- 1. the devices against their known answers, under the virtual clock ---------------------------------------
  testRows('devices', compiled.tests, ['contract', 'lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'command-console', 'flaky-sensor', 'fire-hose', 'index', 'determinism']);
  bundle = bundleDevices(compiled);
} finally {
  compiled.cleanup();
}
}

// --- 2. the S2 engine: unit tests and the bench ----------------------------------------------------------------------
{
  const engine = compileSerial();
  try {
    serialBundle = bundleSerial(engine.outDir);
    if (storageOnly) {
      testRows('logger', engine.loggerTests.filter((f) => /(journal|copy|recover)\.test\.js$/.test(f)), ['journal', 'copy', 'recover', 'download']);
      throw 'storage only';
    }
    if (portsOnly) {
      testRows('engine', engine.tests.filter((f) => /(port|profiles|usbNames)\.test\.js$/.test(f)), ['port', 'profiles', 'usbnames']);
      throw 'storage only';
    }
    testRows('engine', engine.tests, ['decode', 'ansi', 'lines', 'store', 'find', 'port', 'profiles', 'usbnames']);
    const bench = spawnSync(process.execPath, ['--expose-gc', join(HERE, 'bench-lines.mjs'), engine.outDir], { cwd: HERE, encoding: 'utf8', timeout: 300_000 });
    const line = (bench.stdout ?? '').split('\n').find((l) => l.startsWith('BENCH '));
    if (!line) record('bench', 'bench-lines.mjs', false, `exit ${bench.status}: ${(bench.stderr || bench.stdout || '').slice(-400)}`);
    else for (const r of JSON.parse(line.slice(6))) record('bench', r.row, r.ok, r.detail);
    // the S3a loggers: unit tests (one row per part) and their bench
    testRows('logger', engine.loggerTests, ['rule', 'capture', 'steps', 'mods', 'throttle', 'gate', 'format', 'rotate', 'suggest', 'logger', 'journal', 'copy', 'recover', 'download']);
    const lb = spawnSync(process.execPath, [join(HERE, 'bench-loggers.mjs'), engine.outDir], { cwd: HERE, encoding: 'utf8', timeout: 300_000 });
    const lline = (lb.stdout ?? '').split('\n').find((l) => l.startsWith('BENCH '));
    if (!lline) record('bench', 'bench-loggers.mjs', false, `exit ${lb.status}: ${(lb.stderr || lb.stdout || '').slice(-400)}`);
    else for (const r of JSON.parse(lline.slice(6))) record('bench', r.row, r.ok, r.detail);
  } catch (e) {
    if (e !== 'storage only') throw e;
  } finally {
    engine.cleanup();
  }
}

// --- 3. the fake Web Serial in a page and its dedicated worker ---------------------------------------------------
if (!storageOnly && !portsOnly) {
const server = await serve(join(HERE, 'page'), PORT);
let browser = null;
try {
  browser = await launchEdge();
  const context = await browser.newContext();
  // Every .js may be the worker's script; only the one holding the marker gets the fake (as with Next's chunks).
  await installFakeSerial(context, { bundle, workerGlob: '**/*.js' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const where = await page.evaluate(() => ({ fake: !!self.__fakeSerial?.isHub, serial: typeof navigator.serial?.getPorts }));
  record('page', 'fake installed by init script', where.fake && where.serial === 'function', JSON.stringify(where));
  for (const [group, fn] of [
    ['page', () => page.evaluate(() => self.runPage())],
    ['worker', () => page.evaluate(() => self.runWorker())],
  ]) {
    try {
      const rows = await timeLimit(fn(), 120_000, `${group} scenarios`);
      for (const r of rows) record(group, r.row.replace(/^(page|worker): /, ''), r.ok, r.detail);
    } catch (e) {
      record(group, 'scenarios', false, String(e));
    }
  }
  record('page', 'no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} catch (e) {
  record('browser', 'Edge', false, String(e));
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
}

// --- 4. the port layer (S4a) in a dedicated worker over the fake ---------------------------------------------------
if (!storageOnly) await runPorts(serialBundle, bundle ?? devicesBundle(), record);

// --- 5. the storage (S3b): recovery after a killed renderer, the disk copy into the real test folder ---------------
if (!portsOnly) await runStorage(serialBundle, record);

// --- 6. the worker (S4b): B-RATE, B-RATE-LOG, latency, the watchdog and the page core ---------------------------------
if (!storageOnly && !portsOnly) await runWorker();

// --- 7. the S4c additions: repeats, raw commands on connect, the regex trial ---------------------------------------
if (!storageOnly && !portsOnly) await runS4c();

process.exit(printSummary(t0) ? 1 : 0);
