// Area `exporttab` part 3 (step E5c of docs/inl-dnl/milestones-7.md; D81, D88, D90–D92): the Export tab's files.
// On the example (the pair accepted, the shown INL added): the Files tab's formats, the name pattern's live example
// and its unknown-token note; Save of one figure in each format, its bytes checked against the preview (PDF MediaBox
// and SVG width/height in points = the canvas' printed size; PNG IHDR pixels and pHYs DPI, JPG SOF pixels and JFIF
// DPI = the size line's; the Python, TikZ and CSV file's first line and line count = the code view's, which shows the
// same file); Ctrl+S saves; a ZIP of three figures in seven formats holds every expected path (a folder per format,
// figures.tex, make_all.py); One PDF has three pages; Cancel in the middle of a batch gives no download; the Copy items
// (the clipboard read back: the PNG's signature, the SVG, the Python and TikZ text equal to the saved files, the TSV's
// header); every data and document row saved with a source of its own, not the Analyser's (the ADC rows on the ADC
// fixture). At 390 px in EN and NB: the toolbar in two lines, the figure picker, nothing past the right edge with the
// Files tab and a code view open, every control inside the screen. Called by ui-exporttab.mjs at its end.

import { inflateSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { acceptPair, openAdd, openExport } from './ui-exporttab.mjs';

const FORMATS = ['pdf', 'svg', 'png', 'jpg', 'python', 'tikz', 'csv'];
export const text = (b) => Buffer.from(b).toString('utf8').replace(/^﻿/, '');

/** The download a click (or key) gives, or null within `ms`. */
export async function download(page, act, ms = 90000) {
  const dl = page.waitForEvent('download', { timeout: ms }).catch(() => null);
  await act();
  const d = await dl;
  if (!d) return null;
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}

async function openFiles(page) {
  await page.click('[data-testid=inl-xt-tab-files]');
  await page.waitForSelector('[data-testid=inl-xt-files-panel]', { timeout: 10000 });
}

/** Checks exactly `list` among the formats (the wanted first, so one stays checked). */
export async function setFormats(page, list) {
  await openFiles(page);
  for (const on of [true, false])
    for (const id of FORMATS) {
      if (list.includes(id) !== on) continue;
      const box = page.locator(`[data-testid=inl-xt-x-fmt-${id}]`);
      if ((await box.isChecked()) !== on) await box.click();
    }
  await page.waitForFunction((want) => document.querySelector('[data-testid=inl-xt-files-panel]')?.dataset.formats === want, FORMATS.filter((f) => list.includes(f)).join(','), { timeout: 5000 });
}

export const preview = (page) =>
  page.evaluate(() => {
    const c = document.querySelector('[data-testid=inl-xt-canvas]');
    const z = document.querySelector('[data-testid=inl-xt-size]');
    return { w: Number(c?.dataset.widthPt), h: Number(c?.dataset.heightPt), png: z?.dataset.png ?? '', dpi: Number(z?.dataset.dpi) };
  });

export async function waitDrawn(page, ms = 60000) {
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-preview]')?.dataset.state === 'drawn', null, { timeout: ms, polling: 50 }).catch(() => {});
}

/** The code view of `mode`: its file name, line count and first line. */
async function codeOf(page, mode) {
  await page.click('[data-testid=inl-xt-mode]');
  await page.click(`[data-testid=inl-xt-mode-${mode}]`);
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000, polling: 50 }).catch(() => {});
  const c = await page.evaluate(() => {
    const e = document.querySelector('[data-testid=inl-xt-code]');
    return { state: e?.dataset.state, name: e?.dataset.name, lines: Number(e?.dataset.lines), first: (document.querySelector('[data-testid=inl-xt-code-text]')?.textContent ?? '').split('\n')[0] };
  });
  await page.click('[data-testid=inl-xt-mode]');
  await page.click('[data-testid=inl-xt-mode-figure]');
  return c;
}

const lineCount = (s) => {
  const a = s.split('\n');
  return a.length - (a[a.length - 1] === '' ? 1 : 0);
};

