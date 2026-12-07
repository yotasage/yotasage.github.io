// N7b: Spectrogram mode and the harmonic table on the page (milestones-2.md N7). Areas "spec" and "specnb" (the
// Norwegian words). Signals generated here and opened from memory:
// - a linear chirp, 20 → 380 kHz over 0.2 s at 1 MS/s (16-bit WAV, 200 000 samples): Spectrogram mode from the toolbar's
//   mode menu (one undo entry); the drawn picture's ridge (the most yellow row of viridis in a pixel column, read from
//   the base canvas) at three times lies within one bin (and one pixel row) of the chirp's frequency there; the colour
//   range and unit (data attributes of the settings), the hover readout's frequency (yl badge, Hz) and level (yr badge,
//   the core's lookup) on the ridge, and 20 dB lower off it; the segment set to 256 recomputes (bins fs/256 wide) and
//   Ctrl+Z brings 1024 back; the SVG export holds the picture and the colour bar (two images and the unit's label);
//   "Back to the time plot" gives Line mode, Ctrl+Z Spectrogram mode again;
// - a 10 M-sample WAV: switching to Spectrogram mode shows "Computing the spectrogram of …" with a percentage, then it
//   is gone and the frame is complete;
// - a 1234.5 Hz sine at 100 kS/s with harmonics at −40, −50 and −60 dBc (H2–H4; 65 536 samples, CSV): with the FFT
//   inset on, the dock's harmonic table reads each within 0.1 dB and THD (−39.547 dB) within 0.1 dB; the inset carries
//   the marks F, H2…; Copy table gives tab-separated text;
// - Norwegian: the mode's name, the settings' title, the table's title and the busy words.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, guard, note, section } from './lib.mjs';
import { squareWav } from './ui-edges.mjs';
import { choose, closeArea, openArea, openFiles, readState, settle, showFigure, waitFor, whenIdle } from './ui-lib.mjs';

const FS = 1_000_000;
const N = 200_000;
const T = N / FS;
const F0 = 20e3;
const F1 = 380e3;
const chirpF = (t) => F0 + ((F1 - F0) * t) / T;
const OUT = process.env.SPEC_OUT || join(process.env.TEMP || process.env.TMPDIR || '.', 'plotter-spec');

function wav(name, n, fs, f) {
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(fs, 24); b.writeUInt32LE(2 * fs, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * n, 40);
  const v = new Int16Array(b.buffer, b.byteOffset + 44, n);
  for (let i = 0; i < n; i++) v[i] = Math.round(20000 * f(i / fs));
  return { name, mimeType: 'audio/wav', buffer: b };
}
const chirpWav = () => wav('spec-chirp.wav', N, FS, (t) => Math.sin(2 * Math.PI * (F0 * t + ((F1 - F0) * t * t) / (2 * T))));

