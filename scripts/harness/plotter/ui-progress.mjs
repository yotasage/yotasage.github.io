// O3a: every calculation shows that it runs, how far it is and about how long is left (milestones-2.md O3; the owner,
// 2026-12-07). Area "progress" (and "progressnb", the Norwegian words), on the 10 M-sample square WAV of ui-edges.mjs:
// - opening it: the measurement chips' busy chip, then the chips; the status line names the job;
// - the Statistics tab: statistics and the fit marked busy with a rising percentage, then their numbers and no busy
//   state; the status line names the job;
// - a Gaussian fit (about 113 passes over 10 M samples, many seconds): the status line shows a time left within a
//   factor of two of the time it then took;
// - cancel: a damped-sine fit cancelled from the status line stops (no fit wait left), its place says "Cancelled" with
//   Run again; Run again runs it, and Escape on the status item cancels it again;
// - the Measurements tab over the zoomed view (window Visible), the Matrix tab, the Calculator's formula trace and edge counter, and the Eye:
//   each place busy with a rising percentage (or the status line naming it), then its result;
// - a short job on a small trace (the 80 000-sample CSV of ui-edges.mjs) shows nothing: no busy note shown, no
//   status item.
import { expect, guard, note, section } from './lib.mjs';
import { choose, closeArea, openArea, openFiles, waitFor, whenIdle } from './ui-lib.mjs';
import { squareCsv, squareWav } from './ui-edges.mjs';

const W = {
  en: { stats: 'Computing statistics of', fitPoly: 'Fitting a polynomial to', gauss: 'Fitting a Gaussian to', cancelled: 'Cancelled:', again: 'Run again', measuring: 'Measuring', formula: 'Computing', edges: 'Counting edges of' },
  nb: { stats: 'Beregner statistikk for', fitPoly: 'Tilpasser et polynom til', gauss: 'Tilpasser en gausskurve til', cancelled: 'Avbrutt:', again: 'Kjør igjen', measuring: 'Måler', formula: 'Beregner', edges: 'Teller kanter i' },
};

const nbPrep = async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

/**
 * Records, in the page, every busy note (`[data-busy=true]`), busy chip and the status line's item as they change:
 * per test id, whether it was shown, its texts, its percentages and when (performance.now()), `aria-busy` around it.
 */
async function record(page) {
  await page.evaluate(() => {
    const rec = { ids: {}, status: [] };
    window.__prog = rec;
    const look = () => {
      const now = performance.now();
      for (const b of document.querySelectorAll('[data-busy=true], [data-testid=plotter-chip-busy]')) {
        const id = b.dataset.testid || '?';
        const r = (rec.ids[id] ??= { shown: false, texts: [], pcts: [], ariaBusy: false, first: now, last: now });
        r.last = now;
        if (b.dataset.shown !== 'false') r.shown = true;
        const text = b.innerText.replace(/\s+/g, ' ').trim();
        if (text && r.texts[r.texts.length - 1] !== text && r.texts.length < 40) r.texts.push(text);
        if (b.dataset.progress !== '' && b.dataset.progress !== undefined) {
          const p = Number(b.dataset.progress);
          if (r.pcts[r.pcts.length - 1] !== p) r.pcts.push(p);
        }
        if (b.closest('[aria-busy=true]') || b.getAttribute('aria-busy') === 'true') r.ariaBusy = true;
      }
      const s = document.querySelector('[data-testid=plotter-status-wait]');
      if (s) {
        const e = { t: now, kind: s.dataset.kind, kinds: s.dataset.kinds ?? '', pct: s.dataset.progress, left: s.dataset.left, count: s.dataset.count, what: s.querySelector('[data-testid=plotter-status-wait-what]')?.textContent ?? '' };
        const last = rec.status[rec.status.length - 1];
        if (!last || last.kind !== e.kind || last.kinds !== e.kinds || last.pct !== e.pct || last.left !== e.left || last.what !== e.what) rec.status.push(e);
      }
    };
    window.__progObs?.disconnect();
    window.__progObs = new MutationObserver(look);
    window.__progObs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    window.__progLook = look;
  });
}
const recorded = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__prog ?? { ids: {}, status: [] })));
const clearRec = (page) => page.evaluate(() => { if (window.__prog) { window.__prog.ids = {}; window.__prog.status = []; } });
const now = (page) => page.evaluate(() => performance.now());

