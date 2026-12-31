// The S4c check's page (check-s4c.mjs, port 3053): the serial client from the compiled lib/serial bundle over its worker
// at /worker.js (the fake Web Serial and the same bundle; every byte a fake device receives is logged in the worker
// with its time, read back with a `__rx` message), and the regex trial over /trial-worker.js.
/* global __serialLib, __fakeSerial */
(function () {
  'use strict';
  const L = __serialLib.load;
  const { SerialClient } = L('serial/client');
  const { RegexTrial } = L('logging/worker/trialClient');
  const CON = { usbVendorId: 0x1209, usbProductId: 0x5e05 };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (what, ok, ms = 10000) => {
    const t0 = performance.now();
    while (!(await ok())) {
      if (performance.now() - t0 > ms) throw new Error(`timed out: ${what}`);
      await sleep(5);
    }
  };
  const hexOf = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const q = (a, p) => {
    if (!a.length) return NaN;
    const s = Float64Array.from(a).sort();
    return s[Math.min(s.length - 1, Math.floor(p * s.length))];
  };

  /** A client over a new worker, the worker itself (for the device log), and every repeat info it reported. */
  async function open() {
    let w = null;
    const c = await SerialClient.open({ spawn: () => (w = new Worker('/worker.js')), loadCore: () => Promise.reject(new Error('no page core here')), journal: false });
    const infos = [];
    c.on('repeats', (list) => infos.push(...list.map((r) => ({ ...r, at: performance.now() }))));
    let n = 0;
    /** Entries the fake devices received since the last call: { t (worker clock), hex }. */
    const devLog = () =>
      new Promise((resolve) => {
        const id = ++n;
        const f = (e) => {
          if (e.data && e.data.type === '__rx' && e.data.id === id) {
            w.removeEventListener('message', f);
            resolve(e.data.log);
          }
        };
        w.addEventListener('message', f);
        w.postMessage({ type: '__rx', id });
      });
    const ended = (id, end) => until(`${id} ${end}`, () => infos.some((r) => r.id === id && r.end === end));
    return { c, infos, devLog, ended };
  }
  const port = (extra = {}) => ({ kind: 'port', ...CON, settings: { baudRate: 115200 }, ...extra });

  /** Groups the log into sends of `size` bytes: each send's first byte time. */
  function sendStarts(log, size) {
    const starts = [];
    let have = 0;
    for (const e of log) {
      if (have === 0) starts.push(e.t);
      have += e.hex.length / 2;
      if (have >= size) have = 0;
    }
    return starts;
  }
  function gapErrors(starts, every) {
    const errs = [];
    for (let i = 1; i < starts.length; i++) errs.push(Math.abs(starts[i] - starts[i - 1] - every));
    return errs;
  }

  /** Repeats timed against the device's receive times: paced (1 ms a character, 3 ms a line) and unpaced. */
  async function repeatTiming() {
    const { c, infos, devLog, ended } = await open();
    const out = {};
    for (const [name, pacing, every, count] of [['paced', { char: 1, line: 3 }, 40, 25], ['unpaced', null, 10, 60], ['slow', null, 100, 12]]) {
      const m = await c.openSource('con', port(pacing ? { pacing } : {}));
      await until('open', () => m.state.kind === 'open');
      await sleep(150);
      await devLog();
      await c.repeat(name, 'con', 'echo r\n', { every, count, echo: false });
      await ended(name, 'done');
      await sleep(100);
      const log = await devLog();
      const starts = sendStarts(log, 7);
      const errs = gapErrors(starts, every);
      const end = infos.find((r) => r.id === name && r.end === 'done');
      const takes = infos.filter((r) => r.id === name && r.end === null);
      const t1 = takes.length ? takes[0].last - (takes[0].sent - 1) * every : 0;
      out[name] = { dbg: takes.map((r) => `${r.sent}:${(r.last - t1 - (r.sent - 1) * every).toFixed(1)}/${(starts[r.sent - 1] - r.last).toFixed(1)}`).join(' '), every, count, sends: starts.length, sent: end.sent, skipped: end.skipped, pieces: log.length, worst: Math.max(...errs), mean: errs.reduce((a, b) => a + b, 0) / errs.length };
      await c.closeSource('con');
    }
    out.listed = c.repeats.size;
    await c.dispose();
    return out;
  }

  /** A repeat ends when its source closes and when it is unplugged, and neither reopen nor replug resumes it. */
  async function repeatStops() {
    const { c, infos, devLog, ended } = await open();
    const out = {};
    let m = await c.openSource('con', port());
    await until('open', () => m.state.kind === 'open');
    await c.repeat('a', 'con', 'echo a\n', { every: 20, count: 0, echo: false });
    await until('a sends', () => (c.repeats.get('a') || {}).sent >= 5);
    await c.closeSource('con');
    await ended('a', 'closed');
    await devLog();
    await sleep(300);
    out.afterClose = (await devLog()).length;
    m = await c.openSource('con', port());
    await until('reopen', () => m.state.kind === 'open');
    await sleep(300);
    out.afterReopen = (await devLog()).length;
    out.sentA = infos.find((r) => r.id === 'a' && r.end).sent;

    await c.repeat('b', 'con', 'echo b\n', { every: 20, count: 0, echo: false });
    await until('b sends', () => (c.repeats.get('b') || {}).sent >= 5);
    const t0 = performance.now();
    __fakeSerial.unplug(0, 0.3);
    await ended('b', 'lost');
    out.lostMs = infos.find((r) => r.id === 'b' && r.end).at - t0;
    await until('waiting', () => m.state.kind === 'waiting');
    await until('replugged', () => m.state.kind === 'open', 5000);
    await devLog();
    await sleep(300);
    out.afterReplug = (await devLog()).length;
    out.listed = c.repeats.size;
    out.ends = infos.filter((r) => r.end).map((r) => `${r.id}:${r.end}`);
    await c.dispose();
    return out;
  }

  /** D112: commands on connect with raw bytes (0xFF, NUL, a lone continuation byte, a broken pair) arrive byte-exact. */
  async function connectRaw() {
    const { c, devLog } = await open();
    const raw = new Uint8Array([0x65, 0x63, 0x68, 0x6f, 0x20, 0xff, 0x00, 0x80, 0xc3, 0x28, 0x0a]);
    const want = [hexOf(raw), hexOf(new TextEncoder().encode('ping\n'))];
    const got = [];
    const collect = async (n) => {
      await until(`${n} commands`, async () => (got.push(...(await devLog()).map((e) => e.hex)), got.length >= n), 5000);
      await sleep(100);
      got.push(...(await devLog()).map((e) => e.hex));
    };
    const m = await c.openSource('con', port({ connectCommands: [raw, 'ping\n'] }));
    await collect(2);
    const first = got.splice(0);
    __fakeSerial.unplug(0, 0.3);
    await until('waiting', () => m.state.kind === 'waiting');
    await until('replugged', () => m.state.kind === 'open', 5000);
    await collect(2);
    const second = got.splice(0);
    await c.dispose();
    return { want, first, second };
  }

  const lab = (i) => `12:${String((i / 60) | 0).padStart(2, '0')}:${String(i % 60).padStart(2, '0')} T=${(21 + (i % 13) / 10).toFixed(1)} °C RH=${(45 + (i % 7) / 10).toFixed(1)} % P=1013.${i % 9} hPa status=OK`;
  const LINES = Array.from({ length: 200 }, (_, i) => lab(i));
  const PATTERN = String.raw`T=(?<t>-?\d+\.\d+) °C RH=(?<rh>\d+\.\d+) % P=(?<p>\d+\.\d+)`;

  /** B-PREVIEW: a normal regex over 200 lines, cold and then warm as keystrokes. */
  async function trialNormal() {
    const t = new RegexTrial(() => new Worker('/trial-worker.js'));
    let t0 = performance.now();
    const cold = await t.run(PATTERN, '', LINES);
    const coldMs = performance.now() - t0;
    const warm = [];
    const kinds = new Set();
    for (let k = 0; k < 30; k++) {
      const p = k % 3 === 0 ? PATTERN : k % 3 === 1 ? String.raw`RH=(?<rh>\d+\.\d)` : String.raw`\d+`;
      t0 = performance.now();
      const r = await t.run(p, 'i', LINES, { mode: k % 3 === 2 ? 'all' : 'first' });
      warm.push(performance.now() - t0);
      kinds.add(r.kind);
      await sleep(30);
    }
    const out = { cold: cold.kind, coldMs, matches: cold.kind === 'ok' ? cold.counts.reduce((a, b) => a + b, 0) : -1, kinds: [...kinds], p50: q(warm, 0.5), max: Math.max(...warm), made: t.made };
    t.dispose();
    return out;
  }

  /** D45: a catastrophic regex stopped at 1 s with its line named, while the serial worker and the page carry on. */
  async function trialRunaway() {
    const { c } = await open();
    const m = await c.openSource('con', port());
    await until('open', () => m.state.kind === 'open');
    await c.repeat('tick', 'con', 'echo t\n', { every: 20, count: 0, echo: false });
    const batches = [];
    c.on('batch', (b) => {
      if (b.sources.some((s) => s.rows)) batches.push(performance.now());
    });
    const ticks = [];
    const iv = setInterval(() => ticks.push(performance.now()), 5);
    const t = new RegexTrial(() => new Worker('/trial-worker.js'));
    t.warm();
    await sleep(300);
    const lines = LINES.slice();
    lines[150] = `${'a'.repeat(32)}b`;
    const t0 = performance.now();
    const r = await t.run('(a+)+$', '', lines);
    const t1 = performance.now();
    clearInterval(iv);
    const inside = batches.filter((x) => x >= t0 && x <= t1);
    let batchGap = 0;
    for (let i = 1; i < inside.length; i++) batchGap = Math.max(batchGap, inside[i] - inside[i - 1]);
    if (inside.length) batchGap = Math.max(batchGap, inside[0] - t0, t1 - inside[inside.length - 1]);
    let pageGap = 0;
    for (let i = 1; i < ticks.length; i++) if (ticks[i] >= t0) pageGap = Math.max(pageGap, ticks[i] - ticks[i - 1]);
    const n0 = performance.now();
    const next = await t.run(PATTERN, '', LINES);
    const nextMs = performance.now() - n0;
    c.stopRepeat('tick');
    const out = {
      kind: r.kind, line: r.line, text: r.text, ms: r.ms, wall: t1 - t0, killed: t.killed, made: t.made,
      batches: inside.length, batchGap, stalled: c.stalled, pageGap, next: next.kind, nextMs,
    };
    t.dispose();
    await c.dispose();
    return out;
  }

  /** No worker: nothing is tried (untried), a bad pattern is still named; a worker script that fails to load is the same. */
  async function trialNoWorker() {
    const none = new RegexTrial(() => {
      throw new Error('workers are blocked');
    });
    const a = await none.run(PATTERN, '', LINES);
    const b = await none.run('(?<x', '', LINES);
    const missing = new RegexTrial(() => new Worker('/no-such-trial-worker.js'));
    const t0 = performance.now();
    const c = await missing.run(PATTERN, '', LINES);
    return { a: a.kind, aReason: a.reason, b: b.kind, c: c.kind, cReason: c.reason, cMs: performance.now() - t0 };
  }

  window.s4c = { repeatTiming, repeatStops, connectRaw, trialNormal, trialRunaway, trialNoWorker, ready: () => !!__fakeSerial };
})();
