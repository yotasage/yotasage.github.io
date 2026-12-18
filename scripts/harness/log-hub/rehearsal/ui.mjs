// The browser feed's headless check (step N3b): node ui.mjs [--quick] [--only edge|firefox|chrome] (Chrome only when named)
// Starts one rx.mjs per run on 127.0.0.1 (Edge 47831-47844, Firefox 47860-47873, Chrome 47880-47893, debugging 47850-47852; never 8787), opens feed.html in headless Edge (and in
// headless Firefox when it is installed at its usual path) with throwaway profiles that are deleted afterwards, drives
// them over the browser's own debugging socket (CDP for Edge, WebDriver BiDi for Firefox; ../measure/m1/browsers.mjs,
// Node built-ins only), and checks per browser, all runs at once:
//   ws/page, ws/worker, post/page, post/worker: 180 s at 92 kB/s (45 s with --quick), 0 lost, duplicated, corrupt;
//   ws/worker and post/page loaded from localhost and sending to 127.0.0.1 (CORS; no preflight may reach rx);
//   the receiver killed and restarted once during ws/worker and once during post/page: the tab resumes within 10 s;
//   to2 (P4): to is a dead port, the tab switches to the second address after `fails` failed opens;
//   the daily window (ws/page, post/worker): full rate for one whole minute only, 2 B/s around it;
//   Edge only: two runs through a local TLS front (https/wss, a throwaway self-signed certificate made by openssl,
//   accepted with --ignore-certificate-errors) with `to` given without a scheme, so /feed's CSP must name wss/https;
//   every run: no token in the address, the page's state or the results file at home, no preflight at any receiver
//   process, no error on the page.
// The token goes into the page's fragment (never the query) and is never printed. Results in results/ui-<time>.json.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, EXE } from '../measure/m1/browsers.mjs';
import { makeRx, verifyDisk } from './rx-child.mjs';
import { seedOfName } from './feed-gen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : ['edge', 'firefox'];
const RUN_S = QUICK ? 45 : 180;
const RATE = 92000;
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const TD = path.join(HERE, 'results', `ui-${STAMP}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(`${new Date().toISOString().slice(11, 19)}  ${s}`);
const children = new Set();
const browsers = new Set();
const rows = [];
const notes = [];
const fronts = new Set();
const skipped = [];
let failures = 0;

async function cleanUp() {
  for (const b of [...browsers]) {
    browsers.delete(b);
    const gone = await b.quit().catch(() => false);
    if (!gone) notes.push(`${b.key}: its profile folder ${b.profile} could not be removed`);
  }
  for (const p of children) p.kill('SIGKILL');
  for (const f of fronts) {
    f.closeAllConnections();
    f.close();
  }
  fronts.clear();
}
const hardStop = setTimeout(async () => {
  console.error('ui.mjs: over 25 minutes, stopping');
  await cleanUp();
  process.exit(2);
}, 25 * 60000);
process.on('SIGINT', async () => {
  await cleanUp();
  process.exit(130);
});

// The daily window's runs (the lab run, 2026-12-18): full rate only for the next whole minute that begins at least
// 40 s from now, 2 B/s before and after it; the run lasts until 20 s after the window. HH:MM in this PC's zone, as
// the page reads its own (the browser runs here).
function windowRun() {
  const now = Date.now();
  const from = new Date(Math.ceil((now + 40000) / 60000) * 60000);
  const until = new Date(from.getTime() + 60000);
  const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return { from: hm(from), until: hm(until), light: 2, run: Math.ceil((until.getTime() + 20000 - now) / 1000), expect: Math.floor((60 * RATE) / 128) * 128 };
}

// The runs of one browser; ports from p0 (each run its own receiver), `dead` has nothing listening.
function plan(browser, p0) {
  const dead = p0 + 7;
  const win = windowRun();
  return [
    { name: 'ws/page', binding: 'ws', context: 'page', port: p0, page: '127.0.0.1' },
    { name: 'ws/worker', binding: 'ws', context: 'worker', port: p0 + 1, page: 'localhost', to: `127.0.0.1:${p0 + 1}`, killAt: Math.round(RUN_S * 0.4) },
    { name: 'post/page', binding: 'post', context: 'page', port: p0 + 2, page: 'localhost', to: `127.0.0.1:${p0 + 2}`, killAt: Math.round(RUN_S * 0.55) },
    { name: 'post/worker', binding: 'post', context: 'worker', port: p0 + 3, page: '127.0.0.1' },
    { name: 'to2 ws/worker', binding: 'ws', context: 'worker', port: p0 + 4, page: 'localhost', to: `127.0.0.1:${dead}`, to2: `localhost:${p0 + 4}`, fails: 3, run: 60, switch: true },
    { name: 'to2 post/page', binding: 'post', context: 'page', port: p0 + 5, page: 'localhost', to: `127.0.0.1:${dead}`, to2: `localhost:${p0 + 5}`, fails: 1, run: 60, switch: true },
    { name: 'window ws/page', binding: 'ws', context: 'page', port: p0 + 12, page: '127.0.0.1', ...win },
    { name: 'window post/worker', binding: 'post', context: 'worker', port: p0 + 13, page: '127.0.0.1', ...win },
    ...(browser === 'edge' && TLS
      ? [
          { name: 'https ws/worker', binding: 'ws', context: 'worker', port: p0 + 6, front: p0 + 10, page: 'localhost', to: `127.0.0.1:${p0 + 10}`, run: 60 },
          { name: 'https post/page', binding: 'post', context: 'page', port: p0 + 8, front: p0 + 11, page: 'localhost', to: `127.0.0.1:${p0 + 11}`, run: 60 },
        ]
      : []),
  ].map((r) => ({ ...r, browser, run: r.run || RUN_S }));
}

// A TLS front for the https runs: terminates TLS on `port` and hands requests and WebSocket upgrades to rx on
// `target` with X-Forwarded-Proto: https, as cloudflared and Funnel do.
function tlsFront(port, target) {
  const srv = https.createServer({ key: TLS.key, cert: TLS.cert }, (req, res) => {
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-proto': 'https' } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on('error', () => res.destroy());
    req.pipe(up);
  });
  srv.on('upgrade', (req, sock, head) => {
    const up = net.connect(target, '127.0.0.1', () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      lines.push('X-Forwarded-Proto: https');
      up.write(lines.join('\r\n') + '\r\n\r\n');
      if (head.length) up.write(head);
      sock.pipe(up);
      up.pipe(sock);
    });
    const end = () => {
      sock.destroy();
      up.destroy();
    };
    up.on('error', end);
    sock.on('error', end);
    up.on('close', end);
    sock.on('close', end);
  });
  fronts.add(srv);
  return new Promise((resolve) => srv.listen(port, '127.0.0.1', () => resolve(srv)));
}

// A throwaway self-signed certificate for localhost and 127.0.0.1 (openssl from Git for Windows), or null.
let TLS = null;
function makeCert() {
  const d = path.join(TD, 'tls');
  fs.mkdirSync(d, { recursive: true });
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-days', '2', '-keyout', path.join(d, 'key.pem'), '-out', path.join(d, 'cert.pem')], { stdio: 'ignore', timeout: 30000 });
    return { key: fs.readFileSync(path.join(d, 'key.pem')), cert: fs.readFileSync(path.join(d, 'cert.pem')) };
  } catch (e) {
    notes.push(`openssl could not make a certificate (${e.message.slice(0, 80)}): the https runs were skipped`);
    return null;
  }
}

function pageUrl(r) {
  const q = new URLSearchParams({ binding: r.binding, context: r.context, rate: String(RATE), run: String(r.run), test: '1', auto: '1' });
  if (r.to) q.set('to', r.to);
  if (r.to2) q.set('to2', r.to2);
  if (r.fails) q.set('fails', String(r.fails));
  if (r.from) for (const k of ['from', 'until', 'light']) q.set(k, String(r[k]));
  return r.front ? `https://${r.page}:${r.front}/feed?${q}` : `http://${r.page}:${r.port}/feed?${q}`;
}

