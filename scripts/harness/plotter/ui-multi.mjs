// N5: several traces in Histogram and Eye (milestones-2.md N5). Areas "multi" and "multinb" (the Norwegian words).
// Generated in the script and opened from memory: one CSV of two square waves at 20 MS/s, `a` (50 kHz: period 20 µs,
// 0–1 V) and `b` (125 kHz: period 8 µs, 0.5–2.5 V), 2 µs and 0.8 µs ramps, noise ±0.01 V:
// - Histogram: ticking b under "Also show" draws both (the SVG export has each trace's bars and its dashed ±σ lines in
//   its colour) and the dock's per-trace table holds each trace's mean, σ (n − 1), min, max and count equal to the same
//   numbers computed here from the CSV's values; "One trace" is the way back, and Undo brings b back (one step each);
// - Eye: ticking b adds a lane beside a's, each with its own UI measured on its own trace (a 20 µs, b 8 µs, within
//   0.1 %); Half period in each lane's dock box and the mask turned on: each lane's mask in its own opening and PASS,
//   two badges in the SVG export, each clear of the legend, two persistence pictures; at phone width the lanes stack;
// - the owner's WFMSS16 and WFMSS17 pairs by exact path: the two-trace eye shows both lanes at UI 20.000 µs (SKIP
//   where missing).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, note, section, skip } from './lib.mjs';
import { rng, trapezoid } from './ui-edges.mjs';
import { BROWSER, STAGE, choose, closeArea, frames, openArea, openFiles, readState, settle, showFigure, valueOf, waitFor, whenIdle } from './ui-lib.mjs';

const FS = 20e6;
const PA = 20e-6;
const PB = 8e-6;
const N = Math.round(100 * PA * FS);
const SHOTS = process.env.MULTI_SHOTS || join(process.env.TEMP || process.env.TMPDIR || '.', 'plotter-multi-shots');

/** The CSV and the values as written (what the page reads). */
function signals() {
  const r = rng(53);
  const rows = ['time,a,b'];
  const a = new Float64Array(N);
  const b = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t = i / FS;
    const va = (trapezoid(t, PA, 2e-6, 3.3e-6) + 0.01 * (2 * r() - 1)).toFixed(5);
    const vb = (0.5 + 2 * trapezoid(t, PB, 0.8e-6, 1.1e-6) + 0.01 * (2 * r() - 1)).toFixed(5);
    a[i] = Number(va);
    b[i] = Number(vb);
    rows.push(`${t.toPrecision(10)},${va},${vb}`);
  }
  return { file: { name: 'multi.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') }, a, b };
}

/** Mean, σ (n − 1), min, max and count, computed here independently (two passes in float64). */
function stats(y) {
  let s = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of y) {
    s += v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const mean = s / y.length;
  let m2 = 0;
  for (const v of y) m2 += (v - mean) ** 2;
  return { mean, std: Math.sqrt(m2 / (y.length - 1)), min: lo, max: hi, count: y.length };
}

const W = {
  en: { also: 'Also show', one: 'One trace', mean: 'Mean', lane: 'Unit interval of b' },
  nb: { also: 'Vis også', one: 'Ett spor', mean: 'Middel', lane: 'Enhetsintervall for b' },
};

