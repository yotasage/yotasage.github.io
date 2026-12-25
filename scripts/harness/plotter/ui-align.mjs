// N4b: comparing captures on the page (ux.md §8, docs/plotter/notes-N4.md "N4b"). Areas "align" and "alignnb":
// - the fixture pair of check-align.mjs (an irregular pulse train at 1 ns and a copy at 0.4 ns delayed by 41.77 ns,
//   noise 0.02 V RMS) opened as two CSV files: the Inspector's "Align to…" opens the dialog on "late" with "ref" as the
//   reference; the edge and the cross-correlation previews both say "Moves late by …" within one sample (1 ns) of
//   −41.77 ns (ρ near 1); Apply sets the X offset; "Add difference" adds ref − late, whose RMS on the reference's
//   samples is below 0.035 V (two traces of 0.02 V noise: 0.028); a further offset of 20 ns typed in the Inspector
//   makes it large and undo brings it back (it follows); Reset alignment takes the offset away, undo puts it back;
//   undo of the Apply takes it away, redo puts it back;
// - tfmag(vin, vout) of an RC filter (τ = 4 samples, white noise, 65 536 samples at 1 MS/s) typed in the Calculator
//   opens over the frequency (log X) with the time traces hidden and the note; at 0.05 and 0.2 × the sample rate it is
//   within 0.1 dB of the exact response; "Show the time traces" brings them back; the own-X chips with their help;
// - the busy note with Cancel and Run again on two 10 M-sample WAVs (cross-correlation of the whole traces);
// - the dialog at 390 px fits the width;
// - the owner's WFMSS16 (C3) and WFMSS17 (C4) by exact path (one capture, a differential pair; N4c): the opposite
//   slope is pre-selected and, as they are two files, the note says the files do not tell whether one capture made
//   them (BL237); every edge pair gives a remaining skew under 0.2 % of the
//   period over about 399 pairs; the first edge alone lies within 0.05 µs of it; the same slope moves C4 by
//   −10.008 µs ± 10 ns with the half-period warning (SKIP where missing).
// - BL237: two CSV files of two captures with the same stored time axis are not called one capture (the note says
//   the files do not tell, and what the shift is in either case); the two channels of one file are.
// "alignnb": the pair's flow with the Norwegian words.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, note, rng, section, skip } from './lib.mjs';
import { squareWav } from './ui-edges.mjs';
import { BROWSER, choose, closeArea, openArea, openFiles, readState, settle, waitFor, whenIdle } from './ui-lib.mjs';

const DT = 1e-9;
const DELAY = 41.77;
const NOISE = 0.02;
const W = {
  en: { moves: 'Moves late by', moved: 'Moved late by', diff: 'Add difference ref − late', show: 'Show the time traces', busy: 'Correlating', freq: 'drawn over the frequency' },
  nb: { moves: 'Flytter late med', moved: 'Flyttet late med', diff: 'Legg til differansen ref − late', show: 'Vis kurvene over tid', busy: 'Korrelerer', freq: 'tegnes over frekvensen' },
};
const nbPrep = async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));

/** Edges of a pulse train with irregular widths and gaps (60–360 samples), from sample 200 to `span` (check-align.mjs). */
function pulseEdges(seed, span) {
  const r = rng(seed);
  const e = [];
  for (let t = 200; t < span; t += 60 + Math.floor(r() * 300)) e.push(t);
  return e;
}

