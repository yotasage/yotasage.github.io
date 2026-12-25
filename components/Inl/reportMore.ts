/**
 * K17 (BL278, BL288, BL298): the longer report's pages after the first, as blocks for lib/inl/export/report.ts
 * (`ReportBlock`), loaded with `await import` by exportRun.ts only when the longer report is chosen. Per DAC source
 * (the pair's differential first, as the first page): what stands out (the hints' sentences, lib/inl/hintWords.ts), the
 * drift model, the reference and the auxiliary fit (reportInput.ts `linkLines`), the noise fit (export/inputs/compare.ts
 * `noiseNote`), every other chart that has data (the Export tab's figures, figureInput.ts `figureMake`, drawn with the
 * Export tab's default look by look.ts `lookSource`: transfer, DNL histogram, runs, up/down, drift, noise, pair, logs,
 * Bits, averaging, drift model, auxiliary; the Sweep and the settling chart need the worker's lanes and are left out),
 * the runs (counted or not, their codes, the change from the run before) and the Codes table (the first `CODES_MAX`
 * codes; the CSV has them all). Per ADC test: its other charts.
 */
import { inUnitOf } from '../../lib/inl/unitWords';
import { hintText } from '../../lib/inl/hintWords';
import type { ReportBlock, ReportChart } from '../../lib/inl/export/report';
import { codeRows } from '../../lib/inl/export/tables';
import { emptyDoc, newFigure, type SourceRef } from '../../lib/inl/exportTab/doc';
import { LIGHT_THEME, type ChartTheme } from '../../lib/inl/chart/theme';
import type { TFunc } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlReport';
import '../../lib/ui/i18nRegister/inlExportTab';
import type { AdcShown } from './adcView';
import { archOptions, figureMake, type FigureEnv } from './export/figureInput';
import { defaultOptions } from '../../lib/inl/exportTab/catalog';
import { noiseNote, noiseOf } from './export/inputs/compare';
import { lookSource } from './export/look';
import { linkLines } from './reportInput';
import { reportSources } from './reportWords';
import { isPairId } from '../../lib/inl/pairLane';
import type { ResultSource } from './resultSources';
import { limitsOf, unitOf } from './stageEdit';
import { unitDecimals, unitFactor, unitText, voltPrefix } from '../../lib/inl/units';
import type { InlSession } from './useInlSession';

/** The DAC charts of the longer report, in the order of the chart tabs (INL and DNL are on the first page). */
export const MORE_DAC_KINDS = ['transfer', 'hist', 'runs', 'updown', 'drift', 'noise', 'pair', 'logs', 'bits', 'allan', 'model', 'aux'] as const;
export const MORE_ADC_KINDS = ['adc-trans', 'adc-hist'] as const;
/** Codes listed in the report's Codes table (a 16-bit sweep would be a book). */
export const CODES_MAX = 256;

const fix = (v: number, d: number): string => (Number.isFinite(v) ? v.toFixed(d) : '');
const sig = (v: number, d: number): string => (Number.isFinite(v) ? v.toPrecision(d) : '');

/** The charts of `kinds` that have data for `ref`, as the Export tab draws them with its default look. */
function chartsOf(kinds: readonly string[], ref: SourceRef, env: FigureEnv): ReportChart[] {
  const look = emptyDoc().look;
  const out: ReportChart[] = [];
  kinds.forEach((kind, i) => {
    // K26b (BL892): with the Analyser's Show ▾ choices of K7p (the bounds, Up/down's bars, the pair's noise, …).
    const fig = newFigure(`r${i}`, kind, ref, env.t(`inl.xt.kind.${kind}`), { options: { ...defaultOptions(kind, isPairId(ref.id)), ...archOptions(kind, env.x.edit.stages.arch) } });
    let made: ReturnType<typeof figureMake>;
    try {
      made = figureMake(fig, env);
    } catch {
      return;
    }
    if (made === 'gone' || made === 'empty') return;
    const m = made;
    const title = fig.name;
    if ('build' in m) {
      const plain = m.build;
      out.push({ title, build: (th: ChartTheme, w: number, h: number) => plain(th, w, h) });
      return;
    }
    if (!('make' in m)) return;
    const src = lookSource(m.make, fig, look, m.size, undefined, undefined, { noteOpts: m.notes });
    // A chart that cannot be drawn from this session's data (its builder throws) is left out, not the whole report.
    try {
      src.build(LIGHT_THEME, { width: 360, height: 220 });
    } catch {
      return;
    }
    out.push({ title, build: (th: ChartTheme, w: number, h: number) => src.build(th, { width: w, height: h }) });
  });
  return out;
}

