// The kit's own checks: what it promises a harness, each seen to hold and, where a check judges something, seen to
// refuse the wrong thing too (the old way of passing flags, a wait that ends, a run without checks, a port in use).
//   node scripts/harness/kit/selfcheck.mjs [flags|edge|wait|count|results|server|exits|page|measure …] [--next]
// --next also starts `next start` on the build in .next (a `next build` must be there). About 30 s; every wait has
// a limit; servers, browsers and temporary folders are removed at the end.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  alive, changes, click, commandLineOf, freePort, harness, key, killTree, launch, launchPersistent, never, pauses, phone, playwright,
  playwrightDisabledFeatures, playwrightEnabledFeatures, portInUse, ROOT, screenFit, serveStatic, settle, SIGN_IN_FEATURE, signedOutProblems, spawnEdge, startNext,
  startProcess, tap, type, waitFor, waitForDownload, waitForText, watchPage, withLimit,
} from './index.mjs';

const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const want = (group) => only.length === 0 || only.includes(group);
const h = harness('kit', { alone: (name) => `node scripts/harness/kit/selfcheck.mjs ${name.split(':')[0]}` });
const KIT = pathToFileURL(join(ROOT, 'scripts/harness/kit/index.mjs')).href;
const tmp = mkdtempSync(join(tmpdir(), 'harness-kit-selfcheck-'));
const file = (name, text) => { const f = join(tmp, name); writeFileSync(f, text); return f; };
/** The error `fn` ends with, or null when it does not. */
const errorOf = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
/** Runs a group of checks when it is asked for; a group that throws is a failed check, not the end of the run. */
async function group(name, fn) {
  if (!want(name)) return;
  try { await fn(); } catch (e) { h.check(`${name}: ran to the end`, false, String(e?.message ?? e).split('\n')[0]); }
}
const featuresIn = (commandLine) => [...commandLine.matchAll(/--disable-features=("[^"]*"|\S+)/g)].map((m) => m[1].replace(/"/g, '').split(','));

