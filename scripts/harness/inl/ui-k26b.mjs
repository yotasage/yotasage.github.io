// K26b (docs/inl-dnl/backlog-sweep.md; BL597, BL596, BL592), the Export tab's items found during the sweep:
// - drift (`k26bDrift`, BL597): on the example with the pair, the pair's Drift model with Show ▾ "P and N beside" goes to
//   the Export tab by its chart button as one figure "Drift model with P and N" (kind model-pn): the preview on a page
//   taller than a chart, the Figure tab with letters and no shared axis; its SVG has the three parts named after the
//   pair, P and N as the Analyser names them, each in its source's colour (the Analyser's swatches); its Python file
//   six panels with the titles (a) …, (b) …, (c) …; the saved script runs (six axes, each part on its own clock), its
//   TikZ the three titles; Add figure ▾ offers it for the pair only. Saves out/k26b-drift-pn.png (the saved PNG).
// - theoryfig (`k26bTheory`, BL596): with no log open, the Export tab offers the theory's figures (Add figure ▾ says
//   the charts need logs, the group Theory is there); Figure 11 added and drawn; the Look's palette Okabe–Ito, grid
//   major, frame axes and ticks in draw it again; its Python file (Copy ▾ Python and TikZ on, data off) has the
//   palette's colours and runs, saving its PDF and PNG (check line: the page, the shapes); its TikZ has them as
//   \definecolor; the code view's CSV says it has none. Saves out/k26b-theory-*.png.
// Called from ui.mjs in those areas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chartToTab, toAnalyser } from './ui-exports.mjs';
import { chartShow, chartTab } from './ui-strip.mjs';
import { closeAdd, openAdd, openExport } from './ui-exporttab.mjs';
import { download, mediaBox, pngInfo, setFormats, waitDrawn } from './ui-exporttab-c.mjs';
import { pickChoice } from './ui-insp.mjs';
import { findPython, runPy } from './py-util.mjs';

const idle = (page, ms = 60000) => page.waitForFunction(() => document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: ms, polling: 100 }).then(() => true, () => false);
const text = (b) => Buffer.from(b).toString('utf8').replace(/^\uFEFF/, '');

async function example(h, page) {
  await page.click('[data-testid=inl-start-example]');
  await h.waitSummary(page, { logs: 2, chip: false });
  if (await page.locator('[data-testid=inl-pair-accept]').count()) {
    await page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await h.waitSummary(page, { pair: true, chip: false });
  }
  await idle(page);
}

/** The chosen figure's file in a code view (`python`, `tikz`, `csv`): its state and text. */
async function codeView(page, mode) {
  await page.click('[data-testid=inl-xt-mode]');
  await page.click(`[data-testid=inl-xt-mode-${mode}]`);
  await page.waitForFunction(() => ['text', 'plain', 'failed'].includes(document.querySelector('[data-testid=inl-xt-code]')?.dataset.state ?? ''), null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(() => ({ state: document.querySelector('[data-testid=inl-xt-code]')?.dataset.state ?? '', text: document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '' }));
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  return r;
}

/** The selected figure saved in one format (the Files tab set to it alone). */
async function saveAs(page, fmt) {
  await setFormats(page, [fmt]);
  await waitDrawn(page, 60000);
  return download(page, () => page.click('[data-testid=inl-xt-save]'));
}

/** Runs a saved script in its own folder with the check line on; the parsed check line or the error. */
async function runSaved(dir, name, bytes) {
  const python = findPython();
  if (!python) return { skipped: true };
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes);
  const r = await runPy(python, join(dir, name), dir, { INL_PY_CHECK: '1' });
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
  return { code: r.code, err: r.err, J: line ? JSON.parse(line.slice('INL_PY_CHECK '.length)) : null };
}

const hexOf = (css) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css ?? '');
  return m ? `#${[m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('')}` : (css ?? '').toLowerCase();
};

