// Area `exporttab` part 4 (step E7a of docs/inl-dnl/plan.md): what the publication dialog's checks covered (ui-figexport.mjs,
// gone with the dialog in E6), for the Export tab. On the example (the pair accepted, the shown INL added):
// - one size per figure: on the Default preset (608 × 352 pt at 180 DPI) and on IEEE one-column, a Save in several
//   formats is one ZIP `<stem>.zip` holding each format's file; the PDF's MediaBox and the SVG's size in points, the
//   PNG's pixels and pHYs DPI, the Python script's `W_IN, H_IN` and `DPI` and the TikZ file's page are all the
//   preview's; with the Files tab's DPI at 300 (the preset's is 600) the PNG and the script are at 300 DPI both;
// - a Tab walk over the Files tab (from its tab: every format, the DPI, the JPG quality, the CSV's shape, the name
//   pattern, the ZIP's layout) and over the toolbar's Files group (Save, Save all ▾, Copy ▾), each stop with a ring.
// Called by ui-exporttab.mjs after part 3 (and by `--area exportfiles`).
import { unzipSync } from 'fflate';
import { acceptPair, openExport } from './ui-exporttab.mjs';
import { download, mediaBox, near, pngInfo, preview, setFormats, svgSize, text, waitDrawn } from './ui-exporttab-c.mjs';

/** The ZIP's files by extension (the Python script's own `.py`, the TikZ `.tex`). */
function byExt(bytes) {
  const files = unzipSync(new Uint8Array(bytes));
  const out = {};
  for (const [path, data] of Object.entries(files)) {
    const ext = path.split('.').pop();
    if (!out[ext]) out[ext] = { path, data: Buffer.from(data) };
  }
  return { out, paths: Object.keys(files) };
}

/** A Save in `formats` (one ZIP) checked against the preview: [ok, detail]. */
async function oneSize(page, formats, label) {
  await setFormats(page, formats);
  await waitDrawn(page);
  const pv = await preview(page);
  const [pw, ph] = pv.png.split('x').map(Number);
  const zip = await download(page, () => page.click('[data-testid=inl-xt-save]'));
  if (!zip || !/\.zip$/.test(zip.name)) return [false, `${label}: no ZIP (${zip?.name})`];
  const { out, paths } = byExt(zip.bytes);
  const bad = [];
  const want = { pdf: 'pdf', svg: 'svg', png: 'png', python: 'py', tikz: 'tex' };
  for (const f of formats) if (!out[want[f]]) bad.push(`no .${want[f]}`);
  if (out.pdf) {
    const b = mediaBox(out.pdf.data);
    if (!b || !near(b.w, pv.w) || !near(b.h, pv.h)) bad.push(`PDF ${JSON.stringify(b)}`);
  }
  if (out.svg) {
    const b = svgSize(text(out.svg.data));
    if (!b || !near(b.w, pv.w) || !near(b.h, pv.h)) bad.push(`SVG ${JSON.stringify(b)}`);
  }
  if (out.png) {
    const p = pngInfo(out.png.data);
    if (p.w !== pw || p.h !== ph || p.dpi !== pv.dpi) bad.push(`PNG ${JSON.stringify(p)}`);
  }
  if (out.py) {
    const s = text(out.py.data);
    const wh = /^W_IN, H_IN = ([\d.]+), ([\d.]+)$/m.exec(s);
    const dpi = Number(/^DPI = (\d+)$/m.exec(s)?.[1]);
    if (!wh || !near(Number(wh[1]) * 72, pv.w, 0.05) || !near(Number(wh[2]) * 72, pv.h, 0.05) || dpi !== pv.dpi) bad.push(`Python ${wh?.[0]}, DPI ${dpi}`);
  }
  if (out.tex) {
    const m = /The page is ([\d.]+) x ([\d.]+) pt/.exec(text(out.tex.data));
    if (!m || !near(Number(m[1]), pv.w, 0.01) || !near(Number(m[2]), pv.h, 0.01)) bad.push(`TikZ ${m?.[0]}`);
  }
  return [bad.length === 0, `${label} ${pv.w} × ${pv.h} pt, ${pv.png} px at ${pv.dpi} dpi in ${zip.name} (${paths.join(', ')})${bad.length ? `: ${bad.join('; ')}` : ''}`];
}

