// Measuring helpers of the FFT tool's `npm run perf` (docs/fft/performance.md §4). The generic parts are copied from the
// plotter harness's perf-lib.mjs (statistics, long tasks, frames timed by a Chromium trace, the COOP/COEP proxy for
// `performance.measureUserAgentSpecificMemory()`, memory after a forced GC, first-load JavaScript, a hard time limit);
// it is not imported, since that file loads the plotter's ui-lib and its own install (notes-S1b). The FFT parts: the
// init script records the shell's data-* changes (`__sh`) with the next frame's time, and frames drive `mousemove`,
// the event the FFT plot's hover listens to (PlotStage.tsx `onMouseMove`).

import http from 'node:http';
import { gzipSync } from 'node:zlib';

export const CANVAS = '[data-testid=fft-plot] canvas';

/**
 * Added to every perf page before its own scripts (`context.addInitScript(PERF_INIT)`):
 * - `__lt`: every `longtask` entry `{ s, d }` (start, duration in ms, page clock);
 * - `__sh`: every change of the FFT shell's state attributes `{ t, a, full, n, window, est, active, ms, painted }`
 *   (`a` = data-analysing, `ms` = the analysis's own time, `painted` = the next animation frame after the change).
 * The observer watches only those attributes, so hover and drawing add no work to it.
 */
export function PERF_INIT() {
  window.__lt = [];
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  } catch { /* no longtask: the rows say so */ }
  window.__sh = [];
  let last = '';
  const look = () => {
    const e = document.querySelector('[data-testid=fft-shell]');
    if (!e) return;
    const d = e.dataset;
    const key = [d.analysing, d.full, d.n, d.window, d.estimator, d.active, d.ms, d.result].join('|');
    if (key === last) return;
    last = key;
    const rec = { t: performance.now(), a: d.analysing, full: Number(d.full), n: Number(d.n), window: d.window, est: d.estimator, active: d.active, ms: Number(d.ms), painted: null };
    window.__sh.push(rec);
    requestAnimationFrame(() => { rec.painted = performance.now(); });
  };
  const attributeFilter = ['data-analysing', 'data-full', 'data-n', 'data-window', 'data-estimator', 'data-active', 'data-ms', 'data-result'];
  const start = () => {
    new MutationObserver(look).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter, childList: true });
    look();
  };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
}

// --- statistics -----------------------------------------------------------------------------------------------
export const q = (xs, f) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : NaN; };
export const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
export const ms = (v) => (!Number.isFinite(v) ? '–' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : v >= 100 ? `${v.toFixed(0)} ms` : `${v.toFixed(1)} ms`);

export const now = (page) => page.evaluate(() => performance.now());

/** Long tasks of the page with start in [from, to] (page clock): `{ count, max, total }`. */
export async function longTasks(page, from = 0, to = Infinity) {
  const lt = await page.evaluate(() => window.__lt);
  const ds = lt.filter((e) => e.s >= from && e.s <= to).map((e) => e.d);
  return { count: ds.length, max: ds.length ? Math.max(...ds) : 0, total: ds.reduce((a, b) => a + b, 0) };
}

/**
 * Waits (limit `limit` ms) for the first shell record after page time `t0` that is settled (`a === '0'`, after a
 * record with `a === '1'` since `t0` unless `needBusy` is false) and satisfies `pred` (a function source over `r`),
 * then for its painted frame. Returns the record or null.
 */
export async function settledAfter(page, t0, { pred = 'true', needBusy = true, limit = 120_000 } = {}) {
  const fn = `(() => {
    const t0 = ${t0};
    const recs = window.__sh.filter((r) => r.t > t0);
    let busy = ${needBusy ? 'false' : 'true'};
    for (const r of recs) {
      if (r.a === '1') busy = true;
      else if (busy && r.painted !== null && ((r) => ${pred})(r)) return r;
    }
    return null;
  })()`;
  try {
    const h = await page.waitForFunction(fn, null, { timeout: limit, polling: 20 });
    return await h.jsonValue();
  } catch { return null; }
}

