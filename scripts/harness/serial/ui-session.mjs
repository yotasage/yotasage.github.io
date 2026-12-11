// Area `session` of the serial monitor's `npm run ui` (S5e2, D28, D107, D195–D209): Save ▾ › Save session writes the
// setup (two examples, a recorded logger, a colour rule, a filter, a view setting) as a .serial.json download; opened
// in a fresh profile through Open session… it shows the review (what starts), and Open gives the same settings: saved
// again, the file is deep-equal after its save time is left out. Open session is one undo entry (undo gives the fresh
// setup back, redo the opened one). A file with a runaway logger regex and one malformed part opens the rest, names
// both, and the runaway never starts. Save the terminal: all lines and the filtered view, with and without times,
// exact against the store. The review's contrast in Light, Dark and High Contrast and at 390 px.
import { readFileSync } from 'node:fs';
import { record } from './lib.mjs';
import { openArea, shot, waitFor } from './ui-lib.mjs';
import { worstContrast } from './ui-logs.mjs';

const G = 'session';
const LAB = 'dev-lab-board';
/** Downloads instead of the save picker (headless Edge cannot answer it). */
const hide = () => {
  delete window.showSaveFilePicker;
};

const hubGet = (page) => page.evaluate(() => {
  const s = window.__serial.hub.get();
  return { ports: s.ports, macros: s.macros, rules: s.rules, tiles: s.tiles.list, loggers: s.loggers.list, filters: s.filters, view: s.view };
});
const norm = (text) => {
  const o = JSON.parse(text);
  delete o.saved;
  return o;
};
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function openDevice(page, d) {
  const id = `dev-${d}`;
  const has = await page.isVisible('[data-testid=serial-start]');
  if (has) await page.click(`[data-device=${d}]`);
  else {
    await page.click('[data-testid=serial-port-menu]');
    await page.click(`[data-testid=serial-menu-dev-${d}]`);
  }
  return waitFor(page, () => page.evaluate((i) => (window.__serial?.client?.mirrors.get(i)?.size ?? 0) >= 3, id), 20000);
}

async function menu(page, item) {
  await page.click('[data-testid=serial-save-menu]');
  await page.click(`[data-testid=${item}]`);
}

async function saveSessionFile(page) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), menu(page, 'serial-session-save')]);
  return { name: dl.suggestedFilename(), text: readFileSync(await dl.path(), 'utf8') };
}

