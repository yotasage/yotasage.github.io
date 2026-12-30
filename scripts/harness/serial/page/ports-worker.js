// The ports harness's dedicated worker (S4a): lib/serial/port.ts and ports.ts over the fake Web Serial, as the serial
// monitor's worker will run them. installFakeSerial prefixes the fake because this script holds __SERIAL_WORKER__.
// Slots (ports.mjs): 0 and 1 lab boards, 2 the command console (CTS and DSR on), 3 the weather station with an
// ephemeral grant, 4 the fire hose, 5 a lab board with the Pico 2's IDs, 6 the GPS receiver (not granted at start).
/* global self, importScripts */
const MARKER = '__SERIAL_WORKER__';
importScripts('/serial-lib.js');
const L = self.__serialLib.load;
const { PortManager } = L('serial/ports');
const { TouchGuardError } = L('serial/port');
const { paceSchedule } = L('serial/pacing');
const { requestFilter } = L('serial/portRules');
const P = L('serial/profiles');
const { fireHoseLine } = L('serial/devices/fireHose');
const ctl = () => self.__fakeSerial;
const enc = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = (baudRate, more = {}) => ({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', ...more });
const LAB = { usbVendorId: 0x1209, usbProductId: 0x5e01 };
const GPS = { usbVendorId: 0x1209, usbProductId: 0x5e03 };
const STATUS = /clock locked, T1 /;

function must(ok, what) {
  if (!ok) throw new Error(what);
}

async function until(pred, ms, what) {
  const end = performance.now() + ms;
  while (!pred()) {
    if (performance.now() > end) throw new Error(`no ${what} within ${ms} ms`);
    await sleep(10);
  }
}

async function step(rows, row, fn) {
  try {
    rows.push({ row, ok: true, detail: (await fn()) ?? '' });
  } catch (e) {
    rows.push({ row, ok: false, detail: String((e && e.stack) || e).slice(0, 600) });
  }
}

let seq = 0;
const pending = new Map();
function askPage(msg) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    self.postMessage({ ...msg, id });
  });
}

/** What a link delivered: text (up to `keep` characters), events, chunk times. */
function tap(keep = 1 << 20) {
  const dec = new TextDecoder();
  const t = { text: '', events: [], bytes: 0 };
  t.opts = (more) => ({
    onChunk: (b, time) => {
      t.bytes += b.byteLength;
      t.lastT = time;
      if (t.text.length < keep) t.text += dec.decode(b, { stream: true });
    },
    onEvent: (e) => t.events.push(e),
    ...more,
  });
  t.count = (s) => t.text.split(s).length - 1;
  return t;
}

async function portOf(slot) {
  const p = (await navigator.serial.getPorts()).find((x) => x._slot === slot);
  if (!p) throw new Error(`slot ${slot} is not granted`);
  return p;
}
const opts = (port) => JSON.stringify(port._options);
const busy = async (slot) => (await ctl().state())[slot].busy;

// --- the scenarios -------------------------------------------------------------------------------------------------