// --- flags: Edge through Playwright is signed out and keeps Playwright's own disabled features (BL506) ----------
await group('flags', async () => {
  const { chromium } = await playwright();
  const theirs = await playwrightDisabledFeatures(chromium);
  h.check('flags: Playwright\'s own disabled features are read from playwright-core', theirs.length >= 5 && !theirs.includes(SIGN_IN_FEATURE), `${theirs.length}: ${theirs.join(',')}`);

  const b = await launch({ chromium });
  const cl = await commandLineOf(b.browser);
  const entries = featuresIn(cl);
  console.log(`      the browser's own command line has: --disable-features=${entries.map((e) => e.join(',')).join('  AND AGAIN  --disable-features=')}`);
  h.check('flags: one --disable-features on the running browser\'s command line', entries.length === 1, `${entries.length} entries`);
  const missing = [...theirs, SIGN_IN_FEATURE].filter((f) => !(entries[0] ?? []).includes(f));
  h.check('flags: it holds every entry of Playwright and msImplicitSignin', entries.length === 1 && missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : `${entries[0].length} features, ${b.name} ${b.version}`);
  h.check('flags: --disable-sync is on the command line', /--disable-sync(\s|$)/.test(cl));
  // The same read another way: the page chrome://version shows the command line.
  const page = await b.browser.newPage();
  await page.goto('chrome://version', { timeout: 15_000 });
  const shown = featuresIn(await page.evaluate(() => document.querySelector('#command_line')?.textContent ?? document.body.innerText));
  h.check('flags: chrome://version shows the same single entry', shown.length === 1 && shown[0].join() === (entries[0] ?? []).join(), `${shown.length} entries`);
  const profile = /--user-data-dir=("[^"]*"|\S+)/.exec(cl)?.[1].replace(/"/g, '') ?? '';
  h.check('flags: the profile is a folder in the temporary folder', profile.toLowerCase().startsWith(tmpdir().toLowerCase()) && existsSync(profile), profile);
  await b.close();
  h.check('flags: the profile is removed when the browser is closed', profile !== '' && !existsSync(profile), profile);

  // Features a harness asks for itself are merged into the one entry, also when given the old way in `args`.
  // That an entry works is seen in a page: with the feature WebUSB disabled, the page has no navigator.usb.
  const site = await serveStatic({ dir: tmp, virtual: { '/blank.html': '<!doctype html><title>blank</title>' } });
  const hasUsb = async (browser) => { const p = await browser.newPage(); await p.goto(`${site.base}/blank.html`); return p.evaluate(() => 'usb' in navigator); };
  const c = await launch({ chromium, disableFeatures: ['Translate', 'WebUSB'], args: ['--disable-features=CalculateNativeWinOcclusion'] });
  const merged = featuresIn(c.commandLine);
  h.check('flags: a harness\'s own features join the one entry', merged.length === 1 && ['Translate', 'WebUSB', 'CalculateNativeWinOcclusion', SIGN_IN_FEATURE, ...theirs].every((f) => merged[0].includes(f)), `${merged.length} entries`);
  h.check('flags: a feature in the one entry is off in the page (WebUSB: no navigator.usb)', (await hasUsb(c.browser)) === false);
  await c.close();

  // --enable-features is replaced by a later one in the same way: a harness's own joins Playwright's in one entry,
  // and Playwright's own stays as it is when the harness asks for none.
  const enabledIn = (commandLine) => [...commandLine.matchAll(/--enable-features=("[^"]*"|\S+)/g)].map((m) => m[1].replace(/"/g, '').split(','));
  const theirsOn = await playwrightEnabledFeatures(chromium);
  h.check('flags: without features of its own to enable, Playwright\'s --enable-features is left as it is', enabledIn(cl).length === 1 && enabledIn(cl)[0].join() === theirsOn.join() && theirsOn.length > 0, `${enabledIn(cl).length} entries; Playwright's: ${theirsOn.join(',')}`);
  const g = await launch({ chromium, args: ['--enable-features=Vulkan', '--ignore-gpu-blocklist'], enableFeatures: ['WebMachineLearningNeuralNetwork'] });
  const on = enabledIn(g.commandLine);
  h.check('flags: a harness\'s own --enable-features joins Playwright\'s in one entry, and its other switches stay', on.length === 1 && ['Vulkan', 'WebMachineLearningNeuralNetwork', ...theirsOn].every((f) => on[0].includes(f)) && featuresIn(g.commandLine).length === 1 && g.commandLine.includes('--ignore-gpu-blocklist'), `${on.length} entries: ${on.map((e) => e.join(',')).join(' AND ')}`);
  await g.close();

  // A profile that is kept (the serial monitor's one grant) is started the same way, on a folder given by the harness.
  const kept = mkdtempSync(join(tmpdir(), 'harness-kit-kept-'));
  const k = await launchPersistent(kept, { chromium, disableFeatures: ['Translate'] });
  const keptEntries = featuresIn(k.commandLine);
  h.check('flags: a kept profile gets the same single entry, with a feature of the harness\'s own', keptEntries.length === 1 && [...theirs, SIGN_IN_FEATURE, 'Translate'].every((f) => keptEntries[0].includes(f)) && /--disable-sync(\s|$)/.test(k.commandLine), `${keptEntries.length} entries`);
  h.check('flags: a kept profile is the folder that was given', (/--user-data-dir=("[^"]*"|\S+)/.exec(k.commandLine)?.[1].replace(/"/g, '') ?? '').toLowerCase() === kept.toLowerCase(), k.commandLine.slice(0, 200));
  await k.close();
  h.check('flags: a kept profile is still there after the close', existsSync(join(kept, 'Default')) || existsSync(join(kept, 'Local State')), kept);
  try { rmSync(kept, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* left for the system's own clean-up */ }

  // The old way, to see the judge refuse it: a second --disable-features in `args`. Edge keeps only the last.
  const old = await chromium.launch({ channel: b.name === 'Edge' ? 'msedge' : undefined, headless: true, args: ['--disable-features=WebUSB', '--disable-sync', '--disable-features=msImplicitSignin'] });
  const problems = signedOutProblems(await commandLineOf(old), [...theirs, SIGN_IN_FEATURE]);
  // Why it matters, seen in a page: WebUSB was disabled by an entry that another one follows, and it is on.
  h.check('flags: an entry followed by another has no effect (WebUSB disabled first: navigator.usb is there)', (await hasUsb(old)) === true);
  await old.close();
  await site.stop();
  h.check('flags: the old way (more --disable-features entries in args) is refused', problems.some((p) => p.includes('3 --disable-features entries')) && problems.some((p) => p.includes(theirs[0])), problems.join('; '));
  h.check('flags: a command line without the sign-in feature is refused', signedOutProblems(`msedge.exe --disable-sync --disable-features=${theirs.join(',')}`).join().includes(SIGN_IN_FEATURE));
  h.check('flags: a command line without --disable-sync is refused', signedOutProblems(`msedge.exe --disable-features=${SIGN_IN_FEATURE}`).join().includes('--disable-sync'));
});