const HF = 100e3;
const HN = 65536;
const H0 = 1234.5;
const DBC = [-40, -50, -60];
const THD = 10 * Math.log10(DBC.reduce((s, d) => s + 10 ** (d / 10), 0));
function harmCsv() {
  const rows = ['time,sig'];
  const amps = DBC.map((d) => 10 ** (d / 20));
  for (let i = 0; i < HN; i++) {
    const t = i / HF;
    let y = Math.sin(2 * Math.PI * H0 * t);
    amps.forEach((a, k) => { y += a * Math.sin(2 * Math.PI * (k + 2) * H0 * t + 0.3 * (k + 1)); });
    rows.push(`${t.toPrecision(12)},${y.toFixed(9)}`);
  }
  return { name: 'spec-harmonics.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.join('\n') + '\n') };
}

const W = {
  en: { mode: 'Spectrogram', title: 'Spectrogram', busy: 'Computing the spectrogram of', harm: 'Harmonics and noise', back: 'Back to the time plot' },
  nb: { mode: 'Spektrogram', title: 'Spektrogram', busy: 'Beregner spektrogrammet til', harm: 'Harmoniske og støy', back: 'Tilbake til tidsplottet' },
};

const STAGE_INFO = '[data-testid=plotter-spec-stage]';
const DOCK = '[data-testid=plotter-spec-dock-controls]';
const data = (page, sel) => page.locator(sel).first().evaluate((e) => ({ ...e.dataset, text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() })).catch(() => null);

async function openTab(page, id) {
  if (await page.locator(`[data-testid=plotter-tab-${id}]`).isVisible().catch(() => false)) await page.click(`[data-testid=plotter-tab-${id}]`);
  else await page.click(`[data-testid=plotter-status-tab-${id}]`);
}

async function key(page, k, pred, ms = 4000) {
  await page.evaluate(() => document.activeElement?.blur?.());
  const b = await readState(page);
  await page.keyboard.press(k);
  return settle(page, b, pred, ms);
}

/** The stage's spectrogram once a complete frame is shown (null after `ms`). */
const complete = (page, ms = 30000) => waitFor(page, async () => {
  const d = await data(page, STAGE_INFO);
  return d && d.pending === 'false' && d.lane && d.df ? d : null;
}, ms, 100);

/** The ridge at `fracs` of the lane's width: the most yellow row (viridis) of each pixel column of the base canvas. */
async function ridges(page, info, fracs) {
  const [lx, ly, lw, lh] = info.lane.split(',').map(Number);
  return page.evaluate(({ lx, ly, lw, lh, fracs }) => {
    const c = document.querySelector('[data-testid=plotter-canvas-stage] canvas');
    const k = c.width / c.clientWidth;
    const ctx = c.getContext('2d');
    return fracs.map((u) => {
      const px = Math.round((lx + u * lw) * k);
      const y0 = Math.ceil(ly * k) + 1;
      const y1 = Math.floor((ly + lh) * k) - 1;
      const d = ctx.getImageData(px, y0, 1, y1 - y0).data;
      let best = -Infinity;
      let row = -1;
      for (let i = 0; i < y1 - y0; i++) {
        const s = d[4 * i] + d[4 * i + 1] - 2 * d[4 * i + 2];
        if (s > best) { best = s; row = i; }
      }
      return { u, px: px / k, py: (y0 + row + 0.5) / k, score: best };
    });
  }, { lx, ly, lw, lh, fracs });
}

/** The overlay's badges (`axis|of|text|x|y|w|bg`). */
const badges = (page) => page.locator('[data-testid=plotter-canvas]').evaluate((e) => (e.dataset.badges ?? '').split(';').filter(Boolean).map((b) => { const [axis, of, text, , y] = b.split('|'); return { axis, of, text, y: Number(y) }; }));

/** Hovers at (x, y) of the canvas; the badges once the level badge is the one for this place (its box at `y`). */
async function hoverAt(page, x, y) {
  const box = await page.locator('[data-testid=plotter-canvas-stage] canvas').first().boundingBox();
  await page.mouse.move(box.x + x, box.y + y);
  const ok = await waitFor(page, async () => {
    const b = await badges(page);
    return b.some((x) => x.of === 'level' && Math.abs(x.y + 8 - y) <= 12) ? b : null;
  }, 3000, 50);
  // The overlay draws the badges at the pointer at once, with the last answer's level until the core's next answer.
  await page.evaluate(() => window.__plotter.whenIdle());
  await page.waitForTimeout(150);
  return ok ? badges(page) : null;
}

async function exportSvg(page) {
  const modal = page.locator('[data-testid=plotter-export-modal]');
  await page.click('[data-testid=plotter-open-export]');
  await modal.waitFor({ timeout: 8000 });
  await page.click('[data-testid=export-fmt-svg]');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-testid=export-download-btn]')]);
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `spec-${Date.now()}.svg`);
  await dl.saveAs(file);
  await modal.locator('button', { hasText: /^(Cancel|Avbryt)$/ }).first().click();
  await modal.waitFor({ state: 'hidden', timeout: 5000 });
  return readFileSync(file, 'utf8');
}