const readSel = (page, sel) => page.locator(sel).first().evaluate((e) => ({ ...e.dataset, text: e.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null);
const near = (a, b, rel) => Number.isFinite(a) && Math.abs(a / b - 1) <= rel;

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

async function setMode(page, mode, pred = () => true, ms = 20000) {
  const b = await readState(page);
  await choose(page.locator('[data-testid=plotter-mode-select]'), mode);
  return settle(page, b, (s) => s?.figure.mode === mode && pred(s.figure), ms);
}

/**
 * Chooses `id` as the mode's first trace (the list in Inspector › Figure › Mode; with one trace only it changes). With
 * no trace chosen yet the list shows one (the first of its own order), so another is chosen first to set `traceId`.
 */
async function first(page, id, other, pred) {
  await showFigure(page);
  const sel = page.locator('[data-testid=plotter-mode-trace]');
  await sel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  if ((await valueOf(sel)) === id) {
    const b0 = await readState(page);
    await choose(sel, other);
    await settle(page, b0, () => true, 8000);
    await page.waitForTimeout(150);
  }
  const b = await readState(page);
  await choose(sel, id);
  await settle(page, b, (s) => pred(s.figure), 20000);
}

/** Ticks or unticks `id` under "Also show" (Inspector › Figure › Mode). */
async function tick(page, id, on) {
  await showFigure(page);
  const box = page.locator(`[data-testid=plotter-mode-trace-${id}]`);
  await box.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  if (on) await box.check();
  else await box.uncheck();
}

async function exportSvg(page, tag) {
  const modal = page.locator('[data-testid=plotter-export-modal]');
  await page.click('[data-testid=plotter-open-export]');
  await modal.waitFor({ timeout: 8000 });
  await page.click('[data-testid=export-fmt-svg]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-testid=export-download-btn]')]);
  mkdirSync(SHOTS, { recursive: true });
  const file = join(SHOTS, `multi-${tag}-${Date.now()}.svg`);
  await dl.saveAs(file);
  await modal.locator('button', { hasText: /^(Cancel|Avbryt)$/ }).first().click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
  return readFileSync(file, 'utf8');
}

