// Area `cursors` of `npm run ui` (U3b, docs/fft/notes-U3b.md): cursors A and B on the page. On `tone-harm` (16384
// samples, f0 at bin 2011): C at the tone and Shift+C at H2 give exactly those bins (the hover's peak snap); the Cursors
// tab's numbers equal the worker's (U3a, through the page's test hook `window.__fft.cursors`) and the status line shows
// them; a drag of a line, an arrow key and a held arrow key are one undo entry each, and Undo and Redo give them back;
// Delete removes the active cursor and Escape clears nothing; P, N, N, Shift+N walk f0 → H2 → H3 → H2; a drag makes no
// React commit of the plot tree (PlotStage, PlotLegend, FftTool); a reload restores the cursors; a new fs that leaves
// B beyond the spectrum says so once on the status line, and undoing it shows B again; under the zoom FFT the tab says
// the cursors read the analysed spectrum. On `noise-white-1M` (Welch, 64 segments) the band power between the cursors
// is within 0.05 dB of the fixture's truth and every number equals the worker's. UI_SHOTS keeps A and B around the
// tone with the band shaded and the Cursors tab open, in Light and Dark.
import { check, closeArea, idle, openArea, pick, plot, shell, shot, stored, waitFor } from './ui-lib.mjs';
import { wavFixture } from './fixtures/wav.mjs';
import { fixture, forget, HARM } from './fixtures/families.mjs';

const A = 'cursors';
const VIEW = { width: 1440, height: 900 };
const CANVAS = '[data-testid=fft-plot] canvas';
const COUNT = [() => { window.__fft = { commits: {} }; }, null];
const PLOT_TREE = ['PlotStage', 'PlotLegend', 'FftTool'];

