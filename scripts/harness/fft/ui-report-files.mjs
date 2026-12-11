// Area `report` of `npm run ui`, its second part (E2c-2, docs/fft/notes-E2c-2.md; research notes-E2-research.md §5):
// the one-page measurement report in the Export dialog (components/Fft/export/ExportReport.tsx), called by
// ui-report.mjs `runReport`.
// - The Data group's formats: Report (PDF) and Report (HTML) first; the report's chunk is not among the first load's
//   scripts nor loaded with the dialog, and arrives when a report is chosen.
// - Per language and record (tone-harm, the Two-Tone example), the PDF (`<data>_report.pdf`): one A4 page, STIX Two
//   embedded, no text under 8 pt, and every value of the page's DOM (the Results rows' label, value, unit and sub-line,
//   the dock's Harmonics or products and Spurs rows, each check's level, sentence and look) found as shown by pdf.js
//   (read-exports.mjs readReportPdf; the only normalisation `pdfPlain`), the rows after the PDF's cut named by its
//   pointer line; its preview drawn. The HTML (`<data>_report.html`): opened from disk in a page of its own with
//   every request logged (none but the file), no script, the CSP meta, one inline SVG, every `data-k` cell equal to
//   the page's DOM; its preview a sandboxed srcdoc frame holding the file; Copy copies it. BL339: printed by the
//   browser (`page.pdf` at the file's paper) it is one page.
// - The paper: Letter gives a Letter PDF and a Letter print on one page; the choice holds over a reload.
// - The wait: at 20× CPU the report's wait shows in the dialog with its share and Cancel; Cancel leaves no file and
//   says so; Download then makes it again.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, closeExport, idle, openExport, shot, waitFor } from './ui-lib.mjs';
import { readPdf } from './pdf-read.mjs';

const A = 'report';
const REPORT = '[data-testid=fft-export-report]';
const PAPER_PT = { a4: [595.28, 841.89], letter: [612, 792] };

/** Picks the report format `fmt` in the open dialog and waits for its file and preview. */
async function pickReport(page, fmt, ms = 60_000) {
  await page.locator(`[data-testid=fft-export-fmt-${fmt}]`).click();
  await page.waitForSelector(`${REPORT}[data-format=${fmt}][data-preview=ready]:not([data-file=""])`, { timeout: ms });
}

/** The open dialog's report file, downloaded: its name and bytes. */
async function download(page) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.locator('[data-testid=fft-export-download]').click()]);
  const bytes = readFileSync(await dl.path());
  const name = dl.suggestedFilename();
  await dl.delete().catch(() => {});
  return { name, bytes };
}