/** BL597: the pair's Drift model with P and N as one Export tab figure. */
export async function k26bDrift(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K26b: the pair\'s Drift model with P and N as one figure (BL597)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = o.page;
  await example(h, page);
  if (!(await chartTab(page, 'model').catch(() => false))) {
    ok(false, 'K26b (BL597): the example offers the Drift model chart');
    await o.context.close();
    return;
  }
  await chartShow(page, 'model-pn', true);
  const an = await page
    .waitForFunction(() => {
      const row = document.querySelector('[data-testid=inl-drift-pn]');
      const m = row?.querySelector('[data-testid=inl-chart]');
      const minis = row ? [...row.querySelectorAll('[data-testid=inl-chart-pn]')] : [];
      if (!m || minis.length !== 2 || !(+m.dataset.marks > 0)) return null;
      // Each cell's name and swatch colour (DriftBox.tsx: a span swatch then the name).
      const cells = [...row.children].map((c) => {
        const sw = c.querySelector('span[aria-hidden]');
        return { name: (sw?.parentElement?.textContent ?? '').trim(), colour: sw ? getComputedStyle(sw).backgroundColor : '' };
      });
      return { cells, sources: [m.dataset.source, ...minis.map((q) => q.dataset.source)] };
    }, null, { timeout: 30000 })
    .then((x) => x.jsonValue(), () => null);
  ok(!!an && an.cells.length === 3, 'K26b (BL597): the Analyser shows the pair\'s drift model with P and N beside', JSON.stringify(an));
  const names = an ? an.cells.map((c) => c.name) : [];
  const colours = an ? an.cells.map((c) => hexOf(c.colour)) : [];

  // The chart button takes the three as one figure.
  const fr = await chartToTab(page, 'inl-chart-export');
  ok(fr.kind === 'model-pn' && fr.source === 'pair' && fr.state === 'drawn', 'K26b (BL597): the chart button with P and N beside adds the figure "Drift model with P and N" for the pair, drawn', `${fr.kind} ${fr.source} ${fr.state}`);
  const pv = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    const row = document.querySelector('[data-testid=inl-xt-row][data-kind="model-pn"]');
    return { w: +(c?.dataset.widthPt ?? 0), h: +(c?.dataset.heightPt ?? 0), name: row?.querySelector('[data-testid=inl-xt-name]')?.textContent?.trim() ?? '' };
  });
  await page.click('[data-testid=inl-xt-tab-figure]');
  const tab = await page.evaluate(() => ({ letters: (document.querySelector('[data-testid=inl-xt-f-letters] input') ?? document.querySelector('[data-testid=inl-xt-f-letters]'))?.checked ?? null, sharex: !!document.querySelector('[data-testid=inl-xt-f-sharex]') }));
  ok(pv.h > pv.w * 0.9 && /Drift model with P and N/.test(pv.name) && tab.letters === true && !tab.sharex, 'K26b (BL597): its preview is taller than wide (three charts), named "… · Drift model with P and N", letters on and no shared axis offered', `${pv.w} × ${pv.h} pt, "${pv.name}", ${JSON.stringify(tab)}`);

  // Saved: SVG names and colours, the Python file and script, the TikZ.
  const svg = await saveAs(page, 'svg');
  const s = svg ? text(svg.bytes) : '';
  const titles = names.map((n, i) => `(${'abc'[i]}) ${n}`);
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const hasTitles = titles.every((t) => s.includes(esc(t)));
  const hasColours = colours.every((c) => s.toLowerCase().includes(c));
  ok(!!svg && hasTitles && hasColours && names.length === 3, 'K26b (BL597): the saved SVG has the three parts named as the Analyser names them, each drawn in its source\'s colour', `${svg?.name}: ${titles.join(' | ')} ${hasTitles}; ${colours.join(', ')} ${hasColours}`);
  const py = await saveAs(page, 'python');
  const pt = py ? text(py.bytes) : '';
  ok(!!py && /plt\.subplots\(6, 1, sharex=False/.test(pt) && titles.every((t) => pt.includes(t.replace('−', '\u2212'))), 'K26b (BL597): its Python file draws six panels (o and g of each), titled (a), (b), (c) with the names', `${py?.name}: ${pt.length} characters`);
  const run = py ? await runSaved(join(OUT, 'k26b-pn'), py.name, py.bytes) : { code: -1 };
  if (!run.skipped) {
    const ax = run.J?.axes ?? [];
    // Each part's g shares its o's clock (the parts' own clocks may span the same hours, as on the example).
    const own = ax.length === 6 && [0, 2, 4].every((i) => JSON.stringify(ax[i + 1].xlim) === JSON.stringify(ax[i].xlim));
    ok(run.code === 0 && ax.length === 6 && [0, 2, 4].every((i, k) => ax[i].title === titles[k]) && own, 'K26b (BL597): the saved script runs: six axes, the three titles, each part on its own clock and its g sharing its o\'s', run.code === 0 ? ax.map((a) => `${a.title || '-'} ${a.xlim?.map((v) => (+v).toFixed(2)).join('…')}`).join(' | ') : run.err?.split('\n').slice(-3).join(' | '));
  }
  const tz = await saveAs(page, 'tikz');
  const tt = tz ? text(tz.bytes) : '';
  ok(!!tz && (tt.match(/\\begin\{axis\}/g) ?? []).length === 6 && (tt.match(/title=\{\(/g) ?? []).length === 3, 'K26b (BL597): its TikZ file has six axes and the three titles', `${tz?.name}: ${(tt.match(/\\begin\{axis\}/g) ?? []).length} axes`);
  const pdf = await saveAs(page, 'pdf');
  const mb = pdf ? mediaBox(pdf.bytes) : null;
  ok(!!mb && Math.abs(mb.w - pv.w) < 1 && Math.abs(mb.h - pv.h) < 1, 'K26b (BL597): the saved PDF is the preview\'s page', `${JSON.stringify(mb)} against ${pv.w} × ${pv.h}`);
  const png = await saveAs(page, 'png');
  if (png) writeFileSync(join(OUT, 'k26b-drift-pn.png'), png.bytes);
  ok(!!png && pngInfo(png.bytes).h > pngInfo(png.bytes).w * 0.9, 'K26b (BL597): the saved PNG', png ? JSON.stringify(pngInfo(png.bytes)) : 'none');

  // Add figure ▾: for the pair, not for a log.
  await openAdd(page, 'dac:pair');
  const forPair = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-kind][data-kind="model-pn"]')?.dataset.available ?? null);
  await closeAdd(page);
  await openAdd(page, 'dac:log:A').catch(() => {});
  const forLog = await page.evaluate(() => !!document.querySelector('[data-testid=inl-xt-kind][data-kind="model-pn"]'));
  await closeAdd(page);
  ok(forPair === 'true' && !forLog, 'K26b (BL597): Add figure ▾ offers it under Drift for the pair, not for a log', `pair ${forPair}, log ${forLog}`);
  await toAnalyser(page);
  ok(o.rec.errors.length === 0, 'K26b drift: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL596: the theory's figures with no log open, the look on them, as Python and TikZ. */
export async function k26bTheory(browser, base, flags, h) {
  const { ok, OUT } = h;
  console.log('\n=== K26b: the theory\'s figures with no log, the look, Python and TikZ (BL596)');
  const o = await h.openPage(browser, base, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = o.page;
  await openExport(page);
  await openAdd(page, null);
  const add = await page.evaluate(() => {
    const g = document.querySelector('[data-testid=inl-xt-add-panel] [role=group][data-group=theory]');
    return { note: document.querySelector('[data-testid=inl-xt-add-nodata]')?.textContent ?? '', kinds: g ? g.querySelectorAll('[data-testid=inl-xt-kind]').length : 0, other: document.querySelectorAll('[data-testid=inl-xt-add-panel] [role=group]:not([data-group=theory])').length };
  });
  ok(add.kinds === 21 && add.other === 0 && /theory/i.test(add.note), 'K26b (BL596): with no log open Add figure ▾ offers the theory\'s 21 figures, and says the charts need logs', JSON.stringify(add));
  await page.click('[data-testid=inl-xt-add-panel] [role=group][data-group=theory] [data-testid=inl-xt-kind][data-kind="theory-drift"]');
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.kind === 'theory-drift' && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn', null, { timeout: 60000, polling: 50 }).catch(() => {});
  const drawn = await page.evaluate(() => ({ kind: document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.kind ?? '', state: document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state ?? '', sig: document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '' }));
  ok(drawn.kind === 'theory-drift' && drawn.state === 'drawn', 'K26b (BL596): Figure 11 added and drawn with no log open', JSON.stringify(drawn));
  const before = await page.locator('[data-testid=inl-xt-canvas]').screenshot().catch(() => null);
  if (before) writeFileSync(join(OUT, 'k26b-theory-own.png'), before);

  // The look: Okabe–Ito, the major grid, the axes' frame, ticks in.
  await page.click('[data-testid=inl-xt-tab-look]');
  await pickChoice(page, 'inl-xt-l-palette', 'okabe-ito');
  await pickChoice(page, 'inl-xt-l-grid', 'major');
  await pickChoice(page, 'inl-xt-l-frame', 'axes');
  await pickChoice(page, 'inl-xt-l-ticks', 'in');
  await page.waitForFunction((s) => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig !== s && document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn', drawn.sig, { timeout: 30000, polling: 50 }).catch(() => {});
  await waitDrawn(page, 30000);
  const after = await page.locator('[data-testid=inl-xt-canvas]').screenshot().catch(() => null);
  if (after) writeFileSync(join(OUT, 'k26b-theory-look.png'), after);
  const sig2 = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '');
  ok(sig2 !== drawn.sig, 'K26b (BL596): the look\'s palette, grid, frame and ticks draw the theory figure again', `${drawn.sig.slice(0, 40)} → ${sig2.slice(0, 40)}`);

  // Undo the look's four entries and the Theory tab's own look comes back.
  const undone = [];
  for (let i = 0; i < 4; i++) {
    undone.push(await page.getAttribute('[data-testid=inl-xt-undo]', 'data-label'));
    await page.click('[data-testid=inl-xt-undo]');
    await page.waitForTimeout(300);
  }
  await waitDrawn(page, 30000);
  const back = await page.evaluate(() => ({ palette: document.querySelector('[data-testid=inl-xt-l-palette]')?.dataset.value ?? '', grid: document.querySelector('[data-testid=inl-xt-l-grid]')?.dataset.value ?? '', sig: document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '' }));
  const own = await page.locator('[data-testid=inl-xt-canvas]').screenshot().catch(() => null);
  ok(back.palette === 'analyser' && back.grid === 'auto' && (back.sig === drawn.sig || (!!own && !!before && Buffer.compare(own, before) === 0)), 'K26b (BL596): Undo (four entries) puts the Theory tab\'s own look back, drawn as before; Redo puts the look on again', `${undone.join(' · ')} → ${JSON.stringify(back)}; pixels the same ${!!own && !!before && Buffer.compare(own, before) === 0}`);
  for (let i = 0; i < 4; i++) {
    await page.click('[data-testid=inl-xt-redo]');
    await page.waitForTimeout(300);
  }
  await waitDrawn(page, 30000);
  ok((await page.evaluate(() => document.querySelector('[data-testid=inl-xt-canvas]')?.dataset.sig ?? '')) === sig2, 'K26b (BL596): Redo (four entries) puts the look on again');
  // Copy ▾: PNG, SVG, Python and TikZ on, data off.
  await page.click('[data-testid=inl-xt-copy]');
  const copy = await page.evaluate(() => Object.fromEntries(['png', 'svg', 'python', 'tikz', 'data'].map((k) => [k, !!document.querySelector(`[data-testid=inl-xt-copy-${k}]`)?.matches(':disabled,[aria-disabled=true],[data-disabled]')])));
  await page.keyboard.press('Escape');
  ok(!copy.png && !copy.svg && !copy.python && !copy.tikz && copy.data, 'K26b (BL596): Copy ▾ gives a theory figure as PNG, SVG, Python and TikZ; data is off', JSON.stringify(copy));
  const cv = await codeView(page, 'python');
  const csv = await codeView(page, 'csv');
  const OI = ['#0072b2', '#e69f00', '#009e73', '#d55e00', '#cc79a7', '#56b4e9'];
  ok(cv.state === 'text' && OI.some((c) => cv.text.toLowerCase().includes(c)) && /^shape\(/m.test(cv.text) && csv.state === 'plain', 'K26b (BL596): the Python view shows the figure as shapes in the palette\'s colours; the CSV view says it has none', `python ${cv.state} ${cv.text.length} chars, csv ${csv.state}`);

  // Saved: the script runs (its page, shapes and colours), the TikZ has the palette.
  const py = await saveAs(page, 'python');
  const pv = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    return { w: +(c?.dataset.widthPt ?? 0), h: +(c?.dataset.heightPt ?? 0) };
  });
  const run = py ? await runSaved(join(OUT, 'k26b-theory'), py.name, py.bytes) : { code: -1 };
  if (!run.skipped) {
    const J = run.J;
    ok(run.code === 0 && !!J && Math.abs(J.size[0] * 72 - pv.w) < 1 && Math.abs(J.size[1] * 72 - pv.h) < 1 && J.shapes > 50 && J.texts.some((t) => /Offset o\(t\)/.test(t)) && J.colours.some((c) => OI.includes(c)),
      'K26b (BL596): the saved Python script runs: the preview\'s page, the shapes, the words, the palette\'s colours', J ? `${J.size.map((v) => (v * 72).toFixed(1)).join(' × ')} pt (preview ${pv.w} × ${pv.h}), ${J.shapes} shapes, ${J.texts.length} words, ${J.colours.join(' ')}` : run.err?.split('\n').slice(-3).join(' | '));
  }
  const tz = await saveAs(page, 'tikz');
  const tt = tz ? text(tz.bytes) : '';
  ok(!!tz && /\\definecolor\{c\d+\}\{HTML\}\{(0072B2|E69F00|009E73|D55E00|CC79A7|56B4E9)\}/.test(tt) && tt.includes('\\begin{tikzpicture}') && tt.includes('Offset o(t)'), 'K26b (BL596): its TikZ file draws the shapes in the palette\'s colours, with the words', `${tz?.name}: ${tt.length} characters`);
  ok(o.rec.errors.length === 0, 'K26b theory: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