async function geom(page) {
  const d = await plot(page);
  const box = await page.locator(CANVAS).boundingBox();
  const [x, y, w, h] = d.area.split(',').map(Number);
  const [x0, x1] = d.xdomain.split(',').map(Number);
  return { area: { x, y, w, h }, dom: [x0, x1], box, drawn: Number(d.drawn ?? 0) };
}
const pageXOf = (g, f) => g.box.x + g.area.x + ((f - g.dom[0]) / (g.dom[1] - g.dom[0])) * g.area.w;
const pageY = (g, k) => g.box.y + g.area.y + k * g.area.h;
const cur = (page) => page.evaluate(() => {
  const o = document.querySelector('[data-testid=fft-cursors]');
  const s = document.querySelector('[data-testid=fft-status-cursors]');
  return { shown: !!o && !o.hidden, a: o?.dataset.a ?? '', b: o?.dataset.b ?? '', pa: Number(o?.dataset.pa), pb: Number(o?.dataset.pb), active: o?.dataset.active ?? '', band: o?.dataset.band ?? '', badges: o?.dataset.badges ?? '', status: s && !s.hidden ? s.textContent : '', fresh: s?.dataset.fresh ?? '' };
});
const undoTitle = (page) => page.evaluate(() => document.querySelector('[data-testid=fft-undo]')?.title ?? '');
const commits = (page) => page.evaluate((keys) => keys.reduce((s, k) => s + (window.__fft?.commits?.[k] ?? 0), 0), PLOT_TREE);
/** Waits until the overlay satisfies `pred`; its state (or the last one). */
const until = async (page, pred, ms = 4000) => (await waitFor(page, async () => { const c = await cur(page); return pred(c) ? c : null; }, ms)) || (await cur(page));
const steady = (page) => waitFor(page, () => page.evaluate((sel) => {
  const c = document.querySelector(sel);
  const k = Math.min(devicePixelRatio || 1, 2);
  return !!c && Math.abs(c.width - Math.round(c.clientWidth * k)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * k)) <= 1;
}, CANVAS), 8000);
async function retype(page, sel, text) {
  await page.locator(sel).click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(text, { delay: 20 });
  await page.keyboard.press('Tab');
}
async function openWav(page, name) {
  const w = wavFixture(name);
  await page.locator('input[type=file]').first().setInputFiles(w.file);
  await idle(page, 120_000, (d) => d.full === String(w.n));
  await steady(page);
  await page.waitForTimeout(300);
  return w;
}
/** Opens the dock at its Cursors tab and waits for fresh numbers. */
async function cursorsTab(page) {
  const tab = page.locator('[data-testid=fft-status-tab-cursors]');
  if (await tab.count()) await tab.click();
  else await page.locator('[data-testid=fft-dock-tab-cursors]').click();
  return waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-cursors-tab]')?.dataset.fresh === '1'), 8000);
}
/** The tab's cells (raw values) against the worker's numbers for the same bins (the test hook), exactly. */
async function tabVsWorker(page) {
  return page.evaluate(async () => {
    const t = document.querySelector('[data-testid=fft-cursors-tab]');
    const a = t.dataset.a === '' ? null : Number(t.dataset.a);
    const b = t.dataset.b === '' ? null : Number(t.dataset.b);
    const unit = document.querySelector('[data-testid=fft-y-unit]')?.dataset.value || 'dBFS';
    const scale = document.querySelector('[data-testid=fft-scale]')?.dataset.value || 'tone';
    const d = await window.__fft.cursors(a, b, unit, scale);
    const want = {
      'a-f': d.a?.f, 'a-level': d.a?.level, 'a-asd': d.a?.asd, 'a-nsd': d.a?.nsdDb,
      'b-f': d.b?.f, 'b-level': d.b?.level, 'b-asd': d.b?.asd, 'b-nsd': d.b?.nsdDb,
      df: d.band?.df, dlevel: d.band?.dLevel, power: d.band?.power, 'noise-rms': d.band?.noise?.rms,
      'mean-asd': d.band?.noise?.meanAsd, 'mean-nsd': d.band?.noise?.meanNsdDb, snr: d.band?.noise?.snrDb,
    };
    const bad = [];
    let n = 0;
    for (const [k, v] of Object.entries(want)) {
      const cell = t.querySelector(`[data-testid=fft-cursor-${k}]`);
      const got = cell?.dataset.value;
      if (v === undefined) continue;
      n++;
      if (!cell || Number(got) !== v || !cell.textContent.trim() || cell.textContent.includes('…')) bad.push(`${k}: ${got} vs ${v}`);
    }
    return { a, b, n, bad, unit, scale, bins: d.band?.bins, noiseBins: d.band?.noise?.bins, excluded: d.band?.noise?.excluded ?? [], filled: d.band?.noise?.filled, text: t.textContent.slice(0, 400) };
  });
}

