// The serial worker's rows (S4b): the client, its worker (lib/serial/worker/) and the page mirror in headless Edge on
// 127.0.0.1:3052, through the fake Web Serial of fakeSerial.js. `node check-worker.mjs` alone, or as part of
// `npm run check`; `--seconds N` sets the B-RATE runs (default 60), `--long` makes them 10 minutes.
//  - B-RATE: the fire hose (1.005 MB/s) through the fake port in the worker; every kept line read back through the
//    mirror and compared with the fire hose's line n (no byte lost); the worker's backlog (each batch's newest line:
//    its receive time against the time its number was due, less the best); the page's main-thread ms per batch received
//    (no view) and its frame intervals; batch latency.
//  - The same with the CPU slowed 4× (CDP Emulation.setCPUThrottlingRate on the page and, through Target, on the
//    worker), after a row that measures how far the throttle reaches the worker.
//  - B-RATE-LOG: four loggers (raw, text, CSV with 3 captures, filtered JSON lines) into the journal (OPFS); each file
//    read back after release and checked record by record.
//  - B-LATENCY's worker part at 1 line/s (the lab board), the watchdog of D45 (a runaway regex, restart) and the page
//    core (D64).

import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundleSerial, devicesBundle, fakeSerialScript, HERE, launchEdge, LIB_DIR, LOGGING_DIR, printSummary, record, ROOT, serve, SERIAL_DIR as SERIAL, timeLimit } from './lib.mjs';

export const WORKER_CHECK_PORT = 3052;

/** lib/serial with its devices, loggers and worker, lib/logging/worker/ and what they import of lib/logging (not
 * spawn.ts and spawnTrial.ts: import.meta cannot run in the classic bundle). */
export function compileAll({ tests = false } = {}) {
  const outDir = mkdtempSync(join(tmpdir(), 'serial-worker-'));
  const ts = (dir) => readdirSync(join(SERIAL, dir)).filter((f) => f.endsWith('.ts') && (tests ? dir === 'worker' : !f.endsWith('.test.ts')) && f !== 'spawn.ts').map((f) => join(SERIAL, dir, f));
  const host = readdirSync(join(LOGGING_DIR, 'worker')).filter((f) => f.endsWith('.ts') && (tests || !f.endsWith('.test.ts')) && f !== 'spawnTrial.ts').map((f) => join(LOGGING_DIR, 'worker', f));
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true,
      isolatedModules: true, skipLibCheck: true, strict: true, noEmit: false, outDir, rootDir: LIB_DIR,
      typeRoots: [join(ROOT, 'node_modules', '@types')], types: ['node'],
    },
    files: [...ts('.'), ...ts('devices'), ...ts('logger'), ...ts('worker'), ...host],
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

/** The worker's unit tests (lib/serial/worker/*.test.ts) and the LogHost's and LogClient's (lib/logging/worker/*.test.ts),
 * one row per name prefix ("core: …" → core). */
function unitRows() {
  const c = compileAll({ tests: true });
  try {
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-timeout=60000', ...c.tests], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 });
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
      record('worker', `unit: ${key}`, failed.length === 0, failed.length ? `failed: ${failed.map((x) => x.name).join(' | ')}` : `${list.length} tests`);
    }
    record('worker', 'unit: all ran', run.status === 0 && groups.size > 0, `node --test exit ${run.status}${run.status ? `: ${(run.stderr || run.stdout).slice(-300)}` : ''}`);
  } finally {
    c.cleanup();
  }
}

const PORTS = [{ device: 'fire-hose', granted: true }, { device: 'lab-board', granted: true }, { device: 'command-console', granted: true }];

/** CPU throttling on the page and on every worker target (Target.sendMessageToTarget, so Playwright's sessions do). */
async function throttle(browser, page, rate) {
  const ps = await page.context().newCDPSession(page);
  await ps.send('Emulation.setCPUThrottlingRate', { rate });
  const bs = await browser.newBrowserCDPSession();
  const { targetInfos } = await bs.send('Target.getTargets');
  let workers = 0, failed = '';
  for (const t of targetInfos.filter((x) => x.type === 'worker')) {
    try {
      const { sessionId } = await bs.send('Target.attachToTarget', { targetId: t.targetId, flatten: false });
      const done = new Promise((resolve) => {
        bs.on('Target.receivedMessageFromTarget', (e) => {
          if (e.sessionId !== sessionId) return;
          const m = JSON.parse(e.message);
          if (m.id === 1) resolve(m);
        });
      });
      await bs.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 1, method: 'Emulation.setCPUThrottlingRate', params: { rate } }) });
      const m = await timeLimit(done, 5000, 'worker throttle');
      if (m.error) failed = m.error.message;
      else workers++;
    } catch (e) {
      failed = e.message;
    }
  }
  return { workers, failed };
}

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : String(x));
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));

