// Instrument control, the page in a browser: the checks of step G3 (g1–g12, docs/debug-log/plan.md; g13 since G6b, g14 since G7b), the opt-in
// debug log's page and "Reconnect after a reload", on the simulated bench. Called by check.mjs after C7b's checks
// (and alone with `--g3`). Its own recorder (`window.__g3`, wrapping `Worker.prototype.postMessage` before the page's
// scripts run) keeps the commands these checks are about (`debugStart`, `debugStop`, `connect`, `reconnect`,
// `simulate`), so "nothing was asked of the worker" is read, not assumed. It closes the tab it is given and ends on a
// tab of its own. Nothing is sent to a real instrument, and nothing leaves the computer.

import { readFileSync } from 'node:fs';
import { sleep, until } from './cdp.mjs';
import { openSettings } from './check-view.mjs';
import { fileRow, OVERFLOW, PANELS, READ_FILES, READ_PANELS } from './dom.mjs';

const RECORD = `(() => { const sent = []; window.__g3 = sent; const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    window.__g3worker = this;
    try { if (m !== null && typeof m === 'object' && ['debugStart', 'debugStop', 'connect', 'reconnect', 'simulate'].includes(m.type)) sent.push({ type: m.type, key: m.key ?? null, keys: m.keys ?? null, categories: m.categories ?? null, test: m.test ?? null }); } catch {}
    return post.call(this, m, ...rest); }; })()`;
const G3 = `(window.__g3 || [])`;
const CARD = `document.querySelector('[data-testid="bench-debug-log"]')`;
const CHIP = `document.querySelector('[data-testid="bench-debug-chip"]')`;
const BOX = (cat) => `${CARD}.querySelector('[data-cat="${cat}"] input')`;
const TAB = (id) => `document.querySelector('[data-tab="${id}"]')`;
const READ_CARD = `(() => { const c = ${CARD}; if (c === null) return null; return {
  on: c.dataset.on !== undefined,
  cats: [...c.querySelectorAll('[data-cat]')].map((l) => ({ id: l.dataset.cat, ticked: l.querySelector('input').checked, text: l.innerText.replace(/\\s+/g, ' '), said: (l.querySelector('[data-said]') || {}).dataset?.said ?? null })),
  state: c.querySelector('[data-testid="bench-debug-log-state"]').innerText.replace(/\\s+/g, ' '),
  start: !!c.querySelector('[data-act="dlog-start"]'), stop: !!c.querySelector('[data-act="dlog-stop"]'),
  text: c.innerText.replace(/\\s+/g, ' ') }; })()`;
const READ_CHIP = `(() => { const b = ${CHIP}; if (b === null) return null; const s = b.querySelector('span'); const r = b.getBoundingClientRect();
  return { text: b.innerText.trim(), whole: s === null || s.scrollWidth <= s.clientWidth + 1, l: r.left, r: r.right, w: r.width, visible: r.width > 0 && r.right <= window.innerWidth + 0.5 && r.left >= -0.5 }; })()`;
const KEPT = `(() => { const s = sessionStorage.getItem('bench.debugLog'); return s === null ? null : JSON.parse(s); })()`;
const KEYS = `(() => { const s = sessionStorage.getItem('bench.connected'); return s === null ? null : JSON.parse(s).keys; })()`;
const DEBUG_DIR = `(async () => { const root = await navigator.storage.getDirectory(); let bench; try { bench = await root.getDirectoryHandle('bench'); } catch { return 'no bench'; }
  try { const d = await bench.getDirectoryHandle('debug'); const names = []; for await (const [n] of d.entries()) names.push(n); return names; } catch { return null; } })()`;
// G7b: the capture files in the debug folders, and Mark now posted to the bench's worker as its client would (the page
// does not expose its client; the recorder keeps the worker), answered in its \`done\`.
const CAPTURES = `(async () => { const root = await navigator.storage.getDirectory(); try { const d = await (await root.getDirectoryHandle('bench')).getDirectoryHandle('debug');
  const out = []; for await (const [, h] of d.entries()) if (h.kind === 'directory') for await (const [f] of h.entries()) if (f.includes('_capture-')) out.push(f); return out; } catch { return []; } })()`;
