// P6c-2 (D54, D55), area `exports`: the dialog "Figure for publication…" (components/Inl/FigureExport.tsx). For the
// INL chart, a More ▾ chart (Runs), the Sweep and an ADC chart (`?inlFixture=adc`), opened from the chart's export
// button: the focus inside, the IEEE one-column preset chosen; the PNG at 2100 × 1500 px with a 600 dpi pHYs, the SVG
// 252 pt wide (× 180 pt), the PDF's MediaBox 252 × 180 pt, the `.py` run with INL_PY_CHECK=1 as check-py.mjs runs
// them (its figure 3.5 × 2.5 in, its PNG and PDF written; skipped with a note where Python with numpy and matplotlib is
// missing), the ZIP holding the PDF, SVG, PNG, `.py` and `_data.csv` (its script reads the CSV and runs too), Copy
// Python putting the downloaded script on the clipboard; the preview equal to the PNG at 96 DPI (DPI typed: same
// pixel size, mean difference under 1 %), Reset giving the Default; Escape closing with the focus back on the opener.
// Then Export ▾'s item opens it, the setup survives a reload under ys.plotter.exportSetup.v1, `?inlSlowParts` and the
// ZIP's wait are left to area parts, and Norwegian at 390 px fits without sideways overflow.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tab, waitBox } from './ui-compare.mjs';
import { showSweep } from './ui-overview.mjs';
import { findPython, runPy } from './py-util.mjs';

const KEY = 'ys.plotter.exportSetup.v1';
const IEEE = { wPt: 252, hPt: 180, pngW: 2100, pngH: 1500, dpi: 600 };

let python;
const py = () => (python === undefined ? (python = findPython()) : python);

/** PNG pixel size and the DPI of its pHYs (null without). */
export function pngInfo(b) {
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  let dpi = null;
  for (let at = 8; at + 8 <= b.length; ) {
    const len = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    if (type === 'pHYs') {
      dpi = b[at + 16] === 1 ? b.readUInt32BE(at + 8) * 0.0254 : null;
      break;
    }
    if (type === 'IDAT') break;
    at += 12 + len;
  }
  return { w, h, dpi };
}

async function download(page, testId, ms = 60000) {
  const dl = page.waitForEvent('download', { timeout: ms });
  await page.click(`[data-testid=${testId}]`);
  const d = await dl;
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}

/** Opens the dialog from a menu button and its item; whether the focus went inside. */
export async function openFig(page, menu, item) {
  await page.click(`[data-testid=${menu}]`);
  await page.click(`[data-testid=${item}]`);
  await page.locator('[data-testid=inl-fig]').waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-fig]')?.contains(document.activeElement), null, { timeout: 5000 }).catch(() => {});
  return page.evaluate(() => document.querySelector('[data-testid=inl-fig]').contains(document.activeElement));
}

/** The preview once drawn: its pixel size (and the caption's words). */
async function previewSize(page, w, h) {
  await page.waitForFunction(({ w, h }) => {
    const c = document.querySelector('[data-testid=inl-fig-preview]');
    // data-w: the preview the dialog has laid out (its caption with it), not only the canvas drawn.
    return c && (w === null ? !!c.dataset.w : c.width === w && c.height === h && +c.dataset.w === w / devicePixelRatio) && document.querySelector('[data-testid=inl-fig-caption]')?.textContent !== '';
  }, { w, h }, { timeout: 30000 }).catch(() => {});
  return page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-fig-preview]');
    return { w: c.width, h: c.height, caption: document.querySelector('[data-testid=inl-fig-caption]')?.textContent };
  });
}

async function untilStatus(page, kind, ms = 60000) {
  return page.waitForFunction((k) => document.querySelector('[data-testid=inl-fig-status]')?.dataset.kind === k, kind, { timeout: ms }).then(() => true, () => false);
}