const rising = (pcts) => pcts.every((p, i) => i === 0 || p >= pcts[i - 1]);
const between = (pcts) => pcts.filter((p) => p > 0 && p < 100);

/** Problems with one place's busy note: seen and shown, its words, a rising percentage, aria-busy, gone at the end. */
async function placeProblems(page, rec, id, re, { pct = true } = {}) {
  const r = rec.ids[id];
  if (!r) return [`${id}: never seen`];
  const out = [];
  if (!r.shown) out.push(`${id}: never shown`);
  if (!r.texts.some((s) => re.test(s))) out.push(`${id}: text ${JSON.stringify(r.texts.slice(0, 2))}`);
  if (pct && between(r.pcts).length === 0) out.push(`${id}: no percentage between 0 and 100 (${JSON.stringify(r.pcts.slice(0, 8))})`);
  if (!rising(r.pcts)) out.push(`${id}: the percentage went back (${JSON.stringify(r.pcts)})`);
  if (!r.ariaBusy) out.push(`${id}: not aria-busy`);
  if ((await page.locator(`[data-testid=${id}]`).count()) !== 0) out.push(`${id}: still there`);
  return out;
}

/** Seconds in a time-left text ("about 15 s left", "under a minute left", "about 2 min left"; NB alike). */
function leftSeconds(text) {
  const s = /(\d+)\s*s\b/.exec(text);
  if (s) return Number(s[1]);
  const m = /(\d+)\s*min\b/.exec(text);
  if (m) return 60 * Number(m[1]);
  return /minute|minutt/.test(text) ? 50 : null;
}

/** Chooses the fit's model (scrolled into view and given a moment first: the plotter's list closes when anything
 * around it scrolls, as ui-edges.mjs's pickMode says). */
async function pickModel(page, model) {
  const sel = page.locator('[data-testid=plotter-fit-model]');
  await sel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await choose(sel, model);
}

