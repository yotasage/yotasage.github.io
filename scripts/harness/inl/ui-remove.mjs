// Step W5a of docs/inl-dnl/milestones-5.md (R26, D59, D60), area `remove` of npm run ui: the left panel's tabs
// Data · Traces and the remove of a log or a file. On the example pair (accepted, the headline comparing with log B) at
// 1440×900 in Dark:
// - the tabs: a tab list of two in the right panel's tab look, Data chosen; ← → Home End move the choice and the focus;
//   Traces shows its line of words and hides Data; a click gives Data back;
// - remove log B by its trash button, by "Remove log" in its ⋯ menu and by Delete on its focused name; remove the file
//   A's second part by "Remove file" in its menu and by Delete on its focused ⋯: each one undo entry ("remove log B",
//   "remove file …"), the status line naming what went and Ctrl+Z, the pair gone, the headline's reference left out;
//   each route gives the same page as the others (logs, pair, rail, headline, chart compared); Undo gives back the
//   page as before (the same values in the rail, the headline with its reference, the chart, the pair), Redo the
//   removed one again; the focus goes to the next log's name;
// - a session file saved after a remove, opened in a fresh browser over the example, reads back the same page;
// - removing both logs gives the start view; Undo twice gives the page back as before;
// - NB at 390×844: the tabs in the Data sheet's head, the trash button's Norwegian name, the remove and its Norwegian
//   status words, no sideways overflow;
// - shots out/w5a-remove-1440.png and out/w5a-data-390.png (Dark, at most 1000 px wide).
// W5c (D60, BL470): the focus after each kind of remove: a log's (trash, menu, Delete) on the next log's name, else the
// one before; a file's (menu, Delete) on the ⋯ of the log's next file, else the one before; the last log's on the Data
// tab's Open files (also on a phone with the Data sheet open). With nothing open the Data tab holds Open files, Paste
// and Example (the phone's pair is opened by the Data sheet's Example) and the recent logs; Paste opens a focused text
// box and reads the text as `pasted-1.csv`; shots out/w5c-empty-1440.png and out/w5c-empty-390.png.
// W5d (D60, BL472): with nothing open the recent logs are on the page once, in the Data tab while it is on screen, else in
// the start area (1440 with the panel open and closed, 1024 overlaying, 390 with the sheet open and closed); the example
// opened again after every log was removed (by the start area at 1440, by the Data sheet at 390) gives two logs of two
// files named next to the removed ones, with the first opening's numbers; shots out/w5d-empty-1440.png (the panel open)
// and out/w5d-empty-390.png (the sheet closed).
import { example, smallShot } from './ui-traceinsp.mjs';
import { grab } from './ui-exports.mjs';
import { openCz, closePops } from './ui-headedit.mjs';
import { showLogs, pickChoice, choiceOptions } from './ui-insp.mjs';

const LOG = '[data-testid=inl-log]';
const idle = (page, ms = 60000) =>
  page.waitForFunction(() => {
    const s = document.querySelector('[data-testid=inl-summary]');
    return !s || s.dataset.busy === 'false';
  }, null, { timeout: ms, polling: 100 }).then(() => true, () => false);

/** What the page shows: the logs with their files, the pair, the rail, the headline, the chart, Undo and the note. */
const snap = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const logs = [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => `${l.dataset.name}:${[...l.querySelectorAll('[data-testid=inl-part]')].map((p) => p.dataset.part).join('+')}`).join(' ');
    const pair = q('[data-testid=inl-pair]');
    const head = q('[data-testid=inl-headline]');
    const chart = q('[data-testid=inl-chart]');
    return {
      logs,
      pair: pair ? `${pair.dataset.state}|${pair.textContent}` : null,
      rail: q('[data-testid=inl-summary]')?.textContent ?? null,
      head: head ? `${head.dataset.source}|${head.dataset.reference ?? ''}|${head.textContent}` : null,
      ref: head?.dataset.reference ?? null,
      chart: chart ? `${chart.dataset.kind}|${chart.dataset.source}` : null,
      start: !!q('[data-testid=inl-start-example]'),
      undo: q('[data-testid=inl-undo]')?.getAttribute('aria-label') ?? '',
      note: q('[data-testid=inl-remove-note]')?.textContent ?? '',
    };
  });
