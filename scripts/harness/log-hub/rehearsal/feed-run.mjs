// The browser feed's link driver (step N3b): link-core.mjs carrying a feed-gen.mjs feed and a results file, over a
// WebSocket or the POST binding, to one receiver address or, after `fails` failed opens in a row, to the other (P4).
// Plain ES module with browser globals only (WebSocket, fetch, crypto): the page runs it in context=page, the worker
// in context=worker. It keeps a record a period (an hour; a minute with ?test=1), appends each to the results file
// that travels on the same link and sends a one-line summary as an EVENT health. The caller owns the clock: it calls
// tick() from a worker timer (context=worker) or on each message of the generator worker (context=page).

import { createLink, wsTransport, postTransport } from './link-core.mjs';
import { bytesAt, makeSchedule, feedName } from './feed-gen.mjs';

const te = new TextEncoder();
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const iso = (t) => new Date(t).toISOString();

// A receiver address as typed ('', 'host:port', 'https://host', 'wss://host:port/...') to the link URL of a binding.
export function linkUrl(addr, binding, base) {
  const b = new URL(base);
  const a = String(addr || '').trim();
  const u = new URL(a === '' ? b.origin : /^[a-z]+:\/\//i.test(a) ? a : `${b.protocol}//${a}`);
  const tls = u.protocol === 'https:' || u.protocol === 'wss:';
  if (binding === 'post') return `${tls ? 'https' : 'http'}://${u.host}/link`;
  return `${tls ? 'wss' : 'ws'}://${u.host}/link`;
}

function pct(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]);
}
const spread = (arr) => ({ p50: pct(arr, 50), p99: pct(arr, 99), max: arr.length ? Math.round(Math.max(...arr)) : null, n: arr.length });

// The results file: JSON lines appended whole, never changed, so any range can be read again after a HAVE.
function resultsFile() {
  let buf = new Uint8Array(65536);
  let len = 0;
  const marks = []; // [end offset, time made]
  return {
    append(obj, t) {
      const b = te.encode(JSON.stringify(obj) + '\n');
      if (len + b.length > buf.length) {
        const nb = new Uint8Array(Math.max(buf.length * 2, len + b.length));
        nb.set(buf.subarray(0, len));
        buf = nb;
      }
      buf.set(b, len);
      len += b.length;
      marks.push([len, t]);
    },
    src: {
      available: () => len,
      read: (off, n) => buf.slice(off, off + n),
      timeOf: (off) => {
        for (const [end, t] of marks) if (end > off) return t;
        return marks.length ? marks[marks.length - 1][1] : 0;
      },
    },
  };
}

/**
 * cfg: { binding 'ws'|'post', context, to, to2, fails, rate, runSec, periodMs, token, tab, seed, t0, base (page URL),
 *        feedSrc (context=page: the page's buffer of the worker's lines) }
 * hooks: { record(rec), done({ report, records }), hiddenMs() }
 */
