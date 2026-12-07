// O2c: the eye's unit interval on the page (milestones-2.md O2 item 3). Areas "eyeui" and "eyeuinb" (the Norwegian
// words). Generated in the script and opened from memory: a 50 kHz sine and a 50 kHz square wave (CSV, 20 MS/s, 200
// periods; the square with 2 µs ramps and noise ±0.01):
// - Eye mode opened with defaults measures the UI: the sine's and, after the trace picker, the square's UI equals the
//   20 µs period within 0.1 %, the fit matches (the edges' circular spread a few % of the UI at most), from "period";
// - Half period on the square (offered: duty 50 %) folds at 10 µs, span 1, and the mask turned on goes in the opening
//   and passes; the SVG export draws "MASK PASS" with its badge clear of the legend at the upper-left and upper-right
//   legend positions;
// - a wrong UI typed (15 µs) shows the note on the dock and on the plot; "Use measured period" sets 20 µs and Undo
//   brings 15 µs back; Align to an edge after an offset typed puts a rising edge in the middle (one undo entry);
// - at the whole period the square has no opening: no badge, the reason note (oneLevel), no "MASK" in the SVG;
// - the busy note "Measuring the unit interval of …" with a percentage on a 10 M-sample WAV;
// - the owner's WFMSS16 pair by exact path: UI 20.000 µs ± 0.01 µs (a clock: "the period of"), the fit matches, and one
//   downscaled screenshot of the default eye and one of the half-period eye with the mask (SKIP where missing);
// - O2d: the switch to the Eye on the 10 M-sample WAV timed to the folded eye on the screen (under 3 s, notes while it
//   waits); the SerDes example (PRBS-7 NRZ) is data, its bit time within 0.5 % of 100 ps, "Use measured bit time";
// - O2e: on that switch the data core's longest step stays under 16 ms (the fold in steps), hover is answered while the
//   eye is folded, and the folding note shows its percentage.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, note, section, skip } from './lib.mjs';
import { rng, squareWav, trapezoid } from './ui-edges.mjs';
import { BROWSER, STAGE, choose, closeArea, frames, openArea, openFiles, optionsOf, readState, settle, showFigure, startExample, waitFor, whenIdle } from './ui-lib.mjs';

const FS = 20e6;
const P = 20e-6;
const N = Math.round(200 * P * FS);
const SHOTS = process.env.EYE_SHOTS || join(process.env.TEMP || process.env.TMPDIR || '.', 'plotter-eye-shots');

