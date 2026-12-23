/**
 * L9b: what the one-page report and the Python script are made of, from the page's state (loaded with exportRun.ts on
 * the first export): the files with their readings, clock times and SHA-256 (from the core, PartInfo.sha256), the pair
 * and its clock, the settings that differ from automatic, each source's summary tiles (the tiles' own text,
 * ResultTiles' `summaryTiles`), its INL and DNL charts (the chart builders with the print look), what the bars cover
 * (D23) and the method. lib/inl/export/report.ts lays it out; lib/inl/export/script.ts writes the script. L11c: the
 * ADC tests from adcReport.ts.
 */
import { inUnitOf, unitT } from '../../lib/inl/unitWords';
import { auxUnitText } from './export/inputs/drift';
import { resultsList, type ResultsKind } from '../../lib/inl/chart/results';
import { resultsInput, resultsParts, type ResultsOptions, type ResultsPartsOptions } from './export/inputs/results';
import type { ReportInput, ReportSource } from '../../lib/inl/export/report';
import type { AdcScriptInput } from '../../lib/inl/export/adcScript';
import type { ScriptInput, ScriptLog } from '../../lib/inl/export/script';
import { clockWords, safeFileName } from '../../lib/inl/export/tables';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlNotes';
import '../../lib/ui/i18nRegister/inlReport';
import { getPageHeadMeta } from '../../lib/ui/pageHeadMeta';
import { bytesText, countText, signed, stampText, timeText, voltText } from './format';
import { missingCodes, missingTile } from './railRows';
import { linksOf } from './links';
import { logName, shownPair } from './LogsPanel';
import { acceptedPairs } from './logLook';
import { reportSources, reportWords } from './reportWords';
import { summaryTiles } from './ResultTiles';
import type { ResultSource } from './resultSources';
import { driftOf, EMPTY_IDEAL, limitsOf, unitOf } from './stageEdit';
import { chartLimits, limitNumberText, limitUnitText } from './limitWords';
import { limitGuides } from '../../lib/inl/limitPath';
import { formOf } from '../../lib/inl/limits';
import { assumedNote } from './assumedWords';
import type { InlSession } from './useInlSession';
import type { LogTables } from '../../lib/inl/export/tables';
import { adcReportSources } from './adcReport';
import { typedLine } from './adcSetWords';
import { inputUnitOf } from './adcTiles';
import { kindTraces, traceNames } from './plotLooks';
import { reportLegend } from './plotLooksMore';
import { EMPTY_PLOTS, type PlotWords } from '../../lib/inl/plot/plotState';
import { noteLayout, noteNumber, notesOf, withNotes } from '../../lib/inl/plot/annotate';
import { chartKey } from '../../lib/inl/plot/view';
import { noteMeasure } from './noteMeasure';
import { resultsSource } from './noteSources';
import { resultsUnit } from './useChartNotes';
import type { AdcShown } from './adcView';

const ROUTE = '/inl-dnl/main';

