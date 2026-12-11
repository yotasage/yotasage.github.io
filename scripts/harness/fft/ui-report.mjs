// Area `report` of `npm run ui` (E2c-1, docs/fft/notes-E2c-1.md; research notes-E2-research.md §5): the Export dialog's
// Data group on the results model's writers (lib/fft/export/reportModel.ts, resultsText.ts), at 1440×900 in English
// and in Norwegian. The page's result, view, language and the file's time come from the harness's hook
// (`window.__fft.exportData`), and the writers are called on them here in Node (`tsx/esm/api` `tsImport`), with the
// page's words (lib/fft/export/reportTestWords.ts `pageWords`, Norwegian over English as the page falls back).
// - The Data group (moved from area `export`, E1e): the Results card's one "Export…" link opens the dialog at Results
//   CSV with the figure's parts hidden and the file's first lines; every results format downloads with its name
//   (`<data>_results.csv`, .json, .tex, .md) and exactly the writers' text; Copy carries the same text; the toolbar
//   opens at the format chosen last.
// - The Compare formats (moved from `export`): disabled with their reason while the dock's Compare tab is closed and
//   while it has one dataset; with more, the dock's link opens the dialog at Compare CSV and fft_compare.csv and .tex
//   are exactly the writers' text on the dock's analysed rows, and every cell of the CSV is the dock's shown cell
//   (dataset, fs, N, window, the figures as the Results rail shows them, the checks' count and each check's words).
// - The files hold what the page shows, in EN and NB, on `tone-harm` and the Two-Tone example: each figure of merit's
//   label, value, unit and sub-line as the Results rail shows it, each row of the dock's Harmonics (or products) and
//   Spurs tables, each check's level, sentence and look as the Checks list shows them, read back from the JSON and the
//   CSV (by id), and the LaTeX and Markdown read back (read-exports.mjs) equal to the JSON's strings.
// - E2c-2: the one-page report (ui-report-files.mjs): its formats first and its chunk; on each record and language its
//   PDF and HTML against what the page shows, the HTML's print on one page (BL339); the paper; the wait at 20× CPU.
import { readFileSync } from 'node:fs';
import { tsImport } from 'tsx/esm/api';
import { check, closeArea, closeExport, EXPORT_DIALOG, exportData, guard, idle, openArea, openExport, openExportFrom, stored, waitFor } from './ui-lib.mjs';
import { openWav } from './ui-markers.mjs';
import { reportChunk, reportFiles, reportPaper, reportWait } from './ui-report-files.mjs';

const A = 'report';
const VIEW = { width: 1440, height: 900 };
const DIALOG_HOOK = [() => { window.__fft = { commits: {} }; }, null];
const RESULTS = { 'results-csv': ['resultsCsv', '_results.csv'], 'results-json': ['resultsJson', '_results.json'], 'results-tex': ['resultsLatex', '_results.tex'], 'results-md': ['resultsMarkdown', '_results.md'] };

let libs = null;
/** The model, the writers, the page's words and the readers, loaded once. */
async function load() {
  if (libs) return libs;
  const u = (m) => m.default ?? m;
  const [M, X, W, R] = await Promise.all([
    tsImport('../../../lib/fft/export/reportModel.ts', import.meta.url),
    tsImport('../../../lib/fft/export/resultsText.ts', import.meta.url),
    tsImport('../../../lib/fft/export/reportTestWords.ts', import.meta.url),
    tsImport('./read-exports.mjs', import.meta.url),
  ]);
  libs = { M: u(M), X: u(X), W: u(W), R: u(R) };
  return libs;
}

/** The page's result, Compare rows, view, language and file time the dialog writes from (the hook), typed arrays left
 *  out (the writers read none). */
const hookData = (page) => page.evaluate(() => {
  const strip = (v, d = 0) => {
    if (v === null || typeof v !== 'object') return v;
    if (ArrayBuffer.isView(v) || d > 12) return null;
    if (Array.isArray(v)) return v.map((x) => strip(x, d + 1));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x, d + 1)]));
  };
  return strip(window.__fft?.exportData ?? null);
});