/** Tab presses from the focused element: each stop's test id (its own or its field's) and whether it shows a ring. */
async function walk(page, n) {
  const stops = [];
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab');
    stops.push(
      await page.evaluate(() => {
        const e = document.activeElement;
        const cs = getComputedStyle(e);
        const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== '');
        return { id: e.dataset?.testid || e.closest('[data-testid]')?.dataset.testid || e.tagName, ring };
      }),
    );
  }
  return stops;
}

export async function exportSizeChecks(browser, base, h) {
  const { ok, openPage, waitSummary } = h;
  console.log('  -- one size per figure, the Files tab by keyboard (E7a)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 } });
  const page = o.page;
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  await openExport(page);
  await page.click('[data-testid=inl-xt-add-shown]');
  await waitDrawn(page);

  const all = ['pdf', 'svg', 'png', 'python', 'tikz'];
  const def = await oneSize(page, all, 'Default');
  const pv0 = await preview(page);
  ok(def[0] && near(pv0.w, 608) && near(pv0.h, 352) && pv0.dpi === 180, 'on the Default preset one Save in five formats is one ZIP, and its PDF, SVG, PNG, Python script and TikZ file all have the preview\'s 608 × 352 pt and 180 dpi', def[1]);

  await page.click('[data-testid=inl-xt-tab-look]');
  await page.selectOption('#export-size-preset', 'ieee-single');
  await waitDrawn(page);
  const ieee = await oneSize(page, all, 'IEEE one-column');
  const pv1 = await preview(page);
  ok(ieee[0] && near(pv1.w, 252), 'on IEEE one-column (252 pt wide) every format of the figure has the preview\'s size and DPI', ieee[1]);

  await page.locator('[data-testid=inl-xt-x-dpi]').fill('300');
  await page.locator('[data-testid=inl-xt-x-dpi]').press('Enter');
  await waitDrawn(page);
  const dset = await oneSize(page, ['png', 'python'], 'Files DPI 300');
  const pv2 = await preview(page);
  ok(dset[0] && pv2.dpi === 300, "with the Files tab's DPI at 300 (IEEE's own is 600) the PNG and the Python script are both at 300 dpi", dset[1]);

  // ── Tab walks: the Files tab from its tab, the toolbar's Files group from Save ──
  await page.focus('[data-testid=inl-xt-tab-files]');
  const files = await walk(page, 24);
  const want = ['inl-xt-x-fmt-pdf', 'inl-xt-x-fmt-png', 'inl-xt-x-fmt-python', 'inl-xt-x-fmt-tikz', 'inl-xt-x-fmt-csv', 'inl-xt-x-dpi', 'inl-xt-x-jpgq', 'inl-xt-x-csv', 'inl-xt-x-pattern', 'inl-xt-x-zip'];
  const seen = new Set(files.map((s) => s.id));
  const missing = want.filter((id) => !seen.has(id));
  const fileStops = files.filter((s) => s.id.startsWith('inl-xt-x-'));
  ok(!missing.length && fileStops.every((s) => s.ring), "Tab from the Files tab reaches every format, the DPI, the JPG quality, the CSV's shape, the name pattern and the ZIP's layout, each with a focus ring", missing.length ? `missing ${missing.join(', ')}; stops ${files.map((s) => s.id).join(' ')}` : `${fileStops.length} stops`);
  await page.focus('[data-testid=inl-xt-save]');
  const bar = [await page.evaluate(() => document.activeElement?.dataset.testid), ...(await walk(page, 3)).map((s) => s.id)];
  const ringBar = await page.evaluate(() => {
    const cs = getComputedStyle(document.activeElement);
    return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== '');
  });
  ok(bar[0] === 'inl-xt-save' && bar.includes('inl-xt-save-all') && bar.includes('inl-xt-copy') && ringBar, 'Tab from Save reaches Save all ▾ and Copy ▾ in order, with a focus ring', bar.join(' → '));
  ok(o.rec.errors.length === 0 && o.rec.outside.length === 0, 'sizes and keys: no page error, no request outside the site', [...o.rec.errors, ...o.rec.outside].slice(0, 3).join(' '));
  await o.context.close();
}