const MARK = `new Promise((resolve) => { const w = window.__g3worker; if (!w) { resolve({ error: 'no worker seen' }); return; } const req = 990001;
  const on = (e) => { const m = e.data; if (m && m.type === 'done' && m.req === req) { w.removeEventListener('message', on); resolve('error' in m ? { error: m.error } : { mark: m.mark ?? null }); } };
  w.addEventListener('message', on); w.postMessage({ type: 'debugMark', req }); setTimeout(() => resolve({ error: 'no answer in 5 s' }), 5000); })`;
const DEBUG_FILES = `${READ_FILES}.filter((f) => /^InstrumentControl_debug_.*\\.txt$/.test(f.name))`;
const RAIL_FOLDED = `(document.querySelector('[data-act="rail-fold"]') || {}).getAttribute?.('aria-expanded') === 'false'`;
const LINKED = `${PANELS}.filter((p) => p.dataset.status === 'connected').map((p) => p.querySelector('h3').textContent + ':' + p.querySelector('header b').textContent).sort()`;

async function at(page, hash) {
  await page.eval(`history.replaceState(null, '', location.pathname + '${hash}')`);
  await page.send('Page.reload', {});
  await sleep(300);
}

async function toFilesView(page) {
  await page.click(TAB('files'));
  await until('the Files view', 3000, () => page.eval(`document.querySelector('[data-testid="bench-files"]') !== null && !document.querySelector('[data-bench-view="files"]').hidden`));
}

async function chipPanel(page) {
  if (await page.eval(`${CHIP}.getAttribute('aria-expanded') !== 'true'`)) await page.click(CHIP);
  await until('the chip\'s panel', 3000, () => page.eval(`${CHIP}.getAttribute('aria-expanded') === 'true'`));
  return page.eval(`(() => { const p = document.getElementById(${CHIP}.getAttribute('aria-controls')); return { text: p.innerText.replace(/\\s+/g, ' '), carried: p.querySelector('[data-dlog="chip-carried"]') !== null, file: (p.querySelector('[data-dlog="chip-file"]') || {}).textContent ?? '' }; })()`);
}