// --- frames: driven inside the page, timed by a Chromium trace ------------------------------------------------

/**
 * Runs `fn` while Chromium traces the page's renderer, then returns `{ out, events }` (trace events of the main
 * thread's tasks, `RunTask`, and the page's `performance.mark` calls).
 */
export async function traced(page, fn) {
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  cdp.on('Tracing.dataCollected', (e) => { for (const x of e.value) if (x.name === 'RunTask' || x.cat === 'blink.user_timing') events.push(x); });
  const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-devtools.timeline', 'blink.user_timing'], recordMode: 'recordAsMuchAsPossible' }, transferMode: 'ReportEvents' });
  let out;
  try { out = await fn(); } finally {
    await cdp.send('Tracing.end').catch(() => {});
    await Promise.race([done, new Promise((r) => setTimeout(r, 20000))]);
    await cdp.detach().catch(() => {});
  }
  return { out, events };
}

/**
 * Runs `fn` under a trace between two marks and returns `{ out, busy }`: `busy` is the renderer main thread's `RunTask`
 * time between the marks (ms), the main-thread work of what `fn` started, whether or not it made a long task.
 */
export async function mainThreadBusy(page, fn) {
  const { out, events } = await traced(page, async () => {
    await page.evaluate(() => performance.mark('mb:0'));
    const r = await fn();
    await page.evaluate(() => performance.mark('mb:1'));
    return r;
  });
  const m0 = events.find((e) => e.name === 'mb:0');
  const m1 = events.find((e) => e.name === 'mb:1');
  if (!m0 || !m1) return { out, busy: NaN };
  let busy = 0;
  for (const e of events) {
    if (e.name !== 'RunTask' || e.ph !== 'X' || e.pid !== m0.pid || e.tid !== m0.tid) continue;
    const s = e.ts, z = e.ts + (e.dur ?? 0);
    if (z > m0.ts && s < m1.ts) busy += Math.min(z, m1.ts) - Math.max(s, m0.ts);
  }
  return { out, busy: busy / 1000 };
}

/**
 * Moves the mouse across the FFT plot once per animation frame (a `mousemove` on its canvas, which is what the hover
 * listens to), `frames` times or until `limitMs` passes, under a trace. Each frame is the time between two of the
 * harness's rAF callbacks (`pf:<i>` marks); its main-thread work is the sum of the renderer main thread's `RunTask` time
 * inside it. The first two frames are warm-up and left out when there are more than ten. Returns `{ n, work, raf, wallMs }`.
 */
export async function driveHover(page, frames = 120, limitMs = 45000) {
  await page.locator(CANVAS).scrollIntoViewIfNeeded();
  const b = await page.locator(CANVAS).boundingBox();
  const { out, events } = await traced(page, () => page.evaluate(async ([sel, n, limit, x, y, w, h]) => {
    const el = document.querySelector(sel);
    const t0 = performance.now();
    let i = 0;
    await new Promise((res) => {
      const step = () => {
        performance.mark(`pf:${i}`);
        if (i >= n || performance.now() - t0 > limit) return res();
        const cx = x + w * (0.5 + 0.4 * Math.sin(i / 9));
        el.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: y + h * 0.45, bubbles: true, cancelable: true }));
        i++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    el.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
    return { n: i, wallMs: performance.now() - t0 };
  }, [CANVAS, frames, limitMs, b.x, b.y, b.width, b.height]));
  return perFrame(out, events);
}

/**
 * B-PAN (U2b-1): `frames` animation frames of wheel steps over the plot, one per frame: Ctrl+wheel zooms X in and out
 * about a moving pointer, Shift+wheel pans, Alt+wheel moves Y (U8b, D41: pans it), in turn; each frame's main-thread work as `driveHover`.
 */