const isoMinute = (ms: number): string => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
const isoSecond = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/** The settings that differ from automatic, one short phrase each. */
export function changedSettings(x: InlSession): string[] {
  const st = x.edit.stages;
  const out: string[] = [];
  const val = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 80);
  for (const [group, o] of [['steps', st.steps], ['levels', st.levels], ['linearity', st.linearity]] as const) {
    for (const [k, v] of Object.entries(o)) if (v !== undefined) out.push(`${group}.${k} = ${val(v)}`);
  }
  // K24c (BL256): a log's own Steps and Levels settings, in place of the shared ones above.
  for (const l of x.logs?.logs ?? []) {
    for (const [group, o] of Object.entries(x.edit.own?.[l.id] ?? {})) {
      const set = Object.entries(o as object).filter(([, v]) => v !== undefined).map(([k, v]) => `${group}.${k} = ${val(v)}`);
      out.push(`${logName(x.edit, l)}: own ${group} settings (${set.length ? set.join(', ') : 'all automatic'})`);
    }
  }
  // K24c (BL255): the logs with a range of their own.
  const ranged = (x.logs?.logs ?? []).filter((l) => x.edit.selections[l.id]?.own).map((l) => logName(x.edit, l));
  if (ranged.length) out.push(`own time range: ${ranged.join(', ')}`);
  for (const [k, v] of Object.entries(st.ideal)) {
    // K10: N's own values only when one is typed (the tick alone holds an object of nulls).
    if (k === 'n' && v && Object.values(v).every((x) => x === null)) continue;
    if (v !== null && v !== undefined && v !== EMPTY_IDEAL[k as keyof typeof EMPTY_IDEAL]) out.push(`ideal.${k} = ${val(v)}`);
  }
  if (st.interval !== '95') out.push('bars = u');
  // K27a (BL581): the files' own times in the report's file table are as stamped.
  for (const l of x.logs?.logs ?? []) if (l.time) out.push(`${logName(x.edit, l)}: times corrected ${timeText(l.time)} (file times as stamped)`);
  const lim = limitsOf(st);
  // K15 (BL273): each limit in its unit and form, and the check when it is the value alone.
  for (const k of ['inl', 'dnl'] as const) {
    const n = limitNumberText(lim, k);
    const f = formOf(lim, k);
    const rows = f.rows?.length ? `${f.rows.length} ${f.curve ? 'curve points' : 'code ranges'} (${limitUnitText(f.unit)})` : '';
    if (n || rows) out.push(`${k.toUpperCase()} limit ${[n, rows].filter(Boolean).join(', ')}`);
  }
  if (lim.check === 'value') out.push('limits checked on the value alone');
  if (st.unit) out.push(`units = ${st.unit === 'v' ? 'V' : '% FS'}`);
  if (x.edit.flagsIn) out.push('flagged readings kept');
  const typed = Object.keys(x.edit.clocks).length;
  if (typed) out.push(`typed clocks: ${typed}`);
  const visitEdits = Object.values(x.edit.visitEdits).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0);
  if (visitEdits) out.push(`visit edits: ${visitEdits}`);
  if (x.edit.edits.length) out.push(`grouping edits: ${x.edit.edits.length}`);
  return out;
}

function chartsOf(t: TFunc, x: InlSession, src: ResultSource): ReportSource['charts'] {
  const st = x.edit.stages;
  const lim = limitsOf(st);
  // E2a: the plain chart of export/inputs/results.ts (no carry marks, fits or faint comparison), as before.
  // K15: in the charts' unit, the limits as the charts draw them.
  const base: ResultsOptions & ResultsPartsOptions = { interval: st.interval, guides: { half: false, one: false, ...chartLimits(lim, src.table, limitGuides) }, poly: false, beforeAfter: false, plain: true, unit: unitOf(st), ...(st.arch?.wpoly ? { wpoly: true } : {}) };
  const parts = resultsParts(src, base, t);
  if (!parts) return [];
  const { series } = parts;
  // V4b-2 (D37): the looks chosen (hidden traces, colours) with the legend in its automatic place, fitted.
  const looks = x.edit.plots?.looks;
  const names = traceNames(t as PlotWords);
  // V5b: the chart's notes on it, as on screen (in data units, so they sit on the fitted chart where they belong).
  const chart = (kind: ResultsKind, title: string) => ({
    title,
    // BL728: the notes are part of each size the legend is tried at, so it stands clear of them as of the data.
    build: (theme: Parameters<typeof resultsList>[0]['theme'], W: number, H: number, head?: number) => reportLegend((width, height) => {
      const style = { traces: kindTraces(looks, kind) };
      const c = resultsList(resultsInput(src, kind, { ...base, style, names }, t, parts)(theme, width, height));
      const own = kind === 'inl' || kind === 'dnl' ? series.unitLabel ?? 'LSB' : resultsUnit(kind);
      const unit = src.unit && own.endsWith('V') ? `${own}/V` : own;
      const NL = noteLayout(notesOf(x.edit.plots ?? EMPTY_PLOTS, chartKey(kind, src.id)), c.panels, theme, {
        measure: noteMeasure(), source: resultsSource(kind, series, src.colour, style), unit, placeholder: t('inl.ann.placeholder'),
        label: (code, v) => t('inl.ann.markerLabel', { code, value: `${noteNumber(v)} ${unit}` }),
      });
      return { ...c, list: withNotes(c.list, NL) };
    }, theme, W, H, head, looks, kind),
  });
  return [chart('inl', t('inl.rep.inlOf', { name: src.name })), chart('dnl', t('inl.rep.dnlOf', { name: src.name }))];
}

