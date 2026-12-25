/**
 * L9a, E6: what the Export tab's Data and documents (export/DataRows.tsx through saving.ts) and File ▾'s session items
 * (FileSession.tsx) do, loaded with `await import` on the first use (so the page's first load carries none of the
 * table writers or the session checks). Tables come from lib/inl/export/tables.ts, the session and the link from
 * lib/inl/export/session.ts. Every file is offered as a download under a name made safe by `safeFileName`; the
 * report's wait is shown in the page's wait list (inlWaits, kind `export`). E6: the figures are the tab's (Outputs.tsx). L11c: an ADC test's Codes
 * and code histogram (lib/inl/export/adcTables.ts), its typed test in the settings link, its summary in the report.
 */
import '../../lib/ui/i18nRegister/inlLater';
// P6c-1: the looks' drawing (out of the first load) is there before any figure or the report is drawn.
import '../../lib/inl/plot/restyle';
import { triggerDownload } from '../../lib/plotter/exportBasics';
import { inlWaits } from '../../lib/inl/waits';
import { codeRows, codesText, levelsOverTimeText, pairColumn, runsText, safeFileName, visitColumn, visitsText, type Delimiter, type LevelColumn, type LogTables, type PairTables } from '../../lib/inl/export/tables';
import { linkHash, sessionText, type SessionView } from '../../lib/inl/export/session';
import { sessionPlots } from './plotLooks';
import { CHART_SWITCHES, chartsNow } from './chartView';
import { logName, shownPair } from './LogsPanel';
import { acceptedPairs } from './logLook';
import { laneMetas } from './overviewLanes';
import type { ResultSource } from './resultSources';
import { limitsOf, unitOf } from './stageEdit';
import type { InlSession } from './useInlSession';
import { adcScriptInput, reportInput, scriptInput } from './reportInput';
import { scriptText } from '../../lib/inl/export/script';
import { driftCsvText } from '../../lib/inl/export/driftCsv';
import { unitHead } from '../../lib/inl/unitWords';
import type { TFunc } from '../../lib/ui/i18n';
import { tableAssumed } from './assumedWords';
import { adcCodesText, adcExtraOf, adcHistText, adcResultsText, adcRows, adcStepsText } from '../../lib/inl/export/adcTables';
import { adcResultRows } from './adcSetWords';
import { inputUnitOf } from './adcTiles';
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
  const out: LogTables[] = [];
  for (const la of x.result?.logs ?? []) {
    const steps = la.steps.value;
    const levels = la.levels.value;
    if (!steps || !levels || (only && !only.logs.includes(la.log))) continue;
    const m = metas.find((q) => q.id === la.log);
    const time = x.logs?.logs.find((q) => q.id === la.log)?.time;
    out.push({
      name: m?.name ?? la.name, steps, levels, lin: la.linearity.value?.linearity ?? null, timed: m?.timed ?? false,
      clock: m?.clock ?? null, firstMs: m?.first ?? 0, clockOf: m?.onto ? metas.find((q) => q.id === m.onto)?.name ?? null : null, ...(time ? { time } : {}),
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
  // K15 (BL264): the INL and DNL in the charts' unit (V in volts).
  const rows = codeRows(src.table, src.spread, st.interval, limitsOf(st), unitOf(st));
  return save(unitHead(src.unit, codesText(rows, src.table.ideal ? (tableAssumed(src.table) ? 'assumed' : true) : false, st.interval, d, unitOf(st), limitsOf(st).check, src.table.fullScaleFrom === 'measured')), `${src.name}_codes`, d === ',' ? 'csv' : 'tsv');
}

/** L11c: an ADC log's Codes (transition levels, DNL, INL, state; samples and ideal counts of a histogram test). */
export function saveAdcCodes(a: AdcShown, d: Delimiter): string {
  return save(adcCodesText(adcRows(a.result, a.k, a.limits, a.line, inputUnitOf(a)), a.unit, !!a.result?.histogram, a.k, d, adcExtraOf(a.result, inputUnitOf(a), a.limits)), `${a.name}_adc_codes`, d === ',' ? 'csv' : 'tsv');
}

/** L11c: an ADC histogram test's code histogram (samples and ideal count per code). */
export function saveAdcHist(a: AdcShown, d: Delimiter): string {
  return save(adcHistText(adcRows(a.result, a.k), d), `${a.name}_code_histogram`, d === ',' ? 'csv' : 'tsv');
}

/** K23: an ADC test's results as the page shows them, its typed settings and its notes, with the numbers in full. */
export function saveAdcResults(a: AdcShown, t: TFunc, d: Delimiter): string {
  return save(adcResultsText(adcResultRows(t, a), d), `${a.name}_adc_results`, d === ',' ? 'csv' : 'tsv');
}

/** K23 (BL407): a stepped ADC test's readings per input step and code. */
export function saveAdcSteps(a: AdcShown, d: Delimiter): string {
  return save(adcStepsText(a.result!, a.unit, d), `${a.name}_adc_steps`, d === ',' ? 'csv' : 'tsv');
}

/** K23 (BL407): the Python/numpy script that recomputes an ADC test from its CSV (the histogram's or the steps'). */
export async function saveAdcScript(a: AdcShown): Promise<string> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  const m: typeof import('../../lib/inl/export/adcScript') = await import('../../lib/inl/export/adcScript');
  const name = safeFileName(`${a.name}_adc_test`, 'py');
  triggerDownload(new Blob([m.adcScriptText(adcScriptInput(a))], { type: MIME.py }), name, MIME.py);
  return name;
}

/** K18 (BL280): the shown pair's paired visits, when the file holds both of its logs (the script's matched differential). */
export function pairTables(x: InlSession, only?: LogPick): PairTables[] {
  // K24c (BL251): each accepted pair's.
  return acceptedPairs(x).flatMap((q): PairTables[] => {
    const sp = shownPair(x, q.id);
    const pr = sp?.pa.pair.value;
    const pLevels = sp ? x.result?.logs.find((a) => a.log === sp.p.id)?.levels.value : undefined;
    if (!sp || !pr || !pLevels || (only && !(only.logs.includes(sp.p.id) && only.logs.includes(sp.n.id)))) return [];
    const timed = laneMetas(x).find((m) => m.id === sp.p.id)?.timed ?? false;
    return [{ name: `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`, pairs: pr.pairs, pLevels, timed, unit: sp.pa.linearity.value?.linearity.matched?.unit }];
  });
}

export function saveVisits(x: InlSession, only?: LogPick): string {
  return save(visitsText(logTables(x, only), ',', pairTables(x, only)), `${only?.stem ?? baseName(x)}_visits`, 'csv');
}

export function saveRuns(x: InlSession, only?: LogPick): string {
  return save(runsText(logTables(x, only), ','), `${only?.stem ?? baseName(x)}_runs`, 'csv');
}

/** The levels over time: every log on the reference clock, and the shown pair's P − N. */
export function levelsCsv(x: InlSession, sources: readonly ResultSource[], only?: LogPick): { text: string; rows: number } {
  const logs = logTables(x, only);
  const cols: LevelColumn[] = logs.map(visitColumn);
  for (const src of sources) {
    const pairs = src.pnLogs && shownPair(x, src.id)?.pa.pair.value?.pairs;
    if (pairs && (!only || src.pnLogs!.every((id) => only.logs.includes(id)))) cols.push(pairColumn(src.name, pairs, src.unit));
  }
  return levelsOverTimeText(cols, logs.length > 0 && logs.every((g) => g.timed));
}

/** K25a (BL298): a source's drift model, o(t) and g(t) with their u, on its log's clock (P's for the pair). */
export function saveDrift(x: InlSession, src: ResultSource): string {
  if (!src.drift) throw new Error('no drift model');
  const timed = laneMetas(x).find((m) => m.id === src.log)?.timed ?? false;
  return save(driftCsvText(src.drift, timed).text, `${src.name}_drift_model`, 'csv');
}

export function saveLevels(x: InlSession, sources: readonly ResultSource[], only?: LogPick): string {
  return save(levelsCsv(x, sources, only).text, `${only?.stem ?? baseName(x)}_levels_over_time`, 'csv');
}

/** The session file: settings, hand edits, file and log names, the view; never data. */
export function saveSession(x: InlSession, view: SessionView): string {
  const parts = x.logs?.parts ?? [];
  const text = sessionText({
    saved: new Date().toISOString(),
    files: [...new Map(parts.map((p) => [p.fileName, { name: p.fileName, bytes: p.bytes, ...(p.sha256 ? { sha256: p.sha256 } : {}) }])).values()],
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

/** The settings link of the page's stage settings (null when over 4 kB); K12 (BL277) with `logs`, each opened log's
 *  range, left-out stretches and visit edits too (by a hash of its id). */
export function settingsLink(x: InlSession, logs = false): string | null {
  const e = x.edit;
  const choices = logs ? Object.fromEntries((x.logs?.logs ?? []).map((l) => [l.id, { selection: e.selections[l.id], visits: e.visitEdits[l.id] }])) : undefined;
  // K26a (BL889): the chart's switches that are on.
  const cv = chartsNow();
  const view = cv ? CHART_SWITCHES.filter((k) => cv[k]) : [];
  const hash = linkHash({ stages: e.stages, flagsIn: e.flagsIn, adc: e.adc, times: e.times, own: e.own, looks: e.plots?.looks, ...(choices ? { logs: choices } : {}), ...(view.length ? { view } : {}) });
  return hash ? `${location.origin}${location.pathname}${hash}` : null;
}

/** L9b: the one-page report (A4) as PDF or self-contained HTML, with its wait shown; K17 (BL278): `long` adds the
 *  longer report's pages (reportMore.ts, loaded only then). */
export async function saveReport(x: InlSession, sources: readonly ResultSource[], adc: readonly AdcShown[], format: 'pdf' | 'html', t: TFunc, lang: string, stem?: string, long = false): Promise<string> {
  const name = safeFileName(`${stem ?? baseName(x)}_report${long ? '_long' : ''}`, format);
  const w = inlWaits.begin({ kind: 'export', name });
  try {
    // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
    const m: typeof import('../../lib/inl/export/report') = await import('../../lib/inl/export/report');
    const input = reportInput(x, sources, logTables(x), t, lang, adc);
    if (long) {
      // @ts-expect-error -- as above.
      const more: typeof import('./reportMore') = await import('./reportMore');
      input.more = more.reportMore(x, sources, adc, t);
      input.pageOf = (n, of) => t('inl.rep2.pageOf', { n, of });
    }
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
