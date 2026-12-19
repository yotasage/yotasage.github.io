// Instrument control: the page on the simulated bench, in the installed Edge over the DevTools protocol.
//   node scripts/harness/bench/ui/check.mjs [base URL] [--shots <folder>] [--dump] [--deck] [--k3] [--k4] [--m2] [--m6a] [--m6b] [--c6] [--c7 [--cost]] [--c7e] [--c7f] [--c9] [--g3] [--g9] [--looks] [--sensor] [--fit]
//     [--serial [--minutes <n>]] [--og]
// The site must already be served (default http://127.0.0.1:3061). See README.md for what each check asserts.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, until } from './cdp.mjs';
import { checkMeterFile, checkSupplyFile, largestGap } from './files.mjs';
import { againChecks, themeAndWords } from './check-late.mjs';
import { deckChecks } from './check-deck.mjs';
import { k3Checks } from './check-k3.mjs';
import { k4Checks } from './check-k4.mjs';
import { m2Checks } from './check-m2.mjs';
import { m6aChecks } from './check-m6a.mjs';
import { m6bChecks } from './check-m6b.mjs';
import { c6Checks } from './check-c6.mjs';
import { c7Checks, c7Cost } from './check-c7.mjs';
import { c7eChecks } from './check-c7e.mjs';
import { c7fChecks } from './check-c7f.mjs';
import { fitChecks } from './check-fit.mjs';
import { c9Checks } from './check-c9.mjs';
import { g3Checks } from './check-g3.mjs';
import { g9Checks } from './check-g9.mjs';
import { serialChecks } from './check-serial.mjs';
import { sensorChecks } from './check-sensor.mjs';
import { lookChecks } from './check-looks.mjs';
import { stopSettingChecks, viewChecks } from './check-view.mjs';
import { button, count, fileRow, numberOf, OPFS, OVERFLOW, PANELS, READ_FILES, READ_PANELS, rowsOf, SESSION } from './dom.mjs';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const shots = flag('--shots');
const deckOnly = args.includes('--deck');
if (deckOnly) args.splice(args.indexOf('--deck'), 1);
const k3Only = args.includes('--k3');
if (k3Only) args.splice(args.indexOf('--k3'), 1);
const k4Only = args.includes('--k4');
if (k4Only) args.splice(args.indexOf('--k4'), 1);
const m2Only = args.includes('--m2');
if (m2Only) args.splice(args.indexOf('--m2'), 1);
const m6aOnly = args.includes('--m6a');
if (m6aOnly) args.splice(args.indexOf('--m6a'), 1);
const m6bOnly = args.includes('--m6b');
if (m6bOnly) args.splice(args.indexOf('--m6b'), 1);
const c6Only = args.includes('--c6');
if (c6Only) args.splice(args.indexOf('--c6'), 1);
const c7Only = args.includes('--c7');
if (c7Only) args.splice(args.indexOf('--c7'), 1);
const c7eOnly = args.includes('--c7e');
if (c7eOnly) args.splice(args.indexOf('--c7e'), 1);
const c7fOnly = args.includes('--c7f');
if (c7fOnly) args.splice(args.indexOf('--c7f'), 1);
const c9Only = args.includes('--c9');
if (c9Only) args.splice(args.indexOf('--c9'), 1);
const looksOnly = args.includes('--looks');
if (looksOnly) args.splice(args.indexOf('--looks'), 1);
const fitOnly = args.includes('--fit');
if (fitOnly) args.splice(args.indexOf('--fit'), 1);
const g3Only = args.includes('--g3');
if (g3Only) args.splice(args.indexOf('--g3'), 1);
const g9Only = args.includes('--g9');
if (g9Only) args.splice(args.indexOf('--g9'), 1);
const c7CostOnly = args.includes('--cost');
if (c7CostOnly) args.splice(args.indexOf('--cost'), 1);
const minutes = Number(flag('--minutes') ?? '0.5');
const sensorOnly = args.includes('--sensor');
if (sensorOnly) args.splice(args.indexOf('--sensor'), 1);
const serialOnly = args.includes('--serial');
if (serialOnly) args.splice(args.indexOf('--serial'), 1);
const ogOnly = args.includes('--og');
if (ogOnly) args.splice(args.indexOf('--og'), 1);
const dump = args.includes('--dump');
if (dump) args.splice(args.indexOf('--dump'), 1);
const base = (args[0] ?? 'http://127.0.0.1:3061').replace(/\/$/, '');
const URL_SIM = `${base}/instruments/main#sim`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const workDir = path.join(root, '.local', 'bench-ui');
const NOTE = `harness note ${Date.now().toString(36)} æøå`;

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${detail}`);
}
function skip(id, detail) {
  results.push({ id, ok: true, skipped: true });
  console.log(`SKIP  ${id}  ${detail}`);
}

// ---- What is read from the page (plain DOM, by test id and structure) -------------------------------------------


let browser = null;
let failed = null;
const errors = [];

async function boot(page) {
  const t0 = Date.now();
  await until('four panels with a live value', 10000, async () => {
    const p = await page.eval(READ_PANELS);
    return p.length === 4 && p.every((x) => x.status === 'connected') && p.slice(0, 3).every((x, i) => /\d/.test((x.face === 'back' ? x.live.latency : i < 2 ? x.live.value : x.live.u1) ?? ''));
  });
  return Date.now() - t0;
}

async function download(page, name) {
  await page.click(button(fileRow(name), 'Download'));
  const file = await until(`download of ${name}`, 10000, () => browser.downloads.get(name));
  browser.downloads.delete(name);
  return readFileSync(file, 'utf8');
}

function checkData(name, text) {
  return name.includes('HMC8012') ? checkMeterFile(text) : checkSupplyFile(text);
}

async function main() {
  try {
    const r = await fetch(`${base}/instruments/main`, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`status ${r.status}`);
  } catch (e) {
    throw new Error(`the site is not served at ${base} (${e.message}); start it first, see README.md`);
  }
  if (shots !== null) mkdirSync(shots, { recursive: true });
  browser = await launch(workDir);
  if (serialOnly) {
    // Step K5: the page over the fake Web Serial (check-serial.mjs), w1–w12, then no errors.
    await serialChecks(browser, base, { check, minutes, errors });
    check('a4 no console errors', errors.length === 0, errors.length === 0 ? 'no console error, failed request or uncaught exception in any tab or worker' : `${errors.length}: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
    return;
  }
  if (sensorOnly) {
    // BL566b: both meters on SENSOR (`#sim-sensor`, check-sensor.mjs), sn1–sn11, then no errors.
    await sensorChecks(browser, base, { check, shots, errors, download });
    check('a4 no console errors', errors.length === 0, errors.length === 0 ? 'no console error, failed request or uncaught exception in any tab or worker' : `${errors.length}: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
    return;
  }
  if (ogOnly) {
    await writeOg();
    return;
  }
  const page = await browser.newPage(URL_SIM, errors);
  await page.size(1280, 900);

  // ---- a. boot ---------------------------------------------------------------------------------------------------
  const bootMs = await boot(page);
  let panels = await page.eval(READ_PANELS);
  check('a1 boot', bootMs <= 10000, `four connected panels with live values ${bootMs} ms after the page opened`);
  const order = panels.map((p) => `${p.model} ${p.serial}`);
  const sorted = [...order].sort();
  check('a2 identity and order', panels.every((p) => /^HMC80(12|42)$/.test(p.model) && p.serial !== '') && order.join() === sorted.join() && panels[0].model === 'HMC8012' && panels[3].model === 'HMC8042',
    `panels: ${order.join(', ')} (meters first, each kind by serial)`);
  if (c7CostOnly) {
    // Step C7b: what each card option costs, four instruments logging (no checks; the table in notes-C7b.md).
    const cost = await c7Cost(page, { boot, log: (s) => console.log(s) });
    for (const [name, r] of Object.entries(cost)) console.log(`${name}: task ${r.map((x) => x.task.toFixed(1)).join(' and ')} %, script ${r.map((x) => x.script.toFixed(1)).join(' and ')} %, layouts/s ${r.map((x) => x.layouts.toFixed(1)).join(' and ')}`);
    return;
  }
  if (deckOnly || k3Only || k4Only || m2Only || m6aOnly || m6bOnly || c6Only || c7Only || c7eOnly || c7fOnly || c9Only || looksOnly || g3Only || g9Only || fitOnly) {
    if (deckOnly) await deckChecks(page, { check, boot, shots, downloads: browser.downloads });
    if (k3Only) await k3Checks(page, { check, boot, shots });
    if (k4Only) await k4Checks(page, { check, boot, shots, download });
    if (m2Only) await m2Checks(page, { check, boot, shots, download });
    if (m6aOnly) await m6aChecks(page, { check, boot, shots, download, downloads: browser.downloads });
    if (m6bOnly) await m6bChecks(page, { check, boot, shots, downloads: browser.downloads });
    if (c6Only) await c6Checks(page, { check, boot, shots });
    if (c7Only) await c7Checks(page, { check, boot, shots });
    if (c7eOnly) await c7eChecks(page, { check, boot, shots });
    if (c7fOnly) await c7fChecks(page, { check, boot, shots });
    if (c9Only) await c9Checks(page, { check, shots, download, downloads: browser.downloads });
    if (looksOnly) await lookChecks(page, { check, boot });
    if (fitOnly) await fitChecks(page, { check, shots });
    // G9b: the debug log's settings, chip, Files rows, download and folder copy (before G3's, which closes the tab).
    if (g9Only) await g9Checks(page, { check, boot, shots, browser });
    // Last: it closes the tab it is given and ends on one of its own.
    if (g3Only) await g3Checks(page, { check, boot, shots, browser, errors, base, download });
    check('a4 no console errors', errors.length === 0, errors.length === 0 ? 'no console error, failed request or uncaught exception in any tab or worker' : `${errors.length}: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
    return;
  }
  // ---- v. step U2: faces, pins, units (leaves rows and rate pinned on every front: the checks below read them) ------
  await viewChecks(page, check, boot);
  panels = await page.eval(READ_PANELS);
  const v0 = panels.slice(0, 2).map((p) => p.live.value);
  await sleep(1500);
  panels = await page.eval(READ_PANELS);
  const v1 = panels.slice(0, 2).map((p) => p.live.value);
  check('m1 readings a second when nothing is logged', panels.every((p) => p.rateKind === 'readings' && p.rateLabel === 'Readings a second' && !/Rows a second/.test(p.text)) && panels.slice(0, 2).every((p) => Number(p.live.rate) >= 4 && Number(p.live.rate) <= 6),
    `before a start every panel says "${panels[0].rateLabel}" (${panels.map((p) => p.live.rate).join(', ')}) and none "Rows a second"`);
  check('a3 meters move', v0[0] !== v1[0] && v0[1] !== v1[1], `meter values ${v0.join(' / ')} then ${v1.join(' / ')} after 1.5 s`);

  // ---- b. Start all ----------------------------------------------------------------------------------------------
  await page.click(button(SESSION, 'Start all'));
  await until('every panel logging', 5000, async () => (await page.eval(READ_PANELS)).every((p) => p.logging));
  const tStart = Date.now();
  await sleep(20000);
  panels = await page.eval(READ_PANELS);
  const secs = (Date.now() - tStart) / 1000;
  const rate = panels.map((p) => count(p.live.rows) / secs);
  check('b1 meter rate', rate[0] >= 4 && rate[0] <= 6 && rate[1] >= 4 && rate[1] <= 6,
    `meters ${rate[0].toFixed(2)} and ${rate[1].toFixed(2)} rows/s over ${secs.toFixed(1)} s (panels say ${panels[0].live.rate} and ${panels[1].live.rate}); expected 4 to 6`);
  check('b2 supply rate', rate[2] >= 0.9 && rate[2] <= 2, `supply 1 ${rate[2].toFixed(2)} rows/s (panel says ${panels[2].live.rate}); expected 0.9 to 2`);
  check('b3 supply with master off', count(panels[3].live.rows) === 0 && /No output on: nothing to write/.test(panels[3].text) && panels[3].live.u1 === 'off',
    `supply 2: ${panels[3].live.rows} rows, "No output on: nothing to write" ${/No output on: nothing to write/.test(panels[3].text) ? 'shown' : 'missing'}, channel 1 shows "${panels[3].live.u1}"`);
  const plain = /^-?\d+(\.\d{1,4})? m?[VA]$/;
  const sv = [panels[2].live.u1, panels[2].live.i1, panels[2].live.u2, panels[2].live.i2].filter((x) => x !== '' && x !== 'off');
  const sets = await page.eval(`[1, 2].map((n) => ${PANELS}[2].querySelector('[data-item="set' + n + '"] dd').textContent)`);
  check('b4 supply values plain', sv.length >= 2 && sv.every((x) => plain.test(x)) && sv.includes('6.000 V') && sv.includes('10.7 mA') && sets.length === 2 && sets[0] === '6 V · 500 mA' && !sets.some((l) => /\de[-+]?\d/i.test(l)), `supply 1 shows ${sv.join(', ')}; set values on its back "${sets.join('", "')}"`);
  let files = await page.eval(READ_FILES);
  check('b5 files being written', files.length === 4 && files.every((f) => f.state === 'writing' && f.buttons.every((b) => b.endsWith('(off)'))),
    `${files.length} files (three with data and the events file; the supply without a live output has none), states ${[...new Set(files.map((f) => f.state))].join('/')}, Download and Delete off while written`);

  // ---- d. a note ------------------------------------------------------------------------------------------------
  await page.click(`${SESSION}.querySelector('input[maxlength="500"]')`);
  await page.type(NOTE);
  await page.click(button(SESSION, 'Add note'));
  await until('"Note written."', 3000, () => page.eval(`${SESSION}.innerText.includes('Note written.')`));

  // ---- e. the front panel of meter 1 -----------------------------------------------------------------------------
  const P0 = `${PANELS}[0]`;
  const fileBefore = (await page.eval(READ_FILES)).find((f) => f.name.includes(panels[0].serial) && f.state === 'writing').name;
  await page.click(button(P0, 'Pause reading'));
  await until('meter 1 paused', 3000, async () => (await page.eval(READ_PANELS))[0].status === 'paused');
  await sleep(700);
  const e0 = await page.eval(READ_PANELS);
  await sleep(2500);
  const e1 = await page.eval(READ_PANELS);
  check('u2 a reading that is not live says so', e1[0].stale && /not updating/.test(e1[0].age) && e1[0].pill === 'hold: Logging paused' && !e1[1].stale && e1[1].pill === 'on: Logging' && e1[1].age === 'just now',
    `meter 1 (front panel given back): reading dimmed ${e1[0].stale}, "${e1[0].age}", pill "${e1[0].pill}"; meter 2: dimmed ${e1[1].stale}, "${e1[1].age}", pill "${e1[1].pill}"`);
  const stood = count(e1[0].live.rows) - count(e0[0].live.rows);
  const went = count(e1[1].live.rows) - count(e0[1].live.rows);
  check('e1 front panel given back', stood === 0 && went >= 8 && /Reading paused/.test(e1[0].statusText) && e1[0].logging,
    `in 2.5 s meter 1 gained ${stood} rows and meter 2 ${went}; meter 1 says "${e1[0].statusText.trim()}"`);
  await page.click(button(P0, 'Resume reading'));
  await until('meter 1 connected again', 3000, async () => (await page.eval(READ_PANELS))[0].status === 'connected');
  await sleep(2500);
  const e2 = await page.eval(READ_PANELS);
  const fileAfter = (await page.eval(READ_FILES)).filter((f) => f.name.includes(panels[0].serial));
  const resumed = count(e2[0].live.rows) - count(e1[0].live.rows);
  check('e2 taken back', resumed >= 8 && fileAfter.length === 1 && fileAfter[0].name === fileBefore && fileAfter[0].state === 'writing',
    `meter 1 gained ${resumed} rows in 2.5 s, still writing ${fileBefore}`);

  // ---- j. widths while logging -----------------------------------------------------------------------------------
  let o = await page.eval(OVERFLOW);
  check('j1 desktop while logging', o.scroll <= o.inner, `1280 px: scrollWidth ${o.scroll}, window ${o.inner}`);
  await page.size(390, 844, true);
  await sleep(400);
  o = await page.eval(OVERFLOW);
  check('j2 phone while logging', o.scroll <= o.inner, `390 px: scrollWidth ${o.scroll}, window ${o.inner}`);
  if (shots !== null) {
    await page.eval(`${PANELS}[2].scrollIntoView({ block: 'start' })`);
    await page.screenshot(path.join(shots, 'phone.png'));
  }
  await page.size(1280, 900);
  const elapsed = await page.eval(`${SESSION}.querySelector('[data-live="elapsed"]')?.textContent ?? ''`);
  const elapsedS = elapsed.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  check('m2 rows a second while logging', panels.every((p) => p.rateKind === 'rows' && p.rateLabel === 'Rows a second') && panels.slice(0, 2).every((p) => Number(p.live.rate) >= 4 && Number(p.live.rate) <= 6) && Number(panels[3].live.rate) === 0,
    `while logging every panel says "${panels[0].rateLabel}": ${panels.map((p) => p.live.rate).join(', ')} (the supply with its master off writes none and shows 0.0)`);
  const ranS = (Date.now() - tStart) / 1000;
  check('m3 the run\'s time', Math.abs(elapsedS - ranS) <= 2.5 && (await page.eval(`document.querySelector('[data-testid="bench-joins"]') !== null`)),
    `"Logging ${elapsed}" ${ranS.toFixed(1)} s after Start all (from the worker's start time of the run), and the line that says instruments which connect now join it`);
  await sleep(300);

  // ---- u. step U1: the reading stands still; a long run asks before it is stopped ------------------------------------
  // C5: at 1366 × 768, where the rail is folded and four cards stand in a row (the owner's answer 2: 42 px digits).
  await page.size(1366, 768);
  await sleep(500);
  const rowTops = await page.eval(`[...document.querySelectorAll('[data-testid="bench-panel"]')].map((p) => Math.round(p.getBoundingClientRect().top))`);
  const steadyValues = await page.eval(`new Promise((res) => { const els = [...document.querySelectorAll('[data-testid="bench-panel"] [data-live="value"]')]; const mm = els.map(() => [1e9, 0, new Set()]); let n = 0; const id = setInterval(() => { els.forEach((e, i) => { const r = e.getBoundingClientRect(); mm[i][0] = Math.min(mm[i][0], r.width); mm[i][1] = Math.max(mm[i][1], r.width); mm[i][2].add(e.textContent); }); if (++n === 30) { clearInterval(id); res(els.map((e, i) => ({ min: mm[i][0], max: mm[i][1], texts: mm[i][2].size, px: parseFloat(getComputedStyle(e).fontSize) }))); } }, 100); })`);
  await page.size(1280, 900);
  check('u1 the reading is large and does not move', rowTops.length === 4 && rowTops.every((y) => y === rowTops[0]) && steadyValues.length === 2 && steadyValues.every((v) => v.max - v.min < 0.5 && v.texts >= 3 && v.px >= 42),
    `four cards in a row at 1366 × 768 (tops ${rowTops.join(', ')}); two meter readings over 3 s: ${steadyValues.map((v) => `${v.texts} different values, width ${v.min.toFixed(1)} to ${v.max.toFixed(1)} px, ${v.px.toFixed(1)} px digits`).join('; ')} (42 px wanted)`);
  await page.eval(`window.__now = Date.now; Date.now = () => window.__now() + 11 * 60000; 1`);
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await sleep(300);
  const guardAsk = await page.eval(`({ q: (${SESSION}.querySelector('[role="group"][aria-labelledby]') || { innerText: '' }).innerText.replace(/\\n/g, ' / '), focus: document.activeElement.textContent })`);
  await page.key('Escape', 'Escape', 27);
  await sleep(300);
  const guardKept = await page.eval(`({ q: ${SESSION}.querySelector('[role="group"][aria-labelledby]') !== null, focus: document.activeElement.textContent, logging: ${PANELS}.filter((p) => p.dataset.logging !== undefined).length })`);
  await stopSettingChecks(page, check);
  check('u3 a long run asks before Stop all', /^Logging has run for 0:1\d:\d\d\. Stop logging on every instrument\? The files so far are kept\. \/ Stop logging \/ Keep logging$/.test(guardAsk.q) && guardAsk.focus === 'Keep logging' && !guardKept.q && guardKept.focus === 'Stop all' && guardKept.logging === 4,
    `with the page's clock 11 minutes on, Stop all asks "${guardAsk.q}" with "${guardAsk.focus}" focused; after Escape ${guardKept.logging} instruments still log and the focus is on "${guardKept.focus}" (the setting's 10 minutes; u4 and u5 change it)`);

  // ---- c. Stop all, the files ------------------------------------------------------------------------------------
  await page.click(button(SESSION, 'Stop all'));
  const tStop = Date.now();
  await sleep(50);
  const noAsk = await page.eval(`${SESSION}.querySelector('[role="group"][aria-labelledby]') === null`);
  await page.eval(`Date.now = window.__now; 1`);
  check('u5 under the setting\'s minutes Stop all stops at once', noAsk, `with the setting at 30 minutes and the page's clock 11 minutes on, Stop all ${noAsk ? 'asks nothing' : 'asks'} (c1 sees the files finished)`);
  await until('every file finished', 3000, async () => (await page.eval(READ_FILES)).every((f) => f.state === 'ready'), 50).catch(() => {});
  const stopMs = Date.now() - tStop;
  files = await page.eval(READ_FILES);
  check('c1 files finished', files.length === 4 && files.every((f) => f.state === 'ready' && !f.buttons.some((b) => b.endsWith('(off)'))),
    `${files.filter((f) => f.state === 'ready').length} of ${files.length} files "finished" with Download and Delete ${stopMs} ms after Stop all`);
  panels = await page.eval(READ_PANELS);
  const texts = new Map();
  for (const f of files) texts.set(f.name, await download(page, f.name));
  if (dump) for (const [n, t] of texts) console.log(`--- ${n}\n${t.split('\r\n').slice(0, 40).map((l) => l.slice(0, 110)).join('\n')}`);
  for (let i = 0; i < 4; i++) {
    const p = panels[i];
    const f = files.find((x) => x.name.includes(p.model) && x.name.includes(p.serial));
    if (i === 3) {
      check(`c2 no file of ${p.model} ${p.serial}`, f === undefined && count(p.live.rows) === 0, `the supply with its master output off: ${f === undefined ? 'no file' : f.name}, ${p.live.rows} rows on the panel`);
      continue;
    }
    if (f === undefined) {
      check(`c2 file of ${p.model} ${p.serial}`, false, 'no file with the model and serial in its name');
      continue;
    }
    const got = checkData(f.name, texts.get(f.name));
    const shown = count(p.live.rows);
    const listed = rowsOf(f.meta);
    const enough = i < 2 ? got.rows >= 80 && got.settings >= 1 : true;
    check(`c2 file of ${p.model} ${p.serial}`, got.ok && got.rows === shown && got.rows === listed && enough,
      got.ok ? `${f.name}: ${got.rows} rows in the file, ${shown} on the panel, ${listed} in the list; ${got.settings} # lines; every row in shape, times rising` : `${f.name}: ${got.why}`);
    if (i === 0 && got.ok) {
      const gap = largestGap(got.times);
      check('e3 the gap in the file', gap >= 2500 && gap <= 6000, `meter 1's file has one step of ${gap} ms between rows (the front panel was given back for about 3.2 s)`);
    }
  }
  const ev = files.find((f) => /events/i.test(f.name));
  const evText = ev === undefined ? '' : texts.get(ev.name);
  const evLines = evText.split(/\r?\n/);
  const has = (re) => evLines.some((l) => re.test(l));
  check('c3 events file', ev !== undefined && has(/\bstart\b.*session=/) && has(/\bstop\b.*lines=/),
    ev === undefined ? 'no events file' : `${ev.name}: ${evLines.length - 1} lines, start ${has(/\bstart\b.*session=/) ? 'found' : 'missing'}, stop ${has(/\bstop\b.*lines=/) ? 'found' : 'missing'}`);
  check('d1 note in the events file', evLines.some((l) => /\bnote\b/.test(l) && l.includes(NOTE)), `"${NOTE}" ${evText.includes(NOTE) ? 'is' : 'is not'} in a note line`);
  const pauseAt = evLines.findIndex((l) => /\bpanel-pause\b/.test(l) && l.includes(panels[0].serial));
  const resumeAt = evLines.findIndex((l) => /\bpanel-resume\b/.test(l) && l.includes(panels[0].serial));
  check('e4 the gap in the events file', pauseAt > 0 && resumeAt > pauseAt, `panel-pause on line ${pauseAt + 1}, panel-resume on line ${resumeAt + 1}, both naming meter ${panels[0].serial}`);
  o = await page.eval(OVERFLOW);
  check('j3 desktop with files', o.scroll <= o.inner, `1280 px: scrollWidth ${o.scroll}, window ${o.inner}`);
  if (shots !== null) {
    await page.eval(`document.querySelector('[data-testid="bench-files"]').scrollIntoView({ block: 'end' })`);
    await page.screenshot(path.join(shots, 'desktop-light.png'));
  }
  await page.size(390, 844, true);
  await sleep(400);
  o = await page.eval(OVERFLOW);
  check('j4 phone with files', o.scroll <= o.inner, `390 px: scrollWidth ${o.scroll}, window ${o.inner}`);
  await page.size(1280, 900);
  await sleep(300);

  // ---- g. delete -------------------------------------------------------------------------------------------------
  const victim = files.find((f) => f.name.includes(panels[2].serial)) ?? files[0];
  const stored0 = await page.eval(OPFS);
  await page.click(button(fileRow(victim.name), 'Delete'));
  const asked = await page.eval(`${fileRow(victim.name)}.innerText`);
  const still = (await page.eval(READ_FILES)).length;
  await page.click(button(fileRow(victim.name), 'Keep'));
  const kept = (await page.eval(READ_FILES)).length;
  await page.click(button(fileRow(victim.name), 'Delete'));
  await page.click(button(fileRow(victim.name), 'Yes, delete'));
  await until('the file leaves the list', 3000, async () => !(await page.eval(READ_FILES)).some((f) => f.name === victim.name)).catch(() => {});
  files = await page.eval(READ_FILES);
  const stored1 = await page.eval(OPFS);
  check('g1 delete asks, then removes', /Delete this file for good\?/.test(asked) && still === 4 && kept === 4 && files.length === 3 && stored1.length === stored0.length - 1,
    `${victim.name}: asked "${/Delete this file for good\?/.test(asked) ? 'Delete this file for good?' : asked}", "Keep" left ${kept} files, "Yes, delete" left ${files.length}; private storage ${stored0.length} then ${stored1.length} files`);

  // ---- f. reload while logging -----------------------------------------------------------------------------------
  await page.click(button(SESSION, 'Start all'));
  await until('every panel logging', 5000, async () => (await page.eval(READ_PANELS)).every((p) => p.logging));
  await sleep(6000);
  const second = (await page.eval(READ_FILES)).filter((f) => f.state === 'writing');
  const up = second.filter((f) => !/events/i.test(f.name)).every((f) => numberOf(f.name) === 2);
  check('f1 next file number', second.length === 4 && up, `the second start writes ${second.map((f) => f.name).join(', ')}`);
  const before = (await page.eval(READ_FILES)).filter((f) => f.state === 'writing');
  await page.send('Page.reload', {}).catch(() => {});
  const tReload = Date.now();
  await sleep(500);
  const rebootMs = await boot(page) + 500;
  files = await page.eval(READ_FILES);
  const asking = page.dialogs.includes('beforeunload');
  let worst = 0;
  let recoveredOk = true;
  const parts = [];
  for (const b of before) {
    const f = files.find((x) => x.name === b.name);
    if (f === undefined || !f.recovered || (f.state !== 'interrupted' && f.state !== 'ready') || /· 0 B ·/.test(f.meta)) {
      recoveredOk = false;
      parts.push(`${b.name}: ${f === undefined ? 'not listed' : `${f.state}, ${f.meta}`}`);
      continue;
    }
    const text = await download(page, f.name);
    if (/events/i.test(f.name)) {
      if (text.length === 0) recoveredOk = false;
      parts.push(`events ${text.length} B (${f.state})`);
      continue;
    }
    const got = checkData(f.name, text);
    const lost = rowsOf(b.meta) - got.rows;
    if (f.name.includes('HMC8012')) worst = Math.max(worst, lost);
    if (!got.ok) recoveredOk = false;
    parts.push(got.ok ? `${f.name.replace(/^.*(HMC80\d\d_\d+).*(_\d+\.\w+)$/, '$1$2')} ${got.rows} rows (${f.state}, ${lost} fewer than last shown)` : `${f.name}: ${got.why}`);
  }
  check('f2 recovered after a reload', recoveredOk && before.length === 4 && worst <= 6, `page back ${rebootMs} ms after the reload${asking ? ' (it asked before leaving)' : ''}; ${parts.join('; ')}`);
  const olderStill = files.filter((f) => f.recovered).length;
  await page.click(button(SESSION, 'Start all'));
  await until('every panel logging', 5000, async () => (await page.eval(READ_PANELS)).every((p) => p.logging));
  await sleep(1500);
  files = await page.eval(READ_FILES);
  const third = files.filter((f) => f.state === 'writing');
  const dataThird = third.filter((f) => !/events/i.test(f.name));
  const names = new Set(files.map((f) => f.name));
  check('f3 new numbers after the reload', dataThird.length === 3 && names.size === files.length && dataThird.every((f) => numberOf(f.name) === 3),
    `${olderStill} earlier files listed; now writing ${dataThird.map((f) => f.name).join(', ')}`);

  // ---- h. a second tab -------------------------------------------------------------------------------------------
  const tab2 = await browser.newPage(URL_SIM, errors);
  await sleep(3000);
  const t2 = await tab2.eval(`({ panels: document.querySelectorAll('[data-testid="bench-panel"]').length, waits: /open in another tab/i.test(document.body.innerText), line: ([...document.querySelectorAll('[role="status"]')].map((e) => e.textContent).find((x) => /another tab/i.test(x)) || '') })`);
  const firstGoes = await page.eval(READ_PANELS);
  await sleep(1000);
  const firstGoes2 = await page.eval(READ_PANELS);
  check('h1 a second tab waits', t2.panels === 0 && t2.waits && count(firstGoes2[0].live.rows) > count(firstGoes[0].live.rows),
    `second tab: ${t2.panels} panels, says "${t2.line.slice(0, 90)}"; the first tab logs on`);
  await browser.closePage(tab2);

  // ---- i. was hidden ---------------------------------------------------------------------------------------------
  await page.send('Page.bringToFront').catch(() => {});
  let how = '';
  // The second tab of (h) may have hidden this one already: the warning counts on, so its growth is what is checked.
  const hiddenSeconds = async () => {
    const m = /(\d+):(\d\d):(\d\d)/.exec(await page.eval(`(document.querySelector('[data-testid="bench-was-hidden"]') || { textContent: '' }).textContent`));
    return m === null ? 0 : (Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3]);
  };
  let hiddenBefore = 0;
  const visible = () => page.eval('document.visibilityState');
  const { windowId } = await browser.conn.send('Browser.getWindowForTarget', { targetId: page.targetId });
  await browser.conn.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }).catch(() => {});
  await sleep(300);
  if (await visible() === 'hidden') how = 'window minimised';
  else {
    const cover = await browser.newPage('about:blank', errors);
    await cover.send('Page.bringToFront').catch(() => {});
    await sleep(300);
    if (await visible() === 'hidden') how = 'another tab in front';
    page.cover = cover;
  }
  if (how === '') {
    if (page.cover) await browser.closePage(page.cover);
    skip('i1 was-hidden warning', 'headless Edge keeps the page "visible" when minimised or behind another tab: not emulated');
  } else {
    const r0 = count((await page.eval(READ_PANELS))[1].live.rows);
    hiddenBefore = await hiddenSeconds();
    await sleep(3000);
    if (page.cover) await browser.closePage(page.cover);
    else await browser.conn.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } }).catch(() => {});
    await page.send('Page.bringToFront').catch(() => {});
    await until('visible again', 3000, async () => await visible() === 'visible').catch(() => {});
    await sleep(500);
    const line = await page.eval(`(document.querySelector('[data-testid="bench-was-hidden"]') || { textContent: '' }).textContent`);
    const r1 = count((await page.eval(READ_PANELS))[1].live.rows);
    const grew = await hiddenSeconds() - hiddenBefore;
    check('i1 was-hidden warning', line !== '' && grew >= 2 && grew <= 5 && r1 - r0 >= 10, `hidden for about 3.3 s (${how}): the warning's time grew by ${grew} s ("${line.slice(0, 60)}…"); meter 2 gained ${r1 - r0} rows meanwhile`);
  }

  // ---- f. the tab dies while logging ------------------------------------------------------------------------------
  await sleep(1500);
  const live = (await page.eval(READ_FILES)).filter((f) => f.state === 'writing');
  await page.send('Page.crash', {}, 1500).catch(() => {});
  await browser.closePage(page);
  const page2 = await browser.newPage(URL_SIM, errors);
  await page2.size(1280, 900);
  const again = await boot(page2);
  files = await page2.eval(READ_FILES);
  worst = 0;
  recoveredOk = live.length === 4;
  const parts2 = [];
  for (const b of live) {
    const f = files.find((x) => x.name === b.name);
    if (f === undefined || !f.recovered || f.state !== 'interrupted') {
      recoveredOk = false;
      parts2.push(`${b.name}: ${f === undefined ? 'not listed' : f.state}`);
      continue;
    }
    if (/events/i.test(f.name)) continue;
    const got = checkData(f.name, await download(page2, f.name));
    const lost = rowsOf(b.meta) - got.rows;
    if (f.name.includes('HMC8012')) worst = Math.max(worst, lost);
    if (!got.ok) recoveredOk = false;
    parts2.push(got.ok ? `${got.rows} rows (${lost} fewer than last shown)` : `${f.name}: ${got.why}`);
  }
  check('f4 recovered after the tab died', recoveredOk && worst <= 6, `renderer killed while logging; a new tab was up in ${again} ms and lists all ${live.length} files as recovered: ${parts2.join('; ')}`);
  o = await page2.eval(OVERFLOW);
  await page2.size(390, 844, true);
  await sleep(400);
  const o2 = await page2.eval(OVERFLOW);
  await page2.size(1280, 900);
  await sleep(300);
  check('j5 widths with recovered files', o.scroll <= o.inner && o2.scroll <= o2.inner, `${files.length} files listed: 1280 px scrollWidth ${o.scroll}, 390 px scrollWidth ${o2.scroll}`);

  // ---- j. dark, k. Norwegian -------------------------------------------------------------------------------------
  await themeAndWords(page2, { check, shots });

  // ---- n. step G1: one instrument connected again, joining a run, events between runs ---------------------------------
  await againChecks(page2, { check, download, root });

  // ---- l. step U3: the card looks (Standard, Screen, Front panel) ---------------------------------------------------
  await lookChecks(page2, { check, boot });

  // ---- d. step U4: the bench view (the whole front panels) ------------------------------------------------------------
  await deckChecks(page2, { check, boot, shots, downloads: browser.downloads });

  // ---- q. step K3: the console, nicknames, Stop the stream, Connect on load -------------------------------------------
  await k3Checks(page2, { check, boot, shots });

  // ---- p. step K4: the live copy to a folder ----------------------------------------------------------------------------
  await k4Checks(page2, { check, boot, shots, download });

  // ---- t. step M2: rate and format, the size an hour, Stop after -------------------------------------------------------
  await m2Checks(page2, { check, boot, shots, download });

  // ---- z. step M6a: the clocks, measured and set, and the combined file ------------------------------------------------
  await m6aChecks(page2, { check, boot, shots, download, downloads: browser.downloads });

  // ---- mf. step M6b: the files on a meter, and what waits for a read -----------------------------------------------
  await m6bChecks(page2, { check, boot, shots, downloads: browser.downloads });

  // ---- rm. step C6b: Remove an instrument, the hidden instruments in Settings ----------------------------------------------
  await c6Checks(page2, { check, boot, shots });

  // ---- cx. step C7b: the card experiments (Trends, Sizes, the switcher; no React commit per reading) ------------------------
  await c7Checks(page2, { check, boot, shots });

  // ---- dr. step C7e: the cards and the fronts moved (drag, touch, keys, menus), two orders; BL550's buttons in place -----
  await c7eChecks(page2, { check, boot, shots });

  // ---- rc. step C7f: Connect on a lost or not-answering card and front, the next try counted down (BL547) ----------
  await c7fChecks(page2, { check, boot, shots });

  // ---- fl. step C9: the Files view's search, sort and filters (BL548) ----
  await c9Checks(page2, { check, shots, download, downloads: browser.downloads });

  // ---- g9. step G9b: the debug log's settings, chip, Files rows, download and folder copy --------------------------------
  await g9Checks(page2, { check, boot, shots, browser });

  // ---- g. step G3: the opt-in debug log's page, and Reconnect after a reload (closes page2, ends on a tab of its own) ------
  await g3Checks(page2, { check, boot, shots, browser, errors, base, download });

  // ---- a. nothing was logged as an error ---------------------------------------------------------------------------
  check('a4 no console errors', errors.length === 0, errors.length === 0 ? 'no console error, failed request or uncaught exception in any tab or worker' : `${errors.length}: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
}

/** D54: public/og/instruments.png (1200 × 630): the simulated bench as the page shows it: the rail, the run bar while
 * the four instruments log, the cards in the Screen look and (C8, the owner's wish: four cards in a row left the lower
 * third of the picture empty) meter 1's inspector open at the right, the cards two and two beside it. */
async function writeOg() {
  const page = await browser.newPage(URL_SIM, errors);
  // Drawn at 1600 × 840 and taken at three quarters: 1200 × 630 pixels, the words still legible in a preview (at
  // 2400 × 1260 and half scale they were 7 px high and the cards filled less than half the picture).
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 840, deviceScaleFactor: 0.75, mobile: false });
  await boot(page);
  await until('four cards in a row', 5000, () => page.eval(`(() => { const t = [...document.querySelectorAll('[data-testid="bench-panel"]')].map((p) => Math.round(p.getBoundingClientRect().top)); return t.length === 4 && t.every((y) => y === t[0]); })()`));
  await page.click(button(SESSION, 'Start all'));
  await until('four instruments logging', 10000, () => page.eval(`document.querySelectorAll('[data-testid="bench-panel"] [data-live="frows"]').length >= 3 && [...document.querySelectorAll('[data-testid="bench-panel"] [data-live="frows"]')].slice(0, 3).every((e) => /[1-9]/.test(e.textContent ?? ''))`));
  // Meter 1's Details: its inspector at the stage's right, the four cards two and two beside it.
  await page.click(`${PANELS}[0].querySelector('[data-act="flip"]')`);
  await until('meter 1\'s inspector open, the cards two and two', 5000, () => page.eval(`(() => { const p = ${PANELS}; const a = p[0] && p[0].querySelector('aside[data-face="back"]'); const t = p.map((x) => Math.round(x.getBoundingClientRect().top)); return p.length === 4 && p[0].dataset.face === 'back' && a !== null && a.getBoundingClientRect().width > 0 && t[0] === t[1] && t[2] === t[3] && t[2] > t[0]; })()`));
  // No scroll bar, nothing focused, and not the dev server's own badge.
  await page.send('Emulation.setScrollbarsHidden', { hidden: true });
  await page.eval(`(() => { document.activeElement && document.activeElement.blur(); const s = document.createElement('style'); s.textContent = 'nextjs-portal { display: none !important; }'; document.head.append(s); return 1; })()`);
  await sleep(6000);
  const file = path.join(root, 'public', 'og', 'instruments.png');
  await page.screenshot(file);
  const png = readFileSync(file);
  const size = { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
  check('og the Open Graph image', size.w === 1200 && size.h === 630, `wrote public/og/instruments.png, ${size.w} × ${size.h}, ${png.length} bytes`);
}

const limit = setTimeout(() => {
  console.log('FAIL  the whole run took more than 25 minutes');
  void finish(1);
}, 1500000);

async function finish(code) {
  clearTimeout(limit);
  if (browser !== null) await browser.close();
  const bad = results.filter((r) => !r.ok).length;
  const skipped = results.filter((r) => r.skipped).length;
  console.log(`\n${results.length - bad - skipped} passed, ${bad} failed, ${skipped} skipped${failed !== null ? `; stopped early: ${failed}` : ''}`);
  if (browser !== null && existsSync(browser.profile)) console.log(`the profile could not be removed: ${browser.profile}`);
  process.exit(code !== 0 || bad > 0 || failed !== null ? 1 : 0);
}

main().then(() => finish(0), (e) => {
  failed = e.message;
  if (errors.length > 0) console.log(`page errors so far: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
  return finish(1);
});