/** Runs a script with INL_PY_CHECK=1 in `dir`; the check line, or why not. */
async function runScript(dir, file, stem) {
  const p = py();
  if (!p) return { skipped: true };
  const r = await runPy(p, file, dir, { INL_PY_CHECK: '1' });
  const line = r.out.split(/\r?\n/).find((l) => l.startsWith('INL_PY_CHECK '));
  if (r.code !== 0 || !line) return { ok: false, why: `exit ${r.code}: ${r.err.trim().split('\n').slice(-2).join(' | ')}` };
  const J = JSON.parse(line.slice('INL_PY_CHECK '.length));
  const png = readFileSync(`${dir}/${stem}.png`);
  const pi = pngInfo(png);
  let pdf = false;
  try {
    pdf = readFileSync(`${dir}/${stem}.pdf`).toString('latin1', 0, 5) === '%PDF-';
  } catch {
    pdf = false;
  }
  const ok = Math.abs(J.size[0] - 3.5) < 1e-9 && Math.abs(J.size[1] - 2.5) < 1e-9 && J.axes.length >= 1 && J.font === 'STIXGeneral' && Math.abs(pi.w - 3.5 * J.dpi) <= 1 && Math.abs(pi.h - 2.5 * J.dpi) <= 1 && pdf && J.artists.length > 0;
  return { ok, why: `${J.size.join(' × ')} in, ${J.axes.length} axes, ${J.artists.length} artists, PNG ${pi.w} × ${pi.h} at ${J.dpi} dpi, PDF ${pdf}` };
}