/** What the writers give for format `fmt` on the hook's data, as the dialog calls them (components/Fft/export/ExportData.tsx). */
function written(L, fmt, data) {
  const t = L.W.pageWords(data.language, new Set());
  if (fmt.startsWith('compare-')) {
    const c = L.M.compareModel(data.compare, t);
    c.title = t('fft.export.compareTitle', { n: data.compare.length, name: data.result.datasetName });
    return fmt === 'compare-csv' ? L.X.compareCsv(c) : L.X.compareLatex(c);
  }
  const m = L.M.resultsModel(data.result, data.view, t, new Date(data.at), data.language);
  m.metrics.heads.sub = t('fft.export.subHead');
  return L.X[RESULTS[fmt][0]](m);
}

/** The first line where `a` and `b` differ, for a failing row's detail. */
function lineDiff(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  const i = x.findIndex((l, k) => l !== y[k]);
  return i < 0 ? `lengths ${x.length} and ${y.length}` : `line ${i + 1}: file "${(x[i] ?? '').slice(0, 120)}", writers "${(y[i] ?? '').slice(0, 120)}"`;
}

const slugOf = (name) => (name ?? '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
const dialog = (page) => page.evaluate((sel) => { const e = document.querySelector(sel); return e ? { ...e.dataset } : null; }, EXPORT_DIALOG);

/** Every results format through the open dialog: its name and text against the writers', the texts by format. */
async function resultsFiles(page, L) {
  const bad = [];
  const texts = {};
  let data = null;
  for (const [fmt, [, end]] of Object.entries(RESULTS)) {
    const dl = await exportData(page, fmt, { keep: true });
    const text = readFileSync(await dl.path(), 'utf8');
    data = await hookData(page);
    const want = written(L, fmt, data);
    const name = dl.suggestedFilename();
    if (name !== `${slugOf(data.result.datasetName)}${end}`) bad.push(`${fmt}: ${name}`);
    if (text !== want) bad.push(`${fmt}: the file is not the writers' (${lineDiff(text, want)})`);
    texts[fmt] = text;
    await dl.delete().catch(() => {});
  }
  return { bad, texts, data };
}

/** E1e's Data group on the 12-bit example (moved from area `export`), now on the results model's writers. */
async function dataFiles(page, L) {
  const oldButtons = await page.locator('[data-testid=fft-right-pane]').getByRole('button', { name: /^(CSV|JSON|LaTeX|Markdown)$/ }).count();
  await openExportFrom(page, 'results');
  const d = await dialog(page);
  const parts = await page.evaluate(() => ({
    name: !!document.querySelector('[data-testid=fft-export-name]'), caption: !!document.querySelector('[data-testid=fft-export-caption-part]'),
    preview: document.querySelector('[data-testid=fft-export-preview]')?.checkVisibility() ?? false, setup: !!document.querySelector('#export-size-preset'),
    file: document.querySelector('[data-testid=fft-export-data]')?.dataset.file ?? '', head: document.querySelector('[data-testid=fft-export-data-text]')?.textContent ?? '',
  }));
  const first = await hookData(page);
  const csvLines = written(L, 'results-csv', first).split(/\r?\n/);
  if (csvLines[csvLines.length - 1] === '') csvLines.pop();
  const firstLines = csvLines.slice(0, 24).join('\n');
  const slug = slugOf(first?.result?.datasetName);
  check(A, 'E1e (P4): the Results card has one "Export…" link and no CSV, JSON, LaTeX or Markdown button; it opens the dialog at Results CSV with the file\'s name and first lines (the writers\') in place of the preview, setup, caption and name field',
    oldButtons === 0 && d.format === 'results-csv' && d.kind === 'data' && !parts.name && !parts.caption && !parts.preview && !parts.setup && parts.file === `${slug}_results.csv` && parts.head === firstLines,
    `old buttons ${oldButtons}; format ${d.format} (${d.kind}); name field ${parts.name}, caption ${parts.caption}, preview shown ${parts.preview}, setup ${parts.setup}; file ${parts.file}; first lines ${parts.head === firstLines ? 'equal to' : 'NOT equal to'} the writers'`);
  const { bad, texts, data } = await resultsFiles(page, L);
  const status = await page.locator('[data-testid=fft-export-status]').innerText();
  await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = async (x) => { window.__copied = x; }; });
  await page.locator('[data-testid=fft-export-copy]').click();
  const copied = await waitFor(page, () => page.evaluate(() => window.__copied), 3000);
  const copyOk = copied === texts['results-md'];
  await closeExport(page);
  await openExport(page);
  const last = (await dialog(page)).format;
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  check(A, 'E2c-1: every results format downloads with its name (<data>_results.csv, .json, .tex, .md) and exactly the text of lib/fft/export/resultsText.ts\'s writer over the results model of the page\'s result, view, language and time; Copy copies that text; the toolbar\'s Export opens at the format chosen last',
    bad.length === 0 && copyOk && last === 'results-md' && /Saved/.test(status) && data?.language === 'en' && !!data?.at,
    `${bad.join('; ') || Object.entries(texts).map(([f, x]) => `${f} ${x.length} chars`).join(', ')}; Copy ${copyOk ? 'equal' : `NOT equal (${String(copied).length} chars)`}; reopened at ${last}; status "${status}"; language ${data?.language}, at ${data?.at}`);
}