const reportHook = (page) => page.evaluate(() => window.__fft?.exportReport ?? null);
const slugOf = (name) => (name ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

/**
 * The page's strings (`dom` of ui-report.mjs `shown`) against a report's cells `got` (canonical keys), `cut` the rows
 * the PDF left out (the HTML: none). Metrics are matched by their label; the tables and checks by their order.
 */
function domAgainst(dom, got, cut, t, norm) {
  const bad = [];
  let n = 0;
  const eq = (what, page, file) => {
    n++;
    if (norm(page ?? '') !== norm(file ?? '')) bad.push(`${what}: page "${page}", report "${file}"`);
  };
  const byLabel = new Map();
  for (const [k, v] of got) {
    const m = /^metric\/(\d+)\/label$/.exec(k);
    if (m) byLabel.set(norm(v), Number(m[1]));
  }
  for (const r of dom.rail) {
    const i = byLabel.get(norm(r.label));
    if (!i) { bad.push(`${r.id} "${r.label}": not in the report`); continue; }
    eq(`${r.id} value`, r.value, got.get(`metric/${i}/value`));
    eq(`${r.id} unit`, r.unit, got.get(`metric/${i}/unit`));
    eq(`${r.id} sub`, r.sub, got.get(`metric/${i}/sub`) ?? '');
  }
  const two = dom.harm[0]?.length === 7;
  const hf = ['name', ...(two ? ['order'] : []), 'ideal', 'folded', 'zone', 'level', 'overlap'];
  const table = (rows, prefix, fields, left) => {
    const keep = rows.length - left;
    rows.forEach((cells, i) => {
      const k = `${prefix}/${i + 1}`;
      if (i >= keep) { if (got.has(`${k}/${fields[0]}`)) bad.push(`${k}: shown though the PDF cut it`); return; }
      cells.forEach((c, j) => eq(`${k}/${fields[j]}`, c, got.get(`${k}/${fields[j]}`)));
    });
    if (left > 0) eq(`${prefix}/more`, left === 1 ? t('fft.report.moreRowsOne') : t('fft.report.moreRows', { n: left }), got.get(`${prefix}/more`));
  };
  table(dom.harm, 'harm', hf, cut.harmonics);
  table(dom.spurs, 'spur', ['label', 'freq', 'bin', 'level'], cut.spurs);
  const keepChecks = dom.checks.length - cut.checks;
  dom.checks.forEach((c, i) => {
    if (i >= keepChecks) return;
    const k = `check/${i + 1}`;
    eq(`${k}/level`, c.level, got.get(`${k}/level`));
    eq(`${k}/text`, c.text, got.get(`${k}/text`));
    if (c.look !== null) eq(`${k}/look`, c.look, got.get(`${k}/look`));
  });
  return { bad, n };
}

/** The PDF's page, size, fonts and smallest text. */
function pdfProps(pdf, paper) {
  const p = [];
  const [w, h] = PAPER_PT[paper];
  if (pdf.pages !== 1) p.push(`${pdf.pages} pages`);
  if (Math.abs(pdf.w - w) > 0.01 || Math.abs(pdf.h - h) > 0.01) p.push(`page ${pdf.w} × ${pdf.h} pt, not ${paper}`);
  const small = pdf.items.filter((it) => it.size < 7.995);
  if (small.length) p.push(`${small.length} texts under 8 pt`);
  const stix = pdf.fonts.filter((f) => /STIXTwo/.test(f.name));
  if (!stix.length || !stix.every((f) => f.embedded)) p.push('STIX Two not embedded');
  if (pdf.forms.length !== 1) p.push(`${pdf.forms.length} embedded figures`);
  return p;
}

/**
 * The HTML opened from disk in a context of its own (not the session's: its file URL is not the site's), every
 * request logged; its `data-k` cells, scripts, CSP meta and SVGs read in the page; printed to PDF at `paper` (BL339).
 */
async function openHtml(browser, text) {
  const dir = mkdtempSync(join(tmpdir(), 'fft-report-'));
  const file = join(dir, 'report.html');
  writeFileSync(file, text);
  const url = pathToFileURL(file).href;
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  try {
    await page.goto(url);
    await page.waitForLoadState('load');
    const r = await page.evaluate(() => ({
      scripts: document.scripts.length,
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '',
      svgs: document.querySelectorAll('svg').length,
      cells: [...document.querySelectorAll('[data-k]')].map((e) => [e.dataset.k, e.textContent]),
      paper: /@page \{ size: (\S+)/.exec(document.querySelector('style')?.textContent ?? '')?.[1] ?? '',
    }));
    const print = await readPdf(await page.pdf({ preferCSSPageSize: true }));
    return { ...r, cells: new Map(r.cells), others: requests.filter((u) => u !== url), print };
  } finally {
    await context.close().catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}

/** One record in one language: the PDF and the HTML against the page's strings `dom` (ui-report.mjs `shown`). */
export async function reportFiles(page, browser, L, lang, label, dom) {
  const t = L.W.pageWords(lang, new Set());
  await openExport(page);
  await pickReport(page, 'report-pdf');
  const pdfHook = await reportHook(page);
  const prev = await page.evaluate((sel) => {
    const c = document.querySelector(`${sel} canvas`);
    return c ? { w: c.width, h: c.height, shown: c.checkVisibility(), cssW: Math.round(c.getBoundingClientRect().width) } : null;
  }, REPORT);
  if (lang === 'en' && label === 'tone-harm') await shot(page, 'report-pdf-1440-en.png');
  const pdfFile = await download(page);
  const slug = slugOf((await page.evaluate(() => window.__fft?.exportData?.result?.datasetName)) ?? '');
  const pdf = await readPdf(new Uint8Array(pdfFile.bytes));
  const read = L.R.readReportPdf(pdf).shown;
  const a = domAgainst(dom, read, pdfHook?.cut ?? { harmonics: 0, spurs: 0, checks: 0 }, t, L.R.pdfPlain);
  const props = pdfProps(pdf, 'a4');
  const ratio = prev ? prev.h / prev.w : 0;
  check(A, `E2c-2 (${lang}, ${label}): Report (PDF) saves ${slug}_report.pdf, one A4 page with STIX Two embedded and nothing under 8 pt, in which pdf.js finds every value the page shows (Results rows, Harmonics and Spurs rows, checks) as shown, the rows after its cut named by its pointer line; its preview is the page drawn (A4's proportions)`,
    pdfFile.name === `${slug}_report.pdf` && props.length === 0 && a.bad.length === 0 && a.n > 20 && !!prev?.shown && Math.abs(ratio - 841.89 / 595.28) < 0.01,
    `${pdfFile.name}; ${props.join(', ') || '1 A4 page'}; ${a.bad.slice(0, 4).join('; ') || `${a.n} strings equal`}; cut ${JSON.stringify(pdfHook?.cut)}; preview ${prev ? `${prev.w}×${prev.h} px shown at ${prev.cssW} px` : 'none'}`);

  await pickReport(page, 'report-html');
  const htmlHook = await reportHook(page);
  const frame = await page.evaluate((sel) => {
    const f = document.querySelector(`${sel} iframe`);
    return f ? { sandbox: f.getAttribute('sandbox'), srcdoc: f.getAttribute('srcdoc') ?? '', shown: f.checkVisibility() } : null;
  }, REPORT);
  const htmlFile = await download(page);
  const text = htmlFile.bytes.toString('utf8');
  await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
  await page.locator('[data-testid=fft-export-copy]').click();
  const copied = await waitFor(page, () => page.evaluate(() => window.__copied), 3000);
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  const h = await openHtml(browser, text);
  const b = domAgainst(dom, h.cells, { harmonics: 0, spurs: 0, checks: 0 }, t, (s) => s);
  const fileCells = L.R.readReportHtml(text).shown;
  const sameCells = [...h.cells].every(([k, v]) => fileCells.get(k) === v) && fileCells.size === h.cells.size;
  check(A, `E2c-2 (${lang}, ${label}): Report (HTML) saves ${slug}_report.html; opened from disk it makes no request, has no script, the CSP meta and one inline SVG, and every cell equals the page's (every row: the HTML is not cut); its preview is a sandboxed frame (no script allowed) holding the file; Copy copies it`,
    htmlFile.name === `${slug}_report.html` && h.others.length === 0 && h.scripts === 0 && /default-src 'none'/.test(h.csp) && h.svgs >= 1 && b.bad.length === 0 && b.n > 20 && sameCells &&
      frame?.sandbox === '' && frame.srcdoc === text && frame.shown && copied === text,
    `${htmlFile.name}; requests ${h.others.slice(0, 3).join(', ') || 'none'}; scripts ${h.scripts}; CSP "${h.csp.slice(0, 40)}…"; ${h.svgs} svg; ${b.bad.slice(0, 4).join('; ') || `${b.n} strings equal`}; cells as read from the file ${sameCells}; frame sandbox "${frame?.sandbox}", holds the file ${frame?.srcdoc === text}; Copy ${copied === text ? 'equal' : 'NOT equal'}`);
  const [pw, ph] = PAPER_PT.a4;
  check(A, `BL339 (${lang}, ${label}): the HTML printed by the browser (page.pdf at its A4 @page) is one page, the PDF's cut rows hidden and its pointer shown in print only`,
    h.print.pages === 1 && h.paper === 'A4' && Math.abs(h.print.w - pw) < 1 && Math.abs(h.print.h - ph) < 1 && (htmlHook?.cut?.harmonics ?? 0) === (pdfHook?.cut?.harmonics ?? 0),
    `${h.print.pages} page(s) of ${h.print.w.toFixed(1)} × ${h.print.h.toFixed(1)} pt (@page ${h.paper}); cut ${JSON.stringify(htmlHook?.cut)}`);
}

/** The formats' order and the report's chunk: not in the first load, not with the dialog, loaded when chosen. */
export async function reportChunk(page) {
  const scripts = () => page.evaluate(async () => {
    const own = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\/_next\/static\/.+\.js(\?|$)/.test(u));
    const texts = await Promise.all([...new Set(own)].map((s) => fetch(s).then((x) => x.text())));
    return { n: texts.length, hit: texts.filter((x) => x.includes('fft-export-report-preview') || x.includes('fft.report.previewPdf')).length };
  });
  const first = await page.evaluate(async () => {
    const html = await fetch(location.href).then((x) => x.text());
    const own = [...new Set(html.match(/\/_next\/static\/[^"']+\.js/g) ?? [])];
    const texts = await Promise.all(own.map((s) => fetch(s).then((x) => x.text())));
    return texts.filter((x) => x.includes('fft-export-report-preview') || x.includes('fft.report.previewPdf')).length;
  });
  await openExport(page);
  const order = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-export-group-data] [data-testid^=fft-export-fmt-]')].map((b) => b.dataset.testid.slice(15)));
  const withDialog = await scripts();
  await pickReport(page, 'report-pdf');
  const chosen = await scripts();
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  check(A, 'E2c-2: Report (PDF) and Report (HTML) come first in the Data group; the report\'s code and words are not in the first load nor loaded with the dialog, and arrive when a report is chosen',
    order[0] === 'report-pdf' && order[1] === 'report-html' && order[2] === 'results-csv' && first === 0 && withDialog.hit === 0 && chosen.hit > 0,
    `Data group ${order.join(', ')}; first load ${first} scripts with the report; with the dialog ${withDialog.hit} of ${withDialog.n}; after choosing it ${chosen.hit} of ${chosen.n}`);
}

/** Letter: the PDF and the HTML's print on one Letter page; the choice stored and held over a reload; back to A4. */
export async function reportPaper(page, browser) {
  await openExport(page);
  await pickReport(page, 'report-pdf');
  await page.locator('[data-testid=fft-export-paper-letter]').click();
  await page.waitForSelector(`${REPORT}[data-paper=letter][data-preview=ready]:not([data-file=""])`, { timeout: 60_000 });
  await waitFor(page, async () => (await reportHook(page))?.paper === 'letter', 30_000);
  const pdf = await readPdf(new Uint8Array((await download(page)).bytes));
  await pickReport(page, 'report-html');
  await waitFor(page, async () => (await reportHook(page))?.paper === 'letter', 30_000);
  const html = (await download(page)).bytes.toString('utf8');
  const h = await openHtml(browser, html);
  const stored = await page.evaluate(() => localStorage.getItem('ys.fft.reportPaper.v1'));
  await closeExport(page);
  await page.reload();
  await page.waitForSelector('[data-testid=fft-plot] canvas', { timeout: 60_000 });
  await idle(page);
  await openExport(page);
  const again = await page.evaluate(() => document.querySelector('[data-testid=fft-export-dialog]')?.dataset.format);
  await pickReport(page, 'report-pdf');
  const after = await page.evaluate((sel) => ({ paper: document.querySelector(sel)?.dataset.paper, pressed: document.querySelector('[data-testid=fft-export-paper-letter]')?.getAttribute('aria-pressed') }), REPORT);
  await page.locator('[data-testid=fft-export-paper-a4]').click();
  await page.waitForSelector(`${REPORT}[data-paper=a4][data-preview=ready]:not([data-file=""])`, { timeout: 60_000 });
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  const props = pdfProps(pdf, 'letter');
  check(A, 'E2c-2: with Letter chosen the PDF is one Letter page (612 × 792 pt) and the HTML\'s print one Letter page; the choice is stored (ys.fft.reportPaper.v1) and holds over a reload',
    props.length === 0 && h.print.pages === 1 && h.paper === 'letter' && Math.abs(h.print.w - 612) < 1 && Math.abs(h.print.h - 792) < 1 && stored === 'letter' && after.paper === 'letter' && after.pressed === 'true',
    `PDF ${props.join(', ') || '1 Letter page'}; HTML print ${h.print.pages} page(s) of ${h.print.w.toFixed(0)} × ${h.print.h.toFixed(0)} pt; stored "${stored}"; after the reload the dialog opened at ${again}, paper ${after.paper} (pressed ${after.pressed})`);
}

/** The report's wait at 20× CPU: shown in the dialog with its share and Cancel; Cancel says so; Download makes it again. */
export async function reportWait(page) {
  let step = 'open';
  try {
    await reportWaitSteps(page, (s) => { step = s; });
  } catch (e) {
    throw new Error(`${step}: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`);
  }
}

async function reportWaitSteps(page, at) {
  await openExport(page);
  await pickReport(page, 'report-html');
  const cdp = await page.context().newCDPSession(page);
  const seen = { row: '', progress: [], cancel: false, page: '' };
  let status = '';
  let remade = false;
  let none = false;
  try {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    at('report-pdf at 20x');
    await page.locator('[data-testid=fft-export-fmt-report-pdf]').click();
    const t0 = Date.now();
    while (Date.now() - t0 < 120_000) {
      const s = await page.evaluate(() => {
        const r = document.querySelector('[data-testid=fft-export-wait]');
        const w = document.querySelector('[data-testid=fft-wait]');
        return { row: r?.textContent ?? '', p: r?.dataset.progress ?? '', cancel: !!document.querySelector('[data-testid=fft-export-cancel]'), page: w && w.dataset.shown === 'true' && w.dataset.kind === 'export' ? w.textContent : '', done: !!document.querySelector('[data-testid=fft-export-report][data-format=report-pdf]:not([data-file=""])') };
      });
      // The file's wait (the preview's follows it once the file is made).
      const file = /Report \(PDF\)/.test(s.row);
      if (file) seen.row = s.row;
      if (file && s.p !== '') seen.progress.push(Number(s.p));
      if (file && s.cancel) seen.cancel = true;
      if (/Report \(PDF\)/.test(s.page)) seen.page = s.page;
      if (s.done) break;
      await page.waitForTimeout(50);
    }
    // Cancel: a new paper starts the file again; cancelled, there is none, and Download makes it again.
    at('letter at 20x');
    await page.locator('[data-testid=fft-export-paper-letter]').click();
    at('cancel');
    await page.locator('[data-testid=fft-export-cancel]').waitFor({ timeout: 20_000 });
    await page.locator('[data-testid=fft-export-cancel]').click();
    await page.waitForSelector('[data-testid=fft-export-status][data-kind=error]', { timeout: 30_000 });
    status = await page.locator('[data-testid=fft-export-status]').innerText();
    none = await page.evaluate((sel) => document.querySelector(sel)?.dataset.file === '', REPORT);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    at('download again');
    await page.locator('[data-testid=fft-export-download]').click();
    remade = await page.waitForSelector(`${REPORT}[data-paper=letter]:not([data-file=""])`, { timeout: 60_000 }).then(() => true, () => false);
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  }
  at('back to A4');
  await page.locator('[data-testid=fft-export-paper-a4]').click();
  await page.waitForSelector(`${REPORT}[data-paper=a4]:not([data-file=""])`, { timeout: 60_000 });
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  const rising = seen.progress.length >= 2 && seen.progress[seen.progress.length - 1] > seen.progress[0];
  check(A, 'E2c-2: at 20× CPU the report\'s file shows its wait in the dialog ("Preparing Report (PDF)") with its share rising and Cancel, and on the page\'s floating wait; Cancel leaves no file and says so; Download then makes it again',
    /Preparing Report \(PDF\)/.test(seen.row) && rising && seen.cancel && /Report \(PDF\)/.test(seen.page) && /cancelled/i.test(status) && none && remade,
    `dialog "${seen.row.slice(0, 70)}", shares ${seen.progress.length ? `${seen.progress[0]}…${seen.progress[seen.progress.length - 1]} %` : 'none'}, Cancel ${seen.cancel}; page "${seen.page.slice(0, 50)}"; status "${status}", no file ${none}; made again ${remade}`);
}

/**
 * Area `phone` (E2c-2): the open Export sheet at 390 px in `lang` with each report chosen: the report formats first in
 * the Data group, the paper's buttons at least 40 px, the preview (the PDF's page, the HTML's frame) and everything
 * else in the sheet no wider than the screen and nothing scrolling sideways. Returns the row's `{ ok, detail }`.
 */
export async function reportPhone(page, lang = 'en') {
  const out = [];
  for (const fmt of ['report-pdf', 'report-html']) {
    await pickReport(page, fmt);
    if (lang === 'nb' && fmt === 'report-pdf') await shot(page, 'report-pdf-390-nb.png');
    out.push(await page.evaluate((f) => {
      const d = document.querySelector('[data-testid=fft-export-dialog]');
      const w = innerWidth;
      const wide = [];
      for (const e of d.querySelectorAll('*')) {
        if (!e.getClientRects().length) continue;
        const b = e.getBoundingClientRect();
        if (b.right > w + 0.5 || b.left < -0.5) wide.push(`${e.dataset.testid || e.tagName.toLowerCase()} ${Math.round(b.left)}–${Math.round(b.right)}`);
        const ox = getComputedStyle(e).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && e.scrollWidth - e.clientWidth > 1) wide.push(`${e.dataset.testid || e.tagName.toLowerCase()} scrolls sideways`);
      }
      const prev = document.querySelector(f === 'report-pdf' ? '[data-testid=fft-export-report-preview]' : '[data-testid=fft-export-report-frame]').getBoundingClientRect();
      const small = [...document.querySelectorAll('[data-testid^=fft-export-paper-]')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 39.5 || r.height < 39.5).length;
      const order = [...document.querySelectorAll('[data-testid=fft-export-group-data] [data-testid^=fft-export-fmt-]')].slice(0, 2).map((b) => b.dataset.testid.slice(15));
      return { fmt: f, wide: wide.slice(0, 3), prev: { l: prev.left, r: prev.right, h: prev.height }, small, order, page: document.documentElement.scrollWidth - w, w };
    }, fmt));
  }
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  const ok = out.every((m) => m.wide.length === 0 && m.prev.l >= -0.5 && m.prev.r <= m.w + 0.5 && m.prev.h > 100 && m.small === 0 && m.order.join() === 'report-pdf,report-html' && m.page <= 0);
  return { ok, detail: out.map((m) => `${m.fmt}: preview ${Math.round(m.prev.l)}–${Math.round(m.prev.r)} × ${Math.round(m.prev.h)} of ${m.w}; wider ${m.wide.join(', ') || 'none'}; paper buttons under 40 px ${m.small}; first ${m.order.join(', ')}; page +${m.page}`).join('; ') };
}
