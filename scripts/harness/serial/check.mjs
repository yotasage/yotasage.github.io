// npm run check: the serial monitor's S1 checks. (1) The device unit tests (lib/serial/devices/*.test.ts, also run by
// the site's npm test) compiled here and run with node:test, one row per device; (2) the fake Web Serial in a plain
// Edge page served on 127.0.0.1:3050 and in that page's dedicated worker: open, read, write, signals, errors, unplug
// and replug. Prints one line per row (row, PASS/FAIL, detail); exit 1 on any FAIL.

import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { bundleDevices, compileDevices, HERE, installFakeSerial, launchEdge, PORT, printSummary, record, ROOT, serve, timeLimit } from './lib.mjs';

const t0 = performance.now();
const compiled = compileDevices();
let bundle;
try {
  // --- 1. the devices against their known answers, under the virtual clock ---------------------------------------
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...compiled.tests], { cwd: ROOT, encoding: 'utf8', timeout: 120_000 });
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
  const ORDER = ['contract', 'lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'command-console', 'flaky-sensor', 'fire-hose', 'index', 'determinism'];
  const rank = (k) => (ORDER.includes(k) ? ORDER.indexOf(k) : ORDER.length);
  for (const [key, list] of [...groups].sort((x, y) => rank(x[0]) - rank(y[0]))) {
    const failed = list.filter((t) => !t.ok);
    record('devices', key, failed.length === 0, failed.length === 0 ? `${list.length} test${list.length === 1 ? '' : 's'}` : `failed: ${failed.map((t) => t.name).join(' | ')}`);
  }
  record('devices', 'all tests ran', run.status === 0 && tests.length > 0, `${tests.length} tests, node --test exit ${run.status}${run.status ? `: ${(run.stderr || run.stdout).slice(-300)}` : ''}`);
  bundle = bundleDevices(compiled);
} finally {
  compiled.cleanup();
}

// --- 2. the fake Web Serial in a page and its dedicated worker ---------------------------------------------------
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

process.exit(printSummary(t0) ? 1 : 0);
