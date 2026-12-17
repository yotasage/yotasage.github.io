// Step K5 (D28, D62): the page over Web Serial, through the same transport a real instrument uses, with the serial
// monitor's fake Web Serial (scripts/harness/serial/fakeSerial.js and lib.mjs's fakeSerialScript, unchanged) in the
// tab and in the bench worker, its ports driven by the bench's simulators (fake/devices.mjs). Run by
// `check.mjs --serial`; the checks are w1–w17 in README.md (w13–w17: BL528). Nothing is sent to a real instrument: the fake replaces
// `navigator.serial` before any script of the page or the worker runs (w1), and no real port is ever granted.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sleep, until } from './cdp.mjs';
import { fill } from './check-view.mjs';
import { button, count, fileRow, LANGUAGE, OVERFLOW, PANELS, READ_FILES, READ_PANELS, rowsOf, SESSION } from './dom.mjs';
import { build, SERIALS, SLOTS } from './fake/devices.mjs';
import { fakeTab, interceptWorker } from './fake/inject.mjs';
import { checkMeterFile, checkSupplyFile, largestGap } from './files.mjs';
import { fakeSerialScript } from '../../serial/lib.mjs';
import { c6SerialChecks } from './check-c6.mjs';

const CONNECT = `document.querySelector('[data-testid="bench-connect"]')`;
// The redesign: the ports that need a word are a list under the Instruments bar, not inside it.
const PORTS = `[...document.querySelectorAll('li[data-port]')].map((li) => ({ id: li.dataset.port, status: li.dataset.status, text: li.textContent }))`;
const FAKE = (expr) => `(async () => { const f = window.__fakeSerial; return ${expr}; })()`;
const CARD = (n) => `${PANELS}[${n}]`;
const IN = (n, sel) => `${CARD(n)}.querySelector('${sel}')`;
/** BL528: the index of the card of the instrument with this serial (the order of the cards is not the slots'). */
const cardOf = (page, serial) => page.eval(`${PANELS}.findIndex((p) => p.querySelector('header b') !== null && p.querySelector('header b').textContent === ${JSON.stringify(serial)})`);
/** Every status of one card, read every 50 ms for `ms`, in order without repeats. */
async function statuses(page, serial, ms) {
  const seen = [];
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
    const st = await page.eval(`(() => { const p = ${PANELS}.find((x) => x.querySelector('header b') !== null && x.querySelector('header b').textContent === ${JSON.stringify(serial)}); return p ? p.dataset.status : 'none'; })()`);
    if (seen[seen.length - 1] !== st) seen.push(st);
  }
  return seen;
}

/** The bench worker of a tab (the newest that holds the fake and the marker). */
async function benchWorker(page) {
  for (const w of [...(page.workers ?? [])].reverse()) {
    try {
      const ok = await Promise.race([w.eval(`typeof self.__benchFake === 'object' && self.__benchWorker === '__BENCH_WORKER__'`), sleep(2000).then(() => false)]);
      if (ok) return w;
    } catch { /* a worker of an earlier load */ }
  }
  return null;
}

/** Every line the devices of the tab's worker received since the last pull, appended to `into`. */
async function pull(page, into, cursor) {
  const w = await benchWorker(page);
  if (w === null) return;
  const from = cursor.get(w) ?? 0;
  // As JSON text: a long run's thousands of objects are too many for returnByValue.
  const got = JSON.parse(await w.eval(`JSON.stringify(self.__benchFake.since(${from}))`));
  cursor.set(w, from + got.length);
  into.push(...got);
}

/** w8 (BL551): how much later than the harness's unplug a row may be stamped, how long before it the last row may be
 * (meters convert 5 a second), and how long after the replug the first row must come (about 0.4 s seen). */
const LATE_MS = 100;
const LEAD_MS = 1000;
const BACK_MS = 5000;
/** Local time of day of a clock ms, as the files' rows are stamped. */
const todOf = (t) => (t - new Date(t).getTimezoneOffset() * 60_000) % 86_400_000;
/** BL551: the step between rows (`times`, time of day in ms) across a meter's time unplugged, from `a` (just after
 * the unplug) to `b` (just before the replug): the largest step whose rows lie on either side of it, with how long
 * before the unplug its last row was stamped (`lead`) and how long after the replug its first (`tail`); `step` null
 * when no row follows the unplug. */
function spanned(times, a, b) {
  const off = b - a;
  const rel = times.map((t) => ((t - todOf(a) + 86_400_000 + 43_200_000) % 86_400_000) - 43_200_000);
  let best = { off, step: null, lead: null, tail: null };
  for (let i = 1; i < rel.length; i++) {
    if (rel[i] <= 0 || rel[i - 1] >= off) continue;
    const step = rel[i] - rel[i - 1];
    if (best.step === null || step > best.step) best = { off, step, lead: -rel[i - 1], tail: rel[i] - off };
  }
  return best;
}

const statusOf = (panels) => panels.map((p) => `${p.model} ${p.serial} ${p.status}${p.logging ? ' logging' : ''}`).join(', ');