async function main(rows) {
  const m = new PortManager(navigator.serial);
  await m.prime();
  const links = [];
  await step(rows, 'pick: the port new to the worker\'s set (architecture §1)', async () => {
    const r = await askPage({ req: 'requestPort', slot: 6, filters: [GPS] });
    must(r.ok, `requestPort: ${r.error}`);
    const p = await m.pick(GPS);
    must(p.kind === 'one' && p.port._slot === 6, `GPS pick ${p.kind}`);
    const lab = await m.pick(LAB);
    must(lab.kind === 'ask' && lab.ports.length === 2, `two lab boards: ${lab.kind}`);
    return 'the newly granted GPS port picked; two identical lab boards ask';
  });

  const ta = tap();
  let A;
  let aOptions;
  await step(rows, 'open: settings, bufferSize rule, DTR on and RTS off', async () => {
    const port = await portOf(0);
    A = await m.open(port, ta.opts({ settings: S(57600, { parity: 'even' }), rts: false, reconnectHintMs: 1000 }));
    links.push(A);
    aOptions = opts(port);
    must(aOptions === JSON.stringify({ ...S(57600, { parity: 'even' }), bufferSize: 65536 }), `options ${aOptions}`);
    const sig = port._runner.signals();
    must(sig.dtr === true && sig.rts === false, `device sees ${JSON.stringify(sig)}`);
    await until(() => STATUS.test(ta.text), 2500, 'status line');
    return `${aOptions}; the device saw DTR on, RTS off and printed its status`;
  });

  const tc = tap();
  let C;
  await step(rows, 'signals: polled once a second, "not reported" when all false', async () => {
    C = await m.open(await portOf(2), tc.opts({ settings: S(9600, { dataBits: 7, stopBits: 2, parity: 'odd' }), connectCommands: [enc.encode('echo hello-on-connect\n')], signalPollMs: 1000 }));
    links.push(C);
    await until(() => A.inputs !== undefined && C.inputs !== undefined, 1500, 'first poll');
    must(A.inputs === null, `lab board inputs ${JSON.stringify(A.inputs)}`);
    must(C.inputs && C.inputs.clearToSend && C.inputs.dataSetReady && !C.inputs.ringIndicator, `console inputs ${JSON.stringify(C.inputs)}`);
    must(ta.events.some((e) => e.type === 'signals' && e.signals === null), 'a "not reported" event');
    return 'lab board: not reported (all four false); console: CTS and DSR on';
  });

  for (const kind of ['BreakError', 'FramingError', 'ParityError', 'BufferOverrunError', 'UnknownError']) {
    await step(rows, `errors: ${kind} counted, reading goes on`, async () => {
      const key = { BreakError: 'breaks', FramingError: 'framing', ParityError: 'parity', BufferOverrunError: 'overruns', UnknownError: 'unknown' }[kind];
      const before = A.counters[key];
      const port = A.port;
      ctl().inject(0, kind);
      await until(() => A.counters[key] === before + 1, 1000, `${kind} count`);
      const ev = ta.events.filter((e) => e.type === 'error' && e.kind === kind);
      must(ev.length === 1, `${ev.length} error events`);
      const b = ta.bytes;
      await until(() => ta.bytes > b, 2000, 'data after the error');
      must(A.state.kind === 'open' && A.port === port, `state ${A.state.kind}`);
      return `${key} = ${A.counters[key]}, error event, the same port read on (+${ta.bytes - b} bytes)`;
    });
  }

  await step(rows, 'errors: NetworkError while plugged in: waiting, then the same port again', async () => {
    const port = A.port;
    const gaps = ta.events.filter((e) => e.type === 'gap').length;
    ctl().inject(0, 'NetworkError');
    await until(() => A.state.kind === 'waiting', 1000, 'waiting');
    await until(() => A.state.kind === 'open', 2000, 'reopen');
    const gap = ta.events.filter((e) => e.type === 'gap');
    must(gap.length === gaps + 1 && A.port === port && opts(port) === aOptions, 'gap and same port');
    must(A.counters.losses === 1 && A.counters.reconnects === 1, `losses ${A.counters.losses}`);
    const g = gap[gap.length - 1];
    return `lost, reopened the same port after ${(g.to - g.from).toFixed(0)} ms with the same settings, a gap reported`;
  });

  const tb = tap();
  let B;
  await step(rows, 'reconnect: one free match reopens with the same settings and a gap', async () => {
    B = await m.open(await portOf(1), tb.opts({ settings: S(115200) }));
    links.push(B);
    const old = A.port;
    const n = ta.count('\r\n');
    ctl().unplug(0, 0.4);
    await until(() => A.state.kind === 'waiting', 1000, 'waiting');
    await until(() => A.state.kind === 'open', 3000, 'reopen');
    must(A.port !== old && A.port._slot === 0 && A.port._gen === 1, 'a new SerialPort for slot 0');
    must(opts(A.port) === aOptions, `settings ${opts(A.port)}`);
    const g = ta.events.filter((e) => e.type === 'gap').pop();
    const ms = g.to - g.from;
    must(ms >= 350 && ms < 2000, `gap ${ms} ms`);
    await until(() => ta.count('\r\n') > n + 1, 2500, 'lines after reconnect');
    return `reopened slot 0 (gen 1) while slot 1 was busy; settings kept; gap ${ms.toFixed(0)} ms`;
  });

  await step(rows, 'reconnect: two free matches ask, the answer reopens', async () => {
    await B.close();
    ctl().unplug(0, 0.4);
    await until(() => A.state.kind === 'ask', 3000, 'ask');
    must(A.state.choices === 2, `choices ${A.state.choices}`);
    const i = A.choices.findIndex((p) => p._slot === 0);
    await A.choose(i);
    must(A.state.kind === 'open' && A.port._slot === 0 && A.port._gen === 2 && opts(A.port) === aOptions, 'reopened on the chosen port');
    return 'two lab boards free: state ask with 2 choices; choose() reopened slot 0';
  });

  await step(rows, 'reconnect: nothing comes back (grant lost), Reconnect then rescan', async () => {
    const tw = tap();
    const W = await m.open(await portOf(3), tw.opts({ settings: S(9600), reconnectHintMs: 800 }));
    links.push(W);
    ctl().unplug(3, 0.3);
    await until(() => W.state.kind === 'waiting' && W.state.reconnect, 1500, 'the Reconnect hint');
    await sleep(300);
    must(W.state.kind === 'waiting' && W.port === null, `state ${W.state.kind}`);
    must(!(await navigator.serial.getPorts()).some((p) => p._slot === 3), 'grant erased');
    const r = await askPage({ req: 'requestPort', slot: 3, filters: requestFilter(W.ids) });
    must(r.ok, `requestPort: ${r.error}`);
    await W.rescan();
    must(W.state.kind === 'open' && W.port._slot === 3 && W.port._gen === 1, `after rescan ${W.state.kind}`);
    const b = tw.bytes;
    await until(() => tw.bytes > b, 3000, 'data');
    await W.close();
    return 'waiting with reconnect=true after 0.8 s, no port; requestPort(filter) + rescan() reopened it';
  });

  await step(rows, 'connect commands: sent on open and again after a replug (D25)', async () => {
    await until(() => tc.count('hello-on-connect') >= 1, 2000, 'the first answer');
    ctl().unplug(2, 0.3);
    await until(() => C.state.kind === 'waiting', 1000, 'waiting');
    await until(() => C.state.kind === 'open', 3000, 'reopen');
    await until(() => tc.count('hello-on-connect') >= 2, 2000, 'the second answer');
    const rx = ctl().received(2);
    must(rx.length === 2 && rx[1] === 'echo hello-on-connect\n'.length, `device received ${JSON.stringify(rx)}`);
    return 'the console answered "hello-on-connect" after the open and after the replug';
  });

  let paceDetail = '';
  await step(rows, 'pacing: device receive times against the schedule (D24)', async () => {
    const cases = [
      ['echo pace-a\necho pace-b\necho pace-c\n', { charDelay: 0, lineDelay: 25 }],
      ['abcdefghijklmnop\n', { charDelay: 1, lineDelay: 0 }],
      ['ping\nping\n', { charDelay: 3, lineDelay: 12 }],
      ['echo x\r\necho y\r\n', { charDelay: 0.5, lineDelay: 5 }],
    ];
    const errs = [];
    for (const [text, pacing] of cases) {
      await sleep(30);
      ctl().clearReceived(2);
      const bytes = enc.encode(text);
      await C.send(bytes, pacing);
      const rx = ctl().received(2);
      const s = paceSchedule(bytes, pacing);
      must(rx.length === 2 * s.ends.length, `${rx.length / 2} pieces, schedule ${s.ends.length}`);
      for (let k = 1; k < s.ends.length; k++) errs.push(Math.abs(rx[2 * k] - rx[2 * k - 2] - (s.at[k] - s.at[k - 1])));
    }
    const worst = Math.max(...errs);
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    paceDetail = `${errs.length} gaps, mean error ${mean.toFixed(3)} ms, worst ${worst.toFixed(3)} ms`;
    must(worst <= 2, paceDetail);
    return `${paceDetail} (delays 0.5-25 ms per character and line)`;
  });

  const tf = tap(256 * 1024);
  let F;
  let B2;
  await step(rows, 'two ports at once: a lab board and the fire hose at 3 Mbaud', async () => {
    const tl = tap();
    B2 = await m.open(await portOf(1), tl.opts({ settings: S(115200) }));
    F = await m.open(await portOf(4), tf.opts({ settings: S(3000000) }));
    links.push(B2, F);
    must(JSON.parse(opts(F.port)).bufferSize === 1200000, `fire hose bufferSize ${opts(F.port)}`);
    await sleep(1500);
    must(tf.bytes > 800000, `fire hose ${tf.bytes} bytes`);
    must(tf.text.startsWith(`${fireHoseLine(0)}\n${fireHoseLine(1)}\n`), 'fire hose text in order');
    must(STATUS.test(tl.text) && !tl.text.includes(fireHoseLine(3)), 'lab text alone');
    must(F.counters.rxBytes === tf.bytes && B2.counters.rxBytes === tl.bytes, 'counters per port');
    return `fire hose ${(tf.bytes / 1e6).toFixed(2)} MB and lab board ${tl.bytes} bytes in 1.5 s, each its own text and counters`;
  });

  await step(rows, 'close during an active read: reader cancelled first, port free', async () => {
    const t0 = performance.now();
    await F.close();
    const ms = performance.now() - t0;
    must(F.state.kind === 'closed' && (await busy(4)) === null, `state ${F.state.kind}, busy ${await busy(4)}`);
    const n = F.counters.rxBytes;
    await sleep(100);
    must(F.counters.rxBytes === n, 'no reading after close');
    const t2 = tap(0);
    const F2 = await m.open(await portOf(4), t2.opts({ settings: S(3000000) }));
    await until(() => t2.bytes > 10000, 2000, 'data after reopening');
    await F2.close();
    return `closed in ${ms.toFixed(1)} ms while streaming 1 MB/s; reopened and closed again`;
  });

  await step(rows, '1200 guard: a Raspberry Pi port at 1200 needs the confirmation (D17)', async () => {
    const pico = await portOf(5);
    let err = null;
    try {
      await m.open(pico, tap().opts({ settings: S(1200) }));
    } catch (e) {
      err = e;
    }
    must(err instanceof TouchGuardError, `got ${err}`);
    must((await busy(5)) === null && !pico._open, 'never opened');
    const ok = await m.open(pico, tap().opts({ settings: S(1200) }), true);
    must(pico._options.baudRate === 1200, 'opened when confirmed');
    await ok.close();
    const other = await m.open(await portOf(3), tap().opts({ settings: S(1200) }), false);
    await other.close();
    const fast = await m.open(pico, tap().opts({ settings: S(115200) }));
    await fast.close();
    return 'refused without the confirmation (never opened); opened with it; other vendors and other rates open';
  });

  await step(rows, 'every link closes, no port is left busy', async () => {
    await m.dispose();
    const st = await ctl().state();
    must(st.every((s) => s.busy === null), JSON.stringify(st.map((s) => s.busy)));
    must(m.links.size === 0, `${m.links.size} links`);
    return `${links.length} links closed`;
  });
  return { pace: paceDetail };
}

