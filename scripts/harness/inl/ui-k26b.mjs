// K26b (docs/inl-dnl/backlog-sweep.md; BL597, BL596, BL592), the Export tab's items found during the sweep:
// - drift (`k26bDrift`, BL597): on the example with the pair, the pair's Drift model with Show ▾ "P and N beside" goes to
//   the Export tab by its chart button as one figure "Drift model with P and N" (kind model-pn): the preview on a page
//   taller than a chart, the Figure tab with letters and no shared axis; its SVG has the three parts named after the
//   pair, P and N as the Analyser names them, each in its source's colour (the Analyser's swatches); its Python file
//   nine panels (o, g and, K31, the change per run) with the titles (a) …, (b) …, (c) …; the saved script runs (nine axes, each part on its own clock), its
//   TikZ the three titles; Add figure ▾ offers it for the pair only. Saves out/k26b-drift-pn.png (the preview).
// - theoryfig (`k26bTheory`, BL596): with no log open, the Export tab offers the theory's figures (Add figure ▾ says
//   the charts need logs, the group Theory is there); Figure 11 added and drawn; the Look's palette Okabe–Ito, grid
//   major, frame axes and ticks in draw it again; its Python file (Copy ▾ Python and TikZ on, data off) has the
//   palette's colours and runs, saving its PDF and PNG (check line: the page, the shapes); its TikZ has them as
//   \definecolor; the code view's CSV says it has none. Saves out/k26b-theory-*.png.
// - results (`k26bPoly`, BL592): the owner's A0/B0 paired (else the example): the Inspector's Linearity section has the
//   weighted polynomial of the log and of the pair, every order's χ², DoF, F with its 95 % point and AICc; the pair's
//   chosen order and reduced χ² are the INL chart's (Show ▾ "Weighted polynomial"); every AICc, F and DoF equals
//   polyChoice.ts' formula on the row's χ², the chosen order is the F-test's, and with AICc in Show ▾ the smallest
//   AICc's. Saves out/k26b-insp-poly.png.
// - exports and report (`k26bPolyExports`, BL592): the chart button takes Show ▾'s weighted polynomial, bounds and the
//   pair's noise into the Export tab's figure (its box on), whose Python and TikZ draw them (the saved scripts run);
//   the longer report draws the weighted polynomial and the Averaging chart's bounds as the Analyser shows them.
// Called from ui.mjs in those areas.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chartToTab, toAnalyser } from './ui-exports.mjs';
import { chartShow, chartTab } from './ui-strip.mjs';
import { closeAdd, openAdd, openExport } from './ui-exporttab.mjs';
import { download, mediaBox, pngInfo, setFormats, waitDrawn } from './ui-exporttab-c.mjs';
import { openSection, pickChoice } from './ui-insp.mjs';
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
  ok(!!py && /plt\.subplots\(9, 1, sharex=False/.test(pt) && titles.every((t) => pt.includes(t.replace('−', '\u2212'))), 'K26b (BL597): its Python file draws nine panels (o, g and the change per run of each), titled (a), (b), (c) with the names', `${py?.name}: ${pt.length} characters`);
  const run = py ? await runSaved(join(OUT, 'k26b-pn'), py.name, py.bytes) : { code: -1 };
  if (!run.skipped) {
    const ax = run.J?.axes ?? [];
    // Each part's g shares its o's clock (the parts' own clocks may span the same hours, as on the example).
    const own = ax.length === 9 && [0, 3, 6].every((i) => JSON.stringify(ax[i + 1].xlim) === JSON.stringify(ax[i].xlim));
    ok(run.code === 0 && ax.length === 9 && [0, 3, 6].every((i, k) => ax[i].title === titles[k]) && own, 'K26b (BL597): the saved script runs: nine axes, the three titles, each part on its own clock and its g sharing its o\'s', run.code === 0 ? ax.map((a) => `${a.title || '-'} ${a.xlim?.map((v) => (+v).toFixed(2)).join('…')}`).join(' | ') : run.err?.split('\n').slice(-3).join(' | '));
  }
  const tz = await saveAs(page, 'tikz');
  const tt = tz ? text(tz.bytes) : '';
  ok(!!tz && (tt.match(/\\begin\{axis\}/g) ?? []).length === 9 && (tt.match(/title=\{\(/g) ?? []).length === 3, 'K26b (BL597): its TikZ file has nine axes and the three titles', `${tz?.name}: ${(tt.match(/\\begin\{axis\}/g) ?? []).length} axes`);
  const pdf = await saveAs(page, 'pdf');
  const mb = pdf ? mediaBox(pdf.bytes) : null;
  ok(!!mb && Math.abs(mb.w - pv.w) < 1 && Math.abs(mb.h - pv.h) < 1, 'K26b (BL597): the saved PDF is the preview\'s page', `${JSON.stringify(mb)} against ${pv.w} × ${pv.h}`);
  const png = await saveAs(page, 'png');
  // The preview (at most 1 000 px wide), not the saved 1 520 px PNG.
  await page.locator('[data-testid=inl-xt-canvas]').screenshot({ path: join(OUT, 'k26b-drift-pn.png') }).catch(() => {});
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

// ── BL592 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The owner's A0/B0 as a pair (else the example), the pair accepted. */
async function openPair(h, browser, base) {
  const { openPage, waitSummary, dropFiles, ownerDir, existsSync, readFileSync } = h;
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const a0p = ownerDir ? join(ownerDir, 'A0.CSV') : '';
  const b0p = ownerDir ? join(ownerDir, 'B0.CSV') : '';
  let what = 'owner A0/B0';
  if (dropFiles && a0p && existsSync(a0p) && existsSync(b0p)) {
    await dropFiles(o.page, [{ name: 'A0.CSV', b64: readFileSync(a0p).toString('base64') }, { name: 'B0.CSV', b64: readFileSync(b0p).toString('base64') }]);
    await waitSummary(o.page, { logs: 2 });
  } else {
    what = 'example';
    await o.page.click('[data-testid=inl-start-example]');
    await waitSummary(o.page, { logs: 2, chip: false });
  }
  if (await o.page.locator('[data-testid=inl-pair-accept]').count()) {
    await o.page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
    await waitSummary(o.page, { logs: 2, pair: true }).catch(() => {});
  }
  await idle(o.page);
  return { o, page: o.page, what };
}

const chartData = (page) => page.evaluate(() => ({ ...(document.querySelector('[data-testid=inl-chart]')?.dataset ?? {}) }));
async function untilChart(page, pred, ms = 60000) {
  const t0 = Date.now();
  let d = {};
  while (Date.now() - t0 < ms) {
    d = await chartData(page);
    if (pred(d)) return d;
    await page.waitForTimeout(100);
  }
  return d;
}
const chiOf = (r) => (r >= 100 ? r.toFixed(0) : r.toPrecision(3));

/** BL592: the weighted polynomial in the Inspector, every order's χ², F and AICc, the chosen one the chart's. */
export async function k26bPoly(browser, base, flags, h) {
  const { ok } = h;
  console.log('\n=== K26b: the weighted polynomial in the Inspector (BL592)');
  const { o, page, what } = await openPair(h, browser, base);
  await chartTab(page, 'inl');
  await chartShow(page, 'wpoly', true);
  const c = await untilChart(page, (d) => d.kind === 'inl' && /order \d+ \(F-test\), reduced χ² [\d.]+/.test(d.wpoly ?? ''));
  const m = /order (\d+) \(F-test\), reduced χ² ([\d.]+)/.exec(c.wpoly ?? '');
  await openSection(page, 'linearity');
  await page.waitForSelector('[data-testid=inl-insp-poly][data-source=pair]', { timeout: 30000 }).catch(() => {});
  const polys = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=inl-insp-poly]')].map((e) => ({
      source: e.dataset.source, degree: +(e.dataset.degree || NaN), rule: e.dataset.rule, reduced: +(e.dataset.reduced ?? NaN), n: +(e.dataset.n ?? NaN), head: e.querySelector('p')?.textContent ?? '',
      rows: [...e.querySelectorAll('[data-testid=inl-insp-poly-row]')].map((r) => ({ d: +r.dataset.degree, p: +r.dataset.p, chi2: +r.dataset.chi2, dof: +r.dataset.dof, f: +r.dataset.f, fCrit: +r.dataset.fcrit, aicc: +r.dataset.aicc, chosen: r.getAttribute('aria-current') === 'true', cells: [...r.querySelectorAll('td')].map((td) => td.textContent) })),
    })),
  );
  const pair = polys.find((q) => q.source === 'pair');
  ok(polys.length === 2 && !!pair && polys.every((q) => q.rows.length >= 2), `K26b (BL592, ${what}): the Linearity section has the weighted polynomial of the log and of the pair, each with every order tried`, polys.map((q) => `${q.source}: ${q.rows.length} orders, ${q.head}`).join(' | '));
  ok(!!m && !!pair && pair.degree === +m[1] && chiOf(pair.reduced) === m[2] && pair.head.includes(`order ${m[1]}`) && pair.head.includes(`reduced χ² ${m[2]}`), 'K26b (BL592): the pair\'s chosen order and reduced χ² are the INL chart\'s weighted polynomial\'s', `chart "${c.wpoly}", Inspector ${pair?.head}`);
  // Every order's numbers against an independent computation from its χ², p and n (polyChoice.ts' formulas).
  const bad = [];
  for (const q of polys) {
    q.rows.forEach((r, i) => {
      const k = r.p + 1;
      const aicc = q.n * Math.log(r.chi2 / q.n) + 2 * k + (2 * k * (k + 1)) / (q.n - k - 1);
      if (!(Math.abs(aicc - r.aicc) <= 1e-9 * Math.max(1, Math.abs(aicc)))) bad.push(`${q.source} ${r.d}: AICc ${r.aicc} vs ${aicc}`);
      if (r.dof !== q.n - r.p) bad.push(`${q.source} ${r.d}: dof ${r.dof}`);
      if (i > 0) {
        const f = (q.rows[i - 1].chi2 - r.chi2) / (r.chi2 / r.dof);
        if (!(Math.abs(f - r.f) <= 1e-9 * Math.max(1, Math.abs(f)))) bad.push(`${q.source} ${r.d}: F ${r.f} vs ${f}`);
      } else if (Number.isFinite(r.f)) bad.push(`${q.source} ${r.d}: F of the first order`);
      if (r.cells[5] !== r.aicc.toFixed(1)) bad.push(`${q.source} ${r.d}: AICc shown "${r.cells[5]}"`);
    });
    // The F-test's order: from the top down, the first whose F passes its 95 % point.
    let pick = q.rows.length - 1;
    while (pick > 0 && !(q.rows[pick].f > q.rows[pick].fCrit)) pick--;
    const chosen = q.rows.findIndex((r) => r.chosen);
    if (q.rule === 'ftest' && (chosen !== pick || q.rows[pick].d !== q.degree)) bad.push(`${q.source}: chosen ${chosen} (${q.degree}), the F-test gives ${pick}`);
    const red = q.rows[chosen].chi2 / q.rows[chosen].dof;
    if (!(Math.abs(red - q.reduced) <= 1e-12 * red)) bad.push(`${q.source}: reduced ${q.reduced} vs ${red}`);
  }
  ok(!bad.length, 'K26b (BL592): every order\'s AICc, F and degrees of freedom equal polyChoice.ts\' formulas on its χ²; the chosen order is the F-test\'s, its reduced χ² χ²/DoF', bad.slice(0, 4).join('; ') || polys.map((q) => q.rows.map((r) => `${q.source} ${r.d}: χ² ${r.chi2.toPrecision(4)} F ${Number.isFinite(r.f) ? r.f.toPrecision(3) : '–'} AICc ${r.aicc.toFixed(1)}${r.chosen ? ' *' : ''}`).join(', ')).join(' | '));
  // AICc: the rule follows Show ▾ and the Inspector says so.
  await chartShow(page, 'poly-aic', true);
  const aic = await page.waitForFunction(() => document.querySelector('[data-testid=inl-insp-poly][data-source=pair]')?.dataset.rule === 'aic', null, { timeout: 120000 }).then(() => true, () => false);
  const ac = await page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-insp-poly][data-source=pair]');
    const rows = [...(e?.querySelectorAll('[data-testid=inl-insp-poly-row]') ?? [])].map((r) => ({ a: +r.dataset.aicc, chosen: r.getAttribute('aria-current') === 'true' }));
    return { rows, head: e?.querySelector('p')?.textContent ?? '' };
  });
  const min = ac.rows.reduce((b, r, i) => (r.a < ac.rows[b].a ? i : b), 0);
  ok(aic && ac.rows[min]?.chosen && /AICc/.test(ac.head), 'K26b (BL592): with AICc chosen in Show ▾ the Inspector marks the order of the smallest AICc', `${ac.head}; ${ac.rows.map((r) => `${r.a.toFixed(1)}${r.chosen ? '*' : ''}`).join(' ')}`);
  await chartShow(page, 'poly-aic', false);
  await page.locator('[data-testid=inl-insp-polys]').screenshot({ path: join(h.OUT, 'k26b-insp-poly.png') }).catch(() => {});
  ok(o.rec.errors.length === 0, 'K26b poly: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}

/** BL592: K7p's results in the Export tab's files and the report: the weighted polynomial, the bounds, the pair's noise. */
export async function k26bPolyExports(browser, base, flags, h) {
  const { ok, OUT, want } = h;
  console.log('\n=== K26b: K7p\'s results in the Python script, TikZ and the report (BL592)');
  const { o, page, what } = await openPair(h, browser, base);
  if (want('exports')) {
    // INL with the weighted polynomial: the chart button copies the choice; Python and TikZ draw it.
    await chartTab(page, 'inl');
    await chartShow(page, 'wpoly', true);
    const c = await untilChart(page, (d) => /order \d+/.test(d.wpoly ?? ''));
    const fr = await chartToTab(page, 'inl-chart-export');
    await page.click('[data-testid=inl-xt-tab-figure]');
    const box = await page.evaluate(() => (document.querySelector('[data-testid=inl-xt-f-opt-wpoly] input') ?? document.querySelector('[data-testid=inl-xt-f-opt-wpoly]'))?.checked ?? null);
    const py = await saveAs(page, 'python');
    const pt = py ? text(py.bytes) : '';
    const name = (c.wpoly ?? '').trim();
    ok(fr.kind === 'inl' && box === true && pt.includes(name) && /linestyle=\(0, \(/.test(pt), `K26b (BL592, ${what}): the INL figure from the chart takes "Weighted polynomial" (its box on), and its Python file draws it under the chart's name, dash-dot`, `${fr.kind}, box ${box}, "${name}" ${pt.includes(name)}`);
    const run = py ? await runSaved(join(OUT, 'k26b-wpoly'), py.name, py.bytes) : { code: -1 };
    const texts = (J) => [...(J?.legend?.texts ?? []), ...(J?.axes ?? []).flatMap((a) => a.legend ?? [])];
    if (!run.skipped) ok(run.code === 0 && texts(run.J).includes(name), 'K26b (BL592): the saved script runs, the weighted polynomial in its legend under the chart\'s name', run.code === 0 ? texts(run.J).join(' | ') : run.err?.split('\n').slice(-2).join(' | '));
    const tz = await saveAs(page, 'tikz');
    ok(!!tz && /% .*Weighted polynomial/.test(text(tz.bytes)) && /dash pattern/.test(text(tz.bytes)), 'K26b (BL592): its TikZ file draws it too, dashed', tz?.name);
    await toAnalyser(page);
    // Averaging with its 95 % bounds.
    if (await chartTab(page, 'allan').catch(() => false)) {
      await chartShow(page, 'allan-ci', true);
      await untilChart(page, (d) => d.kind === 'allan' && d.bounds === '1', 30000);
      const fa = await chartToTab(page, 'inl-chart-export');
      const pa = await saveAs(page, 'python');
      const at = pa ? text(pa.bytes) : '';
      ok(fa.kind === 'allan' && /fill_between/.test(at) && /95 % bounds/.test(at), 'K26b (BL592): the Averaging figure with "95 % bounds" draws the band in its Python file', `${fa.kind}: fill_between ${/fill_between/.test(at)}`);
      const ra = pa ? await runSaved(join(OUT, 'k26b-allan'), pa.name, pa.bytes) : { code: -1 };
      if (!ra.skipped) ok(ra.code === 0 && texts(ra.J).includes('95 % bounds'), 'K26b (BL592): its script runs, the bounds in its legend', ra.code === 0 ? texts(ra.J).join(' | ') : ra.err?.split('\n').slice(-2).join(' | '));
      await toAnalyser(page);
    }
    // The pair's noise as its differential and common mode.
    if (await chartTab(page, 'noise').catch(() => false)) {
      await chartShow(page, 'noise-pair', true);
      await untilChart(page, (d) => d.kind === 'noise' && d.noiseIds === 'diff|cm', 30000);
      const fn = await chartToTab(page, 'inl-chart-export');
      const pn = await saveAs(page, 'python');
      const nt = pn ? text(pn.bytes) : '';
      ok(fn.kind === 'noise' && /Common mode/.test(nt), 'K26b (BL592): the pair\'s Noise figure with "Differential and common mode" has the common mode in its Python file', `${fn.kind}: ${nt.length} characters`);
      await toAnalyser(page);
    }
  }
  if (want('report')) {
    // The report: the first page's INL with the weighted polynomial, the longer report's Averaging with its bounds.
    await chartTab(page, 'inl');
    await chartShow(page, 'wpoly', true).catch(() => {});
    if (await chartTab(page, 'allan').catch(() => false)) await chartShow(page, 'allan-ci', true).catch(() => {});
    await openExport(page);
    const sel = '[data-testid=inl-xt-data-row][data-kind="report-html"] [data-testid=inl-xt-report-length]';
    await page.waitForSelector(sel, { timeout: 30000 });
    // Scrolled to first, as a scroll closes its list.
    await page.locator(sel).scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.click(sel);
    await page.click('[data-testid=inl-xt-report-length-list] [role=option][data-value="long"]');
    const html = await download(page, () => page.click('[data-testid=inl-xt-data-row][data-kind="report-html"] [data-testid=inl-xt-data-save]'), 180000);
    const ht = html ? text(html.bytes) : '';
    ok(!!html && /Weighted polynomial, order \d/.test(ht) && /95 % bounds/.test(ht), 'K26b (BL592): the longer report draws the weighted polynomial on the INL and the Averaging chart\'s bounds, as the Analyser shows them', `${html?.name}: ${ht.length} characters`);
    await toAnalyser(page);
  }
  ok(o.rec.errors.length === 0, 'K26b poly exports: no page error', o.rec.errors.slice(0, 3).join(' '));
  await o.context.close();
}
