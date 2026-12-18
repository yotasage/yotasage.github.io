// The public run (step N3c, D93): rx.mjs on port 8787 behind both routes (the named Cloudflare tunnel's
// reachtest.yotasage.com, run by the owner's own cloudflared, never touched here, and Tailscale Funnel, switched on
// for the run and off at its end), fed by a headless Edge on this PC with a throwaway profile. Outages during the run:
// the receiver killed for 60 s and started again on the same state (twice), Funnel off for 60 s (once).
//
//   node public.mjs [--minutes 70] [--quick] [--plan n4]
//
// --plan n4 (step N4, P3's faults over Funnel; 40 minutes by default): the receiver killed for 60 s at 6 min and
// started armed with --crash-at durable:150 ("stored, answer lost": it kills itself after a flush, before the ACKs),
// down 30 s after that; Funnel off for 60 s at 17 min; the receiver stopped (stdin "stop") for 3 min at 27 min.
// Each outage marks its cut and the path's return; summary.json gives each tab's resume after each return.
//
// A file results/public.stop ends the run early (cleanly). Results in results/public-<time>/ (git-ignored): the token
// file (never printed), the receiver's data and lines, timeline.jsonl, status.jsonl (each tab every minute),
// summary.json. Funnel is checked off at the end; a loud warning when it is not.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../measure/m1/browsers.mjs';
import { makeRx, verifyDisk } from './rx-child.mjs';
import { seedOfName } from './feed-gen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const PLAN = args.includes('--plan') ? args[args.indexOf('--plan') + 1] : 'n3c';
const MIN = Number(args.includes('--minutes') ? args[args.indexOf('--minutes') + 1] : QUICK ? 4 : PLAN === 'n4' ? 40 : 70);
const RUN_S = Math.round(MIN * 60);
const PORT = 8787;
const CDP = 47870;
const RATE = 92000;
const NAMED = 'reachtest.yotasage.com';
const TAILSCALE = process.env.REACH_TAILSCALE || 'C:\\Program Files\\Tailscale\\tailscale.exe';
const STAMP = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const TD = path.join(HERE, 'results', `public-${STAMP}`);
const STOPFILE = path.join(HERE, 'results', 'public.stop');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(TD, { recursive: true });
const log = (s) => console.log(`${new Date().toISOString().slice(11, 19)}  ${s}`);
const mark = (ev, extra = {}) => {
  const e = { t: new Date().toISOString(), ms: Date.now(), ev, ...extra };
  try {
    fs.appendFileSync(path.join(TD, 'timeline.jsonl'), JSON.stringify(e) + '\n');
  } catch { /* a full or locked disk must not stop the clean-up */ }
  log(`${ev} ${JSON.stringify(extra)}`);
};

// Every tailscale call is a child of its own: the clean-up kills those in flight (an orphaned `funnel --bg` could
// switch Funnel on again after the clean-up found it off) before it switches Funnel off.
// Each child is kept with a promise of its exit, so the clean-up can wait for them all to be gone.
const tsChildren = new Map();
function run(file, a, ms = 30000) {
  return new Promise((resolve) => {
    const p = execFile(file, a, { timeout: ms, windowsHide: true }, (error, stdout, stderr) => {
      resolve({ ok: !error, text: String(stdout) + String(stderr), error });
    });
    tsChildren.set(p, new Promise((r) => p.once('exit', r).once('error', r)).then(() => tsChildren.delete(p)));
  });
}

