// The browser of a harness: Edge (else Chrome, else Playwright's Chromium), always signed out, on a profile that is
// a temporary folder removed at the end.
//
// Signed out (BL506): a new Edge profile signs in to the Windows user's Microsoft account and syncs unless Edge is
// started with `--disable-sync` and the feature `msImplicitSignin` disabled. Playwright passes `--disable-sync` and
// one `--disable-features=…` of its own, and a second `--disable-features` on the command line REPLACES the first
// (Chromium keeps the last), so adding ours to `args` would switch Playwright's off. The kit therefore reads
// Playwright's list from Playwright itself, takes that one argument out (`ignoreDefaultArgs`) and passes one merged
// entry. After the start it asks the browser for its command line and refuses to go on unless the single
// `--disable-features` there holds Playwright's entries and `msImplicitSignin`.
//
// The kit installs nothing: `launch` takes the caller's `chromium`, or playwright-core from a harness that has it.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { killTree, removeDirNow, ROOT, track } from './cleanup.mjs';
import { loadSample, run } from './results.mjs';
import { waitFor, withLimit } from './wait.mjs';

/** The Edge feature that signs a new profile in to the Windows user's account. */
export const SIGN_IN_FEATURE = 'msImplicitSignin';
const HARNESS = join(ROOT, 'scripts', 'harness');
const NAMES = { msedge: 'Edge', chrome: 'Chrome' };

/** playwright-core from the harness `from`, else from the plotter's, else from the first harness that has it. */
export async function playwright(from = null) {
  const folders = from ? [from] : ['plotter', ...readdirSync(HARNESS).filter((n) => n !== 'plotter').sort()];
  for (const name of folders) {
    const file = join(HARNESS, name, 'node_modules', 'playwright-core', 'index.mjs');
    if (existsSync(file)) return import(pathToFileURL(file).href);
  }
  throw new Error(`playwright-core is not installed in ${from ? `scripts/harness/${from}` : 'any harness'} (the kit installs nothing): run \`npm install\` in scripts/harness/plotter, or give launch() your own chromium`);
}

const own = new WeakMap();
/**
 * The features Playwright itself disables in Chromium, read from this playwright-core at run time, so no copy here
 * can go stale: a start is asked for with Node as the "browser"; Node refuses the first switch and ends, and
 * Playwright's error carries the command line it used. No browser is started for it.
 */
export function playwrightDisabledFeatures(chromium) {
  let list = own.get(chromium);
  if (!list) {
    own.set(chromium, list = (async () => {
      let log = '';
      try {
        const b = await chromium.launch({ executablePath: process.execPath, headless: true, timeout: 30_000 });
        await b.close();
      } catch (e) {
        log = String(e?.message ?? e);
      }
      const line = log.split('\n').find((l) => l.startsWith('<launching> '));
      if (!line) throw new Error(`playwright-core did not say how it starts a browser (the kit reads "<launching> …" from the error of a start that cannot work); it said: ${log.split('\n')[0].slice(0, 200) || 'nothing'}`);
      const entries = [...line.matchAll(/\s--disable-features=(\S+)/g)];
      if (entries.length > 1) throw new Error(`playwright-core passes ${entries.length} --disable-features entries itself; the kit merges one`);
      return entries.length ? entries[0][1].split(',').filter(Boolean) : [];
    })());
  }
  return list;
}

const FEATURES = /^--disable-features=/;
const unique = (list) => [...new Set(list.filter(Boolean))];

/**
 * Launch options that start Edge signed out through Playwright without losing Playwright's own disabled features:
 * `{ args, ignoreDefaultArgs, features }`. Features asked for in `args` (`--disable-features=A,B`) or in
 * `disableFeatures` are merged into the one entry. For `chromium.launch` and `chromium.launchPersistentContext`.
 */
export async function signedOut(chromium, { args = [], disableFeatures = [], ignoreDefaultArgs = [] } = {}) {
  if (!Array.isArray(ignoreDefaultArgs)) throw new Error('ignoreDefaultArgs: true would drop --disable-sync and Playwright\'s other switches; name the ones to leave out');
  const theirs = await playwrightDisabledFeatures(chromium);
  const asked = args.filter((a) => FEATURES.test(a)).flatMap((a) => a.replace(FEATURES, '').split(','));
  const features = unique([...theirs, SIGN_IN_FEATURE, ...disableFeatures, ...asked]);
  return {
    features,
    ignoreDefaultArgs: [...(theirs.length ? [`--disable-features=${theirs.join(',')}`] : []), ...ignoreDefaultArgs],
    args: [`--disable-features=${features.join(',')}`, ...args.filter((a) => !FEATURES.test(a))],
  };
}