async function openDock(page, tab) {
  if (!(await page.evaluate(() => document.querySelector('[data-testid=fft-shell]').hasAttribute('data-dock-open')))) await page.locator('[data-testid=fft-toggle-dock]').click();
  await page.locator(`[data-testid=fft-dock-tab-${tab}]`).click();
  await waitFor(page, () => page.evaluate((t) => document.querySelector('[data-testid=fft-dock-panel]')?.dataset.tab === t, tab), 5000);
}

/** What the page shows: the Results rail's rows, the dock's Harmonics and Spurs rows and the Checks list. */
async function shown(page) {
  // The checks' words load after the first paint: wait until every check is listed.
  await waitFor(page, () => page.evaluate(() => {
    const n = document.querySelectorAll('[data-testid=fft-checks] [data-testid=fft-check]').length;
    return n > 0 || !!document.querySelector('[data-testid=fft-check-none]');
  }), 10_000);
  const rail = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-results-list] [data-testid=fft-result-row]')].map((r) => {
    const v = r.querySelector('[data-part=value]');
    return { id: r.dataset.metric, label: r.querySelector('[data-part=label]')?.firstChild?.textContent ?? '', value: v?.firstChild?.nodeType === 3 ? v.firstChild.textContent : '', unit: v?.querySelector('span')?.textContent ?? '', sub: r.querySelector('[data-part=sub]')?.textContent ?? '' };
  }));
  const checks = await page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-checks] [data-testid=fft-check]')].map((c) => ({
    id: c.dataset.check, level: c.firstElementChild?.textContent ?? '', text: c.children[1]?.firstElementChild?.textContent ?? '', look: c.querySelector('[data-testid=fft-check-look]')?.textContent ?? null,
  })));
  const rows = (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} tbody tr`)].map((r) => [...r.cells].map((c) => c.textContent)), sel);
  await openDock(page, 'harmonics');
  const harm = await rows('[data-testid=fft-dock-panel] [data-testid=fft-harmonics-table]');
  await openDock(page, 'spurs');
  const spurs = await rows('[data-testid=fft-dock-panel] [data-testid=fft-spurs-table]');
  return { rail, checks, harm, spurs };
}

/** The differences between the page's strings `dom` and the JSON's and CSV's (by id), and the LaTeX's and Markdown's
 *  read back against the JSON's. */
function compareShown(L, dom, texts) {
  const bad = [];
  const j = JSON.parse(texts['results-json']);
  const csv = new Map();
  const rows = L.R.parseCsv(texts['results-csv']).map((r) => r.map(L.R.unguard));
  rows.shift();
  for (const [section, id, field, , text] of rows) csv.set(`${section}/${id}/${field}`, text);
  const eq = (what, a, b) => { if (a !== b) bad.push(`${what}: page "${a}", file "${b}"`); };
  const byId = new Map(j.metrics.rows.map((m) => [m.id, m]));
  for (const r of dom.rail) {
    const m = byId.get(r.id);
    if (!m) { bad.push(`${r.id}: not in the JSON`); continue; }
    eq(`${r.id} label`, r.label, m.label); eq(`${r.id} value`, r.value, m.shown); eq(`${r.id} unit`, r.unit, m.unit); eq(`${r.id} sub`, r.sub, m.sub ?? '');
    eq(`${r.id} CSV value`, r.value, csv.get(`metric/${r.id}/value`)); eq(`${r.id} CSV sub`, r.sub, csv.get(`metric/${r.id}/sub`) ?? '');
  }
  const two = j.harmonics.two;
  const section = two ? 'product' : 'harmonic';
  if (dom.harm.length !== j.harmonics.rows.length) bad.push(`harmonics: page ${dom.harm.length} rows, JSON ${j.harmonics.rows.length}`);
  j.harmonics.rows.forEach((h, i) => {
    const want = [h.name.text, ...(two ? [h.orderText.text] : []), h.ideal.text, h.folded.text, h.zone.text, h.level.text, h.overlap.text];
    eq(`harmonic ${i + 1}`, (dom.harm[i] ?? []).join(' | '), want.join(' | '));
    eq(`harmonic ${i + 1} CSV level`, dom.harm[i]?.[two ? 5 : 4], csv.get(`${section}/${h.key}/level`));
  });
  if (dom.spurs.length !== j.spurs.rows.length) bad.push(`spurs: page ${dom.spurs.length} rows, JSON ${j.spurs.rows.length}`);
  j.spurs.rows.forEach((s, i) => {
    eq(`spur ${i + 1}`, (dom.spurs[i] ?? []).join(' | '), [s.label, s.freq.text, s.bin.text, s.level.text].join(' | '));
    eq(`spur ${i + 1} CSV level`, dom.spurs[i]?.[3], csv.get(`spur/${i + 1}/level`));
  });
  if (dom.checks.length !== j.checks.rows.length) bad.push(`checks: page ${dom.checks.length}, JSON ${j.checks.rows.length}`);
  j.checks.rows.forEach((c, i) => {
    const p = dom.checks[i] ?? {};
    eq(`check ${c.id} level`, p.level, c.levelText); eq(`check ${c.id} text`, p.text, c.text);
    if (p.look !== null) eq(`check ${c.id} look`, p.look, c.look);
    eq(`check ${c.id} CSV text`, p.text, csv.get(`check/${c.id}/text`));
  });
  // LaTeX and Markdown read back: every string they carry is the JSON's (same canonical keys).
  const ref = L.R.readResultsJson(texts['results-json']).shown;
  let n = 0;
  for (const [fmt, read] of [['results-tex', L.R.readResultsLatex], ['results-md', L.R.readResultsMarkdown]]) {
    for (const [k, v] of read(texts[fmt]).shown) {
      if (!ref.has(k)) continue;
      n++;
      if (ref.get(k) !== v) bad.push(`${fmt} ${k}: "${v}", JSON "${ref.get(k)}"`);
    }
  }
  return { bad, n, rail: dom.rail.length, harm: dom.harm.length, spurs: dom.spurs.length, checks: dom.checks.length };
}

/** One record: the page's strings against its results files. */
async function shownFiles(page, L, lang, label) {
  const dom = await shown(page);
  await openExportFrom(page, 'results');
  const { bad, texts, data } = await resultsFiles(page, L);
  await closeExport(page);
  const c = compareShown(L, dom, texts);
  const all = [...bad, ...c.bad];
  check(A, `E2c-1 (${lang}, ${label}): the four results files are exactly the writers' text and hold what the page shows: every Results row's label, value, unit and sub-line, every Harmonics and Spurs row, every check's level, sentence and look (JSON, CSV by id; LaTeX and Markdown equal to the JSON)`,
    all.length === 0 && data?.language === lang && c.rail > 5 && c.harm > 0,
    all.slice(0, 6).join('; ') || `${c.rail} Results rows, ${c.harm} harmonics, ${c.spurs} spurs, ${c.checks} checks; ${c.n} LaTeX and Markdown strings; language ${data?.language}`);
  return dom;
}