function rateRows(label, r, frameBudget) {
  const applyBudget = frameBudget > 20 ? 8 : 2;
  const v = r.verify;
  record('worker', `${label}: no byte lost`, v.bad < 0 && v.checked === v.end - v.first && r.lines > 0,
    `${r.lines} lines (${f1(r.mb)} MB in ${f1(r.seconds)} s), ${v.checked} read back through the mirror, ${v.bad < 0 ? 'every one equal to the fire hose\'s line n' : `line ${v.bad} differs`}`);
  record('worker', `${label}: worker backlog < 1 s`, r.backlogMax < 1000, `max ${f1(r.backlogMax)} ms, p95 ${f1(r.backlogP95)} ms; longest chunk ${f1(r.stats.chunkMax)} ms, longest gap between chunks ${f1(r.stats.chunkGapMax)} ms`);
  record('worker', `${label}: page receiving per batch`, r.applyP95 <= applyBudget && r.frameP95 <= frameBudget,
    `${r.batches} batches, apply p95 ${f2(r.applyP95)} ms (≤ ${applyBudget}; mean ${f2(r.applyMean)}, max ${f2(r.applyMax)}), frames p95 ${f1(r.frameP95)} ms (≤ ${frameBudget}), max ${f1(r.frameMax)} ms`);
  // B-LATENCY's budget is for B-RATE at full speed; at 4× the row is a measurement.
  record('worker', `${label}: chunk to page`, frameBudget > 20 || r.latP95 <= 20, `p50 ${f1(r.latP50)} ms, p95 ${f1(r.latP95)} ms, max ${f1(r.latMax)} ms${frameBudget > 20 ? ', no budget at 4×' : ' (≤ 1 frame, 20 ms)'}`);
}

