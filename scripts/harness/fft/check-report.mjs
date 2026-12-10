// REPORT (E2a, notes-E2-research.md §1.2, §5): A-EXPORT on the results writers (lib/fft/export/resultsText.ts over the
// model of reportModel.ts). For every fixture of FIXTURES (the 10 M tier with --all), in English and Norwegian, one
// row: the results as CSV, JSON, LaTeX and Markdown and the Compare table (the fixture and the next one) as CSV and
// LaTeX, each read back by a reader of its format (read-exports.mjs, never by substring), and every string the page
// shows compared exactly with what the page's own functions give, computed here as the components compute it
// (ResultsList: metricText, conventionWords; DockTables: harmonicName, fmtSi(…, 'Hz', 5), NZ, fmtDb(…, 2, 'dBc'),
// overlapWords; ChecksList: the level's word and the sentence with fmtParams and the window's short name; the caption's
// captionLines; CompareDock: fmtSi(fs, 'S/s', 5), fmtInt(N), windowShortName, the figures as Results shows them). CSV
// and JSON also carry each raw value: it must be the engine's double exactly. A missing word key fails the row.
// Also: one row with a hostile dataset name read back whole from every format, and each fixture's LaTeX (English,
// Norwegian and Compare) compiled with pdflatex (EXP-TEX; SKIP with the reason where pdflatex is missing).
// E2b: the report too (lib/fft/export/reportPdf.ts and reportHtml.ts): A-EXPORT reads the PDF back with pdf.js and the
// HTML by its `data-k` cells (read-exports.mjs readReportPdf, readReportHtml) on every fixture in both languages, each
// shown string equal to the page's (the PDF's sub- and superscripts and thin spaces normalised on both sides, nothing
// else; rows the one-page fit cut must be named by the pointer line with their count); every report PDF must be one A4
// page with no text under 8 pt and the STIX Two faces embedded. REPORT-PAGE: A4 and Letter on two fixtures; REPORT-FIT:
// the two-tone fixture's 108 products cut with the pointer line; SEC report: a hostile name in both reports; B-REPORT:
// the Node time of the 2^20-point report (PDF and HTML, each ≤ 1 s).
// Run alone: `npx tsx check.mjs --only=report`.

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cpus } from 'node:os';
import * as importedModel from '../../../lib/fft/export/reportModel.ts';
import * as importedText from '../../../lib/fft/export/resultsText.ts';
import * as importedWords from '../../../lib/fft/resultsWords.ts';
import * as importedFormat from '../../../lib/fft/format.ts';
import * as importedTonePair from '../../../lib/fft/tonePair.ts';
import * as importedCaption from '../../../lib/fft/export/caption.ts';
import * as importedSummary from '../../../lib/fft/plotSummary.ts';
import * as importedReportPdf from '../../../lib/fft/export/reportPdf.ts';
import * as importedReportHtml from '../../../lib/fft/export/reportHtml.ts';
import * as importedReportParts from '../../../lib/fft/export/reportParts.ts';
import * as importedFigExport from '../../../lib/fft/plot/figureExport.ts';
import * as importedPresets from '../../../lib/plotter/exportPresets.ts';
import * as importedFontLoad from '../../../lib/plotter/fonts/load.ts';
import { VIEW as FIG_VIEW } from './check-fig.mjs';
import { readPdf } from './pdf-read.mjs';
import { FIXTURES, fixture, forget } from './fixtures/families.mjs';
import { analyse } from './check-tone.mjs';
import { pdfPlain, reportPageItems, readCompareCsv, readCompareLatex, readReportHtml, readReportPdf, readResultsCsv, readResultsJson, readResultsLatex, readResultsMarkdown } from './read-exports.mjs';
import { findPdflatex, pool, run } from './code-runners.mjs';
import { ALL, HERE, ROOT, guard, row, unwrap } from './lib.mjs';

