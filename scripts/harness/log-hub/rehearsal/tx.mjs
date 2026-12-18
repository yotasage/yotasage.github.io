// The feed sender in Node: link-core.mjs (the lab tab's protocol logic) fed by feed-gen.mjs, over a WebSocket or the
// POST binding. Run: node tx.mjs --url ws://127.0.0.1:8791/link [--binding ws|post] [--rate 92000] [--duration 120]
// [--token-file secrets/token.txt] [--seed n] [--files 1] [--burst-rate b --burst-every ms --burst-len ms]
// [--report results/tx-<time>.json]. Ctrl+C stops after the backlog is acknowledged (60 s at most).
// The token is read from the file and never printed. Importable: startSender(opts) for test.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLink, wsTransport, postTransport, hex } from './link-core.mjs';
import { bytesAt, makeSchedule, feedName } from './feed-gen.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

export function startSender(opts) {
  const binding = opts.binding || (String(opts.url || opts.urls[0]).startsWith('http') ? 'post' : 'ws');
  const t0 = Date.now();
  const nFiles = opts.files || 1;
  const sched = makeSchedule({ rate: (opts.rate ?? 92000) / nFiles, burstRate: (opts.burstRate || 0) / nFiles, burstEvery: opts.burstEvery, burstLen: opts.burstLen });
  const base = opts.seed ?? new DataView(rand(4).buffer).getUint32(0);
  const files = [];
  for (let i = 0; i < nFiles; i++) {
    const seed = (base + i * 7919) >>> 0;
    files.push({
      name: feedName(seed, binding),
      seed,
      src: {
        available: () => sched.bytesBy(Date.now() - t0),
        read: (off, len) => bytesAt(seed, off, len),
        timeOf: (off) => t0 + sched.timeOf(off),
      },
    });
  }
  let token = opts.token ?? null;
  if (token === null && !opts.session) token = fs.readFileSync(opts.tokenFile, 'utf8').trim();
  // opts.urls: two or more addresses for the link's route rules (N4); opts.url: one.
  const urls = opts.urls || [opts.url];
  const make = binding === 'post' ? (r) => postTransport(fetch, urls[r], rand, opts.post || {}) : (r) => wsTransport(WebSocket, urls[r]);
  const makeTransport = (r = 0) => {
    if (opts.onDial) opts.onDial(r);
    return make(r);
  };
  const link = createLink({
    subtle: crypto.subtle,
    rand,
    token,
    session: opts.session || null,
    files,
    makeTransport,
    routes: urls.length,
    switchAfter: opts.switchAfter || (binding === 'post' ? 1 : 3),
    windowCap: opts.window,
    once: opts.once,
    backoff: opts.backoff,
    strict: opts.strict,
    stallMs: opts.stallMs,
    rekeyMs: opts.rekeyMs,
    build: 'rehearsal-tx',
    onEvent: opts.onEvent,
  });
  token = null;
  const timer = setInterval(() => link.tick(), opts.tickMs || 100);
  link.done.then(() => clearInterval(timer));
  link.tick();
  return {
    link,
    files,
    binding,
    t0,
    stop: (ms) => link.stop(ms),
    report: () => link.report(),
    sessionSecret: () => (link.state.S ? { id: link.state.sessionId, S: link.state.S } : null),
  };
}

// ---------------------------------------------------------------- command line
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name, def) => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : def;
  };
  const url = opt('url');
  if (!url) {
    console.error('usage: node tx.mjs --url ws://127.0.0.1:<port>/link [--binding ws|post] [--rate 92000] [--duration s] [--token-file f]');
    process.exit(2);
  }
  const tokenFile = opt('token-file', process.env.REHEARSAL_TOKEN_FILE || path.join(HERE, 'secrets', 'token.txt'));
  const duration = Number(opt('duration', '0'));
  const s = startSender({
    url,
    binding: opt('binding'),
    rate: Number(opt('rate', '92000')),
    seed: opt('seed') !== undefined ? Number(opt('seed')) : undefined,
    files: Number(opt('files', '1')),
    burstRate: Number(opt('burst-rate', '0')),
    burstEvery: Number(opt('burst-every', '0')),
    burstLen: Number(opt('burst-len', '0')),
    tokenFile,
    strict: !args.includes('--lenient'),
    onEvent: (e) => console.log(JSON.stringify(e)),
  });
  const status = setInterval(() => {
    const r = s.report();
    const a = r.files.reduce((x, f) => x + f.acked, 0);
    const v = r.files.reduce((x, f) => x + f.available, 0);
    console.log(`${new Date().toISOString().slice(11, 19)}  made ${v} B, acked ${a} B, backlog ${v - a} B, drops ${r.drops}, ACK p50/p99/max ${r.ackInterval.p50}/${r.ackInterval.p99}/${r.ackInterval.max} ms`);
  }, 10000);
  let stopping = false;
  const finish = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(status);
    const r = await s.stop(60000);
    const out = opt('report', path.join(HERE, 'results', `tx-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(r, null, 1));
    console.log(JSON.stringify({ ev: 'report', file: out, status: r.status, reason: r.stopReason, files: r.files, lost: r.lost, drops: r.drops }));
    process.exit(r.stopReason === 'stopped' ? 0 : 1);
  };
  process.on('SIGINT', finish);
  if (duration > 0) setTimeout(finish, duration * 1000);
  s.link.done.then(() => finish());
  void hex;
}