// ---------------------------------------------------------------- Funnel (from reach/live.mjs)
async function funnelStatus(port) {
  const r = await run(TAILSCALE, ['funnel', 'status'], 15000);
  if (r.error && r.error.code === 'ENOENT') return { known: true, missing: true, on: false, text: 'Tailscale not installed' };
  const text = r.text.trim();
  if (!r.ok) return { known: false, on: false, text: 'status not readable' };
  const on = new RegExp(`(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}(?!\\d)`).test(text);
  return { known: true, on, funnel: on && /funnel on/i.test(text), noConfig: /No serve config/i.test(text), text };
}
const confirmedOff = (st) => st.known && !st.on;
async function funnelOff(port) {
  let st;
  for (let i = 0; i < 3; i++) {
    await run(TAILSCALE, ['funnel', '--https=443', 'off'], 20000);
    await run(TAILSCALE, ['serve', '--https=443', 'off'], 20000);
    st = await funnelStatus(port);
    if (confirmedOff(st)) break;
    await sleep(2000);
  }
  return st;
}
// Never switches Funnel on once the clean-up has begun (review-N4-gemini.md #2): it checks before the call, and the
// clean-up kills and awaits every tailscale child before its own switch-off, so a call already running cannot win.
async function funnelOn(port) {
  if (cleaning) throw new Error('cleaning up: Funnel stays off');
  const r = await run(TAILSCALE, ['funnel', '--bg', String(port)], 30000);
  const st = await funnelStatus(port);
  return { ok: r.ok && st.funnel, st };
}
async function funnelName() {
  const r = await run(TAILSCALE, ['status', '--json'], 15000);
  return JSON.parse(r.text.slice(r.text.indexOf('{'))).Self.DNSName.replace(/\.$/, '');
}