/** The levels stage's missing-code reports of a source (the pair's: both logs'), as the Results rail reads them. */
function reportsOf(x: InlSession, src: ResultSource) {
  const of = (id: string) => x.result?.logs.find((a) => a.log === id)?.levels.value?.missing ?? [];
  return src.pnLogs ? src.pnLogs.flatMap(of) : of(src.log);
}

/** K17 (BL298): a source's drift model, reference and auxiliary fit in one sentence each (none when not used); the
 *  drift model only when its corrected table is the one shown, unless `anyModel` (the longer report's pages). */
export function linkLines(t: TFunc, x: InlSession, src: ResultSource, anyModel = false): string[] {
  const out: string[] = [];
  const name = src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name;
  const d = src.drift;
  if (d && (src.driftShown || anyModel)) {
    out.push(unitT(t, src.unit)('inl.rep2.drift', {
      name, od: d.offsetDegree, gd: d.runTerm ? `${d.gainDegree} ${t('inl.drift.change.with')}` : d.gainDegree, tref: stampText(d.tRefMs),
      o: `${voltText(d.oRangeV[0], 3)} … ${voltText(d.oRangeV[1], 3)}`,
      g: d.gainDegree > 0 ? t('inl.rep2.driftG', { g: `${signed(d.gRangeV[0] * 1e6, 3)} … ${signed(d.gRangeV[1] * 1e6, 3)} µV` }) : '',
      before: voltText(d.tauNoneV, 3), after: voltText(d.tauV, 3), shown: t(src.driftShown ? 'inl.rep2.driftShown' : 'inl.rep2.driftOther'),
    }));
  }
  if (src.pnLogs) return out;
  const la = x.result?.logs.find((a) => a.log === src.log);
  const logs = x.logs?.logs ?? [];
  const nameOf = (id: string) => {
    const l = logs.find((q) => q.id === id);
    return l ? logName(x.edit, l) : id;
  };
  const ref = la?.reference;
  if (ref && src.chip) {
    out.push(t('inl.rep2.reference', {
      name, chip: src.chip, matched: countText(ref.matched), ref: nameOf(ref.log),
      median: voltText(ref.medianV, 5), min: voltText(ref.minV, 4), max: voltText(ref.maxV, 4),
    }));
  }
  const aux = src.aux;
  if (aux && linksOf(x.edit.links, src.log).auxiliary) {
    out.push(unitT(t, src.unit)('inl.rep2.aux', {
      name, aux: nameOf(aux.log), slope: Number.isFinite(aux.slope) ? voltText(aux.slope, 3) : '–', u: Number.isFinite(aux.slopeU) ? voltText(aux.slopeU, 2) : '–', uncovered: String(aux.uncovered), unit: auxUnitText(t, aux.unit),
    }));
  }
  return out;
}