/** tone-harm: placing, the numbers, the drag, the keys, the peak walk, undo, reload, the re-bin note, CZT. */
async function harm(browser, base) {
  const { context, page } = await openArea(browser, base, A, { viewport: VIEW, init: [COUNT, stored('site.theme', 'light')] });
  try {
    await openWav(page, 'tone-harm');
    await pick(page, 'fft-est', 'dft');
    await idle(page, 30_000, (d) => d.estimator === 'dft');
    await page.waitForTimeout(300);
    const sh = await shell(page);
    const k0 = Number(sh.toneBin);
    const df = Number(sh.df);
    const g = await geom(page);
    const y = pageY(g, 0.6);

    // C at the tone, Shift+C at H2: the hover's peak snap gives exactly their bins.
    await page.mouse.move(pageXOf(g, k0 * df) + 2, y);
    await page.waitForTimeout(100);
    await page.keyboard.press('c');
    await page.mouse.move(pageXOf(g, 2 * k0 * df) - 2, y);
    await page.waitForTimeout(100);
    await page.keyboard.press('Shift+C');
    let c = await until(page, (x) => x.a !== '' && x.b !== '');
    check(A, `C at the tone and Shift+C at H2 place A and B on their bins (${k0}, ${2 * k0}), B active, the band shaded`,
      Number(c.a) === k0 && Number(c.b) === 2 * k0 && k0 === HARM.m && c.active === 'b' && /^\d/.test(c.band) && /x\|a\|A /.test(c.badges) && /x\|b\|B /.test(c.badges),
      `A ${c.a}, B ${c.b}, active ${c.active}, band ${c.band}; badges ${c.badges.slice(0, 160)}`);

    // The Cursors tab: every number equals the worker's (U3a), and the status line shows them.
    const fresh = await cursorsTab(page);
    const v = await tabVsWorker(page);
    c = await cur(page);
    check(A, `the Cursors tab's ${v.n} numbers equal U3a's for the same cursors (tone-harm)`, !!fresh && v.n === 15 && v.bad.length === 0,
      `${v.n} numbers; ${v.bad.join('; ') || 'all equal'}; noise over ${v.noiseBins} bins, ${v.excluded.join(', ')} ${v.filled ? 'filled' : 'left out'}`);
    check(A, 'the status line shows A, B, Δf, ΔdB, the band, the noise and the SNR', c.fresh === '1' && /^A .*Hz .* · B .* · Δf .* · ΔdB .* · band .* · noise .* · SNR -?[\d.]+ dB$/.test(c.status), c.status);
    await shot(page, 'fft-U3b-cursors-harm.png');

    // A drag of B's line: one undo entry, no React commit of the plot tree; Undo and Redo.
    // Settle first: the counts must be still for 600 ms (the tab's opening and the analysis are over).
    await waitFor(page, async () => { const a0 = await commits(page); await page.waitForTimeout(600); return (await commits(page)) === a0; }, 10_000, 0);
    const before = await cur(page);
    const c0 = await commits(page);
    const each0 = await page.evaluate(() => ({ ...window.__fft.commits }));
    const bx = g.box.x + before.pb;
    await page.mouse.move(bx, pageY(g, 0.4));
    const grip = await page.evaluate((sel) => document.querySelector(sel).dataset.grip ?? '', CANVAS);
    await page.mouse.down();
    await page.mouse.move(bx + 60, pageY(g, 0.45), { steps: 20 });
    await page.mouse.up();
    const dragged = await until(page, (x) => x.b !== before.b);
    const c1 = await commits(page);
    const each1 = await page.evaluate(() => ({ ...window.__fft.commits }));
    const t1 = await undoTitle(page);
    await page.keyboard.press('Control+z');
    const undone = await until(page, (x) => x.b === before.b);
    const t2 = await undoTitle(page);
    await page.keyboard.press('Control+Shift+z');
    const redone = await until(page, (x) => x.b === dragged.b);
    check(A, 'a drag of a line moves that cursor as one undo entry; Undo and Redo give it back (the pointer shows the resize cursor on the line)',
      grip === '1' && Number(dragged.b) > Number(before.b) && dragged.a === before.a && /Cursor B: .* → /.test(t1) && undone.b === before.b && t2 !== t1 && redone.b === dragged.b,
      `grip ${grip}; B ${before.b} → ${dragged.b}, undo "${t1}", after Undo ${undone.b} ("${t2}"), after Redo ${redone.b}`);
    check(A, 'a drag makes no React commit of the plot tree (PlotStage, PlotLegend, FftTool)', c1 === c0 && c0 > 0, `commits ${c0} → ${c1} (${PLOT_TREE.map((k) => `${k} ${each0[k] ?? 0} → ${each1[k] ?? 0}`).join(', ')})`);

    // Arrow keys with the plot focused: one bin, Shift ten, a held key one entry.
    await page.locator(CANVAS).focus();
    const s0 = Number((await cur(page)).b);
    await page.keyboard.press('ArrowRight');
    const s1 = Number((await until(page, (x) => Number(x.b) === s0 + 1)).b);
    await page.keyboard.press('Shift+ArrowLeft');
    const s2 = Number((await until(page, (x) => Number(x.b) === s1 - 10)).b);
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    const s3 = Number((await until(page, (x) => Number(x.b) === s2 + 6)).b);
    await page.keyboard.press('Control+z');
    const u3 = Number((await until(page, (x) => Number(x.b) === s2)).b);
    await page.keyboard.press('Control+z');
    const u2 = Number((await until(page, (x) => Number(x.b) === s1)).b);
    check(A, 'the arrow keys move the active cursor one bin (Shift ten); a held key is one undo entry',
      s1 === s0 + 1 && s2 === s1 - 10 && s3 === s2 + 6 && u3 === s2 && u2 === s1, `B ${s0} → ${s1} → ${s2} → held ${s3}; Undo ${u3}, Undo ${u2}`);

    // Escape clears nothing; Delete removes the active cursor; Undo brings it back.
    await page.keyboard.press('Escape');
    const esc = await cur(page);
    await page.keyboard.press('Delete');
    const del = await until(page, (x) => x.b === '');
    await page.keyboard.press('Control+z');
    const back = await until(page, (x) => x.b !== '');
    check(A, 'Escape clears nothing; Delete removes the active cursor; Undo brings it back', esc.b !== '' && esc.a !== '' && del.b === '' && del.a !== '' && back.b === esc.b,
      `after Escape A ${esc.a} B ${esc.b}; after Delete B "${del.b}"; after Undo B ${back.b}`);

    // P, N, N, Shift+N on the whole span: f0 → H2 → H3 → H2 (U3a's walk).
    await page.keyboard.press('r');
    await page.waitForTimeout(300);
    const walk = [];
    for (const key of ['p', 'n', 'n', 'Shift+N']) {
      const was = (await cur(page)).b;
      await page.keyboard.press(key);
      const now = await until(page, (x) => x.b !== was, 3000);
      walk.push(Number(now.b));
    }
    check(A, 'P, N, N, Shift+N walk the active cursor f0 → H2 → H3 → H2', walk.join() === [k0, 2 * k0, 3 * k0, 2 * k0].join(), `B ${walk.join(' → ')} for ${[k0, 2 * k0, 3 * k0, 2 * k0].join(' → ')}`);

    // A reload restores them (the autosave).
    const kept = await cur(page);
    await waitFor(page, () => page.evaluate(() => document.querySelector('[data-testid=fft-save-state]')?.dataset.state === 'saved'), 8000);
    await page.reload({ waitUntil: 'load' });
    await idle(page, 60_000);
    await steady(page);
    const re = await until(page, (x) => x.a !== '' && x.b !== '', 8000);
    check(A, 'a reload restores both cursors', re.a === kept.a && re.b === kept.b && re.active === kept.active, `before A ${kept.a} B ${kept.b} (${kept.active}); after A ${re.a} B ${re.b} (${re.active})`);

    // A new fs that leaves B (at H2, 245 kHz) beyond the spectrum: the note once; undoing the fs shows B again.
    await retype(page, '#fft-fs', '400000');
    await idle(page, 30_000, (d) => Number(d.df) !== df);
    const gone = await until(page, (x) => x.b === '' && /Cursor B is beyond the new range and is hidden/.test(x.status), 6000);
    // (the focus is in a field after typing, where Ctrl+Z is the field's own: the Undo button)
    await page.locator('[data-testid=fft-undo]').click();
    await idle(page, 30_000, (d) => Number(d.df) === df);
    const shownAgain = await until(page, (x) => x.b === kept.b, 6000);
    check(A, 'a new fs leaving B beyond the spectrum says so on the status line and hides B; undoing it shows B again', gone.b === "" && gone.a !== "" && /beyond the new range/.test(gone.status) && shownAgain.b === kept.b && !/beyond/.test(shownAgain.status),
      `at 400 kHz: A ${gone.a}, B "${gone.b}", "${gone.status}"; after Undo B ${shownAgain.b}, "${shownAgain.status.slice(0, 80)}"`);

    // The zoom FFT: the tab says the cursors read the analysed spectrum.
    await pick(page, 'fft-est', 'czt');
    await idle(page, 30_000, (d) => d.estimator === 'czt');
    await cursorsTab(page);
    const czt = await page.evaluate(() => document.querySelector('[data-testid=fft-cursors-czt]')?.textContent ?? '');
    const zc = await cur(page);
    check(A, 'under the zoom FFT the cursors stay on the analysed bins and the Cursors tab says so', /analysed spectrum/.test(czt) && zc.b === kept.b, `"${czt}"; B ${zc.b}`);
  } finally {
    await closeArea(A, context, page);
  }
}