// GET https://<host>/ping from this PC, the name looked up at 1.1.1.1 over HTTPS (as live.mjs does).
async function ping(host) {
  const t = Date.now();
  try {
    const dns = await (await fetch(`https://1.1.1.1/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) })).json();
    const ip = ((dns.Answer || []).find((a) => a.type === 1) || {}).data;
    if (!ip) return { ok: false, why: 'no A record' };
    return await new Promise((resolve) => {
      const req = https.get({ host, port: 443, path: '/ping', servername: host, timeout: 8000, agent: false, lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => resolve({ ok: res.statusCode === 200 && body === 'ok', status: res.statusCode, ms: Date.now() - t }));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', (e) => resolve({ ok: false, why: e.message, ms: Date.now() - t }));
    });
  } catch (e) {
    return { ok: false, why: e.message };
  }
}
async function pingUntil(host, ms) {
  const end = Date.now() + ms;
  let p;
  while (Date.now() < end) {
    p = await ping(host);
    if (p.ok) return p;
    await sleep(2000);
  }
  return p;
}

// ---------------------------------------------------------------- state and clean-up
const children = new Set();
let br = null;
let rx = null;
let funnelTouched = false;
let cleaning = null;
async function cleanUp(why) {
  if (cleaning) return cleaning;
  cleaning = (async () => {
    mark('cleanup', { why });
    await killTailscaleChildren();
    if (rx) await rx.stop().catch(() => {});
    for (const p of children) try { p.kill('SIGKILL'); } catch { /* gone */ }
    let profileGone = null;
    if (br) profileGone = await br.quit().catch(() => false);
    // Off whenever this run may have touched it; any funnelOn child is dead and awaited by now.
    await killTailscaleChildren();
    const st = funnelTouched ? await funnelOff(PORT) : await funnelStatus(PORT);
    const raw = await run(TAILSCALE, ['funnel', 'status'], 15000);
    const noServe = /No serve config/i.test(raw.text);
    mark('funnel-at-end', { off: confirmedOff(st), noServeConfig: noServe, profileGone });
    // Untouched (a start that refused over another serve config): only our port must be unserved.
    const ok = confirmedOff(st) && (noServe || !funnelTouched);
    if (!ok) {
      const bar = '!'.repeat(78);
      console.log(`\n${bar}\n!!  TAILSCALE FUNNEL MAY STILL BE ON FOR PORT ${PORT}. Switch it off: "${TAILSCALE}" funnel --https=443 off\n${bar}\n`);
      try { fs.writeFileSync(path.join(TD, 'FUNNEL-STILL-ON'), raw.text); } catch { /* the warning above stands */ }
    }
    return { funnelOff: ok, profileGone };
  })();
  return cleaning;
}
async function killTailscaleChildren() {
  for (const p of tsChildren.keys()) try { p.kill('SIGKILL'); } catch { /* gone */ }
  await Promise.race([Promise.all([...tsChildren.values()]), sleep(10000)]);
}
// A signal, an error or the hard limit: exit 2 when Funnel is not confirmed off.
const exitAfter = (why, code) => {
  let c = {};
  return cleanUp(why).then((r) => (c = r)).catch(() => {}).finally(() => process.exit(c.funnelOff ? code : 2));
};
for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGBREAK', 149]]) process.on(sig, () => exitAfter(sig, code));
process.on('uncaughtException', (e) => {
  console.error(e);
  exitAfter('uncaught: ' + e.message, 1);
});
process.on('unhandledRejection', (e) => {
  console.error(e);
  exitAfter('unhandled rejection: ' + (e && e.message), 1);
});
const hard = setTimeout(() => exitAfter('hard time limit', 1), (RUN_S + 900) * 1000);
hard.unref();

// ---------------------------------------------------------------- the run
async function main() {
  try { fs.rmSync(STOPFILE, { force: true }); } catch { /* none */ }
  const st0 = await funnelStatus(PORT);
  mark('funnel-at-start', { off: confirmedOff(st0), noServeConfig: !!st0.noConfig });
  if (!confirmedOff(st0)) throw new Error('Funnel is already on for the port: an earlier run did not end cleanly');
  // The clean-up switches all of 443 off: never start over another serve rule (review-N3c-gemini.md #6).
  if (!st0.noConfig) throw new Error('Tailscale has a serve config already: not touching it');
  const FUN = await funnelName();
  mark('funnel-name-found', { length: FUN.length });

  rx = makeRx({ name: 'rx', port: PORT, base: TD, children, extra: ['--public', '--header-log', '--tokens', '5', '--cap', '1.5e9', '--hosts', FUN, '--origins', `https://${FUN}`] });
  await rx.start();
  mark('rx-listening');
  funnelTouched = true;
  const on = await funnelOn(PORT);
  mark('funnel-on', { ok: on.ok });
  if (!on.ok) throw new Error('Funnel did not come on');
  const pn = await pingUntil(NAMED, 60000);
  const pf = await pingUntil(FUN, 120000);
  mark('ping', { named: pn, funnel: pf });
  const N = `https://${NAMED}`;
  const F = `https://${FUN}`;
  const namedUp = !!(pn && pn.ok);
  const funnelUp = !!(pf && pf.ok);
  if (!namedUp && !funnelUp) throw new Error('neither route answers');
  // Both routes up: {ws, post} x {named, funnel} in workers, each with the other route as to2, and one cross-route
  // tab. One route down (the named tunnel's connector not running, 2026-12-18): both bindings in both contexts over
  // the route that answers, with the dead one as to2 (its switch is then a switch to an address that never opens).
  const tabs = namedUp && funnelUp
    ? [
        { name: 'ws named', binding: 'ws', context: 'worker', page: N, to: N, to2: F },
        { name: 'post named', binding: 'post', context: 'worker', page: N, to: N, to2: F },
        { name: 'ws funnel', binding: 'ws', context: 'worker', page: F, to: F, to2: N },
        { name: 'post funnel', binding: 'post', context: 'worker', page: F, to: F, to2: N },
        { name: 'ws cross', binding: 'ws', context: 'worker', page: N, to: F, to2: N },
      ]
    : ['ws', 'post'].flatMap((b) => ['worker', 'page'].map((c) => {
        const [u, v] = namedUp ? [N, F] : [F, N];
        return { name: `${b}/${c} ${namedUp ? 'named' : 'funnel'}`, binding: b, context: c, page: u, to: u, to2: v };
      }));
  mark('routes', { namedUp, funnelUp, tabs: tabs.map((t) => t.name) });
  // This PC is the Funnel node: its own resolver (MagicDNS) answers the Funnel name with the tailnet address, and
  // Edge would then reach rx through Tailscale serve on the tailnet (tailscale-user-* headers), not through the public
  // Funnel ingress. So Edge is given the name's public address from 1.1.1.1 (TLS still names the host).
  const dohA = async (host) => (((await (await fetch(`https://1.1.1.1/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) })).json()).Answer || []).find((a) => a.type === 1) || {}).data;
  const funIp = await dohA(FUN);
  mark('funnel-public-address-found', { found: !!funIp });
  // Without the public address Edge would reach rx over the tailnet (Tailscale serve), not the public Funnel.
  if (funnelUp && !funIp) throw new Error("no public address for the Funnel name: refusing to measure the tailnet path");
  br = await launch('edge', { port: CDP, flags: ['--headless=new', ...(funIp ? [`--host-resolver-rules=MAP ${FUN} ${funIp}`] : [])] });
  mark('edge', { version: br.version });
  const tokenOf = (i) => fs.readFileSync(i === 0 ? rx.tokenFile : `${rx.tokenFile}.${i + 1}.token`, 'utf8').trim();
  const tokens = [0, 1, 2, 3, 4].map(tokenOf);
  for (const [i, t] of tabs.entries()) {
    const token = tokens[i];
    const q = new URLSearchParams({ binding: t.binding, context: t.context, rate: String(RATE), run: String(RUN_S), test: '1', auto: '1', to: t.to, to2: t.to2 });
    t.url = `${t.page}/feed?${q}`;
    t.target = await br.open(`${t.url}#token=${encodeURIComponent(token)}`);
    mark('tab-opened', { tab: t.name, url: t.url });
  }
  const t0 = Date.now();
  const at = (min) => t0 + min * 60000 * (MIN / (PLAN === 'n4' ? 40 : 70));
  const OUT_MS = QUICK ? 20000 : 60000;
  const outages =
    PLAN === 'n4'
      ? [
          { at: at(6), kind: 'rx-kill', downMs: OUT_MS, arm: ['--crash-at', 'durable:150'] },
          { at: at(17), kind: 'funnel-off', downMs: OUT_MS },
          { at: at(27), kind: 'rx-stop', downMs: QUICK ? 30000 : 180000 },
        ]
      : [
          { at: at(12), kind: 'rx-kill', downMs: OUT_MS },
          { at: at(27), kind: 'funnel-off', downMs: OUT_MS },
          { at: at(42), kind: 'rx-kill', downMs: OUT_MS },
        ];
  let nextStatus = t0 + 60000;
  const statusOnce = async () => {
    const line = { t: new Date().toISOString(), up_s: Math.round((Date.now() - t0) / 1000), tabs: {} };
    for (const t of tabs) {
      try {
        line.tabs[t.name] = await br.ev(t.target, '(() => { const s = window.feedState; return { st: s.status, done: !!s.done, error: s.error, vis: document.visibilityState }; })()', false, 10000);
      } catch (e) {
        line.tabs[t.name] = { evalError: e.message };
      }
    }
    fs.appendFileSync(path.join(TD, 'status.jsonl'), JSON.stringify(line) + '\n');
    log(Object.entries(line.tabs).map(([k, v]) => `${k}: ${v.st ? `${(v.st.durable / 1e6).toFixed(1)}MB d${v.st.drops} b${Math.round(v.st.backlog / 1e3)}k sw${v.st.switches} ${v.st.state}` : v.evalError || v.error || '?'}`).join(' | '));
    return line;
  };
  // Outages run one after another; status every minute; the end when every tab is done.
  const endBy = t0 + (RUN_S + 240) * 1000;
  let stopped = false;
  while (Date.now() < endBy && !cleaning) {
    if (fs.existsSync(STOPFILE) && !stopped) {
      stopped = true;
      mark('stop-file', {});
      for (const t of tabs) await br.ev(t.target, '(document.getElementById("bStop") && document.getElementById("bStop").click(), 1)', true, 10000).catch(() => {});
    }
    const o = outages.find((x) => !x.done && Date.now() >= x.at);
    if (o && !stopped) {
      o.done = true;
      if (o.kind === 'rx-kill' || o.kind === 'rx-stop') {
        mark('cut', { kind: o.kind });
        mark(o.kind, {});
        if (o.kind === 'rx-kill') await rx.kill();
        else await rx.stop();
        await sleep(o.downMs);
        await rx.start(o.arm || []);
        mark('path-back', { kind: o.kind, armed: o.arm ? o.arm[1] : null });
        if (o.arm) {
          // The armed receiver kills itself at its crash point; wait for it (at most 4 minutes), then 30 s down.
          const from = Date.now();
          while (!rx.exited && Date.now() - from < 240000) await sleep(200);
          const fired = rx.exited && rx.events.some((e) => e.ev === 'crash' && e.t >= from - 1000);
          if (!rx.exited) await rx.kill();
          mark('cut', { kind: 'rx-crash', point: o.arm[1], fired });
          await sleep(QUICK ? 10000 : 30000);
          await rx.start();
          mark('path-back', { kind: 'rx-crash' });
        }
      } else {
        mark('cut', { kind: 'funnel-off' });
        mark('funnel-off-start', {});
        const offAt = Date.now();
        const st = await funnelOff(PORT);
        mark('funnel-off', { off: confirmedOff(st), ping: await ping(FUN) });
        await sleep(Math.max(0, o.downMs - (Date.now() - offAt))); // the outage counts from the switch-off (review #2d)
        const back = await funnelOn(PORT);
        mark('funnel-back', { ok: back.ok });
        const pb = await pingUntil(FUN, 60000);
        mark('funnel-back-ping', { ping: pb });
        mark('path-back', { kind: 'funnel-off' });
      }
    }
    if (Date.now() >= nextStatus) {
      nextStatus += 60000;
      const line = await statusOnce();
      if (Object.values(line.tabs).every((v) => v.done || v.error)) break;
    }
    await sleep(2000);
  }
  await statusOnce();
  mark('run-over', { namedPing: await ping(NAMED), funnelPing: await ping(FUN) });

  // ---------------------------------------------------------------- results
  const s = await rx.summary();
  const rows = [];
  for (const t of tabs) {
    let S = null;
    try {
      S = await br.ev(t.target, 'window.feedState', false, 20000);
    } catch (e) {
      rows.push({ tab: t.name, error: e.message });
      continue;
    }
    const d = S.done;
    if (!d) {
      rows.push({ tab: t.name, error: S.error || 'not done', status: S.status });
      continue;
    }
    const rep = d.report;
    const [feed, res] = rep.files;
    const rf = s.files.find((x) => x.id === feed.id);
    const rr = s.files.find((x) => x.id === res.id);
    let lost = rep.lost;
    let dup = 0;
    let corrupt = 0;
    let checked = 0;
    if (!rf) lost += feed.size;
    else {
      if (rf.held < feed.size) lost += feed.size - rf.held;
      if (rf.held > feed.size) dup += rf.held - feed.size;
      const v = verifyDisk(rf, s.segment, seedOfName(feed.name));
      corrupt += v.wrong + (rf.corrupt || 0);
      dup += v.extra;
      lost += v.missing;
      checked = v.checked;
    }
    const pageText = JSON.stringify(S);
    // The token must be in neither the page's state nor its address (review-N3c-gemini.md #6).
    const where = await br.ev(t.target, 'location.href', false, 10000).catch(() => '');
    const tokenInAddress = /token/i.test(String(where)) || tokens.some((tk) => String(where).includes(tk));
    rows.push({
      tab: t.name, binding: t.binding, context: t.context, page: t.page === N ? 'named' : 'funnel', to: t.to === N ? 'named' : 'funnel',
      stopReason: rep.stopReason, bytes: feed.size, held: rf ? rf.held : 0, checkedOnDisk: checked, firstSeg: rf ? rf.firstSeg : null,
      lost, dup, corrupt, resultsHeld: rr ? rr.held : 0, resultsSize: res.size,
      drops: rep.drops, dropCodes: rep.dropCodes, dropList: (d.drops || []).map((x) => ({ at: x.at, route: x.route, phase: x.phase, code: x.code, why: x.reason ?? x.why })),
      resumes: rep.resumes, catchups: rep.catchups, resent: rep.resent, ackInterval: rep.ackInterval, latency: rep.latency, latencyOldest: rep.latencyOldest,
      switches: d.switches, records: d.records ? d.records.length : null, tokenInState: tokens.some((tk) => pageText.includes(tk)), tokenInAddress,
    });
  }
  const events = {};
  for (const e of rx.events) if (e.ev === 'event') events[e.type] = (events[e.type] || 0) + 1;
  const minutes = rx.events.filter((e) => e.ev === 'minute');
  const corruptEv = rx.events.filter((e) => e.ev === 'corrupt').reduce((a, e) => a + (e.bad || 0), 0);
  const closes = rx.events.filter((e) => e.ev === 'close').map((e) => ({ at: new Date(e.t).toISOString(), code: e.code, why: e.why, binding: e.binding }));
  const preflights = rx.events.filter((e) => e.ev === 'preflight').length;
  // Each outage: its cut, the path's return, and each tab's first resume (first advancing ACK) after the cut, counted
  // from the return (0 when it came before the return's mark).
  const tl = fs.readFileSync(path.join(TD, 'timeline.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const cuts = tl.filter((e) => e.ev === 'cut');
  const backs = tl.filter((e) => e.ev === 'path-back');
  const outageTable = cuts.map((c, i) => {
    const back = backs[i];
    const next = cuts[i + 1] ? cuts[i + 1].ms : Infinity;
    const tabsOut = {};
    for (const r of rows) {
      if (!r.resumes) continue;
      const res = r.resumes.find((x) => x.at >= c.ms && x.at < next);
      const cu = (r.catchups || []).find((x) => x.at >= c.ms && x.at < next);
      tabsOut[r.tab] = { resumeAfterReturnMs: res && back ? Math.max(0, Math.round(res.at - back.ms)) : null, downMs: res ? Math.round(res.downMs) : null, catchupX: cu && cu.rate ? +(cu.rate / RATE).toFixed(1) : null };
    }
    return { kind: c.kind, point: c.point, fired: c.fired, cutAt: c.t, downS: back ? Math.round((back.ms - c.ms) / 1000) : null, tabs: tabsOut };
  });
  const summary = { stamp: STAMP, runS: RUN_S, plan: PLAN, outageTable, rows, rxEvents: events, corruptEv, preflights, closes: closes.slice(0, 300), minutes, rxCounts: s.counts, sessions: s.sessions, rxStderr: rx.stderr.slice(-2000) };
  let text = JSON.stringify(summary, null, 1);
  let masked = 0;
  for (const tk of tokens) {
    const parts = text.split(tk);
    masked += parts.length - 1;
    text = parts.join('<token>');
  }
  fs.writeFileSync(path.join(TD, 'summary.json'), text);
  for (const o of outageTable) log(`${o.kind}${o.point ? ' ' + o.point + (o.fired ? ' fired' : ' NOT fired') : ''} (${o.downS} s): ${Object.entries(o.tabs).map(([k, v]) => `${k} ${v.resumeAfterReturnMs} ms`).join(', ')}`);
  // The run passes only with every tab whole: nothing lost, duplicated or corrupt (also by rx's own events), the
  // results file whole, no token in the page.
  runOk = rows.length === tabs.length && corruptEv === 0 && rows.every((r) => !r.error && r.stopReason === 'stopped' && !r.lost && !r.dup && !r.corrupt && r.resultsHeld === r.resultsSize && !r.tokenInState && !r.tokenInAddress) && masked === 0;
  if (masked) mark('token-in-summary', { masked });
  for (const r of rows) log(r.error ? `${r.tab}: ERROR ${r.error}` : `${r.tab}: ${r.stopReason} ${r.bytes} B lost ${r.lost} dup ${r.dup} corrupt ${r.corrupt} drops ${r.drops} resumes [${r.resumes.map((x) => Math.round(x.downMs)).join(' ')}] switches ${r.switches.length}`);
}

// Exit 0 only when the run passed and Funnel is confirmed off; 2 when Funnel may still be on; 1 otherwise.
let runOk = false;
main()
  .catch((e) => {
    mark('error', { message: e.message });
  })
  .finally(async () => {
    let c = {};
    try {
      c = await cleanUp('end');
    } catch (e) {
      console.error(e);
    }
    log(`end: Funnel ${c.funnelOff ? 'off (No serve config)' : 'NOT CONFIRMED OFF'}, profile ${c.profileGone ? 'removed' : 'NOT removed'}, run ${runOk ? 'passed' : 'FAILED'}`);
    process.exit(!c.funnelOff ? 2 : runOk ? 0 : 1);
  });
