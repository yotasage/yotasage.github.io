// Instrument control, the page in a browser: the checks of step G9b (g9a–g9j, docs/debug-log/plan.md G9), the debug
// log's settings, chip, Files rows, download and folder copy on the simulated bench. Called alone with `--g9`
// (check.mjs). Its own recorder (`window.__g9`, wrapping `Worker.prototype.postMessage` before the page's scripts run)
// keeps the `debugStart` the page posts with its settings and listens to the worker's `state` messages, so what the
// worker uses is read back from its own snapshot (`debug.retention.settings`), not assumed. The debug folder copy goes
// to an OPFS directory `g9-folder` handed over by a stand-in for `showDirectoryPicker` (as check-c9-gz.mjs's), removed
// after. It leaves the settings at their defaults, no folder, the debug log off, the Instruments view, 1280 × 900.
// Nothing is sent to a real instrument, and nothing leaves the computer.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { sleep, until } from './cdp.mjs';
import { openSettings } from './check-view.mjs';
import { button, LANGUAGE, OVERFLOW, TAB } from './dom.mjs';

const MB = 1048576;
const RECORD = `(() => { const sent = []; window.__g9 = { sent, state: null, marks: [] }; const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    if (window.__g9worker !== this) { window.__g9worker = this; this.addEventListener('message', (e) => { const d = e.data; if (d && d.type === 'state' && d.state && d.state.debug) window.__g9.state = d.state.debug; }); }
    try { if (m !== null && typeof m === 'object' && (m.type === 'debugStart' || m.type === 'debugMark')) sent.push({ type: m.type, trace: m.trace ?? null, settings: m.settings ? JSON.parse(JSON.stringify(m.settings)) : null, categories: m.categories ?? null }); } catch {}
    return post.call(this, m, ...rest); }; })()`;
const CARD = `document.querySelector('[data-testid="bench-debug-log"]')`;
const OPTS = `document.querySelector('[data-testid="bench-debug-settings"]')`;
const ADV = `document.querySelector('[data-testid="bench-debug-advanced"]')`;
const CHIP = `document.querySelector('[data-testid="bench-debug-chip"]')`;
const BOX = (cat) => `${CARD}.querySelector('[data-cat="${cat}"] input')`;
const FIELD = (id) => `document.querySelector('[data-field="${id}"] input')`;
const MODE = (m) => `document.querySelector('[data-testid="bench-debug-settings"] [data-mode="${m}"] input')`;
const TRIG = (id) => `document.querySelector('[data-trigger="${id}"] input[type="checkbox"]')`;
const SETTINGS_SEEN = `(window.__g9.state && window.__g9.state.retention ? window.__g9.state.retention.settings : null)`;
const STORED = `(JSON.parse(localStorage.getItem('bench.settings') || '{}').debug ?? null)`;
const READ_OPTS = `(() => { const o = ${OPTS}; if (o === null) return null; return {
  modes: [...o.querySelectorAll('[data-mode]')].map((l) => ({ m: l.dataset.mode, on: l.querySelector('input').checked, text: l.innerText.replace(/\\s+/g, ' ') })),
  caps: [...o.querySelectorAll('[data-cap]')].map((r) => ({ which: r.dataset.cap, value: r.querySelector('input').value, unit: r.querySelector('[class*="unit"]').textContent, said: r.querySelector('[class*="capSaid"]').innerText.replace(/\\s+/g, ' '), holds: r.querySelector('[data-holds]')?.dataset.holds ?? null })),
  advOpen: ${ADV}.open,
  triggers: [...o.querySelectorAll('[data-trigger]')].map((r) => ({ id: r.dataset.trigger, on: r.querySelector('input[type="checkbox"]').checked, th: r.querySelector('[data-field] input')?.value ?? null })),
  windows: [...o.querySelectorAll('[data-group="windows"] [data-field]')].map((f) => f.dataset.field + '=' + f.querySelector('input').value),
  episodes: [...o.querySelectorAll('[data-group="episodes"] [data-field]')].map((f) => f.dataset.field + '=' + (f.querySelector('input').type === 'checkbox' ? f.querySelector('input').checked : f.querySelector('input').value)),
  text: o.innerText.replace(/\\s+/g, ' ') }; })()`;
