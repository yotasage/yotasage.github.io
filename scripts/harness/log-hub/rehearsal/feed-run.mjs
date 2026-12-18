// The browser feed's link driver (step N3b): link-core.mjs carrying a feed-gen.mjs feed and a results file, over a
// WebSocket or the POST binding, to one receiver address or, after `fails` failed opens in a row, to the other (P4).
// Plain ES module with browser globals only (WebSocket, fetch, crypto, performance): the page runs it in context=page,
// the worker in context=worker. It keeps a record a period (an hour; a minute with ?test=1), appends each to the
// results file that travels on the same link and sends a one-line summary as an EVENT health. The caller owns the
// clock: it calls tick() from a worker timer (context=worker) or on each message of the generator worker
// (context=page); every deadline of the link and its transports runs from those ticks (link-core's tickClock), on a
// monotonic clock (performance.timeOrigin + performance.now(): a wall-clock step cannot fake a stall or a period).
// Memory stays bounded over days: per-period samplers, capped lists, a results file of about 2 kB an hour.

import { createLink, wsTransport, postTransport, tickClock, sampler } from './link-core.mjs';
import { bytesAt, makeSchedule, feedName } from './feed-gen.mjs';

const te = new TextEncoder();
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const iso = () => new Date().toISOString();
export const mono = () => performance.timeOrigin + performance.now();
const maxOf = (arr) => arr.reduce((m, v) => (v > m ? v : m), 0);
const FAILED_OPEN = ['open-wait', 'hs', 'hello'];

