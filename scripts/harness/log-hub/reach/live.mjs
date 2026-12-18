// One command for a reach test session: starts server.mjs and every route to it, checks each route from this PC,
// and lists the addresses to open at the lab. Zero dependencies.
//
//   node scripts/harness/log-hub/reach/live.mjs [port] [--named <https address>]... [--funnel] [--no-quick] [--show-token]
//   node scripts/harness/log-hub/reach/live.mjs status     what the running (or last) server has seen so far
//   node scripts/harness/log-hub/reach/live.mjs stop       stops a session started in another terminal
//
// Routes: a Cloudflare quick tunnel (always, unless --no-quick), a hostname of your own that already points at this
// port (--named, for a named Cloudflare tunnel or a port forward), and Tailscale Funnel (--funnel: it is switched on
// for the port and off again at the stop). Stop with Ctrl+C, with "stop" on stdin or with the stop command.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// REACH_RESULTS_DIR: another folder for live.json, live.stop and funnel.log (the checks use one of their own).
const RESULTS = process.env.REACH_RESULTS_DIR ? path.resolve(process.env.REACH_RESULTS_DIR) : path.join(HERE, 'results');
const STATE = path.join(RESULTS, 'live.json');
const STOP = path.join(RESULTS, 'live.stop');
const CLOUDFLARED = process.env.REACH_CLOUDFLARED || 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe';
const TAILSCALE = process.env.REACH_TAILSCALE || 'C:\\Program Files\\Tailscale\\tailscale.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sec = (ms) => (ms / 1000).toFixed(1);

// A program, or a .mjs/.js script run with this Node (REACH_TAILSCALE may name a stand-in for the checks).
function run(file, args, ms = 30000) {
  const js = /\.(mjs|js)$/i.test(file);
  return new Promise((resolve) => {
    execFile(js ? process.execPath : file, js ? [file, ...args] : args, { timeout: ms, windowsHide: true }, (error, stdout, stderr) => resolve({ ok: !error, text: String(stdout) + String(stderr), error }));
  });
}

// ---------------------------------------------------------------- Tailscale Funnel: never left on

// What `tailscale funnel status` says, and whether it serves this port (through Funnel or on the tailnet only).
// known: false when the status could not be read (a timeout, an error, a busy daemon): then Funnel may be on.
// missing: Tailscale is not installed, so Funnel cannot be on.
async function funnelStatus(port) {
  const r = await run(TAILSCALE, ['funnel', 'status'], 15000);
  if (r.error && r.error.code === 'ENOENT') return { known: true, missing: true, on: false, funnel: false, text: `Tailscale not installed (${TAILSCALE})` };
  const text = r.text.trim();
  if (!r.ok) return { known: false, on: false, funnel: false, text: `status not readable (${r.error.killed ? 'timeout' : 'exit ' + r.error.code}): ${text.replace(/\s*\n\s*/g, ' / ').slice(0, 200)}` };
  const port_ = new RegExp(`(127\\.0\\.0\\.1|localhost|\\[::1\\]):${port}(?!\\d)`).test(text);
  return { known: true, on: port_, funnel: port_ && /funnel on/i.test(text), text };
}
const confirmedOff = (st) => st.known && !st.on;

// One line in results/funnel.log and on the console.
function noteFunnel(when, port, st) {
  const what = st.missing ? st.text : !st.known ? `UNKNOWN for port ${port}: ${st.text}` : st.on ? `ON for port ${port}${st.funnel ? ' (public through Funnel)' : ' (tailnet only)'}` : `off for port ${port}`;
  const line = `${new Date().toISOString()}  ${when}: Tailscale ${what}${st.known && !st.missing && st.text && st.text !== 'No serve config' ? ' | ' + st.text.replace(/\s*\n\s*/g, ' / ').slice(0, 300) : ''}`;
  try {
    fs.mkdirSync(RESULTS, { recursive: true });
    fs.appendFileSync(path.join(RESULTS, 'funnel.log'), line + '\n');
  } catch {
    /* the console has it */
  }
  console.log(`Tailscale Funnel ${when}: ${what}`);
  return st;
}