/** The command line the running browser was started with, as the browser itself reports it (CDP SystemInfo.getInfo). */
export async function commandLineOf(browser) {
  const session = await browser.newBrowserCDPSession();
  try { return (await withLimit('the browser\'s command line', session.send('SystemInfo.getInfo'), 15_000)).commandLine; } finally { await session.detach().catch(() => {}); }
}

/**
 * What is wrong with a browser's command line for a signed-out start; an empty list when nothing is:
 * `--disable-sync` is there, and there is exactly one `--disable-features`, which holds every feature of `features`.
 */
export function signedOutProblems(commandLine, features = [SIGN_IN_FEATURE]) {
  const problems = [];
  const entries = [...String(commandLine).matchAll(/--disable-features=("[^"]*"|\S+)/g)].map((m) => m[1].replace(/"/g, '').split(','));
  if (!/--disable-sync(?=\s|"|$)/.test(commandLine)) problems.push('--disable-sync is not on the command line');
  if (entries.length === 0) problems.push('there is no --disable-features');
  if (entries.length > 1) problems.push(`there are ${entries.length} --disable-features entries, and the browser keeps only the last (${entries[entries.length - 1].join(',')})`);
  const last = entries[entries.length - 1] ?? [];
  const missing = features.filter((f) => !last.includes(f));
  if (entries.length && missing.length) problems.push(`--disable-features lacks ${missing.join(', ')}`);
  return problems;
}

/**
 * Starts a browser through Playwright, signed out: Edge, else Chrome, else Playwright's Chromium (`channels`).
 * `chromium` is the caller's playwright-core `chromium`; without it the kit takes playwright-core from a harness
 * that has it. Other options go to `chromium.launch` (`headless` is true unless given). Returns
 * `{ browser, name, version, commandLine, features, close }`. `verify: false` skips the look at the command line.
 */
export async function launch({ chromium = null, channels = ['msedge', 'chrome', undefined], headless = true, args = [], disableFeatures = [], ignoreDefaultArgs = [], verify = true, ...rest } = {}) {
  chromium ??= (await playwright()).chromium;
  await loadSample();
  const flags = await signedOut(chromium, { args, disableFeatures, ignoreDefaultArgs });
  const tried = [];
  for (const channel of channels) {
    let browser;
    try {
      browser = await chromium.launch({ ...rest, channel, headless, args: flags.args, ignoreDefaultArgs: flags.ignoreDefaultArgs });
    } catch (e) {
      tried.push(`${channel ?? 'chromium'}: ${String(e?.message ?? e).split('\n')[0]}`);
      continue;
    }
    const close = track(() => {}, () => browser.close()); // Playwright ends its browser itself when the process leaves
    let commandLine = '';
    if (verify) {
      try {
        commandLine = await commandLineOf(browser);
        const problems = signedOutProblems(commandLine, unique([...flags.features, SIGN_IN_FEATURE]));
        if (problems.length) throw new Error(problems.join('; '));
      } catch (e) {
        await close().catch(() => {});
        throw new Error(`the browser was not started signed out, so it was closed: ${e.message}`);
      }
    }
    const name = NAMES[channel] ?? 'Chromium';
    run.browser = `${name} ${browser.version()}`;
    return { browser, name, version: browser.version(), commandLine, features: flags.features, close };
  }
  throw new Error(`no browser: ${tried.join('; ')}`);
}

/** A desktop window: 1280 × 900. */
export const desktop = (browser, options = {}) => browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });

/** A phone held upright: 390 px wide, touch, a phone's pixel ratio. Press with `tap` there. */
export const phone = (browser, options = {}) => browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...options });

// --- Edge started by the harness itself, over raw CDP ------------------------------------------------------------

const EDGE_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/microsoft-edge',
];

/** Where Edge is installed: HARNESS_EDGE, else its usual places. */
export function edgePath() {
  const found = [process.env.HARNESS_EDGE, ...EDGE_PATHS].find((p) => p && existsSync(p));
  if (!found) throw new Error('Edge was not found in its usual places: set HARNESS_EDGE to msedge.exe');
  return found;
}