// A receiver address as typed ('', 'host:port', 'https://host', 'wss://host:port/...') to the link URL of a binding.
export function linkUrl(addr, binding, base) {
  const b = new URL(base);
  const a = String(addr || '').trim();
  const u = new URL(a === '' ? b.origin : /^[a-z]+:\/\//i.test(a) ? a : `${b.protocol}//${a}`);
  const tls = u.protocol === 'https:' || u.protocol === 'wss:';
  if (binding === 'post') return `${tls ? 'https' : 'http'}://${u.host}/link`;
  return `${tls ? 'wss' : 'ws'}://${u.host}/link`;
}

// The results file: JSON lines appended whole, never changed, so any range can be read again after a HAVE.
export function resultsFile() {
  let buf = new Uint8Array(65536);
  let len = 0;
  return {
    append(obj) {
      const b = te.encode(JSON.stringify(obj) + '\n');
      if (len + b.length > buf.length) {
        const nb = new Uint8Array(Math.max(buf.length * 2, len + b.length));
        nb.set(buf.subarray(0, len));
        buf = nb;
      }
      buf.set(b, len);
      len += b.length;
    },
    // Not measured: its ACKs are not ACK intervals or feed latencies (link-core's `measure`).
    file: (name) => ({ name, measure: false, src: { available: () => len, read: (off, n) => buf.slice(off, off + n) } }),
  };
}

// context=page: the lines the generator worker made, kept from the lowest unacknowledged byte up, at most `cap` bytes
// (64 MiB); anything older, or a range the worker skipped after a long sleep, is regenerated when read (the feed is
// a pure function of seed and offset). push() takes chunks in order; a later offset is a skip, an earlier one overlap.
export function pageBuffer({ seed, rate, t0, cap = 64 * 1024 * 1024 }) {
  const sched = makeSchedule({ rate });
  const half = Math.floor(cap / 2);
  let buf = new Uint8Array(1 << 20);
  let start = 0;
  let end = 0;
  const B = {
    regenerated: 0,
    skips: 0,
    push(off, bytes) {
      if (off > end) {
        B.skips++;
        start = end = off;
      } else if (off < end) {
        bytes = bytes.subarray(Math.min(bytes.length, end - off));
        if (!bytes.length) return;
      }
      if (bytes.length > half) {
        // Never from feed-worker.mjs (4 MiB chunks), but bounded anyway: keep the newest half.
        const drop = bytes.length - half;
        bytes = bytes.subarray(drop);
        start = end = end + drop;
      }
      if (end + bytes.length - start > cap) {
        const keep = Math.max(0, Math.min(end - start, half - bytes.length));
        const cut = end - start - keep;
        buf.copyWithin(0, cut, end - start);
        start += cut;
      }
      const need = end + bytes.length - start;
      if (need > buf.length) {
        const nb = new Uint8Array(Math.min(cap, Math.max(buf.length * 2, need)));
        nb.set(buf.subarray(0, end - start));
        buf = nb;
      }
      buf.set(bytes, end - start);
      end += bytes.length;
    },
    trim(acked) {
      if (acked > start && acked <= end && acked - start > buf.length / 2) {
        buf.copyWithin(0, acked - start, end - start);
        start = acked;
      }
    },
    held: () => end - start,
    src: {
      available: () => end,
      read(off, len) {
        if (off >= start && off + len <= end) return buf.slice(off - start, off - start + len);
        B.regenerated += len;
        return bytesAt(seed >>> 0, off, len);
      },
      timeOf: (off) => t0 + sched.timeOf(off),
    },
  };
  return B;
}

/**
 * cfg: { binding 'ws'|'post', context, to, to2, fails, rate, runSec, periodMs, token, tab, seed, t0 (mono), base
 *        (the page's origin), feedSrc (context=page: pageBuffer's src) }
 * hooks: { record(rec), done({ report, records, ... }), hiddenMs() }
 */
export function startRun(cfg, hooks = {}) {
  const clock = cfg.clock || tickClock(mono);
  const now = clock.now;
  const t0 = cfg.t0 ?? now();
  const sched = makeSchedule({ rate: cfg.rate });
  const seed = cfg.seed >>> 0;
  const feedSrc = cfg.feedSrc || {
    available: () => sched.bytesBy(now() - t0),
    read: (off, len) => bytesAt(seed, off, len),
    timeOf: (off) => t0 + sched.timeOf(off),
  };
  const results = resultsFile();
  const tag = `${cfg.binding}/${cfg.context}`;
  const routes = [linkUrl(cfg.to, cfg.binding, cfg.base)];
  if (cfg.to2) routes.push(linkUrl(cfg.to2, cfg.binding, cfg.base));
  // protocol.md: switch after 3 failed opens on WebSocket, 1 on POST (one failed POST open already takes 7.5 s).
  const fails = cfg.fails || (cfg.binding === 'post' ? 1 : 3);
  const R = { route: 0, failedOpens: 0, switchedInOutage: false, retry: false, switches: [], dropLog: [], records: [], stopping: false, final: null };

  const makeTransport = () => {
    const url = routes[R.route];
    R.url = url;
    if (cfg.makeTransport) return cfg.makeTransport(url, clock); // test.mjs (g): a transport that never opens
    return cfg.binding === 'post' ? postTransport((...a) => fetch(...a), url, rand, { clock }) : wsTransport(WebSocket, url, { clock });
  };
  let per = null;
  const onEvent = (e) => {
    if (e.ev === 'drop') {
      const d = { at: iso(), code: e.code, reason: String(e.reason).slice(0, 120), phase: e.phase, route: R.route, bye: e.bye };
      R.dropLog.push(d);
      if (R.dropLog.length > 500) R.dropLog.shift();
      if (per) {
        per.dropCount++;
        per.dropWhy[e.code] = (per.dropWhy[e.code] || 0) + 1;
        if (e.phase === 'open') per.connectedDrops++;
        if (per.drops.length < 50) per.drops.push(d);
      }
      // A failed open: closed before WELCOME. After `fails` in a row, the other address; the first switch of an outage
      // also starts the back-off again (retry at once), a later one keeps it (both addresses fail).
      if (FAILED_OPEN.includes(e.phase)) {
        R.failedOpens++;
        if (routes.length > 1 && R.failedOpens >= fails) {
          R.route = 1 - R.route;
          R.failedOpens = 0;
          R.switches.push({ at: iso(), to: R.route });
          if (per) per.switches++;
          if (!R.switchedInOutage) R.retry = true;
          R.switchedInOutage = true;
        }
      } else R.failedOpens = 0;
    }
    if (e.ev === 'welcome') {
      R.failedOpens = 0;
      R.switchedInOutage = false;
    }
  };
  const startPeriod = (t, n) => ({
    n,
    from: t,
    fromWall: iso(),
    acked: feed.acked,
    resent: S.resent,
    lost: S.lost,
    resumes: S.resumes.length ? S.resumes[S.resumes.length - 1] : null,
    catchups: S.catchups.length ? S.catchups[S.catchups.length - 1] : null,
    hidden: hooks.hiddenMs ? hooks.hiddenMs() : 0,
    samples: { ackIntervals: sampler(16384), latencies: sampler(16384), latOldest: sampler(16384) },
    drops: [],
    dropCount: 0,
    dropWhy: {},
    connectedDrops: 0,
    switches: 0,
  });
  const files = [{ name: feedName(seed, `${cfg.binding}-${cfg.context}`), src: feedSrc }, results.file(`results-${cfg.binding}-${cfg.context}-${cfg.tab}.jsonl`)];
  const link = createLink({
    subtle: crypto.subtle,
    rand,
    token: cfg.token,
    files,
    makeTransport,
    clock,
    build: 'rehearsal-feed',
    onEvent,
    onSample: (kind, v) => per.samples[kind].add(v),
  });
  cfg.token = null;
  const feed = link.state.files[0];
  const S = link.stats;
  per = startPeriod(t0, 1);
  // Entries of a capped list (link-core keeps the last 1000) added since `mark`, its last entry when the period began.
  // (If the mark has been shifted out, all of the list: at most 1000.)
  const since = (arr, mark) => arr.slice(mark === null ? 0 : arr.lastIndexOf(mark) + 1);

  function record(t, kind, why) {
    const resumes = since(S.resumes, per.resumes).map((r) => Math.round(r.downMs));
    const resent = S.resent - per.resent;
    const rec = {
      kind,
      n: per.n,
      tag,
      from: per.fromWall,
      ms: Math.round(t - per.from),
      durable: feed.acked,
      durableDelta: feed.acked - per.acked,
      made: feedSrc.available(),
      backlog: feedSrc.available() - feed.acked,
      lostAtTab: S.lost - per.lost,
      drops: per.dropCount,
      dropWhy: per.dropWhy,
      dropList: per.drops,
      resumeMs: resumes,
      resent,
      // per drop of an open connection (failed opens and rekeys send nothing twice)
      resentPerDrop: per.connectedDrops ? Math.round(resent / per.connectedDrops) : null,
      ackInterval: per.samples.ackIntervals.spread(),
      genToAck: per.samples.latencies.spread(),
      genToAckOldest: per.samples.latOldest.spread(),
      catchup: since(S.catchups, per.catchups),
      route: R.url || routes[R.route],
      switches: per.switches,
      hiddenMs: Math.round(hooks.hiddenMs ? hooks.hiddenMs() - per.hidden : 0),
    };
    if (why) rec.why = why;
    results.append(rec);
    R.records.push(rec);
    const mb = (rec.durable / 1e6).toFixed(1);
    link.health(`${tag} ${kind === 'final' ? 'end' : 'p' + rec.n} ${mb}MB d${rec.drops} r${maxOf(resumes)}ms x${rec.resent}`, kind === 'final' ? 'ended' : rec.drops ? 'gap' : 'ok');
    if (hooks.record) hooks.record(rec);
    // The next period counts from now; its end is the next fixed boundary from the start (no drift over days).
    per = startPeriod(t, Math.floor((t - t0) / cfg.periodMs) + 1);
    return rec;
  }

  function tick() {
    const t = now();
    if (!R.stopping) {
      // The run's end first: its final record covers the last period.
      if (cfg.runSec > 0 && t - t0 >= cfg.runSec * 1000) stop('run over');
      else if (t - t0 >= per.n * cfg.periodMs) record(t, 'period');
    }
    link.tick();
    if (R.retry) {
      // A first switch to the other address during this tick's drop: dial it now, the back-off from its start.
      R.retry = false;
      link.retryNow();
      link.tick();
    }
  }

  // The last record goes into the results file before stop() freezes both files at their current size.
  function stop(why = 'stopped') {
    if (R.stopping) return link.done;
    R.stopping = true;
    R.final = record(now(), 'final', why);
    return link.stop(60000);
  }

  // However the link ends (stopped, drained, refused, BYE from the receiver), the caller hears it once.
  link.done.then((report) => {
    if (hooks.done) hooks.done({ report, records: R.records, switches: R.switches, routes, drops: R.dropLog, why: R.final ? R.final.why : report.stopReason });
  });

  function status() {
    const c = link.state.conn;
    return {
      tag,
      state: link.state.status,
      phase: c ? c.phase : 'down',
      route: R.url || routes[R.route],
      made: feedSrc.available(),
      durable: feed.acked,
      backlog: feedSrc.available() - feed.acked,
      drops: S.dropCount,
      lastDrop: S.drops.length ? S.drops[S.drops.length - 1] : null,
      resumes: S.resumes.slice(-5).map((r) => Math.round(r.downMs)),
      resent: S.resent,
      lost: S.lost,
      ackP50: per.samples.ackIntervals.spread().p50,
      switches: R.switches.length,
      records: R.records.length,
      upMs: Math.round(now() - t0),
    };
  }

  return { tick, stop, status, link, records: R.records, done: link.done, now };
}
