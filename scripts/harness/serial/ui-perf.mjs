// Area `perf` of the serial monitor's `npm run ui` (S6b): the budgets of performance.md that no other area measures,
// in the real page, so `npm run perf` (perf.mjs) has a number for every budget:
//  - B-START: five cold loads, each in a fresh context: interactive (the lab board's card has React's handlers) from the
//    navigation's start, then the first line drawn after a click on the card; the median of the five.
//  - B-RATE in the page: the fire hose example followed for PERF_SECONDS (60, or 600 with `perf.mjs --long`) at full
//    speed and then with the page's CPU slowed 4× (CDP Emulation.setCPUThrottlingRate; CDP cannot slow a worker, so the
//    worker's 4× is check-worker.mjs's spin): frames, every kept line equal to the fire hose's line n, the backlog.
//  - B-TYPE: input to paint (keydown's timeStamp to the task after the next frame) for keys typed into the send bar and
//    the find field while the fire hose streams; Event Timing's entries of 16 ms and more counted beside it.
//  - B-MEM: the page's and its worker's heaps with their array buffers (CDP Runtime.getHeapUsage after a GC) with 1 M
//    fire hose lines held, above the same page on its start screen.
//  - B-TIME: the lab board through the fake port with each chunk's hand-over time to the reader (fakeSerial `sentLog`):
//    the stamps' resolution and what the page adds (stamp − hand-over), while the tab is shown.

import { record, timeLimit } from './lib.mjs';
import { f1, mirrorOf, openArea, pct, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const G = 'perf';
const SECONDS = Number(process.env.PERF_SECONDS || 60);
const HOSE = 'dev-fire-hose';
const median = (a) => pct(a, 50);
const frameText = (fr) => `${fr.length} frames: p50 ${f1(pct(fr, 50))}, p95 ${f1(pct(fr, 95))}, max ${f1(Math.max(...fr))} ms`;
const MB = 1 << 20;

/** B-START's probe: the time (performance.now, from the navigation's start) the lab board's card can take a click. */
function interactiveProbe() {
  const t = { inter: -1 };
  window.__perfStart = t;
  const poll = () => {
    const el = document.querySelector('[data-device=lab-board]');
    if (el && Object.keys(el).some((k) => k.startsWith('__reactProps'))) {
      t.inter = performance.now();
      return;
    }
    setTimeout(poll, 4);
  };
  poll();
}

async function startRuns(browser, base, bundle) {
  const inter = [], stream = [];
  for (let i = 0; i < 5; i++) {
    const { context, page } = await openArea(browser, base, G, { bundle, init: interactiveProbe });
    try {
      const t = await waitFor(page, () => page.evaluate(() => (window.__perfStart.inter >= 0 ? window.__perfStart.inter : 0)), 15000, 20);
      inter.push(t || NaN);
      stream.push(await page.evaluate(() => new Promise((res) => {
        const t0 = performance.now();
        document.querySelector('[data-device=lab-board]').click();
        const tick = () => {
          const rows = [...document.querySelectorAll('[data-testid=serial-rows] > div')].filter((r) => !r.hidden && (r.children[2]?.textContent ?? '').length > 0);
          if (rows.length) res(performance.now() - t0);
          else if (performance.now() - t0 > 5000) res(NaN);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      })));
    } finally {
      await context.close();
    }
  }
  record(G, 'B-START: interactive (median of 5 cold loads)', median(inter) <= 1500, `${f1(median(inter))} ms (≤ 1500); runs ${inter.map(f1).join(', ')}`);
  record(G, 'B-START: an example streams after its card is clicked (median of 5)', median(stream) <= 300, `${f1(median(stream))} ms (≤ 300); runs ${stream.map(f1).join(', ')}`);
}

/** The page's and its worker's heap (used + embedder + array buffers) after a GC on each, by CDP. */
export async function memory(browser, page) {
  const ps = await page.context().newCDPSession(page);
  const { targetInfo } = await ps.send('Target.getTargetInfo');
  await ps.send('HeapProfiler.collectGarbage');
  const pageHeap = await ps.send('Runtime.getHeapUsage');
  const bs = await browser.newBrowserCDPSession();
  const { targetInfos } = await bs.send('Target.getTargets');
  const workers = targetInfos.filter((x) => x.type === 'worker' && x.browserContextId === targetInfo.browserContextId);
  const heaps = [];
  for (const t of workers) {
    const { sessionId } = await bs.send('Target.attachToTarget', { targetId: t.targetId, flatten: false });
    const replies = new Map();
    bs.on('Target.receivedMessageFromTarget', (e) => {
      if (e.sessionId !== sessionId) return;
      const m = JSON.parse(e.message);
      replies.get(m.id)?.(m);
    });
    const call = (id, method) => timeLimit(new Promise((r) => {
      replies.set(id, r);
      void bs.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params: {} }) });
    }), 15000, method);
    await call(1, 'HeapProfiler.collectGarbage');
    const m = await call(2, 'Runtime.getHeapUsage');
    if (m.result) heaps.push(m.result);
    await bs.send('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
  await bs.detach().catch(() => {});
  await ps.detach().catch(() => {});
  const size = (h) => (h.usedSize ?? 0) + (h.embedderHeapUsedSize ?? 0) + (h.backingStorageSize ?? 0);
  const w = heaps.reduce((s, h) => s + size(h), 0);
  return { page: size(pageHeap) / MB, worker: w / MB, total: (size(pageHeap) + w) / MB, workers: heaps.length };
}