/** `only`: scenario names (unit, rate, rate4, log, log4, latency, watchdog, fallback); all when absent. */
export async function runWorker({ seconds = 60, only = null } = {}) {
  const want = (n) => !only || only.includes(n);
  if (want('unit')) unitRows();
  const compiled = compileAll();
  let server, browser;
  try {
    const lib = bundleSerial(compiled.outDir);
    const fake = fakeSerialScript(devicesBundle(), { ports: PORTS });
    const page = readFileSync(join(HERE, 'page', 'worker-check.js'), 'utf8');
    server = await serve(join(HERE, 'page'), WORKER_CHECK_PORT, {
      '/check.html': '<!DOCTYPE html><meta charset="utf-8"><title>Serial worker check</title><script src="/fake.js"></script><script src="/serial-lib.js"></script><script src="/worker-check.js"></script>',
      '/fake.js': fake,
      '/serial-lib.js': lib,
      '/worker-check.js': page,
      '/worker.js': "importScripts('/fake.js', '/serial-lib.js');\nself.__serialLib.load('serial/worker/serial.worker');\n",
      '/search-worker.js': "importScripts('/serial-lib.js');\nself.__serialLib.load('serial/worker/search.worker');\n",
    });
    browser = await launchEdge();
    const fresh = async () => {
      const ctx = await browser.newContext();
      const p = await ctx.newPage();
      p.on('pageerror', (e) => console.error('page error:', e.message));
      await p.goto(`http://127.0.0.1:${WORKER_CHECK_PORT}/check.html`);
      await p.waitForFunction(() => window.workerCheck && window.workerCheck.ready());
      return p;
    };
    const ms = (s) => (s + 120) * 1000;

    let p;
    // B-RATE at full speed.
    if (want('rate')) {
    p = await fresh();
    try {
      const r = await timeLimit(p.evaluate((o) => window.workerCheck.rate(o), { seconds }), ms(seconds), 'B-RATE');
      rateRows('B-RATE', r, 20);
      record('worker', 'B-RATE: journal and stall', true, `journal ${r.storage === null ? `open (session ${r.session})` : `not open: ${r.storage}`}; ${r.stats.batches} batches; store ${f1(r.stats.storeMemory / 1e6)} MB`);
    } catch (e) {
      record('worker', 'B-RATE', false, e.message);
    }
    await p.context().close();
    }

    // 4×: CDP throttles the page only ("Operation is only supported for pages, not workers"), so the worker's own work is
    // stretched 4× by spinning (cpuFactor); the calibration row shows both took.
    if (want('rate4')) {
      p = await fresh();
      try {
        const base = await timeLimit(p.evaluate(() => window.workerCheck.busy({ seconds: 3 })), 60_000, 'busy 1×');
        const slow = await timeLimit(p.evaluate(() => window.workerCheck.busy({ seconds: 3, cpuFactor: 4 })), 60_000, 'busy 4×');
        const t = await throttle(browser, p, 4);
        const factor = slow.perK / base.perK;
        await throttle(browser, p, 1);
        record('worker', 'CPU 4×: page and worker', factor > 3.5,
          `worker ms per 1000 lines ${f2(base.perK)} → ${f2(slow.perK)} (×${f2(factor)}, the core spinning); the page by CDP${t.failed ? ` (the worker target refused it: ${t.failed})` : ''}`);
      } catch (e) {
        record('worker', 'CPU 4×: page and worker', false, e.message);
      }
      await p.context().close();
      p = await fresh();
      try {
        await throttle(browser, p, 4);
        const r = await timeLimit(p.evaluate((o) => window.workerCheck.rate(o), { seconds, cpuFactor: 4 }), ms(seconds) * 4, 'B-RATE 4×');
        rateRows('B-RATE 4×', r, 33);
      } catch (e) {
        record('worker', 'B-RATE 4×', false, e.message);
      }
      await p.context().close();
    }

    // B-RATE-LOG: four loggers into the journal, at full speed and at 4×.
    for (const [name, label, factor] of [['log', 'B-RATE-LOG', 1], ['log4', 'B-RATE-LOG 4×', 4]]) {
      if (!want(name)) continue;
      p = await fresh();
      try {
        if (factor > 1) await throttle(browser, p, factor);
        const r = await timeLimit(p.evaluate((o) => window.workerCheck.rate(o), { seconds, loggers: true, cpuFactor: factor }), ms(seconds) * 2 * factor, label);
        rateRows(label, r, factor > 1 ? 33 : 20);
        const files = r.files || [];
        record('worker', `${label}: every journal complete`, files.length === 4 && files.every((f) => f.ok) && r.storage === null,
          files.map((f) => `${f.format} ${f.detail} (${f1(f.bytes / 1e6)} MB)${f.ok ? '' : ' WRONG'}${f.error ? ` ${f.error}` : ''}`).join('; ') + (r.storage ? `; journal: ${r.storage}` : '')
          + (files.every((f) => f.ok) ? '' : `; loggers ${JSON.stringify(r.loggers)}`));
        const st = r.stats;
        record('worker', `${label}: journal writes`, st.writeMax < 1000 && st.flushP95 <= 2,
          `${st.writes} writes, p95 ${f2(st.writeP95)} ms, longest ${f1(st.writeMax)} ms (write ${st.writeMaxAt}); ${st.flushes} flushes, p95 ${f2(st.flushP95)} ms, longest ${f2(st.flushMax)} ms`);
      } catch (e) {
        record('worker', label, false, e.message);
      }
      await p.context().close();
    }

    // B-LATENCY's worker part at 1 line/s.
    if (want('latency')) {
      p = await fresh();
      try {
        const r = await timeLimit(p.evaluate(() => window.workerCheck.latency({ seconds: 6 })), 60_000, 'B-LATENCY');
        record('worker', 'B-LATENCY: chunk to page at 1 line/s', r.batches > 3 && r.max <= 20, `${r.lines} lines in ${r.batches} batches: p50 ${f2(r.p50)} ms, max ${f2(r.max)} ms (≤ 20)`);
      } catch (e) {
        record('worker', 'B-LATENCY', false, e.message);
      }
      await p.context().close();
    }

    // D45: the watchdog.
    if (want('watchdog')) {
      p = await fresh();
      try {
        const r = await timeLimit(p.evaluate(() => window.workerCheck.watchdog()), 60_000, 'watchdog');
        const ok = r.detectMs <= 2500 && /restarted/.test(r.note) && (r.noteFlags & 0x82) === 0x82 && r.rawRunning && r.loggers.some((l) => l.name === 'evil' && l.state === 'paused' && l.pause === 'restart') && !r.stalled && r.session2 !== r.session1;
        record('worker', 'D45: watchdog restart', ok,
          `a runaway regex stopped the worker; stalled seen ${f1(r.detectMs)} ms after the line was sent (≤ 2.5 s, the device's reply included); restart ${f1(r.restartMs)} ms (gap ${r.lastRestart && r.lastRestart.ms} ms${r.lastRestart && r.lastRestart.errors.length ? `, ${r.lastRestart.errors.join(" | ")}` : ""}), new journal session; first line "${r.note}"; loggers ${r.loggers.map((l) => `${l.name} ${l.state}${l.pause ? ` (${l.pause})` : ''}`).join(', ')}; the console answers again`);
      } catch (e) {
        record('worker', 'D45: watchdog restart', false, e.message);
      }
      await p.context().close();
    }

    // D64: the page core.
    if (want('fallback')) {
      p = await fresh();
      try {
        const r = await timeLimit(p.evaluate(() => window.workerCheck.fallback({ seconds: 5 })), 60_000, 'fallback');
        record('worker', 'D64: page core without a worker', r.kind === 'local' && r.verify.bad < 0 && r.verify.checked > 50_000,
          `${r.kind}: ${r.verify.checked} fire hose lines read back, ${r.verify.bad < 0 ? 'all equal' : `line ${r.verify.bad} differs`}; journal: ${r.storage ?? 'open'}`);
      } catch (e) {
        record('worker', 'D64: page core', false, e.message);
      }
      await p.context().close();
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((r) => (server ? server.close(r) : r()));
    compiled.cleanup();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = performance.now();
  const i = process.argv.indexOf('--seconds');
  const seconds = process.argv.includes('--long') ? 600 : i > 0 ? Number(process.argv[i + 1]) : 60;
  const o = process.argv.indexOf('--only');
  await runWorker({ seconds, only: o > 0 ? process.argv[o + 1].split(',') : null });
  process.exit(printSummary(t0) ? 1 : 0);
}