const CHIP_TEXT = `(${CHIP} ? ${CHIP}.innerText.trim() : null)`;
const DEBUG_ROWS = `[...document.querySelectorAll('[data-testid="bench-files"] li[data-kind="debug"]')].map((li) => ({ name: li.firstElementChild.textContent, meta: li.children[1].innerText.replace(/\\s+/g, ' '), state: li.dataset.state, compressing: li.querySelector('[data-compressing]') !== null,
  inFolder: (li.querySelector('[data-in-folder]') || { dataset: {} }).dataset.inFolder ?? null, buttons: [...li.querySelectorAll('button')].map((b) => b.textContent.trim() + (b.disabled ? ' (off)' : '')), recovered: (() => { const h3 = document.querySelector('[data-testid="bench-files"] h3'); return h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0; })() }))`;
const FOLDER = 'g9-folder';
const PICKER = `(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('${FOLDER}', { create: true }); return 1; })()`;
const FOLDER_BAR = `document.querySelector('[data-testid="bench-folder"]')`;
const CELL = (kind, col) => `document.querySelector('[data-testid="bench-compress"] [data-kind="${kind}"] select[data-col="${col}"]')`;
/** The files under an OPFS path (`bench/debug/<folder>` or `g9-folder/<folder>`): name → base64 bytes. */
const FILES_AT = (p) => `(async () => { let d = await navigator.storage.getDirectory(); try { for (const n of ${JSON.stringify(p)}.split('/')) d = await d.getDirectoryHandle(n); } catch { return null; }
  const out = {}; for await (const [n, h] of d.entries()) { if (h.kind !== 'file') continue; const b = new Uint8Array(await (await h.getFile()).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); out[n] = btoa(s); } return out; })()`;
const OBSERVE_MARK = `(() => { window.__g9.marks = []; const seen = window.__g9.marks; const look = () => { const e = document.querySelector('[data-dlog="chip-mark"]'); const s = e ? e.dataset.state + ':' + e.textContent : null; if (s !== null && seen[seen.length - 1] !== s) seen.push(s); };
  window.__g9obs?.disconnect(); window.__g9obs = new MutationObserver(look); window.__g9obs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); look(); return 1; })()`;