/** The longer report's blocks after the first page. */
export function reportMore(x: InlSession, all: readonly ResultSource[], adc: readonly AdcShown[], t: TFunc): ReportBlock[] {
  const sources = reportSources(all, adc).kept;
  const env: FigureEnv = { x, sources: all, adc, t };
  const st = x.edit.stages;
  const bar = st.interval === '95' ? 'U95' : 'u';
  const out: ReportBlock[] = [{ k: 'head', text: t('inl.rep2.moreHead') }];
  for (const src of sources) {
    // K24b (BL297): a ratio to a reference reads V/V.
    const u = (s: string) => inUnitOf(src.unit, s);
    const name = src.pn ? t('inl.sum.pairHead', { p: src.pn[0], n: src.pn[1] }) : src.name;
    out.push({ k: 'source', text: name, colour: src.colour });
    const hints = src.arch?.hints ?? [];
    if (hints.length) out.push({ k: 'para', text: t('inl.rep2.hints', { list: u(hints.map((h) => hintText(t, h)).join(' ')) }) });
    for (const l of linkLines(t, x, src, true)) out.push({ k: 'para', text: l });
    const noise = noiseOf(x, src);
    if (noise.series.length) out.push({ k: 'para', text: u(noiseNote(t, noise)), muted: true });
    const ref: SourceRef = { kind: 'dac', id: src.id, name, sha256: null };
    const charts = chartsOf(MORE_DAC_KINDS, ref, env);
    out.push(charts.length ? { k: 'charts', charts } : { k: 'para', text: t('inl.rep2.noCharts'), muted: true });
    // The runs: counted or not, their codes, the change from the run before.
    const lin = src.lin;
    if (lin?.runs.length) {
      const diff = new Map(lin.differences.map((d) => [d.run, d]));
      out.push({ k: 'para', text: t('inl.rep2.runsHead', { name }) });
      out.push({
        k: 'table', id: 'runs', widths: [1, 1, 1, 1, 2.4, 1.3, 1],
        head: [t('inl.rep2.run'), t('inl.rep2.counted'), t('inl.rep2.full'), t('inl.rep2.codes'), t('inl.rep2.diffMedian'), t('inl.rep2.diffMax'), t('inl.rep2.diffAt')].map(u),
        rows: lin.runs.map((r) => {
          const d = diff.get(r.run);
          return [String(r.run + 1), t(r.included ? 'inl.rep2.yes' : 'inl.rep2.no'), t(r.full ? 'inl.rep2.yes' : 'inl.rep2.no'), String(r.table.levels.length), d ? sig(d.medianV, 4) : '', d ? fix(d.maxAbsLsb, 4) : '', d ? String(d.maxAbsCode) : ''];
        }),
      });
    }
    // The Codes table of the line shown.
    const tb = src.table;
    const kind = tb.chosen?.kind ?? 'terminal';
    // K15 (BL264): the INL and DNL in the charts' unit (volts with the prefix of the Codes tab).
    const unit = unitOf(st);
    const rows = codeRows(tb, src.spread ?? new Map(), st.interval, limitsOf(st), unit);
    const lsbV = tb.chosen?.lsb ?? NaN;
    const [vf, vp] = unit === 'v' ? voltPrefix(lsbV) : [1, ''];
    const dd = unit === 'lsb' ? 4 : unitDecimals(unitFactor(unit, lsbV, tb.fullScaleV) * vf);
    const U = (head: string) => head.replace('(LSB)', `(${unit === 'v' ? `${vp}V` : unitText(unit)})`);
    if (rows.length) {
      out.push({ k: 'para', text: t('inl.rep2.codesHead', { name }), muted: false });
      out.push({
        k: 'table', id: 'codes', widths: [0.8, 1.6, 1.1, 1.1, 1.1, 1.1, 0.8],
        head: [t('inl.rep2.code'), t('inl.rep2.level'), U(t('inl.rep2.dnl')), U(t('inl.rep2.bar', { bar })), U(t('inl.rep2.inl')), U(t('inl.rep2.bar', { bar })), t('inl.rep2.visits')].map(u),
        rows: rows.slice(0, CODES_MAX).map((r) => [String(r.code), sig(r.level, 9), fix(r.dnl * vf, dd), fix(r.dnlBar * vf, dd), fix((kind === 'best' ? r.inlB : kind === 'ideal' ? r.inlI : r.inlT) * vf, dd), fix(r.inlBar * vf, dd), String(r.visits)]),
      });
      if (rows.length > CODES_MAX) out.push({ k: 'para', text: t('inl.rep2.codesCut', { n: CODES_MAX, all: rows.length }), muted: true });
    }
  }
  for (const a of adc) {
    if (!a.result) continue;
    const charts = chartsOf(MORE_ADC_KINDS, { kind: 'adc', id: a.id, name: a.name, sha256: null }, env);
    if (!charts.length) continue;
    out.push({ k: 'source', text: a.name, colour: a.colour });
    out.push({ k: 'charts', charts });
  }
  return out;
}
