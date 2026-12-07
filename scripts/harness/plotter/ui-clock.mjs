// npm run ui, areas "clock" and "clocknb" (O4a): clock time across datasets, with two synthetic R&S HMC8012 logs
// written by fixtures/hmclog.mjs at the owner's A0 and B0 start times (12-05 14:59:32.997 and 23:18:38.997), shortened
// to 12 h and 8 h at 2 s a row, with Overrange and Clipped flags so they open in the digital layout as the owner's do.
// - The owner's case (2026-12-07): an RTB2004 CSV (WFMSS02.CSV, seconds only) open first, then both logs added: the
//   figure takes A0's origin, the X axis stays in seconds and the note offers "Show clock time", which places the logs
//   by their clock time on a clock axis (one undo entry).
// - The logs alone: clock axis with the date on the ticks ("2026-12-05 15:00 …"), aligned (a sample at
//   2026-12-06 00:00:00.997 in each log at the same X within 1 ms), the digital layout; the chip's "Align by clock time"
//   off and undo; the X axis switch Clock time / Seconds from start from the Inspector and the X axis's right-click
//   menu: ticks, the A/B and hover badges, the same view, undo, a reload; the SVG export's tick text follows.
// - The owner's own A0.CSV and B0.CSV (exact paths; SKIP when missing): the overlap and the first tick's date.
// "clocknb": the chip, the note and the site palette's commands in Norwegian.

import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hmcLogCase } from './fixtures/hmclog.mjs';
import { MEAS, RTB_DIR } from './fixtures/make-rtb-excerpts.mjs';
import { expect, section, skip } from './lib.mjs';
import { CANVAS, choose, closeArea, openArea, openFiles, readState, settle, showFigure, waitFor, whenIdle } from './ui-lib.mjs';

const at = (h, m, s, ms) => ((h * 60 + m) * 60 + s) * 1000 + ms;
const DCV = [{ name: 'DCV', unit: 'V', digits: 6, scale: 0.03 }];
const A0 = hmcLogCase({ name: 'A0.CSV', kind: 'dmm', model: 'HMC8012', owner: true, columns: DCV, rows: 21600, start: at(14, 59, 32, 997), stepMs: 2000, date: [2026, 12, 5], flagEvery: 4999, clipEvery: 7001, seed: 5 });
const B0 = hmcLogCase({ name: 'B0.CSV', kind: 'dmm', model: 'HMC8012', owner: true, columns: DCV, rows: 14400, start: at(23, 18, 38, 997), stepMs: 2000, date: [2026, 12, 5], flagEvery: 4999, clipEvery: 7001, seed: 6 });
const MIDNIGHT = new Date(2026, 11, 6, 0, 0, 0, 997).getTime() / 1000;
const payload = (c) => ({ name: c.name, mimeType: 'text/csv', buffer: Buffer.from(c.text, 'latin1') });
const LOGS = [payload(A0), payload(B0)];
const WFM = join(RTB_DIR, 'WFMSS02.CSV');
// The RTB2004's CSV (seconds only); a short one of the same form when the excerpt is not on this machine.
const wfm = () => (existsSync(WFM) ? WFM : { name: 'WFMSS02.CSV', mimeType: 'text/csv', buffer: Buffer.from(`in s,C2 in V\n${Array.from({ length: 2000 }, (_, i) => `${((i - 1000) * 4e-10).toExponential(3)},${Math.sin(i / 50).toFixed(5)}`).join('\n')}\n`) });
const DATED = /^2026-12-0[567] \d\d:\d\d:\d\d\.\d{3}$/;

const W = {
  en: { clock: 'Clock time', seconds: 'Seconds', show: 'Show clock time', note: /Show clock time places the dated files by it; data without one stays in seconds from 2026-12-05 14:59:32\.997/ },
  nb: { clock: 'Klokkeslett', seconds: 'Sekunder', show: 'Vis klokkeslett', note: /data uten klokkeslett blir stående i sekunder fra 2026-12-05 14:59:32\.997/ },
};

