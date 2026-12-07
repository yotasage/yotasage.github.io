// npm run ui, areas "daymarks" and "daymarksnb" (O4b): day marks on a clock axis, the X limits typed as clock time,
// and the ways out of the plotter's automatic choices (ux.md §1 "No forced modes"), with two synthetic R&S HMC8012
// logs (fixtures/hmclog.mjs) at the owner's A0 and B0 start times running over the midnights of 12-06 and 12-07 at
// 10 s a row, with Overrange and Clipped flags so they open in the digital layout as the owner's do.
// - Day marks: "Sun 2026-12-06" and "Mon 2026-12-07" in the digital layout (the overlay canvas's `data-daymarks`, the
//   scene's own rule) and in the SVG export; Inspector › Axes › Day marks off and one undo; Seconds from start → none.
// - The X min field with Clock time: "2026-12-06 00:00:00" starts the view there, a text it cannot read shows a message
//   and changes nothing, "+3600" is seconds from the origin, "00:00" the first day in view.
// - The layout chip: Digital lanes → One plot (a line plot) and one undo; "Show the digital channels" off and undo;
//   B0 added after One plot stays a line plot; the palette's "Layout: Stacked lanes" and "X axis: Logarithmic".
// - The owner's own A0.CSV and B0.CSV (exact paths; SKIP when missing): marks at 2026-12-06 and 2026-12-07.
// "daymarksnb": the marks, the chip, its menu and the palette in Norwegian.

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hmcLogCase } from './fixtures/hmclog.mjs';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, section, skip } from './lib.mjs';
import { CANVAS, closeArea, openArea, openFiles, readState, settle, showFigure, waitFor, whenIdle } from './ui-lib.mjs';

const at = (h, m, s, ms) => ((h * 60 + m) * 60 + s) * 1000 + ms;
const DCV = [{ name: 'DCV', unit: 'V', digits: 6, scale: 0.03 }];
const A0 = hmcLogCase({ name: 'A0.CSV', kind: 'dmm', model: 'HMC8012', owner: true, columns: DCV, rows: 15000, start: at(14, 59, 32, 997), stepMs: 10000, date: [2026, 12, 5], flagEvery: 4999, clipEvery: 7001, seed: 7 });
const B0 = hmcLogCase({ name: 'B0.CSV', kind: 'dmm', model: 'HMC8012', owner: true, columns: DCV, rows: 12000, start: at(23, 18, 38, 997), stepMs: 10000, date: [2026, 12, 5], flagEvery: 4999, clipEvery: 7001, seed: 8 });
const C0 = hmcLogCase({ name: 'C0.CSV', kind: 'dmm', model: 'HMC8012', owner: true, columns: DCV, rows: 2000, start: at(20, 0, 0, 0), stepMs: 10000, date: [2026, 12, 5], flagEvery: 499, clipEvery: 701, seed: 9 });
const payload = (c) => ({ name: c.name, mimeType: 'text/csv', buffer: Buffer.from(c.text, 'latin1') });
const LOGS = [payload(A0), payload(B0)];
const ORIGIN = A0.want.timeOrigin;
const MID6 = new Date(2026, 11, 6).getTime() / 1000;

const W = {
  en: { marks: ['Sun 2026-12-06', 'Mon 2026-12-07'], digital: 'Digital lanes', single: 'One plot', menu: [/Digital lanes/, /Stacked lanes/, /One plot/, /Show the digital channels/], cmd: 'Layout: Stacked', cmdRe: /Layout: Stacked lanes/ },
  nb: { marks: ['søn. 2026-12-06', 'man. 2026-12-07'], digital: 'Digitale baner', single: 'Ett plott', menu: [/Digitale baner/, /Stablede baner/, /Ett plott/, /Vis de digitale kanalene/], cmd: 'Oppsett: Stablede', cmdRe: /Oppsett: Stablede baner/ },
};