const M = unwrap(importedModel);
const X = unwrap(importedText);
const W = unwrap(importedWords);
const F = unwrap(importedFormat);
const TP = unwrap(importedTonePair);
const CAP = unwrap(importedCaption);
const HEAD_IDS = unwrap(importedSummary).HEAD_IDS;
const RP = unwrap(importedReportPdf);
const RH = unwrap(importedReportHtml);
const RPARTS = unwrap(importedReportParts);
const FE = unwrap(importedFigExport);
const PRE = unwrap(importedPresets);
unwrap(importedFontLoad).setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(ROOT, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const OUT = join(HERE, 'out', 'report');
const AT = new Date('2026-12-10T12:00:00.000Z');
const VIEW = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' };

/** Every FFT words module (lib/ui/i18n/fft*.ts): English, and Norwegian over English as the page falls back. */
async function dictionaries() {
  const dir = join(ROOT, 'lib', 'ui', 'i18n');
  const en = {};
  const nb = {};
  for (const f of readdirSync(dir).filter((x) => /^fft.*\.ts$/.test(x)).sort()) {
    const m = unwrap(await import(pathToFileURL(join(dir, f)).href));
    Object.assign(en, m.en ?? {});
    Object.assign(nb, m.nb ?? {});
  }
  return { en, nb: { ...en, ...nb } };
}

/** The page's `t` over `dict` (lib/ui/i18nCore.ts: `{name}` filled where given, the key itself where no words); keys
 *  without words are collected (but `fft.look.*`, which the page asks for only to know whether there is one). */
function wordsOf(dict, missing) {
  return (key, params) => {
    const w = dict[key];
    if (w === undefined) {
      if (!key.startsWith('fft.look.')) missing.add(key);
      return key;
    }
    return params ? w.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m)) : w;
  };
}

/** ChecksList's `checkWords` and sentence, as the component writes them. */
function pageCheck(chk, t) {
  const p = F.fmtParams(chk.params);
  const params = p && typeof p.window === 'string' ? { ...p, window: F.windowShortName(p.window, null, t) } : p;
  const look = t(`fft.look.${chk.id}`);
  return { level: t(`fft.checks.level.${chk.level}`), text: t(chk.words ?? `fft.checks.${chk.id}`, params), look: look === `fft.look.${chk.id}` ? undefined : look };
}

/** What the page shows of `r`, by canonical key (read-exports.mjs), with the raw values CSV and JSON carry. */
function expected(r, t) {
  const shown = new Map();
  const raw = new Map();
  shown.set('dataset', r.datasetName).set('signal', r.signalLabel).set('heading', `${t('fft.results.title')}: ${r.datasetName}`);
  CAP.captionLines(r, VIEW, t).forEach((l, i) => shown.set(`condition/${i + 1}`, l));
  shown.set('caption', CAP.captionText(r, VIEW, t));
  const byId = new Map(r.metrics.map((m) => [m.id, m]));
  const ids = [...HEAD_IDS.filter((id) => byId.has(id)), ...r.metrics.map((m) => m.id).filter((id) => !HEAD_IDS.includes(id))];
  ids.forEach((id, i) => {
    const m = byId.get(id);
    const x = W.metricText(m, t);
    const k = `metric/${i + 1}`;
    shown.set(`${k}/label`, x.label).set(`${k}/value`, x.formatted).set(`${k}/unit`, x.unit);
    if (x.sub) shown.set(`${k}/sub`, x.sub);
    const conv = W.conventionWords(m, t);
    if (conv) shown.set(`${k}/convention`, conv);
    raw.set(`${k}/value`, Number.isFinite(m.value) ? m.value : null);
  });
  const two = TP.tonePair(r) !== null;
  shown.set('harm/title', `${two ? t('fft.results.productsTitle', { n: r.conditions.harmonics }) : t('fft.results.harmonicsTitle')} (${r.harmonics.length})`);
  r.harmonics.forEach((h, i) => {
    const k = `harm/${i + 1}`;
    shown.set(`${k}/name`, TP.harmonicName(h));
    if (two) shown.set(`${k}/order`, String(h.order));
    shown.set(`${k}/ideal`, F.fmtSi(h.idealFreqHz, 'Hz', 5)).set(`${k}/folded`, F.fmtSi(h.foldedFreqHz, 'Hz', 5));
    shown.set(`${k}/zone`, `NZ${h.nyquistZone}`).set(`${k}/level`, F.fmtDb(h.dbc, 2, 'dBc'));
    shown.set(`${k}/overlap`, h.overlappedWith ? W.overlapWords(h.overlappedWith, t) : '—');
    raw.set(`${k}/ideal`, h.idealFreqHz).set(`${k}/folded`, h.foldedFreqHz).set(`${k}/zone`, h.nyquistZone).set(`${k}/level`, Number.isFinite(h.dbc) ? h.dbc : null);
  });
  shown.set('spur/title', `${t('fft.results.spursTitle')} (${r.topSpurs.length})`);
  if (r.topSpurs.length === 0) shown.set('spur/none', t('fft.dock.noSpurs'));
  r.topSpurs.forEach((s, i) => {
    const k = `spur/${i + 1}`;
    shown.set(`${k}/label`, s.label).set(`${k}/freq`, F.fmtSi(s.freqHz, 'Hz', 5)).set(`${k}/bin`, F.fmtInt(s.bin)).set(`${k}/level`, F.fmtDb(s.dbc, 2, 'dBc'));
    raw.set(`${k}/freq`, s.freqHz).set(`${k}/bin`, s.bin).set(`${k}/level`, Number.isFinite(s.dbc) ? s.dbc : null);
  });
  shown.set('checks/title', t('fft.checks.title'));
  if (r.checks.length === 0) shown.set('checks/none', t('fft.checks.none'));
  r.checks.forEach((chk, i) => {
    const c = pageCheck(chk, t);
    shown.set(`check/${i + 1}/level`, c.level).set(`check/${i + 1}/text`, c.text);
    if (c.look) shown.set(`check/${i + 1}/look`, c.look);
  });
  return { shown, raw };
}