/** Every kept fire hose line equal to its sequence's line (an offset found from the first), and the backlog: the
 * spread of (stamp − line/15 ms) over [a, b), the worker's lag behind the device (check-worker's measure); `perMs`:
 * the hose's lines per ms (soak.mjs runs it at a tenth). */
export function verifyHose(page, ranges, id = HOSE, perMs = 15) {
  return page.evaluate(async ([id, rs, perMs]) => {
    const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const RING = A + A;
    const line = (seq) => `${String(seq).padStart(10, '0')} ${RING.slice(seq % A.length, (seq % A.length) + 55)}`;
    const m = window.__serial.client.mirrors.get(id);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let bad = -1, checked = 0, off = null;
    const late = rs.map(() => ({ min: Infinity, max: -Infinity }));
    for (let base = Math.floor(m.first / 4096) * 4096; base < m.end && bad < 0; base += 4096) {
      const a = Math.max(base, m.first), b = Math.min(base + 4096, m.end);
      m.want(a, b);
      for (let k = 0; k < 400 && !(m.has(a) && m.has(b - 1)); k++) await sleep(10);
      for (let n = a; n < b; n++) {
        if (!m.has(n)) { bad = n; break; }
        const text = m.text(n);
        if (off === null) off = Number(text.slice(0, 10)) - n;
        if (text !== line(n + off)) { bad = n; break; }
        checked++;
        const l = m.time(n) - (n + off) / perMs;
        rs.forEach(([x, y], i) => {
          if (n >= x && n < y) {
            if (l < late[i].min) late[i].min = l;
            if (l > late[i].max) late[i].max = l;
          }
        });
      }
    }
    return { bad, checked, first: m.first, end: m.end, off, backlog: late.map((x) => x.max - x.min) };
  }, [id, ranges, perMs]);
}

/** B-TYPE's probe: keydown's timeStamp to the task after the next frame; Event Timing entries ≥ 16 ms. */
function typeProbe(page) {
  return page.evaluate(() => {
    const P = (window.__typeProbe = { d: [], slow: [] });
    addEventListener('keydown', (e) => {
      const t = e.timeStamp;
      requestAnimationFrame(() => {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => P.d.push(performance.now() - t);
        ch.port2.postMessage(0);
      });
    }, true);
    try {
      new PerformanceObserver((l) => {
        for (const x of l.getEntries()) if (/^key|^input|^beforeinput/.test(x.name)) P.slow.push(Math.round(x.duration));
      }).observe({ type: 'event', durationThreshold: 16 });
    } catch {
      // no Event Timing
    }
  });
}