/** noise-white-1M (Welch, 64 segments): band power within 0.05 dB of the truth, every number the worker's. */
async function noise(browser, base) {
  const { context, page } = await openArea(browser, base, `${A}-noise`, { viewport: VIEW, init: [COUNT] });
  try {
    await openWav(page, 'noise-white-1M');
    await pick(page, 'fft-est', 'welch');
    await idle(page, 60_000, (d) => d.estimator === 'welch');
    await retype(page, '#fft-w-seg', '64');
    await idle(page, 60_000);
    await steady(page);
    await page.waitForTimeout(300);
    const g = await geom(page);
    const fs = 1e6;
    await page.keyboard.down('Alt');
    await page.mouse.move(pageXOf(g, fs / 50), pageY(g, 0.5));
    await page.waitForTimeout(100);
    await page.keyboard.press('c');
    await page.mouse.move(pageXOf(g, 0.45 * fs), pageY(g, 0.5));
    await page.waitForTimeout(100);
    await page.keyboard.press('Shift+C');
    await page.keyboard.up('Alt');
    await until(page, (x) => x.a !== '' && x.b !== '');
    await cursorsTab(page);
    const v = await tabVsWorker(page);
    const power = await page.evaluate(() => Number(document.querySelector('[data-testid=fft-cursor-power]')?.dataset.value));
    const df = Number((await shell(page)).df);
    const fx = fixture('noise-white-1M');
    const truth = fx.truth.psdV2Hz * v.bins * df;
    forget('noise-white-1M');
    const diff = 10 * Math.log10(power / truth);
    check(A, `noise-white-1M: the band power between the cursors (${v.bins} bins) is within 0.05 dB of the truth`, Math.abs(diff) <= 0.05,
      `${power.toExponential(5)} V² vs ${truth.toExponential(5)} V²: ${diff.toFixed(4)} dB; A ${v.a}, B ${v.b}, df ${df.toFixed(3)} Hz`);
    check(A, `noise-white-1M: the Cursors tab's ${v.n} numbers equal U3a's`, v.n === 15 && v.bad.length === 0, v.bad.join('; ') || `all ${v.n} equal`);
  } finally {
    await closeArea(`${A}-noise`, context, page);
  }
}