// --- edge: msedge.exe started by the kit itself, over raw CDP ---------------------------------------------------
await group('edge', async () => {
  let e = null;
  try { e = await spawnEdge({ headless: true, disableFeatures: ['Translate'] }); } catch (err) {
    if (/was not found/.test(err.message)) h.skip('edge: msedge.exe started by the kit', err.message); else h.check('edge: msedge.exe started by the kit', false, err.message);
  }
  if (e) {
    const entries = featuresIn(e.commandLine);
    console.log(`      msedge.exe's own command line has: --disable-features=${entries.map((x) => x.join(',')).join('  AND AGAIN  ')}`);
    h.check('edge: one --disable-features with msImplicitSignin, and --disable-sync', entries.length === 1 && entries[0].includes(SIGN_IN_FEATURE) && entries[0].includes('Translate') && /--disable-sync(\s|$)/.test(e.commandLine), `Edge ${e.version}`);
    h.check('edge: its profile is a new folder in the temporary folder', e.profile.startsWith(tmpdir()) && e.commandLine.includes(e.profile) && existsSync(join(e.profile, 'DevToolsActivePort')), e.profile);
    const { targetId } = await e.cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await e.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const sum = await e.cdp.send('Runtime.evaluate', { expression: '6 * 7', returnByValue: true }, sessionId);
    h.check('edge: a page answers over CDP', sum.result.value === 42, JSON.stringify(sum.result));
    await e.close();
    h.check('edge: closed by its pid, with the profile removed', !alive(e.pid) && !existsSync(e.profile), `pid ${e.pid}`);
    h.check('edge: its CDP port is free again', !(await portInUse(e.port)), `port ${e.port}`);
  }
});

// --- wait ------------------------------------------------------------------------------------------------------
await group('wait', async () => {
  let t0 = Date.now();
  const got = await waitFor('the value', () => (Date.now() - t0 > 120 ? 'here' : null), { timeout: 2000 });
  h.check('wait: waitFor returns what came, as soon as it comes', got === 'here' && Date.now() - t0 < 600, `${Date.now() - t0} ms`);
  t0 = Date.now();
  const late = await errorOf(() => waitFor('the answer 42 in the result field', () => false, { timeout: 300, saw: () => 'a field that reads "41"' }));
  const took = Date.now() - t0;
  h.check('wait: waitFor ends at its limit', late?.name === 'WaitTimeout' && took >= 300 && took < 900, `${took} ms`);
  h.check('wait: its message has what was expected, the limit and what was there', late?.message === 'waited 300 ms for the answer 42 in the result field; there was: a field that reads "41"', late?.message);
  const thrown = await errorOf(() => waitFor('the page', () => { throw new Error('page closed'); }, { timeout: 120 }));
  h.check('wait: an error of the condition is what was there', /waited 120 ms for the page; there was: the error "page closed"/.test(thrown?.message ?? ''), thrown?.message);
  const value = await errorOf(() => waitFor('three rows', () => 0, { timeout: 60 }));
  h.check('wait: without `saw`, the last value is what was there', /there was: 0$/.test(value?.message ?? ''), value?.message);
  const limit = await errorOf(() => withLimit('the slow call', new Promise(() => {}), 80));
  h.check('wait: withLimit ends a call that has no limit of its own', /no answer within 80 ms: the slow call/.test(limit?.message ?? ''), limit?.message);
  const before = { ...pauses };
  h.check('wait: settle refuses a pause without a reason', /say what must not happen/.test((await errorOf(() => settle('', 50)))?.message ?? ''));
  h.check('wait: settle refuses a pause over 5 s', /not a pause/.test((await errorOf(() => settle('nothing is drawn after Escape', 60_000)))?.message ?? ''));
  t0 = Date.now();
  await settle('nothing is drawn after Escape', 100);
  h.check('wait: settle pauses, and the pause is counted', Date.now() - t0 >= 95 && pauses.count === before.count + 1 && pauses.ms === before.ms + 100, `${Date.now() - t0} ms`);
  t0 = Date.now();
  const happened = await errorOf(() => never('a second download', () => (Date.now() - t0 > 60 ? 'report.pdf' : null), { during: 400 }));
  h.check('wait: never fails as soon as the thing happens', /a second download was not to happen, but did after \d+ ms: "report.pdf"/.test(happened?.message ?? '') && Date.now() - t0 < 300, happened?.message);
  h.check('wait: never passes when nothing happens', (await errorOf(() => never('a second download', () => null, { during: 100 }))) === null);
});