async function bigFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'progressnb' : 'progress';
  const w = W[lang];
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? nbPrep : null });
  try {
    await record(page);
    const r0 = await openFiles(page, [squareWav(10_000_000, 10_000_000)], 90000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);

    // 1. Opening: the chips measure the whole trace.
    let rec = await recorded(page);
    const chip = rec.ids['plotter-chip-busy'];
    const chipsShown = await page.locator('[data-testid^=plotter-chip-]').count();
    const stMeasure = rec.status.find((s) => s.kind === 'measurements');
    expect(`${area}: opening 10 M samples, the measurement chips say they are measuring, with a percentage, then show the chips`, [
      chip?.shown ? '' : `busy chip ${JSON.stringify(chip)}`,
      chip && chip.texts.some((s) => s.startsWith(w.measuring)) ? '' : `chip text ${JSON.stringify(chip?.texts?.slice(0, 2))}`,
      chip && between(chip.pcts).length > 0 && rising(chip.pcts) ? '' : `chip percentages ${JSON.stringify(chip?.pcts)}`,
      (await page.locator('[data-testid=plotter-chip-busy]').count()) === 0 ? '' : 'the busy chip stayed',
      chipsShown > 0 ? '' : 'no chips',
      stMeasure && stMeasure.what.startsWith(w.measuring) ? '' : `status line ${JSON.stringify(rec.status.slice(0, 3))}`,
    ], `chip "${chip?.texts?.[0]}", ${between(chip?.pcts ?? []).length} percentages; status "${stMeasure?.what}"`);

    // 2. The Statistics tab: statistics and the (polynomial) fit.
    await clearRec(page);
    await openTab(page, 'stats');
    await page.locator('[data-testid=plotter-stats-tiles][data-stats=done]').waitFor({ timeout: 60000 });
    await page.locator('[data-testid=plotter-fit-result]').waitFor({ timeout: 60000 });
    await whenIdle(page, 30000);
    rec = await recorded(page);
    const statsP = await placeProblems(page, rec, 'plotter-stats-busy', new RegExp(`^${w.stats} `));
    const fitP = await placeProblems(page, rec, 'plotter-fit-busy', new RegExp(`^${w.fitPoly} `));
    const stKinds = [...new Set(rec.status.map((s) => s.kind))];
    const stStats = rec.status.find((s) => s.kind === 'stats' || s.kind === 'fit');
    expect(`${area}: the Statistics tab marks statistics and the fit busy with a rising percentage, then shows them; the status line names the job`, [
      ...statsP,
      ...fitP,
      stStats && (stStats.what.startsWith(w.stats) || stStats.what.startsWith(w.fitPoly)) ? '' : `status line ${JSON.stringify(rec.status.slice(0, 3))}`,
      rec.status.some((s) => Number(s.count) >= 2) ? '' : 'no "+1 more" while both ran',
    ], `stats ${JSON.stringify(rec.ids['plotter-stats-busy']?.pcts?.slice(0, 4))}…, fit ${JSON.stringify(rec.ids['plotter-fit-busy']?.pcts?.slice(0, 4))}…; status kinds ${stKinds.join(', ')}`);

    // 3. A Gaussian fit: a long job whose time left the status line estimates.
    await clearRec(page);
    const t0 = await now(page);
    await pickModel(page, 'gaussian');
    await page.locator('[data-testid=plotter-fit-busy]').waitFor({ timeout: 10000 });
    const done = await waitFor(page, async () => (await page.locator('[data-testid=plotter-fit-result]').count()) > 0 && (await page.locator('[data-testid=plotter-fit-busy]').count()) === 0, 180000, 100);
    const tEnd = await now(page);
    rec = await recorded(page);
    const fitSt = rec.status.filter((s) => s.kind === 'fit');
    const firstLeft = fitSt.find((s) => s.left);
    const said = firstLeft ? leftSeconds(firstLeft.left) : null;
    const took = firstLeft ? (tEnd - firstLeft.t) / 1000 : null;
    const ratio = said !== null && took ? said / took : null;
    const gaussP = await placeProblems(page, rec, 'plotter-fit-busy', new RegExp(`^${w.gauss} `));
    expect(`${area}: a Gaussian fit on 10 M samples shows its time left on the status line, within a factor of two of the time it took`, [
      done ? '' : 'the fit did not finish within 180 s',
      ...gaussP,
      fitSt.some((s) => s.what.startsWith(w.gauss)) ? '' : `status words ${JSON.stringify(fitSt.slice(0, 2))}`,
      firstLeft ? '' : `no time left shown (${fitSt.length} status changes)`,
      ratio !== null && ratio >= 0.5 && ratio <= 2 ? '' : `said ${said} s, took ${took?.toFixed(1)} s`,
      (firstLeft?.t ?? 0) - t0 >= 900 ? '' : `the estimate came ${((firstLeft?.t ?? 0) - t0).toFixed(0)} ms after the start (under a second)`,
    ], `fit ${((tEnd - t0) / 1000).toFixed(1)} s; "${firstLeft?.left}" at ${(((firstLeft?.t ?? t0) - t0) / 1000).toFixed(1)} s, then ${took?.toFixed(1)} s left in fact (ratio ${ratio?.toFixed(2)})`);
    if (!nb) note(`${area}: the Gaussian fit's estimates`, fitSt.filter((s) => s.left).slice(0, 12).map((s) => `${((s.t - t0) / 1000).toFixed(1)} s ${s.pct} % "${s.left}"`).join('; '));

    // 4. Cancel: a damped-sine fit stopped from the status line; Run again; Escape on the status item.
    await clearRec(page);
    await pickModel(page, 'damped-sine');
    await waitFor(page, async () => Number((await page.locator('[data-testid=plotter-status-wait][data-kind=fit]').getAttribute('data-progress').catch(() => '')) || 0) >= 2, 20000, 50);
    await page.click('[data-testid=plotter-status-wait-cancel]');
    const cancelled = await page.locator('[data-testid=plotter-fit-busy-cancelled]').waitFor({ timeout: 5000 }).then(() => true, () => false);
    const cText = cancelled ? (await page.locator('[data-testid=plotter-fit-busy-cancelled]').innerText()).replace(/\s+/g, ' ') : '';
    await page.waitForTimeout(600);
    const fitWaitLeft = await page.locator('[data-testid=plotter-status-wait][data-kind=fit]').count();
    const idle = await page.evaluate(() => Promise.race([window.__plotter?.whenIdle().then(() => true), new Promise((r) => setTimeout(() => r(false), 3000))]));
    await page.click('[data-testid=plotter-fit-busy-cancelled-again]').catch(() => {});
    const again = await page.locator('[data-testid=plotter-fit-busy]').waitFor({ timeout: 5000 }).then(() => true, () => false);
    await waitFor(page, async () => (await page.locator('[data-testid=plotter-status-wait][data-kind=fit]').count()) > 0, 5000, 50);
    await page.locator('[data-testid=plotter-status-wait]').focus();
    await page.keyboard.press('Escape');
    const escaped = await page.locator('[data-testid=plotter-fit-busy-cancelled]').waitFor({ timeout: 5000 }).then(() => true, () => false);
    expect(`${area}: cancel on the status line stops a long fit; its place says "${w.cancelled} …" with ${w.again}, which runs it again; Escape on the status item cancels too`, [
      cancelled ? '' : 'no Cancelled note',
      cText.startsWith(w.cancelled) && cText.includes(w.again) ? '' : `note "${cText}"`,
      fitWaitLeft === 0 ? '' : 'the fit stayed on the status line',
      idle ? '' : 'the data core did not go idle within 3 s (the job kept running)',
      again ? '' : 'Run again showed no busy note',
      escaped ? '' : 'Escape did not cancel',
    ], `"${cText}"; idle after cancel ${idle}`);
    await pickModel(page, 'poly');
    await whenIdle(page, 30000);

    if (nb) return;

    // 5. The Measurements tab after a zoom in with + (a new range, still millions of samples: measured again).
    await openTab(page, 'measurements');
    await whenIdle(page, 30000);
    await clearRec(page);
    // Ctrl+wheel over the plot (ux.md: every wheel action has a modifier) zooms X in a step.
    const box = await page.locator('[data-testid=plotter-canvas]').boundingBox();
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    await whenIdle(page, 30000);
    // The window "Visible" (the zoomed view, millions of samples): measured again.
    await clearRec(page);
    await page.click('[data-testid=plotter-scope-visible]');
    await waitFor(page, async () => (await recorded(page)).ids['plotter-meas-busy'] !== undefined, 8000, 50);
    await whenIdle(page, 30000);
    rec = await recorded(page);
    const measP = await placeProblems(page, rec, 'plotter-meas-busy', new RegExp(`^${w.measuring} `));
    expect(`${area}: the Measurements tab after a zoom is busy with a rising percentage, then shows the tiles`, [
      ...measP,
      (await page.locator('[data-meas=amp]').count()) > 0 ? '' : 'no amplitude tile',
    ], `${JSON.stringify(rec.ids['plotter-meas-busy']?.pcts?.slice(0, 5))}…`);

    // 6. The Matrix tab.
    await clearRec(page);
    await openTab(page, 'matrix');
    await page.locator('[data-testid=plotter-multi-trace-matrix]').waitFor({ timeout: 10000 });
    await whenIdle(page, 30000);
    rec = await recorded(page);
    const matP = await placeProblems(page, rec, 'plotter-matrix-busy', new RegExp(`^${w.measuring} .* for the table`));
    expect(`${area}: the Matrix tab is busy with a rising percentage, then shows its row`, [
      ...matP,
      (await page.locator('[data-testid=plotter-multi-trace-matrix] tr[data-row-busy]').count()) === 0 ? '' : 'a row stayed busy',
    ], `${JSON.stringify(rec.ids['plotter-matrix-busy']?.pcts?.slice(0, 5))}…`);

    // 7. The Calculator: the edge counter, then a formula trace over 10 M samples.
    await clearRec(page);
    await openTab(page, 'calc');
    await page.locator('[data-testid=plotter-edges-result][data-state=done]').waitFor({ timeout: 60000 });
    rec = await recorded(page);
    const edgesSt = rec.status.find((s) => s.kind === 'edges');
    const name = await page.locator('[data-testid=plotter-calc-signal-chips] [data-ref]').first().getAttribute('data-ref');
    await clearRec(page);
    const expr = page.locator('[data-testid=plotter-calc-expr]');
    await expr.fill(`abs(${name} - 2*${name}) + ${name}/3 + abs(${name}*${name} - ${name}) + sqrt(abs(${name}))`);
    await expr.press('Enter');
    await waitFor(page, async () => (await recorded(page)).status.some((s) => s.kind === 'formula') && (await page.locator('[data-testid=plotter-calc-busy]').count()) === 0, 60000, 50);
    await whenIdle(page, 30000);
    rec = await recorded(page);
    const calc = rec.ids['plotter-calc-busy'];
    const fSt = rec.status.find((s) => s.kind === 'formula');
    expect(`${area}: the edge counter and a formula trace over 10 M samples are named on the status line; the formula's place is busy with its share, then gone`, [
      edgesSt && edgesSt.what.startsWith(w.edges) ? '' : `edges on the status line ${JSON.stringify(rec.status.slice(0, 2))}`,
      calc?.shown ? '' : `formula busy note ${JSON.stringify(calc)}`,
      calc && calc.texts.some((s) => s.startsWith(w.formula)) ? '' : `formula text ${JSON.stringify(calc?.texts)}`,
      calc && rising(calc.pcts) ? '' : `formula percentages ${JSON.stringify(calc?.pcts)}`,
      fSt && fSt.what.startsWith(w.formula) ? '' : `status ${JSON.stringify(fSt)}`,
      (await page.locator('[data-testid=plotter-calc-busy]').count()) === 0 ? '' : 'the formula note stayed',
    ], `edges "${edgesSt?.what}"; formula "${fSt?.what}" ${JSON.stringify(calc?.pcts?.slice(0, 6))}`);

    // 8. The Eye: its unit interval measured, the fold and the eye job; the Measurements tab's eye tiles busy.
    await openTab(page, 'measurements');
    await clearRec(page);
    await page.click('[data-testid=plotter-mode-eye]');
    await waitFor(page, async () => (await recorded(page)).ids['plotter-eye-metrics-busy'] !== undefined && (await page.locator('[data-testid=plotter-eye-metrics-busy]').count()) === 0, 60000, 100);
    await whenIdle(page, 60000);
    rec = await recorded(page);
    const eyeKinds = [...new Set(rec.status.flatMap((s) => s.kinds.split(' ')))];
    const eye = rec.ids['plotter-eye-metrics-busy'];
    expect(`${area}: switching to the Eye names the unit interval's edge count and the eye (or its fold) on the status line; the eye tiles are busy with a percentage, then shown`, [
      eyeKinds.includes('edges') && (eyeKinds.includes('eyeFold') || eyeKinds.includes('eye')) ? '' : `status kinds ${eyeKinds.join(', ')}`,
      eye?.shown && between(eye.pcts).length > 0 && rising(eye.pcts) ? '' : `eye busy ${JSON.stringify(eye)}`,
      (await page.locator('[data-testid=plotter-eye-metrics-busy]').count()) === 0 ? '' : 'the eye note stayed',
    ], `status kinds ${eyeKinds.join(', ')}; eye ${JSON.stringify(eye?.pcts?.slice(0, 5))}…`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** A short job (an 80 000-sample trace) shows nothing: no busy note shown, no status item. */
async function shortFlow(browser, base) {
  const area = 'progress';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    await record(page);
    const r0 = await openFiles(page, [squareCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the square wave did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    for (const tab of ['stats', 'measurements', 'matrix', 'calc']) {
      await openTab(page, tab);
      await whenIdle(page);
      await page.waitForTimeout(200);
    }
    const rec = await recorded(page);
    const shown = Object.entries(rec.ids).filter(([, v]) => v.shown).map(([k]) => k);
    expect(`${area}: short jobs (80 000 samples) show nothing: no busy note shown, no status item`, [
      shown.length === 0 ? '' : `shown: ${shown.join(', ')}`,
      rec.status.length === 0 ? '' : `status item: ${JSON.stringify(rec.status.slice(0, 2))}`,
    ], `${Object.keys(rec.ids).length} hidden busy notes, ${rec.status.length} status items`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runProgress(browser, base) {
  section('progress');
  await guard('progress: 10 M samples', () => bigFlow(browser, base, 'en'));
  await guard('progress: short jobs', () => shortFlow(browser, base));
}

export async function runProgressNb(browser, base) {
  section('progress nb');
  await guard('progressnb: 10 M samples', () => bigFlow(browser, base, 'nb'));
}