/** PNG IHDR size and pHYs DPI; JPG SOF size and JFIF DPI; PDF MediaBox; SVG width and height in pt. */
export function pngInfo(b) {
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  const i = b.indexOf('pHYs');
  return { w, h, dpi: i > 0 ? Math.round((b.readUInt32BE(i + 4) * 254) / 10000) : null, sig: b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' };
}
function jpgInfo(b) {
  let dpi = null;
  const j = b.indexOf('JFIF\0');
  if (j > 0 && b[j + 7] === 1) dpi = b.readUInt16BE(j + 8);
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 0xff) return { dpi };
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), dpi };
    i += 2 + len;
  }
  return { dpi };
}
/** The first pixel's alpha of an 8-bit RGBA PNG (the first row's first pixel is raw under every filter). */
function cornerAlpha(b) {
  if (b[24] !== 8 || b[25] !== 6) return null;
  const parts = [];
  for (let i = 8; i < b.length; ) {
    const len = b.readUInt32BE(i);
    if (b.toString('latin1', i + 4, i + 8) === 'IDAT') parts.push(b.subarray(i + 8, i + 8 + len));
    i += 12 + len;
  }
  return inflateSync(Buffer.concat(parts))[4];
}
export const mediaBox = (b) => {
  const m = /\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/.exec(b.toString('latin1'));
  return m ? { w: Number(m[3]) - Number(m[1]), h: Number(m[4]) - Number(m[2]) } : null;
};
export const svgSize = (s) => {
  const m = /<svg[^>]*\swidth="([\d.]+)pt"[^>]*\sheight="([\d.]+)pt"/.exec(s);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
};
export const near = (a, b, tol = 0.02) => Number.isFinite(a) && Math.abs(a - b) <= tol;

/** Every enabled control of the tab inside the screen's width (none hidden off its sides). */
const reach = () => {
  const w = window.innerWidth;
  const bad = [];
  for (const el of document.querySelectorAll('[data-testid=inl-xt] button, [data-testid=inl-xt] input, [data-testid=inl-xt] [role=combobox], [data-testid=inl-xt] select')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest('[hidden]')) continue;
    if (r.left < -0.5 || r.right > w + 0.5) bad.push(`${el.dataset.testid || el.getAttribute('aria-label') || el.tagName}@${Math.round(r.left)}–${Math.round(r.right)}`);
  }
  return bad;
};