async function mainFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'specnb' : 'spec';
  const w = W[lang];
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const r0 = await openFiles(page, [chirpWav()], 30000);
    if (!r0.done?.ok) throw new Error(`the chirp did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    // The dock open first: it changes the plot's height, and the picture is read where it is drawn.
    await openTab(page, 'measurements');
    // The mode menu lists Spectrogram by its name; one undo entry opens it.
    await page.click('[data-testid=plotter-mode-select]');
    const item = page.locator('[role=menu] [role=menuitemradio][data-value=spectrogram]');
    const itemText = ((await item.textContent().catch(() => '')) ?? '').trim();
    await page.keyboard.press('Escape');
    const b0 = await readState(page);
    await choose(page.locator('[data-testid=plotter-mode-select]'), 'spectrogram');
    const s1 = await settle(page, b0, (s) => s?.figure.mode === 'spectrogram', 8000);
    const info = await complete(page);
    expect(`${area}: the mode menu offers "${w.mode}" and opens Spectrogram mode with a complete picture`, [
      itemText === w.mode ? '' : `menu item "${itemText}"`,
      s1.ok ? '' : `mode ${s1.state?.figure.mode}`,
      info ? '' : `no complete spectrogram: ${JSON.stringify(await data(page, STAGE_INFO))}`,
    ], info ? `lane ${info.lane}, ${(+info.fmin).toFixed(0)}–${(+info.fmax).toFixed(0)} Hz, bins ${(+info.df).toFixed(1)} Hz, levels ${(+info.lo).toFixed(1)} to ${(+info.hi).toFixed(1)}` : '');
    if (!info) return;
    const [, , lw, lh] = info.lane.split(',').map(Number);
    const tmin = +info.tmin;
    const tmax = +info.tmax;
    const fmin = +info.fmin;
    const fmax = +info.fmax;
    const df = +info.df;
    const [lx, ly] = info.lane.split(',').map(Number);
    const fOf = (py) => fmin + ((fmax - fmin) * (ly + lh - py)) / lh;
    const tOf = (px) => tmin + ((tmax - tmin) * (px - lx)) / lw;
    const row = (fmax - fmin) / lh;

    if (!nb) {
      const rs = await ridges(page, info, [0.2, 0.5, 0.8]);
      const errs = rs.map((r) => ({ t: tOf(r.px), f: fOf(r.py), want: chirpF(tOf(r.px)) }));
      expect('spec: the chirp\'s ridge at three times lies within one bin (and one pixel row) of its frequency', errs.map((e) => (Math.abs(e.f - e.want) <= df + row ? '' : `at ${(e.t * 1e3).toFixed(2)} ms: ${(e.f / 1e3).toFixed(2)} kHz, chirp ${(e.want / 1e3).toFixed(2)} kHz`)),
        errs.map((e) => `${(e.t * 1e3).toFixed(1)} ms: ${(e.f / 1e3).toFixed(2)} kHz vs ${(e.want / 1e3).toFixed(2)} kHz (${((e.f - e.want) / df).toFixed(2)} bins)`).join('; ') + `; a bin ${df.toFixed(1)} Hz, a row ${row.toFixed(1)} Hz`);

      // The colour bar's range and unit; the hover readout on the ridge and off it.
      const ctl = null;
      const dock = await waitFor(page, () => data(page, DOCK), 5000, 100);
      const on = await hoverAt(page, rs[1].px, rs[1].py);
      const offY = rs[1].py < ly + lh / 2 ? rs[1].py + lh / 4 : rs[1].py - lh / 4;
      const off = await hoverAt(page, rs[1].px, offY);
      const lvOn = on?.find((b) => b.of === 'level');
      const lvOff = off?.find((b) => b.of === 'level');
      const fOn = on?.find((b) => b.axis === 'yl' && b.of === 'hover');
      const num = (s) => Number((s ?? '').replace('−', '-').split(' ')[0]);
      expect('spec: the colour bar\'s range and unit, and the hover readout: frequency in Hz, the level on the ridge near the top of the range and 20 dB lower off it', [
        dock && Number.isFinite(+dock.lo) && Number.isFinite(+dock.hi) && +dock.hi > +dock.lo ? '' : `dock ${JSON.stringify(dock ?? ctl)}`,
        dock?.unit ? '' : 'no unit',
        fOn && /Hz$/.test(fOn.text) ? '' : `frequency badge ${JSON.stringify(fOn)}`,
        lvOn && lvOn.text.endsWith(dock?.unit ?? '?') && num(lvOn.text) >= +dock.hi - 12 ? '' : `level on the ridge ${JSON.stringify(lvOn)} (range to ${dock?.hi})`,
        lvOff && num(lvOff.text) <= num(lvOn?.text) - 20 ? '' : `level off the ridge ${JSON.stringify(lvOff)}`,
      ], `range ${(+dock?.lo).toFixed(1)} to ${(+dock?.hi).toFixed(1)} ${dock?.unit}; on the ridge ${fOn?.text}, ${lvOn?.text}; off it ${lvOff?.text}`);
      await page.mouse.move(5, 5);

      // A setting recomputes; one undo entry.
      const seg = page.locator('[data-testid=plotter-spec-dock-segment]');
      const b1 = await readState(page);
      await seg.fill('256');
      await seg.press('Enter');
      const s2 = await settle(page, b1, (s) => s?.figure.spectrogram?.segment === 256, 6000);
      const d2 = await waitFor(page, async () => { const d = await data(page, DOCK); return d && d.segment === '256' && d.pending === 'false' ? d : null; }, 20000, 100);
      const u2 = await key(page, 'Control+z', (s) => (s?.figure.spectrogram?.segment ?? 1024) === 1024 && s.figure.mode === 'spectrogram');
      const d3 = await waitFor(page, async () => { const d = await data(page, DOCK); return d && d.segment === '1024' && d.pending === 'false' ? d : null; }, 20000, 100);
      expect('spec: segment 256 recomputes (bins fs/256 wide), Ctrl+Z brings 1024 back', [
        s2.ok ? '' : 'segment not saved',
        d2 && Math.abs(+d2.df - FS / 256) < 1e-6 * FS ? '' : `after 256: ${JSON.stringify(d2)}`,
        u2.ok ? '' : `undo: ${JSON.stringify(u2.state?.figure.spectrogram)}`,
        d3 && Math.abs(+d3.df - FS / 1024) < 1e-6 * FS ? '' : `after undo: ${JSON.stringify(d3)}`,
      ], `bins ${d2 ? (+d2.df).toFixed(1) : '?'} Hz, then ${d3 ? (+d3.df).toFixed(1) : '?'} Hz`);

      // The SVG export holds the picture and the colour bar.
      const svg = await exportSvg(page);
      const images = (svg.match(/<image\b/g) ?? []).length;
      expect('spec: the SVG export holds the spectrogram and its colour bar with the unit', [
        images >= 2 ? '' : `${images} images`,
        svg.includes(`>${dock?.unit}<`) ? '' : `no "${dock?.unit}" label`,
      ], `${images} images, ${(svg.length / 1024).toFixed(0)} kB`);
    } else {
      const dock = await waitFor(page, () => data(page, '[data-testid=plotter-spec-dock]'), 5000, 100);
      const harm = await waitFor(page, () => data(page, '[data-testid=plotter-harm]'), 5000, 100);
      expect('specnb: the dock\'s settings and table carry Norwegian words', [
        dock?.text.startsWith(w.title) ? '' : `settings "${dock?.text.slice(0, 60)}"`,
        harm?.text.startsWith(w.harm) ? '' : `table "${harm?.text.slice(0, 60)}"`,
        /Vindu/.test(dock?.text ?? '') && /Fargekart/.test(dock?.text ?? '') ? '' : 'no Vindu / Fargekart',
      ], `${dock?.text.slice(0, 80)}…`);
    }

    // Back to the time plot, and Ctrl+Z.
    const back = page.locator('[data-testid=plotter-spec-back]');
    const backText = ((await back.textContent().catch(() => '')) ?? '').trim();
    const b2 = await readState(page);
    await back.click();
    const s3 = await settle(page, b2, (s) => s?.figure.mode === 'line', 6000);
    const s4 = await key(page, 'Control+z', (s) => s?.figure.mode === 'spectrogram');
    expect(`${area}: "${w.back}" gives Line mode, Ctrl+Z Spectrogram mode again`, [
      backText === w.back ? '' : `button "${backText}"`,
      s3.ok ? '' : `mode ${s3.state?.figure.mode}`,
      s4.ok ? '' : `after undo ${s4.state?.figure.mode}`,
    ]);
  } finally {
    await closeArea(area, context, page);
  }
}

/** Watches for `sel` (the busy note): seen, its words, the percentages shown. */
async function watchBusy(page, sel) {
  await page.evaluate((s) => {
    const w = { seen: false, text: '', pcts: [] };
    window.__specBusy = w;
    const look = () => {
      const b = document.querySelector(s);
      if (!b) return;
      w.seen = true;
      w.text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (b.dataset.progress !== '' && b.dataset.progress !== undefined) w.pcts.push(Number(b.dataset.progress));
    };
    window.__specObs?.disconnect();
    window.__specObs = new MutationObserver(look);
    window.__specObs.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  }, sel);
}

async function busyFlow(browser, base, lang) {
  const nb = lang === 'nb';
  const area = nb ? 'specnb' : 'spec';
  const { context, page } = await openArea(browser, base, area, { start: 'keep', prepare: nb ? async (p) => p.evaluate(() => localStorage.setItem('site.lang', 'nb')) : null });
  try {
    const r0 = await openFiles(page, [squareWav(10_000_000, 10_000_000)], 90000);
    if (!r0.done?.ok) throw new Error(`the 10 M WAV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page, 60000);
    await watchBusy(page, '[data-testid=plotter-spec-stage-busy]');
    const t0 = Date.now();
    await choose(page.locator('[data-testid=plotter-mode-select]'), 'spectrogram');
    const info = await complete(page, 60000);
    const ms = Date.now() - t0;
    const b = await page.evaluate(() => { window.__specObs?.disconnect(); return window.__specBusy; });
    const gone = await waitFor(page, async () => (await page.locator('[data-testid=plotter-spec-stage-busy]').count()) === 0, 5000, 100);
    const mid = (b?.pcts ?? []).filter((p) => p > 0 && p < 100);
    expect(`${area}: on a 10 M-sample trace the plot says "${W[lang].busy} …" with a percentage, then shows the whole spectrogram`, [
      b?.seen && b.text.startsWith(W[lang].busy) ? '' : `busy ${JSON.stringify(b)}`,
      mid.length > 0 ? '' : `no percentage between 0 and 100 (${JSON.stringify(b?.pcts?.slice(0, 8))})`,
      info ? '' : 'no complete spectrogram within 60 s',
      gone ? '' : 'the busy note stayed',
    ], `"${b?.text}", ${mid.length} percentages, complete after ${ms} ms`);
  } finally {
    await closeArea(area, context, page);
  }
}

