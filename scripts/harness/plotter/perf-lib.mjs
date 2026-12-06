// Measuring helpers of the plotter's `npm run perf` (docs/plotter/performance.md §4): the init script every perf
// page carries (long tasks, the autosave's timer callback and IndexedDB put, the "Loaded" toast, the first drawn
// canvas), frames driven inside the page with a Chromium trace for each frame's main-thread time, the COOP/COEP
// proxy for `performance.measureUserAgentSpecificMemory()`, the first-load JavaScript of a route, and statistics.

import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { CANVAS } from './ui-lib.mjs';

/**
 * Added to every perf page before its own scripts (`context.addInitScript(PERF_INIT, { watchDraw })`):
 * - `__lt`: every `longtask` entry `{ s, d }` (start, duration in ms, page clock).
 * - `__saves`: every run of a 800 ms timer callback `{ at, dur, threw }`: the plotter's autosave is the only 800 ms
 *   timer (usePlotterSession.ts `setTimeout(…, 800)`); since P1b its callback builds the workspace JSON without samples.
 * - `__puts`: every `IDBObjectStore.put` call `{ at, dur, len, bytes }` (the autosave's IndexedDB writes; the call's
 *   own time holds the structured clone of the value; `len` is a string's length (the workspace JSON), else -1;
 *   `bytes` an ArrayBuffer's size (a chunk of samples, P1b), else 0).
 * - `__loadedAt`: page time when a toast with "Loaded" first appears after `__loadedAt` was reset to null;
 *   `__loadDrawnAt`: two animation frames later (the base canvas effect of that commit has run by then).
 * - `__previewAt` (P4b): page time when the load panel's early overview first appears after it was reset to null.
 * - `watchDraw`: `__drawnAt`, page time of the first animation frame whose base canvas has trace colours.
 */
export function PERF_INIT({ watchDraw = false } = {}) {
  window.__lt = [];
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  } catch { /* no longtask: the rows say so */ }
  window.__saves = [];
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => (ms === 800 && typeof fn === 'function'
    ? st(() => {
      const t = performance.now();
      let threw = null;
      try { fn(...a); } catch (e) { threw = String(e).slice(0, 120); }
      window.__saves.push({ at: t, dur: performance.now() - t, threw });
    }, ms)
    : st(fn, ms, ...a));
  window.__puts = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...a) {
    const t = performance.now();
    try { return put.apply(this, a); } finally { window.__puts.push({ at: t, dur: performance.now() - t, len: typeof a[0] === 'string' ? a[0].length : -1, bytes: a[0] instanceof ArrayBuffer ? a[0].byteLength : 0 }); }
  };
  window.__loadedAt = null;
  window.__previewAt = null;
  const seen = () => {
    // P4b: the load panel's early overview (the first picture of the data while the file arrives).
    if (window.__previewAt === null && document.querySelector('[data-testid=plotter-load-preview]')) window.__previewAt = performance.now();
    if (window.__loadedAt === null && [...document.querySelectorAll('[role=status]')].some((e) => /Loaded/.test(e.textContent))) {
      window.__loadedAt = performance.now();
      window.__loadDrawnAt = null;
      requestAnimationFrame(() => requestAnimationFrame(() => { window.__loadDrawnAt = performance.now(); }));
    }
  };
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true }));
  if (watchDraw) {
    window.__drawnAt = null;
    const poll = () => {
      const c = document.querySelector('[data-testid=plotter-canvas-stage] canvas');
      if (c && c.width > 0) {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 0 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) n++;
        if (n > 300) { window.__drawnAt = performance.now(); return; }
      }
      if (performance.now() < 30000) requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  }
}

// --- statistics -----------------------------------------------------------------------------------------------
export const q = (xs, f) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : NaN; };
export const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
export const ms = (v) => (!Number.isFinite(v) ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : v >= 100 ? `${v.toFixed(0)} ms` : `${v.toFixed(1)} ms`);

/** Long tasks of the page with start in [from, to] (page clock): `{ count, max, total }`. */
export async function longTasks(page, from = 0, to = Infinity) {
  const lt = await page.evaluate(() => window.__lt);
  const ds = lt.filter((e) => e.s >= from && e.s <= to).map((e) => e.d);
  return { count: ds.length, max: ds.length ? Math.max(...ds) : 0, total: ds.reduce((a, b) => a + b, 0) };
}