export async function exportFilesChecks(browser, base, h) {
  const { ok, openPage, waitSummary, noOverflow } = h;
  console.log('  -- files (E5c)');
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = o.page;
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.click('[data-testid=inl-start-example]');
  await waitSummary(page, { logs: 2 });
  await acceptPair(page, waitSummary);
  const analyser = await page.evaluate(() => document.querySelector('[data-testid=inl-chart-source]')?.dataset.value ?? '');
  await openExport(page);
  await page.click('[data-testid=inl-xt-add-shown]');
  await waitDrawn(page);

  // ── The Files tab: tabs, formats, the name's example and an unknown token ──
  await openFiles(page);
  const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-tabs] [role=tab]')].map((t) => t.dataset.testid.replace('inl-xt-tab-', '')).join());
  const ex0 = await page.getAttribute('[data-testid=inl-xt-x-example]', 'data-name');
  await page.locator('[data-testid=inl-xt-x-pattern]').fill('{chart}_{nope}');
  await page.locator('[data-testid=inl-xt-x-pattern]').press('Enter');
  await page.waitForSelector('[data-testid=inl-xt-x-unknown]', { timeout: 3000 }).catch(() => {});
  const ex1 = await page.evaluate(() => ({ name: document.querySelector('[data-testid=inl-xt-x-example]')?.dataset.name, unknown: document.querySelector('[data-testid=inl-xt-x-unknown]')?.textContent ?? '' }));
  await page.click('[data-testid=inl-xt-undo]');
  const ex2 = await page.getAttribute('[data-testid=inl-xt-x-example]', 'data-name');
  ok(tabs === 'figure,look,files' && /_inl\.pdf$/.test(ex0 ?? '') && ex1.name === 'inl.pdf' && /nope/.test(ex1.unknown) && ex2 === ex0, 'the settings have Figure, Look and Files; the name pattern shows a live example for the chosen figure, names a token it does not know, and its change is undone', JSON.stringify({ tabs, ex0, ex1, ex2 }));

  // ── Save of one figure in each format, the bytes against the preview ──
  const pv = await preview(page);
  const [pw, ph] = pv.png.split('x').map(Number);
  const got = {};
  for (const f of FORMATS) {
    await setFormats(page, [f]);
    await waitDrawn(page);
    got[f] = await download(page, () => page.click('[data-testid=inl-xt-save]'));
  }
  const codes = {};
  for (const m of ['python', 'tikz', 'csv']) codes[m] = await codeOf(page, m);
  const res = [];
  const pdfBox = got.pdf && mediaBox(got.pdf.bytes);
  res.push(['pdf', !!pdfBox && near(pdfBox.w, pv.w) && near(pdfBox.h, pv.h), JSON.stringify(pdfBox)]);
  const svg = got.svg && svgSize(text(got.svg.bytes));
  res.push(['svg', !!svg && near(svg.w, pv.w) && near(svg.h, pv.h), JSON.stringify(svg)]);
  const png = got.png && pngInfo(got.png.bytes);
  res.push(['png', !!png && png.sig && png.w === pw && png.h === ph && png.dpi === pv.dpi, JSON.stringify(png)]);
  const jpg = got.jpg && jpgInfo(got.jpg.bytes);
  res.push(['jpg', !!jpg && jpg.w === pw && jpg.h === ph && jpg.dpi === pv.dpi, JSON.stringify(jpg)]);
  for (const [f, first] of [['python', /^#/], ['tikz', /^%/], ['csv', /\S/]]) {
    const s = got[f] ? text(got[f].bytes) : '';
    const c = codes[f];
    res.push([f, !!got[f] && got[f].name === c.name && first.test(s) && s.split('\n')[0] === c.first && lineCount(s) === c.lines && c.lines > 20, `${got[f]?.name} ${lineCount(s)} lines, view ${c.name} ${c.lines}; "${s.split('\n')[0].slice(0, 60)}"`]);
  }
  ok(res.every((r) => r[1]), `Save of one figure in each format equals the preview: PDF and SVG ${pv.w} × ${pv.h} pt, PNG and JPG ${pv.png} px at ${pv.dpi} dpi, the Python, TikZ and CSV files as the code view shows them`, res.filter((r) => !r[1]).map((r) => `${r[0]}: ${r[2]}`).join('; ') || res.map((r) => r[0]).join(', '));
  const csvHead = got.csv ? text(got.csv.bytes).split(/\r?\n/)[0] : '';
  ok(/,/.test(csvHead) && /x|code/i.test(csvHead), 'the CSV of the plotted data starts with its header', csvHead.slice(0, 120));

  // The look's background none: the PNG is clear where nothing is drawn (its corner), as the preview's checker shows.
  await page.click('[data-testid=inl-xt-tab-look]');
  await page.locator('[data-testid=inl-xt-l-background]').scrollIntoViewIfNeeded();
  await page.click('[data-testid=inl-xt-l-background]');
  await page.waitForSelector('[data-testid=inl-xt-l-background-list]', { timeout: 5000 });
  await page.evaluate(() => document.querySelector('[data-testid=inl-xt-l-background-list] [role=option][data-value=none]')?.click());
  await setFormats(page, ['png']);
  await waitDrawn(page);
  const clearPng = await download(page, () => page.click('[data-testid=inl-xt-save]'));
  const alphas = [cornerAlpha(got.png.bytes), clearPng ? cornerAlpha(clearPng.bytes) : null];
  await page.click('[data-testid=inl-xt-undo]');
  ok(alphas[0] === 255 && alphas[1] === 0, "with the look's background none the saved PNG is clear where the preview shows the checker board (its corner's alpha 0; 255 on white)", JSON.stringify(alphas));

  await setFormats(page, ['pdf']);
  await page.locator('[data-testid=inl-xt-canvas]').click();
  const ks = await download(page, () => page.keyboard.press('Control+s'));
  ok(!!ks && /\.pdf$/.test(ks.name) && ks.name === got.pdf?.name, 'Ctrl+S on the tab saves the chosen figure', ks?.name ?? 'no download');

  // ── Three figures: a ZIP in seven formats, One PDF, Cancel ──
  const srcKeys = await (async () => {
    await openAdd(page, 'dac:pair');
    await page.click('[data-testid=inl-xt-add-source]');
    const keys = await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-add-source-list] [role=option]')].map((e) => e.dataset.value));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    return keys;
  })();
  const logKey = srcKeys.find((k) => k.startsWith('dac:') && k !== 'dac:pair');
  await openAdd(page, 'dac:pair');
  await page.click('[data-testid=inl-xt-kind][data-kind=dnl]');
  await openAdd(page, logKey);
  await page.click('[data-testid=inl-xt-kind][data-kind=hist]');
  await waitDrawn(page);
  const stems = [];
  await openFiles(page);
  for (const id of await page.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-row]')].map((r) => r.dataset.id))) {
    await page.click(`[data-testid=inl-xt-row][data-id="${id}"] [data-testid=inl-xt-name]`);
    stems.push((await page.getAttribute('[data-testid=inl-xt-x-example]', 'data-name')).replace(/\.pdf$/, ''));
  }
  ok(stems.some((s) => /(^|_)A-B_/.test(s)) && stems.every((s) => !/[\u2212\s]/.test(s)), 'K18: the pair\'s files are named with A-B, no minus sign or space (BL497)', stems.join(', '));
  await setFormats(page, FORMATS);
  const zip = await download(page, async () => {
    await page.click('[data-testid=inl-xt-save-all]');
    await page.click('[data-testid=inl-xt-save-zip]');
  }, 180000);
  let paths = [];
  try {
    paths = Object.keys(unzipSync(new Uint8Array(zip.bytes)));
  } catch {
    /* reported below */
  }
  // The Python and TikZ files take the stem's ASCII form (E4b: their writers name their own files so).
  const ascii = (s) => s.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+/, '') || 'inl_figure';
  const want = ['figures.tex', 'make_all.py', ...stems.flatMap((s) => [`pdf/${s}.pdf`, `svg/${s}.svg`, `png/${s}.png`, `jpg/${s}.jpg`, `python/${ascii(s)}_matplotlib.py`, `tikz/${ascii(s)}.tex`, `csv/${s}.csv`])];
  const missing = want.filter((p) => !paths.includes(p));
  const extra = paths.filter((p) => !want.includes(p) && !/(_matplotlib_data\.csv|\.dat)$/.test(p));
  ok(!!zip && /_figures\.zip$/.test(zip.name) && stems.length === 3 && new Set(stems).size === 3 && !missing.length && !extra.length, `Save all ▾ ZIP: three figures in seven formats, ${paths.length} files with the expected names in a folder per format, figures.tex and make_all.py`, missing.length || extra.length ? `missing ${missing.slice(0, 4).join(', ')}; extra ${extra.slice(0, 4).join(', ')}` : `${zip?.name}: ${stems.join(', ')}`);

  const book = await download(page, async () => {
    await page.click('[data-testid=inl-xt-save-all]');
    await page.click('[data-testid=inl-xt-save-book]');
  }, 120000);
  const pages = book ? (book.bytes.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length : 0;
  ok(!!book && /\.pdf$/.test(book.name) && pages === 3, 'Save all ▾ One PDF has a page per checked figure (3)', `${book?.name}: ${pages} pages`);

  // A batch long enough to cancel: PNG and JPG at 1200 dpi (8192 px wide, the cap) take a while to encode.
  await openFiles(page);
  await page.locator('[data-testid=inl-xt-x-dpi]').fill('1200');
  await page.locator('[data-testid=inl-xt-x-dpi]').press('Enter');
  const before = downloads;
  await page.click('[data-testid=inl-xt-save-all]');
  await page.click('[data-testid=inl-xt-save-zip]');
  const sawWait = await page.waitForSelector('[data-testid=inl-xt-cancel]', { timeout: 20000 }).then(() => true, () => false);
  const during = await page.evaluate(() => ({ label: document.querySelector('[data-testid=inl-xt-wait-label]')?.textContent ?? '', bar: !!document.querySelector('[data-testid=inl-xt-wait-bar]'), status: !!document.querySelector('[data-testid=inl-wait-cancel]') }));
  await page.waitForFunction(() => /\b[2-9]\b|1\d/.test(document.querySelector('[data-testid=inl-xt-wait-label]')?.textContent ?? ''), null, { timeout: 20000 }).catch(() => {});
  await page.click('[data-testid=inl-xt-cancel]').catch(() => {});
  await page.waitForFunction(() => document.querySelector('[data-testid=inl-xt-out]')?.dataset.out === 'cancelled', null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => document.querySelector('[data-testid=inl-xt-out]')?.dataset.out);
  await page.click('[data-testid=inl-xt-undo]');
  ok(sawWait && during.bar && during.status && /of|av/.test(during.label) && after === 'cancelled' && downloads === before, 'a batch shows its step, a bar and Cancel under the toolbar (and on the status line); Cancel in the middle saves nothing', JSON.stringify({ sawWait, during, after, downloads: downloads - before }));

  // ── Copy ▾ with the clipboard read back ──
  await page.click('[data-testid=inl-xt-row] [data-testid=inl-xt-name]');
  await waitDrawn(page);
  const copies = [];
  for (const k of ['png', 'svg', 'python', 'tikz', 'data']) {
    await page.click('[data-testid=inl-xt-copy]');
    await page.click(`[data-testid=inl-xt-copy-${k}]`);
    await page.waitForFunction(() => /copied|refused|beside|failed/.test(document.querySelector('[data-testid=inl-xt-out]')?.dataset.out ?? ''), null, { timeout: 60000 }).catch(() => {});
    const out = await page.getAttribute('[data-testid=inl-xt-out]', 'data-out');
    const back = await page.evaluate(async (k) => {
      try {
        if (k === 'png') {
          const items = await navigator.clipboard.read();
          const it = items.find((i) => i.types.includes('image/png'));
          if (!it) return { err: 'no png' };
          const b = new Uint8Array(await (await it.getType('image/png')).arrayBuffer());
          return { png: b[0] === 0x89 && b[1] === 0x50, n: b.length };
        }
        return { text: (await navigator.clipboard.readText()).split('\r\n').join('\n') };
      } catch (e) {
        return { err: String(e.message || e) };
      }
    }, k);
    let good;
    if (back.err) good = out === 'copied' || out === 'beside';
    else if (k === 'png') good = back.png && back.n > 1000;
    else if (k === 'svg') good = /<svg/.test(back.text.slice(0, 400));
    else if (k === 'python') good = got.python && back.text === text(got.python.bytes).split('\r\n').join('\n');
    else if (k === 'tikz') good = got.tikz && back.text === text(got.tikz.bytes).split('\r\n').join('\n');
    else good = back.text.split('\n')[0] === csvHead.split(',').join('\t');
    copies.push([k, good, back.err ? `note ${out} (${back.err})` : out]);
    await page.mouse.move(5, 5);
  }
  ok(copies.every((c) => c[1]), 'Copy ▾ puts the image (PNG), the SVG, the Python script and the TikZ file (equal to the saved ones) and the data as TSV on the clipboard, read back', copies.map((c) => `${c[0]}: ${c[1] ? 'ok' : 'BAD'} ${c[2]}`).join('; '));

  // ── Data and documents, each with a source other than the Analyser's ──
  const rowSave = async (pg, kind, notValue) => {
    const row = `[data-testid=inl-xt-data-row][data-kind="${kind}"]`;
    await pg.locator(row).scrollIntoViewIfNeeded();
    const sel = `${row} [data-testid=inl-xt-data-source]`;
    let label = await pg.evaluate((r) => document.querySelector(`${r} [class*=src]`)?.textContent ?? '', row);
    if (await pg.locator(sel).count()) {
      await pg.click(sel);
      const opts = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=inl-xt-data-source-list] [role=option]')].map((e) => ({ v: e.dataset.value, l: e.textContent.trim() })));
      const pick = opts.find((q) => q.v !== '*' && !notValue.includes(q.v)) ?? opts.find((q) => q.v !== '*');
      await pg.click(`[data-testid=inl-xt-data-source-list] [role=option][data-value="${pick.v}"]`);
      label = pick.l;
    }
    const d = await download(pg, () => pg.click(`${row} [data-testid=inl-xt-data-save]`), 90000);
    const pick = await pg.getAttribute(row, 'data-pick');
    const safe = label.normalize('NFC').replace(/[^\p{L}\p{N}._+-]+/gu, '_').replace(/_+/g, '_').replace(/^[._]+|[._]+$/g, '');
    return { kind, pick, label, name: d?.name ?? null, n: d?.bytes.length ?? 0, ok: !!d && d.bytes.length > 20 && d.name.startsWith(safe) && !notValue.includes(pick) && pick !== '*' };
  };
  const notAnalyser = analyser === 'pair' ? ['dac:pair'] : [`dac:${analyser}`];
  const rows = [];
  for (const kind of ['codes-csv', 'visits-csv', 'runs-csv', 'levels-csv', 'report-pdf', 'report-html', 'numpy-script']) rows.push(await rowSave(page, kind, notAnalyser));
  ok(o.rec.errors.length === 0 && o.rec.console.length === 0 && o.rec.outside.length === 0, 'files: no page or console error, no request outside the site', JSON.stringify({ e: o.rec.errors.slice(0, 2), c: o.rec.console.slice(0, 2), o: o.rec.outside.slice(0, 2) }));
  await o.context.close();

  const ad = await openPage(browser, base, { viewport: { width: 1440, height: 900 } }, '?inlFixture=adc');
  await ad.page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length >= 3 && document.querySelector('[data-testid=inl-summary]')?.dataset.busy === 'false', null, { timeout: 90000 }).catch(() => {});
  await ad.page.waitForTimeout(500);
  await openExport(ad.page);
  for (const kind of ['adc-codes-csv', 'adc-results-csv', 'adc-hist-csv', 'adc-script']) rows.push(await rowSave(ad.page, kind, []));
  await ad.context.close();
  ok(rows.every((r) => r.ok), 'every data and document row saves with its own source (not the Analyser\'s), its file named after it', rows.map((r) => `${r.kind}: ${r.ok ? r.name : `BAD ${JSON.stringify(r)}`}`).join('; '));

  // ── The phone at 390 px in EN and NB ──
  const phones = [];
  for (const lang of ['en', 'nb']) {
    const ph = await openPage(browser, base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p = ph.page;
    if (lang === 'nb') {
      await p.click('[data-testid=inl-lang]');
      await p.waitForTimeout(300);
    }
    await p.click('[data-testid=inl-start-example]').catch(async () => {
      await p.click('[data-testid=inl-file-menu]');
      await p.click('[data-testid=inl-menu-example]');
    });
    await waitSummary(p, { logs: 2 });
    await acceptPair(p, waitSummary);
    await openExport(p);
    await p.click('[data-testid=inl-xt-add-shown]');
    await waitDrawn(p);
    const lines = await p.evaluate(() => {
      const bar = document.querySelector('[data-testid=inl-xt-toolbar]');
      const tops = new Set([...bar.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().top)));
      const pk = document.querySelector('[data-testid=inl-xt-picker]');
      return { lines: tops.size, picker: !!pk && pk.getClientRects().length > 0 && pk.getBoundingClientRect().top < document.querySelector('[data-testid=inl-xt-preview]').getBoundingClientRect().top };
    });
    const nw1 = await noOverflow(p);
    const bad1 = await p.evaluate(reach);
    await openFiles(p);
    const nw2 = await noOverflow(p);
    const bad2 = await p.evaluate(reach);
    await p.click('[data-testid=inl-xt-mode]');
    await p.click('[data-testid=inl-xt-mode-python]');
    await p.waitForFunction(() => document.querySelector('[data-testid=inl-xt-code]')?.dataset.state === 'text', null, { timeout: 60000 }).catch(() => {});
    const nw3 = await noOverflow(p);
    const bad3 = await p.evaluate(reach);
    // The last of the Files settings and of the data rows scroll into the screen (every control reachable).
    const down = [];
    for (const sel of ['[data-testid=inl-xt-x-zip]', '[data-testid=inl-xt-data-row]:last-child [data-testid=inl-xt-data-save]']) {
      await p.locator(sel).scrollIntoViewIfNeeded().catch(() => {});
      down.push(await p.evaluate((sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }, sel));
    }
    const wide = [nw1, nw2, nw3].every((n) => n.sw <= n.w && n.bw <= n.w) && down.every(Boolean);
    phones.push({ lang, down, ok: lines.lines === 2 && lines.picker && wide && !bad1.length && !bad2.length && !bad3.length, lines, bad: [...bad1, ...bad2, ...bad3].slice(0, 4), nw: [nw1, nw2, nw3].map((n) => n.sw) });
    await ph.context.close();
  }
  ok(phones.every((q) => q.ok), 'at 390 px in EN and NB the toolbar is two lines, the figure picker is over the preview, and with the Files tab and the Python view open nothing passes the right edge and every control is inside the screen', phones.map((q) => `${q.lang}: ${q.ok ? 'ok' : JSON.stringify(q)}`).join('; '));
}
