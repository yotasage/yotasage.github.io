// Instrument control: the page on the simulated bench, in the installed Edge over the DevTools protocol.
//   node scripts/harness/bench/ui/check.mjs [base URL] [--shots <folder>] [--dump]
// The site must already be served (default http://127.0.0.1:3061). See README.md for what each check asserts.

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep, until } from './cdp.mjs';
import { checkMeterFile, checkSupplyFile, largestGap } from './files.mjs';
import { stopSettingChecks, viewChecks } from './check-view.mjs';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const shots = flag('--shots');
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

const PANELS = `[...document.querySelectorAll('[data-testid="bench-panel"]')]`;
const READ_PANELS = `${PANELS}.map((p) => ({
  model: p.querySelector('h3').textContent,
  serial: p.querySelector('header b') ? p.querySelector('header b').textContent : '',
  status: p.dataset.status,
  logging: p.dataset.logging !== undefined,
  pill: p.querySelector('header [data-state]') ? p.querySelector('header [data-state]').dataset.state + ': ' + p.querySelector('header [data-state]').textContent.trim() : '',
  stale: p.hasAttribute('data-stale'),
  age: p.querySelector('[data-live="age"]') ? p.querySelector('[data-live="age"]').textContent : '',
  statusText: p.querySelector('[role="status"]').textContent,
  face: p.dataset.face,
  live: [...p.querySelectorAll('[data-live]')].reduce((o, e) => { const n = e.dataset.live; const k = n.replace(/^[pb]:/, ''); if (!(k in o) || n.startsWith('b:') === (p.dataset.face === 'back')) o[k] = e.textContent; return o; }, {}),
  rateKind: p.querySelector('[data-rate]').dataset.rate,
  rateLabel: p.querySelector('[data-rate] dt').textContent.trim(),
  buttons: [...p.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')),
  text: p.innerText,
}))`;
const READ_FILES = `(() => {
  const s = document.querySelector('[data-testid="bench-files"]');
  if (!s) return null;
  const h3 = s.querySelector('h3');
  return [...s.querySelectorAll('li')].map((li) => ({
    name: li.firstElementChild.textContent,
    state: li.dataset.state,
    meta: li.children[1].textContent,
    recovered: h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0,
    buttons: [...li.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')),
  }));
})()`;
const OVERFLOW = `({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })`;
const OPFS = `(async () => {
  const out = [];
  const walk = async (dir, at) => {
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'directory') await walk(h, at + name + '/');
      else out.push(at + name);
    }
  };
  await walk(await navigator.storage.getDirectory(), '');
  return out;
})()`;
const button = (scope, text) => `[...${scope}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
const LANGUAGE = `[...document.querySelectorAll('button')].find((b) => /NB/.test(b.textContent) && b.querySelector('img') !== null)`;
const SESSION = `document.querySelector('[data-testid="bench-session"]')`;
const fileRow = (name) => `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((li) => li.firstElementChild.textContent === ${JSON.stringify(name)})`;
const count = (text) => Number(String(text ?? '').replace(/[^\d]/g, '') || 'NaN');
const rowsOf = (meta) => {
  const m = /([\d\s.,  ]+) rows/.exec(meta);
  return m === null ? Number.NaN : count(m[1]);
};
const numberOf = (name) => {
  const m = /_(\d+)\.[A-Za-z]+$/.exec(name);
  return m === null ? Number.NaN : Number(m[1]);
};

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
  check('b3 supply with master off', count(panels[3].live.rows) === 0 && /No live output yet/.test(panels[3].text) && panels[3].live.u1 === 'off',
    `supply 2: ${panels[3].live.rows} rows, "No live output yet" ${/No live output yet/.test(panels[3].text) ? 'shown' : 'missing'}, channel 1 shows "${panels[3].live.u1}"`);
  const plain = /^-?\d+(\.\d{1,4})? m?[VA]$/;
  const sv = [panels[2].live.u1, panels[2].live.i1, panels[2].live.u2, panels[2].live.i2].filter((x) => x !== '' && x !== 'off');
  const sets = await page.eval(`[1, 2].map((n) => ${PANELS}[2].querySelector('[data-item="set' + n + '"] dd').textContent)`);
  check('b4 supply values plain', sv.length >= 2 && sv.every((x) => plain.test(x)) && sv.includes('6.000 V') && sv.includes('10.7 mA') && sets.length === 2 && sets[0] === '6 V · 500 mA' && !sets.some((l) => /\de[-+]?\d/i.test(l)), `supply 1 shows ${sv.join(', ')}; set values on its back "${sets.join('", "')}"`);
  let files = await page.eval(READ_FILES);
  check('b5 files being written', files.length === 4 && files.every((f) => f.state === 'writing' && f.buttons.every((b) => b.endsWith('(off)'))),
    `${files.length} files (three with data and the events file; the supply without a live output has none), states ${[...new Set(files.map((f) => f.state))].join('/')}, Download and Delete off while written`);

  // ---- d. a note ------------------------------------------------------------------------------------------------
  await page.click(`${SESSION}.querySelector('input[type="text"]')`);
  await page.type(NOTE);
  await page.click(button(SESSION, 'Add note'));
  await until('"Note written."', 3000, () => page.eval(`${SESSION}.innerText.includes('Note written.')`));

  // ---- e. the front panel of meter 1 -----------------------------------------------------------------------------
  const P0 = `${PANELS}[0]`;
  const fileBefore = (await page.eval(READ_FILES)).find((f) => f.name.includes(panels[0].serial) && f.state === 'writing').name;
  await page.click(button(P0, 'Give the front panel back'));
  await until('meter 1 paused', 3000, async () => (await page.eval(READ_PANELS))[0].status === 'paused');
  await sleep(700);
  const e0 = await page.eval(READ_PANELS);
  await sleep(2500);
  const e1 = await page.eval(READ_PANELS);
  check('u2 a reading that is not live says so', e1[0].stale && /not updating/.test(e1[0].age) && e1[0].pill === 'hold: Logging paused' && !e1[1].stale && e1[1].pill === 'on: Logging' && e1[1].age === 'just now',
    `meter 1 (front panel given back): reading dimmed ${e1[0].stale}, "${e1[0].age}", pill "${e1[0].pill}"; meter 2: dimmed ${e1[1].stale}, "${e1[1].age}", pill "${e1[1].pill}"`);
  const stood = count(e1[0].live.rows) - count(e0[0].live.rows);
  const went = count(e1[1].live.rows) - count(e0[1].live.rows);
  check('e1 front panel given back', stood === 0 && went >= 8 && /front panel is yours/.test(e1[0].statusText) && e1[0].logging,
    `in 2.5 s meter 1 gained ${stood} rows and meter 2 ${went}; meter 1 says "${e1[0].statusText.trim()}"`);
  await page.click(button(P0, 'Take it back'));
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
    `"Logging for ${elapsed}" ${ranS.toFixed(1)} s after Start all (from the worker's start time of the run), and the line that says instruments which connect now join it`);
  await sleep(300);

  // ---- u. step U1: the reading stands still; a long run asks before it is stopped ------------------------------------
  const steadyValues = await page.eval(`new Promise((res) => { const els = [...document.querySelectorAll('[data-testid="bench-panel"] [data-live="value"]')]; const mm = els.map(() => [1e9, 0, new Set()]); let n = 0; const id = setInterval(() => { els.forEach((e, i) => { const r = e.getBoundingClientRect(); mm[i][0] = Math.min(mm[i][0], r.width); mm[i][1] = Math.max(mm[i][1], r.width); mm[i][2].add(e.textContent); }); if (++n === 30) { clearInterval(id); res(els.map((e, i) => ({ min: mm[i][0], max: mm[i][1], texts: mm[i][2].size, px: parseFloat(getComputedStyle(e).fontSize) }))); } }, 100); })`);
  check('u1 the reading is large and does not move', steadyValues.length === 2 && steadyValues.every((v) => v.max - v.min < 0.5 && v.texts >= 3 && v.px >= 44),
    `two meter readings over 3 s at 1280 px: ${steadyValues.map((v) => `${v.texts} different values, width ${v.min.toFixed(1)} to ${v.max.toFixed(1)} px, ${v.px.toFixed(0)} px digits`).join('; ')} (44 px wanted)`);
  await page.eval(`window.__now = Date.now; Date.now = () => window.__now() + 11 * 60000; 1`);
  await page.click(`${SESSION}.querySelector('[data-act="stop-all"]')`);
  await sleep(300);
  const guardAsk = await page.eval(`({ q: (${SESSION}.querySelector('[role="group"]') || { innerText: '' }).innerText.replace(/\\n/g, ' / '), focus: document.activeElement.textContent })`);
  await page.key('Escape', 'Escape', 27);
  await sleep(300);
  const guardKept = await page.eval(`({ q: ${SESSION}.querySelector('[role="group"]') !== null, focus: document.activeElement.textContent, logging: ${PANELS}.filter((p) => p.dataset.logging !== undefined).length })`);
  await stopSettingChecks(page, check);
  check('u3 a long run asks before Stop all', /^Logging has run for 0:1\d:\d\d\. Stop logging on every instrument\? The files so far are kept\. \/ Stop logging \/ Keep logging$/.test(guardAsk.q) && guardAsk.focus === 'Keep logging' && !guardKept.q && guardKept.focus === 'Stop all' && guardKept.logging === 4,
    `with the page's clock 11 minutes on, Stop all asks "${guardAsk.q}" with "${guardAsk.focus}" focused; after Escape ${guardKept.logging} instruments still log and the focus is on "${guardKept.focus}" (the setting's 10 minutes; u4 and u5 change it)`);

  // ---- c. Stop all, the files ------------------------------------------------------------------------------------
  await page.click(button(SESSION, 'Stop all'));
  const tStop = Date.now();
  await sleep(50);
  const noAsk = await page.eval(`${SESSION}.querySelector('[role="group"]') === null`);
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
  const themeGroup = `[...document.querySelectorAll('[role="group"]')].find((g) => g.querySelectorAll('button').length === 3 && [...g.querySelectorAll('button')].every((b) => b.hasAttribute('aria-label') && b.hasAttribute('aria-pressed')))`;
  await page2.click(`${themeGroup}.querySelectorAll('button')[1]`);
  await sleep(500);
  const colours = await page2.eval(`(() => {
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const ratio = (e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const link = document.querySelector('[data-testid="bench-files"] a');
    const value = document.querySelector('[data-testid="bench-panel"] [data-live="value"]');
    const title = document.querySelector('[data-testid="bench-panel"] h3');
    return { page: lum(getComputedStyle(document.body).backgroundColor), link: ratio(link), value: ratio(value), title: ratio(title) };
  })()`);
  check('j6 dark theme', colours.page < 0.1 && colours.link >= 4.5 && colours.value >= 4.5 && colours.title >= 4.5,
    `page background luminance ${colours.page.toFixed(3)}; contrast of the files-hint link ${colours.link.toFixed(1)}, a meter value ${colours.value.toFixed(1)}, a panel title ${colours.title.toFixed(1)} (4.5 wanted)`);
  if (shots !== null) {
    await page2.eval(`document.querySelector('[data-testid="bench-session"]').scrollIntoView({ block: 'start' })`);
    await page2.screenshot(path.join(shots, 'desktop-dark.png'));
  }
  await page2.click(`${themeGroup}.querySelectorAll('button')[0]`);
  await sleep(300);
  const light = await page2.eval(`(() => {
    const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
    const e = document.querySelector('[data-testid="bench-files"] a'); const a = lum(getComputedStyle(e).color), b = lum(bgOf(e));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  })()`);
  check('j7 link colour, light theme', light >= 4.5, `contrast of the files-hint link on its background ${light.toFixed(1)} (4.5 wanted)`);

  await page2.click(LANGUAGE);
  await until('Norwegian words', 5000, () => page2.eval(`${SESSION}.innerText.includes('Start alle')`)).catch(() => {});
  await sleep(300);
  const nbRead = `[${SESSION}, ...${PANELS}, document.querySelector('[data-testid="bench-files"]'), document.querySelector('[data-testid="bench-connect"]')].map((e) => e.innerText).join('\\n')`;
  let nb = await page2.eval(nbRead);
  await page2.click(`document.querySelector('[data-act="all-faces"]')`);
  await page2.click(`document.querySelector('[data-act="settings"]')`);
  await sleep(400);
  nb += '\n' + (await page2.eval(nbRead));
  await page2.click(`document.querySelector('[data-act="settings"]')`);
  await page2.click(`document.querySelector('[data-act="all-faces"]')`);
  const english = ['Start all', 'Stop all', 'Not logging', 'Rows a second', 'Readings a second', 'Last reading', 'Connected', 'Give the front panel back', 'Disconnect', 'Master output',
    'Note for the events file', 'Add note', 'Written this session', 'Nothing is being logged', 'Function', 'Range', 'Serial', 'Simulated', 'Channel', 'not armed', 'Connection lost', 'Size', 'Held',
    'Missed', 'Faults', 'Rows', 'rows', 'Download', 'Delete', 'recovered', 'finished', 'Files', 'Instruments', 'Add instrument', 'Connect all', 'off', 'ago', 'DC voltage', 'auto range', 'Details', 'Back to reading', 'Settings', 'Units', 'Pinned', 'Firmware', 'Null value', 'minutes', 'Close'];
  const left = english.filter((w) => new RegExp(`(^|[^A-Za-zÆØÅæøå])${w}($|[^A-Za-zÆØÅæøå])`).test(nb));
  const norwegian = ['Start alle', 'Stopp alle', 'Tilkoblet', 'Avlesninger i sekundet', 'Logger ikke', 'Hovedutgang', 'Notat til hendelsesfilen', 'Last ned', 'Simulert', 'Koble til alle', 'Detaljer', 'Tilbake til målingen', 'Innstillinger', 'SI-prefikser', 'Festet på forsiden', 'Spør før en logg stoppes'];
  const missing = norwegian.filter((w) => !nb.includes(w));
  check('k1 Norwegian', left.length === 0 && missing.length === 0, `of ${english.length} English labels ${left.length} are left${left.length ? ` (${left.join(', ')})` : ''}; of ${norwegian.length} Norwegian ones ${missing.length} are missing${missing.length ? ` (${missing.join(', ')})` : ''}`);
  await page2.click(LANGUAGE);
  await sleep(300);

  // ---- n. step G1: one instrument connected again, joining a run, events between runs ---------------------------------
  {
    const p2 = page2;
    const panel = (n) => `${PANELS}[${n}]`;
    const read = () => p2.eval(READ_PANELS);
    const eventFiles = async () => (await p2.eval(READ_FILES)).filter((f) => /events/i.test(f.name) && !f.recovered);
    if ((await read()).some((p) => p.logging)) await p2.click(button(SESSION, 'Stop all'));
    await until('nothing logging, four connected', 8000, async () => (await read()).every((p) => !p.logging && p.status === 'connected'));
    await p2.click(button(panel(1), 'Disconnect'));
    await until('meter 2 disconnected', 5000, async () => (await read())[1].status === 'disconnected');
    let ps = await read();
    const offered = ps[1].buttons.includes('Connect') && ps[1].buttons.includes('Start logging (off)') && /Connect brings it back/.test(ps[1].statusText);
    await p2.click(button(SESSION, 'Start all'));
    await until('three panels logging', 5000, async () => (await read()).filter((p) => p.logging).length === 3);
    const tRun = Date.now();
    await sleep(1200);
    const opensBefore = (await read()).map((p) => p.status).join();
    await p2.click(button(panel(1), 'Connect'));
    await until('meter 2 back and logging by itself', 8000, async () => { const q = (await read())[1]; return q.status === 'connected' && q.logging && count(q.live.rows) > 0; }).catch(() => {});
    ps = await read();
    check('n1 one instrument connected again from its own panel', offered && ps[1].status === 'connected' && opensBefore === 'connected,disconnected,connected,connected',
      `meter 2 disconnected by hand showed "Connect" and a disabled "Start logging"; its Connect brought it back (${ps[1].status}) while the others stayed ${opensBefore.replace(',disconnected', '')}`);
    check('n2 it joined the Start all run by itself', ps[1].logging && count(ps[1].live.rows) > 0, `meter 2 logging: ${ps[1].logging}, ${ps[1].live.rows} rows, without a click on Start`);
    // Stopped by hand, it stays stopped when it comes back.
    await p2.click(button(panel(0), 'Stop logging'));
    await until('meter 1 stopped', 5000, async () => !(await read())[0].logging);
    await p2.click(button(panel(0), 'Disconnect'));
    await until('meter 1 disconnected', 5000, async () => (await read())[0].status === 'disconnected');
    await p2.click(button(panel(0), 'Connect'));
    await until('meter 1 back', 8000, async () => (await read())[0].status === 'connected');
    await sleep(1500);
    ps = await read();
    const el = await p2.eval(`${SESSION}.querySelector('[data-live="elapsed"]')?.textContent ?? ''`);
    const elS = el.split(':').reduce((a, x) => a * 60 + Number(x), 0);
    const ran = (Date.now() - tRun) / 1000;
    check('n3 stopped by hand stays stopped', ps[0].status === 'connected' && !ps[0].logging && ps[1].logging && ps[0].buttons.includes('Start logging') && Math.abs(elS - ran) <= 2.5,
      `meter 1 after Stop logging, Disconnect and Connect: ${ps[0].status}, logging ${ps[0].logging}, its Start offered; the run's time ${el} after ${ran.toFixed(1)} s, although its oldest file is closed`);
    await p2.click(button(SESSION, 'Stop all'));
    await until('events file finished', 5000, async () => { const e = await eventFiles(); return e.length > 0 && e.every((f) => f.state === 'ready'); });
    let evs = await eventFiles();
    const run1 = await download(p2, evs.at(-1).name);
    const auto = run1.split('\n').filter((l) => /\tauto-start\t/.test(l));
    // Between two runs: the front panel of supply 1 given back and taken again, with no events file open.
    await p2.click(button(panel(2), 'Give the front panel back'));
    await until('supply 1 paused', 5000, async () => (await read())[2].status === 'paused');
    await sleep(1200);
    const between = (await eventFiles()).length;
    await p2.click(button(panel(2), 'Take it back'));
    await until('supply 1 polled again', 5000, async () => (await read())[2].status === 'connected');
    await p2.click(button(SESSION, 'Start all'));
    await until('logging', 5000, async () => (await read()).every((p) => p.logging));
    await sleep(1500);
    await p2.click(button(SESSION, 'Stop all'));
    await until('second events file finished', 5000, async () => { const e = await eventFiles(); return e.length === between + 1 && e.every((f) => f.state === 'ready'); });
    evs = await eventFiles();
    const run2 = (await download(p2, evs.at(-1).name)).split('\n');
    const startAt = run2.findIndex((l) => /\tsession\tstart\t/.test(l));
    const keptLines = run2.slice(0, startAt).filter((l) => l !== '' && l[0] !== '#');
    const present = run2.slice(startAt + 1).filter((l) => /\tpresent\t/.test(l));
    const states = run2.slice(startAt + 1, startAt + 9).filter((l) => /\tstate\t/.test(l));
    check('n4 auto-start in the events file', auto.length === 1 && auto[0].includes(ps[1].serial), `${evs.length >= 2 ? evs.at(-2).name : '?'}: ${auto.length} auto-start line, naming meter ${ps[1].serial}`);
    check('n5 events between two runs are kept, and each events file is self-contained',
      between === evs.length - 1 && /^# clock pair: /.test(run2[2]) && /^# \d+ events? from before this file was opened/.test(run2[3]) && keptLines.some((l) => /\tpanel-pause\t/.test(l)) && keptLines.some((l) => /\tpanel-resume\t/.test(l))
        && present.length === 4 && states.length === 4 && new Set(evs.map((f) => f.name)).size === evs.length,
      `${evs.at(-1).name}: clock pair on line 3, ${keptLines.length} kept events before "start" (panel-pause and panel-resume of supply 1 among them: no file was opened for them), then ${present.length} "present" and ${states.length} "state" lines; ${evs.length} events files, all names different`);
  }
  const words = readFileSync(path.join(root, 'lib', 'ui', 'i18n', 'bench.ts'), 'utf8').split('\n');
  const streaming = words.map((l, n) => (/'bench\.port\.streaming':/.test(l) ? `${l} ${words[n + 1]}` : '')).filter((l) => l !== '');
  check('s1 a streaming meter: what to do at the meter, in both languages',
    streaming.length === 2 && /Switch the meter off and on/.test(streaming[0]) && /from the program that started it/.test(streaming[0]) && /does not stop a stream/.test(streaming[0])
      && /Slå multimeteret av og på/.test(streaming[1]) && /fra programmet som startet den/.test(streaming[1]) && /stopper ikke en strøm/.test(streaming[1]),
    'the port line of a meter left streaming says: nothing was sent, this tool does not stop a stream, switch the meter off and on or stop it from the program that started it (EN and NB; the simulated bench has no streaming meter, so the words are read from lib/ui/i18n/bench.ts)');

  // ---- a. nothing was logged as an error ---------------------------------------------------------------------------
  check('a4 no console errors', errors.length === 0, errors.length === 0 ? 'no console error, failed request or uncaught exception in any tab or worker' : `${errors.length}: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
}

const limit = setTimeout(() => {
  console.log('FAIL  the whole run took more than 6 minutes');
  void finish(1);
}, 360000);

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