const xticks = async (page) => ((await page.locator(CANVAS).getAttribute('data-xticks').catch(() => '')) ?? '').split('|').filter(Boolean);
const badges = async (page) => ((await page.locator(CANVAS).getAttribute('data-badges').catch(() => '')) ?? '').split(';').filter(Boolean).map((s) => { const [axis, of, text] = s.split('|'); return { axis, of, text }; });
const domainsX = (page) => page.evaluate(() => window.__plotter?.domains()?.x ?? null);
const blur = (page) => page.evaluate(() => document.activeElement?.blur?.());
/** The X offset of the log's traces (all the same), by the dataset each trace belongs to. */
async function logOffsets(page, pred = null) {
  // The autosave follows 800 ms after a change: wait for the state the check is about.
  const st = (pred && (await waitFor(page, async () => { const x = await readState(page); return pred(x) ? x : null; }, 6000, 100))) || (await readState(page));
  const ds = await page.evaluate(() => [...document.querySelectorAll('[data-testid=plotter-data-panel] [data-dataset-id]')].map((b) => ({ id: b.getAttribute('data-dataset-id'), name: b.querySelector('[class*=runName]')?.textContent ?? '' })));
  const off = (name) => { const id = ds.find((d) => d.name === name)?.id; return id ? [...new Set((st?.traces ?? []).filter((t) => t.datasetId === id).map((t) => t.xOffset ?? 0))] : null; };
  return { st, a: off('A0'), b: off('B0'), w: off('WFMSS02') };
}
async function ticksWhen(page, pred, ms = 6000) {
  let last = [];
  await waitFor(page, async () => { await whenIdle(page); last = await xticks(page); return pred(last); }, ms, 100);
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
  // The dialog's close button (its first icon button, "Close").
  if (await modal.isVisible()) await modal.locator('button[aria-label]').first().click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  const t = readFileSync(file, 'utf8');
  return [...t.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
}

/** The owner's case: seconds-only data first, then the two logs. */
async function ownersCase(browser, base, lang) {
  const area = lang === 'nb' ? 'clocknb' : 'clock';
  const w = W[lang];
  const prepare = lang === 'nb' ? (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null;
  const { context, page } = await openArea(browser, base, `${area}:owner`, { prepare });
  try {
    const r0 = await openFiles(page, [wfm()], 30000);
    await whenIdle(page);
    const r1 = await openFiles(page, LOGS, 60000);
    await whenIdle(page);
    const note = page.locator('[data-testid=plotter-clock-note]');
    await note.waitFor({ timeout: 6000 }).catch(() => {});
    const noteText = (await note.textContent().catch(() => '')) ?? '';
    const o = await logOffsets(page, (x) => typeof x?.figure?.xTimeOrigin === 'number');
    const ticks = await xticks(page);
    expect(`${area}: an RTB2004 CSV open, then A0 and B0 added: the figure takes A0's origin, the X axis stays in seconds (nothing shifted) and a note offers "${w.show}" (O4a, the owner's bug)`, [
      r0.done?.ok && r1.done?.ok ? '' : `not opened: ${JSON.stringify(r0.done)} ${JSON.stringify(r1.done)}`,
      o.st?.figure?.xTimeOrigin === A0.want.timeOrigin ? '' : `xTimeOrigin ${o.st?.figure?.xTimeOrigin}, want ${A0.want.timeOrigin}`,
      o.st?.figure?.xTimeAxis === 'seconds' ? '' : `xTimeAxis ${o.st?.figure?.xTimeAxis}`,
      JSON.stringify(o.b) === '[0]' && JSON.stringify(o.w) === '[0]' ? '' : `offsets B0 ${JSON.stringify(o.b)}, CSV ${JSON.stringify(o.w)}`,
      w.note.test(noteText) ? '' : `note "${noteText}"`,
      ticks.length && !ticks.some((t) => t.includes(':')) ? '' : `ticks ${ticks.join(' | ')}`,
    ], noteText);
    await page.click('[data-testid=plotter-clock-show]');
    const shown = await settle(page, null, (s) => s?.figure?.xTimeAxis === 'clock', 4000);
    const o2 = await logOffsets(page);
    const t2 = await ticksWhen(page, (t) => t.some((x) => x.startsWith('2026-12-0')));
    expect(`${area}: "${w.show}" puts the X axis in clock time and the logs at their clock times; the RTB CSV stays at seconds from the origin`, [
      shown.ok ? '' : `xTimeAxis ${shown.state?.figure?.xTimeAxis}`,
      JSON.stringify(o2.b) === JSON.stringify([B0.want.timeOrigin - A0.want.timeOrigin]) && JSON.stringify(o2.a) === '[0]' && JSON.stringify(o2.w) === '[0]' ? '' : `offsets A0 ${JSON.stringify(o2.a)}, B0 ${JSON.stringify(o2.b)}, CSV ${JSON.stringify(o2.w)}`,
      t2.some((x) => x.startsWith('2026-12-0')) ? '' : `ticks ${t2.join(' | ')}`,
      (await note.count()) === 0 ? '' : 'the note still shows',
    ], t2.slice(0, 3).join(' | '));
    const un = await undo(page, (s) => s?.figure?.xTimeAxis === 'seconds');
    const o3 = await logOffsets(page);
    expect(`${area}: one undo takes "${w.show}" back (seconds, B0 at its own start)`, [un.ok ? '' : `xTimeAxis ${un.state?.figure?.xTimeAxis}`, JSON.stringify(o3.b) === '[0]' ? '' : `B0 offsets ${JSON.stringify(o3.b)}`]);
  } finally {
    await closeArea(`${area}:owner`, context, page);
  }
}

/** The two logs alone (EN): clock axis, alignment, the switch, readouts, undo, reload, export. */
async function logsAlone(browser, base) {
  const area = 'clock';
  const dir = join(tmpdir(), 'plotter-ui-clock');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const { context, page } = await openArea(browser, base, `${area}:logs`);
  try {
    const r = await openFiles(page, LOGS, 60000);
    await whenIdle(page);
    const o = await logOffsets(page, (x) => typeof x?.figure?.xTimeOrigin === 'number');
    const ticks = await ticksWhen(page, (t) => t.some((x) => x.startsWith('2026-12-05 ')));
    const dB = B0.want.timeOrigin - A0.want.timeOrigin;
    const xa = MIDNIGHT - A0.want.timeOrigin + (o.a?.[0] ?? NaN);
    const xb = MIDNIGHT - B0.want.timeOrigin + (o.b?.[0] ?? NaN);
    const chip = page.locator('[data-testid=plotter-clock-chip]');
    expect(`${area}: A0 and B0 open on one clock axis in the digital layout: the ticks carry the date ("2026-12-05 …"), B0 placed by its clock time, a sample at 2026-12-06 00:00:00.997 in each log at the same X within 1 ms; the chip says Clock time`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      o.st?.figure?.mode === 'digital' ? '' : `mode ${o.st?.figure?.mode}`,
      o.st?.figure?.xTimeOrigin === A0.want.timeOrigin && (o.st?.figure?.xTimeAxis ?? 'clock') === 'clock' ? '' : `origin ${o.st?.figure?.xTimeOrigin}, axis ${o.st?.figure?.xTimeAxis}`,
      JSON.stringify(o.a) === '[0]' && JSON.stringify(o.b) === JSON.stringify([dB]) ? '' : `offsets A0 ${JSON.stringify(o.a)}, B0 ${JSON.stringify(o.b)}`,
      Math.abs(xa - xb) < 1e-3 ? '' : `midnight at ${xa} and ${xb}`,
      /^2026-12-05 \d\d:\d\d/.test(ticks[0] ?? '') ? '' : `ticks ${ticks.join(' | ')}`,
      (await chip.textContent().catch(() => ''))?.includes('Clock time') ? '' : 'no chip "Clock time"',
    ], ticks.slice(0, 4).join(' | '));

    // The alignment off from the chip's menu, then undo.
    await chip.click();
    await page.click('[data-testid=plotter-clock-align]');
    const off = await settle(page, null, (s) => s?.figure?.xClockAlign === false, 3000);
    const oOff = await logOffsets(page);
    const back = await undo(page, (s) => s?.figure?.xClockAlign !== false);
    const oBack = await logOffsets(page);
    expect(`${area}: the chip's "Align by clock time" off puts B0 at its own start; one undo places it again`, [
      off.ok && JSON.stringify(oOff.b) === '[0]' ? '' : `off: align ${off.state?.figure?.xClockAlign}, B0 ${JSON.stringify(oOff.b)}`,
      back.ok && JSON.stringify(oBack.b) === JSON.stringify([dB]) ? '' : `undo: align ${back.state?.figure?.xClockAlign}, B0 ${JSON.stringify(oBack.b)}`,
    ]);

    // Readouts in clock time: the A and B badges and the hover badge on the X axis.
    const box = await page.locator(CANVAS).boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.45);
    const bc = await waitFor(page, async () => { const b = await badges(page); return b.some((x) => x.axis === 'x' && x.of === 'hover') ? b : null; }, 4000) || [];
    const xb1 = bc.filter((x) => x.axis === 'x');
    const svgClock = await svgText(page, dir, 'clock');
    const view0 = await domainsX(page);
    expect(`${area}: with Clock time the A, B and hover badges on the X axis read "2026-12-05 23:18:38.997"; the SVG export's ticks carry the date`, [
      ['a', 'b', 'hover'].every((k) => xb1.some((x) => x.of === k && DATED.test(x.text))) ? '' : `badges ${xb1.map((x) => `${x.of}=${x.text}`).join(', ')}`,
      svgClock.some((t) => /^2026-12-0[56] \d\d:\d\d/.test(t)) ? '' : `svg text ${svgClock.slice(0, 12).join(' | ')}`,
    ], xb1.map((x) => `${x.of}=${x.text}`).join(', '));

    // The switch from the Inspector's Axes section.
    await showFigure(page);
    const sel = page.locator('[data-testid=plotter-figure-xclock]');
    const axesToggle = page.locator('[data-testid=plotter-inspector-toggle-axes]');
    if (!(await sel.isVisible().catch(() => false)) && (await axesToggle.isVisible().catch(() => false))) await axesToggle.click();
    await sel.waitFor({ timeout: 5000 });
    await choose(sel, 'seconds');
    const sec = await settle(page, null, (s) => s?.figure?.xTimeAxis === 'seconds', 3000);
    const tSec = await ticksWhen(page, (t) => t.length > 0 && !t.some((x) => x.includes(':')));
    const view1 = await domainsX(page);
    await page.mouse.move(box.x + box.width * 0.52, box.y + box.height * 0.45);
    const bs = (await waitFor(page, async () => { const b = (await badges(page)).filter((x) => x.axis === 'x'); return b.some((x) => x.of === 'hover') && !b.some((x) => DATED.test(x.text)) ? b : null; }, 4000)) || (await badges(page)).filter((x) => x.axis === 'x');
    const svgSec = await svgText(page, dir, 'seconds');
    const chipSec = (await chip.textContent().catch(() => '')) ?? '';
    expect(`${area}: Inspector › Axes › X axis "Seconds from start": SI ticks, the badges in seconds, the same view, the chip says Seconds, the SVG export without dates`, [
      sec.ok ? '' : `xTimeAxis ${sec.state?.figure?.xTimeAxis}`,
      tSec.length && !tSec.some((x) => x.includes(':')) ? '' : `ticks ${tSec.join(' | ')}`,
      ['a', 'b', 'hover'].every((k) => bs.some((x) => x.of === k && /^-?[\d.]+ [kMmµn]?s$/.test(x.text))) ? '' : `badges ${bs.map((x) => `${x.of}=${x.text}`).join(', ')}`,
      view0 && view1 && view0[0] === view1[0] && view0[1] === view1[1] ? '' : `view ${JSON.stringify(view0)} → ${JSON.stringify(view1)}`,
      chipSec.includes('Seconds') ? '' : `chip "${chipSec}"`,
      !svgSec.some((t) => /2026-12-/.test(t)) ? '' : `svg text ${svgSec.filter((t) => /2026/.test(t)).slice(0, 4).join(' | ')}`,
    ], `${tSec.slice(0, 4).join(' | ')}; ${bs.map((x) => `${x.of}=${x.text}`).join(', ')}`);

    const un = await undo(page, (s) => (s?.figure?.xTimeAxis ?? 'clock') === 'clock');
    const tUn = await ticksWhen(page, (t) => t.some((x) => x.startsWith('2026-12-0')));
    expect(`${area}: one undo brings Clock time back (ticks with dates)`, [un.ok ? '' : `xTimeAxis ${un.state?.figure?.xTimeAxis}`, tUn.some((x) => x.startsWith('2026-12-0')) ? '' : `ticks ${tUn.join(' | ')}`]);

    // The X axis's right-click menu: Seconds from start, kept after a reload.
    const xAxisY = box.y + box.height - 30;
    await page.mouse.click(box.x + box.width * 0.5, xAxisY, { button: 'right' });
    const ctx = page.locator('[data-testid=plotter-ctx-clock-seconds]');
    const inMenu = await ctx.waitFor({ timeout: 3000 }).then(() => true, () => false);
    if (inMenu) await ctx.click();
    const sec2 = await settle(page, null, (s) => s?.figure?.xTimeAxis === 'seconds', 3000);
    await page.waitForTimeout(1200); // the autosave's debounce (800 ms)
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector(CANVAS, { timeout: 20000 });
    await whenIdle(page);
    const st = await waitFor(page, async () => { const s = await readState(page); return s?.figure?.xTimeAxis === 'seconds' ? s : null; }, 6000);
    const tRe = await ticksWhen(page, (t) => t.length > 0 && !t.some((x) => x.includes(':')), 10000);
    expect(`${area}: the X axis's right-click menu switches to Seconds from start, and the choice survives a reload`, [
      inMenu ? '' : 'no clock items in the X axis menu',
      sec2.ok ? '' : `xTimeAxis ${sec2.state?.figure?.xTimeAxis}`,
      st ? '' : 'not seconds after the reload',
      tRe.length && !tRe.some((x) => x.includes(':')) ? '' : `ticks after reload ${tRe.join(' | ')}`,
    ], tRe.slice(0, 4).join(' | '));
  } finally {
    await closeArea(`${area}:logs`, context, page);
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The owner's own logs, read where they are (exact paths only). */
function plainOrigin(path) {
  const lines = readFileSync(path, 'latin1').split(/\r?\n/);
  const d = lines.map((l) => /Date:"?;\s*(\d{4})-(\d\d)-(\d\d)/.exec(l)).find(Boolean);
  const k = lines.findIndex((l) => l.includes('Timestamp'));
  const ts = lines[k + 1]?.split(';').map((s) => s.trim()).filter(Boolean).pop() ?? '';
  const [hh, mm, ss, ms] = ts.split(':').map(Number);
  return d ? new Date(+d[1], +d[2] - 1, +d[3], hh, mm, ss, ms).getTime() / 1000 : NaN;
}
async function ownerFiles(browser, base) {
  const A = join(MEAS, 'A0.CSV');
  const B = join(MEAS, 'B0.CSV');
  if (!existsSync(A) || !existsSync(B)) return skip("clock: the owner's A0.CSV and B0.CSV", 'not on this machine');
  const oa = plainOrigin(A);
  const ob = plainOrigin(B);
  const { context, page } = await openArea(browser, base, 'clock:owner-files');
  try {
    const r = await openFiles(page, [A, B], 120000);
    await whenIdle(page);
    const o = await logOffsets(page, (x) => typeof x?.figure?.xTimeOrigin === 'number' && (x?.traces ?? []).length >= 6);
    const ticks = await ticksWhen(page, (t) => t.some((x) => x.startsWith('2026-')), 10000);
    // The first tick is the first whole step after A0's start, on its day or the next.
    const ymd = (t) => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const days = [ymd(Math.min(oa, ob)), ymd(Math.min(oa, ob) + 86400)];
    const date = days.join(' or ');
    expect(`clock: the owner's A0.CSV and B0.CSV open on one clock axis, B0 placed at its clock time (overlap from its start), the first tick dated ${date}`, [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      o.st?.figure?.xTimeOrigin === Math.min(oa, ob) ? '' : `origin ${o.st?.figure?.xTimeOrigin}, want ${Math.min(oa, ob)}`,
      o.a?.length === 1 && o.b?.length === 1 && Math.abs((o.b[0] - o.a[0]) - (ob - oa)) < 1e-3 ? '' : `offsets A0 ${JSON.stringify(o.a)}, B0 ${JSON.stringify(o.b)}, want a difference of ${ob - oa}`,
      days.some((d) => (ticks[0] ?? '').startsWith(`${d} `)) && /^\S+ \d\d:\d\d/.test(ticks[0] ?? '') ? '' : `ticks ${ticks.slice(0, 4).join(' | ')}`,
    ], ticks.slice(0, 3).join(' | '));
  } finally {
    await closeArea('clock:owner-files', context, page);
  }
}

/** Norwegian: the chip's words and the palette's commands. */
async function paletteNb(browser, base) {
  const { context, page } = await openArea(browser, base, 'clocknb:logs', { prepare: (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) });
  try {
    const r = await openFiles(page, LOGS, 60000);
    await whenIdle(page);
    const chip = page.locator('[data-testid=plotter-clock-chip]');
    const c0 = (await chip.textContent().catch(() => '')) ?? '';
    await blur(page);
    await page.keyboard.press('Control+k');
    const group = page.locator('[data-section=page]');
    await group.waitFor({ timeout: 3000 }).catch(() => {});
    await page.keyboard.type('X-akse: Sekunder');
    const opts = await group.locator('[role=option]').allTextContents().catch(() => []);
    await page.keyboard.press('Enter');
    const sec = await settle(page, null, (s) => s?.figure?.xTimeAxis === 'seconds', 3000);
    const c1 = await waitFor(page, async () => { const t = (await chip.textContent().catch(() => '')) ?? ''; return t.includes(W.nb.seconds) ? t : null; }, 3000);
    await chip.click();
    const menu = (await page.locator('[data-testid=plotter-clock-menu]').textContent().catch(() => '')) ?? '';
    expect('clocknb: the chip says Klokkeslett; the palette\'s "X-akse: Sekunder fra start" switches (chip: Sekunder); the chip\'s menu in Norwegian', [
      r.done?.ok ? '' : `not opened: ${JSON.stringify(r.done)}`,
      c0.includes(W.nb.clock) ? '' : `chip "${c0}"`,
      opts.some((o) => /X-akse: Sekunder fra start/.test(o)) ? '' : `palette ${opts.slice(0, 4).join(' | ')}`,
      sec.ok ? '' : `xTimeAxis ${sec.state?.figure?.xTimeAxis}`,
      c1 ? '' : 'chip not "Sekunder"',
      /Klokkeslett/.test(menu) && /Sekunder fra start/.test(menu) && /Juster etter klokkeslett/.test(menu) ? '' : `menu "${menu}"`,
    ], menu);
  } finally {
    await closeArea('clocknb:logs', context, page);
  }
}

export async function runClock(browser, base) {
  section('clock');
  await ownersCase(browser, base, 'en');
  await logsAlone(browser, base);
  await ownerFiles(browser, base);
}

export async function runClockNb(browser, base) {
  section('clocknb');
  await ownersCase(browser, base, 'nb');
  await paletteNb(browser, base);
}