/** Everything the report shows, as text and chart builders. */
export function reportInput(x: InlSession, all: readonly ResultSource[], logs: readonly LogTables[], t: TFunc, lang: string, adc: readonly AdcShown[] = []): ReportInput {
  const st = x.edit.stages;
  const { kept: sources, out } = reportSources(all, adc);
  const meta = getPageHeadMeta(ROUTE);
  const parts = x.logs?.parts ?? [];
  const logList = x.logs?.logs ?? [];
  const logOf = new Map<string, string>();
  for (const l of logList) for (const p of l.parts) logOf.set(p, logName(x.edit, l));
  const files = parts.map((p) => ({
    name: p.fileName, log: logOf.get(p.id) ?? '–', size: bytesText(p.bytes), readings: countText(p.n),
    times: p.startMs !== null && p.endMs !== null ? t('inl.rep.times', { a: isoSecond(p.startMs), b: isoSecond(p.endMs) }) : t('inl.rep.noTimes'),
    sha256: p.sha256,
  }));
  const setup: string[] = [];
  // K24c (BL251): each pair with its own clock.
  const pairs = sources.filter((q) => q.pn);
  for (const { pn, matched } of pairs) {
    setup.push(t('inl.rep.pair', { p: pn![0], n: pn![1], how: t(matched ? 'inl.rep.matched' : 'inl.rep.pooledSep') }));
    const nTables = logs.find((g) => g.clock && g.clockOf === pn![0] && g.name === pn![1]);
    if (nTables) setup.push(t('inl.rep.clock', { log: nTables.name, clock: clockWords(nTables) }));
  }
  if (!pairs.length && logList.length > 1) setup.push(t('inl.rep.noPair'));
  const changed = changedSettings(x);
  // K23: an ADC test's typed settings in the page's words, a line per log.
  const typed = adc.map((a) => typedLine(t, a)).filter((l): l is string => l !== null);
  if (changed.length || !typed.length) setup.push(changed.length ? t('inl.rep.changed', { list: changed.join('; ') }) : t('inl.rep.auto'));
  setup.push(...typed);
  // L13c (D25): an ideal line assumed from the data, with its reason, for each source that uses one.
  for (const src of sources) {
    const note = assumedNote(t, src.lin?.idealUsed ?? (src.pn ? src.pairLin?.diffIdealUsed : null), !!src.pn);
    if (note) setup.push(`${src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name}: ${inUnitOf(src.unit, note)}`);
  }
  // K17 (BL298): the drift model, the reference and the auxiliary fit each source's results rest on.
  for (const src of sources) setup.push(...linkLines(t, x, src));
  for (const src of out) setup.push(t('inl.rep2.notDac', { name: src.name }));
  const repSources: ReportSource[] = sources.map((src) => {
    const tiles = summaryTiles(t, src, st.interval, null, limitsOf(st)).map((q) => ({ k: q.k, label: q.label, value: q.value, sub: q.sub }));
    // K17 (BL418): the Results rail's missing-codes row, before the monotonicity row.
    const m = missingTile(t, missingCodes(src.table.steps, reportsOf(x, src)));
    const at = tiles.findIndex((q) => q.k === 'mono');
    tiles.splice(at < 0 ? tiles.length : at, 0, { k: m.k, label: m.label, value: m.value, sub: m.sub });
    const name = src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name;
    return { name, colour: src.colour, tiles, charts: chartsOf(t, x, src) };
  });
  const lin = sources.find((q) => q.lin)?.lin ?? null;
  const set = lin?.settings;
  const line = sources[0]?.table.chosen?.kind ?? set?.line ?? 'terminal';
  const method = t('inl.rep.method', {
    weights: t(set?.weights === 'visits' ? 'inl.rep.wVisits' : 'inl.rep.wReadings'),
    runs: t(set?.runs === 'all' ? 'inl.rep.runsAll' : Array.isArray(set?.runs) ? 'inl.rep.runsList' : 'inl.rep.runsDominant'),
    combine: t(set?.combine === 'normalised' ? 'inl.rep.combineNorm' : 'inl.rep.combinePooled'),
    line: t(`inl.line.${line}`),
  });
  // K28 (BL722): the texts of the tests the report holds.
  const words = reportWords(t, sources.length || !adc.some((a) => a.result) ? { interval: t(st.interval === '95' ? 'inl.rep.bar95' : 'inl.rep.barU'), method } : null, adc);
  const names = logList.map((l) => logName(x.edit, l)).join(', ');
  return {
    title: t('inl.rep.title', { names }),
    subtitle: t('inl.rep.subtitle', { date: `${isoMinute(Date.now())} UTC`, commit: meta.commitShort || 'unknown' }),
    url: `${typeof location !== 'undefined' ? location.origin : 'https://yotasage.github.io'}${ROUTE}`,
    files, setup, sources: repSources, adc: adcReportSources(t, adc, x.edit.plots?.looks),
    ...words,
    words: {
      files: t('inl.rep.files'), setup: t('inl.rep.setup'), summary: t('inl.rep.summary'), charts: t('inl.rep.charts'), method: t('inl.rep.methodHead'),
      noHash: t('inl.rep.noHash'), log: t('inl.rep.log'), readings: t('inl.rep.readings'), times: t('inl.rep.timesHead'), adc: t('inl.adc.rep.head'),
    },
    lang,
  };
}

