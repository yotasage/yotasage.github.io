/**
 * L9a: what the Export menu and the charts' export buttons do, loaded with `await import` on the first use (so the
 * page's first load carries none of the table writers, the session checks or the figure writers). Tables come from
 * lib/inl/export/tables.ts, figures from lib/inl/export/figures.ts (itself loaded on the first figure), the session
 * and the link from lib/inl/export/session.ts. Every file is offered as a download under a name made safe by
 * `safeFileName`; a figure's wait is shown in the page's wait list (inlWaits, kind `export`). L11c: an ADC test's Codes
 * and code histogram (lib/inl/export/adcTables.ts), its typed test in the settings link, its summary in the report.
 */
import '../../lib/ui/i18nRegister/inlLater';
// P6c-1: the looks' drawing (out of the first load) is there before any figure or the report is drawn.
import '../../lib/inl/plot/restyle';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import { inlWaits } from '../../lib/inl/waits';
import { codeRows, codesText, levelsOverTimeText, pairColumn, runsText, safeFileName, visitColumn, visitsText, type Delimiter, type LevelColumn, type LogTables } from '../../lib/inl/export/tables';
import { linkHash, sessionText, type SessionView } from '../../lib/inl/export/session';
import { sessionPlots } from './plotLooks';
import { anyNotes } from './plotNotes';
import { NOTES } from './notesPart';
import type { FigureFormat } from '../../lib/inl/export/figures';
import { figureOf, type FigureSlot } from './figureRegistry';
import { logName, shownPair } from './LogsPanel';
import { laneMetas } from './overviewLanes';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import { limitsOf } from './stageEdit';
import type { InlSession } from './useInlSession';
import { reportInput, scriptInput } from './reportInput';
import { scriptText } from '../../lib/inl/export/script';
import type { TFunc } from '../../lib/ui/i18n';
import { tableAssumed } from './assumedWords';
import { adcCodesText, adcHistText, adcRows } from '../../lib/inl/export/adcTables';
import type { AdcShown } from './adcView';
import { headOf } from './headState';
import { sessionWorkspace } from './useTheoryTab';
import { sessionExport } from './ExportTab';

/** The stem of the files: the logs' shown names joined. */
export function baseName(x: InlSession): string {
  const logs = x.logs?.logs ?? [];
  return logs.length ? logs.map((l) => logName(x.edit, l)).join('_') : 'inl';
}

/** E5c: the Export tab's data rows pick their own source: these logs only, the files named by `stem`. */
export interface LogPick {
  logs: readonly string[];
  stem: string;
}

/** Every analysed log's visits, levels and clock (N of the shown pair carries its clock onto P's); E5c: `only` some. */
export function logTables(x: InlSession, only?: LogPick): LogTables[] {
  const metas = laneMetas(x);
  const pName = x.pairKey ? metas.find((m) => m.id === x.pairKey!.split('|')[0])?.name ?? null : null;
  const out: LogTables[] = [];
  for (const la of x.result?.logs ?? []) {
    const steps = la.steps.value;
    const levels = la.levels.value;
    if (!steps || !levels || (only && !only.logs.includes(la.log))) continue;
    const m = metas.find((q) => q.id === la.log);
    out.push({
      name: m?.name ?? la.name, steps, levels, lin: la.linearity.value?.linearity ?? null, timed: m?.timed ?? false,
      clock: m?.clock ?? null, firstMs: m?.first ?? 0, clockOf: m?.clock ? pName : null,
    });
  }
  return out;
}