/** The pulse train at t = i·dt − delay reference samples: 0/1 with 6-sample linear edges, uniform noise of RMS `noise`. */
function pulseCsv(name, edges, n, dt, delay, noise, seed) {
  const r = rng(seed);
  const amp = noise * Math.sqrt(12);
  const rows = [`time,${name}`];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = i * dt - delay;
    while (j < edges.length && edges[j] <= t) j++;
    const base = j & 1;
    let val = base;
    if (j > 0 && t - edges[j - 1] < 3) val = 1 - base + (2 * base - 1) * (0.5 + (t - edges[j - 1]) / 6);
    else if (j < edges.length && edges[j] - t < 3) val = base + (1 - 2 * base) * (0.5 - (edges[j] - t) / 6);
    rows.push(`${(i * dt * DT).toPrecision(10)},${(val + amp * (r() - 0.5)).toFixed(5)}`);
  }
  return { name: `align-${name}.csv`, mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

function pairFiles() {
  const edges = pulseEdges(13, 20000);
  return [pulseCsv('ref', edges, 20000, 1, 0, NOISE, 1), pulseCsv('late', edges, 50000, 0.4, DELAY, NOISE, 2)];
}

const TAU = 4;
const N_RC = 65536;
const FS_RC = 1e6;
/** White noise into a first-order RC filter (exact discretization with a held input, τ = 4 samples). */
function rcCsv() {
  const r = rng(7);
  const a = Math.exp(-1 / TAU);
  const rows = ['time,vin,vout'];
  let y = 0;
  for (let i = 0; i < N_RC; i++) {
    const x = r() - 0.5;
    rows.push(`${(i / FS_RC).toPrecision(10)},${x.toFixed(6)},${y.toFixed(6)}`);
    y = a * y + (1 - a) * x;
  }
  return { name: 'align-rc.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}
/** |H| in dB of that filter at frequency f. */
function rcDb(f) {
  const a = Math.exp(-1 / TAU);
  const w = (2 * Math.PI * f) / FS_RC;
  return 20 * Math.log10((1 - a) / Math.sqrt(1 - 2 * a * Math.cos(w) + a * a));
}

const preview = (page, want = () => true, ms = 30000) =>
  waitFor(page, () => page.evaluate(() => {
    const e = document.querySelector('[data-testid=plotter-align-preview]');
    if (!e || (e.dataset.state !== 'done' && e.dataset.state !== 'failed')) return null;
    return { state: e.dataset.state, shift: Number(e.dataset.shift), offset: Number(e.dataset.offset), rho: e.dataset.rho === '' ? null : Number(e.dataset.rho), reason: e.dataset.reason, text: e.textContent };
  }).then((v) => (v && want(v) ? v : null)), ms, 100);

/** RMS of a formula's values over a dataset's times (the middle, finite values), through the page's data core. */
const rmsOf = (page, expr, ds, ids) =>
  page.evaluate(async ([e, d, i]) => {
    const v = await window.__plotter.formula(e, d, i);
    let s = 0;
    let n = 0;
    for (let i = 100; i < v.length - 100; i++) if (Number.isFinite(v[i])) { s += v[i] * v[i]; n++; }
    return n ? Math.sqrt(s / n) : NaN;
  }, [expr, ds, ids]);

async function inspect(page, i) {
  await page.evaluate(() => document.querySelector('[data-testid=sidebar-tab-traces]')?.click());
  await page.locator('[data-testid=plotter-trace-inspect]').nth(i).click();
  await page.waitForSelector('[data-testid=plotter-inspector-xoffset]', { timeout: 8000 });
}

async function openAlign(page, i) {
  await inspect(page, i);
  await page.locator('[data-testid=plotter-inspector-align]').click();
  await page.locator('[data-testid=plotter-align-modal]').waitFor({ timeout: 10000 });
}

const offsetOf = (st, label) => st?.traces?.find((t) => t.label === label)?.xOffset ?? 0;

async function pairFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const w = W[lang];
  const area = nb ? 'alignnb' : 'align';
  const { context, page } = await openArea(browser, base, area, { start: 'keep', ...(nb ? { prepare: nbPrep } : {}) });
  try {
    const r0 = await openFiles(page, pairFiles(), 60000);
    if (!r0.done?.ok) throw new Error(`the pair did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 30000);
    const st0 = (await settle(page, null, (st) => (st?.traces?.length ?? 0) >= 2, 4000)).state;
    const iLate = st0.traces.findIndex((t) => t.label === 'late');
    const refDs = st0.traces.find((t) => t.label === 'ref')?.datasetId;
    const ids = [...new Set(st0.traces.map((t) => t.datasetId))];
    if (!refDs) throw new Error(`no ref trace: ${JSON.stringify(st0.traces.map((t) => [t.label, t.datasetId]))}`);
    await openAlign(page, iLate);
    const want = -DELAY * DT;
    const edge = await preview(page);
    await page.click('[data-testid=plotter-align-method-xcorr]');
    const xc = await preview(page, (v) => v.rho !== null);
    const errE = edge ? (edge.shift - want) / DT : NaN;
    const errX = xc ? (xc.shift - want) / DT : NaN;
    expect(`${area}: the edge and the cross-correlation previews move late within one sample of −41.77 ns ("${w.moves} …")`, [
      edge?.state === 'done' ? '' : `edge preview ${JSON.stringify(edge)}`,
      Math.abs(errE) <= 1 ? '' : `edge error ${errE} samples`,
      xc?.state === 'done' ? '' : `xcorr preview ${JSON.stringify(xc)}`,
      Math.abs(errX) <= 1 ? '' : `xcorr error ${errX} samples`,
      xc && xc.rho > 0.9 ? '' : `ρ ${xc?.rho}`,
      edge?.text.includes(w.moves) && xc?.text.includes(w.moves) && /ρ = /.test(xc.text) ? '' : `text "${edge?.text}" / "${xc?.text}"`,
    ], `edge ${errE.toFixed(3)}, xcorr ${errX.toFixed(3)} samples, ρ ${xc?.rho?.toFixed(4)}: "${xc?.text}"`);

    // Apply: the X offset, the "Moved" panel; then the difference.
    const before = await readState(page);
    await page.click('[data-testid=plotter-align-apply]');
    const ap = await settle(page, before, (s) => Math.abs(offsetOf(s, 'late') - (xc?.offset ?? NaN)) < 1e-15, 4000);
    const movedText = (await page.locator('[data-testid=plotter-align-applied]').textContent({ timeout: 4000 }).catch(() => '')) ?? '';
    const diffBtn = (await page.locator('[data-testid=plotter-align-diff]').textContent().catch(() => '')) ?? '';
    await page.click('[data-testid=plotter-align-diff]');
    const withDiff = await settle(page, ap.state, (s) => s?.traces?.some((t) => t.label === 'ref − late'), 8000);
    await whenIdle(page, 20000);
    const rms0 = await rmsOf(page, '"ref − late"', refDs, ids);
    expect(`${area}: Apply sets late's X offset, says "${w.moved} …"; "${w.diff}" adds the difference, RMS below the noise (< 0.035 V)`, [
      ap.ok ? '' : `xOffset ${offsetOf(ap.state, 'late')} (want ${xc?.offset})`,
      movedText.includes(w.moved) ? '' : `applied "${movedText}"`,
      diffBtn.includes(w.diff) ? '' : `button "${diffBtn}"`,
      withDiff.ok ? '' : 'no difference trace',
      rms0 < 0.035 ? '' : `difference RMS ${rms0}`,
    ], `offset ${(offsetOf(ap.state, 'late') * 1e9).toFixed(3)} ns, difference RMS ${rms0.toFixed(4)} V`);
    await page.click('[data-testid=plotter-align-close]');

    // The difference follows: 20 ns more on late, then undo.
    await inspect(page, iLate);
    const off = offsetOf(withDiff.state, 'late');
    const field = page.locator('[data-testid=plotter-inspector-xoffset]');
    await field.fill(`${((off + 20e-9) * 1e9).toFixed(4)}n`);
    await field.press('Enter');
    const moved = await waitFor(page, async () => { const v = await rmsOf(page, '"ref − late"', refDs, ids); return v > 0.1 ? v : null; }, 8000, 200);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.click('[data-testid=plotter-undo]');
    const back = await waitFor(page, async () => { const v = await rmsOf(page, '"ref − late"', refDs, ids); return v < 0.035 ? v : null; }, 8000, 200);
    // Reset alignment takes the offset away; undo puts it back.
    const s1 = await readState(page);
    await page.click('[data-testid=plotter-inspector-align-reset]');
    const reset = await settle(page, s1, (s) => offsetOf(s, 'late') === 0, 4000);
    await page.click('[data-testid=plotter-undo]');
    const unreset = await settle(page, reset.state, (s) => Math.abs(offsetOf(s, 'late') - off) < 1e-15, 4000);
    expect(`${area}: the difference follows a typed offset (RMS > 0.1 V) and undo (back below 0.035 V); Reset alignment and its undo`, [
      moved ? '' : 'the difference did not follow the typed offset',
      back ? '' : 'the difference did not follow the undo',
      reset.ok ? '' : `after Reset the offset is ${offsetOf(reset.state, 'late')}`,
      unreset.ok ? '' : `after undo the offset is ${offsetOf(unreset.state, 'late')}`,
    ], `RMS moved ${moved && moved.toFixed(3)}, back ${back && back.toFixed(4)} V`);

    // Undo the difference and the Apply, then redo the Apply.
    await page.click('[data-testid=plotter-undo]');
    const s2 = await settle(page, unreset.state, (s) => !s?.traces?.some((t) => t.label === 'ref − late'), 4000);
    await page.click('[data-testid=plotter-undo]');
    const s3 = await settle(page, s2.state, (s) => offsetOf(s, 'late') === 0, 4000);
    await page.click('[data-testid=plotter-redo]');
    const s4 = await settle(page, s3.state, (s) => Math.abs(offsetOf(s, 'late') - off) < 1e-15, 4000);
    expect(`${area}: undo takes the Apply back, redo puts it again`, [
      s2.ok ? '' : 'undo did not remove the difference',
      s3.ok ? '' : `undo of the Apply left ${offsetOf(s3.state, 'late')}`,
      s4.ok ? '' : `redo left ${offsetOf(s4.state, 'late')}`,
    ]);
  } finally {
    await closeArea(area, context, page);
  }
}

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

async function tfFlow(browser, base) {
  const area = 'align';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, [rcCsv()], 60000);
    if (!r0.done?.ok) throw new Error(`the RC file did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 30000);
    await openTab(page, 'calc');
    const chip = page.locator('[data-testid=plotter-calc-own-chips] [data-fn=tfmag]');
    const tip = (await chip.getAttribute('title', { timeout: 8000 }).catch(() => '')) ?? '';
    const before = await readState(page);
    const expr = page.locator('[data-testid=plotter-calc-expr]');
    await expr.fill('tfmag(vin, vout)');
    await expr.press('Enter');
    const st = await settle(page, before, (s) => s?.traces?.some((t) => t.formulaOn), 15000);
    await whenIdle(page, 20000);
    const tr = st.state?.traces?.find((t) => t.formulaOn);
    const hidden = (st.state?.traces ?? []).filter((t) => !t.formulaOn).every((t) => !t.visible);
    const noteText = (await page.locator('[data-testid=plotter-ownx-note]').textContent({ timeout: 5000 }).catch(() => '')) ?? '';
    const vals = tr
      ? await page.evaluate(async ([lab, ds, ids]) => {
          const y = await window.__plotter.formula(lab, ds, ids);
          const f = await window.__plotter.formula('time', ds, ids);
          return { y: Array.from(y), f: Array.from(f) };
        }, [`"${tr.label}"`, tr.datasetId, [...new Set(st.state.traces.map((t) => t.datasetId))]])
      : null;
    const errs = [];
    for (const share of [0.05, 0.2]) {
      if (!vals) break;
      let k = 0;
      for (let i = 1; i < vals.f.length; i++) if (Math.abs(vals.f[i] - share * FS_RC) < Math.abs(vals.f[k] - share * FS_RC)) k = i;
      errs.push({ f: vals.f[k], got: vals.y[k], err: vals.y[k] - rcDb(vals.f[k]) });
    }
    expect('align: tfmag(vin, vout) of the RC filter opens over the frequency (log X, time traces hidden, the note) within 0.1 dB at 0.05 and 0.2 × fs; the chip says it is the whole formula', [
      st.ok && tr ? '' : 'no own-X trace',
      tr?.unit === 'dB' ? '' : `unit ${tr?.unit}`,
      st.state?.figure?.xScale === 'log' ? '' : `xScale ${st.state?.figure?.xScale}`,
      hidden ? '' : 'the time traces are still shown',
      noteText.includes(W.en.freq) && noteText.includes(W.en.show) ? '' : `note "${noteText}"`,
      errs.length === 2 && errs.every((e) => Math.abs(e.err) < 0.1) ? '' : `errors ${JSON.stringify(errs)}`,
      /whole formula/.test(tip) ? '' : `chip title "${tip}"`,
    ], errs.map((e) => `${(e.f / 1e3).toFixed(1)} kHz: ${e.got.toFixed(3)} dB (${e.err >= 0 ? '+' : ''}${e.err.toFixed(4)})`).join(', '));
    await page.click('[data-testid=plotter-ownx-back]');
    const backSt = await settle(page, st.state, (s) => s?.figure?.xScale === 'linear' && s.traces.filter((t) => !t.formulaOn).every((t) => t.visible) && s.traces.filter((t) => t.formulaOn).every((t) => !t.visible), 4000);
    const gone = await waitFor(page, async () => (await page.locator('[data-testid=plotter-ownx-note]').count()) === 0, 3000);
    expect('align: "Show the time traces" shows them again with linear X and hides the H(f) trace; the note goes', [backSt.ok ? '' : 'not restored', gone ? '' : 'the note stayed']);
  } finally {
    await closeArea(area, context, page);
  }
}

async function busyFlow(browser, base) {
  const area = 'align';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const n = 10_000_000;
    const a = squareWav(n, 10_000_000);
    const b = { ...a, name: 'align-10M-b.wav' };
    const r0 = await openFiles(page, [{ ...a, name: 'align-10M-a.wav' }, b], 120000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAVs did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await page.evaluate(() => window.__plotter?.slow(3));
    await openAlign(page, 1);
    await page.click('[data-testid=plotter-align-method-xcorr]');
    await page.click('[data-testid=plotter-align-range-all]');
    const busy = await waitFor(page, () => page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-align-busy][data-shown=true]');
      return e ? { text: e.textContent, pct: e.dataset.progress, busy: document.querySelector('[data-testid=plotter-align-preview]')?.getAttribute('aria-busy') } : null;
    }), 20000, 50);
    await page.click('[data-testid=plotter-align-busy-cancel]').catch(() => {});
    const cancelled = await waitFor(page, async () => (await page.locator('[data-testid=plotter-align-busy-cancelled]').count()) > 0, 8000);
    await page.evaluate(() => window.__plotter?.slow(0));
    await page.click('[data-testid=plotter-align-busy-cancelled-again]').catch(() => {});
    const again = await preview(page, (v) => v.rho !== null, 60000);
    expect('align: on two 10 M-sample traces the cross-correlation is busy ("Correlating …", a share), Cancel stops it, Run again answers ≈ 0', [
      busy ? '' : 'no busy note',
      busy?.text.includes(W.en.busy) ? '' : `busy "${busy?.text}"`,
      busy?.busy === 'true' ? '' : `aria-busy ${busy?.busy}`,
      cancelled ? '' : 'no cancelled note',
      again?.state === 'done' && Math.abs(again.shift) < 1e-7 ? '' : `again ${JSON.stringify(again)}`,
    ], `"${busy?.text}", again shift ${again?.shift}`);
  } finally {
    await page.evaluate(() => window.__plotter?.slow(0)).catch(() => {});
    await closeArea(area, context, page);
  }
}

async function phoneFlow(browser, base) {
  const area = 'align';
  const { context, page } = await openArea(browser, base, area, { start: 'keep', viewport: { width: 390, height: 844 }, layout: null, mobile: true });
  try {
    const r0 = await openFiles(page, pairFiles(), 60000);
    if (!r0.done?.ok) throw new Error(`the pair did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 30000);
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('Control+k');
    const group = page.locator('[data-section=page]');
    await group.waitFor({ timeout: 5000 });
    await waitFor(page, async () => (await group.locator('[role=option]').count()) >= 25, 3000);
    await page.keyboard.type('Align a trace');
    await waitFor(page, async () => (await group.locator('[role=option]').count()) === 1, 3000);
    await page.keyboard.press('Enter');
    await page.locator('[data-testid=plotter-align-modal]').waitFor({ timeout: 10000 });
    const p = await preview(page);
    const fit = await page.evaluate(() => {
      const m = document.querySelector('[data-testid=plotter-align-modal]');
      const r = m.getBoundingClientRect();
      return { left: r.left, right: r.right, w: window.innerWidth, over: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth };
    });
    expect('align: at 390 px the dialog (opened from the palette) fits the width and previews', [
      fit.left >= 0 && fit.right <= fit.w + 0.5 ? '' : `dialog ${fit.left}–${fit.right} of ${fit.w}`,
      fit.over <= 1 && fit.page <= 1 ? '' : `overflow ${fit.over} / page ${fit.page}`,
      p?.state === 'done' ? '' : `preview ${JSON.stringify(p)}`,
    ]);
  } finally {
    await closeArea(area, context, page);
  }
}

