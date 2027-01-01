// The serial monitor harness's shared parts: compiling and bundling lib/serial/devices for the browser, the fake Web
// Serial's installation (installFakeSerial), Edge, a tiny static server, and the PASS/FAIL table.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..', '..');
export const LIB_DIR = join(ROOT, 'lib');
export const DEVICES_DIR = join(LIB_DIR, 'serial', 'devices');
/** The string a worker script holds so that installFakeSerial prefixes the fake to it (S4's worker keeps it). */
export const WORKER_MARKER = '__SERIAL_WORKER__';
export const PORT = 3050;

// --- compiling and bundling the devices --------------------------------------------------------------------------

/** Compiles lib/serial/devices (sources and tests) with the worktree's TypeScript into a temporary folder as
 * CommonJS. Returns the folder, the compiled test files and the source module names. */
export function compileDevices() {
  const outDir = mkdtempSync(join(tmpdir(), 'serial-harness-'));
  const files = readdirSync(DEVICES_DIR).filter((f) => f.endsWith('.ts')).map((f) => join(DEVICES_DIR, f));
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'],
      target: 'ES2022',
      module: 'node16',
      moduleResolution: 'node16',
      esModuleInterop: true,
      isolatedModules: true,
      skipLibCheck: true,
      strict: true,
      noEmit: false,
      outDir,
      // V2a: more than the devices (their presets name page types and their tests check through the engine since V5a,
      // which is in lib/logging/ since L2); the devices' own modules are read from outDir/serial/devices
      rootDir: LIB_DIR,
      typeRoots: [join(ROOT, 'node_modules', '@types')],
      types: ['node'],
    },
    files,
  };
  const cfg = join(outDir, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify(tsconfig));
  const tsc = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const r = spawnSync(process.execPath, [tsc, '-p', cfg], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
  writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n');
  const dev = join(outDir, 'serial', 'devices');
  const names = readdirSync(dev).filter((f) => f.endsWith('.js'));
  return {
    outDir: dev,
    tests: names.filter((f) => f.endsWith('.test.js')).map((f) => join(dev, f)),
    modules: names.filter((f) => !f.endsWith('.test.js')).map((f) => f.slice(0, -3)),
    cleanup: () => rmSync(outDir, { recursive: true, force: true }),
  };
}

export const SERIAL_DIR = join(LIB_DIR, 'serial');
export const LOGGER_DIR = join(SERIAL_DIR, 'logger');
/** The shared logging engine (the storage half since L1, the loggers and captures since L2). */
export const LOGGING_DIR = join(LIB_DIR, 'logging');

/** Compiles lib/serial (the S2 engine and its tests, with the devices they use) and lib/logging into a temporary folder
 * as CommonJS, keeping the layout of lib/ (serial/, serial/devices/, logging/). Returns the folder, the engine's compiled
 * test files, the loggers' (of serial/logger/ and logging/; logging/worker/'s run in check-worker.mjs) and cleanup. */