async function typeIn(page, sel, text) {
  await page.click(sel);
  await page.evaluate(() => {
    window.__typeProbe.d = [];
    window.__typeProbe.slow = [];
  });
  for (const ch of text) {
    await page.keyboard.type(ch);
    await page.waitForTimeout(60 + Math.random() * 40);
  }
  await page.waitForTimeout(300);
  return page.evaluate(() => ({ d: window.__typeProbe.d.slice(), slow: window.__typeProbe.slow.slice() }));
}

/** Input to paint "≤ 16 ms" read as B-LATENCY reads "≤ 1 frame (≤ 20 ms)": keydown's timeStamp to the end of the frame
 * after it, p95 ≤ 20 ms (a key at a random point of a 16.7 ms frame cannot be painted sooner; D335). */
const typeOk = (d) => d.length >= 10 && pct(d, 95) <= 20;
const typeText = (r) => `${r.d.length} keys: p50 ${f1(pct(r.d, 50))}, p95 ${f1(pct(r.d, 95))}, max ${f1(Math.max(...r.d))} ms; Event Timing ≥ 16 ms: ${r.slow.length}${r.slow.length ? ` (${r.slow.slice(0, 6).join(', ')} ms)` : ''}`;

async function rateRuns(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { probe: true, bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.waitForTimeout(1500);
    const empty = await memory(browser, page);
    await page.click('[data-device=fire-hose]');
    await waitFor(page, async () => ((await mirrorOf(page, HOSE))?.size ?? 0) > 20000, 15000);

    // B-RATE at full speed (and long enough for B-MEM's 1 M lines: 70 s at 15 000 lines/s).
    const secs1 = Math.max(SECONDS, 70);
    const a1 = (await mirrorOf(page, HOSE)).end;
    // The backlog: each batch's oldest and newest row with its stamp (window 0 at full speed, 1 at 4×).
    await page.evaluate((id) => {
      const B = (window.__perfBatch = { w: 0, pts: [[], []] });
      window.__perfBatchOff = window.__serial.client.on('batch', (b) => {
        for (const x of b.sources) {
          const r = x.rows;
          if (x.id !== id || !r || !r.count || B.w < 0) continue;
          B.pts[B.w].push(r.base, r.time[0], r.base + r.count - 1, r.time[r.count - 1]);
        }
      });
    }, HOSE);
    await page.evaluate(() => {
      window.__serialProbe.lat = [];
      window.__serialProbe.last = -1;
    });
    await startFrames(page);
    await page.waitForTimeout(secs1 * 1000);
    const fr1 = await stopFrames(page);
    const lat1 = await page.evaluate(() => window.__serialProbe.lat.slice());
    const b1 = (await mirrorOf(page, HOSE)).end;
    await page.evaluate(() => (window.__perfBatch.w = -1));

    // B-TYPE while it streams: the send bar, then the find field.
    await typeProbe(page);
    const send = await typeIn(page, '[data-testid=serial-send-field]', 'sine 2000 and a longer line of text');
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await page.focus('[data-testid=serial-scroller]');
    await page.keyboard.press('Control+f');
    await page.waitForSelector('[data-testid=serial-find-field]');
    const find = await typeIn(page, '[data-testid=serial-find-field]', 'xyz0123456789');
    await page.keyboard.press('Escape');
    record(G, 'B-TYPE: the send bar at B-RATE (input to paint)', typeOk(send.d), `${typeText(send)} (p95 ≤ 20, the next frame)`);
    record(G, 'B-TYPE: the find field at B-RATE (input to paint)', typeOk(find.d), `${typeText(find)} (p95 ≤ 20, the next frame)`);

    // B-RATE with the page's CPU slowed 4×.
    const ps = await page.context().newCDPSession(page);
    await page.focus('[data-testid=serial-scroller]');
    await page.keyboard.press('End');
    await page.waitForTimeout(1000);
    const a4 = (await mirrorOf(page, HOSE)).end;
    // The slow-down's calibration: one fixed loop timed at 1× and at 4× (best of 3 each).
    const spin = () => page.evaluate(() => {
      let best = Infinity, x = 0;
      for (let k = 0; k < 3; k++) {
        const t = performance.now();
        for (let i = 0; i < 3e6; i++) x = (x * 31 + i) | 0;
        best = Math.min(best, performance.now() - t);
      }
      return best + (x === 0.5 ? 1 : 0);
    });
    const spin1 = await spin();
    await ps.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const factor = (await spin()) / spin1;
    await page.evaluate(() => {
      window.__perfBatch.w = 1;
      window.__serialProbe.lat = [];
      window.__serialProbe.last = -1;
    });
    await startFrames(page);
    await page.waitForTimeout(SECONDS * 1000);
    const fr4 = await stopFrames(page);
    const lat4 = await page.evaluate(() => window.__serialProbe.lat.slice());
    await ps.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await ps.detach().catch(() => {});
    const b4 = (await mirrorOf(page, HOSE)).end;
    const pts = await page.evaluate(() => {
      window.__perfBatchOff();
      return window.__perfBatch.pts;
    });

    await page.evaluate((id) => window.__serial.client.closeSource(id), HOSE);
    await waitFor(page, async () => (await mirrorOf(page, HOSE))?.state === 'closed', 10000);
    const v = await verifyHose(page, []);
    // stamp − line/15 ms over each window's batches (the line's sequence = line + v.off), max − min
    const backlog = pts.map((a) => {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < a.length; i += 2) {
        const l = a[i + 1] - (a[i] + v.off) / 15;
        lo = Math.min(lo, l);
        hi = Math.max(hi, l);
      }
      return hi - lo;
    });
    const okLines = v.bad < 0 && v.checked === v.end - v.first && v.end >= b4;
    const lostText = `${v.checked} kept lines of ${v.end} (${v.first}…${v.end - 1}) ${v.bad < 0 ? 'each equal to the fire hose\'s line' : `differ at ${v.bad}`}`;
    record(G, `B-RATE in the page: ${secs1} s followed, no byte lost, backlog < 1 s`, okLines && backlog[0] < 1000,
      `${b1 - a1} lines in the window (${f1(((b1 - a1) * 67) / 1e6 / secs1)} MB/s); ${lostText}; backlog ${f1(backlog[0])} ms over ${pts[0].length / 4} batches`);
    record(G, `B-RATE in the page: frames ≤ 20 ms p95`, pct(fr1, 95) <= 20, `${frameText(fr1)} (p95 ≤ 20)`);
    record(G, `B-LATENCY at B-RATE in the page (${secs1} s)`, pct(lat1, 95) <= 20, `${lat1.length} frames with new lines: p50 ${f1(pct(lat1, 50))}, p95 ${f1(pct(lat1, 95))}, max ${f1(Math.max(...lat1))} ms (p95 ≤ 20)`);
    record(G, `B-RATE 4× in the page: ${SECONDS} s, no byte lost, backlog < 1 s`, okLines && backlog[1] < 1000, `${b4 - a4} lines (${f1(((b4 - a4) * 67) / 1e6 / SECONDS)} MB/s); backlog ${f1(backlog[1])} ms over ${pts[1].length / 4} batches (page slowed 4× by CDP; the worker's 4× is check-worker's)`);
    // 33 ms is two 60 Hz frames (D14: the view may paint every second frame); 33.4 counts as that vsync interval.
    record(G, 'B-RATE 4× in the page: frames ≤ 33 ms p95', factor > 3 && pct(fr4, 95) <= 33.4, `${frameText(fr4)} (≤ 33, two vsync intervals); the page's CPU ${f1(factor)}× slower (a fixed loop)`);
    record(G, 'B-RATE 4× in the page: lines on screen behind their stamps (measured, no budget)', null, `p50 ${f1(pct(lat4, 50))}, p95 ${f1(pct(lat4, 95))}, max ${f1(Math.max(...lat4))} ms over ${lat4.length} frames`);

    // B-MEM: 1 M lines held (the store's default limit), page and worker above the empty page.
    const held = await mirrorOf(page, HOSE);
    const full = await memory(browser, page);
    const above = full.total - empty.total;
    // The fire hose's lines are 66 characters; 80-character lines would add 14 bytes a line to the text held.
    const est80 = above + (held.size * 14) / MB;
    record(G, 'B-MEM: 1 M lines held, page and worker ≤ 400 MB above the empty page', held.size >= 1_000_000 && est80 <= 400,
      `${held.size} lines of 66 characters: ${f1(above)} MB above the empty page (page ${f1(full.page - empty.page)}, worker ${f1(full.worker - empty.worker)} MB in ${full.workers} worker(s); empty page ${f1(empty.total)} MB); with 80-character lines about ${f1(est80)} MB`);
  } finally {
    await context.close();
  }
}

