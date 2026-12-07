// O2b: the edge counter on the page (milestones-2.md O2 items 1 and 2). Area "edges" (and "edgesnb", the Norwegian
// words): a generated 50 kHz square wave (CSV, 20 MS/s, 200 periods, 2 µs ramps, uniform noise ±0.03 on a 0..1 swing,
// so a 0.1 band always holds and a bare comparator at 0.5 sees the ramps' noise cross it again) opened from memory:
// - the Calculator tab's counter with Auto, High and low (0.6 / 0.4, after the fields were filled from the auto
//   levels) counts 200 rising, 200 falling, 199 periods; One threshold 0.5 with margin 0 counts more;
// - A–B is disabled with its hint until the cursors are on; with A = 200 µs and B = 1 ms (mid low plateaus) it
//   counts 40 / 40 / 39; the Statistics tab's estimate (auto levels) says 200 / 200 at 50 kHz; the Measurements tab's
//   A–B estimate says 40 / 40 with a 20 µs median period;
// - Copy edge times puts 400 lines on the clipboard;
// - the busy note: on a generated 10 M-sample WAV (50 000 periods) the counter's result area is marked busy
//   (`aria-busy`, "Counting edges of …", a percentage) while the core counts, and the note goes with the result;
// - at 390 px the section fits the width (no sideways scroll);
// - the owner's WFMSS16 (C3) pair, read by exact path: 400 rising, 399 falling (SKIP where missing).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MEAS } from './fixtures/make-rtb-excerpts.mjs';
import { expect, guard, note, section, skip } from './lib.mjs';
import { BROWSER, choose, closeArea, openArea, openFiles, waitFor, whenIdle } from './ui-lib.mjs';

const FS = 20e6;
const P = 20e-6;
const RISE = 2e-6;
const OFF = 5e-6;
const PERIODS = 200;
const N = Math.round(PERIODS * P * FS);
const NOISE = 0.03;

/** A deterministic uniform generator in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 0..1 trapezoid: rising mid crossing at `off + kP`, falling at `off + kP + P/2`, ramps of `rise`. */
export function trapezoid(t, period, rise, off) {
  const u = (((t - off) % period) + period) % period;
  const f = period / 2;
  if (u < rise / 2) return 0.5 + u / rise;
  if (u < f - rise / 2) return 1;
  if (u < f + rise / 2) return 0.5 - (u - f) / rise;
  if (u < period - rise / 2) return 0;
  return 0.5 + (u - period) / rise;
}