export async function drivePan(page, frames = 120, limitMs = 45000) {
  await page.locator(CANVAS).scrollIntoViewIfNeeded();
  const b = await page.locator(CANVAS).boundingBox();
  const { out, events } = await traced(page, () => page.evaluate(async ([sel, n, limit, x, y, w, h]) => {
    const el = document.querySelector(sel);
    const wrap = el.parentElement;
    const d0 = Number(wrap.dataset.drawn ?? 0);
    const t0 = performance.now();
    let i = 0;
    await new Promise((res) => {
      const step = () => {
        performance.mark(`pf:${i}`);
        if (i >= n || performance.now() - t0 > limit) return res();
        const cx = x + w * (0.5 + 0.3 * Math.sin(i / 11));
        const k = i % 8;
        // Four zoom steps in, a pan, four out (as a visitor's wheel goes), an Alt step of Y now and then (U8b: a pan).
        const ctrlKey = k < 3 || (k > 4 && k < 8);
        const deltaY = k < 3 ? -100 : k === 3 ? 100 : k === 4 ? (i % 16 < 8 ? -100 : 100) : 100;
        el.dispatchEvent(new WheelEvent('wheel', { clientX: cx, clientY: y + h * 0.45, deltaY, ctrlKey, shiftKey: k === 3, altKey: k === 4, bubbles: true, cancelable: true }));
        i++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return { n: i, wallMs: performance.now() - t0, draws: Number(wrap.dataset.drawn ?? 0) - d0 };
  }, [CANVAS, frames, limitMs, b.x, b.y, b.width, b.height]));
  return perFrame(out, events);
}

/**
 * B-PHONE (U5b-1): a two-finger pan on the phone's plot, `frames` animation frames with one move of each finger per
 * frame (pointer events of type touch dispatched on the canvas, as a phone's touches reach it; capturing a scripted
 * pointer fails and the page ignores that): the fingers 60 px apart, their centre swinging ±30 % of the plot's width
 * along X (the pan locks to X once the centre leaves the slop); each frame's main-thread work as `driveHover`. The
 * fingers lift after the last frame measured, so the gesture's one zoom-history entry is not in the frames.
 */
export async function driveTouchPan(page, frames = 120, limitMs = 45000) {
  await page.locator(CANVAS).scrollIntoViewIfNeeded();
  const b = await page.locator(CANVAS).boundingBox();
  const { out, events } = await traced(page, () => page.evaluate(async ([sel, n, limit, x, y, w, h]) => {
    const el = document.querySelector(sel);
    const wrap = el.parentElement;
    const d0 = Number(wrap.dataset.drawn ?? 0);
    const cx = x + w / 2, cy = y + h * 0.45;
    const fire = (type, dx) => [0, 1].forEach((k) => el.dispatchEvent(new PointerEvent(type, {
      pointerId: 71 + k, pointerType: 'touch', isPrimary: k === 0, clientX: cx + dx, clientY: cy + (k ? 30 : -30), bubbles: true, cancelable: true,
    })));
    fire('pointerdown', 0);
    const t0 = performance.now();
    let i = 0;
    await new Promise((res) => {
      const step = () => {
        performance.mark(`pf:${i}`);
        if (i >= n || performance.now() - t0 > limit) return res();
        fire('pointermove', w * 0.3 * Math.sin((i + 1) / 11));
        i++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    const draws = Number(wrap.dataset.drawn ?? 0) - d0;
    fire('pointerup', w * 0.3 * Math.sin(i / 11));
    return { n: i, wallMs: performance.now() - t0, draws };
  }, [CANVAS, frames, limitMs, b.x, b.y, b.width, b.height]));
  return perFrame(out, events);
}

/** The main-thread work (ms) and the rAF interval of each frame between the `pf:<i>` marks; two warm-up frames left out. */
function perFrame(out, events) {
  const marks = events.filter((e) => /^pf:\d+$/.test(e.name)).sort((a, c) => a.ts - c.ts);
  if (marks.length < 2) return { n: 0, work: [], raf: [], wallMs: out.wallMs, draws: out.draws };
  const { pid, tid } = marks[0];
  const tasks = events.filter((e) => e.name === 'RunTask' && e.ph === 'X' && e.pid === pid && e.tid === tid).map((e) => [e.ts, e.ts + (e.dur ?? 0)]);
  const work = [], raf = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i].ts, z = marks[i + 1].ts;
    let busy = 0;
    for (const [s, e] of tasks) if (e > a && s < z) busy += Math.min(e, z) - Math.max(s, a);
    work.push(busy / 1000);
    raf.push((z - a) / 1000);
  }
  const skip = work.length > 10 ? 2 : 0;
  return { n: work.length - skip, work: work.slice(skip), raf: raf.slice(skip), wallMs: out.wallMs, draws: out.draws };
}

/** p50/p95/p99 of the work and the rAF intervals of `driveHover`. */
export const frameStats = (r) => ({ frames: r.n, work50: q(r.work, 0.5), work95: q(r.work, 0.95), work99: q(r.work, 0.99), raf50: q(r.raf, 0.5), raf95: q(r.raf, 0.95) });

// --- memory: a proxy that makes the site cross-origin isolated --------------------------------------------------

/**
 * A reverse proxy on `port` in front of `target` that adds `Cross-Origin-Opener-Policy: same-origin` and
 * `Cross-Origin-Embedder-Policy: require-corp` to every response, so the page is cross-origin isolated and
 * `performance.measureUserAgentSpecificMemory()` exists. Returns `{ base, close }`.
 */
export function startIsolatedProxy(target, port) {
  const t = new URL(target);
  const server = http.createServer((req, res) => {
    const p = http.request({ host: t.hostname, port: t.port, path: req.url, method: req.method, headers: { ...req.headers, host: t.host } }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
      r.pipe(res);
    });
    p.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(p);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      base: `http://127.0.0.1:${port}`,
      close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
    }));
  });
}