/** Waits until an autosave callback ran after page time `after` (limit `limit` ms); returns it or null. */
export async function waitSave(page, after, limit = 90000) {
  try {
    await page.waitForFunction((t) => window.__saves.some((s) => s.at > t), after, { timeout: limit, polling: 250 });
    return page.evaluate((t) => window.__saves.find((s) => s.at > t), after);
  } catch { return null; }
}

export const now = (page) => page.evaluate(() => performance.now());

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
 * Drives `kind` ('pan': a Shift+wheel of ±40 on the plot, which pans X without history, PlotCanvasStage.tsx; 'hover':
 * a pointermove across the plot) once per animation frame, `frames` times or until `limitMs` passes, under a trace.
 * Each frame is the time between two of the harness's rAF callbacks (`pf:<i>` marks in the trace); its main-thread
 * work is the sum of the renderer main thread's `RunTask` time inside it. The first two frames are warm-up and left
 * out when there are more than ten. Returns `{ n, work: [ms], raf: [ms], wallMs }`.
 */
export async function driveFrames(page, kind, frames = 120, limitMs = 45000) {
  await page.locator(CANVAS).scrollIntoViewIfNeeded();
  const b = await page.locator(CANVAS).boundingBox();
  await page.evaluate(() => window.__plotter?.frameTimes?.());
  const { out, events } = await traced(page, () => page.evaluate(async ([k, n, limit, x, y, w, h]) => {
    const el = document.querySelector('[data-testid=plotter-canvas]');
    const t0 = performance.now();
    let i = 0;
    await new Promise((res) => {
      const step = () => {
        performance.mark(`pf:${i}`);
        if (i >= n || performance.now() - t0 > limit) {
          if (k === 'touchpan') for (const id of [11, 12]) el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: id, pointerType: 'touch' }));
          return res();
        }
        const cx = x + w * (0.5 + 0.3 * Math.sin(i / 9));
        // 'touchpan' (U5b): two fingers 120 px apart drag across the plot (pointer events as a phone sends them).
        const touch = (type, id, px) => el.dispatchEvent(new PointerEvent(type, { clientX: px, clientY: y + h * 0.5, bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 11 }));
        if (k === 'touchpan') {
          const off = w * 0.25 * Math.sin(i / 9);
          if (i === 0) { touch('pointerdown', 11, x + w / 2 - 60); touch('pointerdown', 12, x + w / 2 + 60); }
          touch('pointermove', 11, x + w / 2 - 60 + off);
          touch('pointermove', 12, x + w / 2 + 60 + off);
        } else if (k === 'pan') el.dispatchEvent(new WheelEvent('wheel', { deltaY: (Math.floor(i / 30) % 2 ? -40 : 40), shiftKey: true, clientX: x + w / 2, clientY: y + h / 2, bubbles: true, cancelable: true }));
        else el.dispatchEvent(new PointerEvent('pointermove', { clientX: cx, clientY: y + h * 0.45, bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
        i++;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    // The core's own drawing time per frame (`frame.ms`, P3c3b): in the worker it is not main-thread work.
    return { n: i, wallMs: performance.now() - t0, core: window.__plotter?.frameTimes?.() ?? [], host: window.__plotter?.kind ?? null };
  }, [kind, frames, limitMs, b.x, b.y, b.width, b.height]));
  const marks = events.filter((e) => /^pf:\d+$/.test(e.name)).sort((a, c) => a.ts - c.ts);
  if (marks.length < 2) return { n: 0, work: [], raf: [], wallMs: out.wallMs, core: out.core, host: out.host };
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
  return { n: work.length - skip, work: work.slice(skip), raf: raf.slice(skip), wallMs: out.wallMs, core: out.core, host: out.host };
}

/** p50/p95/p99 of the work and the rAF intervals of `driveFrames`. */
export function frameStats(r) {
  const core = r.core ?? [];
  return { frames: r.n, work50: q(r.work, 0.5), work95: q(r.work, 0.95), work99: q(r.work, 0.99), raf50: q(r.raf, 0.5), raf95: q(r.raf, 0.95), raf99: q(r.raf, 0.99), wall: r.wallMs, coreFrames: core.length, core50: q(core, 0.5), core95: q(core, 0.95), host: r.host };
}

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

/** Every `/_next/static/**.js` the route's HTML references, fetched from the server and gzipped at level 9 (the
 * method of notes-S0.md "First-load size"). Returns `{ scripts, raw, gzip }` in bytes. */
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