export function compileSerial() {
  const outDir = mkdtempSync(join(tmpdir(), 'serial-engine-'));
  const ts = (dir) => readdirSync(dir).filter((f) => f.endsWith('.ts')).map((f) => join(dir, f));
  // V1b: the plan from the captures list and the tiles (page/modelPlan.ts and what it imports), for bench-loggers.mjs
  const files = [...ts(SERIAL_DIR), ...ts(DEVICES_DIR), ...ts(LOGGER_DIR), ...ts(LOGGING_DIR), ...ts(join(LOGGING_DIR, 'worker')).filter((f) => !f.endsWith('spawnTrial.ts')), join(SERIAL_DIR, 'page', 'modelPlan.ts')];
  const tsconfig = {
    compilerOptions: {
      lib: ['dom', 'dom.iterable', 'ES2022'],
      target: 'ES2022',
      module: 'node16',
      moduleResolution: 'node16',
      esModuleInterop: true,
      isolatedModules: true,
      skipLibCheck: true,
      strict: true,
      noEmit: false,
      outDir,
      rootDir: LIB_DIR,
      typeRoots: [join(ROOT, 'node_modules', '@types')],
      types: ['node'],
    },
    files,
  };
  const cfg = join(outDir, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify(tsconfig));
  const tsc = join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const r = spawnSync(process.execPath, [tsc, '-p', cfg], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tsc failed:\n${r.stdout}${r.stderr}`);
  writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n');
  const testsIn = (...dir) => readdirSync(join(outDir, ...dir)).filter((f) => f.endsWith('.test.js')).map((f) => join(outDir, ...dir, f));
  return {
    outDir,
    tests: testsIn('serial'),
    loggerTests: [...testsIn('serial', 'logger'), ...testsIn('logging')],
    cleanup: () => rmSync(outDir, { recursive: true, force: true }),
  };
}

/** One classic script that defines `globalThis.__serialDevices` (the exports of index.ts) from the compiled modules. */
export function bundleDevices(compiled) {
  const parts = ['(function () {', '"use strict";', 'const defs = Object.create(null);', 'const cache = Object.create(null);'];
  for (const name of compiled.modules.filter((n) => n !== 'simulate')) {
    const code = readFileSync(join(compiled.outDir, `${name}.js`), 'utf8');
    parts.push(`defs[${JSON.stringify(name)}] = function (exports, require, module) {\n${code}\n};`);
  }
  parts.push(
    'function load(name) {',
    '  if (cache[name]) return cache[name].exports;',
    '  const def = defs[name];',
    '  if (!def) throw new Error("devices bundle: no module " + name);',
    '  const module = { exports: {} };',
    '  cache[name] = module;',
    '  def(module.exports, (spec) => { if (!spec.startsWith("./")) throw new Error("devices bundle: cannot load " + spec); return load(spec.slice(2).replace(/\\.js$/, "")); }, module);',
    '  return module.exports;',
    '}',
    'globalThis.__serialDevices = load("index");',
    '})();',
  );
  return parts.join('\n');
}

const TEST_ONLY = ['fakefs.js', 'testkit.js', 'testbase.js', 'oldDataFixture.js'];

/** One classic script that defines `globalThis.__serialLib.load(id)` over every compiled module of lib/serial and
 * lib/logging (ids are paths under lib/ without `.js`: `serial/store`, `logging/journal`, `serial/devices/fireHose`), for
 * the storage pages and their worker. Modules run when first loaded; the tests' own helpers are left out. */
export function bundleSerial(outDir) {
  const parts = ['(function () {', '"use strict";', 'const defs = Object.create(null);', 'const cache = Object.create(null);'];
  const walk = (dir, prefix) => {
    for (const f of readdirSync(join(outDir, dir), { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(dir, f.name), `${prefix}${f.name}/`);
      else if (f.name.endsWith('.js') && !f.name.endsWith('.test.js') && !TEST_ONLY.includes(f.name)) {
        // BL857: `import.meta` cannot run in a classic script, so the tool's worker makes its search worker from a page's own path
        const code = f.name === 'spawnSearch.js' ? "exports.spawnSearchWorker = () => new Worker('/search-worker.js');" : readFileSync(join(outDir, dir, f.name), 'utf8');
        parts.push(`defs[${JSON.stringify(prefix + f.name.slice(0, -3))}] = function (exports, require, module) {\n${code}\n};`);
      }
    }
  };
  walk('.', '');
  parts.push(
    'function resolve(from, spec) {',
    '  if (!spec.startsWith(".")) throw new Error("serial bundle: cannot load " + spec);',
    '  const out = from.split("/").slice(0, -1);',
    '  for (const p of spec.replace(/\\.js$/, "").split("/")) { if (p === "..") out.pop(); else if (p !== ".") out.push(p); }',
    '  return out.join("/");',
    '}',
    'function load(id) {',
    '  if (cache[id]) return cache[id].exports;',
    '  const def = defs[id];',
    '  if (!def) throw new Error("serial bundle: no module " + id);',
    '  const module = { exports: {} };',
    '  cache[id] = module;',
    '  def(module.exports, (spec) => load(resolve(id, spec)), module);',
    '  return module.exports;',
    '}',
    'globalThis.__serialLib = { load };',
    '})();',
  );
  return parts.join('\n');
}

let cachedBundle = null;
/** The devices bundle, compiled once per process. */
export function devicesBundle() {
  if (cachedBundle === null) {
    const compiled = compileDevices();
    try {
      cachedBundle = bundleDevices(compiled);
    } finally {
      compiled.cleanup();
    }
  }
  return cachedBundle;
}

/** The script that installs the fake: devices, configuration, fakeSerial.js. */
export function fakeSerialScript(bundle, config = {}) {
  const fake = readFileSync(join(HERE, 'fakeSerial.js'), 'utf8');
  return `${bundle}\n;globalThis.__fakeSerialConfig = ${JSON.stringify(config)};\n${fake}\n`;
}

/**
 * Installs the fake Web Serial in a Playwright browser context: by init script in every page, and by `route` in the
 * dedicated worker whose script holds `marker` (init scripts do not run in workers, research-platform §6).
 * Options: `ports` (fakeSerial.js's config; one port per built-in device when absent), `workerGlob` (the URLs that
 * may be the worker's script; Next's chunks by default), `marker`, `bundle` (a prebuilt devices bundle), `sentLog`
 * (S6b: each chunk's time given to the reader, read with `__fakeSerial.sent(slot)`).
 */
export async function installFakeSerial(context, options = {}) {
  const { ports, workerGlob = '**/_next/static/**/*.js', marker = WORKER_MARKER } = options;
  const script = fakeSerialScript(options.bundle ?? devicesBundle(), { ...(ports ? { ports } : {}), ...(options.sentLog ? { sentLog: true } : {}) });
  await context.addInitScript({ content: script });
  await context.route(workerGlob, async (route) => {
    // U3b: a request still in flight when its context closes is dropped ("Response has been disposed")
    try {
      const response = await route.fetch();
      const body = await response.text();
      if (!body.includes(marker)) {
        await route.fulfill({ response, body });
        return;
      }
      await route.fulfill({ response, body: `${script}\n${body}` });
    } catch (e) {
      if (!/disposed|closed|Target page/i.test(String(e?.message ?? e))) throw e;
    }
  });
  return script;
}

// --- Edge and the static server ----------------------------------------------------------------------------------

/** Headless Edge (Chrome, then Playwright's Chromium, when Edge is missing). */
export async function launchEdge() {
  // Through the shared kit, so Edge starts signed out and without sync (BL506; scripts/harness/kit/README.md), with
  // this harness's own playwright-core.
  const { chromium } = await import('playwright-core');
  const { launch } = await import('../kit/index.mjs');
  return (await launch({ chromium })).browser;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };

/** Serves the files of `dir` on 127.0.0.1:`port` (`/` is index.html), and `virtual` paths from memory. */
export function serve(dir, port = PORT, virtual = {}) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (Object.hasOwn(virtual, path)) {
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(virtual[path]);
      return;
    }
    const file = normalize(join(dir, path === '/' ? 'index.html' : path));
    if (!file.startsWith(dir) || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

/** Rejects after `ms` with `what`. */
export function timeLimit(promise, ms, what) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what}: no answer within ${ms / 1000} s`)), ms);
    }),
  ]);
}