const MIME: Record<string, string> = { html: 'text/html;charset=utf-8', py: 'text/x-python;charset=utf-8', csv: 'text/csv;charset=utf-8', tsv: 'text/tab-separated-values;charset=utf-8', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', pdf: 'application/pdf' };
const BOM = '﻿';

function save(text: string | Blob, stem: string, ext: string): string {
  const name = safeFileName(stem, ext);
  triggerDownload(typeof text === 'string' ? BOM + text : text, name, MIME[ext.split('.').pop()!] ?? 'application/octet-stream');
  return name;
}

export function saveCodes(x: InlSession, src: ResultSource, d: Delimiter): string {
  const st = x.edit.stages;
  const rows = codeRows(src.table, src.spread, st.interval, limitsOf(st));
  return save(codesText(rows, src.table.ideal ? (tableAssumed(src.table) ? 'assumed' : true) : false, st.interval, d), `${src.name}_codes`, d === ',' ? 'csv' : 'tsv');
}

/** L11c: an ADC log's Codes (transition levels, DNL, INL, state; samples and ideal counts of a histogram test). */
export function saveAdcCodes(a: AdcShown, d: Delimiter): string {
  return save(adcCodesText(adcRows(a.result, a.k), a.unit, !!a.result?.histogram, a.k, d), `${a.name}_adc_codes`, d === ',' ? 'csv' : 'tsv');
}

/** L11c: an ADC histogram test's code histogram (samples and ideal count per code). */
export function saveAdcHist(a: AdcShown, d: Delimiter): string {
  return save(adcHistText(adcRows(a.result, a.k), d), `${a.name}_code_histogram`, d === ',' ? 'csv' : 'tsv');
}

export function saveVisits(x: InlSession, only?: LogPick): string {
  return save(visitsText(logTables(x, only), ','), `${only?.stem ?? baseName(x)}_visits`, 'csv');
}

export function saveRuns(x: InlSession, only?: LogPick): string {
  return save(runsText(logTables(x, only), ','), `${only?.stem ?? baseName(x)}_runs`, 'csv');
}

/** The levels over time: every log on the reference clock, and the shown pair's P − N. */
export function levelsCsv(x: InlSession, sources: readonly ResultSource[], only?: LogPick): { text: string; rows: number } {
  const logs = logTables(x, only);
  const cols: LevelColumn[] = logs.map(visitColumn);
  const sp = x.candidate ? null : shownPair(x);
  const pairs = sp?.pa.pair.value?.pairs;
  const pairSrc = sources.find((q) => q.id === PAIR_SOURCE);
  if (sp && pairs && pairSrc && (!only || !!x.pairKey?.split('|').every((id) => only.logs.includes(id)))) cols.push(pairColumn(pairSrc.name, pairs));
  return levelsOverTimeText(cols, logs.length > 0 && logs.every((g) => g.timed));
}

export function saveLevels(x: InlSession, sources: readonly ResultSource[], only?: LogPick): string {
  return save(levelsCsv(x, sources, only).text, `${only?.stem ?? baseName(x)}_levels_over_time`, 'csv');
}

/** A figure of the page as PNG, SVG or PDF, with its wait shown. */
export async function saveFigure(slot: FigureSlot, format: FigureFormat): Promise<string> {
  const f = figureOf(slot);
  if (!f) throw new Error('the chart is not shown');
  const name = safeFileName(f.name, format);
  const w = inlWaits.begin({ kind: 'export', name });
  try {
    // P2 (D56): the notes' code before the figure draws its notes (the part `notes`, mostly fetched already).
    if (anyNotes()) await NOTES.load();
    // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
    const m: typeof import('../../lib/inl/export/figures') = await import('../../lib/inl/export/figures');
    const blob = await m.figureBlob(f, format, f.name);
    triggerDownload(blob, name, MIME[format]);
    return name;
  } finally {
    w.end();
  }
}

/** The session file: settings, hand edits, file and log names, the view; never data. */
export function saveSession(x: InlSession, view: SessionView): string {
  const parts = x.logs?.parts ?? [];
  const text = sessionText({
    saved: new Date().toISOString(),
    files: [...new Map(parts.map((p) => [p.fileName, { name: p.fileName, bytes: p.bytes }])).values()],
    logs: (x.logs?.logs ?? []).map((l) => ({ id: l.id, name: l.name, parts: [...l.parts] })),
    edit: x.edit,
    view,
    plots: sessionPlots(x.edit),
    headline: headOf(x.edit.head),
    // P3 (D49): the Theory tab, while it shows (the Export menu is on the analyser, so in practice never).
    ...sessionWorkspace(),
    // E5b (D82): the Export tab's doc.
    export: sessionExport(),
  });
  return save(text, `${baseName(x)}.inl`, 'json');
}

/** The settings link of the page's stage settings (null when over 4 kB). */
export function settingsLink(x: InlSession): string | null {
  const hash = linkHash({ stages: x.edit.stages, flagsIn: x.edit.flagsIn, adc: x.edit.adc, looks: x.edit.plots?.looks });
  return hash ? `${location.origin}${location.pathname}${hash}` : null;
}

/** L9b: the one-page report (A4) as PDF or self-contained HTML, with its wait shown. */
export async function saveReport(x: InlSession, sources: readonly ResultSource[], adc: readonly AdcShown[], format: 'pdf' | 'html', t: TFunc, lang: string, stem?: string): Promise<string> {
  const name = safeFileName(`${stem ?? baseName(x)}_report`, format);
  const w = inlWaits.begin({ kind: 'export', name });
  try {
    // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
    const m: typeof import('../../lib/inl/export/report') = await import('../../lib/inl/export/report');
    const input = reportInput(x, sources, logTables(x), t, lang, adc);
    const blob = format === 'pdf'
      ? new Blob([(await m.reportPdf(input)) as Uint8Array<ArrayBuffer>], { type: MIME.pdf })
      : new Blob([await m.reportHtml(input)], { type: MIME.html });
    triggerDownload(blob, name, MIME[format]);
    return name;
  } finally {
    w.end();
  }
}

/** L9b (F31): the Python/numpy script that recomputes the Codes table from the visit CSV. */
export function saveScript(x: InlSession, only?: LogPick): string {
  const stem = only?.stem ?? baseName(x);
  const name = safeFileName(`${stem}_inl_from_visits`, 'py');
  triggerDownload(new Blob([scriptText(scriptInput(x, stem, only?.logs))], { type: MIME.py }), name, MIME.py);
  return name;
}