const KEYS = ['logs', 'pair', 'rail', 'head', 'chart', 'start'];
/** The keys of the page that differ between two snaps (empty when the same). */
const diff = (a, b) => KEYS.filter((k) => a?.[k] !== b?.[k]);
const show = (a, b) => diff(a, b).map((k) => `${k}: ${String(a?.[k]).slice(0, 90)} → ${String(b?.[k]).slice(0, 90)}`).join(' | ');

/** W5c: the Data tab with nothing open: its buttons, the recent logs and the heading ids on the page. */
const dataTab = (page) =>
  page.evaluate(() => {
    const panel = document.querySelector('#inl-left-panel-data');
    const seen = (sel) => {
      const e = panel?.querySelector(sel);
      return !!e && e.getClientRects().length > 0 && !e.disabled;
    };
    return {
      open: seen('[data-testid=inl-logs-open]'),
      paste: seen('[data-testid=inl-data-paste]'),
      example: seen('[data-testid=inl-data-example]'),
      recent: panel?.querySelectorAll('[data-testid=inl-data-mem-item]').length ?? 0,
      startRecent: document.querySelectorAll('[data-testid=inl-start] [data-testid=inl-mem-item]').length,
      heads: document.querySelectorAll('#inl-mem-head').length,
      tabHeads: document.querySelectorAll('#inl-data-mem-head').length,
    };
  });

/** W5d: the copies of the recent logs on the page (heading ids in the Data tab and the start area) and their entries. */
const copies = (page) =>
  page.evaluate(() => ({
    data: document.querySelectorAll('#inl-data-mem-head').length,
    start: document.querySelectorAll('#inl-mem-head').length,
    items: document.querySelectorAll('[data-testid=inl-data-mem-item], [data-testid=inl-mem-item]').length,
  }));
const once = (c, where) => c.data + c.start === 1 && c[where] === 1;
/** W5d: each log's name, number of files and the numbers of its rail entry (its name left out). */
const logNums = (page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-log]')].map((l) => {
    const name = l.dataset.name ?? '';
    const sum = [...document.querySelectorAll('[data-testid=inl-summary-log]')].find((e) => e.dataset.name === name);
    const nums = (sum?.textContent ?? '').replace(name, '').match(/[-−]?\d+(?:[.,]\d+)?/g)?.join(',') ?? '';
    return { name, files: l.querySelectorAll('[data-testid=inl-part]').length, nums };
  }));

/** Waits until the page's snap fulfils `pred` and the analysis has settled; the snap (or the last one). */
async function settle(page, pred, ms = 30000) {
  const t0 = Date.now();
  let s = null;
  while (Date.now() - t0 < ms) {
    s = await snap(page);
    if (pred(s)) {
      await idle(page);
      await page.waitForTimeout(400);
      const s2 = await snap(page);
      if (pred(s2)) return s2;
    }
    await page.waitForTimeout(150);
  }
  return s;
}
const nLogs = (s) => (s.logs ? s.logs.split(' ').length : 0);
const focusName = (page) => page.evaluate(() => {
  const a = document.activeElement;
  if (a?.dataset?.testid === 'inl-part-menu') return `part:${a.closest('[data-testid=inl-part]')?.dataset.part ?? '?'}`;
  return a?.dataset?.testid === 'inl-log-name' ? a.closest('[data-testid=inl-log]')?.dataset.name ?? null : a?.dataset?.testid ?? a?.tagName ?? null;
});

async function undoTo(page, want) {
  await page.click('[data-testid=inl-undo]');
  return settle(page, (s) => diff(s, want).length === 0);
}
async function redoTo(page, want) {
  await page.click('[data-testid=inl-redo]');
  return settle(page, (s) => diff(s, want).length === 0);
}