// --- results -----------------------------------------------------------------------------------------------------

export const results = [];
export function record(group, row, ok, detail = '') {
  results.push({ group, row, status: ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL', detail });
}

/** S6b: where every run leaves its rows (JSON) for `npm run perf -- --collect` (perf.mjs), which reads the newest of
 * each row instead of measuring again: .local/serial-results/ in the worktree (git-ignored). */
export const RESULTS_DIR = join(ROOT, '.local', 'serial-results');
export function saveResults(name) {
  const script = (process.argv[1] ?? '').split(/[\\/]/).pop().replace(/\.mjs$/, '');
  const args = process.argv.slice(2).map((a) => a.replace(/^--/, '').replace(/[^\w.-]+/g, '_'));
  const tag = name ?? [script, ...args, process.env.UI_ONLY?.replace(/,/g, '+')].filter(Boolean).join('-');
  try {
    mkdirSync(RESULTS_DIR, { recursive: true });
    writeFileSync(join(RESULTS_DIR, `${tag}.json`), JSON.stringify({ at: new Date().toISOString(), tag, results }, null, 1));
  } catch (e) {
    console.log(`(results not saved: ${e.message})`);
  }
}

/** Prints one line per row (group, row, PASS/FAIL, detail) and the totals; returns the number of FAILs. Saves the rows
 * for perf.mjs (saveResults). */
export function printSummary(t0) {
  const w = Math.max(...results.map((r) => `${r.group} / ${r.row}`.length));
  console.log('');
  for (const r of results) console.log(`${`${r.group} / ${r.row}`.padEnd(w)}  ${r.status}  ${r.detail}`);
  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`\n${results.length} rows: ${count('PASS')} PASS, ${count('FAIL')} FAIL, ${count('SKIP')} SKIP in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  saveResults();
  return count('FAIL');
}