export function squareCsv() {
  const r = rng(11);
  const rows = ['time,sq'];
  for (let i = 0; i < N; i++) {
    const t = i / FS;
    rows.push(`${t.toPrecision(10)},${(trapezoid(t, P, RISE, OFF) + NOISE * (2 * r() - 1)).toFixed(5)}`);
  }
  return { name: 'edges-square.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

/** A 16-bit mono WAV of `n` samples at `fs`: a ±10 000 square wave of period 200 samples, ramps of 20, noise ±300. */
export function squareWav(n, fs) {
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(2 * fs, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * n, 40);
  const v = new Int16Array(b.buffer, b.byteOffset + 44, n);
  const r = rng(5);
  for (let i = 0; i < n; i++) v[i] = Math.round(20000 * (trapezoid(i, 200, 20, 50) - 0.5) + 300 * (2 * r() - 1));
  return { name: 'edges-10M.wav', mimeType: 'audio/wav', buffer: b };
}

const W = {
  en: { title: 'Edge counter', rising: 'Rising edges', busy: 'Counting edges of', stats: 'Edges with auto levels', ab: 'Edges between A and B', hint: 'Place cursors A and B' },
  nb: { title: 'Kantteller', rising: 'Stigende kanter', busy: 'Teller kanter i', stats: 'Kanter med automatiske nivåer', ab: 'Kanter mellom A og B', hint: 'Sett markør A og B' },
};

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

const readSel = (page, sel) => page.locator(sel).evaluate((e) => ({ ...e.dataset, ariaBusy: e.getAttribute('aria-busy'), text: e.innerText.replace(/\s+/g, ' ').trim() })).catch(() => null);
const RESULT = '[data-testid=plotter-edges-result]';

/** The counter's result once done and `pred` holds (null after `ms`). */
const counted = (page, pred = () => true, ms = 20000) =>
  waitFor(page, async () => { const r = await readSel(page, RESULT); return r && r.state === 'done' && pred(r) ? r : null; }, ms, 100);

/** Chooses the counter's mode. The select is scrolled into view first and given a frame: the plotter's list closes when
 * anything around it scrolls, and the scroll a click makes would otherwise arrive after the list opened. */
async function pickMode(page, mode) {
  const sel = page.locator('[data-testid=plotter-edges-mode]');
  await sel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await choose(sel, mode);
}

async function setField(page, id, text) {
  const f = page.locator(`[data-testid=${id}]`);
  await f.fill(text);
  await f.press('Enter');
}

/** Watches the page for the counter's busy note (`sel`): seen, its words, the percentages shown, `aria-busy` around it. */
async function watchBusy(page, sel) {
  await page.evaluate((s) => {
    const w = { seen: false, text: '', pcts: [], ariaBusy: false };
    window.__edgesBusy = w;
    const look = () => {
      const b = document.querySelector(s);
      if (!b) return;
      w.seen = true;
      // textContent: a short job's note is laid out but hidden for its first 150 ms (O3a), where innerText is empty.
      w.text = b.textContent.replace(/\s+/g, ' ').trim();
      if (b.dataset.progress !== '') w.pcts.push(Number(b.dataset.progress));
      if (b.closest('[aria-busy=true]')) w.ariaBusy = true;
    };
    window.__edgesObs?.disconnect();
    window.__edgesObs = new MutationObserver(look);
    window.__edgesObs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  }, sel);
}
const busySeen = (page) => page.evaluate(() => { window.__edgesObs?.disconnect(); return window.__edgesBusy; });

const nbPrep = async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb'));

async function mainFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'edgesnb' : 'edges';
  const w = W[lang];
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? nbPrep : null });
  try {
    const r0 = await openFiles(page, [squareCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the square wave did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);

    // 1. Auto, with the busy note seen on the way (a small trace: at least one render shows it).
    await watchBusy(page, '[data-testid=plotter-edges-busy]');
    await openTab(page, 'calc');
    await page.waitForSelector('[data-testid=plotter-edges]', { timeout: 8000 });
    const auto = await counted(page);
    const b0 = await busySeen(page);
    const section0 = (await page.locator('[data-testid=plotter-edges]').innerText().catch(() => '')).replace(/\s+/g, ' ');
    expect(`${area}: Auto counts the square wave's 200 rising and 200 falling edges and 199 periods`, [
      auto ? '' : 'no result',
      auto && auto.rising === '200' && auto.falling === '200' && auto.periods === '199' ? '' : `counted ${auto?.rising}/${auto?.falling}/${auto?.periods}`,
      section0.includes(w.title) && section0.includes(w.rising) ? '' : `words "${section0.slice(0, 160)}"`,
      b0?.seen && b0.text.startsWith(`${w.busy} sq`) && b0.ariaBusy ? '' : `busy note ${JSON.stringify(b0)}`,
    ], `${auto?.rising}/${auto?.falling}/${auto?.periods}, levels ${Number(auto?.low).toFixed(3)}–${Number(auto?.high).toFixed(3)}; busy "${b0?.text}"`);
    // 2. The Statistics tab's estimate over its range (the whole trace).
    await openTab(page, 'stats');
    const st = await waitFor(page, async () => { const r = await readSel(page, '[data-testid=plotter-edges-est-stats]'); return r?.state === 'done' ? r : null; }, 15000, 100);
    expect(`${area}: the Statistics tab shows 200 / 200 edges at 50 kHz with auto levels`, [
      st && st.rising === '200' && st.falling === '200' ? '' : `estimate ${st?.rising}/${st?.falling}`,
      st && Math.abs(Number(st.freq) * P - 1) < 1e-3 ? '' : `frequency ${st?.freq}`,
      st?.text.includes(w.stats) && /50(\.0+)? kHz/.test(st?.text ?? '') ? '' : `words "${st?.text}"`,
    ], st?.text);
    await openTab(page, 'calc');
    if (nb) return;

    // 3. High and low: the fields start from the auto levels; 0.6 / 0.4 count exactly.
    await pickMode(page, 'schmitt');
    const pre = await waitFor(page, async () => {
      const h = await page.locator('[data-testid=plotter-edges-high]').inputValue().catch(() => '');
      const l = await page.locator('[data-testid=plotter-edges-low]').inputValue().catch(() => '');
      return h && l ? { h, l } : null;
    }, 5000, 100);
    await setField(page, 'plotter-edges-high', '0.6');
    await setField(page, 'plotter-edges-low', '0.4');
    const sch = await counted(page, (r) => r.mode === 'schmitt' && Math.abs(Number(r.high) - 0.6) < 1e-9 && Math.abs(Number(r.low) - 0.4) < 1e-9);
    expect(`${area}: High and low (filled from the auto levels, then 0.6 / 0.4) counts 200 / 200 / 199`, [
      pre ? '' : 'the fields were not filled from the auto levels',
      sch && sch.rising === '200' && sch.falling === '200' && sch.periods === '199' ? '' : `counted ${sch?.rising}/${sch?.falling}/${sch?.periods}`,
    ], `filled ${pre?.h} / ${pre?.l}; ${sch?.rising}/${sch?.falling}/${sch?.periods}`);

    // 4. One threshold 0.5 with margin 0: every re-crossing of the noisy ramps counts.
    await pickMode(page, 'single');
    await page.locator('[data-testid=plotter-edges-level]').waitFor({ timeout: 5000 });
    await setField(page, 'plotter-edges-level', '0.5');
    await setField(page, 'plotter-edges-margin', '0');
    const one = await counted(page, (r) => r.mode === 'single' && r.low === r.high && Math.abs(Number(r.low) - 0.5) < 1e-9);
    expect(`${area}: One threshold 0.5 with margin 0 over-counts the noisy edges`, [
      one ? '' : 'no result',
      one && Number(one.rising) > 200 && Number(one.falling) > 200 ? '' : `counted ${one?.rising}/${one?.falling}`,
    ], `${one?.rising} rising, ${one?.falling} falling (true 200 / 200)`);

    // 5. Copy edge times: one line per edge.
    await pickMode(page, 'auto');
    await counted(page, (r) => r.mode === 'auto');
    if (BROWSER === 'webkit') skip(`${area}: Copy edge times`, 'WebKit has no clipboard permissions');
    else {
      await page.click('[data-testid=plotter-edges-copy]');
      await page.locator('[data-testid=plotter-edges-copied]').waitFor({ timeout: 4000 }).catch(() => {});
      const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
      const lines = clip.split(/\r?\n/).filter(Boolean);
      const kinds = lines.map((l) => l.split('\t')[0]);
      const times = lines.map((l) => Number(l.split('\t')[1]));
      expect(`${area}: Copy edge times puts 400 lines on the clipboard, rising and falling in time order`, [
        lines.length === 400 ? '' : `${lines.length} lines`,
        kinds.filter((k) => k === 'rising').length === 200 && kinds.filter((k) => k === 'falling').length === 200 ? '' : 'not 200 of each',
        times.every((t, i) => Number.isFinite(t) && (i === 0 || t >= times[i - 1])) ? '' : 'times not in order',
        Math.abs(times[0] - OFF) < 0.2e-6 ? '' : `first edge at ${times[0]}`,
      ], `${lines.length} lines, first "${lines[0]}"`);
    }

    // 6. A–B: disabled with the hint until the cursors are on; A = 200 µs, B = 1 ms count 40 / 40 / 39.
    // A file opens with the cursors on: turned off, A–B is disabled with its hint; on again, it can be chosen.
    const toggle = page.locator('[data-testid=plotter-toggle-ab]');
    const abBtn = page.locator('[data-testid=plotter-edges-range-ab]');
    if ((await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click();
    const abOff = await waitFor(page, async () => abBtn.isDisabled(), 4000, 100);
    const hint = (await page.locator('[data-testid=plotter-edges-ab-hint]').innerText().catch(() => '')).trim();
    await toggle.click();
    await waitFor(page, async () => !(await page.locator('[data-testid=plotter-edges-range-ab]').isDisabled()), 4000, 100);
    await openTab(page, 'measurements');
    await setField(page, 'plotter-cursor-a-input', '200u');
    await setField(page, 'plotter-cursor-b-input', '1m');
    const est = await waitFor(page, async () => { const r = await readSel(page, '[data-testid=plotter-edges-est-ab]'); return r?.state === 'done' && r.rising === '40' ? r : null; }, 15000, 100);
    const estAny = est ?? (await readSel(page, '[data-testid=plotter-edges-est-ab]'));
    await openTab(page, 'calc');
    await page.locator('[data-testid=plotter-edges-range-ab]').click({ timeout: 8000 });
    const ab = await counted(page, (r) => r.rising !== '200');
    expect(`${area}: A–B is off with a hint until the cursors are on; A = 200 µs, B = 1 ms count 40 / 40 / 39`, [
      abOff ? '' : 'A–B was not disabled without cursors',
      hint.startsWith(w.hint) ? '' : `hint "${hint}"`,
      ab && ab.rising === '40' && ab.falling === '40' && ab.periods === '39' ? '' : `counted ${ab?.rising}/${ab?.falling}/${ab?.periods}`,
    ], `${ab?.rising}/${ab?.falling}/${ab?.periods}`);
    expect(`${area}: the Measurements tab shows the A–B edges, median period and frequency with auto levels`, [
      est ? '' : `estimate ${JSON.stringify(estAny)}`,
      est && est.falling === '40' && Math.abs(Number(est.median) / P - 1) < 1e-3 && Math.abs(Number(est.freq) * P - 1) < 1e-3 ? '' : `median ${est?.median}, freq ${est?.freq}`,
      est?.text.includes(w.ab) ? '' : `words "${est?.text}"`,
    ], est?.text);

  } finally {
    await closeArea(area, context, page);
  }
}

/** The busy note on a 10 M-sample trace: marked busy with a percentage while the core counts, gone with the result. */
async function busyFlow(browser, base) {
  const area = 'edges';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const n = 10_000_000;
    const r0 = await openFiles(page, [squareWav(n, 10_000_000)], 90000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await watchBusy(page, '[data-testid=plotter-edges-busy]');
    const t0 = Date.now();
    await openTab(page, 'calc');
    const done = await counted(page, () => true, 60000);
    const ms = Date.now() - t0;
    const b = await busySeen(page);
    const gone = (await page.locator('[data-testid=plotter-edges-busy]').count()) === 0;
    const mid = (b?.pcts ?? []).filter((p) => p > 0 && p < 100);
    expect('edges: on a 10 M-sample trace the counter is marked busy with "Counting edges of …" and a percentage, then shows the count', [
      b?.seen ? '' : 'no busy note seen',
      b?.ariaBusy ? '' : 'the result area was not aria-busy',
      /^Counting edges of /.test(b?.text ?? '') ? '' : `text "${b?.text}"`,
      mid.length > 0 ? '' : `no percentage between 0 and 100 (${JSON.stringify(b?.pcts?.slice(0, 10))})`,
      (b?.pcts ?? []).every((p, i, a) => i === 0 || p >= a[i - 1]) ? '' : 'the percentage went back',
      done ? '' : 'no result',
      gone ? '' : 'the busy note stayed',
      done && done.ariaBusy === 'false' ? '' : `aria-busy ${done?.ariaBusy}`,
      done && done.rising === '50000' && done.falling === '50000' ? '' : `counted ${done?.rising}/${done?.falling} (want 50 000 / 50 000)`,
    ], `"${b?.text}", ${mid.length} percentages (${mid.slice(0, 3).join(', ')}…), result after ${ms} ms: ${done?.rising}/${done?.falling}`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** At 390 px (the phone layout) the counter fits the width. */
async function phoneFlow(browser, base) {
  const area = 'edges';
  const { context, page } = await openArea(browser, base, area, { start: 'keep', viewport: { width: 390, height: 844 }, layout: null, mobile: true });
  try {
    const r0 = await openFiles(page, [squareCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the square wave did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    await page.click('[data-testid=plotter-dock-toggle]');
    await page.locator('[data-testid=plotter-tab-calc]').click({ timeout: 8000 });
    const sec = page.locator('[data-testid=plotter-edges]');
    await sec.waitFor({ timeout: 8000 });
    await counted(page);
    await sec.scrollIntoViewIfNeeded();
    const fit = await sec.evaluate((s) => {
      const vw = document.documentElement.clientWidth;
      const over = [...s.querySelectorAll('button, input, [data-edge]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > vw + 1 || r.left < -1); }).map((e) => e.dataset.testid || e.dataset.edge || e.tagName);
      return { vw, sw: s.scrollWidth, cw: s.clientWidth, over, docSide: document.documentElement.scrollWidth > vw + 1 };
    });
    expect('edges: at 390 px the counter fits the width (fields wrap, no sideways scroll)', [
      fit.sw <= fit.cw + 1 ? '' : `section scrolls sideways (${fit.sw} > ${fit.cw})`,
      fit.over.length === 0 ? '' : `outside the window: ${fit.over.slice(0, 5).join(', ')}`,
      fit.docSide ? 'the page scrolls sideways' : '',
    ], `section ${fit.cw} px in a ${fit.vw} px window`);
  } finally {
    await closeArea(area, context, page);
  }
}

/** The owner's WFMSS16 (C3) pair by exact path: auto levels count 400 rising and 399 falling (O2a's table). */
async function ownerFlow(browser, base) {
  const files = ['WFMSS16.FXM', 'WFMSS16.FLT'].map((f) => join(MEAS, f));
  if (BROWSER === 'webkit' || !files.every((f) => existsSync(f))) return skip('edges: the owner\'s WFMSS16 (C3) counts 400 / 399', "the owner's capture folder is not on this machine (or WebKit)");
  const area = 'edges';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, files, 120000);
    if (!r0.done?.ok) throw new Error(`WFMSS16 did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await openTab(page, 'calc');
    const r = await counted(page, () => true, 60000);
    expect("edges: the owner's WFMSS16 (C3) counts 400 rising and 399 falling edges with auto levels", [
      r && r.rising === '400' && r.falling === '399' ? '' : `counted ${r?.rising}/${r?.falling}`,
    ], `${r?.rising}/${r?.falling}/${r?.periods}`);
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runEdges(browser, base) {
  section('edges');
  await guard('edges: the square wave', () => mainFlow(browser, base, 'en'));
  await guard('edges: the busy note on 10 M samples', () => busyFlow(browser, base));
  await guard('edges: phone width', () => phoneFlow(browser, base));
  await guard("edges: the owner's WFMSS16", () => ownerFlow(browser, base));
  note('edges: the square wave', `${N} samples at 20 MS/s, ${PERIODS} periods of 20 µs, ramps 2 µs, noise ±${NOISE}`);
}

export async function runEdgesNb(browser, base) {
  section('edges nb');
  await mainFlow(browser, base, 'nb');
}