export function startRun(cfg, hooks = {}) {
  const t0 = cfg.t0 ?? Date.now();
  const sched = makeSchedule({ rate: cfg.rate });
  const seed = cfg.seed >>> 0;
  const feedSrc = cfg.feedSrc || {
    available: () => sched.bytesBy(Date.now() - t0),
    read: (off, len) => bytesAt(seed, off, len),
    timeOf: (off) => t0 + sched.timeOf(off),
  };
  const results = resultsFile();
  const tag = `${cfg.binding}/${cfg.context}`;
  const routes = [linkUrl(cfg.to, cfg.binding, cfg.base)];
  if (cfg.to2) routes.push(linkUrl(cfg.to2, cfg.binding, cfg.base));
  const fails = cfg.fails || 3;
  const R = { route: 0, failedOpens: 0, switches: [], events: [], records: [], stopping: false, final: null, startedAt: t0 };

  const makeTransport = () => {
    const url = routes[R.route];
    R.url = url;
    return cfg.binding === 'post' ? postTransport((...a) => fetch(...a), url, rand) : wsTransport(WebSocket, url);
  };
  let per = null;
  const onEvent = (e) => {
    R.events.push({ ...e, route: R.route });
    if (R.events.length > 2000) R.events.splice(0, 1000);
    if (e.ev === 'drop' && per) {
      per.drops.push({ at: iso(e.t), code: e.code, reason: e.reason, phase: e.phase, route: R.route, bye: e.bye });
      // A failed open: the connection never got as far as WELCOME (P4 switches after `fails` of them in a row).
      if (['open-wait', 'hs', 'hello'].includes(e.phase)) {
        R.failedOpens++;
        if (routes.length > 1 && R.failedOpens >= fails) {
          R.route = 1 - R.route;
          R.failedOpens = 0;
          R.switches.push({ at: iso(e.t), to: R.route });
          per.switches++;
        }
      } else R.failedOpens = 0;
    }
    if (e.ev === 'welcome') R.failedOpens = 0;
  };
  const files = [
    { name: feedName(seed, `${cfg.binding}-${cfg.context}`), src: feedSrc },
    { name: `results-${cfg.binding}-${cfg.context}-${cfg.tab}.jsonl`, src: results.src },
  ];
  const link = createLink({ subtle: crypto.subtle, rand, token: cfg.token, files, makeTransport, build: 'rehearsal-feed', onEvent });
  cfg.token = null;
  const feed = link.state.files[0];
  const S = link.stats;

  const startPeriod = (t, n) => ({
    n,
    from: t,
    acked: feed.acked,
    resent: S.resent,
    lost: S.lost,
    ack: S.ackIntervals.length,
    lat: S.latencies.length,
    resumes: S.resumes.length,
    catchups: S.catchups.length,
    hidden: hooks.hiddenMs ? hooks.hiddenMs() : 0,
    drops: [],
    switches: 0,
  });
  per = startPeriod(t0, 1);
  // Slices of link-core's arrays since the period began (they are halved at 200,000 entries: then from the start).
  const since = (arr, i) => arr.slice(i <= arr.length ? i : 0);

  function record(t, kind) {
    const resumes = since(S.resumes, per.resumes).map((r) => r.downMs);
    const resent = S.resent - per.resent;
    const why = {};
    for (const d of per.drops) why[d.code] = (why[d.code] || 0) + 1;
    const rec = {
      kind,
      n: per.n,
      tag,
      from: iso(per.from),
      ms: t - per.from,
      durable: feed.acked,
      durableDelta: feed.acked - per.acked,
      made: feedSrc.available(),
      backlog: feedSrc.available() - feed.acked,
      lostAtTab: S.lost - per.lost,
      drops: per.drops.length,
      dropWhy: why,
      dropList: per.drops.slice(0, 50),
      resumeMs: resumes,
      resent,
      resentPerDrop: per.drops.length ? Math.round(resent / per.drops.length) : null,
      ackInterval: spread(since(S.ackIntervals, per.ack)),
      genToAck: spread(since(S.latencies, per.lat)),
      catchup: since(S.catchups, per.catchups),
      route: R.url,
      switches: per.switches,
      hiddenMs: hooks.hiddenMs ? hooks.hiddenMs() - per.hidden : 0,
    };
    results.append(rec, t);
    R.records.push(rec);
    const mb = (rec.durable / 1e6).toFixed(1);
    const worst = resumes.length ? Math.max(...resumes) : 0;
    link.health(`${tag} ${kind === 'final' ? 'end' : 'p' + rec.n} ${mb}MB d${rec.drops} r${worst}ms x${rec.resent}`, kind === 'final' ? 'ended' : rec.drops ? 'gap' : 'ok');
    if (hooks.record) hooks.record(rec);
    // Periods on fixed boundaries from the start (no drift over a day); a tab that slept past several starts the
    // one it is in (its record's n says which).
    const k = Math.floor((t - t0) / cfg.periodMs);
    per = startPeriod(kind === 'period' ? t0 + k * cfg.periodMs : t, k + 1);
    return rec;
  }

  function tick() {
    const t = Date.now();
    if (!R.stopping) {
      // The run's end first: its final record covers the last period.
      if (cfg.runSec > 0 && t - t0 >= cfg.runSec * 1000) stop('run over');
      else if (t - t0 >= per.n * cfg.periodMs) record(t, 'period');
    }
    link.tick();
  }

  // The last record goes into the results file before stop() freezes both files at their current size.
  function stop(why = 'stopped') {
    if (R.stopping) return link.done;
    R.stopping = true;
    R.final = record(Date.now(), 'final');
    R.final.why = why;
    return link.stop(60000);
  }

  // However the link ends (stopped, drained, refused, BYE from the receiver), the caller hears it once.
  link.done.then((report) => {
    if (hooks.done) hooks.done({ report, records: R.records, switches: R.switches, routes, why: R.final ? R.final.why : report.stopReason });
  });

  function status() {
    const c = link.state.conn;
    const resumes = S.resumes.slice(-5).map((r) => r.downMs);
    return {
      tag,
      state: link.state.status,
      phase: c ? c.phase : 'down',
      route: R.url || routes[R.route],
      made: feedSrc.available(),
      durable: feed.acked,
      backlog: feedSrc.available() - feed.acked,
      drops: S.drops.length,
      lastDrop: S.drops.length ? S.drops[S.drops.length - 1] : null,
      resumes,
      resent: S.resent,
      lost: S.lost,
      ackP50: pct(S.ackIntervals.slice(-600), 50),
      switches: R.switches.length,
      records: R.records.length,
      upMs: Date.now() - t0,
    };
  }

  return { tick, stop, status, link, records: R.records, done: link.done };
}