/** What the Compare dock shows of `rs`, by canonical key. */
function expectedCompare(rs, t) {
  const shown = new Map();
  const raw = new Map();
  const METRICS = [['M-SNDR', 'SNDR (dB)'], ['M-ENOB', 'ENOB'], ['M-SNR', 'SNR (dB)'], ['M-THD', 'THD (dBc)'], ['M-SFDR', 'SFDR (dBc)']];
  shown.set('cmp/title', t('fft.compare.caption'));
  ['dataset', 'fs', 'N', 'window', ...METRICS.map((x) => x[1]), 'checks'].forEach((h, c) =>
    shown.set(`cmp/head/${c}`, h === 'dataset' ? t('fft.compare.dataset') : h === 'window' ? t('fft.compare.window') : h === 'checks' ? t('fft.compare.checks') : h));
  rs.forEach((res, i) => {
    const k = `cmp/${i + 1}`;
    const n = res.checks.length;
    const metric = (id) => res.metrics.find((m) => m.id === id);
    const cells = [
      [res.setup.fs ? F.fmtSi(res.setup.fs, 'S/s', 5) : '—', res.setup.fs],
      [F.fmtInt(res.setup.n), res.setup.n],
      [F.windowShortName(res.resolvedWindow, res.conditions?.kaiserBeta ?? null, t), undefined],
      ...METRICS.map(([id]) => { const m = metric(id); return [m ? W.metricText(m, t).formatted : '—', m && Number.isFinite(m.value) ? m.value : null]; }),
      [n === 0 ? t('fft.checks.none') : n === 1 ? t('fft.checks.one') : t('fft.checks.many', { count: n }), n],
    ];
    shown.set(`${k}/0`, res.datasetName);
    cells.forEach(([s, v], c) => { shown.set(`${k}/${c + 1}`, s); if (v !== undefined) raw.set(`${k}/${c + 1}`, v); });
    shown.set(`${k}/window-id`, res.resolvedWindow);
    res.checks.forEach((chk, j) => { const c = pageCheck(chk, t); shown.set(`${k}/check/${j + 1}`, `${c.level}: ${c.text}`); });
  });
  return { shown, raw };
}

/** The keys each format must hold (the others it does not write: LaTeX carries the conditions in its caption). */
const HOLDS = {
  CSV: (k) => !/^(heading|harm\/title|spur\/title|spur\/none|checks\/)/.test(k),
  JSON: (k) => !/^(heading|harm\/title|spur\/title|spur\/none|checks\/)/.test(k),
  LaTeX: (k) => !/^(dataset|signal|heading|condition\/)/.test(k),
  Markdown: (k) => !/^(dataset|caption)$/.test(k),
  'Compare CSV': (k) => k !== 'cmp/title',
  'Compare LaTeX': (k) => !/\/(window-id|check\/\d+)$/.test(k),
};