// Reads a file's segments back whole (the results file: JSON lines).
function readBack(rf, seg) {
  const base = rf.path.replace(/\.000000\.(\w+)$/, '');
  const ext = rf.path.split('.').pop();
  const parts = [];
  for (let k = rf.firstSeg; k * seg < rf.held; k++) {
    const p = `${base}.${String(k).padStart(6, '0')}.${ext}`;
    if (fs.existsSync(p)) parts.push(fs.readFileSync(p));
  }
  return Buffer.concat(parts).subarray(0, rf.held).toString('utf8');
}

async function runBrowser(key, cdpPort, p0) {
  const runs = plan(key, p0);
  const dir = path.join(TD, key);
  for (const r of runs) {
    const extra = r.front ? ['--hosts', `localhost:${r.front},127.0.0.1:${r.front}`, '--origins', `https://localhost:${r.front},https://127.0.0.1:${r.front}`] : [];
    r.rx = makeRx({ name: r.name.replace(/[ /]/g, '-'), port: r.port, base: dir, children, extra });
    await r.rx.start();
    if (r.front) await tlsFront(r.front, r.port);
  }
  let br;
  try {
    br = await launch(key, key === 'firefox' ? { port: cdpPort, env: { MOZ_HEADLESS: '1' } } : { port: cdpPort, flags: ['--headless=new', '--ignore-certificate-errors'] });
  } catch (e) {
    failures++;
    notes.push(`FAIL ${key}: could not be started (${e.message}); its runs were skipped`);
    for (const r of runs) await r.rx.stop();
    return;
  }
  browsers.add(br);
  log(`${key}: ${br.version}, profile in the system temp folder`);
  const t0 = Date.now();
  // The window's minute is placed now, after the receivers and the browser have started (review: a slow start-up
  // must not let the minute begin before its tabs are open).
  const win = windowRun();
  for (const r of runs) if (r.from) Object.assign(r, win);
  for (const r of runs) {
    const token = fs.readFileSync(r.rx.tokenFile, 'utf8').trim();
    r.token = token; // compared below, never printed
    r.target = await br.open(`${pageUrl(r)}#token=${encodeURIComponent(token)}`);
    r.openedAt = Date.now();
    log(`${key} ${r.name}: opened ${pageUrl(r)}`);
  }
  // The kills: SIGKILL, then the same receiver (same folder and port) started again at once.
  const kills = runs
    .filter((r) => r.killAt)
    .map(async (r) => {
      await sleep(Math.max(0, r.openedAt + r.killAt * 1000 - Date.now()));
      const k = Date.now();
      await r.rx.kill();
      await r.rx.start();
      r.restartMs = Date.now() - k;
      log(`${key} ${r.name}: receiver killed and listening again after ${r.restartMs} ms`);
    });
  // Wait for every page's end: run time plus the drain, at most 150 s past the longest run.
  const limit = t0 + (Math.max(RUN_S, ...runs.map((r) => r.run)) + 150) * 1000;
  let left = runs;
  while (left.length && Date.now() < limit) {
    await sleep(5000);
    for (const r of left) {
      try {
        const st = await br.ev(r.target, `({ done: !!window.feedState.done, error: window.feedState.error })`, false, 10000);
        if (st.done || st.error) r.ended = true;
      } catch (e) {
        r.evalError = e.message;
      }
    }
    left = runs.filter((r) => !r.ended);
  }
  await Promise.all(kills);
  for (const f of fronts) {
    f.closeAllConnections();
    f.close();
  }
  fronts.clear();
  for (const r of runs) {
    try {
      r.S = await br.ev(r.target, 'window.feedState', false, 15000);
      r.vis = await br.ev(r.target, 'document.visibilityState', false, 5000);
      r.startAgain = await br.ev(r.target, `!document.getElementById('bStart').disabled`, false, 5000); // O3: no reload needed
      r.stateText = await br.ev(r.target, `document.getElementById('state').textContent`, false, 5000);
      r.where = await br.ev(r.target, `({ hash: location.hash, href: location.href, nav: (performance.getEntriesByType('navigation')[0] || {}).name || '' })`, false, 5000);
    } catch (e) {
      r.evalError = e.message;
    }
    await check(r);
    await r.rx.stop();
  }
  browsers.delete(br);
  const gone = await br.quit();
  if (!gone) notes.push(`${key}: its profile folder could not be removed`);
  log(`${key}: browser closed, profile ${gone ? 'removed' : 'NOT removed'}`);
}