/** The dock's Compare rows as shown: the name, then fs, N, window, the figures, the checks' count and each check. */
const compareDom = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid=fft-compare-row][data-state=done]')].map((r) => {
  const td = [...r.cells];
  const checks = td[td.length - 1];
  return {
    name: r.dataset.name,
    cells: [...td.slice(2, td.length - 1).map((c) => c.textContent), checks.querySelector('span')?.textContent ?? ''],
    checks: [...checks.querySelectorAll('li')].map((li) => { const lv = li.querySelector('span')?.textContent ?? ''; return `${lv}: ${li.textContent.slice(lv.length).trim()}`; }),
  };
}));

/** The Compare files of the dock's rows: the writers' text, and every cell the dock's. */
async function compareFiles(page, L, lang) {
  await openDock(page, 'compare');
  await waitFor(page, () => page.evaluate(() => { const r = [...document.querySelectorAll('[data-testid=fft-compare-row]')]; return r.length >= 2 && r.every((x) => x.dataset.state === 'done'); }), 60_000);
  const dom = await compareDom(page);
  await openExportFrom(page, 'compare');
  const d = await dialog(page);
  const bad = [];
  const texts = {};
  let data = null;
  for (const [fmt, name] of [['compare-csv', 'fft_compare.csv'], ['compare-tex', 'fft_compare.tex']]) {
    const dl = await exportData(page, fmt, { keep: true });
    const text = readFileSync(await dl.path(), 'utf8');
    data = await hookData(page);
    const want = written(L, fmt, data);
    if (dl.suggestedFilename() !== name) bad.push(`${fmt}: ${dl.suggestedFilename()}`);
    if (text !== want) bad.push(`${fmt}: the file is not the writers' (${lineDiff(text, want)})`);
    texts[fmt] = text;
    await dl.delete().catch(() => {});
  }
  await page.locator('[data-testid=fft-export-fmt-png]').click();
  await closeExport(page);
  const csv = L.R.readCompareCsv(texts['compare-csv']).shown;
  const tex = L.R.readCompareLatex(texts['compare-tex']).shown;
  dom.forEach((r, i) => {
    const k = i + 1;
    if (csv.get(`cmp/${k}/0`) !== r.name) bad.push(`row ${k}: dataset "${csv.get(`cmp/${k}/0`)}", dock "${r.name}"`);
    r.cells.forEach((x, c) => {
      if (csv.get(`cmp/${k}/${c + 1}`) !== x) bad.push(`row ${k} column ${c + 1}: CSV "${csv.get(`cmp/${k}/${c + 1}`)}", dock "${x}"`);
      if (tex.get(`cmp/${k}/${c + 1}`) !== x) bad.push(`row ${k} column ${c + 1}: LaTeX "${tex.get(`cmp/${k}/${c + 1}`)}", dock "${x}"`);
    });
    r.checks.forEach((x, c) => { if (csv.get(`cmp/${k}/check/${c + 1}`) !== x) bad.push(`row ${k} check ${c + 1}: CSV "${csv.get(`cmp/${k}/check/${c + 1}`)}", dock "${x}"`); });
  });
  check(A, `E2c-1 (${lang}): with ${dom.length} datasets the Compare dock's link opens the dialog at Compare CSV; fft_compare.csv and .tex are exactly the writers' text on the dock's analysed rows, and every cell (dataset, fs, N, window, the five figures, the checks' count and each check) is the dock's as shown`,
    d.format === 'compare-csv' && d.compare === 'on' && data?.compare?.length === dom.length && dom.length >= 2 && bad.length === 0,
    `format ${d.format}, compare ${d.compare}, rows ${data?.compare?.length} (dock ${dom.length}); ${bad.slice(0, 5).join('; ') || `${dom.length * (dom[0]?.cells.length ?? 0)} cells equal, e.g. ${dom[0]?.cells.join(' · ')}`}`);
}