/** K23 (BL407): what an ADC log's script needs: its result, the line and bars shown, and the CSV it starts from. */
export function adcScriptInput(a: AdcShown): AdcScriptInput {
  const r = a.result!;
  return {
    name: a.name, unit: inputUnitOf(a), result: r, line: a.line, k: a.k,
    file: safeFileName(`${a.name}_${r.histogram ? 'code_histogram' : 'adc_steps'}`, 'csv'),
    written: new Date().toISOString().slice(0, 19) + 'Z', commit: getPageHeadMeta(ROUTE).commitShort,
    url: `${typeof location !== 'undefined' ? location.origin : 'https://yotasage.github.io'}${ROUTE}`,
  };
}

/** What the script needs: each log's counted runs and the analyser's choices. */
export function scriptInput(x: InlSession, stem: string, only?: readonly string[]): ScriptInput {
  const logs: ScriptLog[] = (x.result?.logs ?? []).flatMap((la) => {
    if (only && !only.includes(la.log)) return [];
    const lin = la.linearity.value?.linearity;
    const log = x.logs?.logs.find((l) => l.id === la.log);
    if (!lin) return [];
    return [{
      name: log ? logName(x.edit, log) : la.name, runs: lin.runs.filter((r) => r.included).map((r) => r.run + 1),
      codeStep: la.levels.value?.settings.codeStep ?? 1, bitModel: lin.settings.bitModel ?? null, ...(lin.unit && { unit: lin.unit }),
    }];
  });
  // K18 (BL280): the shown pair's matched differential, when the script covers both logs (its rows are in the visits CSV).
  const pairs = acceptedPairs(x).flatMap((q) => shownPair(x, q.id) ?? []).map((sp) => ({ sp, pl: sp.pa.linearity.value?.linearity, pairName: `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}` }));
  for (const { sp, pl, pairName } of pairs) if (pl?.matched && (!only || (only.includes(sp.p.id) && only.includes(sp.n.id)))) {
    logs.push({
      name: pairName, runs: pl.matched.runs.filter((r) => r.included).map((r) => r.run + 1),
      codeStep: x.result?.logs.find((a) => a.log === sp.p.id)?.levels.value?.settings.codeStep ?? 1, bitModel: pl.matched.settings.bitModel ?? null,
      pair: { differential: pl.settings.differential }, ...(pl.matched.unit && { unit: pl.matched.unit }),
    });
  }
  const set = (x.result?.logs ?? []).map((la) => la.linearity.value?.linearity?.settings).find(Boolean);
  // K17 (BL298): the drift model, reference and auxiliary log of each log the script covers.
  const all = x.logs?.logs ?? [];
  const nameOf = (id: string) => {
    const l = all.find((q) => q.id === id);
    return l ? logName(x.edit, l) : id;
  };
  const useDrift = driftOf(x.edit.stages).use;
  const links = (x.result?.logs ?? []).flatMap((la) => {
    if (only && !only.includes(la.log)) return [];
    const d = la.linearity.value?.drift ?? null;
    const lk = linksOf(x.edit.links, la.log);
    return [{
      log: nameOf(la.log), drift: d ? { offset: d.offsetDegree, gain: d.gainDegree, shown: useDrift, ...(d.runTerm ? { runChange: true } : {}) } : null,
      reference: lk.reference ? { log: nameOf(lk.reference.log), mode: lk.reference.mode } : null, auxiliary: lk.auxiliary ? nameOf(lk.auxiliary) : null,
    }];
  });
  for (const { sp, pairName } of pairs) {
    const pd = sp.pa.linearity.value?.drift ?? null;
    if (pd && logs.some((l) => l.pair && l.name === pairName)) links.push({ log: pairName, drift: { offset: pd.offsetDegree, gain: pd.gainDegree, shown: useDrift, ...(pd.runTerm ? { runChange: true } : {}) }, reference: null, auxiliary: null });
  }
  return {
    logs, links, weights: set?.weights ?? 'readings', line: set?.line ?? 'terminal', combine: set?.combine ?? 'pooled',
    written: new Date().toISOString().slice(0, 19) + 'Z', commit: getPageHeadMeta(ROUTE).commitShort,
    url: `${typeof location !== 'undefined' ? location.origin : 'https://yotasage.github.io'}${ROUTE}`,
    visitsFile: safeFileName(`${stem}_visits`, 'csv'),
  };
}