/** The first differences of `got` against `want` (shown strings exactly; raw values by Object.is). */
function diff(format, want, got) {
  const out = [];
  for (const [k, s] of want.shown) {
    if (!HOLDS[format](k)) continue;
    const g = got.shown.get(k);
    if (g !== s) out.push(`${format} ${k}: ${JSON.stringify(g)} ≠ ${JSON.stringify(s)}`);
  }
  if (format.endsWith('CSV') || format === 'JSON') {
    for (const [k, v] of want.raw) {
      if (!HOLDS[format](k)) continue;
      const g = got.raw.get(k);
      if (!Object.is(g, v)) out.push(`${format} ${k} raw: ${g} ≠ ${v}`);
    }
  }
  // Nothing more than the page shows (a row, a check or a metric the page does not have).
  for (const k of got.shown.keys()) if (!want.shown.has(k) && /^(metric|harm|spur|check|condition|cmp)\/\d/.test(k) && !/\/order$/.test(k)) out.push(`${format} ${k}: not on the page`);
  return out;
}

/** The six files of `r` (and the Compare pair) in `lang`, read back and compared. */
function exportCheck(r, pair, t, lang) {
  const model = M.resultsModel(r, VIEW, t, AT, lang);
  const cmp = M.compareModel(pair, t);
  const files = {
    CSV: X.resultsCsv(model),
    JSON: X.resultsJson(model),
    LaTeX: X.resultsLatex(model),
    Markdown: X.resultsMarkdown(model),
    'Compare CSV': X.compareCsv(cmp),
    'Compare LaTeX': X.compareLatex(cmp),
  };
  const want = expected(r, t);
  const wantCmp = expectedCompare(pair, t);
  const readers = { CSV: readResultsCsv, JSON: readResultsJson, LaTeX: readResultsLatex, Markdown: readResultsMarkdown, 'Compare CSV': readCompareCsv, 'Compare LaTeX': readCompareLatex };
  const problems = [];
  let checked = 0;
  for (const [fmt, text] of Object.entries(files)) {
    let got;
    try { got = readers[fmt](text); } catch (e) { problems.push(`${fmt} unreadable: ${e.message}`); continue; }
    const w = fmt.startsWith('Compare') ? wantCmp : want;
    checked += [...w.shown.keys()].filter(HOLDS[fmt]).length;
    problems.push(...diff(fmt, w, got));
  }
  const csvHead = readResultsCsv(files.CSV).head.join(',');
  if (csvHead !== X.CSV_COLUMNS.join(',')) problems.push(`CSV columns ${csvHead}`);
  const json = JSON.parse(files.JSON);
  if (json.schemaVersion !== 2 || json.language !== lang || json.at !== AT.toISOString()) problems.push(`JSON head ${json.schemaVersion} ${json.language} ${json.at}`);
  return { files, problems, checked };
}

// ------------------------------------------------------------------------------------------------------- report

const REPORT_URL_TEXT = 'https://yotasage.github.io/fft/main';
const PAPER_PT = { a4: [595.28, 841.89], letter: [612, 792] };
const REPORT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

/** What the report shows: the page's strings (not Markdown's heading, the one-line caption or the conventions per figure,
 *  which the report leaves to the conditions) and its own title, time, unit, section titles and footer. */
function expectedReport(r, t) {
  const { shown } = expected(r, t);
  for (const k of [...shown.keys()]) if (/^(heading|caption)$|^metric\/\d+\/convention$/.test(k)) shown.delete(k);
  shown.set('report/title', t('fft.report.title')).set('report/at', RPARTS.reportTime(AT.toISOString())).set('unit', r.unit);
  shown.set('report/footer', `${t('fft.title')} · ${REPORT_URL_TEXT}`);
  shown.set('condition/title', t('fft.cond.title')).set('metric/title', t('fft.results.title'));
  return shown;
}

const morePhrase = (t, prefix, n) =>
  prefix === 'check' ? (n === 1 ? t('fft.report.moreChecksOne') : t('fft.report.moreChecks', { n })) : n === 1 ? t('fft.report.moreRowsOne') : t('fft.report.moreRows', { n });