/** Every format at IEEE one column, the clipboard, the preview against the PNG at 96 DPI, Reset, Escape. */
async function checkDialog(h, page, label, menu, unzip) {
  const { ok, join, OUT } = h;
  const item = `${menu}-pub`;
  const inside = await openFig(page, menu, item);
  const named = await page.evaluate(() => document.querySelector('[data-testid=inl-fig]')?.getAttribute('aria-labelledby'));
  ok(inside && named === 'inl-fig-title', `${label}: "Figure for publication…" opens the dialog, labelled, with the focus inside`, `focus inside ${inside}, labelled by ${named}`);
  await page.selectOption('#export-size-preset', 'ieee-single');
  const pv = await previewSize(page, 336, 240);
  ok(pv.w === 336 && pv.h === 240, `${label}: the IEEE one-column preview is 336 × 240 px (252 × 180 pt at 96 DPI)`, `${pv.w} × ${pv.h}, "${pv.caption}"`);

  const dir = join(OUT, 'p6c2', label);
  mkdirSync(dir, { recursive: true });
  const got = {};
  for (const fmt of ['png', 'svg', 'pdf', 'py', 'zip']) {
    got[fmt] = await download(page, `inl-fig-${fmt}`);
    writeFileSync(join(dir, got[fmt].name), got[fmt].bytes);
    await untilStatus(page, 'done', 10000);
  }
  const pi = pngInfo(got.png.bytes);
  ok(pi.w === IEEE.pngW && pi.h === IEEE.pngH && Math.abs((pi.dpi ?? 0) - IEEE.dpi) < 0.1, `${label}: the PNG is ${IEEE.pngW} × ${IEEE.pngH} px at ${IEEE.dpi} dpi (pHYs)`, `${got.png.name}: ${pi.w} × ${pi.h}, ${pi.dpi?.toFixed(2)} dpi`);
  const svg = got.svg.bytes.toString('utf8');
  const sw = /<svg[^>]*\swidth="([\d.]+)pt"[^>]*\sheight="([\d.]+)pt"/.exec(svg);
  ok(!!sw && +sw[1] === IEEE.wPt && +sw[2] === IEEE.hPt && /@font-face/.test(svg), `${label}: the SVG is 252 × 180 pt with its font`, sw ? `${sw[1]} × ${sw[2]} pt` : 'no size in pt');
  const mb = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(got.pdf.bytes.toString('latin1'));
  ok(!!mb && Math.abs(+mb[1] - IEEE.wPt) < 0.01 && Math.abs(+mb[2] - IEEE.hPt) < 0.01, `${label}: the PDF page is 252 × 180 pt`, mb ? `${mb[1]} × ${mb[2]}` : 'no MediaBox');
  const script = got.py.bytes.toString('utf8');
  ok(got.py.name.endsWith('.py') && /import matplotlib/.test(script), `${label}: the Python file is a matplotlib script`, got.py.name);
  const stem = got.py.name.slice(0, -3);
  const run = await runScript(dir, join(dir, got.py.name), stem);
  if (run.skipped) console.log(`NOTE ${label}: Python with numpy and matplotlib not found: the script is not run`);
  else ok(run.ok, `${label}: the .py runs (INL_PY_CHECK) at 3.5 × 2.5 in, writing its PNG and PDF`, run.why);

  const files = unzip(new Uint8Array(got.zip.bytes));
  const names = Object.keys(files);
  const ext = (e) => names.filter((n) => n.endsWith(e));
  const zipPy = ext('.py')[0];
  const zipCsv = ext('_data.csv')[0];
  const five = names.length === 5 && ext('.pdf').length === 1 && ext('.svg').length === 1 && ext('.png').length === 1 && !!zipPy && !!zipCsv;
  const zipPng = ext('.png')[0] ? pngInfo(Buffer.from(files[ext('.png')[0]])) : null;
  const reads = zipPy ? new TextDecoder().decode(files[zipPy]).includes(`read_data(os.path.join(HERE, "${zipCsv}"))`) : false;
  ok(five && reads && zipPng?.w === IEEE.pngW, `${label}: the ZIP holds the PDF, SVG, PNG, the .py and its _data.csv, the script reading the CSV`, names.join(', '));
  if (five && py()) {
    const zdir = join(dir, 'zip');
    mkdirSync(zdir, { recursive: true });
    for (const n of names) writeFileSync(join(zdir, n), files[n]);
    const zr = await runScript(zdir, join(zdir, zipPy), zipPy.slice(0, -3));
    ok(zr.ok, `${label}: the ZIP's script runs on its CSV`, zr.why);
  }

  await page.click('[data-testid=inl-fig-copy]');
  await untilStatus(page, 'done', 20000);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch((e) => `!${e.message}`);
  // The system clipboard may turn line ends into CR LF (Windows).
  ok(clip.split('\r\n').join('\n') === script, `${label}: Copy Python puts the downloaded script on the clipboard`, `${clip.length} and ${script.length} characters`);

  // The preview against the PNG at 96 DPI (the DPI typed makes the setup Custom).
  await page.fill('#export-dpi', '96');
  await page.press('#export-dpi', 'Enter');
  await page.waitForFunction(() => /96 DPI/.test(document.querySelector('[data-testid=inl-fig-size]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
  const p96 = await download(page, 'inl-fig-png');
  await untilStatus(page, 'done', 10000);
  const cmp = await page.evaluate(async (b64) => {
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
    const pv = document.querySelector('[data-testid=inl-fig-preview]');
    const a = pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data;
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    if (bmp.width !== pv.width || bmp.height !== pv.height) return { same: false, pw: pv.width, ph: pv.height, w: bmp.width, h: bmp.height };
    const b = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    let sum = 0;
    let far = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
      sum += d;
      if (d > 64) far++;
    }
    const n = a.length / 4;
    return { same: true, pw: pv.width, ph: pv.height, w: bmp.width, h: bmp.height, mean: sum / n / 255, far: far / n };
  }, p96.bytes.toString('base64'));
  ok(cmp.same && cmp.mean < 0.01 && cmp.far < 0.01, `${label}: the preview equals the PNG at 96 DPI (pixel size, mean difference under 1 %)`, `preview ${cmp.pw} × ${cmp.ph}, PNG ${cmp.w} × ${cmp.h}${cmp.same ? `, mean ${(cmp.mean * 100).toFixed(2)} %, far ${(cmp.far * 100).toFixed(2)} %` : ''}`);

  // Reset: the Default (the plotter's rule: forgotten from storage).
  await page.click('[data-testid=export-setup-reset]');
  const reset = await page.evaluate((k) => ({ preset: document.querySelector('#export-size-preset')?.value, kept: localStorage.getItem(k) }), KEY);
  ok(reset.preset === 'screen' && reset.kept === null, `${label}: Reset gives the Default (and forgets the kept setup)`, JSON.stringify(reset));

  // Escape: closed, the focus back on the opener.
  await page.keyboard.press('Escape');
  const back = await page.waitForFunction((m) => !document.querySelector('[data-testid=inl-fig]') && document.activeElement?.dataset?.testid === m, menu, { timeout: 5000 }).then(() => true, () => false);
  const at = await page.evaluate(() => document.activeElement?.dataset?.testid ?? document.activeElement?.tagName);
  ok(back, `${label}: Escape closes the dialog with the focus back on ${menu}`, at);
}

/** Area exports' part for the dialog. */
export async function figExportFlow(browser, base, h) {
  const { ok, openPage, waitSummary, noOverflow, ROOT, join } = h;
  const { unzipSync } = createRequire(join(ROOT, 'package.json'))('fflate');
  console.log('\n--- exports: Figure for publication… (P6c-2)');
  const clip = { permissions: ['clipboard-read', 'clipboard-write'] };
  const o = await openPage(browser, base, clip);
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true, chip: false });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await waitBox(page, (c) => c.kind === 'inl');
  await checkDialog(h, page, 'inl', 'inl-chart-export', unzipSync);
  await tab(page, 'runs');
  await waitBox(page, (c) => c.kind === 'runs');
  await checkDialog(h, page, 'runs', 'inl-chart-export', unzipSync);
  await showSweep(page);
  await page.locator('[data-testid=inl-sweep-export]').waitFor({ timeout: 30000 });
  await checkDialog(h, page, 'sweep', 'inl-sweep-export', unzipSync);

  // Export ▾'s item; the setup kept across a reload under the plotter's key.
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await waitBox(page, (c) => c.kind === 'inl');
  const fromMenu = await openFig(page, 'inl-export-menu', 'inl-exp-fig-chart-pub');
  ok(fromMenu, 'Export ▾\'s "Chart: …: figure for publication…" opens the dialog with the focus inside');
  await page.selectOption('#export-size-preset', 'ieee-single');
  const kept = await page.evaluate((k) => localStorage.getItem(k), KEY);
  await page.keyboard.press('Escape');
  await page.reload({ waitUntil: 'load' });
  await page.locator('[data-testid=inl-shell]').waitFor({ timeout: 20000 });
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2, chip: false });
  await page.click('[data-testid=inl-pair-accept]');
  await waitSummary(page, { pair: true, chip: false });
  await page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await waitBox(page, (c) => c.kind === 'inl');
  await openFig(page, 'inl-chart-export', 'inl-chart-export-pub');
  const after = await page.evaluate(() => document.querySelector('#export-size-preset')?.value);
  ok(/"preset":"ieee-single"/.test(kept ?? '') && after === 'ieee-single', `the setup survives a reload under ${KEY} (the plotter's)`, `kept ${kept?.slice(0, 60)}…, after the reload ${after}`);
  await page.click('[data-testid=export-setup-reset]');
  await page.keyboard.press('Escape');
  ok(o.rec.outside.length === 0 && o.rec.errors.length === 0, 'the dialog: no outside request, no page error', [...o.rec.outside, ...o.rec.errors].slice(0, 3).join(' '));
  await o.context.close();

  // An ADC chart.
  const a = await openPage(browser, base, clip, '?inlFixture=adc');
  // The fixture's first ADC log through the source switch (ui-adc.mjs showAdc), the Sweep left if shown.
  await a.page.waitForSelector('[data-testid=inl-chart-source] option[data-adc]', { state: 'attached', timeout: 90000 });
  await a.page.selectOption('[data-testid=inl-chart-source]', await a.page.evaluate(() => document.querySelector('[data-testid=inl-chart-source] option[data-adc]').value));
  await a.page.locator('[data-testid=inl-adc-export]').waitFor({ timeout: 90000 });
  await checkDialog(h, a.page, 'adc', 'inl-adc-export', unzipSync);
  await a.context.close();

  // Norwegian at 390 px: the dialog fits.
  const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.page.click('[data-testid=inl-lang]');
  await ph.page.waitForTimeout(400);
  await ph.page.click('[data-testid=inl-start-example]');
  await waitSummary(ph.page, { logs: 2, chip: false });
  await ph.page.evaluate(() => document.querySelector('[data-testid=inl-pair-accept]')?.click());
  await waitSummary(ph.page, { pair: true, chip: false });
  await ph.page.evaluate(() => document.querySelector('[data-testid=inl-chart-tab-inl]')?.click());
  await ph.page.evaluate(() => document.querySelector('[data-testid=inl-chart-export]')?.click());
  await ph.page.click('[data-testid=inl-chart-export-pub]');
  await ph.page.locator('[data-testid=inl-fig]').waitFor({ timeout: 30000 });
  await previewSize(ph.page, null, null);
  await ph.page.waitForTimeout(500);
  const fit = await ph.page.evaluate(() => {
    const d = document.querySelector('[data-testid=inl-fig]');
    const r = d.getBoundingClientRect();
    const over = [...d.querySelectorAll('*')].filter((e) => {
      const q = e.getBoundingClientRect();
      return q.width > 0 && (q.right > window.innerWidth + 0.5 || q.left < -0.5);
    }).map((e) => e.dataset.testid || e.id || e.tagName);
    const wide = [...d.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.dataset.testid || e.id || e.className);
    return { left: r.left, right: r.right, w: window.innerWidth, over: over.slice(0, 5), wide: wide.slice(0, 5), title: document.querySelector('#inl-fig-title')?.textContent, sw: document.documentElement.scrollWidth };
  });
  ok(fit.title === 'Figur for publisering' && fit.left >= 0 && fit.right <= fit.w + 0.5 && fit.over.length === 0 && fit.wide.length === 0 && fit.sw <= fit.w, 'Norwegian at 390 px: the dialog fits without sideways overflow', JSON.stringify(fit));
  if (h.flags?.shots) await ph.page.screenshot({ path: join(h.OUT, 'p6c2-fig-390-nb.png') });
  const w = await noOverflow(ph.page);
  ok(w.sw <= w.w, 'Norwegian at 390 px: the page does not scroll sideways with the dialog open', JSON.stringify(w));
  await ph.context.close();
}