/** Opens `text` through Open session… and waits for the review to be ready (the trial done). */
async function openFile(page, text, name) {
  await page.setInputFiles('[data-testid=serial-session-file]', { name, mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.waitForSelector('[data-testid=serial-review]', { state: 'visible', timeout: 10000 });
  return waitFor(page, () => page.isEnabled('[data-testid=serial-review-ok]'), 20000);
}

/** The store's lines of `id` [first, end) as text, and their times (from the page's mirror, which holds the tail). */
const storeLines = (page, id) => page.evaluate((i) => {
  const m = window.__serial.client.mirrors.get(i);
  const out = [];
  for (let n = m.first; n < m.end; n++) out.push({ n, held: m.has(n), text: m.has(n) ? m.text(n) : null, time: m.has(n) ? m.time(n) : NaN });
  return out;
}, id);

const hms = (ms) => {
  const d = new Date(ms);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

/** Checks a saved text against the store: every line in order (times as the absolute form when `times`). */
function checkSaved(text, lines, times) {
  const got = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n');
  if (got.length === 0 || lines.length < got.length) return { ok: false, why: `${got.length} lines saved, store ${lines.length}` };
  // the save's first line is the store's first (all) or the filter's first; find it by its text and time
  let bad = 0, firstBad = '';
  for (let i = 0; i < got.length; i++) {
    const want = lines[i];
    if (!want?.held) {
      bad++;
      continue;
    }
    const exp = times ? `${hms(want.time)} ${want.text}` : want.text;
    // the last line may still have been open (growing) while the save ran
    const okLine = got[i] === exp || (i === got.length - 1 && exp.startsWith(got[i]));
    if (!okLine) {
      // a time on a ms edge may round one ms the other way
      const alt = times ? `${hms(want.time + 1)} ${want.text}` : null;
      if (got[i] !== alt) {
        bad++;
        if (!firstBad) firstBad = `line ${i}: "${got[i].slice(0, 60)}" vs "${exp.slice(0, 60)}"`;
      }
    }
  }
  return { ok: bad === 0, why: `${got.length} lines, ${bad} differ${firstBad ? `; ${firstBad}` : ''}` };
}

export async function runSession(browser, base, bundle) {
  const a = await openArea(browser, base, G, { bundle, init: hide });
  const page = a.page;
  const ctxs = [a.context];
  try {
    // 1. A setup: two examples, a recorded logger with a colour, a colour rule, a filter, a view setting.
    await openDevice(page, 'lab-board');
    await openDevice(page, 'weather-station');
    await page.click(`[data-testid=serial-tab][data-id=${LAB}]`).catch(() => undefined);
    const before = new Set((await hubGet(page)).loggers.map((e) => e.id));
    await page.click('[data-testid=serial-record]');
    await waitFor(page, async () => (await hubGet(page)).loggers.some((e) => !before.has(e.id)), 3000);
    await page.evaluate(() => {
      const hub = window.__serial.hub;
      const s = hub.get();
      hub.set('view', { fontSize: 15, decimals: 3 }, 'font');
      hub.set('rules', { list: [...s.rules.list, { id: 'hx1', text: 'T\\d', regex: true, caseSensitive: true, scope: 'match', target: 'bg', colour: '#ffd700', on: true }] }, 'rule');
      hub.set('filters', { by: { ...s.filters.by, 'dev-weather-station': [{ id: 'f1', text: 'wind', regex: false, caseSensitive: false, mode: 'hide', on: true }] } }, 'filter');
    });
    const fileA = await saveSessionFile(page);
    const A = norm(fileA.text);
    record(G, 'Save session writes a .serial.json with the setup and no received data', /\.serial\.json$/.test(fileA.name) && A.format === 'serial-monitor-session' && A.loggers.length >= 1 && A.sources.length === 2 && !/history/.test(Object.keys(A).join()),
      `${fileA.name}: ${fileA.text.length} chars; ${A.sources.length} sources, ${A.loggers.length} loggers, ${A.colours.length} rules, ${A.filters.length} filters, ${A.macros.length} macro sets`);

    // 2. Save the terminal: all lines and the filtered view, with and without times, exact against the store.
    await page.click(`[data-testid=serial-tab][data-id=${LAB}]`).catch(() => undefined);
    await page.waitForTimeout(1500);
    const results = [];
    for (const times of [false, true]) {
      const on = await page.evaluate(() => localStorage.getItem('serial.saveTimes') !== 'off');
      if (on !== times) await menu(page, 'serial-save-times');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), menu(page, 'serial-save-all')]);
      const text = readFileSync(await dl.path(), 'utf8');
      const lines = await storeLines(page, LAB);
      const c = checkSaved(text, lines, times);
      results.push({ what: `all${times ? ' with times' : ''}`, ...c, name: dl.suggestedFilename() });
    }
    // a filter on the lab board: only lines with "T1"
    await page.evaluate((id) => {
      const hub = window.__serial.hub;
      hub.set('filters', { by: { ...hub.get().filters.by, [id]: [{ id: 'f9', text: 'T1', regex: false, caseSensitive: true, mode: 'show', on: true }] } }, 'filter T1');
    }, LAB);
    await waitFor(page, () => page.isEnabled('[data-testid=serial-save-filtered]').catch(() => false), 3000);
    await page.waitForTimeout(800);
    for (const times of [false, true]) {
      const on = await page.evaluate(() => localStorage.getItem('serial.saveTimes') !== 'off');
      if (on !== times) await menu(page, 'serial-save-times');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), menu(page, 'serial-save-filtered')]);
      const text = readFileSync(await dl.path(), 'utf8');
      const lines = (await storeLines(page, LAB)).filter((l) => l.held && l.text.includes('T1'));
      const c = checkSaved(text, lines, times);
      results.push({ what: `filtered${times ? ' with times' : ''}`, ...c, name: dl.suggestedFilename() });
    }
    record(G, 'Save the terminal: all lines and the filtered view, with and without times, exact against the store', results.every((r) => r.ok),
      results.map((r) => `${r.what}: ${r.why}`).join(' | '));
    await page.evaluate((id) => {
      const hub = window.__serial.hub;
      const by = { ...hub.get().filters.by };
      delete by[id];
      hub.set('filters', { by }, 'no filter');
    }, LAB);

    // 3. A fresh profile: Open session…, the review, Open; saved again, the same file.
    const b = await openArea(browser, base, G, { bundle, init: hide });
    ctxs.push(b.context);
    const pb = b.page;
    const fresh = await hubGet(pb);
    const ready = await openFile(pb, fileA.text, fileA.name);
    const auto = await pb.textContent('[data-testid=serial-review-autostart]').catch(() => '');
    const recName = A.loggers[0].spec.name;
    record(G, 'Open session shows what it holds and which loggers start before anything runs', !!ready && (auto ?? '').includes(recName) && (await hubGet(pb)).loggers.length === 0,
      `"${(auto ?? '').slice(0, 80)}"; loggers before Open: ${(await hubGet(pb)).loggers.length}`);
    const tOpen = Date.now();
    await pb.click('[data-testid=serial-review-ok]');
    await waitFor(pb, async () => (await pb.evaluate(() => window.__serial.sources().length)) >= 2, 20000);
    await pb.waitForTimeout(1000);
    const label = await pb.evaluate(() => window.__serial.hub && document.querySelector('[data-testid=serial-undo]')?.getAttribute('title'));
    const fileB = await saveSessionFile(pb);
    const B = norm(fileB.text);
    const diff = Object.keys(A).filter((k) => !deepEq(A[k], B[k]));
    record(G, 'the session file round-trips: saved, opened in a fresh profile and saved again, deep-equal', diff.length === 0,
      diff.length ? `differ: ${diff.join(', ')}; e.g. ${diff[0]}: ${JSON.stringify(A[diff[0]]).slice(0, 120)} vs ${JSON.stringify(B[diff[0]]).slice(0, 120)}` : `${fileB.text.length} chars equal; opened in ${Date.now() - tOpen} ms with 2 examples`);

    // 4. One undo entry: undo gives the fresh setup back, redo the opened one.
    const opened = await hubGet(pb);
    await pb.click('[data-testid=serial-undo]');
    await pb.waitForTimeout(300);
    const undone = await hubGet(pb);
    const freshParts = { ...fresh, filters: fresh.filters };
    const undoOk = deepEq(undone.loggers, freshParts.loggers) && deepEq(undone.rules, freshParts.rules) && deepEq(undone.view, freshParts.view) && deepEq(undone.tiles, freshParts.tiles) && deepEq(undone.macros, freshParts.macros);
    await pb.click('[data-testid=serial-redo]');
    await pb.waitForTimeout(300);
    const redone = await hubGet(pb);
    record(G, 'Open session is one undo entry (one undo: the setup before; redo: the opened one)', /Open session/.test(label ?? '') && undoOk && deepEq(redone, opened),
      `undo title "${label}"; after undo loggers ${undone.loggers.length}, rules ${undone.rules.list.length}, font ${undone.view.fontSize}; redo equal ${deepEq(redone, opened)}`);

    // 5. A runaway logger regex and a malformed part: the rest opens, both named, the runaway never starts.
    const bad = JSON.parse(fileA.text);
    bad.loggers.push({ spec: { name: 'runaway', format: 'csv', capture: { kind: 'regex', pattern: '^(?<x>(.+)+Z)$' } }, on: true, port: 'device:lab-board', portName: 'Lab board' });
    bad.macros = 7;
    const c = await openArea(browser, base, G, { bundle, init: hide });
    ctxs.push(c.context);
    const pc = c.page;
    const t0 = Date.now();
    const okC = await openFile(pc, JSON.stringify(bad, null, 1), 'bad.serial.json');
    const tried = Date.now() - t0;
    const probs = await pc.$$eval('[data-testid=serial-review-problem]', (els) => els.map((e) => ({ part: e.dataset.part, code: e.dataset.code, text: e.textContent })));
    await shot(pc, 'session-review-bad');
    const cs = [];
    const csAt = [];
    for (const th of ['light', 'dark', 'hc']) {
      // the modal makes the title bar inert: shut it a moment, press the page's own theme button, show it again
      await pc.evaluate(() => document.querySelector('[data-testid=serial-review]').close());
      await pc.click(`[data-testid=serial-theme-${th}]`);
      await pc.evaluate(() => document.querySelector('[data-testid=serial-review]').showModal());
      await pc.waitForTimeout(200);
      const wc = await worstContrast(pc, '[data-testid=serial-review] p, [data-testid=serial-review] li, [data-testid=serial-review] button, [data-testid=serial-review] h2');
      cs.push(wc.worst);
      csAt.push(`${th}: "${String(wc.at).slice(0, 40)}"`);
      if (th !== 'light') await shot(pc, `session-review-${th}`);
    }
    await pc.evaluate(() => document.querySelector('[data-testid=serial-review]').close());
    await pc.click('[data-testid=serial-theme-light]');
    await pc.evaluate(() => document.querySelector('[data-testid=serial-review]').showModal());
    await pc.setViewportSize({ width: 390, height: 800 });
    await pc.waitForTimeout(200);
    const box = await pc.locator('[data-testid=serial-review]').boundingBox();
    const sw = await pc.evaluate(() => document.documentElement.scrollWidth);
    await shot(pc, 'session-review-390');
    await pc.setViewportSize({ width: 1440, height: 900 });
    await pc.click('[data-testid=serial-review-ok]');
    await waitFor(pc, async () => (await hubGet(pc)).loggers.length > 0, 5000);
    await pc.waitForTimeout(1500);
    const lc = await hubGet(pc);
    const placed = await pc.evaluate(() => window.__serialLoggers.placed().map((p) => p.id));
    const runawayIn = lc.loggers.some((e) => e.spec.name === 'runaway');
    const named = probs.some((p) => p.part === 'loggers' && p.code === 'regex' && /runaway/.test(p.text)) && probs.some((p) => p.part === 'macros' && p.code === 'shape');
    record(G, 'a file with a runaway logger regex and a malformed part opens the rest, names both, and the runaway never starts',
      !!okC && named && !runawayIn && lc.loggers.length === A.loggers.length && lc.rules.list.length === A.colours.length,
      `trial ${tried} ms; named: ${probs.map((p) => `${p.part}/${p.code}`).join(', ')}; loggers ${lc.loggers.map((e) => e.spec.name).join(',')} (placed ${placed.length}); rules ${lc.rules.list.length}/${A.colours.length}`);
    record(G, 'the review\'s contrast in Light, Dark and High Contrast (≥ 4.5) and at 390 px', cs.every((x) => x >= 4.5) && !!box && box.width <= 390 && sw <= 390,
      `${cs.map((x) => x.toFixed(2)).join(', ')} (worst ${csAt.join('; ')}); at 390 px the dialog ${box ? Math.round(box.width) : '?'} px wide, page scroll width ${sw}`);
  } finally {
    for (const cx of ctxs) await cx.close().catch(() => undefined);
  }
}