/** A React-controlled text field set as a visitor would: focused, typed, left. */
const typeInto = (page, sel, text) => page.eval(`(() => { const e = ${sel}; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(text)}); e.dispatchEvent(new Event('input', { bubbles: true })); e.blur(); return e.value; })()`);
const choose = (page, sel, v) => page.eval(`(() => { const s = ${sel}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(v)}); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const plainOf = (name, buf) => (name.endsWith('.gz') ? gunzipSync(buf) : buf);
const stem = (n) => n.replace(/\.gz$/, '');
/** A folder's files with one name per stem: a part caught both plain and .gz (a compress not yet settled) as its plain. */
const oneEach = (files) => { const out = {}; for (const n of Object.keys(files).sort((a, b) => b.length - a.length)) out[stem(n)] = n; return Object.fromEntries(Object.values(out).map((n) => [n, files[n]])); };

/** The sections of a download (`bytes=` exact): [{ kind, name, bytes: Buffer }]. */
function sectionsOf(buf) {
  const out = [];
  const begin = Buffer.from('# ----- begin ');
  let at = 0;
  for (;;) {
    const i = buf.indexOf(begin, at);
    if (i < 0) break;
    const eol = buf.indexOf(0x0a, i);
    const line = buf.toString('utf8', i, eol);
    const m = /^# ----- begin (events|capture): (.+?); bytes=(\d+) -----$/.exec(line);
    if (m === null) { at = eol + 1; continue; }
    const n = Number(m[3]);
    out.push({ kind: m[1], name: m[2], bytes: buf.subarray(eol + 1, eol + 1 + n) });
    at = eol + 1 + n;
  }
  return out;
}

/** The parts of one file of a session, in order, joined (plain). */
function joined(files, re) {
  return Buffer.concat(Object.keys(files).filter((n) => re.test(n)).sort((a, b) => Number(re.exec(a)[1]) - Number(re.exec(b)[1])).map((n) => plainOf(n, Buffer.from(files[n], 'base64'))));
}

export async function g9Checks(page, { check, boot, shots, browser }) {
  const shot = async (name) => { if (shots !== null && shots !== undefined) await page.screenshot(`${shots}/${name}.png`); };
  /** An element's own picture, at most 1000 px wide (scaled down when wider): the page's views scroll inside their
   * panel, so the window is made as tall as the element for the picture and put back after. */
  const shotOf = async (sel, name) => {
    if (shots === null || shots === undefined) return;
    const vp = await page.eval(`({ w: window.innerWidth, h: window.innerHeight })`);
    const h0 = await page.eval(`Math.ceil(${sel}.getBoundingClientRect().height)`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: Math.min(4000, Math.max(vp.h, h0 + 400)), deviceScaleFactor: 1, mobile: vp.w < 500 });
    await sleep(300);
    const r = await page.eval(`(() => { const e = ${sel}; e.scrollIntoView({ block: 'start' }); const b = e.getBoundingClientRect(); return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: Math.min(b.height, window.innerHeight - b.top) }; })()`);
    const scale = Math.min(1, 1000 / r.w);
    const s = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale } });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${shots}/${name}.png`, Buffer.from(s.data, 'base64'));
    await page.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.w < 500 });
    await sleep(200);
  };
  const downloadBytes = async (name, act) => {
    const row = `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((li) => li.firstElementChild.textContent === ${JSON.stringify(name)})`;
    await page.click(`${row}.querySelector('[data-act="${act}"]')`);
    const want = act === 'download' && name.endsWith('_trace.txt') ? `${name}.gz` : name;
    const file = await until(`download of ${want}`, 20000, () => browser.downloads.get(want));
    browser.downloads.delete(want);
    return readFileSync(file);
  };

  await page.size(1280, 900);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
  await page.eval(`localStorage.removeItem('bench.settings'); sessionStorage.removeItem('bench.debugLog')`);
  await page.eval(`(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('${FOLDER}', { recursive: true }); } catch {} return 1; })()`);
  await page.eval(`history.replaceState(null, '', location.pathname + '#sim')`);
  await page.send('Page.reload', {});
  await sleep(300);
  await boot(page);

  // ---- g9a: the card's settings, off, at 1280: the trace's four modes, the three caps, Advanced closed ----------------
  await openSettings(page);
  await until('the debug log card', 3000, () => page.eval(`${OPTS} !== null`));
  const a = await page.eval(READ_OPTS);
  await page.click(`${ADV}.querySelector('summary')`);
  await sleep(200);
  const aOpen = await page.eval(READ_OPTS);
  await shotOf(CARD, 'g9-card-1280');
  const wantTh = ['worker-late=250', 'storage-slow=200', 'log-slow=200', 'clock-jump=1000', 'page-late=1000'];
  check('g9a the debug log card at 1280: the SCPI trace\'s four modes (Folded + around faults chosen), the caps events 1024, trace 200, captures 500 MB saying how long they hold shows while on, Advanced closed; opened, the fourteen triggers ticked with their five thresholds (ms), the four windows and the episodes with their timings',
    a !== null && a.modes.map((m) => m.m).join() === 'off,faults,folded,every' && a.modes.find((m) => m.on)?.m === 'folded'
      && a.caps.map((c) => `${c.which}=${c.value} ${c.unit}`).join() === 'events=1024 MB,trace=200 MB,captures=500 MB' && a.caps.every((c) => /shows while it is on/.test(c.said)) && a.advOpen === false
      && aOpen.advOpen === true && aOpen.triggers.length === 14 && aOpen.triggers.every((x) => x.on) && aOpen.triggers.filter((x) => x.th !== null).map((x) => `${x.id}=${x.th}`).join() === wantTh.join()
      && aOpen.windows.join() === 'windows.beforeMs=30,windows.afterMs=30,windows.markMs=300,windows.maxMs=600'
      && aOpen.episodes[0] === 'episodes.on=true' && aOpen.episodes.includes('episodes.openingMs=10') && aOpen.episodes.includes('episodes.quietMs=60') && aOpen.episodes.length === 11,
    `modes ${a?.modes.map((m) => `${m.m}${m.on ? '*' : ''}`).join(' ')}; caps ${a?.caps.map((c) => `${c.which}=${c.value} ${c.unit} "${c.said}"`).join('; ')}; advanced ${a?.advOpen} then ${aOpen.advOpen}; triggers ${aOpen.triggers.length}, thresholds ${aOpen.triggers.filter((x) => x.th !== null).map((x) => `${x.id}=${x.th}`).join(' ')}; ${aOpen.windows.join(' ')}; ${aOpen.episodes.join(' ')}`);

  // ---- g9b: a value out of range is refused, says its range and leaves the value in force --------------------------------
  await typeInto(page, FIELD('caps.trace'), '0');
  await sleep(200);
  const bad = await page.eval(`(() => { const f = document.querySelector('[data-field="caps.trace"]'); return { bad: f.dataset.bad !== undefined, alert: (f.querySelector('[role="alert"]') || {}).textContent ?? '', invalid: f.querySelector('input').getAttribute('aria-invalid') }; })()`);
  const storedBad = await page.eval(STORED);
  await page.eval(`(() => { const e = ${FIELD('caps.trace')}; e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return 1; })()`);
  await sleep(150);
  const afterEsc = await page.eval(`${FIELD('caps.trace')}.value`);
  check('g9b a cap of 0 MB is refused: the field says its range (1 to 1048576 MB) and that it stays at 200, nothing stored; Escape puts 200 back',
    bad.bad && bad.invalid === 'true' && /from 1 to 1048576 MB/.test(bad.alert) && /200/.test(bad.alert) && (storedBad === null || storedBad.caps.trace === 200 * MB) && afterEsc === '200',
    `${JSON.stringify(bad)}; stored ${storedBad === null ? 'none' : storedBad.caps.trace}; after Escape ${afterEsc}`);

  // ---- g9c: the debug folder copy set to Compressed (.gz) before the start, a folder picked ----------------------------
  await page.eval(`${document_scroll('[data-testid="bench-compress"]')}`);
  const cell = await choose(page, CELL('debug', 'folder'), 'gz');
  await page.eval(PICKER);
  await page.click(TAB('files'));
  await until('the folder bar', 5000, () => page.eval(`${FOLDER_BAR} !== null && ${FOLDER_BAR}.querySelector('[data-act="folder-pick"]') !== null`));
  await page.click(`${FOLDER_BAR}.querySelector('[data-act="folder-pick"]')`);
  await until('copying to the folder', 5000, () => page.eval(`${FOLDER_BAR}.dataset.folder === 'copying'`));

  // ---- g9d: on with the SCPI trace; while on, the mode, caps, a trigger, a threshold, a window and an episode timing ----
  await openSettings(page);
  if (!(await page.eval(`${BOX('scpi')}.checked`))) await page.click(BOX('scpi'));
  await page.click(`${CARD}.querySelector('[data-act="dlog-start"]')`);
  await until('the chip', 8000, () => page.eval(`${CHIP} !== null`));
  const t0 = Date.now();
  const start = await page.eval(`window.__g9.sent.filter((m) => m.type === 'debugStart')`);
  await page.click(MODE('every'));
  await typeInto(page, FIELD('caps.events'), '900');
  await typeInto(page, FIELD('caps.trace'), '300');
  if (!(await page.eval(`${ADV}.open`))) await page.click(`${ADV}.querySelector('summary')`);
  await page.click(TRIG('port'));
  await typeInto(page, FIELD('trigger.worker-late'), '400');
  await typeInto(page, FIELD('windows.beforeMs'), '20');
  await typeInto(page, FIELD('episodes.quietMs'), '90');
  let seen = null;
  await until('the worker using the changed settings', 8000, async () => {
    seen = await page.eval(SETTINGS_SEEN);
    return seen !== null && seen.trace === 'every' && seen.caps.events === 900 * MB && seen.caps.trace === 300 * MB && seen.triggers.port?.on === false
      && seen.triggers['worker-late']?.threshold === 400 && seen.windows.beforeMs === 20000 && seen.episodes.quietMs === 90000;
  }).catch(() => {});
  const stored = await page.eval(STORED);
  const sent = await page.eval(`window.__g9.sent.filter((m) => m.type === 'debugStart')`);
  const okSeen = seen !== null && seen.trace === 'every' && seen.caps.events === 900 * MB && seen.caps.trace === 300 * MB && seen.caps.captures === 500 * MB && seen.triggers.port?.on === false
    && seen.triggers['worker-late']?.threshold === 400 && seen.windows.beforeMs === 20000 && seen.episodes.quietMs === 90000 && seen.episodes.on === true;
  check('g9d started with the defaults in its first debugStart; while on, Every exchange, events 900 MB, trace 300 MB, the USB port trigger off, the worker-late threshold 400 ms, 20 s before a fault and 90 s of quiet reach the worker (its snapshot\'s settings in force) and are kept in the bench\'s settings',
    start.length === 1 && start[0].settings !== null && start[0].settings.trace === 'folded' && start[0].settings.caps.trace === 200 * MB && okSeen
      && stored !== null && stored.trace === 'every' && stored.caps.events === 900 * MB && stored.windows.beforeMs === 20000 && sent.length > start.length,
    `first debugStart ${JSON.stringify(start.map((m) => ({ trace: m.settings?.trace, traceCap: m.settings?.caps.trace })))}; then ${sent.length - start.length} more; in force ${seen === null ? 'none' : JSON.stringify({ trace: seen.trace, caps: seen.caps, triggers: seen.triggers, before: seen.windows.beforeMs, quiet: seen.episodes.quietMs })}`);

  // ---- g9e: the chip "Debug log on · <size> · n captures", Mark now: its wait shown, then the capture written ---------------
  const chip0 = await page.eval(CHIP_TEXT);
  const n0 = Number((/· (\d+) captures?$/.exec(chip0 ?? '') ?? [])[1] ?? NaN);
  await page.click(CHIP);
  await until('the chip\'s panel', 3000, () => page.eval(`${CHIP}.getAttribute('aria-expanded') === 'true'`));
  await page.eval(OBSERVE_MARK);
  await page.click(`document.querySelector('[data-act="dlog-mark"]')`);
  await until('Mark now written', 15000, () => page.eval(`(document.querySelector('[data-dlog="chip-mark"]') || { dataset: {} }).dataset.state === 'written'`)).catch(() => {});
  const marks = await page.eval(`window.__g9.marks`);
  const panel = await page.eval(`(() => { const p = document.getElementById(${CHIP}.getAttribute('aria-controls')); return { text: p.innerText.replace(/\\s+/g, ' '), kept: (p.querySelector('[data-dlog="chip-kept"]') || {}).textContent ?? '' }; })()`);
  await shotOf(`document.getElementById(${CHIP}.getAttribute('aria-controls'))`, 'g9-chip-1280');
  await sleep(1200);
  const chip1 = await page.eval(CHIP_TEXT);
  const n1 = Number((/· (\d+) captures?$/.exec(chip1 ?? '') ?? [])[1] ?? NaN);
  const writing = marks.some((m) => /^(asking|writing):Writing the last 5 min…$/.test(m));
  const written = marks.find((m) => m.startsWith('written:')) ?? '';
  check('g9e the chip reads "Debug log on · <size> · n captures"; Mark now in its panel shows "Writing the last 5 min…" while it writes, then "Written: capture-nnnn-mark."; the chip counts one capture more; the panel says what is kept',
    /^Debug log on · [\d.]+ (B|kB|MB) · \d+ captures?$/.test(chip0 ?? '') && writing && /^written:Written: capture-\d{4}-mark\.$/.test(written) && n1 === n0 + 1
      && /events: whole run/.test(panel.kept) && /trace: whole run/.test(panel.kept) && /captures?/.test(panel.kept),
    `chip "${chip0}" then "${chip1}"; Mark now states ${JSON.stringify(marks)}; panel kept "${panel.kept}"`);
  await page.eval(`(() => { document.activeElement && document.activeElement.blur(); return 1; })()`);
  await page.click(CHIP);

  // ---- g9f: the caps say how long they hold at the current rate once the first minute is over ---------------------------
  await openSettings(page);
  let holds = null;
  await until('the caps\' rates', Math.max(5000, 95000 - (Date.now() - t0)), async () => {
    const o = await page.eval(READ_OPTS);
    holds = o.caps;
    return o.caps.filter((c) => c.which !== 'captures').every((c) => c.holds !== null);
  }, 1000).catch(() => {});
  const r = (await page.eval(`window.__g9.state.retention.files`)).map((f) => ({ which: f.which, holdsMs: f.holdsMs, perHour: f.perHour, cap: f.capBytes }));
  const holdOk = holds !== null && ['events', 'trace'].every((w) => { const c = holds.find((x) => x.which === w); const f = r.find((x) => x.which === w); return c && f && c.holds !== null && /Holds about [\d.]+ (s|min|h|d) at the current rate\./.test(c.said) && /of (900 MB|300 MB) used/.test(c.said) && Math.abs(Number(c.holds) - f.holdsMs) / f.holdsMs < 0.5; });
  await shotOf(CARD, 'g9-card-on-1280');
  check('g9f after its first minute each file\'s cap says "Holds about N <unit> at the current rate" from the worker\'s own rate, with "<stored> of <cap> used" at the caps in force (900 MB, 300 MB)',
    holdOk, `${(holds ?? []).map((c) => `${c.which}: "${c.said}" (${c.holds})`).join('; ')}; worker ${JSON.stringify(r)}`);

  // ---- g9g: the Files rows say what they are and what they keep -------------------------------------------------------
  await page.click(TAB('files'));
  await sleep(300);
  const rows = (await page.eval(DEBUG_ROWS)).filter((x) => !x.recovered);
  const ev = rows.find((x) => /^Debug log: events/.test(x.meta));
  const tr = rows.find((x) => /^Debug log: SCPI trace/.test(x.meta));
  check('g9g the debug session\'s two rows in Files say what they are ("Debug log: events", "Debug log: SCPI trace"), the events row what the session keeps ("events: whole run · trace: whole run · n captures"), the trace row its own',
    rows.length === 2 && ev !== undefined && tr !== undefined && /events: whole run · trace: whole run · \d+ captures?/.test(ev.meta) && /· trace: whole run/.test(tr.meta) && tr.buttons.some((b) => /^Plain/.test(b)),
    rows.map((x) => `${x.name}: "${x.meta}" [${x.buttons.join(', ')}]`).join(' | '));

  // ---- g9h: 390 px: the card with Advanced open, the chip's panel and Files, never wider than the screen; Bokmål --------
  await page.size(390, 844, true);
  await sleep(400);
  const o1 = await page.eval(OVERFLOW);
  await openSettings(page);
  await sleep(300);
  const o2 = await page.eval(OVERFLOW);
  const wide = await page.eval(`(() => { const c = ${CARD}; const w = window.innerWidth; return [...c.querySelectorAll('input, select, button, label, [class*="capSaid"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 0.5 || r.left < -0.5); }).map((e) => e.tagName + (e.dataset.act ? '[' + e.dataset.act + ']' : '')).slice(0, 5); })()`);
  if (!(await page.eval(`${ADV}.open`))) await page.click(`${ADV}.querySelector('summary')`);
  await sleep(200);
  const wideAdv = await page.eval(`(() => { const c = ${ADV}; const w = window.innerWidth; return [...c.querySelectorAll('input, label, [class*="num"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > w + 0.5 || r.left < -0.5); }).map((e) => e.tagName + (e.dataset.field ? '[' + e.dataset.field + ']' : '')).slice(0, 5); })()`);
  const o2b = await page.eval(OVERFLOW);
  await shotOf(CARD, 'g9-card-390');
  await shotOf(ADV, 'g9-advanced-390');
  await page.click(CHIP);
  await until('the chip\'s panel', 3000, () => page.eval(`${CHIP}.getAttribute('aria-expanded') === 'true'`));
  const o3 = await page.eval(OVERFLOW);
  const panelBox = await page.eval(`(() => { const p = document.getElementById(${CHIP}.getAttribute('aria-controls')); const r = p.getBoundingClientRect(); return { l: r.left, r: r.right, w: window.innerWidth }; })()`);
  await shot('g9-chip-390');
  await page.click(CHIP);
  await page.click(TAB('files'));
  await sleep(300);
  const o4 = await page.eval(OVERFLOW);
  await shot('g9-files-390');
  // Bokmål at 1280 (the language switch is in the page's head there).
  await page.size(1280, 900);
  await sleep(300);
  await page.click(LANGUAGE);
  await sleep(400);
  await page.click(CHIP);
  await until('the chip\'s panel', 3000, () => page.eval(`${CHIP}.getAttribute('aria-expanded') === 'true'`));
  const nbChip = await page.eval(CHIP_TEXT);
  const nbPanel = await page.eval(`document.getElementById(${CHIP}.getAttribute('aria-controls')).innerText.replace(/\\s+/g, ' ')`);
  const nbParts = { merk: /Merk nå/.test(nbPanel), kept: /hendelser: hele kjøringen/.test(nbPanel) };
  await page.click(CHIP);
  await openSettings(page);
  const nbCard = await page.eval(READ_OPTS);
  const nbCardOk = { mode: /SCPI-sporet/.test(nbCard.text), folded: /Brettet \+ rundt feil/.test(nbCard.text), caps: /Hvor mye det beholder/.test(nbCard.text), adv: /Avansert/.test(nbCard.text) };
  await page.click(TAB('files'));
  await sleep(300);
  const nbRows = (await page.eval(DEBUG_ROWS)).filter((x) => !x.recovered);
  await page.click(LANGUAGE);
  await sleep(300);
  const fits = [o1, o2, o2b, o3, o4].every((o) => o.scroll <= o.inner);
  check('g9h at 390 × 844 the card with Advanced open, the chip\'s panel and Files are never wider than the screen; in Bokmål the chip, its panel, the card\'s modes, caps and Advanced and the Files rows are in Norwegian',
    fits && wide.length === 0 && wideAdv.length === 0 && panelBox.l >= -0.5 && panelBox.r <= panelBox.w + 0.5 && /^Feilsøkingslogg på · .+ · \d+ opptak$/.test(nbChip ?? '') && nbParts.merk && nbParts.kept
      && Object.values(nbCardOk).every(Boolean)
      && nbRows.some((x) => /^Feilsøkingslogg: hendelser/.test(x.meta)) && nbRows.some((x) => /^Feilsøkingslogg: SCPI-spor/.test(x.meta)),
    `page ${[o1, o2, o3, o4].map((o) => `${o.scroll}/${o.inner}`).join(', ')}; past the card ${wide.join(',') || 'none'}, past Advanced ${wideAdv.join(',') || 'none'}; panel ${Math.round(panelBox.l)}–${Math.round(panelBox.r)} of ${panelBox.w}; nb chip "${nbChip}", panel ${JSON.stringify(nbParts)} "${nbPanel.slice(0, 160)}", card ${JSON.stringify(nbCardOk)}; nb rows ${nbRows.map((x) => x.meta.slice(0, 40)).join(' | ')}`);

  // ---- g9i: stopped, the folder holds every part and capture (.gz), read back equal to the browser's own ---------------
  await page.click(CHIP);
  await until('the chip\'s panel', 3000, () => page.eval(`${CHIP}.getAttribute('aria-expanded') === 'true'`));
  await page.click(`document.querySelector('[data-act="dlog-chip-stop"]')`);
  await until('the chip gone', 10000, () => page.eval(`${CHIP} === null`));
  await page.click(TAB('files'));
  let done = null;
  await until('both debug rows finished and saved in the folder', 40000, async () => {
    const rs = (await page.eval(DEBUG_ROWS)).filter((x) => !x.recovered);
    done = rs;
    return rs.length === 2 && rs.every((x) => x.state === 'ready' && x.inFolder !== null && !x.compressing);
  }, 500).catch(() => {});
  const evName = (done ?? []).map((x) => x.name).find((n) => !n.endsWith('_trace.txt')) ?? '';
  const folder = evName.replace(/\.txt$/, '');
  await sleep(800);
  const own = oneEach((await page.eval(FILES_AT(`bench/debug/${folder}`))) ?? {});
  const copy = (await page.eval(FILES_AT(`${FOLDER}/${folder}`))) ?? {};
  const ownNames = Object.keys(own).filter((n) => !n.endsWith('_index.json')).map(stem).sort();
  const copyNames = Object.keys(copy).filter((n) => !n.endsWith('_index.json'));
  const sameFiles = ownNames.length > 0 && ownNames.every((n) => copyNames.includes(`${n}.gz`)) && copyNames.every((n) => n.endsWith('.gz') && ownNames.includes(stem(n)));
  const byteEqual = sameFiles && copyNames.every((n) => { const o = Object.keys(own).find((x) => stem(x) === stem(n)); return plainOf(o, Buffer.from(own[o], 'base64')).equals(gunzipSync(Buffer.from(copy[n], 'base64'))); });
  check('g9i the debug folder copy (Compressed): after Stop both rows are saved in the folder, which holds every part and capture of the session as .gz, each unpacking to the browser\'s own bytes',
    cell === 'gz' && sameFiles && byteEqual,
    `cell ${cell}; rows ${(done ?? []).map((x) => `${x.name.slice(24)} ${x.state} → ${x.inFolder}`).join(', ')}; browser ${ownNames.length} (${ownNames.join(' ')}); folder ${copyNames.length}; equal ${byteEqual}`);

  // ---- g9j: the downloads read back: the events with its captures in one text, the trace as .gz -----------------------------
  const dl = evName === '' ? Buffer.alloc(0) : await downloadBytes(evName, 'download');
  const secs = sectionsOf(dl);
  const evSec = secs.find((s) => s.kind === 'events');
  const capSecs = secs.filter((s) => s.kind === 'capture');
  const evWritten = joined(own, /_part-(\d+)\.txt(\.gz)?$/);
  const capFiles = Object.keys(own).filter((n) => /_capture-\d+-/.test(n));
  const capsEqual = capFiles.length > 0 && capSecs.length === capFiles.length && capSecs.every((s) => { const f = capFiles.find((n) => stem(n) === s.name); return f !== undefined && plainOf(f, Buffer.from(own[f], 'base64')).equals(s.bytes); });
  const trGz = evName === '' ? Buffer.alloc(0) : await downloadBytes(`${folder}_trace.txt`, 'download');
  const trWritten = joined(own, /_trace-(\d+)\.txt(\.gz)?$/);
  let trPlain = Buffer.alloc(0);
  try { trPlain = gunzipSync(trGz); } catch {}
  check('g9j the events row\'s Download is one text (format 2, download): its events section equals the events parts as written and each capture section its capture file, the mark among them; the trace row\'s Download is a .gz that unpacks to the trace parts as written',
    dl.toString('utf8', 0, 51) === '# Instrument control debug log, format 2, download\n' && evSec !== undefined && evSec.bytes.equals(evWritten) && evWritten.length > 0 && capsEqual && capSecs.some((s) => /_capture-\d{4}-mark\.txt$/.test(s.name))
      && trGz[0] === 0x1f && trGz[1] === 0x8b && trPlain.equals(trWritten) && trWritten.length > 0 && /\treply\t/.test(trPlain.toString('utf8')),
    `download ${dl.length} B: events ${evSec?.bytes.length ?? 'none'} B vs written ${evWritten.length} B (${evSec !== undefined && evSec.bytes.equals(evWritten)}); captures ${capSecs.length} sections vs ${capFiles.length} files, equal ${capsEqual}; trace .gz ${trGz.length} B → ${trPlain.length} B vs written ${trWritten.length} B (${trPlain.equals(trWritten)})`);

  // Back to the defaults: no folder, the settings reset, the SCPI trace unticked.
  await page.click(`${FOLDER_BAR}.querySelector('[data-act="folder-stop"]')`);
  await until('not copying', 5000, () => page.eval(`${FOLDER_BAR}.dataset.folder === 'none'`)).catch(() => {});
  await page.eval(`(async () => { try { await (await navigator.storage.getDirectory()).removeEntry('${FOLDER}', { recursive: true }); } catch {} return 1; })()`);
  await openSettings(page);
  await choose(page, CELL('debug', 'folder'), 'none');
  if (await page.eval(`${OPTS}.querySelector('[data-act="dlog-reset"]') !== null`)) await page.click(`${OPTS}.querySelector('[data-act="dlog-reset"]')`);
  await sleep(200);
  const focus = await page.eval(`(() => { const a = document.activeElement; return a ? (a.closest('[data-mode]')?.dataset.mode ?? a.tagName) : 'none'; })()`);
  const reset = await page.eval(STORED);
  if (await page.eval(`${BOX('scpi')}.checked`)) await page.click(BOX('scpi'));
  check('g9k Reset to defaults puts the trace\'s mode, the caps and Advanced back (stored so), and the focus lands on the chosen mode',
    reset !== null && reset.trace === 'folded' && reset.caps.events === 1024 * MB && JSON.stringify(reset.triggers) === '{}' && reset.windows.beforeMs === 30000 && reset.episodes.quietMs === 60000 && focus === 'folded',
    `stored ${JSON.stringify(reset === null ? null : { trace: reset.trace, caps: reset.caps, triggers: reset.triggers })}; focus ${focus}`);
  // The debug files this step made are deleted, and the debug folder once empty (G3's g1 wants none before its Start).
  await page.click(TAB('files'));
  await sleep(300);
  const DROWS = `[...document.querySelectorAll('[data-testid="bench-files"] li[data-kind="debug"]')]`;
  for (let i = 0; i < 8 && (await page.eval(`${DROWS}.length`)) > 0; i++) {
    const n = await page.eval(`${DROWS}.length`);
    await page.click(`${DROWS}[0].querySelector('[data-act="file-delete"]')`);
    await sleep(150);
    await page.click(button(`${DROWS}[0]`, 'Yes, delete'));
    await until('a debug file deleted', 8000, async () => (await page.eval(`${DROWS}.length`)) < n, 100).catch(() => {});
  }
  await page.eval(`(async () => { try { const b = await (await navigator.storage.getDirectory()).getDirectoryHandle('bench'); const d = await b.getDirectoryHandle('debug'); for await (const _ of d.keys()) return 'kept'; await b.removeEntry('debug'); return 'removed'; } catch { return 'none'; } })()`);
  await page.click(TAB('instruments'));
  await sleep(200);
}

/** Scrolls the first element matching `sel` into view (an expression). */
function document_scroll(sel) {
  return `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center' }); return 1; })()`;
}