/**
 * Area a11y, each theme: the dialog from Export ▾'s chart item (Export ▾ was scanned before): axe on the dialog, a Tab
 * walk kept inside it that reaches the preset, the DPI, every format and Copy Python and Close, the dialog's own buttons
 * each with a focus ring, then Escape back to Export ▾.
 */
export async function figA11y(page, theme, scan) {
  const opened = await openFig(page, 'inl-export-menu', 'inl-exp-fig-chart-pub').catch(() => false);
  if (!opened) return { opened };
  await previewSize(page, null, null);
  const hard = await scan(page, theme, 'figure dialog', '[data-testid=inl-fig]');
  const stops = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => {
      const a = document.activeElement;
      const cs = a ? getComputedStyle(a) : null;
      return {
        id: a?.dataset?.testid || a?.id || a?.tagName || '',
        inside: !!document.querySelector('[data-testid=inl-fig]')?.contains(a),
        ring: !!cs && ((cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none')),
      };
    }));
  }
  const ids = new Set(stops.map((s) => s.id));
  const want = ['export-size-preset', 'export-dpi', 'inl-fig-png', 'inl-fig-svg', 'inl-fig-pdf', 'inl-fig-py', 'inl-fig-zip', 'inl-fig-copy', 'inl-fig-close'];
  const reached = want.every((w) => ids.has(w));
  const own = stops.filter((s) => /^inl-fig-/.test(s.id));
  const rings = own.length > 0 && own.every((s) => s.ring);
  const inside = stops.every((s) => s.inside);
  await page.keyboard.press('Escape');
  const back = await page.waitForFunction(() => !document.querySelector('[data-testid=inl-fig]') && document.activeElement?.dataset?.testid === 'inl-export-menu', null, { timeout: 5000 }).then(() => true, () => false);
  return { opened, hard, reached, rings, inside, back, missing: want.filter((w) => !ids.has(w)) };
}