/** A report's strings against the page's, both ways; for the PDF normalised (pdfPlain) and with the rows the fit cut
 *  named by the pointer line with their count. */
function diffReport(format, want, got, t, pdf) {
  const norm = pdf ? pdfPlain : (x) => x;
  const w = new Map(want);
  const cut = {};
  if (pdf) {
    for (const prefix of ['harm', 'spur', 'check']) {
      const re = new RegExp(`^${prefix}/(\\d+)/`);
      const top = (keys) => Math.max(0, ...[...keys].map((k) => Number(re.exec(k)?.[1] ?? 0)));
      const total = top(w.keys());
      const read = top(got.keys());
      if (read < total) {
        for (const k of [...w.keys()]) if (Number(re.exec(k)?.[1] ?? 0) > read) w.delete(k);
        w.set(`${prefix}/more`, morePhrase(t, prefix, total - read));
        cut[prefix] = total - read;
      }
    }
  }
  const out = [];
  for (const [k, x] of w) if (norm(got.get(k)) !== norm(x)) out.push(`${format} ${k}: ${JSON.stringify(got.get(k))} ≠ ${JSON.stringify(x)}`);
  for (const k of got.keys()) if (!w.has(k)) out.push(`${format} ${k}: not on the page (${JSON.stringify(got.get(k))})`);
  return { out, checked: w.size, cut };
}

/** One page of `paper`, no text under 8 pt, every text on the page, the STIX Two faces embedded (only Symbol and the
 *  callouts' Courier standard, as every figure), one embedded figure. */
function pdfProps(pdf, paper) {
  const p = [];
  const [w, h] = PAPER_PT[paper];
  if (pdf.pages !== 1) p.push(`${pdf.pages} pages`);
  if (Math.abs(pdf.w - w) > 0.01 || Math.abs(pdf.h - h) > 0.01) p.push(`page ${pdf.w} × ${pdf.h} pt`);
  const small = pdf.items.filter((it) => it.size < 7.995);
  if (small.length) p.push(`${small.length} texts under 8 pt (${JSON.stringify(small[0].str)} ${small[0].size.toFixed(2)})`);
  // The page's own text on the page (the figure clips its own to its rectangle).
  const off = reportPageItems(pdf).filter((it) => it.x < -0.5 || it.x + it.width > w + 0.5 || it.y < 0 || it.y > h);
  if (off.length) p.push(`${off.length} texts off the page`);
  const stix = pdf.fonts.filter((f) => /STIXTwo/.test(f.name));
  if (!stix.length || !stix.every((f) => f.embedded)) p.push('STIX Two not embedded');
  const other = pdf.fonts.filter((f) => !/STIXTwo/.test(f.name) && !/^(Courier|Symbol)/.test(f.name.replace(/^[A-Z]{6}\+/, '')));
  if (other.length) p.push(`other fonts ${other.map((f) => f.name).join(', ')}`);
  if (pdf.forms.length !== 1) p.push(`${pdf.forms.length} embedded figures`);
  return p;
}

/** The HTML holds nothing that fetches or runs: the CSP meta, no script, no event handler, no URL attribute but a
 *  data URL or a fragment, one inline SVG. */