/** The Compare formats' reasons (moved from area `export`, E1e) while the tab is closed and with one dataset. */
async function compareReasons(page) {
  const why = async () => {
    const r = await page.evaluate(() => {
      const b = ['compare-csv', 'compare-tex'].map((f) => document.querySelector(`[data-testid=fft-export-fmt-${f}]`));
      return { shown: b.every((x) => x?.checkVisibility()), disabled: b.every((x) => x?.getAttribute('aria-disabled') === 'true' && !x.disabled), described: b.every((x) => x?.getAttribute('aria-describedby') === 'fft-export-compare-why'), why: document.querySelector('[data-testid=fft-export-compare-why]')?.textContent ?? '', compare: document.querySelector('[data-testid=fft-export-dialog]')?.dataset.compare };
    });
    await closeExport(page);
    return r;
  };
  await openExport(page);
  const closed = await why();
  await openDock(page, 'compare');
  await page.waitForSelector('[data-testid=fft-compare] [data-testid=fft-compare-row][data-state=done]', { timeout: 30_000 });
  const oldDock = await page.locator('[data-testid=fft-compare]').getByRole('button', { name: /comparison/i }).count();
  await openExport(page);
  const one = await why();
  check(A, 'E1e: the Compare formats are shown but disabled with their reason while the dock\'s Compare tab is closed and while it has one dataset; the dock has its one link and no CSV or LaTeX button',
    closed.shown && closed.disabled && closed.described && /Compare tab/.test(closed.why) && closed.compare === 'off' && one.shown && one.disabled && /two or more/.test(one.why) && oldDock === 0,
    `closed: shown ${closed.shown}, disabled ${closed.disabled}, "${closed.why}"; one dataset: disabled ${one.disabled}, "${one.why}"; old buttons in the dock ${oldDock}`);
}