/** Bytes the page and its workers hold, after a forced garbage collection: the isolated measurement when it exists
 * (split into window and worker), plus the main thread's JS heap (`performance.memory`, precise with the switch). */
export async function memoryNow(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  await cdp.detach().catch(() => {});
  return page.evaluate(async () => {
    const out = { isolated: self.crossOriginIsolated, heap: performance.memory?.usedJSHeapSize ?? NaN, uasm: NaN, window: NaN, worker: NaN };
    if (performance.measureUserAgentSpecificMemory) {
      const m = await Promise.race([performance.measureUserAgentSpecificMemory(), new Promise((r) => setTimeout(() => r(null), 60000))]);
      if (m) {
        out.uasm = m.bytes;
        out.window = 0; out.worker = 0;
        for (const b of m.breakdown) {
          const scope = b.attribution?.[0]?.scope ?? '';
          if (/Worker/.test(scope)) out.worker += b.bytes; else out.window += b.bytes;
        }
      }
    }
    return out;
  });
}

// --- first-load JavaScript --------------------------------------------------------------------------------------

/** Every `/_next/static/**.js` the route's HTML references, fetched from the server and gzipped at level 9 (the method
 * of scripts/harness/site/firstload.mjs). Returns `{ scripts, raw, gzip }` in bytes. */
export async function firstLoadJs(base, route) {
  const html = await (await fetch(base + route)).text();
  const srcs = [...new Set([...html.matchAll(/["'](\/_next\/static\/[^"']+?\.js)["']/g)].map((m) => m[1]))];
  let raw = 0, gzip = 0;
  for (const s of srcs) {
    const buf = Buffer.from(await (await fetch(base + s)).arrayBuffer());
    raw += buf.length;
    gzip += gzipSync(buf, { level: 9 }).length;
  }
  return { scripts: srcs.length, raw, gzip };
}

/** Runs `fn()` with a hard limit: on timeout, `onTimeout()` runs (it closes the page) and `{ timeout: true }` returns. */
export async function withLimit(limit, fn, onTimeout) {
  let timer;
  const t = new Promise((r) => { timer = setTimeout(() => r({ timeout: true }), limit); });
  try {
    const r = await Promise.race([fn().then((v) => ({ value: v }), (e) => ({ error: e })), t]);
    if (r.timeout) await onTimeout?.();
    return r;
  } finally { clearTimeout(timer); }
}