/** What the dialog says about two traces with the same stored time axis: the preview's flags and the note's words. */
const axisNote = (page) => page.evaluate(() => {
  const e = document.querySelector('[data-testid=plotter-align-preview]');
  return { sameAxis: e?.dataset.sameAxis, oneCapture: e?.dataset.oneCapture, note: document.querySelector('[data-testid=plotter-align-same-axis]')?.textContent ?? '' };
});

/**
 * BL237: two files of two captures at one setting (the same stored time axis: 20 000 samples at 1 ns, the second
 * pulse train 37 ns later) and the two channels of one file (the RC filter's vin and vout).
 */
async function captureFlow(browser, base) {
  const area = 'align';
  const edges = pulseEdges(13, 20000);
  let two;
  let one;
  let ctx = await openArea(browser, base, area, { start: 'keep' });
  try {
    const { page } = ctx;
    const r0 = await openFiles(page, [pulseCsv('capA', edges, 20000, 1, 0, NOISE, 3), pulseCsv('capB', edges, 20000, 1, 37, NOISE, 4)], 60000);
    if (!r0.done?.ok) throw new Error(`the two captures did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 30000);
    const st = (await settle(page, null, (x) => (x?.traces?.length ?? 0) >= 2, 4000)).state;
    await openAlign(page, st.traces.findIndex((t) => t.label === 'capB'));
    const p = await preview(page, (v) => v.state === 'failed' || Number.isFinite(v.shift));
    two = { ...(await axisNote(page)), shift: p?.shift, datasets: new Set(st.traces.map((t) => t.datasetId)).size };
  } finally {
    await closeArea(area, ctx.context, ctx.page);
  }
  ctx = await openArea(browser, base, area, { start: 'keep' });
  try {
    const { page } = ctx;
    const r0 = await openFiles(page, [rcCsv()], 60000);
    if (!r0.done?.ok) throw new Error(`the RC file did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 30000);
    const st = (await settle(page, null, (x) => (x?.traces?.length ?? 0) >= 2, 4000)).state;
    await openAlign(page, st.traces.findIndex((t) => t.label === 'vout'));
    await page.click('[data-testid=plotter-align-method-xcorr]');
    const p = await preview(page, (v) => v.rho !== null);
    one = { ...(await axisNote(page)), shift: p?.shift, datasets: new Set(st.traces.map((t) => t.datasetId)).size };
  } finally {
    await closeArea(area, ctx.context, ctx.page);
  }
  expect('align: two files with the same stored time axis are not called one capture, the two channels of one file are (BL237)', [
    two.datasets === 2 && two.sameAxis === 'true' && two.oneCapture === 'false' ? '' : `two files ${JSON.stringify(two)}`,
    /capA/.test(two.note) && /capB/.test(two.note) && /do not say whether one capture/.test(two.note) && !/\(one capture\)/.test(two.note) ? '' : `two files' note "${two.note}"`,
    Math.abs(two.shift - -37e-9) <= 1e-9 ? '' : `two files' shift ${two.shift}`,
    one.datasets === 1 && one.sameAxis === 'true' && one.oneCapture === 'true' ? '' : `one file ${JSON.stringify(one)}`,
    /vin/.test(one.note) && /vout/.test(one.note) && /\(one capture\): the scope aligned them/.test(one.note) ? '' : `one file's note "${one.note}"`,
  ], `two files: "${two.note.slice(0, 90)}…"; one file: "${one.note.slice(0, 60)}…"`);
}