// Switches Funnel off when it is on for the port, when its state cannot be read, or when this session switched it
// on; reads it again, tries up to three times, and says so loudly unless it is confirmed off. Returns the last state:
// the caller exits non-zero unless confirmedOff(state).
async function funnelOff(port, ours) {
  let st = await funnelStatus(port);
  if (st.missing || (confirmedOff(st) && !ours)) return noteFunnel('at the stop', port, st);
  for (let i = 0; i < 3; i++) {
    await run(TAILSCALE, ['funnel', '--https=443', 'off'], 20000);
    await run(TAILSCALE, ['serve', '--https=443', 'off'], 20000);
    st = await funnelStatus(port);
    if (confirmedOff(st)) break;
    if (i < 2) await sleep(process.env.REACH_FUNNEL_RETRY_MS ? Number(process.env.REACH_FUNNEL_RETRY_MS) : 2000);
  }
  noteFunnel('at the stop, after switching it off', port, st);
  if (!confirmedOff(st)) {
    const bar = '!'.repeat(78);
    const why = st.on ? `TAILSCALE FUNNEL IS STILL ON FOR PORT ${port}: anything on that port is public.` : `TAILSCALE FUNNEL MAY STILL BE ON FOR PORT ${port}: its status could not be read.`;
    console.log(`\n${bar}\n!!  ${why}\n!!  Switch it off by hand: "${TAILSCALE}" funnel --https=443 off   (then: funnel status)\n${bar}\n`);
  }
  return st;
}