async function check(r) {
  const fails = [];
  const S = r.S || {};
  const d = S.done;
  const row = { browser: r.browser, run: r.name, from: `${r.page}->${r.to2 ? 'to2' : r.to ? r.to.split(':')[0] : 'self'}`, bytes: 0, lost: null, dup: null, corrupt: null };
  if (!d) {
    fails.push(`did not end (${S.error || r.evalError || 'no result'})`);
    row.verdict = 'FAIL';
    row.why = fails.join('; ');
    rows.push(row);
    failures++;
    log(`FAIL ${r.browser} ${r.name}: ${row.why}`);
    return;
  }
  const rep = d.report;
  if (r.startAgain !== true) fails.push('Start not enabled again after the run');
  const s = await r.rx.summary();
  const [feed, res] = rep.files;
  const rf = s.files.find((x) => x.id === feed.id);
  const rr = s.files.find((x) => x.id === res.id);
  let lost = 0;
  let dup = 0;
  let corrupt = 0;
  if (!rf) lost += feed.size;
  else {
    if (rf.held < feed.size) lost += feed.size - rf.held;
    if (rf.held > feed.size) dup += rf.held - feed.size;
    const v = verifyDisk(rf, s.segment, seedOfName(feed.name));
    corrupt += v.wrong;
    dup += v.extra;
    lost += v.missing;
  }
  corrupt += r.rx.events.filter((e) => e.ev === 'corrupt').reduce((a, e) => a + e.bad, 0);
  dup += r.rx.events.filter((e) => e.ev === 'close' && /^DATA at/.test(e.why || '')).length;
  lost += rep.lost;
  // The results file: every record arrived, the last one is the final one.
  let recs = [];
  let recText = '';
  if (rr && rr.held === res.size) {
    try {
      recText = readBack(rr, s.segment);
      recs = recText.trim().split('\n').map((l) => JSON.parse(l));
    } catch (e) {
      fails.push('results file unreadable: ' + e.message);
    }
  } else fails.push(`results file ${rr ? rr.held : 'missing'} of ${res.size} B at the receiver`);
  const periods = recs.filter((x) => x.kind === 'period').length;
  const expectBytes = r.expect ?? Math.floor((r.run * RATE) / 128) * 128;
  const resumes = rep.resumes.map((x) => x.downMs);
  // EVENTs counted from rx's lines over all its processes (a restart begins its counts again).
  const events = {};
  for (const e of r.rx.events) if (e.ev === 'event') events[e.type] = (events[e.type] || 0) + 1;
  Object.assign(row, {
    bytes: feed.size,
    lost,
    dup,
    corrupt,
    drops: rep.drops,
    resumeMs: resumes.join(' ') || '-',
    restartMs: r.restartMs ?? null,
    resent: rep.resent,
    catchup: rep.catchups.map((c) => c.rate).join(' ') || '-',
    ackP50: rep.ackInterval.p50,
    ackP99: rep.ackInterval.p99,
    ackMax: rep.ackInterval.max,
    latP50: rep.latency.p50,
    latP99: rep.latency.p99,
    records: `${periods}+${recs.some((x) => x.kind === 'final') ? 'final' : 'NO final'}`,
    health: events.health || 0,
    latOldP50: rep.latencyOldest ? rep.latencyOldest.p50 : null,
    switches: d.switches.length,
    lock: S.lock,
    vis: r.vis,
    regenerated: d.regenerated,
    unverified: s.counts.unverified,
  });
  if (rep.stopReason !== 'stopped') fails.push(`ended "${rep.stopReason}"`);
  if (lost || dup || corrupt) fails.push(`lost ${lost}, dup ${dup}, corrupt ${corrupt}`);
  if (feed.size < expectBytes * 0.98) fails.push(`${feed.size} B carried, ${expectBytes} expected`);
  // The window: the full rate only inside its minute (a page that ignored it, or read another zone, carries about
  // twice as much, or almost nothing).
  if (r.from && !(S.cfg && S.cfg.win)) fails.push('the page ran without its window');
  if (r.from && !String(r.stateText || '').includes('Ended')) fails.push(`state box: ${String(r.stateText).slice(0, 80)}`);
  if (r.expect && feed.size > expectBytes * 1.03) fails.push(`${feed.size} B carried, at most ${Math.round(expectBytes * 1.03)} expected with the window`);
  if (!recs.some((x) => x.kind === 'final')) fails.push('no final record in the results file');
  if (periods !== Math.ceil(r.run / 60) - 1) fails.push(`${periods} period records for ${r.run} s (the final one covers the last minute)`);
  if ((events.health || 0) < recs.length) fails.push(`${events.health || 0} EVENT health for ${recs.length} records`);
  if ((events.closed || 0) < 2) fails.push(`${events.closed || 0} EVENT closed`);
  if (s.sessions.some((x) => x.id === rep.session)) fails.push('session still at home after BYE stop');
  // Preflights from rx's lines over all its processes (a preflight before a kill must not hide behind the restart).
  const preflights = r.rx.events.filter((e) => e.ev === 'preflight').length;
  row.preflights = preflights;
  if (preflights !== 0 || s.counts.preflights !== 0) fails.push(`${preflights} preflight(s) reached rx`);
  // The token: not in the address, the page's state or the results file at home.
  const tok = r.token;
  if (!r.where) fails.push('page address not read');
  else {
    if (r.where.hash !== '' || r.where.href.includes(tok) || r.where.href.includes('token')) fails.push('the token is still in the address');
    if (r.where.nav.includes(tok)) row.navHasToken = true; // the browser's navigation entry keeps the first address (known)
  }
  if (JSON.stringify(S).includes(tok)) fails.push("the token is in the page's state");
  if (recText.includes(tok)) fails.push('the token is in the results file');
  if (S.error) fails.push(`page error: ${S.error}`);
  // Only the results file is not a feed. After a restart rx counts again from zero, so then at most its size.
  if (r.killAt ? s.counts.unverified > res.size : s.counts.unverified !== res.size) fails.push(`${s.counts.unverified} B unverifiable (the results file is ${res.size} B)`);
  if (S.lock !== 'held' && S.lock !== 'released') fails.push(`Web Lock ${S.lock}`);
  if (r.killAt) {
    if (!resumes.length) fails.push('no resume after the kill');
    else if (Math.max(...resumes) > 10000) fails.push(`resumed after ${Math.max(...resumes)} ms`);
  }
  if (r.switch) {
    const failed0 = (d.drops || []).filter((x) => x.route === 0 && ['open-wait', 'hs', 'hello'].includes(x.phase)).length;
    row.failedOpens = failed0;
    if (!d.switches.length) fails.push('never switched to the second address');
    else if (failed0 !== r.fails) fails.push(`${failed0} failed opens on the first address before the switch, ${r.fails} expected`);
  } else if (d.switches.length) fails.push(`${d.switches.length} unexpected switches`);
  row.verdict = fails.length ? 'FAIL' : 'PASS';
  row.why = fails.join('; ');
  row.recordsAtHome = recs;
  if (fails.length) failures++;
  rows.push(row);
  log(`${row.verdict} ${r.browser} ${r.name}: ${feed.size} B, lost ${lost}, dup ${dup}, corrupt ${corrupt}, drops ${rep.drops}, resumes [${resumes}] ms${row.why ? ' -- ' + row.why : ''}`);
}