const marks = async (page) => ((await page.locator(CANVAS).getAttribute('data-daymarks').catch(() => '')) ?? '').split('|').filter(Boolean);
const domainsX = (page) => page.evaluate(() => window.__plotter?.domains()?.x ?? null);
const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
async function marksWhen(page, pred, ms = 6000) {
  let last = [];
  await waitFor(page, async () => { await whenIdle(page); last = await marks(page); return pred(last); }, ms, 100);
  return last;
}
async function undo(page, pred) {
  await blur(page);
  await page.keyboard.press('Control+z');
  return settle(page, null, pred, 3000);
}
async function svgText(page, dir, tag) {
  const modal = page.locator('[data-testid=plotter-export-modal]');
  await page.click('[data-testid=plotter-open-export]');
  await modal.waitFor({ timeout: 5000 });
  await page.click('[data-testid=export-fmt-svg]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-testid=export-download-btn]')]);
  const file = join(dir, `${tag}.svg`);
  await dl.saveAs(file);
  if (await modal.isVisible()) await modal.locator('button[aria-label]').first().click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  return [...readFileSync(file, 'utf8').matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
}
async function palette(page, typed, pick) {
  // The query goes into the palette's field (focused on opening) as text, without key events the plot's tool keys see.
  await blur(page);
  await page.keyboard.press('Control+k');
  await waitFor(page, () => page.evaluate(() => document.activeElement?.getAttribute('type') === 'search'), 3000, 50);
  await page.keyboard.press('Control+a'); // the palette keeps its last query
  await page.keyboard.insertText(typed);
  // The list follows the query on the next render: wait until the first entry is the one asked for (Enter runs it).
  const group = page.locator('[data-section=page]');
  let opts = [];
  await waitFor(page, async () => { opts = await group.locator('[role=option]').allTextContents().catch(() => []); return opts.length > 0 && pick.test(opts[0]); }, 3000, 100);
  await page.keyboard.press(opts.length > 0 && pick.test(opts[0]) ? 'Enter' : 'Escape');
  return opts;
}
async function axesField(page, testId) {
  await showFigure(page);
  const el = page.locator(`[data-testid=${testId}]`);
  const axesToggle = page.locator('[data-testid=plotter-inspector-toggle-axes]');
  if (!(await el.isVisible().catch(() => false)) && (await axesToggle.isVisible().catch(() => false))) await axesToggle.click();
  await el.waitFor({ timeout: 5000 });
  return el;
}
async function typeInto(page, el, text) {
  await el.click();
  await el.fill(text);
  await el.press('Enter');
  await page.waitForTimeout(150);
}