// D27: opened here, kept as profiles, reopened after the page reloads.
async function save(rows) {
  const m = new PortManager(navigator.serial);
  let list = [];
  await step(rows, 'reload: ports opened and their profiles kept', async () => {
    const plan = [
      [4, S(230400)],
      [2, S(9600, { dataBits: 7, stopBits: 2, parity: 'even' })],
      [0, S(57600)],
    ];
    for (const [slot, settings] of plan) {
      const link = await m.open(await portOf(slot), tap(0).opts({ settings }));
      list = P.upsertProfile(list, { ...P.profileFor(list, link.ids), settings: link.settings, openCount: 1 });
    }
    list = P.upsertProfile(list, { ...P.defaultProfile({ usbVendorId: 0x0403, usbProductId: 0x6001 }), openCount: 1 });
    return `${list.length} profiles`;
  });
  return { json: P.writeProfiles(list) };
}

async function reopen(rows, json) {
  await step(rows, 'reload: the ports this browser still allows reopen (D27)', async () => {
    const m = new PortManager(navigator.serial);
    const profiles = P.toReopen(P.readProfiles(json));
    const taps = profiles.map(() => tap(0));
    const results = await m.reopen(profiles.map((p, i) => ({ ids: p.ids, sameAs: P.sameAsKey(p), options: taps[i].opts({ settings: p.settings }) })));
    const by = (pid) => results[profiles.findIndex((p) => p.ids.usbProductId === pid)];
    const fire = by(0x5e07);
    const con = by(0x5e05);
    must(fire.kind === 'open' && fire.link.port._options.baudRate === 230400, `fire hose ${fire.kind}`);
    must(con.kind === 'open' && con.link.port._options.parity === 'even' && con.link.port._options.dataBits === 7 && con.link.port._options.stopBits === 2, `console ${con.kind}`);
    must(by(0x5e01).kind === 'ask' && by(0x5e01).ports.length === 2, `lab ${by(0x5e01).kind}`);
    must(by(0x6001).kind === 'none', `FTDI ${by(0x6001).kind}`);
    const fi = results.indexOf(fire);
    await until(() => taps[fi].bytes > 20000, 2000, 'fire hose data');
    await m.dispose();
    return 'fire hose 230400 and console 9600 7E2 reopened; the lab board asks (two alike); the FTDI profile is missing';
  });
  return {};
}

const SCENARIOS = { main, save, reopen };

self.onmessage = async ({ data: m }) => {
  if (m.re) {
    const done = pending.get(m.re);
    pending.delete(m.re);
    if (done) done(m);
    return;
  }
  const rows = [];
  let data = {};
  try {
    data = await SCENARIOS[m.scenario](rows, m.args);
  } catch (e) {
    rows.push({ row: m.scenario, ok: false, detail: String((e && e.stack) || e) });
  }
  self.postMessage({ id: m.id, rows, data, marker: MARKER.length });
};