async function twoTone(page) {
  await page.locator('[data-testid=fft-example-two-tone]').evaluate((e) => e.click());
  await waitFor(page, () => page.evaluate(() => !!document.querySelector('[data-testid=fft-results-list] [data-metric="M-FUND2"]')), 30_000);
  await idle(page);
}

/** E2c-2: one record's results files, then its report (PDF and HTML) against the same page strings. */
async function record(page, browser, L, lang, label) {
  const dom = await shownFiles(page, L, lang, label);
  await guard(A, `${lang} ${label}: the report`, () => reportFiles(page, browser, L, lang, label, dom));
}

export async function runReport(browser, base) {
  const L = await load();
  for (const lang of ['en', 'nb']) {
    const init = [DIALOG_HOOK, ...(lang === 'nb' ? [stored('site.lang', 'nb')] : [])];
    const { context, page } = await openArea(browser, base, `${A}-${lang}`, { viewport: VIEW, downloads: true, init });
    try {
      await page.waitForSelector('[data-testid=fft-plot] canvas');
      if (lang === 'nb') await page.waitForFunction(() => document.documentElement.lang === 'nb', null, { timeout: 10_000 });
      if (lang === 'en') {
        await guard(A, "the report's chunk", () => reportChunk(page));
        await dataFiles(page, L);
        await compareReasons(page);
      }
      await openWav(page, 'tone-harm');
      await record(page, browser, L, lang, 'tone-harm');
      if (lang === 'en') {
        await guard(A, "the report's paper", () => reportPaper(page, browser));
        await guard(A, "the report's wait", () => reportWait(page));
      }
      await twoTone(page);
      await record(page, browser, L, lang, 'Two-Tone example');
      await compareFiles(page, L, lang);
    } catch (e) {
      check(A, `${lang}: ran to the end`, false, String(e?.message ?? e).split('\n')[0]);
    } finally {
      await closeArea(`${A}-${lang}`, context, page);
    }
  }
}