function csv(name, col, f) {
  const r = rng(name.length * 7 + 3);
  const rows = [`time,${col}`];
  for (let i = 0; i < N; i++) {
    const t = i / FS;
    rows.push(`${t.toPrecision(10)},${f(t, r).toFixed(5)}`);
  }
  return { name, mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}
const sineCsv = () => csv('eye-sine.csv', 'sine', (t, r) => Math.sin(2 * Math.PI * (t / P) + 0.7) + 0.01 * (2 * r() - 1));
const squareCsv = () => csv('eye-square.csv', 'square', (t, r) => trapezoid(t, P, 2e-6, 3.3e-6) + 0.01 * (2 * r() - 1));

const W = {
  en: { title: 'Unit interval', period: 'Measured: the period of', mismatch: 'does not match the signal', oneLevel: 'No mask: the eye holds one level', busy: 'Measuring the unit interval of', pass: 'MASK PASS' },
  nb: { title: 'Enhetsintervall', period: 'Målt: perioden til', mismatch: 'passer ikke med signalets periode', oneLevel: 'Ingen maske: øyet har bare ett nivå', busy: 'Måler enhetsintervallet til', pass: 'MASKE OK' },
};

const readSel = (page, sel) => page.locator(sel).first().evaluate((e) => ({ ...e.dataset, text: e.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null);
const DOCK = '[data-testid=plotter-eye-dock-controls]';
const near = (a, b, rel) => Number.isFinite(a) && Math.abs(a / b - 1) <= rel;

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

async function setField(page, id, text) {
  const f = page.locator(`[data-testid=${id}]`);
  await f.scrollIntoViewIfNeeded();
  await f.fill(text);
  await f.press('Enter');
}

/** Watches for `sel` (the busy note): seen, its words, the percentages shown. */
async function watchBusy(page, sel) {
  await page.evaluate((s) => {
    const w = { seen: false, text: '', pcts: [] };
    window.__eyeBusy = w;
    const look = () => {
      const b = document.querySelector(s);
      if (!b) return;
      w.seen = true;
      // textContent: a short job's note is laid out but hidden for its first 150 ms (O3a), and innerText is then empty.
      w.text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (b.dataset.progress !== '') w.pcts.push(Number(b.dataset.progress));
    };
    window.__eyeObs?.disconnect();
    window.__eyeObs = new MutationObserver(look);
    window.__eyeObs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  }, sel);
}
const busySeen = (page) => page.evaluate(() => { window.__eyeObs?.disconnect(); return window.__eyeBusy; });

/** Eye mode from the toolbar's mode menu; returns the state once the eye has a measured UI for `traceId` (or any). */
async function openEye(page, pred, ms = 20000) {
  const b = await readState(page);
  await choose(page.locator('[data-testid=plotter-mode-select]'), 'eye');
  return settle(page, b, (s) => s?.figure.mode === 'eye' && pred(s.figure.eye), ms);
}

/** The SVG export's text. */
async function exportSvg(page) {
  const modal = page.locator('[data-testid=plotter-export-modal]');
  await page.click('[data-testid=plotter-open-export]');
  await modal.waitFor({ timeout: 8000 });
  await page.click('[data-testid=export-fmt-svg]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-testid=export-download-btn]')]);
  mkdirSync(SHOTS, { recursive: true });
  const file = join(SHOTS, `eye-${Date.now()}.svg`);
  await dl.saveAs(file);
  await modal.locator('button', { hasText: /^(Cancel|Avbryt)$/ }).first().click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
  return readFileSync(file, 'utf8');
}

/** The boxes of a path's numbers (a rounded rectangle's `d`). */
function boxOf(d) {
  const n = (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
/** The mask badge's box (the path filled #059669 or #dc2626) and the legend's (the path with the shadow filter). */
function svgBoxes(svg) {
  const paths = [...svg.matchAll(/<path d="([^"]+)"([^>]*)\/>/g)];
  const badge = paths.find((p) => /fill="#(059669|dc2626)"/.test(p[2]) && !/stroke=/.test(p[2]));
  const legend = paths.find((p) => /filter="url\(#/.test(p[2]));
  return { badge: badge ? boxOf(badge[1]) : null, legend: legend ? boxOf(legend[1]) : null };
}
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function mainFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'eyeuinb' : 'eyeui';
  const w = W[lang];
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const r0 = await openFiles(page, [sineCsv(), squareCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the CSVs did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length >= 2 ? s : null; }, 8000, 100);
    if (!s0) throw new Error(`no autosave with two traces: ${JSON.stringify((await readState(page))?.traces)}`);
    const sine = s0.traces.find((t) => /sine/.test(t.label));
    const square = s0.traces.find((t) => /square/.test(t.label));
    if (!sine || !square) throw new Error(`traces ${s0.traces.map((t) => t.label).join(', ')}`);

    // 1. The sine: Eye mode with defaults measures the UI (the busy note, if any, in the page's words: since O2d the eye
    // is not folded while the edges are counted, so on 80 000 samples the count is done before a note shows).
    await watchBusy(page, '[data-testid=plotter-eye-stage-busy]');
    const e1 = await openEye(page, (e) => e.uiFrom === 'period' && e.uiTraceId === sine.id);
    const b1 = await busySeen(page);
    await openTab(page, 'measurements');
    const d1 = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r && r.fit ? r : null; }, 10000, 100);
    expect(`${area}: Eye mode opened on the 50 kHz sine with defaults sets the UI to its 20 µs period, which fits`, [
      e1.ok ? '' : `eye ${JSON.stringify(e1.state?.figure.eye)}`,
      near(e1.state?.figure.eye.uiPeriod, P, 1e-3) ? '' : `UI ${e1.state?.figure.eye.uiPeriod}`,
      d1?.fit === 'match' && Number(d1.spread) < 0.05 ? '' : `fit ${d1?.fit}, spread ${d1?.spread}`,
      !b1?.seen || b1.text.startsWith(`${w.busy} sine`) ? '' : `busy note ${JSON.stringify(b1)}`,
      (await readSel(page, '[data-testid=plotter-eye-dock]'))?.text.includes(w.title) ? '' : 'no "Unit interval" block in the dock',
      (await readSel(page, '[data-testid=plotter-eye-dock-ui-from]'))?.text.startsWith(w.period) ? '' : 'source not "measured"',
    ], `UI ${e1.state?.figure.eye.uiPeriod}, spread ${(Number(d1?.spread) * 100).toFixed(2)} % of the UI; busy ${b1?.seen ? `"${b1.text}"` : 'not shown'}`);
    if (nb) {
      // NB: the wrong UI's note and the whole-period mask's reason in Norwegian.
      await setField(page, 'plotter-eye-dock-ui', '15u');
      const mm = await waitFor(page, async () => (await readSel(page, '[data-testid=plotter-eye-dock-mismatch]'))?.text ?? null, 8000, 100);
      expect(`${area}: the note for a UI that does not match is in Norwegian`, [mm?.includes(w.mismatch) ? '' : `note "${mm}"`], mm);
      return;
    }

    // 2. The square through the trace picker: measured again for it.
    await showFigure(page);
    const b2 = await readState(page);
    const picker = page.locator('[data-testid=plotter-mode-trace]');
    await picker.scrollIntoViewIfNeeded();
    const opts = await optionsOf(picker);
    if (!opts.some((o) => o.value === square.id)) throw new Error(`the picker offers ${JSON.stringify(opts)}, not ${square.id}`);
    await page.waitForTimeout(150);
    await choose(picker, square.id);
    const e2 = await settle(page, b2, (s) => s.figure.eye.uiTraceId === square.id && s.figure.eye.uiFrom === 'period', 15000);
    const d2 = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r && r.fit && near(Number(r.period), P, 1e-2) ? r : null; }, 10000, 100);
    expect(`${area}: choosing the square wave measures its UI again: 20 µs within 0.1 %, one clean period`, [
      e2.ok ? '' : `eye ${JSON.stringify(e2.state?.figure.eye)}`,
      near(e2.state?.figure.eye.uiPeriod, P, 1e-3) ? '' : `UI ${e2.state?.figure.eye.uiPeriod}`,
      d2?.fit === 'match' && Number(d2.spread) < 0.05 ? '' : `fit ${d2?.fit}, spread ${d2?.spread}`,
      d2?.halfFits === 'true' ? '' : 'the half-period fold is not offered',
    ], `UI ${e2.state?.figure.eye.uiPeriod}, spread ${(Number(d2?.spread) * 100).toFixed(2)} %`);

    // 3. Half period, then the mask: in the opening, passing; the badge clear of the legend at two positions.
    const b3 = await readState(page);
    await page.click('[data-testid=plotter-eye-dock-fold-half]');
    const e3 = await settle(page, b3, (s) => s.figure.eye.uiFrom === 'half');
    await showFigure(page);
    const toggle = page.locator('[data-testid=plotter-eye-mask-toggle]');
    await toggle.scrollIntoViewIfNeeded();
    const b3m = await readState(page);
    await toggle.check();
    const e3m = await settle(page, b3m, (s) => s.figure.eye.mask?.enabled === true);
    const pass = await waitFor(page, async () => (await readSel(page, '[data-testid=plotter-eye-mask-badge]'))?.text ?? null, 15000, 100);
    const boxes = [];
    for (const pos of ['upper-left', 'upper-right']) {
      const bl = await readState(page);
      await showFigure(page);
      const lp = page.locator('[data-testid=plotter-legend-position]');
      await lp.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      await choose(lp, pos, { timeout: 8000 }).catch(async (e) => {
        await page.screenshot({ path: join(SHOTS, `eye-legend-fail-${pos}.png`) });
        throw e;
      });
      await settle(page, bl, (s) => s.figure.legendPos === pos);
      await whenIdle(page);
      const svg = await exportSvg(page);
      const bx = svgBoxes(svg);
      boxes.push({ pos, has: svg.includes(w.pass), ...bx, meet: bx.badge && bx.legend ? meets(bx.badge, bx.legend) : null });
    }
    expect(`${area}: Half period folds the square at 10 µs (span 1); the mask goes in the opening and passes`, [
      e3.ok && near(e3.state.figure.eye.uiPeriod, P / 2, 1e-3) && e3.state.figure.eye.uiSpan === 1 ? '' : `eye ${JSON.stringify(e3.state?.figure.eye)}`,
      e3m.ok && e3m.state.figure.eye.mask?.place === 'opening' ? '' : `mask ${JSON.stringify(e3m.state?.figure.eye.mask)}`,
      pass?.includes(w.pass) ? '' : `badge tile "${pass}"`,
    ], `UI ${e3.state?.figure.eye.uiPeriod}, mask ${JSON.stringify(e3m.state?.figure.eye.mask)}, "${pass}"`);
    expect(`${area}: the SVG export draws the PASS badge clear of the legend (upper left and upper right)`, boxes.map((b) => (b.has && b.badge && b.legend && b.meet === false ? '' : `${b.pos}: ${JSON.stringify(b)}`)), boxes.map((b) => `${b.pos}: badge ${JSON.stringify(b.badge)}, legend ${JSON.stringify(b.legend)}`).join('; '));

    // 4. A wrong UI: the note on the dock and the plot; Use measured period; Undo brings the typed UI back.
    await openTab(page, 'measurements');
    const b4 = await readState(page);
    await setField(page, 'plotter-eye-dock-ui', '15u');
    const e4 = await settle(page, b4, (s) => near(s.figure.eye.uiPeriod, 15e-6, 1e-9));
    const mm = await waitFor(page, async () => (await readSel(page, '[data-testid=plotter-eye-dock-mismatch]'))?.text ?? null, 8000, 100);
    const onPlot = await waitFor(page, async () => page.locator('[data-testid=plotter-eye-stage-mismatch]').isVisible(), 5000, 100);
    const b4f = await readState(page);
    await page.click('[data-testid=plotter-eye-dock-mismatch-fix]');
    const e4f = await settle(page, b4f, (s) => near(s.figure.eye.uiPeriod, P, 1e-3));
    const gone = await waitFor(page, async () => (await page.locator('[data-testid=plotter-eye-dock-mismatch]').count()) === 0, 5000, 100);
    const b4u = await readState(page);
    await page.click('[data-testid=plotter-undo]');
    const e4u = await settle(page, b4u, (s) => near(s.figure.eye.uiPeriod, 15e-6, 1e-9));
    expect(`${area}: a wrong UI (15 µs) shows the note; Use measured period sets 20 µs; Undo restores 15 µs`, [
      e4.ok && e4.state.figure.eye.uiFrom === 'visitor' ? '' : `typed: ${JSON.stringify(e4.state?.figure.eye)}`,
      mm?.includes(w.mismatch) && /20(\.0+)? µs/.test(mm) ? '' : `note "${mm}"`,
      onPlot ? '' : 'no note on the plot',
      e4f.ok && e4f.state.figure.eye.uiFrom === 'period' ? '' : `fixed: ${JSON.stringify(e4f.state?.figure.eye)}`,
      gone ? '' : 'the note stayed',
      e4u.ok ? '' : `undo: UI ${e4u.state?.figure.eye.uiPeriod}`,
    ], `note "${mm}"; fixed ${e4f.state?.figure.eye.uiPeriod}; undone ${e4u.state?.figure.eye.uiPeriod}`);

    // 5. Align to an edge after a typed offset (redo the fix first: whole period).
    await page.click('[data-testid=plotter-redo]');
    await settle(page, e4u.state, (s) => near(s.figure.eye.uiPeriod, P, 1e-3));
    const b5 = await readState(page);
    await setField(page, 'plotter-eye-dock-offset', '3u');
    await settle(page, b5, (s) => near(s.figure.eye.triggerOffset, 3e-6, 1e-9));
    const smeared = await readSel(page, DOCK);
    const b5a = await readState(page);
    await page.click('[data-testid=plotter-eye-dock-align]');
    const e5 = await settle(page, b5a, (s) => !near(s.figure.eye.triggerOffset, 3e-6, 1e-9));
    const d5 = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r?.fit === 'match' ? r : null; }, 5000, 100);
    const b5u = await readState(page);
    await page.click('[data-testid=plotter-undo]');
    const e5u = await settle(page, b5u, (s) => near(s.figure.eye.triggerOffset, 3e-6, 1e-9));
    expect(`${area}: Align to an edge sets the trigger offset that puts a rising edge mid-UI, as one undo entry`, [
      e5.ok ? '' : 'the offset did not change',
      d5 ? '' : `fit ${smeared?.fit}`,
      e5u.ok ? '' : `undo: ${e5u.state?.figure.eye.triggerOffset}`,
    ], `3 µs → ${e5.state?.figure.eye.triggerOffset}; undone ${e5u.state?.figure.eye.triggerOffset}`);

    // 6. The whole period of the square has no opening: no badge, the reason, no MASK in the SVG.
    await page.click('[data-testid=plotter-redo]');
    await whenIdle(page);
    const reason = await waitFor(page, async () => { const r = await readSel(page, '[data-testid=plotter-eye-mask-note]'); return r?.reason ? r : null; }, 10000, 100);
    const badgeTile = await page.locator('[data-testid=plotter-eye-mask-badge]').count();
    const svg = await exportSvg(page);
    expect(`${area}: with no opening (the square at its whole period) no mask badge, the reason note, no MASK in the SVG`, [
      reason?.reason === 'oneLevel' && reason.text.startsWith(w.oneLevel) ? '' : `note ${JSON.stringify(reason)}`,
      badgeTile === 0 ? '' : 'the badge tile is shown',
      !/MASK (PASS|FAIL)/.test(svg) ? '' : 'the SVG has a mask badge',
      !svgBoxes(svg).badge ? '' : 'the SVG has a badge box',
    ], reason?.text);
  } finally {
    await closeArea(area, context, page);
  }
}