/** The shots: A and B around the tone (T), the band shaded, the Cursors tab open, Light then Dark (a reload). */
async function shots(browser, base) {
  if (!process.env.UI_SHOTS) return;
  const { context, page } = await openArea(browser, base, `${A}-shots`, { viewport: VIEW, init: [stored('site.theme', 'light')] });
  try {
    const sh = await shell(page);
    const f0 = Number(sh.toneF);
    const df = Number(sh.df);
    let g = await geom(page);
    await page.mouse.move(pageXOf(g, f0) + 40, pageY(g, 0.5));
    await page.keyboard.press('t');
    await page.waitForTimeout(600);
    g = await geom(page);
    await page.keyboard.down('Alt');
    await page.mouse.move(pageXOf(g, f0 - 12 * df), pageY(g, 0.5));
    await page.keyboard.press('c');
    await page.mouse.move(pageXOf(g, f0 + 15 * df), pageY(g, 0.5));
    await page.keyboard.press('Shift+C');
    await page.keyboard.up('Alt');
    await page.mouse.move(pageXOf(g, f0 + 5 * df), pageY(g, 0.3));
    await cursorsTab(page);
    await page.waitForTimeout(400);
    await shot(page, 'fft-U3b-cursors-light.png');
    await page.locator('[data-testid=fft-title-bar] button[aria-label="Dark"]').click();
    await page.waitForTimeout(800);
    await shot(page, 'fft-U3b-cursors-dark.png');
  } finally {
    await closeArea(`${A}-shots`, context, page);
  }
}

export async function runCursors(browser, base) {
  await harm(browser, base);
  await noise(browser, base);
  await shots(browser, base);
}