function htmlProps(html) {
  const p = [];
  if (!html.includes(`<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP.replace(/'/g, '&apos;')}">`)) p.push('no CSP meta');
  if (/<script/i.test(html)) p.push('a script element');
  if (/<(iframe|object|embed|link|base|form|img|audio|video)\b/i.test(html)) p.push('an element that loads');
  // Every tag's attributes by name (text cannot hold a raw `<`, and an escaped value no raw `"`).
  const attrs = (html.match(/<[a-zA-Z][^>]*>/g) ?? []).flatMap((g) => [...g.matchAll(/\s([^\s"'>\/=]+)(?:\s*=\s*"([^"]*)")?/g)].map((m) => ({ name: m[1].toLowerCase(), value: m[2] ?? '' })));
  if (attrs.some((a) => a.name.startsWith('on'))) p.push('an event handler');
  const urls = attrs.filter((a) => /^(src|href|xlink:href|action|poster|srcset)$/.test(a.name) && !/^(data:|#)/.test(a.value)).map((a) => a.value);
  if (urls.length) p.push(`URL attributes ${urls.slice(0, 3).join(', ')}`);
  if ((html.match(/<svg\b/g) ?? []).length < 1) p.push('no inline SVG');
  return p;
}

/** The report of `r` in `lang` as PDF (on `paper`) and HTML, made as the dialog will: the Default figure setup, the look 'auto'. */
async function reportFiles(r, t, lang, paper = 'a4') {
  const model = M.resultsModel(r, VIEW, t, AT, lang);
  const fig = { result: r, view: { ...FIG_VIEW }, words: t, theme: 'auto', setup: PRE.defaultSetup() };
  const t0 = performance.now();
  const pdf = await FE.runSliced(RP.reportPdfSteps(model, t, fig, paper));
  const t1 = performance.now();
  const html = await FE.runSliced(RH.reportHtmlSteps(model, t, fig, paper));
  return { pdf, html, ms: { pdf: t1 - t0, html: performance.now() - t1 } };
}

/** Both reports of `r` read back and compared; the PDF's page, sizes and fonts; the HTML's safety. */
async function reportCheck(r, t, lang, paper = 'a4') {
  const f = await reportFiles(r, t, lang, paper);
  const read = await readPdf(f.pdf.bytes);
  const want = expectedReport(r, t);
  const a = diffReport('PDF', want, readReportPdf(read).shown, t, true);
  const b = diffReport('HTML', want, readReportHtml(f.html).shown, t, false);
  const problems = [...pdfProps(read, paper), ...htmlProps(f.html), ...a.out, ...b.out];
  const lay = f.pdf.layout.cut;
  for (const k of ['harm', 'spur', 'check']) {
    const n = (a.cut[k] ?? 0);
    const layN = k === 'harm' ? lay.harmonics : k === 'spur' ? lay.spurs : lay.checks;
    if (n !== layN) problems.push(`PDF ${k}: ${n} rows cut as read, the layout says ${layN}`);
  }
  return { ...f, read, problems, checked: a.checked + b.checked, cut: a.cut };
}

const cutText = (c) => Object.entries(c).map(([k, n]) => `${n} ${k}`).join(', ');

export async function runReportChecks() {
  rmSync(OUT, { recursive: true, force: true });
  const { en, nb } = await dictionaries();
  const list = FIXTURES.filter((d) => ALL || d.tier !== 'slow').map((d) => d.name);
  const results = new Map();
  const get = (name) => {
    if (!results.has(name)) results.set(name, analyse(fixture(name)));
    return results.get(name);
  };
  const texDirs = [];
  for (let i = 0; i < list.length; i++) {
    const name = list[i];
    const next = list[(i + 1) % list.length];
    const tex = {};
    for (const [lang, dict] of [['en', en], ['nb', nb]]) {
      await guard('A-EXPORT', `${name} ${lang}`, () => {
        const missing = new Set();
        const t = wordsOf(dict, missing);
        const r = get(name);
        const { files, problems, checked } = exportCheck(r, [r, get(next)], t, lang);
        if (missing.size) problems.unshift(`no words for ${[...missing].join(', ')}`);
        tex[lang] = files.LaTeX;
        tex[`cmp-${lang}`] = files['Compare LaTeX'];
        row({ budget: 'A-EXPORT', fixture: `${name} ${lang}`, value: checked - problems.length, truth: checked, ok: problems.length === 0, detail: problems.length ? `${problems.length} differ: ${problems.slice(0, 4).join('; ')}${problems.length > 4 ? '…' : ''}` : `every shown string read back as shown from CSV, JSON, LaTeX, Markdown and Compare CSV/LaTeX (with ${next}); raw values exact` });
      });
    }
    // E2b: both reports read back (A-EXPORT, with the page, size and font checks of every PDF); the 2^20-point
    // fixture's times are B-REPORT (Node, warm: every earlier fixture's report was made first).
    for (const [lang, dict] of [['en', en], ['nb', nb]]) {
      await guard('A-EXPORT', `${name} ${lang} report`, async () => {
        const missing = new Set();
        const t = wordsOf(dict, missing);
        const c = await reportCheck(get(name), t, lang);
        if (missing.size) c.problems.unshift(`no words for ${[...missing].join(', ')}`);
        if (lang === 'en' && name === 'noise-white-1M') {
          const ms = Math.max(c.ms.pdf, c.ms.html);
          row({ budget: 'B-REPORT', fixture: '2^20 report (Node)', value: Math.round(ms), truth: 1000, ok: ms <= 1000, detail: `PDF ${c.ms.pdf.toFixed(0)} ms (${(c.pdf.bytes.length / 1024).toFixed(0)} kB), HTML ${c.ms.html.toFixed(0)} ms (${(c.html.length / 1024).toFixed(0)} kB) from the result; each ≤ 1000 ms` });
        }
        const n = c.problems.length;
        row({ budget: 'A-EXPORT', fixture: `${name} ${lang} report`, value: c.checked - n, truth: c.checked, ok: n === 0, detail: n ? `${n} differ: ${c.problems.slice(0, 4).join('; ')}${n > 4 ? '…' : ''}` : `every shown string read back as shown from the PDF (pdf.js, one A4 page, ≥ 8 pt, STIX Two embedded${Object.keys(c.cut).length ? `; cut with the pointer: ${cutText(c.cut)}` : ''}) and the HTML's cells` });
      });
    }
    // The big records are analysed once; the next fixture's result is kept for its own row.
    if (i > 0) { results.delete(list[i - 1]); forget?.(list[i - 1]); }
    if (tex.en && tex.nb) {
      const dir = join(OUT, name.replace(/[^a-z0-9+_-]/gi, '_'));
      mkdirSync(dir, { recursive: true });
      for (const [k, v] of Object.entries(tex)) writeFileSync(join(dir, `${k}.tex`), v);
      texDirs.push({ name, dir });
    }
  }

  // A hostile dataset name, read back whole from every format.
  await guard('A-EXPORT', 'hostile name', () => {
    const name = '=HYPERLINK("x")<b>&\\%$#^_{}~|*`[a](b) µΩ f₁ 10⁻³ 65 536';
    const base = get(list[0]);
    const r = { ...base, datasetName: name, signalLabel: name };
    const missing = new Set();
    const t = wordsOf(en, missing);
    const { files, problems } = exportCheck(r, [r, base], t, 'en');
    const lines = files.CSV.split('\n');
    if (lines.some((l) => /(^|,)"?[=+\-@]HYPERLINK/.test(l))) problems.push('a CSV cell starts a formula');
    if (/<b>/.test(files.Markdown)) problems.push('Markdown keeps raw HTML');
    const dir = join(OUT, 'hostile');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'en.tex'), files.LaTeX);
    writeFileSync(join(dir, 'cmp-en.tex'), files['Compare LaTeX']);
    texDirs.push({ name: 'hostile name', dir });
    row({ budget: 'A-EXPORT', fixture: 'hostile name', value: problems.length, truth: 0, ok: problems.length === 0, detail: problems.join('; ') || 'the name read back whole from every format; no formula cell, no raw HTML' });
  });

  // REPORT-PAGE: A4 and Letter on two fixtures, both languages read back as above.
  for (const name of ['tone-harm', 'two-tone']) {
    for (const paper of ['a4', 'letter']) {
      await guard('REPORT-PAGE', `${name} ${paper}`, async () => {
        const missing = new Set();
        const c = await reportCheck(get(name), wordsOf(en, missing), 'en', paper);
        const sizes = c.read.items.map((it) => it.size);
        const n = c.problems.length;
        row({ budget: 'REPORT-PAGE', fixture: `${name} ${paper}`, value: c.read.pages, truth: 1, ok: n === 0, detail: n ? c.problems.slice(0, 4).join('; ') : `one page ${c.read.w} × ${c.read.h} pt, text ${Math.min(...sizes).toFixed(2)}–${Math.max(...sizes).toFixed(1)} pt, ${c.read.fonts.filter((f) => f.embedded).length} faces embedded (${c.read.fonts.filter((f) => !f.embedded).map((f) => f.name).join(', ') || 'none'} standard), figure ${(c.pdf.layout.figure.w).toFixed(0)} × ${(c.pdf.layout.figure.h).toFixed(0)} pt${Object.keys(c.cut).length ? `, cut: ${cutText(c.cut)}` : ''}; every string read back` });
      });
    }
  }

  // REPORT-FIT: the two-tone fixture at H = 10 (108 products of orders 2–10) fits or is cut with the pointer line.
  await guard('REPORT-FIT', 'two-tone H=10', async () => {
    const r = get('two-tone');
    const missing = new Set();
    const t = wordsOf(en, missing);
    const c = await reportCheck(r, t, 'en');
    const n = r.harmonics.length;
    const cut = c.pdf.layout.cut.harmonics;
    const read = readReportPdf(c.read).shown;
    const pointer = read.get('harm/more');
    const ok = r.conditions.harmonics === 10 && c.problems.length === 0 && (cut === 0 ? !pointer : pointer === morePhrase(t, 'harm', cut));
    row({ budget: 'REPORT-FIT', fixture: 'two-tone H=10', value: n - cut, truth: n, ok, detail: ok ? `H = ${r.conditions.harmonics}: ${n} products, ${n - cut} on the page${cut ? `, then "${pointer}"` : ''}; figure ${c.pdf.layout.figure.h.toFixed(0)} pt high (the least is ${(0.35 * c.pdf.layout.figure.w).toFixed(0)})` : `H = ${r.conditions.harmonics}, cut ${cut}, pointer ${JSON.stringify(pointer)}; ${c.problems.slice(0, 3).join('; ')}` });
  });

  // SEC report: a hostile dataset name and signal in both reports: escaped in the HTML (no element, attribute or script
  // from it), read back whole from the HTML and, normalised as above, from the PDF.
  await guard('SEC', 'report', async () => {
    const name = '=HYPERLINK("x")<b>&\%$#^_{}~|*`[a](b) µΩ f₁ 10⁻³ 65 536 </script><script>alert(1)</script> "><img src=x onerror=alert(1)>';
    const base = get(list[0]);
    const r = { ...base, datasetName: name, signalLabel: name };
    const missing = new Set();
    const c = await reportCheck(r, wordsOf(en, missing), 'en');
    const html = readReportHtml(c.html).shown;
    const pdf = readReportPdf(c.read).shown;
    const p = [...c.problems];
    if (html.get('dataset') !== name) p.push(`HTML name ${JSON.stringify(html.get('dataset'))}`);
    if (pdfPlain(pdf.get('dataset')) !== pdfPlain(name)) p.push(`PDF name ${JSON.stringify(pdf.get('dataset'))}`);
    if (/<b>|<img|<\/script>/i.test(c.html)) p.push('raw markup from the name in the HTML');
    row({ budget: 'SEC', fixture: 'report', value: p.length, truth: 0, ok: p.length === 0, detail: p.length ? p.slice(0, 4).join('; ') : 'the hostile name read back whole from both reports; the HTML has the CSP meta, no script, no element, handler or URL from it' });
  });

  // Each fixture's LaTeX compiles.
  const tex = findPdflatex();
  if (!tex) {
    row({ budget: 'EXP-TEX', fixture: 'results LaTeX compiles', status: 'SKIP', detail: 'no pdflatex found (set FFT_PDFLATEX)' });
    return;
  }
  await pool(texDirs, Math.max(1, Math.min(8, cpus().length >> 1)), async ({ name, dir }) => {
    const parts = readdirSync(dir).filter((f) => f.endsWith('.tex') && f !== 'doc.tex').sort();
    writeFileSync(join(dir, 'doc.tex'), ['\\documentclass{article}', '\\usepackage{booktabs}', '\\begin{document}', ...parts.flatMap((p) => [`\\input{${p}}`, '\\clearpage']), '\\end{document}', ''].join('\n'));
    const r = await run(tex.cmd, ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'doc.tex'], dir, process.env, 120_000);
    const log = existsSync(join(dir, 'doc.log')) ? readFileSync(join(dir, 'doc.log'), 'latin1') : r.out;
    const err = /^! .*$/m.exec(log)?.[0];
    const missingChars = (log.match(/Missing character: There is no .*$/gm) ?? []).length;
    const ok = r.status === 0 && existsSync(join(dir, 'doc.pdf')) && !err && missingChars === 0;
    row({ budget: 'EXP-TEX', fixture: `results ${name}`, value: parts.length, ok, detail: ok ? `files compile (${parts.join(', ')})` : `exit ${r.status}: ${err ?? (missingChars ? `${missingChars} missing characters` : r.out.trim().split('\n').slice(-2).join(' | '))}` });
  });
}
