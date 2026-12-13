// Checks of the page in headless Edge: node scripts/harness/log-hub/reach/ui.mjs   (about one minute)
// Needs playwright-core from the Smith chart harness's node_modules (nothing is installed here) and Edge.
// Starts server.mjs on the first free port of 8790-8799 with a 1 s ping, opens the page in test mode
// ("?test=60": 20 s of test, 15 s hidden, a POST every second) and deletes the files it made in results/.
//
// Headless Edge never hides or freezes a page (tried: another tab in front, a minimised window,
// Page.setWebLifecycleState). So two tabs here are REAL runs (their timed criteria stay "not yet"), and two more
// run with an EMULATED visibility (document.visibilityState overridden, the events dispatched by hand): those
// check the page's and the worker's own code from the event on, not what a browser does to a hidden tab.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS = path.join(HERE, 'results');
const PLAYWRIGHT = path.resolve(HERE, '../../smith/node_modules/playwright-core/index.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IDS = ['sockets', 'pong', 'workerTimer', 'pageTimer', 'posts', 'freeze'];

let child = null;
let browser = null;
let out = '';
const made = [];
let failed = 0;
let count = 0;

function check(name, ok, detail = '') {
  count++;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

async function cleanUp() {
  if (browser) await browser.close().catch(() => {});
  if (child && child.exitCode === null) child.kill();
  for (const f of made) {
    try {
      fs.unlinkSync(path.join(RESULTS, f));
    } catch {
      /* already gone */
    }
  }
}

const hardStop = setTimeout(async () => {
  console.log('FAIL  time limit of 150 s reached');
  await cleanUp();
  process.exit(1);
}, 150000);

function startOn(port) {
  return new Promise((resolve) => {
    out = '';
    const c = spawn(process.execPath, [path.join(HERE, 'server.mjs'), String(port)], {
      env: { ...process.env, REACH_PING_MS: '1000', REACH_STDIN_STOP: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 10000);
    c.stdout.on('data', (d) => {
      out += d;
      if (/server started on/.test(out)) finish(c);
    });
    c.stderr.on('data', (d) => {
      out += d;
    });
    c.on('exit', () => finish(null));
  });
}

// Waits until fn() is truthy, at most ms.
async function until(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await sleep(250);
  }
}

const verdicts = (p) => p.evaluate((ids) => Object.fromEntries(ids.map((id) => [id, document.getElementById('v-' + id).cells[1].textContent])), IDS);
const text = (p, sel) => p.textContent(sel);
const emulate = (p, state) =>
  p.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

async function main() {
  const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
  let port = 8790;
  for (; port <= 8799 && !child; port++) child = await startOn(port);
  port--;
  check('server starts', !!child, 'port ' + port);
  if (!child) return;
  const base = `http://127.0.0.1:${port}/`;
  const token = /Test token\s+: (\S+)/.exec(out)[1];
  const plain = token.replace(/-/g, '');
  made.push(/Log file\s+: (\S+)/.exec(out)[1]);

  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext();
  const errors = [];
  async function open(url) {
    const p = await ctx.newPage();
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    p.on('pageerror', (e) => errors.push('page error: ' + e.message));
    await p.goto(url);
    return p;
  }
  async function send(p) {
    await p.fill('#tok', token);
    await p.click('#bSend');
    const said = await until(async () => /Saved on the PC as (\S+)/.exec(await text(p, '#sendstate')), 8000);
    if (!said) return null;
    made.push(said[1]);
    return JSON.parse(fs.readFileSync(path.join(RESULTS, said[1]), 'utf8'));
  }

  // ---- the page as the owner opens it: no test mode, the list before any test, the quick tests
  const e = await open(base);
  check('real address: no TEST MODE banner', (await e.isHidden('#testmode')) && !(await e.title()).includes('TEST'));
  check('the lock box is ticked, with its label', (await e.isChecked('#cLock')) && (await text(e, 'label[for=cLock]')).trim() === 'Hold a Web Lock (as the Log hub will)');
  const before = await verdicts(e);
  check('six criteria are shown before any test', (await e.locator('tr[id^=v-]').count()) === 6 && before.pageTimer === 'info' && IDS.every((id) => id === 'pageTimer' || before[id] === 'not yet'), JSON.stringify(before));
  await e.fill('#tok', token.toLowerCase());
  await e.click('#bQuick');
  const finished = await until(async () => (await text(e, '#log')).includes('Quick tests finished.'), 60000);
  const rows = await e.$$eval('#rows tr', (trs) => trs.map((tr) => [tr.cells[0].textContent, tr.cells[1].textContent, tr.cells[2].textContent.split('\n')[0]]));
  const bad = rows.filter((r) => r[1] !== 'OK' && r[1] !== 'note');
  check('quick tests: every row OK or note', !!finished && rows.length >= 15 && !bad.length, `${rows.filter((r) => r[1] === 'OK').length} OK, ${rows.filter((r) => r[1] === 'note').length} note of ${rows.length}` + (bad.length ? '; not OK: ' + JSON.stringify(bad) : ''));

  const pure = await e.evaluate(() => {
    const h = window.reachPure.hiddenMsOf;
    const v = (ms, detail) => ({ ms, type: 'visibility', detail });
    const S = {
      upMs: 1300000, hiddenMs: 1000000, needMs: 1200000, needHiddenMs: 900000, postMs: 60000, workerGapMs: 5000, mainState: 'open', workerState: 'open',
      pong: { at: '2026-01-01T00:00:00.000Z', sockets: [{ role: 'main', pass: true, open: true, maxPongGapMs: 20000, limitMs: 60000 }, { role: 'worker', pass: true, open: true, maxPongGapMs: 20000, limitMs: 60000 }] },
      pongAgeMs: 1000, workerMaxGap: 1010, workerSilentMs: 500, mainMaxGap: 61000, posts: [{ hidden: true, ok: true, ms: 5 }],
      lock: { asked: true, supported: true, granted: true, held: true, error: null }, freezes: 0, freezesHeld: 0, stopped: false,
    };
    const j = (over) => { const r = window.reachPure.judge({ ...S, ...over }); return r.overall.verdict + ':' + r.items.map((i) => i.verdict[0]).join(''); };
    return {
      hidden: [h([], 1000, true, 9000), h([v(6000, 'visible'), v(9000, 'hidden')], 1000, true, 11000), h([v(3000, 'hidden'), v(7000, 'visible')], 1000, false, 11000), h([v(3000, 'hidden'), v(4000, 'hidden'), { ms: 5000, type: 'freeze' }], 1000, false, 6000), h([], 1000, false, 9000)],
      judge: [j({}), j({ hiddenMs: 800000 }), j({ workerMaxGap: 5000 }), j({ posts: [{ hidden: true, ok: false, error: 'x' }] }), j({ freezes: 1, freezesHeld: 1 }), j({ lock: { asked: false }, freezes: 2 }), j({ workerState: 'closed' }), j({ pong: { at: S.pong.at, sockets: [S.pong.sockets[0], { ...S.pong.sockets[1], pass: false }] } }), j({ pong: null }), j({ lock: { asked: true, supported: false } })],
    };
  });
  check('hidden time is summed right from made-up events', JSON.stringify(pure.hidden) === '[8000,7000,4000,3000,0]', JSON.stringify(pure.hidden));
  const want = ['PASS:PPPiPP', 'not yet:nnninn', 'FAIL:PPFiPP', 'FAIL:PPPiFP', 'FAIL:PPPiPF', 'PASS:PPPiPi', 'FAIL:FPPiPP', 'FAIL:PFPiPP', 'not yet:PnPiPP', 'FAIL:PPPiPF'];
  check('the judge gives the expected verdicts for ten made-up states', JSON.stringify(pure.judge) === JSON.stringify(want), JSON.stringify(pure.judge));
  await e.close();

  // ---- the long test: A and B are real runs (lock on, lock off); C and D get an emulated visibility
  const [a, b, c, d] = [await open(base + '?test=60'), await open(base + '?test=60'), await open(base + '?test=60'), await open(base + '?test=60')];
  check('test address: TEST MODE banner and title', (await a.isVisible('#testmode')) && (await text(a, '#testmode')).startsWith('TEST MODE') && (await a.title()).startsWith('TEST MODE'));
  for (const p of [b, d]) await p.uncheck('#cLock');
  for (const p of [a, b, c, d]) {
    await p.fill('#tok', token);
    await p.click('#bLong');
  }
  await sleep(2000);
  await c.fill('#notes', 'ui.mjs: visibility and freeze were emulated in this tab');
  await emulate(c, 'hidden');
  await emulate(d, 'hidden');
  await until(async () => /: (\d{2,}|[3-9]) sent/.test(await text(a, "#postline")) && /: (\d{2,}|[3-9]) sent/.test(await text(b, "#postline")), 15000);
  const [lockA, lockB] = [await text(a, '#lockline'), await text(b, '#lockline')];
  check('tab A holds the lock, tab B did not ask', /held since \d\d:\d\d:\d\d UTC \(granted after \d+ ms, name reach-long-\w{6}\)/.test(lockA) && lockB.includes('not asked for'), lockA + ' | ' + lockB);
  check('the lock box is disabled while the test runs', await a.isDisabled('#cLock'));
  const postA = await text(a, '#postline');
  check('tab A shows the POSTs with latencies', /\d+ sent, 0 failed; 0 sent while hidden, 0 of those failed; latency min [\d.]+ \/ median [\d.]+ \/ max [\d.]+ ms/.test(postA), postA);
  const pongA = await a.$eval('#v-pong', (tr) => tr.cells[2].textContent);
  check('tab A shows the server\'s Pong gaps', /page [\d.]+ s, worker [\d.]+ s; limit 3\.0 s/.test(pongA), pongA);

  const passed = await until(async () => (await text(c, '#overall')).includes('Overall: PASS'), 30000);
  const [vc, vd] = [await verdicts(c), await verdicts(d)];
  check('emulated hidden, lock: every criterion goes from "not yet" to PASS', !!passed && IDS.every((id) => vc[id] === (id === 'pageTimer' ? 'info' : 'PASS')), JSON.stringify(vc) + ' ' + (await text(c, '#longbox')));
  check('emulated hidden, no lock: PASS with the freeze row as info', vd.freeze === 'info' && IDS.every((id) => ['pageTimer', 'freeze'].includes(id) || vd[id] === 'PASS') && (await text(d, '#overall')).includes('Overall: PASS'), JSON.stringify(vd));
  for (const p of [c, d]) await p.evaluate(() => document.dispatchEvent(new Event('freeze')));
  await sleep(1300);
  const freezeC = await c.$eval('#v-freeze', (tr) => tr.cells[1].textContent + ': ' + tr.cells[2].textContent);
  const freezeD = await d.$eval('#v-freeze', (tr) => tr.cells[1].textContent + ': ' + tr.cells[2].textContent);
  check('a freeze event while the lock is held fails criterion 6 and the tab', freezeC === 'FAIL: 1 freeze event while the lock was held' && (await text(c, '#overall')).includes('Overall: FAIL'), freezeC);
  check('a freeze event without a lock is information', freezeD === 'info: 1 freeze event without a lock: the expected finding' && (await text(d, '#overall')).includes('Overall: PASS'), freezeD);
  await emulate(c, 'visible');

  const va = await verdicts(a);
  check('real tab, never hidden: timed criteria stay "not yet", no FAIL', IDS.every((id) => va[id] === (id === 'pageTimer' ? 'info' : 'not yet')) && (await text(a, '#overall')).includes('hidden 0 s of 15 s'), JSON.stringify(va));

  // ---- results on the PC
  const [ja, jb, jc] = [await send(a), await send(b), await send(c)];
  check('three results files were saved', !!ja && !!jb && !!jc, made.slice(1).join(', '));
  if (ja && jb && jc) {
    check('results: tab ids, test mode, version', ja.version === 2 && ja.testMode.scale === 60 && new Set([ja.tab, jb.tab, jc.tab]).size === 3, [ja.tab, jb.tab, jc.tab].join(' '));
    const la = ja.long.lock;
    const lb = jb.long.lock;
    check('results: the lock record', la.asked && la.supported && la.granted && la.held && !!la.grantedAt && la.grantedAfterMs >= 0 && !la.error && !lb.asked && !lb.granted && !lb.held, JSON.stringify(la));
    const okPost = (p) => p.ok && p.status === 200 && Number.isFinite(p.ms) && typeof p.t === 'string' && typeof p.hidden === 'boolean';
    check('results: every POST with time, latency and hidden flag', ja.long.posts.length >= 5 && ja.long.posts.every(okPost) && ja.long.posts.every((p) => !p.hidden) && ja.long.postSummary.sent === ja.long.posts.length, `${ja.long.posts.length} POSTs, latency ${JSON.stringify(ja.long.postSummary.latencyMs)}`);
    check('results: six verdicts and an overall line', ja.long.verdicts.items.length === 6 && ja.long.verdicts.overall.verdict === 'not yet' && jc.long.verdicts.overall.verdict === 'FAIL' && jc.long.verdicts.items[5].verdict === 'FAIL');
    check('results: the events', ['long-start', 'lock-granted', 'main-socket-open', 'worker-socket-open'].every((t) => ja.events.some((ev) => ev.type === t)) && jc.events.some((ev) => ev.type === 'freeze'));
    const life = jc.long.life;
    const hid = life.find((x) => x.type === 'visibility' && x.detail === 'hidden');
    const shown = life.find((x) => x.type === 'visibility' && x.detail === 'visible');
    const frz = life.find((x) => x.type === 'freeze');
    check('results (emulated tab): hidden time equals the span between its two visibility events', !!hid && !!shown && jc.long.hiddenMs === shown.ms - hid.ms && jc.long.hiddenMs >= 15000 && !jc.long.startedHidden, `${jc.long.hiddenMs} ms of ${jc.long.uptimeMs} ms`);
    check('results (emulated tab): the freeze is linked to the held lock', !!frz && frz.detail.lockHeld === true && typeof frz.t === 'string' && jc.long.freezes === 1 && jc.long.freezesHeld === 1);
    const hp = jc.long.posts.filter((p) => p.hidden);
    check('results (emulated tab): the worker stamped POSTs as hidden', hp.length >= 10 && hp.every(okPost) && jc.long.postSummary.sentHidden === hp.length && jc.long.posts.some((p) => !p.hidden), `${hp.length} of ${jc.long.posts.length}`);
    check('real tabs record no hidden time and no freeze', ja.long.hiddenMs === 0 && jb.long.hiddenMs === 0 && ja.long.freezes === 0 && ja.long.life.length === 0);
  }
  check('no console errors on any page', errors.length === 0, errors.slice(0, 3).join(' | '));

  // ---- a real failure: the server goes away under the running test
  const exited = new Promise((r) => child.on('exit', r));
  child.stdin.write('stop\n');
  const code = await Promise.race([exited, sleep(5000).then(() => 'timeout')]);
  const failedA = await until(async () => (await verdicts(a)).sockets === 'FAIL', 8000);
  check('server stopped: criterion 1 goes to FAIL in the real tab', code === 0 && !!failedA && (await text(a, '#overall')).includes('Overall: FAIL'), await a.$eval('#v-sockets', (tr) => tr.cells[2].textContent));
  const line = (tab, lock) => new RegExp(`TAB ${tab} lock=${lock}: main PASS \\(.*\\), worker PASS \\(.*\\); \\d+ worker POSTs \\((\\d+) while hidden\\); results received 1 time\\(s\\); Pong gaps of the long test: PASS \\[TEST MODE /60\\]`).exec(out);
  const [ta, tb, tc] = [ja && line(ja.tab, 'yes'), jb && line(jb.tab, 'no'), jc && line(jc.tab, 'yes')];
  check('the server\'s stop summary has one line per tab, lock yes and no', !!ta && !!tb && !!tc && ta[1] === '0' && Number(tc[1]) >= 10, (out.match(/TAB .*/g) || []).length + ' tab lines');
  check('the server summarised eight sockets, all PASS', (out.match(/SUMMARY ws#\d+ tab=\w{6} role=(main|worker) lock=(yes|no) .*: PASS \[TEST MODE \/60\]/g) || []).length === 8 && !/SUMMARY.*FAIL/.test(out));
  const holds = (t) => t.toUpperCase().replace(/-/g, '').includes(plain);
  check('the token is in no file of this run', made.every((f) => !holds(fs.readFileSync(path.join(RESULTS, f), 'utf8'))), made.length + ' files');
}

try {
  await main();
} catch (e) {
  check('no unexpected error', false, e && e.stack ? e.stack : String(e));
}
clearTimeout(hardStop);
await cleanUp();
console.log(`\n${count - failed} of ${count} checks passed.`);
process.exit(failed ? 1 : 0);