/** EN: the marks, hiding them, Seconds, the X min field, the layout chip, the palette. */
async function logs(browser, base) {
  const area = 'daymarks';
  const w = W.en;
  const dir = join(tmpdir(), 'plotter-ui-daymarks');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const { context, page } = await openArea(browser, base, `${area}:logs`);
  try {
    const r = await openFiles(page, LOGS, 60000);
    await whenIdle(page);
    const st = await waitFor(page, async () => { const s = await readState(page); return typeof s?.figure?.xTimeOrigin === 'number' ? s : null; }, 6000);
    const m0 = await marksWhen(page, (m) => m.length === 2);
    const svg = await svgText(page, dir, 'marks');
    expect(`${area}: A0 and B0 over two midnights open in the digital layout with day marks "${w.marks.join('" and "')}"; the SVG export holds both`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      st?.figure?.mode === 'digital' ? '' : `mode ${st?.figure?.mode}`,
      JSON.stringify(m0) === JSON.stringify(w.marks) ? '' : `marks ${m0.join(' | ')}`,
      w.marks.every((k) => svg.includes(k)) ? '' : `svg text ${svg.filter((t) => /2026-12/.test(t)).slice(0, 8).join(' | ')}`,
    ], m0.join(' | '));

    // Inspector › Axes › Day marks off, then one undo.
    const box = await axesField(page, 'plotter-figure-daymarks');
    await box.click();
    const off = await settle(page, null, (s) => s?.figure?.xDayMarks === false, 3000);
    const m1 = await marksWhen(page, (m) => m.length === 0);
    const svgOff = await svgText(page, dir, 'off');
    const back = await undo(page, (s) => s?.figure?.xDayMarks !== false);
    const m2 = await marksWhen(page, (m) => m.length === 2);
    expect(`${area}: Inspector › Axes › Day marks off hides them (canvas and SVG); one undo shows them again`, [
      off.ok ? '' : `xDayMarks ${off.state?.figure?.xDayMarks}`,
      m1.length === 0 ? '' : `marks ${m1.join(' | ')}`,
      !w.marks.some((k) => svgOff.includes(k)) ? '' : 'the SVG still has day marks',
      back.ok && m2.length === 2 ? '' : `after undo: ${back.state?.figure?.xDayMarks}, marks ${m2.join(' | ')}`,
    ]);

    // Seconds from start (the clock chip): no marks; undo.
    await page.click('[data-testid=plotter-clock-chip]');
    await page.click('[data-testid=plotter-clock-axis-seconds]');
    const sec = await settle(page, null, (s) => s?.figure?.xTimeAxis === 'seconds', 3000);
    const m3 = await marksWhen(page, (m) => m.length === 0);
    const un = await undo(page, (s) => (s?.figure?.xTimeAxis ?? 'clock') === 'clock');
    expect(`${area}: Seconds from start shows no day marks; undo brings Clock time back`, [sec.ok ? '' : `xTimeAxis ${sec.state?.figure?.xTimeAxis}`, m3.length === 0 ? '' : `marks ${m3.join(' | ')}`, un.ok ? '' : 'undo']);

    // The X min field in clock time.
    const xmin = await axesField(page, 'plotter-figure-xmin');
    const shown0 = await xmin.inputValue().catch(() => '?');
    await typeInto(page, xmin, '2026-12-06 00:00:00');
    const s1 = await settle(page, null, (s) => Math.abs((s?.figure?.homeXLim?.[0] ?? NaN) - (MID6 - ORIGIN)) < 1e-6, 3000);
    const v1 = await waitFor(page, async () => { await whenIdle(page); const d = await domainsX(page); return d && Math.abs(d[0] - (MID6 - ORIGIN)) < 1e-3 ? d : null; }, 5000);
    const m4 = await marks(page);
    const shown1 = await xmin.inputValue().catch(() => '?');
    await typeInto(page, xmin, 'next tuesday');
    const err = page.locator('[data-testid=plotter-figure-xmin-error]');
    const errText = (await err.textContent({ timeout: 2000 }).catch(() => '')) ?? '';
    const s2 = await readState(page);
    await typeInto(page, xmin, '+3600');
    const s3 = await settle(page, null, (s) => s?.figure?.homeXLim?.[0] === 3600, 3000);
    await typeInto(page, xmin, '00:00');
    const want00 = new Date(2026, 11, 5).getTime() / 1000 - ORIGIN;
    const s4 = await settle(page, null, (s) => Math.abs((s?.figure?.homeXLim?.[0] ?? NaN) - want00) < 1e-6, 3000);
    expect(`${area}: with Clock time the X min field shows and takes clock time: "2026-12-06 00:00:00" starts the view there; an unreadable text gets a message and changes nothing; "+3600" is seconds from the origin; "00:00" the first day in view`, [
      shown0 === '' ? '' : `empty field shows "${shown0}"`,
      s1.ok ? '' : `homeXLim ${JSON.stringify(s1.state?.figure?.homeXLim)}`,
      v1 ? '' : `view ${JSON.stringify(await domainsX(page))}`,
      shown1.startsWith('2026-12-06 00:00:00') ? '' : `field "${shown1}"`,
      m4[0] === w.marks[0] ? '' : `marks ${m4.join(' | ')}`,
      /Could not read “next tuesday”/.test(errText) ? '' : `message "${errText}"`,
      Math.abs((s2?.figure?.homeXLim?.[0] ?? NaN) - (MID6 - ORIGIN)) < 1e-6 ? '' : `changed to ${JSON.stringify(s2?.figure?.homeXLim)}`,
      s3.ok ? '' : `+3600: ${JSON.stringify(s3.state?.figure?.homeXLim)}`,
      s4.ok ? '' : `00:00: ${JSON.stringify(s4.state?.figure?.homeXLim)}, want ${want00}`,
    ], `${shown1}; ${errText}`);
    await typeInto(page, xmin, '');
    await settle(page, null, (s) => !s?.figure?.homeXLim, 3000);

    // The layout chip: One plot and back.
    const chip = page.locator('[data-testid=plotter-layout-chip]');
    const c0 = (await chip.textContent({ timeout: 4000 }).catch(() => '')) ?? '';
    await chip.click();
    const menu = (await page.locator('[data-testid=plotter-layout-menu]').textContent().catch(() => '')) ?? '';
    await page.click('[data-testid=plotter-layout-single]');
    const one = await settle(page, null, (s) => s?.figure?.mode === 'line' && s?.figure?.subplotMode === 'single', 3000);
    const c1 = await waitFor(page, async () => { const t = (await chip.textContent().catch(() => '')) ?? ''; return t.includes(w.single) ? t : null; }, 3000);
    const m5 = await marksWhen(page, (m) => m.length === 2);
    const dig = await undo(page, (s) => s?.figure?.mode === 'digital');
    expect(`${area}: the layout chip says "${w.digital}"; its menu's "${w.single}" leaves the digital lanes (a line plot, marks kept); one undo returns to them`, [
      c0.includes(w.digital) ? '' : `chip "${c0}"`,
      w.menu.every((re) => re.test(menu)) ? '' : `menu "${menu}"`,
      one.ok ? '' : `mode ${one.state?.figure?.mode}, ${one.state?.figure?.subplotMode}`,
      c1 ? '' : 'chip not "One plot"',
      m5.length === 2 ? '' : `marks ${m5.join(' | ')}`,
      dig.ok ? '' : `after undo mode ${dig.state?.figure?.mode}`,
    ], menu);

    // Hide the digital channels and undo.
    await chip.click();
    await page.click('[data-testid=plotter-layout-digital-shown]');
    const isFlag = (t) => /Overrange|Clipped|Flag/i.test(t.label ?? '');
    const hid = await settle(page, null, (s) => (s?.traces ?? []).some(isFlag) && s.traces.filter(isFlag).every((t) => !t.visible), 3000);
    const analogShown = (hid.state?.traces ?? []).some((t) => !isFlag(t) && t.visible);
    const shownAgain = await undo(page, (s) => (s?.traces ?? []).filter(isFlag).some((t) => t.visible));
    expect(`${area}: "Show the digital channels" off hides the flag channels (the DCV traces stay); one undo shows them`, [
      hid.ok ? '' : `flags ${JSON.stringify((hid.state?.traces ?? []).map((t) => `${t.label}:${t.visible}`))}`,
      analogShown ? '' : 'no analog trace shown',
      shownAgain.ok ? '' : 'undo',
    ]);

    // One plot chosen, then another log added: the plot stays a line plot (no switch back).
    await chip.click();
    await page.click('[data-testid=plotter-layout-single]');
    await settle(page, null, (s) => s?.figure?.mode === 'line', 3000);
    const r2 = await openFiles(page, [payload(C0)], 60000);
    await whenIdle(page);
    const added = await waitFor(page, async () => { const s = await readState(page); return (s?.traces ?? []).length >= 9 ? s : null; }, 6000);
    expect(`${area}: after "${w.single}", a third log added keeps the line plot (the plotter does not switch back)`, [
      r2.done?.ok ? '' : `not opened: ${JSON.stringify(r2.done)}`,
      added?.figure?.mode === 'line' ? '' : `mode ${added?.figure?.mode}, traces ${(added?.traces ?? []).length}`,
    ]);

    // The palette: Layout: Stacked lanes, X axis: Logarithmic; each one undo.
    const opts = await palette(page, w.cmd, w.cmdRe);
    const stk = await settle(page, null, (s) => s?.figure?.subplotMode === 'stacked' && s?.figure?.mode === 'line', 3000);
    const unStk = await undo(page, (s) => s?.figure?.subplotMode === 'single');
    const optsLog = await palette(page, 'X axis: Log', /X axis: Logarithmic/);
    const log = await settle(page, null, (s) => s?.figure?.xScale === 'log', 3000);
    const unLog = await undo(page, (s) => s?.figure?.xScale !== 'log');
    expect(`${area}: the palette's "Layout: Stacked lanes" and "X axis: Logarithmic" work, each one undo step`, [
      opts.some((o) => w.cmdRe.test(o)) ? '' : `palette ${opts.slice(0, 4).join(' | ')}`,
      stk.ok && unStk.ok ? '' : `stacked ${stk.ok} undo ${unStk.ok}`,
      optsLog.some((o) => /X axis: Logarithmic/.test(o)) ? '' : `palette ${optsLog.slice(0, 4).join(' | ')}`,
      log.ok && unLog.ok ? '' : `log ${log.ok} undo ${unLog.ok}`,
    ]);
  } finally {
    await closeArea(`${area}:logs`, context, page);
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The owner's own logs, read where they are (exact paths only). */
async function ownerFiles(browser, base) {
  const A = join(MEAS, 'A0.CSV');
  const B = join(MEAS, 'B0.CSV');
  if (!existsSync(A) || !existsSync(B)) return skip("daymarks: the owner's A0.CSV and B0.CSV", 'not on this machine');
  const { context, page } = await openArea(browser, base, 'daymarks:owner-files');
  try {
    const r = await openFiles(page, [A, B], 120000);
    await whenIdle(page);
    const m = await marksWhen(page, (x) => x.length >= 2, 10000);
    expect("daymarks: the owner's A0.CSV and B0.CSV show day marks at 2026-12-06 and 2026-12-07", [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      m.some((x) => x.endsWith('2026-12-06')) && m.some((x) => x.endsWith('2026-12-07')) ? '' : `marks ${m.join(' | ')}`,
    ], m.join(' | '));
  } finally {
    await closeArea('daymarks:owner-files', context, page);
  }
}

/** NB: the marks, the SVG, the chip and the palette in Norwegian. */
async function logsNb(browser, base) {
  const area = 'daymarksnb';
  const w = W.nb;
  const dir = join(tmpdir(), 'plotter-ui-daymarksnb');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const { context, page } = await openArea(browser, base, `${area}:logs`, { prepare: (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) });
  try {
    const r = await openFiles(page, LOGS, 60000);
    await whenIdle(page);
    const m0 = await marksWhen(page, (m) => m.length === 2 && m[0] === w.marks[0]);
    const svg = await svgText(page, dir, 'nb');
    const chip = page.locator('[data-testid=plotter-layout-chip]');
    const c0 = (await chip.textContent({ timeout: 4000 }).catch(() => '')) ?? '';
    await chip.click();
    const menu = (await page.locator('[data-testid=plotter-layout-menu]').textContent().catch(() => '')) ?? '';
    await page.keyboard.press('Escape');
    const opts = await palette(page, w.cmd, w.cmdRe);
    const stk = await settle(page, null, (s) => s?.figure?.subplotMode === 'stacked' && s?.figure?.mode === 'line', 3000);
    expect(`${area}: day marks "${w.marks.join('" and "')}" on the canvas and in the SVG; the layout chip "${w.digital}" and its menu in Norwegian; the palette's "Oppsett: Stablede baner" works`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      JSON.stringify(m0) === JSON.stringify(w.marks) ? '' : `marks ${m0.join(' | ')}`,
      w.marks.every((k) => svg.includes(k)) ? '' : `svg text ${svg.filter((t) => /2026-12/.test(t)).slice(0, 8).join(' | ')}`,
      c0.includes(w.digital) ? '' : `chip "${c0}"`,
      w.menu.every((re) => re.test(menu)) ? '' : `menu "${menu}"`,
      opts.some((o) => w.cmdRe.test(o)) && stk.ok ? '' : `palette ${opts.slice(0, 4).join(' | ')}, stacked ${stk.ok}`,
    ], `${m0.join(' | ')}; ${menu}`);
  } finally {
    await closeArea(`${area}:logs`, context, page);
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function runDayMarks(browser, base) {
  section('daymarks');
  await logs(browser, base);
  await ownerFiles(browser, base);
}

export async function runDayMarksNb(browser, base) {
  section('daymarksnb');
  await logsNb(browser, base);
}