// --- count and results: small harnesses run as their own processes ------------------------------------------------
const results = join(tmp, 'results.jsonl');
function runHarness(name, body) {
  const f = file(`${name}.mjs`, `import { harness } from ${JSON.stringify(KIT)};\nconst h = harness('selfcheck-${name}', { alone: (n) => 'node demo.mjs ' + n });\n${body}\n`);
  const r = spawnSync(process.execPath, [f], { encoding: 'utf8', env: { ...process.env, HARNESS_RESULTS: results }, timeout: 60_000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
await group(want('count') ? 'count' : 'results', async () => {
  const none = runHarness('none', 'await h.exit();');
  h.check('count: a run without checks ends with exit code 1', none.code === 1 && /0 passed, 0 failed, 0 skipped/.test(none.out) && /FAILED no check ran/.test(none.out), `exit ${none.code}`);
  const skips = runHarness('skips', "h.skip('the real board', 'no board is plugged in');\nawait h.exit();");
  h.check('count: a run of skips only ends with exit code 1, the reason shown', skips.code === 1 && /skip {2}the real board {2}\(no board is plugged in\)/.test(skips.out) && /0 passed, 0 failed, 1 skipped/.test(skips.out), `exit ${skips.code}`);
  const few = runHarness('few', "h.check('a', true);\nh.check('b', true);\nawait h.exit({ expect: 3 });");
  h.check('count: fewer checks than expected ends with exit code 1', few.code === 1 && /only 2 checks ran, at least 3 expected/.test(few.out), `exit ${few.code}`);
  const enough = runHarness('enough', "h.check('a', true, '3 rows');\nh.check('b', true);\nawait h.exit({ expect: 2 });");
  h.check('count: all passed and as many as expected ends with exit code 0', enough.code === 0 && /^ok {4}a {2}3 rows$/m.test(enough.out) && /2 passed, 0 failed, 0 skipped in/.test(enough.out), `exit ${enough.code}`);
  const failed = runHarness('failed', "h.check('a', true);\nh.check('the sum', 1 + 1 === 3, 'expected 3, got 2');\nawait h.guard('the file', () => { throw new Error('no such file') });\nawait h.exit();");
  h.check('count: a failed check ends with exit code 1', failed.code === 1 && /1 passed, 2 failed, 0 skipped/.test(failed.out), `exit ${failed.code}`);
  h.check('count: a failure shows what came and how to run it alone', /^FAIL {2}the sum\n {8}expected 3, got 2\n {8}alone: node demo\.mjs the sum$/m.test(failed.out) && /FAILED the file: no such file/.test(failed.out), failed.out.split('\n').slice(0, 6).join(' | '));
  const noWhy = runHarness('nowhy', "h.skip('the real board');");
  h.check('count: a skip without a reason is refused', noWhy.code === 1 && /say why/.test(noWhy.out), `exit ${noWhy.code}`);

  if (want('results')) {
    const lines = readFileSync(results, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const l = lines.find((x) => x.tool === 'selfcheck-failed');
    const fields = ['date', 'commit', 'tool', 'passed', 'failed', 'skipped', 'seconds', 'load', 'browser'];
    h.check('results: each run added one line with its fields', lines.length === 5 && fields.every((f) => f in (l ?? {})), `${lines.length} lines; ${Object.keys(l ?? {}).join(',')}`);
    h.check('results: the line has the run\'s counts and the names that failed', l?.passed === 1 && l?.failed === 2 && l?.failedNames.join() === 'the sum,the file' && /^\d{4}-\d\d-\d\dT/.test(l?.date) && (l.load === null || (l.load >= 0 && l.load <= 1)), JSON.stringify(l));
    const runOf = (commit, failedNames, skippedNames = []) => ({ tool: 't', args: '', commit, dirty: false, date: '2026-01-01T00:00:00Z', passed: 3, failed: failedNames.length, skipped: skippedNames.length, failedNames, skippedNames });
    const g = changes([runOf('a', []), runOf('a', ['draws']), runOf('b', ['draws', 'saves']), runOf('b', ['saves'], ['draws']), runOf('b', ['saves'])]);
    h.check('results: checks that changed between runs are found, steady ones are not', g.length === 1 && g[0].rows.length === 2 && g[0].rows[0].name === 'draws' && g[0].rows[0].marks === '.FFs.' && g[0].rows[0].changed === 3 && g[0].rows[0].sameCommit === 3 && g[0].rows[1].marks === '..FFF' && g[0].rows[1].sameCommit === 0, JSON.stringify(g[0]?.rows));
    runHarness('failed', "h.check('a', true);\nh.check('the sum', true);\nh.check('the file', true);\nawait h.exit();");
    const cli = spawnSync(process.execPath, [join(ROOT, 'scripts/harness/kit/results.mjs'), 'selfcheck-failed'], { encoding: 'utf8', env: { ...process.env, HARNESS_RESULTS: results } });
    h.check('results: results.mjs prints the checks that changed', cli.status === 0 && /selfcheck-failed: 2 runs/.test(cli.stdout) && /^ {2}F\. {2}1 change.* {2}the sum$/m.test(cli.stdout) && !/selfcheck-enough/.test(cli.stdout), cli.stdout.trim().split('\n').join(' | '));
  }
});

// --- server ----------------------------------------------------------------------------------------------------
const serverFile = file('server.mjs', `import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
const child = process.argv[3] === 'child' ? spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }) : null;
if (process.argv[3] === 'broken') { console.error('cannot read my settings'); process.exit(3); }
if (process.argv[3] !== 'silent') createServer((req, res) => res.end(JSON.stringify({ pid: process.pid, child: child?.pid ?? 0 }))).listen(Number(process.argv[2]), '127.0.0.1');
else setInterval(() => {}, 1000);
`);
await group('server', async () => {
  const site = join(tmp, 'site');
  mkdirSync(join(site, 'b'), { recursive: true });
  writeFileSync(join(site, 'a.html'), 'page a');
  writeFileSync(join(site, 'b', 'index.html'), 'page b');
  writeFileSync(join(site, '404.html'), 'not here');
  writeFileSync(join(tmp, 'secret.txt'), 'outside');
  const s = await serveStatic({ dir: site, virtual: { '/made.json': '{"made":1}' } });
  const get = async (path) => { const r = await fetch(s.base + path); return `${r.status} ${await r.text()}`; };
  h.check('server: a folder is served as GitHub Pages serves it', (await get('/a')) === '200 page a' && (await get('/b')) === '200 page b' && (await get('/a.html?x=1')) === '200 page a' && (await get('/made.json')) === '200 {"made":1}', `${await get('/a')}, ${await get('/b')}`);
  h.check('server: a missing page is the 404 page, and nothing outside the folder is served', (await get('/nothing')) === '404 not here' && (await get('/%2e%2e/secret.txt')) === '404 not here' && (await get('/..%5csecret.txt')) === '404 not here', `${await get('/nothing')}; ${await get('/%2e%2e/secret.txt')}`);
  const second = await errorOf(() => serveStatic({ dir: site, port: s.port }));
  h.check('server: a port in use is refused, in plain words', second?.message.startsWith(`port ${s.port} is already in use: stop what serves it first`), second?.message ?? 'it started');
  h.check('server: the port answers while the server runs', await portInUse(s.port));
  await s.stop();
  h.check('server: the port is free after stop', !(await portInUse(s.port)), `port ${s.port}`);
  const none = await errorOf(() => serveStatic({ dir: join(tmp, 'no-such-folder') }));
  h.check('server: a folder that is not there is said so', /is missing/.test(none?.message ?? ''), none?.message);

  const port = await freePort();
  const p = await startProcess({ command: process.execPath, args: [serverFile, String(port), 'child'], port, what: 'the test server' });
  const pids = await (await fetch(p.base)).json();
  h.check('server: a server command is started and waited for', pids.pid === p.pid && alive(pids.pid) && alive(pids.child), JSON.stringify(pids));
  const again = await errorOf(() => startProcess({ command: process.execPath, args: [serverFile, String(port)], port }));
  h.check('server: a second server on its port is refused before it is started', /already in use/.test(again?.message ?? ''), again?.message ?? 'it started');
  await p.stop();
  h.check('server: stop ends the server and its child, and frees the port', !alive(pids.pid) && !alive(pids.child) && !(await portInUse(port)), `server ${alive(pids.pid) ? 'alive' : 'gone'}, child ${alive(pids.child) ? 'alive' : 'gone'}`);
  const broken = await errorOf(() => startProcess({ command: process.execPath, args: [serverFile, String(port), 'broken'], port, what: 'the test server' }));
  h.check('server: a server that ends at once fails with what it printed', /the test server ended before it answered \(exit 3\); it printed: cannot read my settings/.test(broken?.message ?? ''), broken?.message);
  const t0 = Date.now();
  const silent = await errorOf(() => startProcess({ command: process.execPath, args: [serverFile, String(port), 'silent'], port, what: 'the test server', timeout: 1500 }));
  h.check('server: a server that never answers fails at the limit and is ended', /waited 1.5 s for the test server to answer/.test(silent?.message ?? '') && Date.now() - t0 < 15_000, silent?.message);

  if (process.argv.includes('--next')) {
    const np = await freePort();
    const n = await errorOf(async () => {
      const next = await startNext({ port: np, path: '/text-case/main' });
      const ok = (await fetch(`${next.base}/text-case/main`)).ok;
      await next.stop();
      if (!ok || await portInUse(np)) throw new Error(`answered ${ok}, port in use after stop ${await portInUse(np)}`);
    });
    h.check('server: next start answers, and stop frees its port', n === null, n?.message);
  } else h.skip('server: next start answers, and stop frees its port', 'runs with --next, on a `next build` in .next');
});

// --- exits: what a harness started is ended however the harness ends ------------------------------------------------
await group('exits', async () => {
  const body = `import { startProcess } from ${JSON.stringify(KIT)};
const port = Number(process.argv[2]);
const s = await startProcess({ command: process.execPath, args: [${JSON.stringify(serverFile)}, String(port), process.argv[4] ?? 'child'], port });
console.log(JSON.stringify(await (await fetch(s.base)).json()));
if (process.argv[3] === 'exit') process.exit(0);
if (process.argv[3] === 'throw') throw new Error('on purpose');
setInterval(() => {}, 1000);
`;
  const f = file('leaves.mjs', body);
  for (const [mode, what] of [['exit', 'process.exit without stop'], ['throw', 'an uncaught error']]) {
    const port = await freePort();
    const r = spawnSync(process.execPath, [f, String(port), mode], { encoding: 'utf8', timeout: 60_000 });
    const pids = JSON.parse(r.stdout.trim().split('\n')[0] || '{}');
    const gone = await errorOf(() => waitFor('the server and its child to be gone', async () => pids.pid > 0 && !alive(pids.pid) && !alive(pids.child) && !(await portInUse(port)), { timeout: 5000, every: 100 }));
    h.check(`exits: after ${what}, the server and its child are ended`, gone === null && r.status === (mode === 'exit' ? 0 : 1), gone?.message ?? `exit ${r.status}`);
    killTree(pids.child);
  }
  // Ended from outside, as a time limit or Task Manager does: no code of the harness runs, the server ends itself.
  const port = await freePort();
  const child = spawn(process.execPath, [f, String(port), 'stay', 'alone'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const started = await errorOf(() => waitFor('the harness to start its server', () => out.includes('\n'), { timeout: 30_000 }));
  const pids = started ? {} : JSON.parse(out.split('\n')[0]);
  child.kill('SIGKILL');
  const gone = started ?? await errorOf(() => waitFor('the server to end by itself', async () => !alive(pids.pid) && !(await portInUse(port)), { timeout: 10_000, every: 200 }));
  h.check('exits: after the harness is ended from outside, its Node server ends by itself', gone === null, gone?.message ?? `pid ${pids.pid}`);
  if (pids.pid) killTree(pids.pid);
});

// --- page: pressing, and the waits that need a page, on a page of its own ------------------------------------------------------------------------------------
await group('page', async () => {
  const elsewhere = await freePort();
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>kit</title><body style="margin:0">
<button id="late" hidden disabled>Late</button> <button id="off" disabled>Off</button>
<div style="position:relative;width:120px;height:30px"><button id="covered" style="width:120px;height:30px">Covered</button><div id="lid" style="position:absolute;inset:0"></div></div>
<input id="field" value="old words"> <a id="save" download="hello.txt" href="data:text/plain,hello%20there">Save</a> <button id="boom">Boom</button>
<p id="out"></p>
<script>
  const out = document.getElementById('out'), log = (t) => { out.textContent += t + ' '; };
  const late = document.getElementById('late');
  setTimeout(() => { late.hidden = false; }, 250);
  setTimeout(() => { late.disabled = false; }, 500);
  late.addEventListener('click', (e) => log(e.isTrusted ? 'late-clicked' : 'late-scripted'));
  late.addEventListener('touchstart', () => log('late-touched'));
  let keys = 0;
  const field = document.getElementById('field');
  field.addEventListener('keydown', (e) => { if (e.isTrusted) keys++; if (e.key === 'Escape') log('escape-after-' + keys + '-keys'); });
  document.getElementById('boom').addEventListener('click', () => { new Image().src = 'http://127.0.0.1:ELSEWHERE/elsewhere.png'; throw new Error('boom on purpose'); });
</script>`;
  const s = await serveStatic({ dir: tmp, virtual: { '/page.html': html.replace('ELSEWHERE', String(elsewhere)) } });
  const b = await launch();
  const context = await b.browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const watch = watchPage(page, { base: s.base });
  await page.goto(`${s.base}/page.html`);
  const out = () => page.locator('#out').innerText();

  let t0 = Date.now();
  await click(page, '#late');
  h.check('page: click waits until the button is shown and enabled, then clicks as a person', (await out()).includes('late-clicked') && Date.now() - t0 >= 400, `${Date.now() - t0} ms: ${await out()}`);
  const off = await errorOf(() => click(page, '#off', { timeout: 400 }));
  h.check('page: a disabled button is not clicked, and the error says so', /waited 400 ms for #off to be shown and enabled, to click it; there was: the element is shown but disabled/.test(off?.message ?? ''), off?.message);
  const absent = await errorOf(() => click(page, '#nowhere', { timeout: 200 }));
  h.check('page: a button that is not there is said so', /there was: no such element/.test(absent?.message ?? ''), absent?.message);
  const covered = await errorOf(() => click(page, '#covered', { timeout: 1200 }));
  h.check('page: a covered button is not clicked, and the error names what covers it', /could not click #covered: it is covered \(.*lid.*intercepts pointer events\)/.test(covered?.message ?? ''), covered?.message);
  const forced = await errorOf(() => click(page, '#covered', { force: true }));
  h.check('page: `force` is refused', /presses what a person cannot/.test(forced?.message ?? ''), forced?.message);

  await type(page, '#field', 'new text');
  await key(page, 'Escape', { on: '#field' });
  h.check('page: type replaces what was there, key by key, and key presses on the element', (await page.locator('#field').inputValue()) === 'new text' && /escape-after-1[1-9]-keys/.test(await out()), `${await page.locator('#field').inputValue()}; ${await out()}`);

  h.check('page: waitForText finds text in a field', (await waitForText(page, /new te.t/)).includes('new text'));
  const noText = await errorOf(() => waitForText(page, '49.9 kΩ', { timeout: 300 }));
  h.check('page: waitForText says what the page read instead', /waited 300 ms for the text 49\.9 kΩ to show; there was: a page that reads ".*Late.*new text/.test(noText?.message ?? ''), noText?.message);

  const d = await waitForDownload(page, () => click(page, '#save'));
  h.check('page: waitForDownload gives the file that arrived', d.name === 'hello.txt' && d.text() === 'hello there', `${d.name}: ${d.text()}`);
  const noFile = await errorOf(() => waitForDownload(page, () => click(page, '#late'), { timeout: 300 }));
  h.check('page: waitForDownload fails when none comes', /waited 300 ms for a download; none came/.test(noFile?.message ?? ''), noFile?.message);

  const quiet = watch.problems();
  await click(page, '#boom');
  const loud = await errorOf(() => waitFor('the page error and the request elsewhere', () => watch.problems().length >= 2, { timeout: 3000 }));
  h.check('page: watchPage records a page error and a request to another origin, and nothing before', quiet.length === 0 && loud === null && watch.problems().some((p) => p === 'page error: boom on purpose') && watch.problems().some((p) => p.startsWith(`request to another origin: http://127.0.0.1:${elsewhere}/`)), `before: ${quiet.join('; ') || 'none'}; after: ${watch.problems().join('; ')}`);
  const still = await errorOf(() => never('another page error', () => watch.problems().filter((p) => p.startsWith('page error')).length > 1, { during: 200 }));
  h.check('page: never holds while the page stays quiet', still === null, still?.message);
  await context.close();

  const small = await phone(b.browser);
  const mobile = await small.newPage();
  await mobile.goto(`${s.base}/page.html`);
  const size = await mobile.evaluate(() => ({ width: innerWidth, touch: navigator.maxTouchPoints, coarse: matchMedia('(pointer: coarse)').matches }));
  await tap(mobile, '#late');
  const touched = await mobile.locator('#out').innerText();
  h.check('page: the phone is 390 px wide with touch, and tap touches', size.width === 390 && size.touch > 0 && size.coarse && touched.includes('late-touched') && touched.includes('late-clicked'), `${JSON.stringify(size)}; ${touched}`);
  await small.close();
  await b.close();
  await s.stop();
});

// --- measure: whether a page fits its screen's width, where the old form cannot fail (BL723) ----------------------
await group('measure', async () => {
  const head = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>kit</title>';
  const s = await serveStatic({ dir: tmp, virtual: {
    '/fits.html': `${head}<body style="margin:0"><p>Short words.</p><div style="overflow-x:auto;width:100%"><table style="width:900px"><tr><td>A wide table in a box that scrolls sideways</td></tr></table></div>`,
    '/dots.html': `${head}<body style="margin:0"><div style="display:flex"><div style="flex:0 0 200px">Side</div><p style="flex:1 1 auto;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Port <span>· a kind of port whose name is much longer than the room the title has on this screen</span></p></div>`,
    '/bar.html': `${head}<body style="margin:0"><p>Short words.</p><div id="bar" style="width:500px;height:20px;background:#888"></div>`,
    '/cut.html': `${head}<body style="margin:0"><div style="overflow:hidden"><button id="long" style="width:430px;height:40px">A button that is wider than the screen</button></div>`,
  } });
  const b = await launch();
  // What the old harnesses asked: true means "no sideways scroll".
  const old = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const small = await phone(b.browser);
  const page = await small.newPage();
  await page.goto(`${s.base}/fits.html`);
  let fit = await screenFit(page);
  h.check('measure: a page that fits, with a wide table in a box that scrolls, fits', fit.fits && fit.over === 0 && fit.pageWidth === 390 && fit.problems.length === 0, JSON.stringify(fit));
  await page.goto(`${s.base}/dots.html`);
  fit = await screenFit(page);
  h.check('measure: a title that the page shortens with an ellipsis is not cut off', fit.fits && fit.over === 0, JSON.stringify(fit));
  await page.goto(`${s.base}/bar.html`);
  fit = await screenFit(page);
  h.check('measure: a 500 px bar on a phone is 110 px over, though the old form finds nothing (the phone zooms out to 501 px)', (await old(page)) === true && !fit.fits && fit.over >= 110 && fit.over <= 111 && fit.zoomedOut > 390 && /the page is 50[01] px wide on a 390 px screen.*div.*reaches 500 px/.test(fit.problems.join()), `old form: ${await old(page)}; ${JSON.stringify(fit)}`);
  await page.goto(`${s.base}/cut.html`);
  fit = await screenFit(page);
  h.check('measure: a 430 px button in a box that hides its overflow is cut off by 40 px, though the old form finds nothing', (await old(page)) === true && !fit.fits && fit.over === 40 && /cut off at the right edge of a 390 px screen.*button "A button that is wider.*runs from 0 to 430 px/.test(fit.problems.join()), `old form: ${await old(page)}; ${JSON.stringify(fit)}`);
  await small.close();
  // A window that is no phone (no touch, no zoom): the same answers, and the screen can be given.
  const plain = await b.browser.newContext({ viewport: { width: 390, height: 800 } });
  const narrow = await plain.newPage();
  await narrow.goto(`${s.base}/bar.html`);
  fit = await screenFit(narrow);
  h.check('measure: the same bar in a plain 390 px window is 110 px over', !fit.fits && fit.over === 110 && fit.moved > 0, JSON.stringify(fit));
  fit = await screenFit(narrow, { screen: 320 });
  h.check('measure: against a screen of 320 px it is 180 px over', !fit.fits && fit.over === 180 && fit.width === 320, JSON.stringify(fit));
  await plain.close();
  await b.close();
  await s.stop();
});

try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left for the system's own clean-up */ }
await h.exit({ expect: only.length ? 1 : 78 });