/**
 * The owner's WFMSS16 (C3) and WFMSS17 (C4): channels 3 and 4 of one RTB2004 capture (one time axis), the differential
 * output of a DAC, so C4 is C3 inverted. N4c: the dialog pre-selects the opposite slope; BL237: they are two files with
 * the same time axis, so its note says the files do not tell whether one capture made them (it did);
 * every edge pair gives the remaining skew (C4 falling − C3 rising, C4 rising − C3 falling), which includes the source,
 * the probes and the scope. The same slope moves C4 by about half a period (−10.008 µs, O2a's median) with a warning.
 */
async function ownerFlow(browser, base) {
  const files = ['WFMSS16.FXM', 'WFMSS16.FLT', 'WFMSS17.FXM', 'WFMSS17.FLT'].map((f) => join(MEAS, f));
  const name = "align: the owner's WFMSS16 (C3) and WFMSS17 (C4), two files of one capture: the opposite slope is pre-selected, the note says the files do not tell, every edge pair gives a remaining skew under 0.2 % of the period with about 399 pairs; the first edge alone within 0.05 µs of it; the same slope moves C4 by −10.008 µs ± 0.01 µs with a half-period warning";
  if (BROWSER === 'webkit' || !files.every((f) => existsSync(f))) return skip(name, "the owner's capture folder is not on this machine (or WebKit)");
  const area = 'align';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, files, 180000);
    if (!r0.done?.ok) throw new Error(`WFMSS16/17 did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 90000);
    const st = (await settle(page, null, (x) => (x?.traces ?? []).some((t) => /C4/.test(t.label)), 6000)).state;
    const i4 = st.traces.findIndex((t) => /C4/.test(t.label));
    await openAlign(page, i4);
    const ref = (await page.locator('[data-testid=plotter-align-ref]').textContent().catch(() => '')) ?? '';
    const detail = () => page.evaluate(() => {
      const e = document.querySelector('[data-testid=plotter-align-preview]');
      const num = (k) => (e?.dataset[k] ? Number(e.dataset[k]) : null);
      return {
        pairs: num('pairs'), spread: num('spread'), se: num('stderr'), period: num('period'), refDuty: num('refDuty'), duty: num('duty'),
        pairing: e?.dataset.pairing, inverted: e?.dataset.inverted, sameAxis: e?.dataset.sameAxis, oneCapture: e?.dataset.oneCapture, warn: e?.dataset.warn,
        opposite: document.querySelector('[data-testid=plotter-align-pairing-opposite]')?.checked ?? null,
        note: document.querySelector('[data-testid=plotter-align-same-axis]')?.textContent ?? '',
      };
    });
    // Rising C3 edges with falling C4 edges (the default edge, opposite slope chosen by the engine).
    const pr = await preview(page, (v) => v.state === 'failed' || Number.isFinite(v.shift), 90000);
    const dr = await detail();
    // Falling C3 edges with rising C4 edges.
    await choose(page.locator('[data-testid=plotter-align-edge]'), 'falling');
    const pf = await preview(page, (v) => v.shift !== pr?.shift, 90000);
    const df = await detail();
    await choose(page.locator('[data-testid=plotter-align-edge]'), 'rising');
    await preview(page, (v) => v.shift === pr?.shift, 90000);
    // The first edge alone.
    await page.click('[data-testid=plotter-align-pick-nth]');
    await page.locator('[data-testid=plotter-align-nth]').fill('1');
    const p1 = await preview(page, (v) => v.shift !== pr?.shift, 90000);
    // The same slope over every edge: half a period, with the warning.
    await page.click('[data-testid=plotter-align-pick-all]');
    await page.click('[data-testid=plotter-align-pairing-same]');
    const ps = await preview(page, (v) => Number.isFinite(v.shift) && v.shift < -5e-6, 90000);
    const ds = await detail();
    const period = dr.period ?? 20e-6;
    const ns = (v) => (v === null || v === undefined || !Number.isFinite(v) ? 'n/a' : (v * 1e9).toFixed(2) + ' ns');
    // The skew is C4's edge − C3's edge = −shift.
    expect(name, [
      /C3/.test(ref) ? '' : `reference "${ref}"`,
      dr.opposite === true && dr.pairing === 'opposite' && dr.inverted === 'true' ? '' : `opposite slope not pre-selected ${JSON.stringify(dr)}`,
      dr.sameAxis === 'true' && dr.oneCapture === 'false' && /C3/.test(dr.note) && /C4/.test(dr.note) && /do not say whether one capture/.test(dr.note) ? '' : `same-axis note ${JSON.stringify(dr)}`,
      pr?.state === 'done' && Math.abs(pr.shift) < 0.002 * period ? '' : `rising/falling skew ${JSON.stringify(pr)}`,
      pf?.state === 'done' && Math.abs(pf.shift) < 0.002 * period ? '' : `falling/rising skew ${JSON.stringify(pf)}`,
      dr.pairs >= 395 && dr.pairs <= 400 && df.pairs >= 395 && df.pairs <= 400 ? '' : `pairs ${dr.pairs} / ${df.pairs}`,
      p1?.state === 'done' && Math.abs(p1.shift - pr.shift) <= 0.05e-6 ? '' : `first edge ${JSON.stringify(p1)}`,
      ps?.state === 'done' && Math.abs(ps.shift - -10.008e-6) <= 0.01e-6 && ds.pairs >= 395 && ds.warn === 'halfPeriod' ? '' : `same slope ${JSON.stringify(ps)} ${JSON.stringify(ds)}`,
    ], `C4 falling − C3 rising ${ns(-pr?.shift)} (spread ${ns(dr.spread)}, SE ${ns(dr.se)}, ${dr.pairs} pairs); C4 rising − C3 falling ${ns(-pf?.shift)} (spread ${ns(df.spread)}, SE ${ns(df.se)}, ${df.pairs} pairs); duty C3 ${dr.refDuty?.toFixed(3)} %, C4 ${dr.duty?.toFixed(3)} %; period ${ns(period)}; first edge alone ${ns(-p1?.shift)}; same slope ${((ps?.shift ?? NaN) * 1e6).toFixed(5)} µs over ${ds.pairs} pairs (warn ${ds.warn})`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runAlign(browser, base) {
  section('align');
  await guard('align: the delayed pair', () => pairFlow(browser, base, 'en'));
  await guard('align: tfmag of the RC filter', () => tfFlow(browser, base));
  await guard('align: busy and cancel on 10 M samples', () => busyFlow(browser, base));
  await guard('align: phone width', () => phoneFlow(browser, base));
  await guard('align: one capture or two files', () => captureFlow(browser, base));
  await guard("align: the owner's WFMSS16/17", () => ownerFlow(browser, base));
  note('align: the pair', `ref 20 000 samples at 1 ns, late 50 000 at 0.4 ns delayed ${DELAY} ns, noise ${NOISE} V RMS`);
}

export async function runAlignNb(browser, base) {
  section('alignnb');
  await guard('alignnb: the delayed pair', () => pairFlow(browser, base, 'nb'));
}
