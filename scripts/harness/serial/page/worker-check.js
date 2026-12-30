// The worker check's page (S4b, check-worker.mjs): the serial client from the compiled lib/serial bundle, its worker
// at /worker.js (the fake Web Serial and the same bundle), and the scenarios the check runs through page.evaluate.
/* global __serialLib, __fakeSerial */
(function () {
  'use strict';
  const L = __serialLib.load;
  const { SerialClient } = L('serial/client');
  const { SerialCore } = L('serial/worker/core');
  const { fireHoseLine } = L('serial/devices/fireHose');
  const HOSE = { usbVendorId: 0x1209, usbProductId: 0x5e07 };
  const LAB = { usbVendorId: 0x1209, usbProductId: 0x5e01 };
  const RATE = 15; // fire hose lines per ms
  const stampNow = () => performance.timeOrigin + performance.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (what, ok, ms = 10000) => {
    const t0 = Date.now();
    while (!ok()) {
      if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}`);
      await sleep(10);
    }
  };
  const q = (a, p) => {
    if (!a.length) return NaN;
    const s = Float64Array.from(a).sort();
    return s[Math.min(s.length - 1, Math.floor(p * s.length))];
  };
  const open = (o = {}) => SerialClient.open({ spawn: () => new Worker('/worker.js'), loadCore: async () => SerialCore, journal: true, ...o });

  /** Frame intervals of the page (rAF) while `run` lasts; no view is drawn. */
  function frames() {
    const iv = [];
    let last = 0, on = true;
    const f = (t) => {
      if (last) iv.push(t - last);
      last = t;
      if (on) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
    return () => ((on = false), iv);
  }

  /** Reads every kept line through want() block by block and checks it against the fire hose's line n. */
  async function verifyHose(m) {
    let bad = -1, checked = 0;
    for (let base = Math.floor(m.first / 4096) * 4096; base < m.end && bad < 0; base += 4096) {
      const a = Math.max(base, m.first), b = Math.min(base + 4096, m.end);
      m.want(a, b);
      await until(`rows ${a}`, () => m.has(a) && m.has(b - 1));
      for (let n = a; n < b; n++) {
        if (!m.has(n) || m.text(n) !== fireHoseLine(n)) {
          bad = n;
          break;
        }
        checked++;
      }
    }
    return { bad, checked, first: m.first, end: m.end };
  }

  /** B-RATE (and B-RATE-LOG with `loggers`): the fire hose through the fake port in the worker for `seconds`. */
  async function rate({ seconds, loggers = false, cpuFactor = 1 }) {
    const c = await open({ cpuFactor });
    const lat = [], late = [];
    const keys = [];
    const entries = new Map();
    c.on('storage', (e) => {
      if (e.entry) {
        const x = entries.get(e.entry.id) || { entry: e.entry, released: false, error: null };
        x.entry = e.entry;
        if (e.type === 'released') x.released = true;
        if (e.type === 'error') x.error = e.error;
        entries.set(e.entry.id, x);
      }
    });
    if (loggers) {
      keys.push(await c.addLogger({ name: 'hose-raw', format: 'raw' }));
      keys.push(await c.addLogger({ name: 'hose-text', format: 'text' }));
      keys.push(await c.addLogger({ name: 'hose-csv', format: 'csv', capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d{10}) (?<head>[A-Za-z0-9]{3})\S{49}(?<tail>[A-Za-z0-9]{3})$` }, columns: ['time', 'seq', 'head', 'tail'] }));
      keys.push(await c.addLogger({ name: 'hose-json', format: 'json', rule: { steps: [{ kind: 'include', text: String.raw`^\d{9}[05] `, regex: true }] }, capture: { kind: 'regex', pattern: String.raw`^(?<seq>\d{10}) ` }, columns: ['time', 'seq'] }));
    }
    c.on('batch', (b) => {
      const at = stampNow();
      for (const s of b.sources) {
        const r = s.rows;
        if (!r || !r.count) continue;
        const k = r.count - 1;
        lat.push(at - r.time[k]);
        const m = c.mirrors.get(s.id);
        // Each batch's oldest new line (a catch-up after a stall: due long ago) and its newest.
        if (m && m.has(r.base + k)) late.push(r.time[0] - r.base / RATE, r.time[k] - (r.base + k) / RATE);
      }
    });
    const stop = frames();
    const m = await c.openSource('hose', { kind: 'port', ...HOSE, settings: { baudRate: 921600 } });
    const t0 = performance.now();
    await sleep(seconds * 1000);
    const iv = stop();
    const elapsed = performance.now() - t0;
    const stats = await c.stats();
    // Close first, so every line the port gave reaches the loggers before they stop.
    await c.closeSource('hose');
    await until('closed', () => m.state.kind === 'closed');
    if (loggers) for (const k of keys) await c.logger(k, 'stop');
    const minLate = Math.min(...late);
    const backlog = late.map((x) => x - minLate);
    const v = await verifyHose(m);
    const r = c.recv;
    const apply = Array.from(r.ms.subarray(0, Math.min(r.batches, r.ms.length)));
    const out = {
      seconds: elapsed / 1000, lines: m.end, mb: (m.end * 67) / 1e6, verify: v,
      backlogMax: Math.max(...backlog), backlogP95: q(backlog, 0.95), latP50: q(lat, 0.5), latP95: q(lat, 0.95), latMax: Math.max(...lat),
      batches: r.batches, applyP95: q(apply, 0.95), applyMax: r.max, applyMean: r.total / r.batches,
      frameP95: q(iv, 0.95), frameMax: Math.max(...iv), frames: iv.length, stats, session: c.session, storage: c.storage,
    };
    if (loggers) {
      await until('files released', () => entries.size >= 4 && [...entries.values()].every((x) => x.released || x.error), 20000);
      out.files = await checkFiles(c.session, [...entries.values()], m.end);
      out.loggers = c.loggers.map((l) => ({ name: l.name, state: l.state, pause: l.pause, records: l.records, bytes: l.bytes }));
    }
    await c.dispose();
    return out;
  }

  /** Each logger's journal file, read from OPFS after release, checked against the fire hose's lines 0 … end − 1. */
  async function checkFiles(session, list, end) {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('serial');
    const dir = await root.getDirectoryHandle(session);
    const out = [];
    for (const { entry, error } of list) {
      const file = await (await dir.getFileHandle(entry.id)).getFile();
      const res = { logger: entry.logger, format: entry.format, bytes: file.size, error, ok: false, detail: '' };
      if (entry.format === 'raw') {
        const want = (n) => fireHoseLine(n) + '\n';
        const text = await file.text();
        let pos = 0, n = 0;
        while (pos < text.length) {
          const w = want(n);
          if (text.substr(pos, w.length) !== w) break;
          pos += w.length;
          n++;
        }
        res.ok = pos === text.length && n === end;
        res.detail = `${n} lines${pos === text.length ? '' : `, wrong at byte ${pos}`}`;
      } else {
        const lines = (await file.text()).split('\n');
        if (lines[lines.length - 1] === '') lines.pop();
        let n = 0, wrong = -1;
        const step = entry.format === 'json' ? 5 : 1;
        for (const line of lines) {
          let seq = NaN;
          if (line[0] === '#') continue;
          if (entry.format === 'text') {
            if (line.endsWith(' ' + fireHoseLine(n))) seq = n;
            else if (/\d{10} /.test(line)) seq = -1;
            else continue;
          } else if (entry.format === 'csv') {
            const f = line.split(',');
            if (!/^\d/.test(f[1] || '')) continue;
            seq = Number(f[1]);
          } else {
            if (line[0] !== '{') continue;
            const o = JSON.parse(line);
            if (!('seq' in o)) continue;
            seq = Number(o.seq);
          }
          if (seq !== n) {
            wrong = n;
            break;
          }
          n += step;
        }
        const expect = entry.format === 'json' ? Math.ceil(end / 5) * 5 : end;
        res.ok = wrong < 0 && n === expect;
        res.detail = `${n / step} records${wrong >= 0 ? `, wrong at line ${wrong}: ${JSON.stringify(lines[1]).slice(0, 200)}` : ''}`;
      }
      out.push(res);
    }
    return out;
  }

  /** B-LATENCY's worker part at 1 line/s: the lab board's lines from chunk read to the page. */
  async function latency({ seconds }) {
    const c = await open({ journal: false });
    const lat = [];
    c.on('batch', (b) => {
      const at = stampNow();
      for (const s of b.sources) if (s.rows && s.rows.count) lat.push(at - s.rows.time[s.rows.count - 1]);
    });
    const m = await c.openSource('lab', { kind: 'port', ...LAB, settings: { baudRate: 115200 } });
    await sleep(seconds * 1000);
    await c.closeSource('lab');
    await c.dispose();
    return { lines: m.end, batches: lat.length, p50: q(lat, 0.5), max: Math.max(...lat) };
  }

  /** D45: a runaway regex in a logger stops the worker; the page notices, restarts it and carries on. */
  async function watchdog() {
    const c = await open({ journal: true });
    const raw = await c.addLogger({ name: 'console-raw', format: 'raw' });
    const evil = await c.addLogger({ name: 'evil', format: 'csv', capture: { kind: 'regex', pattern: '(?<x>(?:a+)+)(?=X)' } });
    const m = await c.openSource('con', { kind: 'device', device: 'command-console' });
    const out = { session1: c.session };
    let stallAt = 0;
    c.on('stall', () => (stallAt = performance.now()));
    await c.send('con', 'echo ok\n');
    await until('ok', () => m.end >= 2 && m.has(1) && m.text(1) === 'ok');
    const t0 = performance.now();
    // Not awaited: its reply waits for the stuck worker.
    void c.send('con', `echo ${'a'.repeat(32)}!\n`).catch(() => {});
    await until('stall', () => stallAt > 0, 6000);
    out.detectMs = stallAt - t0;
    const r0 = performance.now();
    await c.restart();
    out.restartMs = performance.now() - r0;
    out.lastRestart = c.lastRestart;
    out.session2 = c.session;
    try {
      await until('note', () => m.end >= 1 && m.has(0));
    } catch (e) {
      throw new Error(`${e.message}: kind ${c.kind}, state ${JSON.stringify(m.state)}, first ${m.first}, end ${m.end}, restart ${JSON.stringify(c.lastRestart)}, loggers ${JSON.stringify(c.loggers)}`);
    }
    out.note = m.text(0);
    out.noteFlags = m.flags(0);
    await c.send('con', 'echo back\n');
    await until('back', () => m.end >= 3 && m.has(m.end - 1) && m.text(m.end - 1) === 'back');
    await until('loggers', () => c.loggers.length === 2 && c.loggers.find((l) => l.key === evil).state === 'paused');
    out.loggers = c.loggers.map((l) => ({ name: l.name, state: l.state, pause: l.pause && l.pause.kind }));
    out.rawRunning = c.loggers.find((l) => l.key === raw).state === 'running';
    out.stalled = c.stalled;
    await c.dispose();
    return out;
  }

  /** D64: no worker → the same core on the page, through the page's own fake port; no journal there. */
  async function fallback({ seconds }) {
    const c = await SerialClient.open({ spawn: () => { throw new Error('no workers'); }, loadCore: async () => SerialCore, journal: true });
    const m = await c.openSource('hose', { kind: 'port', ...HOSE, settings: { baudRate: 921600 } });
    await sleep(seconds * 1000);
    await c.closeSource('hose');
    const v = await verifyHose(m);
    const out = { kind: c.kind, storage: c.storage, verify: v };
    await c.dispose();
    return out;
  }

  /** Worker ms per 1000 lines (the throttle's reach into the worker): the busy time the batches report. */
  async function busy({ seconds, cpuFactor = 1 }) {
    const c = await open({ journal: false, cpuFactor });
    let ms = 0;
    c.on('batch', (b) => (ms += b.busy));
    const m = await c.openSource('hose', { kind: 'port', ...HOSE, settings: { baudRate: 921600 } });
    await sleep(seconds * 1000);
    await c.closeSource('hose');
    await c.dispose();
    return { perK: (ms / m.end) * 1000, lines: m.end };
  }

  window.workerCheck = { rate, latency, watchdog, fallback, busy, ready: () => !!__fakeSerial };
})();