/** A small CDP client on the global WebSocket: `send(method, params, sessionId)`, `on(listener)`, `close()`. */
export function cdpClient(url) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(url);
    const waiting = new Map();
    const listeners = new Set();
    let id = 0;
    const send = (method, params = {}, sessionId = undefined) => withLimit(`CDP ${method}`, new Promise((res, rej) => {
      const n = ++id;
      waiting.set(n, { res, rej, method });
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
    }), 30_000);
    ws.addEventListener('open', () => ok({ send, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, close: () => ws.close() }));
    ws.addEventListener('error', () => no(new Error(`no CDP connection to ${url}`)));
    ws.addEventListener('close', () => { for (const w of waiting.values()) w.rej(new Error(`CDP ${w.method}: the connection closed`)); waiting.clear(); });
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      const w = m.id ? waiting.get(m.id) : null;
      if (!w) { for (const fn of listeners) fn(m); return; }
      waiting.delete(m.id);
      if (m.error) w.rej(new Error(`CDP ${w.method}: ${m.error.message}`)); else w.res(m.result);
    });
  });
}

/**
 * Starts msedge.exe itself, for what cannot be tested through Playwright (a hidden or minimised tab: Playwright
 * keeps every page "visible"). Signed out with the same flags, on a profile in a temporary folder. Returns
 * `{ pid, port, endpoint, cdp, profile, commandLine, close }`: `cdp` is a client on the browser's own CDP socket
 * (`chromium.connectOverCDP(endpoint)` works too), and `close()` ends Edge by its pid and removes the profile.
 * Features to disable go in `disableFeatures`, never in a second `--disable-features`.
 */
export async function spawnEdge({ headless = false, args = [], disableFeatures = [], url = 'about:blank', windowSize = [1100, 800], edge = edgePath(), verify = true } = {}) {
  await loadSample();
  const asked = args.filter((a) => FEATURES.test(a)).flatMap((a) => a.replace(FEATURES, '').split(','));
  const features = unique([SIGN_IN_FEATURE, 'msEdgeWelcomePage', 'msUndersideButton', ...disableFeatures, ...asked]);
  const profile = mkdtempSync(join(tmpdir(), 'harness-kit-edge-'));
  const proc = spawn(edge, [
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-sync',
    `--disable-features=${features.join(',')}`, `--window-size=${windowSize.join(',')}`, ...(headless ? ['--headless=new'] : []),
    ...args.filter((a) => !FEATURES.test(a)), url,
  ], { stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32' });
  let failed = null;
  proc.once('error', (e) => { failed = e; });
  const gone = () => failed !== null || proc.exitCode !== null || proc.signalCode !== null;
  let cdp = null;
  const close = track(() => { killTree(proc.pid); removeDirNow(profile); }, async () => {
    if (cdp && !gone()) {
      // Asked to close first, so that it writes nothing after the profile is removed; ended by pid if it stays.
      await cdp.send('Browser.close').catch(() => {});
      await waitFor('Edge to end', gone, { timeout: 5000 }).catch(() => {});
    }
    try { cdp?.close(); } catch { /* closed */ }
    killTree(proc.pid);
    await waitFor('Edge to end', gone, { timeout: 10_000 });
    await waitFor(`the profile ${profile} to be removed`, () => removeDirNow(profile) && !existsSync(profile), { timeout: 15_000, every: 250 });
  });
  try {
    // With port 0 Edge picks a free port and writes it, with the browser socket's path, into the profile.
    const active = join(profile, 'DevToolsActivePort');
    const [port, path] = await waitFor('Edge to open its CDP port', () => {
      if (gone()) return [0, ''];
      const lines = existsSync(active) ? readFileSync(active, 'utf8').split('\n') : [];
      return lines.length >= 2 && lines[1].trim() ? [Number(lines[0]), lines[1].trim()] : null;
    }, { timeout: 20_000, every: 100 });
    if (!port) throw new Error(`Edge ended at once (${failed ? failed.message : `exit ${proc.exitCode}`})`);
    cdp = await withLimit('the CDP connection', cdpClient(`ws://127.0.0.1:${port}${path}`), 10_000);
    const info = await cdp.send('SystemInfo.getInfo');
    const version = (await cdp.send('Browser.getVersion')).product.replace(/^\w+\//, '');
    if (verify) {
      const problems = signedOutProblems(info.commandLine, unique([...features, SIGN_IN_FEATURE]));
      if (problems.length) throw new Error(`Edge was not started signed out: ${problems.join('; ')}`);
    }
    run.browser = `Edge ${version}`;
    return { pid: proc.pid, port, endpoint: `http://127.0.0.1:${port}`, cdp, profile, version, commandLine: info.commandLine, features, close };
  } catch (e) {
    await close().catch(() => {});
    throw e;
  }
}