export async function serialChecks(browser, base, { check, minutes = 0.5, errors }) {
  const { script: bundle, policy } = build(fileURLToPath(new URL('../../../..', import.meta.url)));
  let script = '';
  const make = (options, ports) => `globalThis.__benchFakeOptions = ${JSON.stringify(options)};\n${fakeSerialScript(bundle, { ports })}`;
  const fetchHook = await interceptWorker(browser.conn, () => script);
  const lines = []; // every line a fake device received, both tabs: { at, port, inst, line, tab }
  const cursor = new Map();
  try {
    // ---- tab 1: nothing granted but another vendor's board; Add instrument, Connect all, logging, unplug, swap ------
    script = make({}, [{ device: 'bench-port-1' }, { device: 'bench-port-2' }, { device: 'bench-port-3' }, { device: 'bench-port-4' }, { device: 'bench-other', granted: true }]);
    const page = await fakeTab(browser, `${base}/instruments/main`, script, errors);
    await page.size(1280, 900);
    const ADD = button(CONNECT, 'Add instrument');
    await until('Add instrument enabled', 15000, () => page.eval(`(() => { if (${CONNECT} === null) return false; const b = ${ADD}; return b !== undefined && !b.disabled; })()`).catch(() => false));
    const worker = await until('the bench worker with the fake', 10000, () => benchWorker(page));
    const inWin = await page.eval(`({ fake: typeof window.__fakeSerial, ctor: navigator.serial.constructor.name, own: Object.getOwnPropertyDescriptor(Navigator.prototype, 'serial').get.toString().includes('serial') })`);
    const inWorker = await worker.eval(`({ fake: typeof self.__fakeSerial, ctor: navigator.serial.constructor.name, realm: self.__fakeSerial.realm, ports: self.__fakeSerial ? 1 : 0 })`);
    check('w1 the fake Web Serial is in place before the page\'s and the worker\'s scripts', inWin.fake === 'object' && inWin.ctor === 'FakeSerial' && inWorker.fake === 'object' && inWorker.ctor === 'FakeSerial' && /^worker-/.test(inWorker.realm) && fetchHook.state.prefixed >= 1 && fetchHook.state.failed.length === 0,
      `tab: navigator.serial is ${inWin.ctor} (init script); worker: ${inWorker.ctor}, realm ${inWorker.realm}; the worker chunk prefixed ${fetchHook.state.prefixed}× (${fetchHook.state.passed} other chunks handed on, ${fetchHook.state.failed.length} failed)`);

    // ---- w2: Add instrument goes through requestPort with the instruments' vendor only ------------------------------
    await page.eval(FAKE(`(f.choose(${SLOTS.other}), 1)`));
    await page.click(ADD);
    await sleep(1500);
    const afterOther = { panels: (await page.eval(READ_PANELS)).length, alert: await page.eval(`document.querySelector('[role="alert"]') ? document.querySelector('[role="alert"]').textContent : ''`), granted: await page.eval(FAKE(`(await f.state()).filter((s) => s.granted).map((s) => s.slot).join()`)) };
    await page.eval(FAKE(`(f.choose(${SLOTS.meter1}), 1)`));
    await page.click(ADD);
    await until('meter 1 connected', 15000, async () => (await page.eval(READ_PANELS)).some((p) => p.serial === SERIALS[0] && p.status === 'connected'));
    let panels = await page.eval(READ_PANELS);
    let ports = await page.eval(PORTS);
    check('w2 Add instrument asks the browser for a port of the instruments\' USB vendor and binds the one picked by its *IDN?', afterOther.panels === 0 && afterOther.alert === '' && afterOther.granted === String(SLOTS.other) && panels.length === 1 && panels[0].model === 'HMC8012' && panels[0].serial === SERIALS[0]
      && ports.every((p) => p.status === 'bound'),
      `the other vendor's board (0x1209) is not offered: ${afterOther.panels} panels, no alert, granted slots ${afterOther.granted}; picked slot 0: ${statusOf(panels)}; ports listed with a problem: ${ports.filter((p) => p.status !== 'bound').length}`);

    // ---- w3: three more granted, one of them held by another tab: Connect all binds the rest, the held one fails ----
    for (const s of [SLOTS.meter2, SLOTS.supply1, SLOTS.supply2]) await page.eval(FAKE(`(f.grant(${s}), 1)`));
    await page.eval(`(async () => { const p = await navigator.serial.getPorts(); window.__held = p.find((x) => x.getInfo().usbProductId === 0x135 && p.indexOf(x) === ${SLOTS.supply2}); await window.__held.open({ baudRate: 9600 }); return 1; })()`);
    const CONNECT_ALL = button(CONNECT, 'Connect all');
    await page.click(CONNECT_ALL);
    await until('three connected and one port failed', 15000, async () => (await page.eval(READ_PANELS)).filter((p) => p.status === 'connected').length === 3 && (await page.eval(PORTS)).some((p) => p.status === 'failed'));
    const held = { panels: await page.eval(READ_PANELS), ports: await page.eval(PORTS) };
    await page.eval(`window.__held.close().then(() => 1)`);
    await page.click(CONNECT_ALL);
    await until('four connected', 15000, async () => { const p = await page.eval(READ_PANELS); return p.length === 4 && p.every((x) => x.status === 'connected'); });
    panels = await page.eval(READ_PANELS);
    const failedPort = held.ports.find((p) => p.status === 'failed');
    check('w3 Connect all binds every granted instrument port by serial; a port held by another tab is "failed" until it is let go', held.panels.filter((p) => p.status === 'connected').map((p) => p.serial).join() === SERIALS.slice(0, 3).join() && failedPort !== undefined && /could not be opened/.test(failedPort.text)
      && panels.map((p) => `${p.model} ${p.serial}`).join() === `HMC8012 ${SERIALS[0]},HMC8012 ${SERIALS[1]},HMC8042 ${SERIALS[2]},HMC8042 ${SERIALS[3]}`,
      `held by the tab: ${statusOf(held.panels)}; "${failedPort?.text ?? 'no failed port'}"; let go and Connect all: ${statusOf(panels)}`);

    // ---- w4: what the ports received before binding: *IDN? first, the other vendor's board nothing ------------------
    await pull(page, lines, cursor);
    const firsts = ['bench-port-1', 'bench-port-2', 'bench-port-3', 'bench-port-4'].map((p) => (lines.find((l) => l.port === p) ?? { line: '(none)' }).line);
    check('w4 each instrument port gets *IDN? first; the board of another vendor gets no byte', firsts.every((l) => l === '*IDN?') && lines.every((l) => l.port !== 'bench-other'),
      `first lines: ${firsts.join(', ')}; ${lines.filter((l) => l.port === 'bench-other').length} lines to the other vendor's board`);

    // ---- w5: Start all over Web Serial -------------------------------------------------------------------------------
    await page.click(button(SESSION, 'Start all'));
    await until('every panel logging', 8000, async () => (await page.eval(READ_PANELS)).every((p) => p.logging));
    const tStart = Date.now();
    // The lines received are taken from the worker every 30 s on a long run.
    for (let left = Math.max(20, minutes * 60) * 1000; left > 0; left -= 30000) {
      await sleep(Math.min(left, 30000));
      await pull(page, lines, cursor);
    }
    const rowsNow = async () => { const f = await page.eval(READ_FILES); return SERIALS.map((s) => { const r = f.find((x) => x.name.includes(s) && x.state === 'writing'); return r === undefined ? 0 : rowsOf(r.meta); }); };
    const secs = (Date.now() - tStart) / 1000;
    const rate = (await rowsNow()).map((n) => n / secs);
    panels = await page.eval(READ_PANELS);
    check('w5 logging over Web Serial: meters 4 to 6 rows a second, supply 1 0.9 to 2, supply 2 (master off) no file', rate[0] >= 4 && rate[0] <= 6 && rate[1] >= 4 && rate[1] <= 6 && rate[2] >= 0.9 && rate[2] <= 2 && rate[3] === 0 && panels.every((p) => p.logging),
      `over ${secs.toFixed(0)} s: ${rate.map((r) => r.toFixed(2)).join(', ')} rows/s`);
    await pull(page, lines, cursor);

    // ---- w6: meter 1 unplugged and plugged in again: lost, then on in the same file ------------------------------------
    const rows2 = (await rowsNow())[1];
    await page.eval(FAKE(`(f.unplug(${SLOTS.meter1}), 1)`));
    const tLost = Date.now();
    // BL551: each meter's time unplugged, from just after the unplug to just before the replug (w8 checks its gaps).
    const unplugged = { m1: [[tLost, 0]], m2: [] };
    await until('meter 1 lost', 5000, async () => (await page.eval(READ_PANELS))[0].status === 'lost');
    const lostMs = Date.now() - tLost;
    const lostPanels = await page.eval(READ_PANELS);
    await sleep(4000);
    const during = (await rowsNow())[1] - rows2;
    unplugged.m1[0][1] = Date.now();
    await page.eval(FAKE(`(f.replug(${SLOTS.meter1}), 1)`));
    const tBack = Date.now();
    await until('meter 1 back and logging', 15000, async () => { const p = (await page.eval(READ_PANELS))[0]; return p.status === 'connected' && p.logging; });
    const backMs = Date.now() - tBack;
    await sleep(3000);
    let files = await page.eval(READ_FILES);
    const m1Files = files.filter((f) => f.name.includes(SERIALS[0]));
    check('w6 meter 1 unplugged is "lost" while the others log on; plugged in again it logs on in the same file', lostPanels[0].status === 'lost' && lostPanels.slice(1).every((p) => p.status === 'connected' && p.logging) && during >= 12
      && m1Files.length === 1 && m1Files[0].name === `HMC8012_${SERIALS[0]}_1.CSV` && m1Files[0].state === 'writing',
      `lost ${lostMs} ms after the unplug (${statusOf(lostPanels)}); meter 2 gained ${during} rows meanwhile; back ${backMs} ms after the replug; meter 1's files: ${m1Files.map((f) => `${f.name} (${f.state})`).join(', ')}`);

    // ---- w7: both meters unplugged and plugged back crossed: each file keeps its meter (D47) -------------------------------
    await pull(page, lines, cursor);
    await page.eval(FAKE(`(f.unplug(${SLOTS.meter1}), f.unplug(${SLOTS.meter2}), 1)`));
    const tBoth = Date.now();
    await until('both meters lost', 5000, async () => (await page.eval(READ_PANELS)).slice(0, 2).every((p) => p.status === 'lost'));
    await pull(page, lines, cursor);
    const wired = await worker.eval(`self.__benchFake.wire({ 'bench-port-1': 'm2', 'bench-port-2': 'm1' })`);
    await sleep(1500);
    // Wired crossed, meter 2's port brings meter 1 back, and meter 1's port meter 2 a second later.
    unplugged.m1.push([tBoth, Date.now()]);
    await page.eval(FAKE(`(f.replug(${SLOTS.meter2}), 1)`));
    await sleep(1000);
    unplugged.m2.push([tBoth, Date.now()]);
    await page.eval(FAKE(`(f.replug(${SLOTS.meter1}), 1)`));
    await until('both meters back and logging', 15000, async () => (await page.eval(READ_PANELS)).slice(0, 2).every((p) => p.status === 'connected' && p.logging));
    await sleep(8000);
    panels = await page.eval(READ_PANELS);
    ports = await page.eval(PORTS);
    files = await page.eval(READ_FILES);
    await pull(page, lines, cursor);
    const after = lines.filter((l) => l.at >= Date.now() - 12000);
    const crossed = after.some((l) => l.port === 'bench-port-1' && l.inst === 'm2') && after.some((l) => l.port === 'bench-port-2' && l.inst === 'm1');
    const meterFiles = files.filter((f) => f.name.startsWith('HMC8012'));
    check('w7 both meters plugged back on each other\'s port: each is bound by its serial and its file goes on', crossed && wired['bench-port-1'] === 'm2' && panels.slice(0, 2).map((p) => p.serial).join() === SERIALS.slice(0, 2).join()
      && meterFiles.map((f) => f.name).sort().join() === `HMC8012_${SERIALS[0]}_1.CSV,HMC8012_${SERIALS[1]}_1.CSV` && meterFiles.every((f) => f.state === 'writing'),
      `wiring ${JSON.stringify(wired)}, replugged in swapped order; panels ${statusOf(panels.slice(0, 2))}; ports ${ports.map((p) => `${p.id} ${p.status}`).join(', ')}; meter files ${meterFiles.map((f) => `${f.name} (${f.state})`).join(', ')}`);

    // ---- w8: the files: every row of a meter's file is a conversion of that meter (D45, D47); gaps marked (D26) -------
    await page.click(button(SESSION, 'Stop all'));
    await sleep(300);
    // After 10 minutes Stop all asks first (the default setting): answer it.
    const asked = await page.eval(`${button('document', 'Stop logging')} !== undefined`);
    if (asked) await page.click(button('document', 'Stop logging'));
    await until('every file finished', 8000, async () => (await page.eval(READ_FILES)).every((f) => f.state === 'ready' && !f.buttons.some((b) => b.endsWith('(off)'))));
    files = await page.eval(READ_FILES);
    const conv = { m1: JSON.parse(await worker.eval(`JSON.stringify(self.__benchFake.conversions('m1'))`)), m2: JSON.parse(await worker.eval(`JSON.stringify(self.__benchFake.conversions('m2'))`)) };
    const got = {};
    for (const f of files.filter((x) => !x.recovered)) {
      await page.click(button(fileRow(f.name), 'Download'));
      const path = await until(`download of ${f.name}`, 10000, () => browser.downloads.get(f.name));
      browser.downloads.delete(f.name);
      got[f.name] = readFileSync(path, 'utf8');
    }
    const parts = [];
    let ok8 = true;
    for (const [i, name] of [[0, 'm1'], [1, 'm2']]) {
      const fname = `HMC8012_${SERIALS[i]}_1.CSV`;
      const text = got[fname];
      const r = text === undefined ? { ok: false, why: 'not downloaded' } : checkMeterFile(text);
      if (!r.ok) { ok8 = false; parts.push(`${fname}: ${r.why}`); continue; }
      const own = new Set(conv[name].text);
      const other = new Set(conv[name === 'm1' ? 'm2' : 'm1'].text);
      const values = text.split('\r\n').filter((l) => /^[-+]?\d.*;.*;\d\d:/.test(l)).map((l) => l.split(';')[0]);
      const mine = values.filter((v) => own.has(v)).length;
      const theirs = values.filter((v) => !own.has(v) && other.has(v)).length;
      const gap = largestGap(r.times) / 1000;
      const spans = unplugged[name].map(([a, b]) => spanned(r.times, a, b));
      // BL551: each time unplugged is a step in the rows at least as long (less `LATE_MS`: a row read just as the
      // unplug reaches the worker), whose first row comes within `BACK_MS` of the replug; no step is longer than
      // the longest time unplugged and `BACK_MS`. A reconnect that never happened leaves no step, or no row after it.
      const longest = Math.max(...unplugged[name].map(([a, b]) => b - a));
      const gapsOk = spans.every((x) => x.step !== null && x.step >= x.off - LATE_MS && x.lead <= LEAD_MS && x.tail <= BACK_MS) && gap * 1000 <= longest + BACK_MS;
      const rowsOk = mine === values.length && theirs === 0 && values.length >= r.rows && gapsOk;
      if (!rowsOk) ok8 = false;
      parts.push(`${fname}: ${values.length} rows, ${mine} of them conversions of its own meter (of ${conv[name].text.length} made), ${theirs} of the other's, largest gap ${gap.toFixed(3)} s; unplugged ${spans.map((x) => `${(x.off / 1000).toFixed(3)} s: gap ${x.step === null ? 'none' : `${(x.step / 1000).toFixed(3)} s = last row ${x.lead} ms before + ${x.off} ms + first row ${x.tail} ms after the replug`}`).join(', ')}`);
    }
    const s1 = got[`HMC8042_${SERIALS[2]}_1.CSV`];
    const s1r = s1 === undefined ? { ok: false, why: 'not downloaded' } : checkSupplyFile(s1);
    const events = Object.entries(got).find(([n]) => !n.startsWith('HMC80'));
    const evLines = events === undefined ? [] : events[1].split(/\r?\n/).map((l) => l.split('\t'));
    // X9: exact. Meter 1 was lost twice (w6, w7) and came back each time, so its lines, in the order of their stamps
    // (a `disconnect` is written once the port list has said whether the port is gone, so it can follow a later
    // line in the file), fall into three lives at its three `connect` lines: the first two each hold exactly one
    // `disconnect` and one `gap` (reason=fault), the last neither, and nothing comes before the first connect but
    // its `file` line is in the first life only. A missing gap, disconnect or connect fails it.
    const m1Lines = evLines.filter((c) => c[1] === `HMC8012:${SERIALS[0]}`).map((c, k) => ({ t: c[0], kind: c[2], det: c[3] ?? '', k }))
      .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.k - b.k));
    const m1Kinds = m1Lines.map((l) => l.kind);
    const lives = [];
    for (const l of m1Lines) {
      if (l.kind === 'connect' || lives.length === 0) lives.push([]);
      lives[lives.length - 1].push(l);
    }
    const nOf = (life, kind) => life.filter((l) => l.kind === kind).length;
    const gaps = m1Kinds.filter((k) => k === 'gap').length;
    const newFiles = m1Kinds.filter((k) => k === 'file').length;
    const livesOk = lives.length === 3 && lives.every((life) => life[0].kind === 'connect')
      && lives.slice(0, 2).every((life) => nOf(life, 'disconnect') === 1 && nOf(life, 'gap') === 1 && life.some((l) => l.kind === 'gap' && /^reason=fault$/.test(l.det)))
      && nOf(lives[2], 'disconnect') === 0 && nOf(lives[2], 'gap') === 0 && nOf(lives[0], 'file') === 1 && newFiles === 1;
    const moved = m1Lines.filter((l, j) => l.k !== j).map((l) => `${l.kind}@${l.k}`);
    const said = lives.map((life) => life.map((l) => (l.kind === 'gap' ? `gap(${l.det.replace(/^reason=/, '')})` : l.kind)).join(' ')).join(' || ');
    check('w8 every row of each meter\'s file is a conversion of that meter\'s simulator; the gaps are in its file and in the events file, with no new file', ok8 && s1r.ok && livesOk && got[`HMC8042_${SERIALS[3]}_1.CSV`] === undefined,
      `${parts.join('; ')}; supply 1 ${s1r.ok ? `${s1r.rows} rows` : s1r.why}; events file ${events?.[0] ?? 'missing'}: ${gaps} gaps of ${SERIALS[0]}, ${newFiles} file line, ${lives.length} lives by stamp: ${said}; ${moved.length === 0 ? 'file order = stamp order' : `out of stamp order in the file: ${moved.join(', ')}`}`);

    // Connect on load, ticked here through the settings for the next tab.
    await page.click(`document.querySelector('[data-act="settings"]')`);
    await until('the settings', 3000, () => page.eval(`document.querySelector('#bench-set-connect-on-load input') !== null`));
    await page.click(`document.querySelector('#bench-set-connect-on-load input')`);
    await until('Connect on load stored', 3000, () => page.eval(`/"connectOnLoad":true/.test(localStorage.getItem('bench.settings') || '')`));
    await pull(page, lines, cursor);
    for (const l of lines) l.tab = 1;
    await browser.closePage(page);
    await sleep(1500);

    // ---- tab 2: four granted, meter 2 left streaming, Connect on load on ---------------------------------------------
    script = make({ streaming: true }, [{ device: 'bench-port-1', granted: true }, { device: 'bench-port-2', granted: true }, { device: 'bench-port-3', granted: true }, { device: 'bench-port-4', granted: true }, { device: 'bench-other', granted: true }]);
    const page2 = await fakeTab(browser, `${base}/instruments/main`, script, errors);
    await page2.size(1280, 900);
    const STREAMING = `document.querySelector('li[data-status="streaming"]')`;
    const t2 = Date.now();
    await until('three connected on load and one port streaming', 20000, async () => (await page2.eval(READ_PANELS)).filter((p) => p.status === 'connected').length === 3 && (await page2.eval(`${STREAMING} !== null`)));
    const loadMs = Date.now() - t2;
    const worker2 = await until('the second tab\'s worker', 5000, () => benchWorker(page2));
    const lines2 = [];
    const cursor2 = new Map();
    await pull(page2, lines2, cursor2);
    const onLoad = { panels: await page2.eval(READ_PANELS), done: await page2.eval(`(document.querySelector('[data-testid="bench-col-done"]') || {}).textContent || ''`), stream: await page2.eval(`${STREAMING}.textContent`) };
    const toStreamer = lines2.filter((l) => l.port === 'bench-port-2').length;
    check('w9 Connect on load with granted ports: three bound without a click, the meter left streaming found and sent nothing', onLoad.panels.filter((p) => p.status === 'connected').map((p) => p.serial).join() === [SERIALS[0], SERIALS[2], SERIALS[3]].join() && /Connected on load/.test(onLoad.done)
      && /streaming its readings by itself/.test(onLoad.stream) && toStreamer === 0,
      `${loadMs} ms after opening: ${statusOf(onLoad.panels)}; "${onLoad.done.trim()}"; the streaming port: "${onLoad.stream.slice(0, 90)}…"; ${toStreamer} lines sent to it`);

    // ---- w10: "Stop the stream", behind its question, sends exactly DATA:STREAM 0 ----------------------------------------
    // X9 (D81): while REAL_ACTIONS_ALLOWED does not list stream-stop, the fake (a real link) shows it off with the
    // sentence why and gets nothing; listing it runs the check of the action itself.
    const streamOn = policy.realAllowed.includes('stream-stop');
    if (!streamOn) {
      await sleep(1500);
      await pull(page2, lines2, cursor2);
      const offer = await page2.eval(`(() => { const li = ${STREAMING}; if (li === null) return null; const b = li.querySelector('[data-act="stream-stop"]'); const w = li.querySelector('[data-said="untried"]'); return { disabled: b !== null && b.disabled, said: w === null ? '' : w.textContent }; })()`);
      const toStreamer2 = lines2.filter((l) => l.port === 'bench-port-2').length;
      check('w10 (locked, D81) "Stop the stream" on a real meter shows off with the sentence why; nothing reaches the streaming meter', offer !== null && offer.disabled && /Not tried on real instruments yet/.test(offer.said) && toStreamer2 === 0,
        `button ${offer === null ? 'missing' : offer.disabled ? 'off' : 'ON'}; "${offer === null ? '' : offer.said.trim()}"; ${toStreamer2} lines sent to the streaming meter`);
    } else {
      await page2.click(`document.querySelector('[data-act="stream-stop"]')`);
      await until('the question', 3000, () => page2.eval(`document.querySelector('[data-act="stream-stop-no"]') !== null`));
      const focus = await page2.eval(`document.activeElement.dataset.act`);
      await page2.click(`document.querySelector('[data-act="stream-stop-no"]')`);
      await sleep(1500);
      await pull(page2, lines2, cursor2);
      const kept = lines2.filter((l) => l.port === 'bench-port-2').length;
      await page2.click(`document.querySelector('[data-act="stream-stop"]')`);
      await until('the question again', 3000, () => page2.eval(`document.querySelector('[data-act="stream-stop-yes"]') !== null`));
      await page2.click(`document.querySelector('[data-act="stream-stop-yes"]')`);
      await until('four connected', 15000, async () => { const p = await page2.eval(READ_PANELS); return p.length === 4 && p.every((x) => x.status === 'connected'); });
      // M6b: past the clock measurement after the connect (SYST:TIME? every 50 ms for up to 2.5 s), whose lines could
      // otherwise come between the pull and the fake's byte count below.
      await sleep(3000);
      await pull(page2, lines2, cursor2);
      const toMeter2 = lines2.filter((l) => l.port === 'bench-port-2').map((l) => l.line);
      const rx = await worker2.eval(`self.__fakeSerial.received(${SLOTS.meter2}).filter((x, i) => i % 2 === 1).reduce((a, b) => a + b, 0)`);
      const rxLines = toMeter2.reduce((a, l) => a + l.length + 1, 0);
      check('w10 "Stop the stream" asks first; "Leave it streaming" sends nothing; the Send sends exactly DATA:STREAM 0, then the meter is identified and bound', focus === 'stream-stop-no' && kept === 0 && toMeter2[0] === 'DATA:STREAM 0' && toMeter2[1] === '*IDN?' && toMeter2.filter((l) => /STREAM/i.test(l)).length === 1 && rx === rxLines,
        `focus on "${focus}"; after "Leave it streaming" ${kept} lines; after the Send: ${toMeter2.slice(0, 3).join(', ')}, … (${toMeter2.length} lines, ${toMeter2.filter((l) => /STREAM/i.test(l)).length} with STREAM); the fake's received ${rx} bytes on that port = ${rxLines} in the lines kept`);
    }

    // ---- w11: the console over Web Serial ---------------------------------------------------------------------------------
    await page2.click(IN(0, '[data-act="flip"]'));
    await until('meter 1\'s console', 3000, () => page2.eval(`${IN(0, '[data-testid="bench-console"]')} !== null`));
    await page2.click(IN(0, '[data-act="console-line"]'));
    await page2.type('*IDN?');
    await page2.click(IN(0, '[data-act="console-send"]'));
    await until('the answer', 5000, () => page2.eval(`(() => { const l = ${IN(0, '[data-testid="bench-console-log"]')}; return l !== null && l.children.length > 0; })()`));
    const answer = await page2.eval(`(() => { const li = ${IN(0, '[data-testid="bench-console-log"]')}.lastElementChild; const r = li.querySelector('[data-reply]'); return { kind: li.dataset.kind, text: r ? r.textContent : li.textContent }; })()`);
    check('w11 the console asks meter 1 over Web Serial', answer.kind === 'reply' && answer.text === `HAMEG,HMC8012,${SERIALS[0]},01.207`, `*IDN? answered "${answer.text}" (${answer.kind})`);

    // ---- mf9: step M6b: meter 2's stick file read over Web Serial, byte for byte the fake's ---------------------------------
    // X9 (D81): while REAL_ACTIONS_ALLOWED does not list stick-list and stick-read, meter 1's files on the fake (a real
    // link) show their buttons off with the sentence why and nothing about its files is sent; listing both runs the
    // read itself on meter 2, which w10 connects only once stream-stop is listed too (else that check fails loudly).
    const stickOn = policy.realAllowed.includes('stick-list') && policy.realAllowed.includes('stick-read');
    if (!stickOn) {
      await pull(page2, lines2, cursor2);
      const from9 = lines2.length;
      await until('meter 1\'s files', 3000, () => page2.eval(`${IN(0, '[data-testid="bench-meterfiles"]')} !== null`));
      const files9 = await page2.eval(`(() => { const s = ${IN(0, '[data-testid="bench-meterfiles"]')}; const b = [...s.querySelectorAll('[data-act="stick-list"]')]; const w = s.querySelector('[data-said="untried"]'); return { n: b.length, off: b.every((x) => x.disabled), said: w === null ? '' : w.textContent }; })()`);
      await sleep(1500);
      await pull(page2, lines2, cursor2);
      const fileLines = lines2.slice(from9).filter((l) => /^DATA:(LIST|POIN|DATA)/.test(l.line));
      check('mf9 (locked, D81) Files on the meter on a real meter: List off with the sentence why, and no file line sent',
        files9.n === 2 && files9.off && /Not tried on real instruments yet/.test(files9.said) && fileLines.length === 0,
        `${files9.n} list buttons, ${files9.off ? 'all off' : 'SOME ON'}; "${files9.said.trim()}"; ${fileLines.length} file lines sent`);
      await page2.click(IN(0, '[data-act="flip"]'));
    } else {
      await pull(page2, lines2, cursor2);
      const from9 = lines2.length;
      await page2.click(IN(1, '[data-act="flip"]'));
      await until('meter 2\'s files', 3000, () => page2.eval(`${IN(1, '[data-testid="bench-meterfiles"]')} !== null`));
      await page2.click(`${IN(1, '[data-testid="bench-meterfiles"]')}.querySelector('[data-act="stick-list"][data-where="EXT"]')`);
      await until('its stick listed', 8000, () => page2.eval(`${IN(1, '[data-act="stick-read"][data-file="B0.CSV"]')} !== null`));
      const t9 = Date.now();
      await page2.click(IN(1, '[data-act="stick-read"][data-file="B0.CSV"]'));
      const saved9 = await until('B0.CSV saved', 30000, () => page2.eval(`(() => { const s = ${IN(1, '[data-testid="bench-meterfiles"]')}; const x = s.querySelector('[data-said="saved"], [data-said="failed"], [data-said="refused"]'); return x === null ? null : { said: x.dataset.said, text: x.textContent, bytes: Number(x.dataset.bytes) }; })()`), 100);
      const took9 = Date.now() - t9;
      let text9 = '';
      if (saved9.said === 'saved') {
        await sleep(500); // the wait's line goes away as the result comes: let the layout settle before the click
        await page2.click(IN(1, '[data-act="stick-download"]'));
        const file9 = await until('the download of B0.CSV', 10000, () => browser.downloads.get('B0.CSV'));
        browser.downloads.delete('B0.CSV');
        text9 = readFileSync(file9, 'latin1');
      }
      const truth9 = await worker2.eval(`self.__benchFake.fileText('m2', 'EXT', 'B0.CSV')`);
      await sleep(1500);
      await pull(page2, lines2, cursor2);
      const to9 = lines2.slice(from9).filter((l) => l.port === 'bench-port-2').map((l) => l.line);
      const k9 = to9.indexOf('DATA:DATA? "B0.CSV",EXT');
      const at9 = lines2.slice(from9).filter((l) => l.port === 'bench-port-2');
      const quiet9 = k9 >= 0 && k9 + 1 < at9.length ? at9[k9 + 1].at - at9[k9].at : NaN;
      check('mf9 over Web Serial meter 2\'s stick is listed and B0.CSV (4 200 rows) read to this computer: the download equals the fake meter\'s file byte for byte; the meter got DATA:LOG:STAT?, DATA:LIST? EXT and DATA:POIN?, then nothing between DATA:DATA? and its quiet end',
        saved9.said === 'saved' && typeof truth9 === 'string' && truth9.length > 90000 && text9 === truth9 && saved9.bytes === truth9.length
          && to9.includes('DATA:LIST? EXT') && to9.includes('DATA:POIN? "B0.CSV",EXT') && to9.filter((l) => l === 'DATA:LOG:STAT?').length >= 2 && k9 >= 0 && quiet9 >= 3000 && !to9.some((l) => /DEL/i.test(l)),
        `"${saved9.text}" after ${took9} ms; downloaded ${text9.length} bytes, the fake's file ${truth9 === null ? 'null' : truth9.length} bytes, ${text9 === truth9 ? 'equal' : 'DIFFERENT'}; lines to meter 2 with DATA: ${to9.filter((l) => /^DATA/.test(l)).join(' | ')}; the next line ${quiet9} ms after DATA:DATA?`);
      await page2.click(IN(1, '[data-act="flip"]'));
    }

    // ---- w13 (BL528): receive errors on meter 1's port: Break, Framing, Buffer overrun; the link goes on ------------------
    // The fake errors the port's readable as Chromium does (each a recoverable DOMException); SerialLink takes a new
    // reader. A reply cut by one is at worst a missed poll: the meter stays connected and keeps being read.
    const m1 = await cardOf(page2, SERIALS[0]);
    await pull(page2, lines2, cursor2);
    const before13 = lines2.length;
    const seen13 = [];
    for (const kind of ['BreakError', 'FramingError', 'BufferOverrunError']) {
      await page2.eval(FAKE(`f.inject(${SLOTS.meter1}, '${kind}')`));
      seen13.push(...(await statuses(page2, SERIALS[0], 1000)));
    }
    const tInj = Date.now();
    await sleep(2500);
    await pull(page2, lines2, cursor2);
    const after13 = lines2.slice(before13).filter((l) => l.port === 'bench-port-1');
    const late13 = after13.filter((l) => l.at >= tInj).length;
    const p13 = (await page2.eval(READ_PANELS))[m1];
    check('w13 Break, Framing and Buffer overrun errors on meter 1\'s port (the fake\'s inject): it stays connected and is read on, with no reconnect',
      seen13.every((st) => st === 'connected') && p13.status === 'connected' && late13 >= 5 && !after13.some((l) => l.line === '*IDN?'),
      `statuses while injecting: ${[...new Set(seen13)].join(', ')}; ${after13.length} lines to meter 1 over the injections, ${late13} in the 2.5 s after the last, *IDN? among them ${after13.filter((l) => l.line === '*IDN?').length} times; now ${p13.status}${p13.pill ? ` (${p13.pill})` : ''}`);
    // BL556: each is a warning of meter 1 ("Receive errors 3" on its card's back) and one `rx-error` line of the events
    // (kept in the session folder's pending-events.txt while nothing is logged; any plain file under bench/ is read).
    await page2.click(IN(m1, '[data-act="flip"]'));
    await until('meter 1\'s receive errors on its back', 4000, () => page2.eval(`${IN(m1, '[data-testid="bench-warnings"] li[data-kind="rxError"]')} !== null`)).catch(() => {});
    const warn13 = await page2.eval(`(() => { const li = ${IN(m1, '[data-testid="bench-warnings"] li[data-kind="rxError"]')}; return li === null ? null : { text: li.textContent.trim(), n: Number(li.querySelector('b').textContent) }; })()`);
    await page2.click(IN(m1, '[data-act="flip"]'));
    const rx13 = await page2.eval(`(async () => {
      const lines = [], failed = [];
      const walk = async (dir, at) => {
        for await (const [name, h] of dir.entries()) {
          if (h.kind === 'directory') { if (name !== 'debug') await walk(h, at + name + '/'); continue; }
          if (/\\.gz$/.test(name)) continue;
          try { const f = await h.getFile(); if (f.size > 8e6) continue; for (const l of (await f.text()).split('\\n')) if (l.split('\\t')[2] === 'rx-error') lines.push(l.split('\\t').slice(1).join(' | ')); }
          catch (e) { failed.push(at + name + ': ' + (e && e.name)); }
        }
      };
      try { await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('bench'), ''); } catch (e) { failed.push('bench: ' + (e && e.name)); }
      return { lines, failed };
    })()`);
    const want13 = ['BreakError', 'FramingError', 'BufferOverrunError'];
    const mine13 = rx13.lines.filter((l) => l.startsWith(`HMC8012:${SERIALS[0]} | `));
    check('w13 (BL556) the three receive errors are on meter 1\'s card as "Receive errors 3" among its warnings, and each is one rx-error line of the events with count=1 and its port',
      warn13 !== null && warn13.n === 3 && /^Receive errors/.test(warn13.text) && mine13.length === 3 && want13.every((n, k) => new RegExp(`^HMC8012:${SERIALS[0]} \\| rx-error \\| error=${n}; count=1; port=`).test(mine13[k])),
      `the card says ${warn13 === null ? 'nothing' : `"${warn13.text}"`}; ${mine13.length} rx-error lines of meter 1: ${mine13.map((l) => l.split(' | ')[2].slice(0, 70)).join(' / ')}${rx13.failed.length ? `; not read: ${rx13.failed.join(', ')}` : ''}`);

    // ---- w14 (BL528): a NetworkError without a disconnect event on supply 1's port: lost, then back on the same port ------
    // The port stays plugged in (no `disconnect`), so the link is "lost" with its port still there and tried again;
    // the reopen identifies it first (*IDN?) and binds it by its serial, not frozen (the fake's close returns).
    await pull(page2, lines2, cursor2);
    const before14 = lines2.length;
    const t14 = Date.now();
    await page2.eval(FAKE(`f.inject(${SLOTS.supply1}, 'NetworkError')`));
    const seen14 = await statuses(page2, SERIALS[2], 1500);
    await until('supply 1 connected again', 20000, async () => (await page2.eval(READ_PANELS))[await cardOf(page2, SERIALS[2])].status === 'connected', 100);
    const back14 = Date.now() - t14;
    await sleep(1500);
    await pull(page2, lines2, cursor2);
    const to14 = lines2.slice(before14).filter((l) => l.port === 'bench-port-3').map((l) => l.line);
    const fake14 = await page2.eval(FAKE(`(await f.state())[${SLOTS.supply1}]`));
    const ports14 = (await page2.eval(PORTS)).filter((x) => x.status === 'frozen');
    check('w14 a NetworkError without a disconnect event on supply 1\'s port: the link ends, the port (still plugged in) is opened again, identified by *IDN? and bound, not frozen',
      seen14.some((st) => st === 'lost' || st === 'notAnswering') && to14.includes('*IDN?') && fake14.plugged && ports14.length === 0,
      `statuses after the inject: ${seen14.join(' → ')}; connected again ${back14} ms after it; ${to14.length} lines to its port after it, *IDN? ${to14.includes('*IDN?') ? `the ${to14.indexOf('*IDN?') + 1}. line` : 'NOT sent'}; the slot plugged ${fake14.plugged}; frozen ports ${ports14.length}`);

    // ---- w15 (BL528): the console's refusals and a nickname over Web Serial ------------------------------------------------
    // K3's q2 and q3 on `#sim`, here on a real transport: nothing refused reaches the port, the name is the page's and
    // the worker's only (no line sent for it), and it is cleared again so tab 3 (rm7–rm8) finds the plain names.
    await pull(page2, lines2, cursor2);
    const before15 = lines2.length;
    await page2.click(IN(m1, '[data-act="flip"]'));
    await until('meter 1\'s console', 3000, () => page2.eval(`${IN(m1, '[data-testid="bench-console"]')} !== null`));
    const SAID15 = `(() => { const e = ${IN(m1, '[data-testid="bench-console"] [data-said="refused"], [data-testid="bench-console"] [data-said="failed"]')}; return e ? e.dataset.said + ': ' + e.textContent : ''; })()`;
    const refusals = [];
    for (const [line, want] of [['MEAS:VOLT?', /MEAS queries are never sent/], ['*RST;*IDN?', /One query per line/], ['SYST:TIME 1,2,3', /is not a query/], ['FOO:BAR?', /list of read-only queries/]]) {
      await fill(page2, IN(m1, '[data-act="console-line"]'), line);
      await page2.click(IN(m1, '[data-act="console-send"]'));
      await until(`the refusal of ${line}`, 4000, async () => want.test(await page2.eval(SAID15)));
      refusals.push(await page2.eval(SAID15));
    }
    await fill(page2, IN(m1, '[data-act="nick-field"]'), 'x;y');
    await page2.click(IN(m1, '[data-act="nick-save"]'));
    await until('the name refused', 3000, () => page2.eval(`${IN(m1, '[data-testid="bench-nickname"] [data-said="refused"]')} !== null`));
    await fill(page2, IN(m1, '[data-act="nick-field"]'), '  Bench DMM ');
    await page2.click(IN(m1, '[data-act="nick-save"]'));
    await until('the name on the card', 4000, () => page2.eval(`(${IN(m1, 'header [data-testid="bench-nick"]')} || {}).textContent === 'Bench DMM'`));
    const named = await page2.eval(`${CARD(m1)}.getAttribute('aria-label')`);
    await fill(page2, IN(m1, '[data-act="nick-field"]'), '');
    await page2.click(IN(m1, '[data-act="nick-save"]'));
    await until('the name taken away', 4000, () => page2.eval(`${IN(m1, 'header [data-testid="bench-nick"]')} === null`));
    const cleared = await page2.eval(`${CARD(m1)}.getAttribute('aria-label')`);
    await sleep(800);
    await pull(page2, lines2, cursor2);
    const to15 = lines2.slice(before15).filter((l) => l.port === 'bench-port-1').map((l) => l.line);
    const leaked = to15.filter((l) => /MEAS|RST|FOO|SYST:TIME 1|Bench|x;y/.test(l));
    await page2.click(IN(m1, '[data-act="flip"]'));
    check('w15 over Web Serial the console\'s refusals are said in words and nothing refused reaches the meter; a nickname is refused, saved and cleared with no line sent for it',
      refusals.length === 4 && refusals.every((r) => /^refused: Not sent\./.test(r)) && leaked.length === 0 && to15.length > 0 && named === `Bench DMM (HMC8012 ${SERIALS[0]})` && cleared === `HMC8012 ${SERIALS[0]}`,
      `${refusals.map((r) => `"${r.slice(9, 70)}…"`).join(', ')}; ${to15.length} lines to meter 1 meanwhile, ${leaked.length} of them refused or naming lines${leaked.length ? `: ${leaked.join(', ')}` : ''}; named "${named}", cleared "${cleared}"`);

    // ---- w16 (BL528, D48): a port whose close never returns, on the real transport: frozen, and never opened again --------
    // The close of supply 2's fake port (in the worker, this port object only) is made to never return before its
    // Disconnect: after CLOSE_RACE_MS (2 s) the port is frozen, the card says so, and no line reaches it after.
    const s2 = await cardOf(page2, SERIALS[3]);
    const hung = await worker2.eval(`(async () => { const p = (await navigator.serial.getPorts()).find((x) => x._slot === ${SLOTS.supply2} && x._open); if (!p) return false;
      p.close = () => { self.__hungCloses = (self.__hungCloses || 0) + 1; return new Promise(() => {}); }; return true; })()`);
    if (await page2.eval(`${IN(s2, '[data-act="disconnect"]')} === null`)) await page2.click(IN(s2, '[data-act="flip"]'));
    await page2.click(IN(s2, '[data-act="disconnect"]'));
    await sleep(150);
    if (await page2.eval(`document.querySelector('[data-act="disconnect-yes"]') !== null`)) await page2.click(`document.querySelector('[data-act="disconnect-yes"]')`);
    const t16 = Date.now();
    await until('supply 2 frozen', 8000, async () => (await page2.eval(READ_PANELS))[s2].status === 'frozen', 100);
    const frozenMs = Date.now() - t16;
    await pull(page2, lines2, cursor2);
    const before16 = lines2.length;
    const connect16 = await page2.eval(`(() => { const b = ${IN(s2, '[data-act="connect"]')}; return b === null ? 'none' : b.disabled ? 'off' : 'on'; })()`);
    if (connect16 === 'on') await page2.click(IN(s2, '[data-act="connect"]'));
    await sleep(3000);
    await pull(page2, lines2, cursor2);
    const p16 = (await page2.eval(READ_PANELS))[s2];
    const to16 = lines2.slice(before16).filter((l) => l.port === 'bench-port-4').length;
    const closes = await worker2.eval(`self.__hungCloses || 0`);
    const port16 = (await page2.eval(PORTS)).filter((x) => x.status === 'frozen');
    check('w16 (D48) a port whose close never returns, on the real transport: frozen about 2 s after Disconnect, said on the card, and never opened again (Connect included)',
      hung && closes === 1 && frozenMs >= 1500 && frozenMs <= 5000 && p16.status === 'frozen' && /USB stuck: its port does not close/.test(p16.statusText) && to16 === 0,
      `close hung ${closes} time(s); frozen ${frozenMs} ms after Disconnect; card "${p16.statusText.trim().slice(0, 90)}"; Connect ${connect16}${connect16 === 'on' ? ' (pressed)' : ''}; ${to16} lines to its port in the 3 s after; port lines frozen: ${port16.length ? port16.map((x) => `"${x.text.slice(0, 60)}"`).join(', ') : 'none'}`);

    // ---- w17 (BL528): the port lines (the streaming meter's, a frozen port's if listed) at 390 px and in Bokmål ------------
    // The language is changed at 1280 px, where its button is in the site's header (at 390 px the click did not reach it).
    await page2.click(LANGUAGE);
    await sleep(600);
    await page2.size(390, 844, true);
    await sleep(600);
    const ph17 = await page2.eval(`({ ...${OVERFLOW}, n: document.querySelectorAll('li[data-port]').length, wide: [...document.querySelectorAll('li[data-port], li[data-port] *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length,
      lang: (() => { const b = ${LANGUAGE}; if (!b) return 'none'; const r = b.getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + '×' + Math.round(r.height); })(),
      low: [...document.querySelectorAll('li[data-port] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height < 43.5; }).map((b) => b.dataset.act || b.textContent.trim()) })`);
    const nb17 = { ports: await page2.eval(PORTS), card: (await page2.eval(READ_PANELS))[s2].statusText };
    await page2.size(1280, 900);
    await sleep(400);
    await page2.click(LANGUAGE);
    await sleep(400);
    const stream17 = nb17.ports.find((x) => x.status === 'streaming');
    check('w17 in Bokmål at 390 px the port lines fit with no sideways scroll and 44 px buttons, the streaming meter\'s line and the frozen supply in Norwegian',
      ph17.n >= 1 && ph17.scroll <= ph17.inner && ph17.wide === 0 && ph17.low.length === 0 && stream17 !== undefined && /strømmer avlesningene sine av seg selv/.test(stream17.text) && /USB henger/.test(nb17.card),
      `${ph17.n} port lines; scrollWidth ${ph17.scroll} of ${ph17.inner}, ${ph17.wide} past the edge, buttons under 44 px: ${ph17.low.length ? ph17.low.join(', ') : 'none'}; Bokmål: ${nb17.ports.map((x) => `${x.status} "${x.text.slice(0, 70)}…"`).join('; ')}; supply 2's card "${nb17.card.trim().slice(0, 70)}"; the language button at 390 px ${ph17.lang}`);

    // ---- w12: nothing outside the allow-lists reached any fake device during the whole run -----------------------------
    await pull(page2, lines2, cursor2);
    for (const l of lines2) l.tab = 2;
    const all = lines.concat(lines2);
    const bad = all.filter((l) => {
      if (l.port === 'bench-other') return true;
      if (l.line === 'DATA:STREAM 0') return !(streamOn && l.tab === 2 && l.port === 'bench-port-2');
      const allow = l.inst.startsWith('m') ? policy.meter : policy.supply;
      if (policy.parts(l.line).every((p) => allow.has(p))) return false;
      // M6b: the file lines of mf9's list and read (the gate's own patterns), to meter 2 in the second tab only.
      return !(stickOn && policy.stick.some((p) => p.test(l.line)) && l.tab === 2 && l.inst === 'm2');
    });
    const kinds = [...new Set(all.map((l) => l.line))].sort();
    check('w12 every line any fake device received is on its driver\'s or console\'s allow-list; DATA:STREAM 0 once, on the streaming meter after the Send (none while locked, D81); the other vendor\'s board nothing', bad.length === 0 && all.filter((l) => l.line === 'DATA:STREAM 0').length === (streamOn ? 1 : 0) && all.length > 500,
      `${all.length} lines over both tabs, ${kinds.length} different: ${kinds.join(' | ')}; outside the lists: ${bad.length === 0 ? 'none' : bad.slice(0, 5).map((l) => `${l.port} "${l.line}"`).join(', ')}`);
    await browser.closePage(page2);

    // ---- rm7–rm8 (step C6b): Remove over Web Serial, in a third tab -----------------------------------------------------
    await c6SerialChecks(browser, base, { check, errors, make, setScript: (s) => { script = s; }, benchWorker, SERIALS });
  } finally {
    await fetchHook.stop();
  }
}