export async function areaRemove(browser, base, h) {
  console.log('\n=== area remove: W5a (D59, D60), the Data tab and the remove of a log or a file');
  const { ok, openPage, OUT, join } = h;
  const o = await openPage(browser, base);
  const page = o.page;
  await page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.dsTheme === 'dark', null, { timeout: 10000 });
  await example(h, page);

  // The tabs.
  const tabs = await page.evaluate(() => {
    const l = document.querySelector('[data-testid=inl-left] [role=tablist]');
    const ts = [...(l?.querySelectorAll('[role=tab]') ?? [])];
    const r = document.querySelector('[data-testid=inl-right-tabs] [role=tab]');
    const cs = (e) => e && getComputedStyle(e);
    return {
      ids: ts.map((t) => t.dataset.testid).join(','),
      sel: ts.map((t) => t.getAttribute('aria-selected')).join(','),
      ctrl: ts.map((t) => t.getAttribute('aria-controls')).join(','),
      tab: ts.map((t) => t.tabIndex).join(','),
      look: ts[0] && r ? cs(ts[0]).fontSize === cs(r).fontSize && cs(ts[0]).fontWeight === cs(r).fontWeight && ts[0].className === r.className : false,
      data: !!document.querySelector('#inl-left-panel-data:not([hidden]) [data-testid=inl-logs]'),
    };
  });
  ok(tabs.ids === 'inl-left-tab-data,inl-left-tab-traces' && tabs.sel === 'true,false' && tabs.ctrl === 'inl-left-panel-data,inl-left-panel-traces' && tabs.tab === '0,-1' && tabs.look && tabs.data,
    'W5a: the left panel has the tabs Data · Traces (WAI-ARIA, roving tabindex) in the right panel\'s tab look, Data chosen and holding the logs', JSON.stringify(tabs));
  await page.focus('[data-testid=inl-left-tab-data]');
  await page.keyboard.press('ArrowRight');
  // W5b: the tab's rows are the part `traces`, maybe still loading.
  await page.waitForSelector('#inl-left-panel-traces:not([hidden]) :is([data-testid=inl-traces-list], [data-testid=inl-traces-none])', { timeout: 8000 }).catch(() => {});
  const tr = await page.evaluate(() => ({
    sel: document.querySelector('[data-testid=inl-left-tab-traces]')?.getAttribute('aria-selected'),
    focus: document.activeElement?.dataset?.testid,
    words: document.querySelector('#inl-left-panel-traces:not([hidden])')?.textContent?.trim() ?? '',
    dataHidden: document.querySelector('#inl-left-panel-data')?.hidden,
  }));
  await page.keyboard.press('Home');
  const home = await page.evaluate(() => document.activeElement?.dataset?.testid);
  await page.keyboard.press('End');
  await page.click('[data-testid=inl-left-tab-data]');
  const back = await page.evaluate(() => document.querySelector('[data-testid=inl-left-tab-data]')?.getAttribute('aria-selected') === 'true' && !!document.querySelector('#inl-left-panel-data:not([hidden]) [data-testid=inl-log]'));
  ok(tr.sel === 'true' && tr.focus === 'inl-left-tab-traces' && tr.words.length > 20 && tr.dataHidden === true && home === 'inl-left-tab-data' && back,
    'W5a: → chooses Traces with the focus (its line of words, Data hidden), Home goes back, a click on Data shows the logs again', JSON.stringify({ ...tr, home, back }));

  // The headline compares with log B.
  const ids = await page.locator(LOG).evaluateAll((els) => els.map((e) => e.dataset.logId));
  const names = await page.locator(LOG).evaluateAll((els) => els.map((e) => e.dataset.name));
  const [idA, idB] = ids;
  const [nameA, nameB] = names;
  await openCz(page);
  const refOk = (await choiceOptions(page, 'inl-head-ref')).some((o) => o.value === idB);
  if (refOk) await pickChoice(page, 'inl-head-ref', idB);
  await closePops(page);
  const s0 = await settle(page, (s) => s.ref === idB && nLogs(s) === 2 && /accepted/.test(s.pair ?? ''), 15000);
  ok(!!s0 && s0.ref === idB && nLogs(s0) === 2 && !!s0.rail && !!s0.chart, 'W5a: the example pair accepted, the headline comparing with log B (the page before every remove)', JSON.stringify({ ref: s0?.ref, pair: s0?.pair?.slice(0, 40), logs: s0?.logs }));

  const nums0 = await logNums(page);
  const logB = `${LOG}[data-log-id="${idB}"]`;
  const logA = `${LOG}[data-log-id="${idA}"]`;
  // Remove log B by its trash button.
  await page.click(`${logB} [data-testid=inl-log-remove]`);
  const s1 = await settle(page, (s) => nLogs(s) === 1);
  const focus1 = await focusName(page);
  ok(!!s1 && s1.logs.startsWith(`${nameA}:`) && s1.ref === null && !/accepted/.test(s1.pair ?? '') && !!s1.rail && s1.undo.includes(`remove log ${nameB}`) && s1.note.includes(nameB) && s1.note.includes('Ctrl+Z') && focus1 === nameA,
    'W5a: the trash button removes log B in one undo entry ("remove log B"), the pair and the headline\'s reference left out, the status line names B and Ctrl+Z, the focus on A\'s name',
    JSON.stringify({ logs: s1?.logs, ref: s1?.ref, pair: s1?.pair?.slice(0, 40), undo: s1?.undo, note: s1?.note, focus1 }));
  const u1 = await undoTo(page, s0);
  ok(diff(u1, s0).length === 0 && u1.note === '', 'W5a: Undo gives back log B, the pair, the rail\'s values, the headline with its reference and the chart as before; the note goes', show(s0, u1));
  const r1 = await redoTo(page, s1);
  ok(diff(r1, s1).length === 0 && r1.note.includes(nameB), 'W5a: Redo removes log B again (the same page, the note back)', show(s1, r1));
  await page.screenshot({ path: join(OUT, 'w5a-remove-1440-full.png') });
  await smallShot(browser, page, join(OUT, 'w5a-remove-1440.png'));
  await undoTo(page, s0);

  // The session file after a remove.
  await page.click(`${logB} [data-testid=inl-log-remove]`);
  await settle(page, (s) => diff(s, s1).length === 0);
  const ses = await grab(page, '[data-testid=inl-menu-session-save]');
  const json = JSON.parse(ses.bytes.toString('utf8').replace(/^﻿/, ''));
  ok(json.edit?.edits?.some((e) => e.kind === 'remove'), 'W5a: the session file holds the remove edit', JSON.stringify(json.edit?.edits ?? null).slice(0, 200));
  const b = await openPage(browser, base);
  await b.page.evaluate(() => localStorage.setItem('site.theme', 'dark'));
  await b.page.reload({ waitUntil: 'load' });
  await example(h, b.page, false);
  await b.page.setInputFiles('[data-testid=inl-session-input]', { name: ses.name, mimeType: 'application/json', buffer: ses.bytes });
  const sb = await settle(b.page, (s) => diff(s, s1).length === 0, 30000);
  ok(diff(sb, s1).length === 0, 'W5a: a session file saved after a remove reads back the same page in a fresh browser (logs, pair, rail, headline, chart)', show(s1, sb));
  ok(b.rec.errors.length === 0, 'W5a: no page error in the fresh browser', b.rec.errors.slice(0, 3).join(' '));
  await b.context.close();
  await undoTo(page, s0);

  // "Remove log" in B's ⋯ menu.
  await page.click(`${logB} [data-testid=inl-log-menu]`);
  await page.click('[data-testid=inl-log-remove-menu]');
  const m1 = await settle(page, (s) => nLogs(s) === 1);
  const focusM = await focusName(page);
  ok(diff(m1, s1).length === 0 && m1.undo.includes(`remove log ${nameB}`) && focusM === nameA, '"Remove log" in the ⋯ menu: the same page as the trash button, one undo entry, the focus on the row before (A\'s name; B was the last row)', `${show(s1, m1)} focus ${focusM}`);
  const mu = await undoTo(page, s0);
  ok(diff(mu, s0).length === 0, '"Remove log": Undo gives the page back as before', show(s0, mu));
  ok(diff(await redoTo(page, s1), s1).length === 0, '"Remove log": Redo removes it again');
  await undoTo(page, s0);

  // W5c: A (the first log) removed by its trash button: the focus on the next row, B's name.
  await page.click(`${logA} [data-testid=inl-log-remove]`);
  await settle(page, (s) => nLogs(s) === 1 && s.logs.startsWith(`${nameB}:`));
  const focusA = await focusName(page);
  ok(focusA === nameB, 'W5c: the trash button on the first log: the focus on the next row (B\'s name)', String(focusA));
  ok(diff(await undoTo(page, s0), s0).length === 0, 'W5c: the first log removed: Undo gives the page back as before');

  // Delete on B's focused name.
  await page.focus(`${logB} [data-testid=inl-log-name]`);
  await page.keyboard.press('Delete');
  const d1 = await settle(page, (s) => nLogs(s) === 1);
  const focusD = await focusName(page);
  ok(diff(d1, s1).length === 0 && d1.undo.includes(`remove log ${nameB}`) && focusD === nameA, 'Delete on a focused log row: the same page as the trash button, one undo entry, the focus on the next row', `${show(s1, d1)} focus ${focusD}`);
  ok(diff(await undoTo(page, s0), s0).length === 0, 'Delete on a log: Undo gives the page back as before');
  ok(diff(await redoTo(page, s1), s1).length === 0, 'Delete on a log: Redo removes it again');
  await undoTo(page, s0);

  // "Remove file" in the menu of A's second file.
  const fileA1 = await page.locator(`${logA} [data-testid=inl-part]`).nth(0).getAttribute('data-part');
  const fileA2 = await page.locator(`${logA} [data-testid=inl-part]`).nth(1).getAttribute('data-part');
  await page.locator(`${logA} [data-testid=inl-part] [data-testid=inl-part-menu]`).nth(1).click();
  await page.click('[data-testid=inl-part-remove]');
  const f1 = await settle(page, (s) => s.logs.split(' ')[0]?.split('+').length === 1);
  const focusF = await focusName(page);
  ok(!!f1 && nLogs(f1) === 2 && !f1.logs.includes(fileA2) && f1.undo.includes(`remove file ${fileA2}`) && f1.note.includes(fileA2) && f1.note.includes('Ctrl+Z') && !!f1.rail && f1.rail !== s0.rail && focusF === `part:${fileA1}`,
    '"Remove file": A\'s second file goes in one undo entry ("remove file …"), the rail recomputed without it, the status line names it and Ctrl+Z, the focus on the row before (the ⋯ of A\'s first file; W5c)',
    JSON.stringify({ logs: f1?.logs, undo: f1?.undo, note: f1?.note, focusF }));
  ok(diff(await undoTo(page, s0), s0).length === 0, '"Remove file": Undo gives the file and the page back as before');
  ok(diff(await redoTo(page, f1), f1).length === 0, '"Remove file": Redo removes it again');
  await undoTo(page, s0);

  // Delete on the focused ⋯ of A's second file.
  await page.locator(`${logA} [data-testid=inl-part] [data-testid=inl-part-menu]`).nth(1).focus();
  await page.keyboard.press('Delete');
  const f2 = await settle(page, (s) => s.logs.split(' ')[0]?.split('+').length === 1);
  const focusF2 = await focusName(page);
  ok(diff(f2, f1).length === 0 && f2.undo.includes(`remove file ${fileA2}`) && focusF2 === `part:${fileA1}`, 'Delete on a focused file row: the same page as "Remove file", one undo entry, the focus on the ⋯ of the file before (W5c)', `${show(f1, f2)} focus ${focusF2}`);
  ok(diff(await undoTo(page, s0), s0).length === 0, 'Delete on a file: Undo gives the page back as before');
  ok(diff(await redoTo(page, f1), f1).length === 0, 'Delete on a file: Redo removes it again');
  await undoTo(page, s0);

  // W5c: Delete on the ⋯ of A's first file: the focus on the next row (the ⋯ of the file after it).
  await page.locator(`${logA} [data-testid=inl-part] [data-testid=inl-part-menu]`).nth(0).focus();
  await page.keyboard.press('Delete');
  await settle(page, (s) => !s.logs.includes(fileA1));
  const focusF3 = await focusName(page);
  ok(focusF3 === `part:${fileA2}`, 'W5c: Delete on the first file of a log: the focus on the ⋯ of the next file', String(focusF3));
  ok(diff(await undoTo(page, s0), s0).length === 0, 'W5c: the first file removed: Undo gives the page back as before');

  // The last log: the start view.
  await page.click(`${logB} [data-testid=inl-log-remove]`);
  await settle(page, (s) => nLogs(s) === 1);
  await page.click(`${logA} [data-testid=inl-log-remove]`);
  const e1 = await settle(page, (s) => s.start && nLogs(s) === 0);
  ok(!!e1 && e1.start && nLogs(e1) === 0 && e1.undo.includes(`remove log ${nameA}`) && e1.note.includes(nameA), 'W5a: removing the last log gives the start view, Undo still ready ("remove log A")', JSON.stringify({ start: e1?.start, logs: e1?.logs, undo: e1?.undo, note: e1?.note }));
  const focusE = await focusName(page);
  ok(focusE === 'inl-logs-open', 'W5c: after the last log\'s remove the focus is on the Data tab\'s Open files', String(focusE));
  const dt = await dataTab(page);
  ok(dt.open && dt.paste && dt.example && dt.heads === 0 && dt.startRecent === 0 && dt.recent > 0 && dt.tabHeads === 1,
    'W5c, W5d: with nothing open the Data tab holds Open files, Paste and Example, and the recent logs, which the start area then leaves out (one copy)', JSON.stringify(dt));
  await page.mouse.move(0, 0);
  await page.screenshot({ path: join(OUT, 'w5c-empty-1440-full.png') });
  await smallShot(browser, page, join(OUT, 'w5c-empty-1440.png'));
  await page.click('[data-testid=inl-undo]');
  const e2 = await settle(page, (s) => nLogs(s) === 1 && !s.start);
  ok(!!e2 && e2.logs.startsWith(`${nameA}:`) && !e2.start, 'the start view: Undo brings log A and the studio back', JSON.stringify({ logs: e2?.logs, start: e2?.start }));
  const e3 = await undoTo(page, s0);
  ok(diff(e3, s0).length === 0, 'the start view: a second Undo gives the page back as before (both logs, the pair, the reference)', show(s0, e3));
  // W5c: the menu's remove of the last log also puts the focus on Open files.
  await page.click(`${logB} [data-testid=inl-log-remove]`);
  await settle(page, (s) => nLogs(s) === 1);
  await page.click(`${logA} [data-testid=inl-log-menu]`);
  await page.click('[data-testid=inl-log-remove-menu]');
  await settle(page, (s) => s.start && nLogs(s) === 0);
  const focusEm = await focusName(page);
  ok(focusEm === 'inl-logs-open', 'W5c: "Remove log" in the menu of the last log: the focus on Open files', String(focusEm));
  await undoTo(page, s1);
  await undoTo(page, s0);
  // W5c: Paste in the Data tab: a focused text box, the text read as pasted-1.csv (a log, or a file that could not be read).
  await page.click('[data-testid=inl-data-paste]');
  const pf = await page.evaluate(() => ({ focus: document.activeElement?.dataset?.testid ?? null, exp: document.querySelector('[data-testid=inl-data-paste]')?.getAttribute('aria-expanded') }));
  await page.fill('[data-testid=inl-data-paste-text]', 'Reading\n1.000\n1.001\n1.002\n');
  await page.click('[data-testid=inl-left-panel-data] form button[type=submit]');
  const pasted = await page.waitForFunction(() => /pasted-1\.csv/.test(document.querySelector('#inl-left-panel-data')?.textContent ?? '') || null, null, { timeout: 20000 }).then(() => true, () => false);
  const closed = await page.locator('[data-testid=inl-data-paste-text]').count();
  ok(pf.focus === 'inl-data-paste-text' && pf.exp === 'true' && pasted && closed === 0, 'W5c: Paste in the Data tab opens a focused text box; Open reads the text as pasted-1.csv, as the start area\'s Paste', JSON.stringify({ ...pf, pasted, closed }));

  // W5d (D60): every log removed again: the recent logs once on the page, in the Data tab while it is on screen, else
  // in the start area, at 1440 (docked) and 1024 (overlaying); then the example again from the start area (BL472).
  for (let i = 0; i < 6 && (await page.locator(LOG).count()); i++) {
    await page.locator(`${LOG} [data-testid=inl-log-remove]`).first().click();
    await page.waitForTimeout(250);
  }
  await settle(page, (s) => s.start && nLogs(s) === 0);
  const shownAt = () => page.evaluate(() => !!document.querySelector('[data-testid=inl-left][data-shown]'));
  const tog = async () => {
    await page.click('[data-testid=inl-toggle-left]');
    await page.waitForTimeout(350);
    return { ...(await copies(page)), shown: await shownAt() };
  };
  const c1 = { ...(await copies(page)), shown: await shownAt() };
  await page.mouse.move(0, 0);
  await smallShot(browser, page, join(OUT, 'w5d-empty-1440.png'));
  const c2 = await tog();
  const c3 = await tog();
  ok(c1.items > 0 && c1.shown && once(c1, 'data') && once(c2, 'start') && once(c3, 'data'), 'W5d: 1440, nothing open: the recent logs once, in the Data tab with the panel open, in the start area with it closed, back in the tab when it opens', JSON.stringify({ c1, c2, c3 }));
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.waitForTimeout(500);
  const v1 = { ...(await copies(page)), shown: await shownAt() };
  const v2 = await tog();
  const v3 = await tog();
  ok([v1, v2, v3].every((d) => once(d, d.shown ? 'data' : 'start')) && v1.shown !== v2.shown && v2.shown !== v3.shown, 'W5d: 1024, nothing open: the recent logs once, in the overlaying Data tab while it is open, else in the start area', JSON.stringify({ v1, v2, v3 }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  if (!(await shownAt())) await tog();
  await page.click('[data-testid=inl-start-example]');
  await settle(page, (s) => nLogs(s) === 2 && !s.start);
  if (await page.locator('[data-testid=inl-pair-accept]').count()) await page.click('[data-testid=inl-pair-accept]');
  await h.waitSummary(page, { logs: 2, pair: true, chip: false });
  await idle(page);
  const nums1 = await logNums(page);
  const again = nums1.map((x) => `${x.name}:${x.files}`).join(' ');
  const same = nums1.length === 2 && nums1.every((x, i) => !!x.nums && x.nums === nums0[i]?.nums);
  ok(again === `${nameA} (2):2 ${nameB} (2):2` && same, 'W5d (BL472): the example opened again from the start area after every log was removed gives two logs of two files, named next to the removed ones, with the numbers of the first opening', JSON.stringify({ again, nums0, nums1 }));
  ok(o.rec.errors.length === 0, 'W5a: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();

  // NB at 390 in the Data sheet.
  const p = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p.page.evaluate(() => {
    localStorage.setItem('site.theme', 'dark');
    localStorage.setItem('site.lang', 'nb');
  });
  await p.page.reload({ waitUntil: 'load' });
  // W5c: the example opened by the Data sheet's Example (nothing open yet); the pair is accepted in the Data sheet
  // (its button is not on screen while the sheet is closed).
  await showLogs(p.page);
  await p.page.click('[data-testid=inl-data-example]');
  const px = await h.waitSummary(p.page, { logs: 2, chip: false });
  ok(px !== null && (await p.page.locator(LOG).count()) === 2, 'W5c: NB at 390: Example in the Data sheet opens the example pair, as the start area does', String(px));
  if (await p.page.locator('[data-testid=inl-pair-accept]').count()) {
    await p.page.click('[data-testid=inl-pair-accept]');
    await h.waitSummary(p.page, { pair: true, chip: false });
  }
  await p.page.waitForSelector('[data-testid=inl-left] [data-testid=inl-log-remove]', { state: 'visible', timeout: 8000 }).catch(() => {});
  const ph = await p.page.evaluate(() => {
    const t = document.querySelector('[data-testid=inl-left] [role=tablist]');
    const b = document.querySelector('[data-testid=inl-log-remove]');
    const r = b?.getBoundingClientRect();
    return {
      inHead: !!document.querySelector('[data-testid=inl-left] > div:first-child > [data-testid=inl-left-tabs]') && !!document.querySelector('[data-testid=inl-left] > div:first-child > button[aria-label]'),
      tabs: [...(t?.querySelectorAll('[role=tab]') ?? [])].map((e) => e.textContent).join(','),
      label: b?.getAttribute('aria-label') ?? '',
      inView: !!r && r.right <= window.innerWidth && r.left >= 0,
      sw: document.documentElement.scrollWidth,
      w: window.innerWidth,
    };
  });
  ok(ph.inHead && ph.tabs === 'Data,Spor' && ph.label.startsWith('Fjern loggen') && ph.inView && ph.sw <= ph.w, 'W5a: NB at 390: the tabs Data · Spor in the Data sheet\'s head, the trash button "Fjern loggen …" in view, no sideways overflow', JSON.stringify(ph));
  await smallShot(browser, p.page, join(OUT, 'w5a-data-390.png'), 390);
  await p.page.locator('[data-testid=inl-log-remove]').last().click();
  const pn = await settle(p.page, (s) => nLogs(s) === 1);
  ok(!!pn && /Fjernet loggen/.test(pn.note) && pn.undo.includes('fjern loggen'), 'W5a: NB at 390: the remove with its Norwegian undo entry and status words', JSON.stringify({ note: pn?.note, undo: pn?.undo }));
  const sw = await p.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok(sw, 'W5a: NB at 390: no sideways overflow after the remove');
  // W5c: the last log removed in the open Data sheet: the focus on Open files, Paste and Example beside it.
  await p.page.locator('[data-testid=inl-log-remove]').last().click();
  const pe = await settle(p.page, (s) => s.start && nLogs(s) === 0);
  await p.page.waitForTimeout(300);
  const pfoc = await focusName(p.page);
  const pdt = await dataTab(p.page);
  const psw = await p.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok(!!pe?.start && pfoc === 'inl-logs-open' && pdt.open && pdt.paste && pdt.example && psw, 'W5c: NB at 390: the last log removed in the Data sheet: the focus on Open files, Paste and Example beside it, no sideways overflow', JSON.stringify({ pfoc, ...pdt, psw }));
  await smallShot(browser, p.page, join(OUT, 'w5c-empty-390.png'), 390);
  // W5d (D60): the recent logs once at 390: in the open Data sheet, in the start area when it closes, back when it opens;
  // then the example again by the Data sheet's Example (BL472).
  const pc = async (click) => {
    if (click) {
      // The bottom bar's Data button (an open sheet covers it, so clicked in the page as showLogs does).
      await p.page.evaluate(() => document.querySelector('[data-testid=inl-sheet-left]').click());
      await p.page.waitForTimeout(450);
    }
    return { ...(await copies(p.page)), shown: await p.page.evaluate(() => !!document.querySelector('[data-testid=inl-left][data-shown]')) };
  };
  const q1 = await pc(false);
  const q2 = await pc(true);
  await p.page.mouse.move(0, 0);
  await smallShot(browser, p.page, join(OUT, 'w5d-empty-390.png'), 390);
  const q3 = await pc(true);
  const one = (q) => (q.items === 0 ? q.data + q.start === 0 : once(q, q.shown ? 'data' : 'start'));
  ok(q1.shown && !q2.shown && q3.shown && [q1, q2, q3].every(one), 'W5d: NB at 390, nothing open: the recent logs once, in the open Data sheet, in the start area while it is closed', JSON.stringify({ q1, q2, q3 }));
  await p.page.click('[data-testid=inl-data-example]');
  await settle(p.page, (s) => nLogs(s) === 2 && !s.start);
  await idle(p.page);
  const pa = await logNums(p.page);
  const pag = pa.map((x) => `${x.files}`).join(' ');
  ok(pa.length === 2 && pag === '2 2' && pa.every((x) => / \(2\)$/.test(x.name)), 'W5d (BL472): NB at 390: the example opened again by the Data sheet\'s Example after every log was removed gives two logs of two files', JSON.stringify(pa));
  ok(p.rec.errors.length === 0, 'W5a: NB at 390: no page error', p.rec.errors.slice(0, 3).join(' '));
  await p.context.close();
}