export async function g3Checks(page, { check, boot, shots, browser, errors, base, download }) {
  const shot = async (p, name) => { if (shots !== null && shots !== undefined) await p.screenshot(`${shots}/${name}.png`); };
  await page.size(1280, 900);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.eval(`localStorage.removeItem('bench.settings'); sessionStorage.removeItem('bench.debugLog'); sessionStorage.removeItem('bench.connected')`);
  await at(page, '#sim');
  await boot(page);
  const origin = new URL(base).origin;

  // ---- g1: the card, off; nothing stored or asked before Start ---------------------------------------------------------
  await openSettings(page);
  await until('the debug log card', 3000, () => page.eval(`${CARD} !== null`));
  const c1 = await page.eval(READ_CARD);
  const dir1 = await page.eval(DEBUG_DIR);
  const kept1 = await page.eval(KEPT);
  const sent1 = await page.eval(`${G3}.filter((m) => m.type === 'debugStart').length`);
  const want = ['lag', 'page', 'clocks', 'storage', 'links', 'computer', 'otherTabs', 'environment', 'errors'];
  const ticked1 = c1.cats.filter((c) => c.ticked).map((c) => c.id);
  const scpi = c1.cats.find((c) => c.id === 'scpi');
  const idle = c1.cats.find((c) => c.id === 'idle');
  check('g1 Settings has the Debug log card, off: what it is and that it is never sent, eleven ticks in words (all but idle and the SCPI trace), the SCPI trace marked large and idle asking the browser; nothing in OPFS, sessionStorage or the worker before Start',
    c1 !== null && !c1.on && c1.start && !c1.stop && /never sent anywhere/.test(c1.text) && /attach it to the issue yourself/.test(c1.text) && c1.cats.length === 11 && ticked1.join() === want.join()
      && /Large/.test(scpi.text) && /Asks the browser/.test(idle.text) && !c1.cats.some((c) => /^[a-z]+[A-Z]?[a-z]*$/.test(c.text.trim())) && /^Off: nothing is recorded/.test(c1.state)
      && dir1 === null && kept1 === null && sent1 === 0 && (await page.eval(`${CHIP} === null`)),
    `card ${c1 === null ? 'missing' : `off ${!c1.on}, ticked ${ticked1.join(', ')}, scpi "${scpi.text.slice(-12)}", idle "${idle.text.slice(-20)}", state "${c1.state}"`}; bench/debug ${JSON.stringify(dir1)}, sessionStorage ${JSON.stringify(kept1)}, debugStart posted ${sent1}`);

  // ---- g2: the idle tick asks the browser at the click: refused stays off and says so; allowed ticks it ------------------
  const hasIdle = await page.eval(`typeof IdleDetector === 'function'`);
  if (hasIdle) {
    await browser.conn.send('Browser.setPermission', { permission: { name: 'idle-detection' }, setting: 'denied', origin });
    await page.click(BOX('idle'));
    await until('the refusal said', 5000, () => page.eval(`${CARD}.querySelector('[data-said="refused"]') !== null`));
    const refused = await page.eval(`({ ticked: ${BOX('idle')}.checked, said: ${CARD}.querySelector('[data-said]').textContent })`);
    await browser.conn.send('Browser.setPermission', { permission: { name: 'idle-detection' }, setting: 'granted', origin });
    await page.click(BOX('idle'));
    await until('idle ticked', 5000, () => page.eval(`${BOX('idle')}.checked`));
    const granted = await page.eval(`({ ticked: ${BOX('idle')}.checked, said: ${CARD}.querySelector('[data-cat="idle"] [data-said]') === null })`);
    check('g2 the idle tick asks the browser at the click: refused, it stays off and says so; allowed, it is ticked',
      !refused.ticked && /did not allow/.test(refused.said) && granted.ticked && granted.said,
      `refused: ticked ${refused.ticked}, "${refused.said}"; allowed: ticked ${granted.ticked}, no note ${granted.said}`);
  } else {
    await page.click(BOX('idle'));
    await until('the missing API said', 3000, () => page.eval(`${CARD}.querySelector('[data-said="missing"]') !== null`));
    check('g2 the idle tick without IdleDetector stays off and says so', !(await page.eval(`${BOX('idle')}.checked`)), 'this Edge has no IdleDetector: the tick says so and stays off');
  }

  // ---- g3: Start: the chip in the run bar (rail folded), the state, the file in OPFS only after the click ----------------
  await page.click(`${CARD}.querySelector('[data-act="dlog-start"]')`);
  await until('the chip', 5000, () => page.eval(`${CHIP} !== null`));
  await until('the first write', 8000, async () => Array.isArray(await page.eval(DEBUG_DIR)));
  await sleep(500);
  const c3 = await page.eval(READ_CARD);
  const chip3 = await page.eval(READ_CHIP);
  const kept3 = await page.eval(KEPT);
  const dir3 = await page.eval(DEBUG_DIR);
  const folded = await page.eval(RAIL_FOLDED);
  const starts3 = await page.eval(`${G3}.filter((m) => m.type === 'debugStart')`);
  check('g3 Start: one debugStart with the ticks, the chip "Debug log on · <size>" whole in the run bar with the rail folded, the card on with its file, size and lines; the on-state in sessionStorage; the file\'s folder made',
    c3.on && c3.stop && /^On since \d\d:\d\d:\d\d\. .*\d (B|kB|MB) · \d+ lines/.test(c3.state) && /InstrumentControl_debug_\d{4}-\d\d-\d\d_\d{6}(-\d+)?\.txt/.test(c3.state)
      && /^Debug log on · [\d.]+ (B|kB|MB)$/.test(chip3.text) && chip3.whole && chip3.visible && folded
      && starts3.length === 1 && starts3[0].categories.join() === (hasIdle ? [...want.slice(0, 9), 'idle'] : want).join() && kept3 !== null && kept3.on === true && Array.isArray(dir3) && dir3.length === 1,
    `chip "${chip3.text}" (whole ${chip3.whole}, in sight ${chip3.visible}, rail folded ${folded}); card "${c3.state.slice(0, 120)}"; debugStart ${starts3.map((m) => m.categories.join('+')).join(' | ')}; kept ${JSON.stringify(kept3)}; bench/debug ${JSON.stringify(dir3)}`);
  await shot(page, 'g3-on');

  // ---- g4: the file in Files: its own tag, Download and Delete refused while written (said), no folder; then Stop -------
  await toFilesView(page);
  const f4 = (await page.eval(DEBUG_FILES))[0];
  await page.click(CHIP);
  const panel4 = await chipPanel(page);
  await page.click(`document.querySelector('[data-act="dlog-chip-stop"]')`);
  await until('the chip gone', 8000, () => page.eval(`${CHIP} === null`));
  await until('the file finished', 8000, async () => (await page.eval(DEBUG_FILES)).some((f) => f.name === f4.name && f.state === 'ready'));
  const f4b = (await page.eval(DEBUG_FILES)).find((f) => f.name === f4.name);
  const text4 = await download(page, f4.name);
  const lines4 = text4.split('\n');
  const kept4 = await page.eval(KEPT);
  check('g4 the debug file in Files: "Debug log" tag, Download and Delete off with the reason while written, no Save to folder; Stop in the chip\'s panel; finished, it downloads with its header, the page\'s relayed lines and the summary; sessionStorage cleared',
    f4 !== undefined && /^Debug log: events · /.test(f4.meta) && /being written \(Debug log on\)/.test(f4.meta) && /stop the debug log first/.test(f4.meta) && f4.buttons.includes('Download (off)') && f4.buttons.includes('Delete (off)') && !f4.buttons.some((b) => /folder/i.test(b))
      && panel4.file === f4.name && /Stop/.test(panel4.text) && /Open its settings/.test(panel4.text)
      && f4b.state === 'ready' && f4b.buttons.includes('Download') && f4b.buttons.includes('Delete')
      && /^# Instrument control debug log/.test(lines4[0]) && lines4.some((l) => /\tpage\t/.test(l)) && lines4.some((l) => /^# summary/i.test(l) || /^# .*worst/i.test(l)) && kept4 === null,
    `"${f4 && f4.meta.slice(0, 90)}" [${f4 && f4.buttons.join(', ')}]; chip panel "${panel4.text.slice(0, 80)}"; after Stop ${f4b.state} [${f4b.buttons.join(', ')}]; download ${text4.length} B, ${lines4.length} lines, first "${lines4[0]}", page lines ${lines4.filter((l) => /\tpage\t/.test(l)).length}; kept ${JSON.stringify(kept4)}`);

  // ---- g5: Copy debug offers the debug log's summary as one more part --------------------------------------------------
  await openSettings(page);
  await page.click(`document.querySelector('[data-act="debug"]')`);
  await until('Copy debug ready', 8000, () => page.eval(`document.querySelector('[data-testid="bench-debug"] [data-act="debug-json"]') !== null && !document.querySelector('[data-testid="bench-debug"] [data-act="debug-json"]').disabled`));
  const part5 = await page.eval(`(() => { const b = document.querySelector('[data-testid="bench-debug"] [data-part="debugLog"]'); return b === null ? null : { checked: b.checked, text: b.parentElement.textContent }; })()`);
  for (const k of [...browser.downloads.keys()]) if (/^bench-debug-.*\.json$/.test(k)) browser.downloads.delete(k);
  await page.click(`document.querySelector('[data-testid="bench-debug"] [data-act="debug-json"]')`);
  const jsonName = await until('the JSON download', 8000, () => [...browser.downloads.keys()].find((k) => /^bench-debug-.*\.json$/.test(k)));
  const json5 = JSON.parse(readFileSync(browser.downloads.get(jsonName), 'utf8'));
  browser.downloads.delete(jsonName);
  await page.click(`document.querySelector('[data-act="debug-close"]')`);
  await until('the dialog closed', 3000, () => page.eval(`document.querySelector('[data-testid="bench-debug"]') === null`));
  check('g5 Copy debug has the part "The debug log’s state and summary", ticked; its JSON carries the log\'s file, state and summary lines and no line of the log itself',
    part5 !== null && part5.checked && /summary/.test(part5.text) && Array.isArray(json5.included) && json5.included.includes('debugLog') && json5.debugLog && json5.debugLog.file === f4.name
      && json5.debugLog.on === false && Array.isArray(json5.debugLog.summary) && json5.debugLog.summary.length > 0 && !JSON.stringify(json5).includes('\\tpage\\t'),
    `part ${JSON.stringify(part5)}; JSON ${jsonName}: included ${json5.included}, debugLog ${json5.debugLog ? `${json5.debugLog.file}, on ${json5.debugLog.on}, ${json5.debugLog.summary.length} summary lines` : 'missing'}`);

  // ---- g6: on again, then a reload of the tab: still on (chip says so), a new file, the old one listed -----------------
  await until('the card', 3000, () => page.eval(`${CARD} !== null`));
  await page.click(`${CARD}.querySelector('[data-act="dlog-start"]')`);
  await until('the chip', 5000, () => page.eval(`${CHIP} !== null`));
  await sleep(3500);
  const before6 = await page.eval(`${CARD}.querySelector('[data-dlog="file"]').textContent`);
  await at(page, '#sim');
  await boot(page);
  await until('the chip after the reload', 10000, () => page.eval(`${CHIP} !== null`));
  await sleep(3500);
  const panel6 = await chipPanel(page);
  await page.key('Escape', 'Escape', 27);
  const starts6 = await page.eval(`${G3}.filter((m) => m.type === 'debugStart')`);
  await toFilesView(page);
  const files6 = await page.eval(DEBUG_FILES);
  const now6 = files6.find((f) => f.name === panel6.file);
  const old6 = files6.find((f) => f.name === before6);
  await openSettings(page);
  const c6 = await page.eval(READ_CARD);
  check('g6 a reload of the tab keeps it on: the page sends debugStart again with the same ticks, a new file (the chip and the card say it was kept across a reload), the file before the reload listed with the earlier ones',
    panel6.carried && panel6.file !== '' && panel6.file !== before6 && starts6.length === 1 && starts6[0].categories.join() === starts3[0].categories.join()
      && now6 !== undefined && now6.state === 'writing' && !now6.recovered && old6 !== undefined && old6.recovered && files6.length === 3 && c6.on && /Kept on across a reload/.test(c6.state),
    `before "${before6}", after "${panel6.file}" (chip carried ${panel6.carried}); debugStart after the reload ${starts6.map((m) => m.categories.join('+')).join(' | ')}; files ${files6.map((f) => `${f.name.slice(24)} ${f.state}${f.recovered ? ' (earlier)' : ''}`).join(', ')}; card "${c6.state.slice(0, 100)}"`);

  // ---- g7: phone width (390 px): the chip whole on its line, the card and the Files view without sideways scroll ---------
  await page.size(390, 844, true);
  await sleep(500);
  const chip7 = await page.eval(READ_CHIP);
  const o7a = await page.eval(OVERFLOW);
  const card7 = await page.eval(`(() => { const c = ${CARD}; return { over: c.scrollWidth - c.clientWidth, boxes: [...c.querySelectorAll('[data-cat] input')].map((i) => Math.round(i.getBoundingClientRect().height)) }; })()`);
  await shot(page, 'g7-card-390');
  await toFilesView(page);
  await sleep(300);
  const o7b = await page.eval(OVERFLOW);
  await shot(page, 'g7-files-390');
  await page.size(1280, 900);
  await sleep(300);
  check('g7 at 390 × 844: the chip whole and in sight, the card and the Files view with its debug files never wider than the screen',
    chip7 !== null && chip7.whole && chip7.visible && o7a.scroll <= o7a.inner && card7.over <= 0 && card7.boxes.every((h) => h >= 20) && o7b.scroll <= o7b.inner,
    `chip "${chip7 && chip7.text}" whole ${chip7 && chip7.whole}, ${chip7 && Math.round(chip7.l)}–${chip7 && Math.round(chip7.r)} px; Settings scrollWidth ${o7a.scroll} of ${o7a.inner}, card overflow ${card7.over}, ticks ${Math.min(...card7.boxes)} px; Files scrollWidth ${o7b.scroll}`);

  // ---- g8: a new tab starts off ------------------------------------------------------------------------------------------
  await browser.closePage(page);
  let tab = await browser.newPage(`${base}/instruments/main#sim`, errors);
  await tab.size(1280, 900);
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await at(tab, '#sim');
  await boot(tab);
  await sleep(2000);
  const g8 = await tab.eval(`({ chip: ${CHIP} !== null, kept: ${KEPT}, starts: ${G3}.filter((m) => m.type === 'debugStart').length })`);
  await openSettings(tab);
  const c8 = await tab.eval(READ_CARD);
  await toFilesView(tab);
  const files8 = await tab.eval(DEBUG_FILES);
  check('g8 a new tab starts off: no chip, no debugStart, nothing in sessionStorage, the card off; the earlier tab\'s files are listed as earlier ones',
    !g8.chip && g8.kept === null && g8.starts === 0 && !c8.on && c8.start && files8.length === 3 && files8.every((f) => f.recovered),
    `chip ${g8.chip}, kept ${JSON.stringify(g8.kept)}, debugStart ${g8.starts}; card "${c8.state.slice(0, 60)}"; files ${files8.map((f) => `${f.state}${f.recovered ? ' (earlier)' : ''}`).join(', ')}`);

  // ---- g9: Reconnect after a reload: exactly the instruments that were connected --------------------------------------
  const panels = await tab.eval(READ_PANELS);
  for (const n of [1, 3]) {
    await tab.click(`${PANELS}[${n}].querySelector('[data-act="disconnect"]')`);
    await until(`instrument ${n + 1} disconnected`, 8000, () => tab.eval(`${PANELS}[${n}].dataset.status === 'disconnected'`));
  }
  const linked9 = await tab.eval(LINKED);
  await until('the kept keys', 3000, async () => JSON.stringify(await tab.eval(KEYS)) === JSON.stringify(linked9));
  const kept9 = await tab.eval(KEYS);
  await at(tab, '#sim-idle');
  await until('two connected again', 15000, async () => (await tab.eval(LINKED)).length === 2);
  await sleep(3000);
  const after9 = await tab.eval(`({ linked: ${LINKED}, panels: ${PANELS}.length, posted: ${G3}.filter((m) => m.type === 'reconnect' || m.type === 'connect').map((m) => m.type + (m.keys ? ' ' + m.keys.join('+') : m.key ? ' ' + m.key : '')),
    note: (document.querySelector('[data-testid="bench-col-done"]') || {}).textContent ?? '', why: (document.querySelector('[data-testid="bench-col-done"]') || { dataset: {} }).dataset.why })`);
  check('g9 Reconnect after a reload (on by default): with two of four disconnected, the kept keys are the two still connected; after a reload exactly those two connect again (one reconnect with their keys, no Connect all) and the page says so',
    panels.length === 4 && linked9.length === 2 && JSON.stringify(kept9) === JSON.stringify(linked9) && JSON.stringify(after9.linked) === JSON.stringify(linked9) && after9.panels === 2
      && after9.posted.length === 1 && after9.posted[0] === `reconnect ${linked9.join('+')}` && after9.why === 'reload' && /^Reconnected after the reload \(setting\)\./.test(after9.note),
    `connected before ${linked9.join(', ')} (kept ${JSON.stringify(kept9)}); after the reload (#sim-idle) ${after9.linked.join(', ')} of ${after9.panels} cards, posted ${after9.posted.join(' | ')}; "${after9.note}"`);

  // ---- g10: with Connect on load on too, one Connect all and no reconnect ----------------------------------------------
  await openSettings(tab);
  await tab.click(`document.querySelector('#bench-set-connect-on-load input')`);
  await sleep(300);
  await at(tab, '#sim-idle');
  await until('four connected', 15000, async () => (await tab.eval(LINKED)).length === 4);
  await sleep(2000);
  const posted10 = await tab.eval(`${G3}.filter((m) => m.type === 'reconnect' || m.type === 'connect').map((m) => m.type + (m.keys ? ' ' + m.keys.join('+') : ''))`);
  await openSettings(tab);
  await tab.click(`document.querySelector('#bench-set-connect-on-load input')`);
  await sleep(300);
  check('g10 with Connect on load on as well, a reload connects once ("Connect all"), never twice', posted10.length === 1 && posted10[0] === 'connect', `posted ${posted10.join(' | ')}`);

  // ---- g11: the setting off: nothing kept, a reload connects nothing ---------------------------------------------------
  const box11 = `document.querySelector('#bench-set-reconnect input')`;
  const def11 = await tab.eval(`${box11}.checked`);
  await tab.click(box11);
  await sleep(400);
  const off11 = await tab.eval(`({ stored: JSON.parse(localStorage.getItem('bench.settings')).reconnect, kept: ${KEYS} })`);
  await at(tab, '#sim-idle');
  await sleep(5000);
  const after11 = await tab.eval(`({ panels: ${PANELS}.length, posted: ${G3}.filter((m) => m.type === 'reconnect' || m.type === 'connect').length })`);
  await openSettings(tab);
  await tab.click(box11);
  await sleep(300);
  const back11 = await tab.eval(`JSON.parse(localStorage.getItem('bench.settings')).reconnect`);
  check('g11 "Reconnect after a reload" beside Connect on load, on by default; off, no keys are kept and a reload connects nothing; on again',
    def11 === true && off11.stored === false && off11.kept === null && after11.panels === 0 && after11.posted === 0 && back11 === true,
    `default ${def11}; off: stored ${off11.stored}, kept ${JSON.stringify(off11.kept)}; after a reload ${after11.panels} cards, ${after11.posted} connects posted; on again ${back11}`);

  // ---- g12: the debug log was never started in this tab: still nothing kept for it -------------------------------------
  const kept12 = await tab.eval(KEPT);
  const starts12 = await tab.eval(`${G3}.filter((m) => m.type === 'debugStart').length`);
  check('g12 three reloads of a tab that never turned the debug log on: it stays off (no debugStart, nothing in sessionStorage)', kept12 === null && starts12 === 0 && (await tab.eval(`${CHIP} === null`)), `kept ${JSON.stringify(kept12)}, debugStart ${starts12}`);
  await at(tab, '#sim');
  await boot(tab);

  // ---- g13 (G6b): with the SCPI trace ticked a session is two files, the events and the trace, both in Files ----------
  await openSettings(tab);
  await until('the debug log card', 3000, () => tab.eval(`${CARD} !== null`));
  if (!(await tab.eval(`${BOX('scpi')}.checked`))) await tab.click(BOX('scpi'));
  await tab.click(`${CARD}.querySelector('[data-act="dlog-start"]')`);
  await until('the chip', 5000, () => tab.eval(`${CHIP} !== null`));
  await sleep(5000);
  // ---- g14 (G7b): Mark now leaves a capture of its own in the session's folder ----------------------------------------
  const mark14 = await tab.eval(MARK);
  let caps14 = [];
  await until('the capture file', 8000, async () => { caps14 = await tab.eval(CAPTURES); return caps14.some((n) => /_capture-0001-mark\.txt$/.test(n)); }).catch(() => {});
  await toFilesView(tab);
  const live13 = (await tab.eval(DEBUG_FILES)).filter((f) => f.state === 'writing');
  await tab.click(CHIP);
  await chipPanel(tab);
  await tab.click(`document.querySelector('[data-act="dlog-chip-stop"]')`);
  await until('the chip gone', 8000, () => tab.eval(`${CHIP} === null`));
  await until('both files finished', 8000, async () => { const fs = await tab.eval(DEBUG_FILES); return live13.every((l) => fs.some((f) => f.name === l.name && f.state === 'ready')); });
  const ev13 = live13.map((f) => f.name).find((n) => !n.endsWith('_trace.txt'));
  const tr13 = live13.map((f) => f.name).find((n) => n.endsWith('_trace.txt'));
  // G9a: the events file downloads as one text (a contents block, the events, each capture between its own lines).
  // G9b: the rows' lines grow while their parts are compressed after Stop; a click is aimed once they settle.
  await until('the debug rows settled', 15000, () => tab.eval(`document.querySelector('[data-testid="bench-files"] li[data-kind="debug"] [data-compressing]') === null`)).catch(() => {});
  await sleep(500);
  const dl13 = ev13 === undefined ? '' : await download(tab, ev13);
  const evSec = /\n# ----- begin events: [^\n]*\n([\s\S]*?)# ----- end events: /.exec(dl13);
  const evText13 = evSec === null ? '' : evSec[1];
  const capSec13 = /\n# ----- begin capture: \S+_capture-0001-mark\.txt; bytes=\d+ -----\n# Instrument control debug log, format 2, capture\n/.test(dl13);
  // G9b: the trace's Download gives its .gz (check-g9.mjs reads that); its plain text is the row's "Plain".
  let trText13 = '';
  if (tr13 !== undefined) {
    await tab.click(`${fileRow(tr13)}.querySelector('[data-act="download-plain"]')`);
    const f = await until(`download of ${tr13}`, 10000, () => browser.downloads.get(tr13));
    browser.downloads.delete(tr13);
    trText13 = readFileSync(f, 'utf8');
  }
  check('g13 the SCPI trace ticked: the session is two files in Files, the events (format 2, no trace line; G9a: downloaded in one text with a contents block and its captures) and the trace (format 2: one line per exchange, its own header and end line), both downloadable',
    live13.length === 2 && ev13 !== undefined && tr13 === ev13.replace(/\.txt$/, '_trace.txt') && live13.every((f) => /^Debug log: (events|SCPI trace) · /.test(f.meta))
      && dl13.startsWith('# Instrument control debug log, format 2, download\n') && /\n# contents: capture capture-0001-mark; /.test(dl13) && capSec13
      && evText13.startsWith('# Instrument control debug log, format 2, events\n') && !/\t(reply|same|timeout)\t/.test(evText13) && /\tdebuglog\tstop\t/.test(evText13)
      && trText13.startsWith('# Instrument control debug log, format 2, trace\n') && /\treply\tcmd=/.test(trText13) && /\n# trace end: /.test(trText13),
    `files ${live13.map((f) => f.name.slice(24)).join(', ')}; download ${dl13.length} B, mark's section ${capSec13}; events ${evText13.length} B "${evText13.split('\n')[0]}"; trace ${trText13.length} B "${trText13.split('\n')[0]}", ${(trText13.match(/\treply\t/g) ?? []).length} reply and ${(trText13.match(/\tsame\t/g) ?? []).length} same lines`);
  const begin14 = /\tcapture\tcapture-begin\tname=capture-0001-mark; reason=mark; source=visitor; severity=mark/.test(evText13);
  const end14 = /\tcapture\tcapture-end\tname=capture-0001-mark; /.test(evText13);
  check('g14 Mark now (debugMark posted to the worker) answers with the capture and leaves it as a file of its own in the session\'s debug folder, its begin and end lines in the events',
    mark14.mark !== undefined && mark14.mark !== null && mark14.mark.name === 'capture-0001-mark' && caps14.some((n) => /_capture-0001-mark\.txt$/.test(n)) && begin14 && end14,
    `answer ${JSON.stringify(mark14)}; capture files ${JSON.stringify(caps14)}; events begin ${begin14}, end ${end14}`);
  await openSettings(tab);
  if (await tab.eval(`${BOX('scpi')}.checked`)) await tab.click(BOX('scpi'));
  return tab;
}