function boxOf(d) {
  const n = (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
/** Every mask badge's box (paths filled #059669 or #dc2626 without a stroke) and the legend's (the shadowed path). */
function svgBoxes(svg) {
  const paths = [...svg.matchAll(/<path d="([^"]+)"([^>]*)\/>/g)];
  const badges = paths.filter((p) => /fill="#(059669|dc2626)"/.test(p[2]) && !/stroke=/.test(p[2])).map((p) => boxOf(p[1]));
  const legend = paths.find((p) => /filter="url\(#/.test(p[2]));
  return { badges, legend: legend ? boxOf(legend[1]) : null };
}
const meets = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const count = (s, re) => (s.match(re) ?? []).length;

async function mainFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'multinb' : 'multi';
  const w = W[lang];
  const sig = signals();
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const r0 = await openFiles(page, [sig.file], 30000);
    if (!r0.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length >= 2 ? s : null; }, 8000, 100);
    if (!s0) throw new Error('no autosave with two traces');
    const A = s0.traces.find((t) => t.label === 'a' || /\ba$/.test(t.label));
    const B = s0.traces.find((t) => t.label === 'b' || /\bb$/.test(t.label));
    if (!A || !B) throw new Error(`traces ${s0.traces.map((t) => t.label).join(', ')}`);

    // 1. Histogram of a and b: both drawn, the table's numbers.
    await setMode(page, 'histogram');
    await first(page, A.id, B.id, (f) => f.histogram.traceId === A.id);
    await showFigure(page);
    const also = await readSel(page, '[data-testid=plotter-mode-traces]');
    const b1 = await readState(page);
    await tick(page, B.id, true);
    const h1 = await settle(page, b1, (s) => s.figure.histogram.moreTraceIds?.[0] === B.id, 8000);
    await openTab(page, 'measurements');
    const rows = await waitFor(page, async () => {
      const ra = await readSel(page, `[data-testid=plotter-hist-stats-${A.id}]`);
      const rb = await readSel(page, `[data-testid=plotter-hist-stats-${B.id}]`);
      return ra?.mean && rb?.mean ? [ra, rb] : null;
    }, 15000, 100);
    const head = (await readSel(page, '[data-testid=plotter-hist-stats]'))?.text ?? '';
    const bad = [];
    for (const [row, y, name] of [[rows?.[0], sig.a, 'a'], [rows?.[1], sig.b, 'b']]) {
      const ref = stats(y);
      if (!row) {
        bad.push(`no row for ${name}`);
        continue;
      }
      for (const k of ['mean', 'std', 'min', 'max']) {
        // The page keeps the CSV's values as float32 or float64 (P2c): within float32's step of the range.
        if (Math.abs(Number(row[k]) - ref[k]) > 1e-6 * (ref.max - ref.min) + 1e-7) bad.push(`${name} ${k} ${row[k]} vs ${ref[k]}`);
      }
      if (Number(row.count) !== ref.count) bad.push(`${name} count ${row.count} vs ${ref.count}`);
    }
    expect(`${area}: two traces in Histogram: b ticked under "${w.also}", the per-trace table equals mean, σ, min, max and count computed from the CSV`, [
      also?.text.includes(w.also) || (await page.locator('text=' + w.also).count()) > 0 ? '' : `no "${w.also}"`,
      h1.ok ? '' : `histogram ${JSON.stringify(h1.state?.figure.histogram)}`,
      head.includes(w.mean) ? '' : `table head "${head.slice(0, 80)}"`,
      ...bad,
    ], rows ? rows.map((r) => `mean ${Number(r.mean).toFixed(6)}, σ ${Number(r.std).toFixed(6)}, n ${r.count}`).join('; ') : 'no rows');
    if (!nb) {
      await whenIdle(page);
      const svg = await exportSvg(page, 'hist');
      const ca = A.color.toLowerCase();
      const cb = B.color.toLowerCase();
      const bars = (c) => count(svg.toLowerCase(), new RegExp(`<(rect|path)[^>]*fill="${c}"[^>]*fill-opacity`, 'g'));
      const dashed = (c) => count(svg.toLowerCase(), new RegExp(`<path[^>]*stroke="${c}"[^>]*stroke-dasharray`, 'g'));
      expect(`${area}: the SVG export of the two-trace histogram draws each trace's translucent bars and its dashed mean ± σ`, [
        bars(ca) >= 2 && bars(cb) >= 2 ? '' : `bars a ${bars(ca)}, b ${bars(cb)}`,
        dashed(ca) >= 1 && dashed(cb) >= 1 ? '' : `±σ a ${dashed(ca)}, b ${dashed(cb)}`,
      ], `bars ${bars(ca)} + ${bars(cb)}, ±σ paths ${dashed(ca)} + ${dashed(cb)}`);
    }

    // 2. The way back to one trace, and Undo.
    await showFigure(page);
    const b2 = await readState(page);
    const oneBtn = page.locator('[data-testid=plotter-mode-one-trace]');
    await oneBtn.scrollIntoViewIfNeeded();
    const oneText = (await oneBtn.innerText()).trim();
    await oneBtn.click();
    const h2 = await settle(page, b2, (s) => !s.figure.histogram.moreTraceIds, 8000);
    const b2u = await readState(page);
    await page.click('[data-testid=plotter-undo]');
    const h2u = await settle(page, b2u, (s) => s.figure.histogram.moreTraceIds?.[0] === B.id, 8000);
    expect(`${area}: "${w.one}" shows one trace again (one undo step), Undo brings b back`, [
      oneText === w.one ? '' : `button "${oneText}"`,
      h2.ok ? '' : `after one trace ${JSON.stringify(h2.state?.figure.histogram)}`,
      h2u.ok ? '' : `after undo ${JSON.stringify(h2u.state?.figure.histogram)}`,
    ]);

    // 3. Eye: a's lane measured, b ticked: its own lane measured on b.
    await setMode(page, 'eye', (f) => f.eye.uiFrom === 'period', 20000);
    await first(page, A.id, B.id, (f) => f.eye.traceId === A.id && f.eye.uiTraceId === A.id && f.eye.uiFrom === 'period');
    const e3 = { ok: true, state: await readState(page) };
    const b3 = await readState(page);
    await tick(page, B.id, true);
    const e3b = await settle(page, b3, (s) => s.figure.eye.lanes?.[0]?.traceId === B.id && s.figure.eye.lanes[0].uiFrom === 'period', 20000);
    const lane = e3b.state?.figure.eye.lanes?.[0];
    await whenIdle(page, 20000);
    await frames(page);
    const chipA = await readSel(page, '[data-testid=plotter-eye-chip-ui]');
    const chipB = await readSel(page, `[data-testid=plotter-eye-lane-chip-ui-${B.id}]`);
    const posA = await page.locator('[data-testid=plotter-eye-chips]').boundingBox().catch(() => null);
    const posB = await page.locator(`[data-testid=plotter-eye-lane-chips-${B.id}]`).boundingBox().catch(() => null);
    await openTab(page, 'measurements');
    const laneBox = await waitFor(page, async () => readSel(page, `[data-testid=plotter-eye-lane-${B.id}]`), 8000, 100);
    expect(`${area}: two traces in Eye: a lane each, side by side, each UI measured on its own trace (a 20 µs, b 8 µs within 0.1 %)`, [
      e3.ok ? '' : `eye ${JSON.stringify(e3.state?.figure.eye)}`,
      e3b.ok ? '' : `lanes ${JSON.stringify(e3b.state?.figure.eye.lanes)}`,
      near(e3b.state?.figure.eye.uiPeriod, PA, 1e-3) ? '' : `a's UI ${e3b.state?.figure.eye.uiPeriod}`,
      near(lane?.uiPeriod, PB, 1e-3) ? '' : `b's UI ${lane?.uiPeriod}`,
      near(Number(chipA?.ui), PA, 1e-3) && near(Number(chipB?.ui), PB, 1e-3) ? '' : `chips ${chipA?.ui} ${chipB?.ui}`,
      posA && posB && posB.x > posA.x + 100 && Math.abs(posB.y - posA.y) < 4 ? '' : `chips at ${JSON.stringify(posA)} and ${JSON.stringify(posB)}`,
      laneBox?.text.includes(w.lane) ? '' : `dock lane box "${laneBox?.text?.slice(0, 60)}"`,
    ], `a ${e3b.state?.figure.eye.uiPeriod}, b ${lane?.uiPeriod}`);
    if (nb) return;

    // 4. Half period in each lane, the mask on: each in its own opening, two badges clear of the legend in the SVG.
    const b4 = await readState(page);
    await page.click('[data-testid=plotter-eye-dock-fold-half]');
    await settle(page, b4, (s) => s.figure.eye.uiFrom === 'half', 8000);
    const b4b = await readState(page);
    const halfB = page.locator(`[data-testid=plotter-eye-lane-${B.id}-fold-half]`);
    await halfB.scrollIntoViewIfNeeded();
    await halfB.click();
    const e4 = await settle(page, b4b, (s) => s.figure.eye.lanes?.[0]?.uiFrom === 'half', 8000);
    await showFigure(page);
    const toggle = page.locator('[data-testid=plotter-eye-mask-toggle]');
    await toggle.scrollIntoViewIfNeeded();
    const b4m = await readState(page);
    await toggle.check();
    await settle(page, b4m, (s) => s.figure.eye.mask?.enabled === true, 8000);
    await openTab(page, 'measurements');
    const passB = await waitFor(page, async () => { const r = await readSel(page, `[data-testid=plotter-eye-lane-${B.id}-metrics]`); return r?.mask ? r : null; }, 15000, 100);
    await whenIdle(page, 20000);
    const svg = await exportSvg(page, 'eye');
    const { badges, legend } = svgBoxes(svg);
    const half = Number(svg.match(/<svg[^>]*width="([\d.]+)"/)?.[1] ?? 0) / 2;
    expect(`${area}: Half period in both lanes with the mask: each in its own opening and PASS; the SVG has two pictures and two badges, one per lane, clear of the legend`, [
      near(e4.state?.figure.eye.uiPeriod, PA / 2, 1e-3) && near(e4.state?.figure.eye.lanes?.[0]?.uiPeriod, PB / 2, 1e-3) ? '' : `UIs ${e4.state?.figure.eye.uiPeriod} ${e4.state?.figure.eye.lanes?.[0]?.uiPeriod}`,
      passB?.mask === 'pass' ? '' : `lane b mask ${passB?.mask}`,
      count(svg, /MASK PASS/g) === 2 ? '' : `${count(svg, /MASK PASS/g)} "MASK PASS"`,
      count(svg, /href="data:image\/png;base64,/g) >= 2 ? '' : `${count(svg, /href="data:image\/png/g)} pictures`,
      badges.length === 2 && badges.some((b) => b.x < half) && badges.some((b) => b.x > half) ? '' : `badges ${JSON.stringify(badges)}`,
      legend && badges.every((b) => !meets(b, legend)) ? '' : `legend ${JSON.stringify(legend)} meets a badge`,
    ], `badges ${badges.map((b) => `${b.x.toFixed(0)},${b.y.toFixed(0)}`).join(' / ')}; legend ${legend ? `${legend.x.toFixed(0)},${legend.y.toFixed(0)}` : '—'}`);

    // 5. Phone width: the lanes stack.
    await page.setViewportSize({ width: 390, height: 844 });
    await whenIdle(page, 20000);
    await frames(page, 6);
    const pa = await page.locator('[data-testid=plotter-eye-chips]').boundingBox().catch(() => null);
    const pb = await page.locator(`[data-testid=plotter-eye-lane-chips-${B.id}]`).boundingBox().catch(() => null);
    mkdirSync(SHOTS, { recursive: true });
    await page.locator(STAGE).screenshot({ path: join(SHOTS, 'multi-eye-phone.png') }).catch(() => {});
    expect(`${area}: at phone width the eye's lanes are stacked`, [pa && pb && pb.y > pa.y + 20 && Math.abs(pb.x - pa.x) < 4 ? '' : `chips at ${JSON.stringify(pa)} and ${JSON.stringify(pb)}`]);
  } finally {
    await closeArea(area, context, page);
  }
}

/** The owner's WFMSS16 and WFMSS17 pairs by exact path: the two-trace eye at UI 20.000 µs in both lanes. */
async function ownerFlow(browser, base) {
  const files = ['WFMSS16.FXM', 'WFMSS16.FLT', 'WFMSS17.FXM', 'WFMSS17.FLT'].map((f) => join(MEAS, f));
  if (BROWSER === 'webkit' || !files.every((f) => existsSync(f))) return skip("multi: the owner's WFMSS16 and WFMSS17 in two eye lanes", "the owner's capture folder is not on this machine (or WebKit)");
  const area = 'multi';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, files, 120000);
    if (!r0.done?.ok) throw new Error(`WFMSS16/17 did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    const s0 = await waitFor(page, async () => { const s = await readState(page); return s?.traces?.length >= 2 ? s : null; }, 20000, 200);
    if (!s0) throw new Error(`traces ${JSON.stringify((await readState(page))?.traces?.map((t) => t.label))}`);
    await setMode(page, 'eye', (f) => f.eye.uiFrom === 'period', 60000);
    const [one, other] = s0.traces;
    await first(page, one.id, other.id, (f) => f.eye.traceId === one.id && f.eye.uiTraceId === one.id && f.eye.uiFrom === 'period');
    const e1 = { ok: true, state: await readState(page) };
    const b = await readState(page);
    await tick(page, other.id, true);
    const e2 = await settle(page, b, (s) => s.figure.eye.lanes?.[0]?.traceId === other.id && s.figure.eye.lanes[0].uiFrom !== undefined, 60000);
    await whenIdle(page, 60000);
    await frames(page);
    mkdirSync(SHOTS, { recursive: true });
    const shot = join(SHOTS, 'wfmss16-17-two-lanes.png');
    await page.locator(STAGE).screenshot({ path: shot });
    const uiA = e2.state?.figure.eye.uiPeriod;
    const uiB = e2.state?.figure.eye.lanes?.[0]?.uiPeriod;
    expect("multi: the owner's WFMSS16 and WFMSS17 in two eye lanes, both at UI 20.000 µs ± 0.01 µs", [
      e1.ok ? '' : `first lane ${JSON.stringify(e1.state?.figure.eye)}`,
      e2.ok ? '' : `second lane ${JSON.stringify(e2.state?.figure.eye.lanes)}`,
      Math.abs(uiA - 20e-6) <= 1e-8 ? '' : `first UI ${uiA}`,
      Math.abs(uiB - 20e-6) <= 1e-8 ? '' : `second UI ${uiB}`,
    ], `${s0.traces.map((t) => t.label).join(' and ')}: ${(uiA * 1e6).toFixed(5)} µs and ${(uiB * 1e6).toFixed(5)} µs (${e2.state?.figure.eye.lanes?.[0]?.uiFrom}); ${shot}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runMulti(browser, base) {
  section('multi');
  await guard('multi: two traces in Histogram and Eye', () => mainFlow(browser, base, 'en'));
  await guard("multi: the owner's WFMSS16 and WFMSS17", () => ownerFlow(browser, base));
  note('multi: the signals', `${N} samples at 20 MS/s: a 50 kHz, b 125 kHz square waves; files in ${SHOTS}`);
}

export async function runMultiNb(browser, base) {
  section('multi nb');
  await guard('multinb: two traces in Histogram and Eye', () => mainFlow(browser, base, 'nb'));
}