// GET <origin>/ping from this PC. The name is looked up at 1.1.1.1 over HTTPS, not by this PC's own resolver: a home
// router that is asked for a new quick tunnel's name a moment too early answers "no such name" for minutes after.
async function ping(origin) {
  const u = new URL(origin);
  if (u.protocol !== 'https:') return (await fetch(origin + '/ping', { signal: AbortSignal.timeout(8000), cache: 'no-store' })).json();
  const dns = await (await fetch(`https://1.1.1.1/dns-query?name=${u.hostname}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) })).json();
  const ip = ((dns.Answer || []).find((a) => a.type === 1) || {}).data;
  if (!ip) throw new Error('the name is not in the public DNS yet');
  return new Promise((resolve, reject) => {
    const req = https.get({ host: u.hostname, port: u.port || 443, path: '/ping', servername: u.hostname, timeout: 8000, agent: false, lookup: (h, o, cb) => (o && o.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)) }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => (body += d));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error(`HTTP ${res.statusCode}, not the server's answer`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------- status: read the newest log

function status() {
  let files = [];
  try {
    files = fs.readdirSync(RESULTS).filter((f) => /^reach-\d{8}-\d{6}\.jsonl$/.test(f)).sort();
  } catch {
    /* no results yet */
  }
  if (!files.length) return console.log('No log in results/ yet.');
  const name = files[files.length - 1];
  const lines = fs.readFileSync(path.join(RESULTS, name), 'utf8').trim().split('\n');
  const socks = new Map();
  const tabs = new Map();
  const doors = new Map();
  const door = (h) => doors.get(h) || doors.set(h, { ws: 0, uploads: 0, preflights: 0, cross: 0, via: '' }).get(h);
  const tab = (id) => tabs.get(id) || tabs.set(id, { posts: 0, hidden: 0, results: 0 }).get(id);
  let stopped = false;
  let last = null;
  let fails = 0;
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const at = Date.parse(e.t);
    last = e.t;
    if (e.ev === 'start') console.log(`Log ${name}: server started ${e.t}, port ${e.port}, routes: ${(e.routes || []).join(', ') || 'none named'}`);
    else if (e.ev === 'connect') {
      socks.set(e.id, { id: e.id, ip: e.ip ?? e.cfIp, country: e.country, host: e.host, cross: e.cross, openAt: at, lastPong: at, maxGap: 0, pongs: 0, closed: null });
      const d = door(e.host);
      d.ws++;
      d.via = e.via || d.via;
      if (e.cross) d.cross++;
    } else if (e.ev === 'auth') {
      if (!e.ok) fails++;
      else if (socks.has(e.id)) Object.assign(socks.get(e.id), { role: e.role, tab: e.tab, lock: e.lock, test: e.test });
    } else if (e.ev === 'pong' && socks.has(e.id)) {
      const s = socks.get(e.id);
      s.pongs++;
      s.maxGap = Math.max(s.maxGap, at - s.lastPong);
      s.lastPong = at;
    } else if (e.ev === 'close' && socks.has(e.id)) {
      const s = socks.get(e.id);
      s.closed = `closed ${e.t.slice(11, 19)} UTC, code ${e.code} by ${e.by}`;
      s.closedAt = at;
    } else if (e.ev === 'upload') {
      const d = door(e.host);
      d.uploads++;
      if (e.cross) d.cross++;
      if (e.tab) {
        const t = tab(e.tab);
        t.posts++;
        if (e.hidden) t.hidden++;
        t.lastPost = e.t;
      }
    } else if (e.ev === 'preflight') door(e.host).preflights++;
    else if (e.ev === 'results' && e.tab) tab(e.tab).results++;
    else if (e.ev === 'stop') stopped = true;
  }
  const now = stopped ? Date.parse(last) : Date.now();
  console.log(stopped ? `Server stopped at ${last}.` : `Server running (last line ${last}).`);
  console.log('\nAddresses it was reached through:');
  for (const [h, d] of doors) console.log(`  ${h}${d.via ? ' (' + d.via + ')' : ''}: ${d.ws} WebSockets, ${d.uploads} uploads, ${d.preflights} preflights, ${d.cross} from a page at another address`);
  if (!doors.size) console.log('  none yet');
  console.log('\nLong tests (one block per tab):');
  let any = false;
  for (const s of socks.values()) if (s.tab && (s.role === 'main' || s.role === 'worker')) tab(s.tab).long = true;
  for (const [id, t] of tabs) {
    if (!t.long) continue;
    any = true;
    const mine = [...socks.values()].filter((s) => s.tab === id && (s.role === 'main' || s.role === 'worker'));
    console.log(`  tab ${id}, lock ${mine[0].lock === true ? 'yes' : mine[0].lock === false ? 'no' : '?'}${mine[0].test ? ` [TEST MODE /${mine[0].test}]` : ''}: ${t.posts} worker POSTs (${t.hidden} while hidden${t.lastPost ? ', last ' + t.lastPost.slice(11, 19) + ' UTC' : ''}), results received ${t.results} time(s)`);
    for (const s of mine) {
      const end = s.closedAt ?? now;
      const gap = Math.max(s.maxGap, end - s.lastPong);
      console.log(`    ${s.role} ws#${s.id} via ${s.host}${s.cross ? ' cross-origin' : ''}: ${s.closed || 'open'}, ${sec(end - s.openAt)} s, ${s.pongs} pongs, largest Pong gap ${sec(gap)} s${s.pongs ? `, last Pong ${new Date(s.lastPong).toISOString().slice(11, 19)} UTC` : ''}${!s.closed && now - s.lastPong > 45000 ? ' ** SILENT NOW **' : ''}${s.ip ? `, from ${s.ip}${s.country ? ' ' + s.country : ''}` : ''}`);
    }
  }
  if (!any) console.log('  none yet');
  const quick = [...socks.values()].filter((s) => s.role === 'test').length;
  console.log(`\nQuick-test WebSockets: ${quick}. Refused tokens: ${fails}.`);
}

// ---------------------------------------------------------------- stop: ask a session in another terminal to stop

// Stops a session in another terminal, then checks Funnel for its port itself, also when no session is recorded
// (live.json is written before Funnel goes on, but a session may have been killed). Exits non-zero, with a loud
// warning, unless Funnel is confirmed off.
async function stopOther(portArg) {
  let port = Number.isInteger(portArg) ? portArg : 8787;
  let ours = false;
  if (fs.existsSync(STATE)) {
    let st0 = {};
    try {
      st0 = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    } catch {
      /* half written: the defaults */
    }
    port = st0.port || port;
    ours = st0.funnel !== false;
    fs.writeFileSync(STOP, 'stop\n');
    // The session's own stop switches Funnel off and may retry: give it a minute, if it is still running at all.
    const alive = (pid) => {
      try {
        return !!pid && process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 120 && fs.existsSync(STATE) && alive(st0.pid); i++) await sleep(500);
    if (!fs.existsSync(STATE)) console.log('The session stopped.');
    else {
      // The session did not answer: it was closed without stopping. Stop what it started, by process id.
      for (const pid of [st0.serverPid, st0.tunnelPid, st0.pid]) {
        if (!pid) continue;
        try {
          process.kill(pid);
          console.log(`Stopped leftover process ${pid}.`);
        } catch {
          /* already gone */
        }
      }
    }
    fs.rmSync(STATE, { force: true });
    fs.rmSync(STOP, { force: true });
  } else console.log(`No session is recorded as running (no live.json); checking Tailscale Funnel for port ${port} all the same.`);
  const st = await funnelOff(port, ours);
  if (!confirmedOff(st)) process.exit(1);
}

// ---------------------------------------------------------------- the session

async function session(args) {
  let port = 8787;
  let quick = true;
  let funnel = false;
  let showToken = false;
  const named = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--no-quick') quick = false;
    else if (a === '--show-token') showToken = true;
    else if (a === '--funnel') funnel = true;
    else if (a === '--named' && args[i + 1]) {
      const v = args[++i];
      named.push(new URL(/^[a-z]+:\/\//i.test(v) ? v : 'https://' + v).origin);
    } else if (/^\d+$/.test(a)) port = Number(a);
    else {
      console.error(`Not understood: ${a}`);
      process.exit(1);
    }
  }
  if (fs.existsSync(STATE)) {
    console.error('A session is already recorded as running (results/live.json). Stop it first: node scripts/harness/log-hub/reach/live.mjs stop');
    process.exit(1);
  }
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.rmSync(STOP, { force: true });
  // Funnel before anything starts: on for this port already means an earlier session did not end cleanly.
  const before = noteFunnel('at the start', port, await funnelStatus(port));
  if (!confirmedOff(before)) {
    console.log(`Tailscale serves port ${port} already, or its state cannot be read (left on by an earlier session?): switching it off first.`);
    if (!confirmedOff(await funnelOff(port, true))) process.exit(1);
  }

  const routes = []; // { name, origin }
  let tunnel = null;
  let server = null;
  let funnelOn = false;
  let stopping = false;
  // live.json and the stop file's watch come first, before any route is opened: a session killed at any point
  // leaves what live.mjs stop needs, and a stop asked for while the routes are checked is taken at once.
  const saveState = () => fs.writeFileSync(STATE, JSON.stringify({ pid: process.pid, serverPid: server ? server.pid : null, tunnelPid: tunnel ? tunnel.pid : null, funnel: funnel, port, routes, startedAt: new Date().toISOString() }, null, 2));
  saveState();
  const poll = setInterval(() => {
    if (fs.existsSync(STOP)) stop();
  }, 1000);

  async function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    console.log('\nStopping the session...');
    if (server && server.exitCode === null) {
      const gone = new Promise((r) => server.on('exit', r));
      try {
        server.stdin.write('stop\n');
      } catch {
        /* pipe closed */
      }
      if ((await Promise.race([gone, sleep(5000).then(() => 'timeout')])) === 'timeout') server.kill();
    }
    if (tunnel && tunnel.exitCode === null) {
      tunnel.kill();
      console.log('Quick tunnel stopped.');
    }
    clearInterval(poll);
    const fst = await funnelOff(port, funnelOn);
    fs.rmSync(STATE, { force: true });
    fs.rmSync(STOP, { force: true });
    if (!confirmedOff(fst)) code = code || 3;
    if (named.length) console.log(`Remember to remove the published application route (Networking, Tunnels, your tunnel, Routes) and its DNS record again in the Cloudflare dashboard: ${named.join(', ')}`);
    process.exit(code);
  }
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    if (String(d).includes('stop')) stop();
  });
  process.stdin.on('error', () => {});

  // 1. Quick tunnel: its address is known only once it runs, so it starts before the server.
  if (quick) {
    console.log('Starting the Cloudflare quick tunnel (up to 40 s)...');
    tunnel = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    saveState();
    let text = '';
    const found = new Promise((resolve) => {
      const on = (d) => {
        text += d;
        const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(text);
        if (m) resolve(m[0]);
      };
      tunnel.stdout.on('data', on);
      tunnel.stderr.on('data', on);
      tunnel.on('error', (e) => resolve('error: ' + e.message));
      tunnel.on('exit', (c) => resolve('error: cloudflared ended with code ' + c));
    });
    const got = await Promise.race([found, sleep(40000).then(() => 'error: no address within 40 s')]);
    if (got.startsWith('error')) {
      console.log(`  Quick tunnel FAILED (${got}). Last lines of cloudflared:\n${text.trim().split('\n').slice(-5).join('\n')}`);
      if (tunnel.exitCode === null) tunnel.kill();
      tunnel = null;
    } else {
      routes.push({ name: 'Cloudflare quick tunnel', origin: got });
      // The name exists only once the tunnel has registered: asking earlier gets "no such name", which resolvers keep.
      for (let i = 0; i < 60 && !/Registered tunnel connection/.test(text); i++) await sleep(500);
      await sleep(4000);
    }
  }
  // 2. A hostname of the owner's own that already points here.
  for (const o of named) routes.push({ name: 'Own hostname', origin: o });
  // 3. Tailscale Funnel, switched on for this port.
  if (funnel) {
    console.log('Switching Tailscale Funnel on for the port...');
    funnelOn = true; // switched off at the stop even when this answer is not understood: it may be on all the same
    const r = await run(TAILSCALE, ['funnel', '--bg', String(port)]);
    const m = /https:\/\/[a-z0-9.-]+\.ts\.net/.exec(r.text);
    if (r.ok && m) {
      routes.push({ name: 'Tailscale Funnel', origin: m[0] });
    } else console.log(`  Tailscale Funnel FAILED:\n${r.text.trim().split('\n').slice(0, 8).join('\n')}`);
  }

  // 4. The server, told its routes.
  server = spawn(process.execPath, [path.join(HERE, 'server.mjs'), String(port)], {
    env: { ...process.env, REACH_ROUTES: routes.map((r) => r.origin).join(','), REACH_STDIN_STOP: '1', REACH_LIVE: '1', ...(showToken ? { REACH_SHOW_TOKEN: '1' } : {}) },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let banner = '';
  const up = new Promise((resolve) => {
    server.stdout.on('data', (d) => {
      process.stdout.write(d);
      if (banner !== null) {
        banner += d;
        if (/server started on/.test(banner)) {
          banner = null;
          resolve(true);
        }
      }
    });
    server.on('exit', () => resolve(false));
  });
  server.on('exit', (c) => {
    if (!stopping) {
      console.log(`The server ended (code ${c}).`);
      stop(1);
    }
  });
  if (!(await Promise.race([up, sleep(10000).then(() => false)]))) return stop(1);
  saveState();

  // 5. Each route checked from this PC (a new tunnel's name can take a while to resolve).
  console.log('\nChecking each route from this PC...');
  for (const r of routes) {
    r.ok = false;
    for (let i = 0; i < 30 && !r.ok && !stopping; i++) {
      try {
        const j = await ping(r.origin);
        r.ok = j.ok === true;
        r.via = j.door && j.door.via;
      } catch (e) {
        r.error = String((e && e.cause && e.cause.code) || (e && e.message) || e);
        await sleep(3000);
      }
    }
  }
  const good = routes.filter((r) => r.ok);
  console.log('\n==============================================================');
  console.log(' Routes to this PC');
  console.log('==============================================================');
  for (const r of routes) console.log(` ${r.ok ? 'OK  ' : 'FAIL'}  ${r.name}: ${r.origin}/${r.ok ? '' : '   (' + r.error + ')'}`);
  if (!routes.length) console.log(` none: only http://127.0.0.1:${port}/ on this PC`);
  if (good.length) {
    console.log('\n At the lab, open the first address that loads, type the token and press');
    console.log(' "Run quick tests on every route": it tries each address from that page.');
    if (good.length > 1) {
      console.log('\n For the long test, a page from one address with the receiver at another (cross-origin):');
      console.log(`   ${good[0].origin}/?to=${good[1].origin}`);
    }
  }
  console.log('\n Watch from another terminal: node scripts/harness/log-hub/reach/live.mjs status');
  console.log(' Stop with Ctrl+C here, or:   node scripts/harness/log-hub/reach/live.mjs stop');
  console.log('==============================================================\n');
}

const args = process.argv.slice(2);
if (args[0] === 'status') {
  status();
  let port = 8787;
  try {
    port = JSON.parse(fs.readFileSync(STATE, 'utf8')).port || port;
  } catch {
    /* no session recorded */
  }
  const st = await funnelStatus(port);
  console.log(`\nTailscale: ${!st.known ? st.text : st.on ? `ON for port ${port}${st.funnel ? ' (public through Funnel)' : ' (tailnet only)'}` : `off for port ${port}`}`);
}
else if (args[0] === 'stop') await stopOther(/^\d+$/.test(args[1] || '') ? Number(args[1]) : undefined);
else await session(args);