async function harmFlow(browser, base) {
  const area = 'spec';
  const { context, page } = await openArea(browser, base, area, { start: 'keep' });
  try {
    const r0 = await openFiles(page, [harmCsv()], 30000);
    if (!r0.done?.ok) throw new Error(`the CSV did not open: ${JSON.stringify(r0.done)}`);
    await whenIdle(page);
    await showFigure(page);
    await page.locator('[data-testid=plotter-mini-fft-toggle]').check();
    await openTab(page, 'measurements');
    const res = await waitFor(page, () => data(page, '[data-testid=plotter-harm-result]'), 20000, 100);
    const dbc = (res?.dbc ?? '').split(',').map(Number);
    const errs = DBC.map((d, i) => dbc[i] - d);
    const marks = await waitFor(page, () => data(page, '[data-testid=plotter-inset-harm]'), 8000, 100);
    let tsv = '';
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.click('[data-testid=plotter-harm-copy]');
      tsv = await waitFor(page, () => page.evaluate(() => navigator.clipboard.readText().catch(() => '')), 3000, 100) ?? '';
    } catch { /* the clipboard may be closed to the harness */ }
    expect('spec: the harmonic table reads H2–H4 at −40/−50/−60 dBc and THD within 0.1 dB; the inset carries the marks; Copy table gives tab-separated text', [
      res ? '' : 'no table',
      Math.abs(+res?.f0 - H0) < 0.05 ? '' : `fundamental ${res?.f0} Hz`,
      ...errs.map((e, i) => (Math.abs(e) <= 0.1 ? '' : `H${i + 2} ${dbc[i]} dBc`)),
      Math.abs(+res?.thd - THD) <= 0.1 ? '' : `THD ${res?.thd} dB, want ${THD.toFixed(3)}`,
      // The inset shows the spectrum up to its own top frequency (its 4096 points span the record): every tone below it is marked.
      marks && +marks.count === 1 + [2, 3, 4, 5, 6, 7, 8, 9, 10].filter((k) => k * H0 <= +marks.fmax).length && +marks.count >= 2 ? '' : `inset marks ${JSON.stringify(marks)}`,
      tsv.includes('\t') && /THD\t/.test(tsv) ? '' : `copied "${tsv.slice(0, 40)}"`,
    ], res ? `f0 ${(+res.f0).toFixed(3)} Hz; H2–H4 ${dbc.slice(0, 3).map((d) => d.toFixed(3)).join(', ')} dBc (errors ${errs.map((e) => e.toFixed(4)).join(', ')} dB); THD ${(+res.thd).toFixed(4)} dB (want ${THD.toFixed(4)}); SFDR ${(+res.sfdr).toFixed(2)} dBc; marks ${marks?.marks}` : '');
  } finally {
    await closeArea(area, context, page);
  }
}

export async function runSpec(browser, base) {
  section('spec');
  await guard('spec: the chirp', () => mainFlow(browser, base, 'en'));
  await guard('spec: the busy note on 10 M samples', () => busyFlow(browser, base, 'en'));
  await guard('spec: the harmonic table', () => harmFlow(browser, base));
  note('spec: the signals', `chirp ${F0 / 1e3}–${F1 / 1e3} kHz, ${N} samples at ${FS / 1e6} MS/s; harmonics of ${H0} Hz at ${HF / 1e3} kS/s, ${HN} samples; SVG in ${OUT}`);
}

export async function runSpecNb(browser, base) {
  section('spec nb');
  await guard('specnb: the chirp', () => mainFlow(browser, base, 'nb'));
  await guard('specnb: the busy note on 10 M samples', () => busyFlow(browser, base, 'nb'));
}