async function main() {
  fs.mkdirSync(TD, { recursive: true });
  const started = Date.now();
  TLS = makeCert();
  if (ONLY.includes('edge')) await runBrowser('edge', 47850, 47831);
  // Chrome only when asked (--only chrome): the lab run's second browser (D100); the same CDP driver as Edge.
  if (ONLY.includes('chrome')) {
    if (fs.existsSync(EXE.chrome)) await runBrowser('chrome', 47852, 47880);
    else notes.push('Chrome is not installed at its usual path: its runs were skipped');
  }
  if (ONLY.includes('firefox')) {
    if (fs.existsSync(EXE.firefox)) await runBrowser('firefox', 47851, 47860);
    else {
      notes.push(`SKIPPED Firefox: not at ${EXE.firefox}`);
      skipped.push('firefox');
    }
  }
  const cols = ['browser', 'run', 'from', 'bytes', 'lost', 'dup', 'corrupt', 'drops', 'resumeMs', 'restartMs', 'resent', 'catchup', 'ackP50', 'ackP99', 'latP50', 'latP99', 'latOldP50', 'records', 'health', 'preflights', 'switches', 'lock', 'vis', 'verdict'];
  const w = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '').length)));
  console.log('\n' + cols.map((c, i) => c.padEnd(w[i])).join('  '));
  for (const r of rows) console.log(cols.map((c, i) => String(r[c] ?? '').padEnd(w[i])).join('  '));
  for (const r of rows) if (r.why) console.log(`  ${r.browser} ${r.run}: ${r.why}`);
  for (const n of notes) console.log('note: ' + n);
  const out = path.join(HERE, 'results', `ui-${STAMP}.json`);
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), quick: QUICK, runS: RUN_S, rate: RATE, minutes: +((Date.now() - started) / 60000).toFixed(1), rows, notes, skipped }, null, 1));
  // The receivers' folders hold only synthetic data: removed, the summaries kept above.
  fs.rmSync(TD, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  if (rows.some((r) => r.navHasToken)) console.log("note: the browser's navigation timing entry still holds the first address with its #token= (removed from the address bar and history state); the fragment is for headless runs with throwaway profiles only");
  console.log(`\n${failures ? failures + ' FAILED' : 'all PASS'}${skipped.length ? ' (skipped: ' + skipped.join(', ') + ')' : ''} in ${((Date.now() - started) / 60000).toFixed(1)} min; ${out}`);
}

main()
  .catch((e) => {
    failures++;
    console.error(e);
  })
  .finally(async () => {
    await cleanUp();
    clearTimeout(hardStop);
    process.exitCode = failures ? 1 : 0;
  });