async function timeRuns(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle, fake: { sentLog: true } });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.evaluate(() => window.__fakeSerial.choose(0));
    await page.click('[data-testid=serial-port-menu]');
    await page.click('[data-testid=serial-menu-connect]');
    const src = await waitFor(page, () => page.evaluate(() => window.__serial.sources().find((s) => s.kind === 'port')?.id ?? null), 10000);
    await page.waitForTimeout(45_000);
    const r = await page.evaluate((id) => {
      const sent = window.__fakeSerial.sent(0);
      const m = window.__serial.client.mirrors.get(id);
      // The status lines (one chunk each, "Internal, …" with CRLF) in order on both sides.
      const at = [];
      for (let i = 0; i < sent.length; i += 2) if (/^Internal, .*\r\n$/.test(sent[i + 1])) at.push([sent[i], sent[i + 1].slice(0, -2)]);
      const d = [], fr = [];
      let k = 0, wrong = 0;
      for (let n = m.first; n < m.end && k < at.length; n++) {
        if (!m.has(n) || !m.text(n).startsWith('Internal, ')) continue;
        if (m.text(n) !== at[k][1]) wrong++;
        d.push(m.time(n) - at[k][0]);
        fr.push(m.time(n) % 1);
        k++;
      }
      return { d, fr, sent: sent.length / 2, lines: m.end, wrong };
    }, src);
    const frac = r.fr.filter((x) => x > 0 && x < 1).length;
    record(G, 'B-TIME: stamps finer than 1 ms', r.fr.length >= 20 && frac >= r.fr.length / 2, `${frac} of ${r.fr.length} status-line stamps carry a fraction of a ms (performance.now in the worker)`);
    record(G, 'B-TIME: what the page adds to a line\'s time, shown (≤ 2 ms p99)', r.d.length >= 20 && pct(r.d, 99) <= 2 && Math.min(...r.d) >= 0 && r.wrong === 0,
      `${r.d.length} status lines: stamp − hand-over to the reader p50 ${r.d.length ? pct(r.d, 50).toFixed(3) : 'NaN'}, p99 ${r.d.length ? pct(r.d, 99).toFixed(3) : 'NaN'}, max ${f1(Math.max(...r.d))} ms (${r.sent} chunks sent, ${r.lines} lines, ${r.wrong} paired with another text)`);
  } finally {
    await context.close();
  }
}

export async function runPerf(browser, base, bundle) {
  for (const [name, run] of [['B-START', startRuns], ['B-RATE, B-TYPE, B-MEM', rateRuns], ['B-TIME', timeRuns]]) {
    try {
      await run(browser, base, bundle);
    } catch (e) {
      record(G, `${name} ran to the end`, false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' | '));
    }
  }
}