/**
 * Times the switch to Eye mode from the page, every animation frame: when the measuring and folding notes are up,
 * when the UI chip shows a measured UI (`data-from` set) and when the core's shown frame is of the newest document
 * after it (`__plotter.revs()`, O2d), so the eye is on the screen. `window.__eyeT` holds the times (ms from the start).
 */
async function timeSwitch(page) {
  await page.evaluate(() => {
    const w = { t0: performance.now(), busy: [], fold: [], foldPcts: [], ui: null, uiValue: null, shown: null, done: false, gap: 0, last: null, hovers: [], hoverBusy: false };
    window.__eyeT = w;
    const tick = () => {
      const now = performance.now() - w.t0;
      const b = !!document.querySelector('[data-testid=plotter-eye-stage-busy]');
      const fe = document.querySelector('[data-testid=plotter-eye-stage-folding]');
      const f = !!fe;
      if (b) w.busy.push(Math.round(now));
      if (f) {
        w.fold.push(Math.round(now));
        if (fe.dataset.progress !== '') w.foldPcts.push(Number(fe.dataset.progress));
      }
      const c = document.querySelector('[data-testid=plotter-eye-chip-ui]');
      if (w.ui === null && c?.dataset.from) { w.ui = Math.round(now); w.uiValue = Number(c.dataset.ui); }
      const r = window.__plotter?.revs();
      // O2e: the eye is on the screen once a frame of the newest document with the whole eye is shown.
      if (w.ui !== null && r && r.shown >= r.posted && r.eyeComplete !== false && !b && !f) { w.shown = Math.round(now); w.done = true; return; }
      // O2e: the core answers hover while the eye is folded (one query in flight; its time from ask to answer).
      if (w.ui !== null && !w.hoverBusy && window.__plotter?.hover) {
        w.hoverBusy = true;
        const h0 = performance.now();
        window.__plotter.hover(300, 200).then(() => {
          w.hovers.push({ at: Math.round(h0 - w.t0), ms: Math.round((performance.now() - h0) * 10) / 10 });
          w.hoverBusy = false;
        });
      }
      // The longest stretch with no note while the eye is not on the screen yet.
      if (b || f) w.last = now;
      else if (w.last !== null && now - w.last > w.gap) w.gap = Math.round(now - w.last);
      if (now < 60000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** The busy note on a 10 M-sample trace while the period is measured; the switch timed (O2d: the fold is held until the UI is measured). */
async function busyFlow(browser, base) {
  const area = 'eyeui';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, [squareWav(10_000_000, 10_000_000)], 90000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await watchBusy(page, '[data-testid=plotter-eye-stage-busy]');
    await page.evaluate(() => window.__plotter.coreLongest());
    await timeSwitch(page);
    const t0 = Date.now();
    const e = await openEye(page, (eye) => eye.uiFrom === 'period', 60000);
    const ms = Date.now() - t0;
    const b = await busySeen(page);
    const mid = (b?.pcts ?? []).filter((p) => p > 0 && p < 100);
    const gone = await waitFor(page, async () => (await page.locator('[data-testid=plotter-eye-stage-busy]').count()) === 0, 5000, 100);
    expect('eyeui: on a 10 M-sample trace the plot says "Measuring the unit interval of …" with a percentage, then the UI is set', [
      b?.seen && /^Measuring the unit interval of /.test(b.text) ? '' : `busy ${JSON.stringify(b)}`,
      mid.length > 0 ? '' : `no percentage between 0 and 100 (${JSON.stringify(b?.pcts?.slice(0, 8))})`,
      e.ok && near(e.state.figure.eye.uiPeriod, P, 1e-3) ? '' : `eye ${JSON.stringify(e.state?.figure.eye)}`,
      gone ? '' : 'the busy note stayed',
    ], `"${b?.text}", ${mid.length} percentages, UI ${e.state?.figure.eye.uiPeriod} after ${ms} ms (with the autosave)`);
    // O2d: the whole switch, from the mode menu to the folded eye on the screen (about 10.4 s before O2d, 1.7 s after).
    const tw = await waitFor(page, () => page.evaluate(() => (window.__eyeT?.done ? window.__eyeT : null)), 30000, 100);
    const t0i = Date.now();
    await whenIdle(page, 30000);
    const idle = Date.now() - t0i;
    const longest = await page.evaluate(() => window.__plotter.coreLongest());
    const span = (l) => (l?.length ? `${l[0]}–${l[l.length - 1]} ms` : 'not shown');
    expect('eyeui: switching to the Eye on the 10 M-sample trace shows the folded eye within 3 s, with a note while it waits', [
      tw ? '' : 'the eye was not shown within 30 s',
      tw && tw.shown < 3000 ? '' : `shown after ${tw?.shown} ms`,
      tw && near(tw.uiValue, P, 1e-3) ? '' : `UI ${tw?.uiValue}`,
      tw && tw.busy.length > 0 ? '' : 'no measuring note',
    ], tw ? `UI set at ${tw.ui} ms, eye shown at ${tw.shown} ms; measuring note ${span(tw.busy)}, folding note ${span(tw.fold)}, longest stretch without a note ${tw.gap} ms; the dock's eye job idle ${idle} ms later` : '');
    // O2e: the fold in steps: the core's longest drain under 16 ms over the whole switch, hover answered while the eye
    // is folded (the slowest answer under 50 ms), and the folding note with its share done.
    const during = (tw?.hovers ?? []).filter((h) => h.at >= (tw.fold[0] ?? Infinity) && h.at <= tw.shown);
    const slowest = Math.max(0, ...(tw?.hovers ?? []).map((h) => h.ms));
    const pcts = (tw?.foldPcts ?? []).filter((p) => p > 0 && p < 100);
    expect("eyeui: the eye is folded in steps: the core's longest step under 16 ms, hover answered during the fold, the folding note with its percentage", [
      longest > 0 && longest < 16 ? '' : `longest core step ${longest} ms`,
      during.length >= 3 ? '' : `${during.length} hover answers while folding (${JSON.stringify(tw?.hovers?.slice(0, 6))})`,
      slowest < 50 ? '' : `slowest hover ${slowest} ms`,
      pcts.length > 0 ? '' : `no percentage on the folding note (${JSON.stringify(tw?.foldPcts?.slice(0, 8))})`,
    ], `longest core step ${longest} ms; ${during.length} hover answers while folding (of ${tw?.hovers?.length}), slowest ${slowest} ms; folding percentages ${pcts.length ? `${pcts[0]}–${pcts[pcts.length - 1]} %` : 'none'}`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** The owner's WFMSS16 (C3) by exact path: the default eye has UI 20.000 µs ± 0.01 µs and fits; two screenshots. */
async function ownerFlow(browser, base) {
  const files = ['WFMSS16.FXM', 'WFMSS16.FLT'].map((f) => join(MEAS, f));
  if (BROWSER === 'webkit' || !files.every((f) => existsSync(f))) return skip("eyeui: the owner's WFMSS16 eye opens at 20.000 µs", "the owner's capture folder is not on this machine (or WebKit)");
  const area = 'eyeui';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, files, 120000);
    if (!r0.done?.ok) throw new Error(`WFMSS16 did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    const e = await openEye(page, (eye) => eye.uiFrom === 'period', 60000);
    await openTab(page, 'measurements');
    const d = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r?.fit ? r : null; }, 30000, 100);
    const from = await readSel(page, '[data-testid=plotter-eye-dock-ui-from]');
    await whenIdle(page, 30000);
    await frames(page);
    mkdirSync(SHOTS, { recursive: true });
    const shot1 = join(SHOTS, 'wfmss16-eye-default.png');
    await page.locator(STAGE).screenshot({ path: shot1 });
    // The half-period eye with the mask in the opening.
    let shot2 = '';
    if (d?.halfFits === 'true') {
      const b = await readState(page);
      await page.click('[data-testid=plotter-eye-dock-fold-half]');
      await settle(page, b, (s) => s.figure.eye.uiFrom === 'half');
      await showFigure(page);
      const t = page.locator('[data-testid=plotter-eye-mask-toggle]');
      await t.scrollIntoViewIfNeeded();
      await t.check();
      await whenIdle(page, 30000);
      await frames(page);
      shot2 = join(SHOTS, 'wfmss16-eye-half-mask.png');
      await page.locator(STAGE).screenshot({ path: shot2 });
    }
    const ui = e.state?.figure.eye.uiPeriod;
    expect("eyeui: the owner's WFMSS16 eye opened with defaults has UI 20.000 µs ± 0.01 µs, a clock's period (O2d), and the fit matches", [
      e.ok && Math.abs(ui - 20e-6) <= 0.01e-6 ? '' : `UI ${ui}`,
      d?.fit === 'match' ? '' : `fit ${d?.fit}`,
      d?.kind === 'clock' && e.state?.figure.eye.uiFrom === 'period' && from?.text?.startsWith(W.en.period) ? '' : `kind ${d?.kind}, from "${from?.text}"`,
    ], `UI ${ui}, ${d?.kind}, "${from?.text}", spread ${(Number(d?.spread) * 100).toFixed(3)} % of the UI; shots ${shot1}${shot2 ? `, ${shot2}` : ''}`);
  } finally {
    await closeArea(area, context, page);
  }
}

/**
 * O2d: the SerDes example (10 Gbps PRBS-7 NRZ, UI 100 ps set by the example): the dock says data and measures the bit
 * time within 0.5 % of the generator's 100 ps (its rising-edge period is several bit times); "Use measured bit time"
 * sets it, from "bit", with the crossings at the UI's edges and the fit matching.
 */
async function serdesFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'eyeuinb' : 'eyeui';
  const w = W[lang];
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    await startExample(page, 1);
    const s0 = await readState(page);
    if (s0?.figure.mode !== 'eye' || !/10 Gbps/.test(s0?.traces?.[0]?.label ?? '')) throw new Error(`not the SerDes example: ${s0?.figure.mode}, ${s0?.traces?.[0]?.label}`);
    await openTab(page, 'measurements');
    const d = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r?.kind ? r : null; }, 20000, 100);
    const btn = page.locator('[data-testid=plotter-eye-dock-use-measured]');
    const label = (await btn.innerText().catch(() => '')).trim();
    const b = await readState(page);
    await btn.click();
    const e = await settle(page, b, (st) => st.figure.eye.uiFrom === 'bit', 5000);
    await whenIdle(page, 20000);
    const d2 = await waitFor(page, async () => { const r = await readSel(page, DOCK); return r?.fit ? r : null; }, 10000, 100);
    const from = await readSel(page, '[data-testid=plotter-eye-dock-ui-from]');
    const ui = e.state?.figure.eye.uiPeriod;
    expect(`${area}: the SerDes example is data: its bit time measured within 0.5 % of 100 ps, set by "${label}" with the crossings at the UI's edges`, [
      d?.kind === 'data' ? '' : `kind ${d?.kind}`,
      near(Number(d?.measured), 100e-12, 5e-3) ? '' : `measured ${d?.measured}`,
      Number(d?.period) > 2 * 100e-12 ? '' : `rising-edge period ${d?.period}`,
      e.ok && near(ui, 100e-12, 5e-3) ? '' : `eye ${JSON.stringify(e.state?.figure.eye)}`,
      from?.text?.startsWith(nb ? 'Målt: bittiden til' : 'Measured: the bit time of') ? '' : `from "${from?.text}"`,
      label === (nb ? 'Bruk målt bittid' : 'Use measured bit time') ? '' : `button "${label}"`,
      d2?.fit === 'match' ? '' : `fit ${d2?.fit} (spread ${d2?.spread})`,
    ], `measured ${d?.measured} s, rising-edge period ${d?.period} s, UI ${ui} s, offset ${e.state?.figure.eye.triggerOffset} s, spread ${(Number(d2?.spread) * 100).toFixed(2)} % of the UI, "${from?.text}" (${w.title})`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runEyeui(browser, base) {
  section('eyeui');
  await guard('eyeui: the sine and the square', () => mainFlow(browser, base, 'en'));
  await guard('eyeui: the SerDes example', () => serdesFlow(browser, base, 'en'));
  await guard('eyeui: the busy note on 10 M samples', () => busyFlow(browser, base));
  await guard("eyeui: the owner's WFMSS16", () => ownerFlow(browser, base));
  note('eyeui: the signals', `${N} samples at 20 MS/s, 200 periods of 20 µs; screenshots in ${SHOTS}`);
}

export async function runEyeuiNb(browser, base) {
  section('eyeui nb');
  await guard('eyeuinb: the sine', () => mainFlow(browser, base, 'nb'));
  await guard('eyeuinb: the SerDes example', () => serdesFlow(browser, base, 'nb'));
}
