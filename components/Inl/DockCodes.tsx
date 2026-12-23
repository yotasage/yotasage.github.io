/**
 * L8a: the dock's Codes tab, the per-code table of the linearity (design.md: virtualised, sortable, copy as TSV):
 * code, level with its u or 95 % interval, the DNL of the step into the code with its bar, the INL against the
 * end-point and best-fit lines (and the ideal one when typed) with the chosen line's bar, visits, readings and the
 * spread of the level over the runs. One source at a time (the charts' choice, shared); a row picks its code. "Copy as
 * TSV" writes a header row with units and one row per code, numbers in full precision with a decimal point.
 */
import { unitCols, unitHead } from '../../lib/inl/unitWords';
import { useMemo, useState } from 'react';
import { codeRows as tableRows, codesHead, type CodeRow } from '../../lib/inl/export/tables';
import { anyLimit } from '../../lib/inl/limits';
import { unitDecimals, unitFactor, voltPrefix, type ValueUnit } from '../../lib/inl/units';
import { useI18n } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { signed, voltText } from './format';
import { pairSource, type ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import type { Limits } from '../../lib/inl/limits';
import { NO_LIMITS } from './stageEdit';
import { tableAssumed } from './assumedWords';
import { Pick } from './SettingFields';
import s from '../../styles/InlTables.module.css';

const num = (v: number, d: number) => (Number.isFinite(v) ? signed(v, d) : '–');
/** K15: a column head with its unit: "(LSB)" in the words replaced, or the unit added. */
const withUnit = (head: string, u: string) => (head.includes('(LSB)') ? head.replace('(LSB)', `(${u})`) : u === 'LSB' ? head : `${head} (${u})`);
const tsvNum = (v: number) => (Number.isFinite(v) ? String(v) : '');

/** The rows of a source (lib/inl/export/tables.ts, shared with the CSV export). */
export const codeRows = (src: ResultSource, interval: '95' | 'u', limits: Limits = NO_LIMITS, unit: ValueUnit = 'lsb'): CodeRow[] => tableRows(src.table, src.spread, interval, limits, unit);

/** The table as TSV: a header row with units, then one row per code (K15: the INL and DNL in `unit`, V in volts). */
export function codesTsv(rows: readonly CodeRow[], ideal: boolean, interval: '95' | 'u', unit: ValueUnit = 'lsb', check?: 'value', measured = false): string {
  const head = codesHead(ideal, interval, unit, measured);
  const lim = rows.some((r) => r.limit !== '');
  if (lim) head.push(check === 'value' ? 'Limits (value inside)' : 'Limits (95 % interval inside)');
  const lines = [head.join('\t')];
  for (const r of rows) {
    lines.push([String(r.code), tsvNum(r.level), tsvNum(r.levelBar), tsvNum(r.dnl), tsvNum(r.dnlBar), tsvNum(r.inlT), tsvNum(r.inlB), ...(ideal ? [tsvNum(r.inlI)] : []), tsvNum(r.inlBar), String(r.visits), String(r.readings), tsvNum(r.spread), ...(lim ? [LIMIT_TSV[r.limit]] : [])].join('\t'));
  }
  return lines.join('\n');
}

const LIMIT_TSV = { '': '', pass: 'pass', inl: 'fail INL', dnl: 'fail DNL', both: 'fail INL and DNL' } as const;

/** K26a (BL585): the Codes table's own choice of N on P's codes (the pair's `PairLinearity.nOnP`, with N's ideal line
 *  carried over by K5), beside the charts' sources; the charts keep showing the pair. */
const N_ON_P = 'pair:nOnP';

export default function DockCodes({ sources, source: chartSource, onSource, interval, pick, onPick, limits = NO_LIMITS, unit = 'lsb', more = [] }: {
  sources: readonly ResultSource[];
  source: ResultSource | null;
  onSource(id: string): void;
  interval: '95' | 'u';
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  limits?: Limits;
  /** K15 (BL264): the unit of the INL and DNL columns (the charts' choice). */
  unit?: ValueUnit;
  /** L11b: further choices (the ADC logs) after the sources. */
  more?: ReadonlyArray<{ id: string; label: string }>;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);
  // K26a (BL585): N on P's codes, while the pair is the source.
  const [nOnP, setNOnP] = useState(false);
  // K24c (BL251): of the pair that is the source, or the source's log is in.
  const pairSrc = pairSource(sources, chartSource);
  const nOnPName = pairSrc?.pn ? t('inl.cmp.nOnP', { n: pairSrc.pn[1], p: pairSrc.pn[0] }) : '';
  const source = useMemo((): ResultSource | null => {
    if (!nOnP || !chartSource || !chartSource.pnLogs || !chartSource.pairLin) return chartSource;
    return { ...chartSource, id: N_ON_P, name: nOnPName, colour: chartSource.pnColours?.[1] ?? chartSource.colour, table: chartSource.pairLin.nOnP, spread: new Map(), aux: null };
  }, [nOnP, chartSource, nOnPName]);
  const choose = (id: string) => {
    setNOnP(id === N_ON_P);
    onSource(id === N_ON_P ? pairSrc!.id : id);
  };
  const rows = useMemo(() => (source ? codeRows(source, interval, limits, unit) : []), [source, interval, limits, unit]);
  const hasLimits = anyLimit(limits);
  // K15: volts shown with the prefix that makes one LSB 1 to 1000 ("mV"), every unit to 0.0001 LSB.
  const lsbV = source?.table.chosen?.lsb ?? NaN;
  const [vf, vp] = unit === 'v' ? voltPrefix(lsbV) : [1, ''];
  const ul = unit === 'v' ? `${vp}V` : unit === 'pctfs' ? '% FS' : 'LSB';
  const iw = unit === 'lsb' ? 88 : 124;
  const dd = unit === 'lsb' ? 4 : unitDecimals(unitFactor(unit, lsbV, source?.table.fullScaleV ?? NaN) * vf);
  const ideal = !!source?.table.ideal;
  // K26a (BL586): % FS of the measured span (no ideal line) said in the INL and DNL heads' tooltips.
  const span = unit === 'pctfs' && source?.table.fullScaleFrom === 'measured' ? t('inl.unit.pctSpan') : '';
  const spanOf = (title?: string) => (span ? (title ? `${title}. ${span}` : span) : title);
  const assumed = tableAssumed(source?.table);
  // L12b: each code's slope against the auxiliary log (µV per unit) with its standard uncertainty.
  const aux = source?.aux ?? null;
  const slopes = useMemo(() => new Map((aux?.codes ?? []).map((q) => [q.code, q])), [aux]);
  const auxU = aux?.unit || t('inl.aux.unit');
  const cols = useMemo<Array<TableCol<CodeRow>>>(() => {
    const bar = interval === '95' ? 'U95' : 'u';
    const c = (id: string, label: string, width: number, text: (r: CodeRow) => string, sort: (r: CodeRow) => number, title?: string): TableCol<CodeRow> => ({ id, label, width, num: true, text, sort, title });
    // K24b (BL297): a ratio to a reference in V/V, the auxiliary slope per its log's unit.
    return unitCols([
      c('code', t('inl.vis.col.code'), 52, (r) => String(r.code), (r) => r.code),
      c('level', t('inl.lev.col.value'), 116, (r) => voltText(r.level, 7), (r) => r.level),
      c('levelBar', `${bar} (µV)`, 72, (r) => (Number.isFinite(r.levelBar) ? (r.levelBar * 1e6).toFixed(1) : '–'), (r) => r.levelBar, t(interval === '95' ? 'inl.res.col.bar95' : 'inl.res.col.barU')),
      c('dnl', `DNL (${ul})`, 80, (r) => num(r.dnl * vf, dd), (r) => r.dnl, spanOf(t('inl.res.col.dnlTitle'))),
      c('dnlBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.dnlBar) ? (r.dnlBar * vf).toFixed(dd) : '–'), (r) => r.dnlBar),
      c('inlT', withUnit(t('inl.res.col.inlT'), ul), iw, (r) => num(r.inlT * vf, dd), (r) => r.inlT, spanOf()),
      c('inlB', withUnit(t('inl.res.col.inlB'), ul), iw, (r) => num(r.inlB * vf, dd), (r) => r.inlB, spanOf()),
      ...(ideal ? [c('inlI', withUnit(t(assumed ? 'inl.res.col.inlIAssumed' : 'inl.res.col.inlI'), ul), iw, (r) => num(r.inlI * vf, dd), (r) => r.inlI)] : []),
      c('inlBar', `INL ± ${bar}`, 76, (r) => (Number.isFinite(r.inlBar) ? (r.inlBar * vf).toFixed(dd) : '–'), (r) => r.inlBar, t('inl.res.col.inlBarTitle')),
      c('visits', t('inl.runs.col.visits'), 56, (r) => String(r.visits), (r) => r.visits),
      c('readings', t('inl.lev.col.readings'), 76, (r) => String(r.readings), (r) => r.readings),
      c('spread', t('inl.res.col.spread'), 84, (r) => (Number.isFinite(r.spread) ? (r.spread * 1e6).toFixed(1) : '–'), (r) => r.spread, t('inl.res.col.spreadTitle')),
      ...(aux ? [
        c('auxSlope', t('inl.aux.col', { u: auxU }), 96, (r) => { const q = slopes.get(r.code); return q && Number.isFinite(q.slope) ? (q.slope * 1e6).toFixed(2) : '–'; }, (r) => slopes.get(r.code)?.slope ?? NaN, t('inl.aux.colTitle', { u: auxU })),
        c('auxSlopeU', 'u', 64, (r) => { const q = slopes.get(r.code); return q && Number.isFinite(q.slopeU) ? (q.slopeU * 1e6).toFixed(2) : '–'; }, (r) => slopes.get(r.code)?.slopeU ?? NaN),
      ] : []),
      ...(hasLimits ? [{ ...c('limit', t('inl.lim.col'), 92, (r) => (r.limit ? t(`inl.lim.state.${r.limit}`) : '–'), (r) => ['pass', 'dnl', 'inl', 'both', ''].indexOf(r.limit), t(limits.check === 'value' ? 'inl.lim.titleValue' : 'inl.lim.title')), num: false }] : []),
    ], source?.unit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, interval, ideal, assumed, hasLimits, aux, slopes, ul, vf, dd, iw, limits.check, span, auxU, source?.unit]);
  if (!source) return <p className={s.info}>{t('inl.sum.working')}</p>;
  const sel = pick && pick.code !== null ? rows.findIndex((r) => r.code === pick.code) : -1;
  const copy = async () => {
    const text = unitHead(source.unit, codesTsv(rows, ideal, interval, unit, limits.check, source.table.fullScaleFrom === 'measured'));
    (window as unknown as { __inlTsv?: string }).__inlTsv = text;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(t('inl.res.copied', { n: rows.length }));
    } catch {
      setCopied(t('inl.res.copyFailed'));
    }
  };
  return (
    <div className={s.tab} data-testid="inl-codes" data-source={source.id} data-count={rows.length}>
      <div className={s.bar}>
        {sources.length + more.length > 1 && (
          <label className={s.check}>
            {t('inl.res.source')}
            <span className={s.barPick}>
              <Pick
                id="inl-codes-source"
                label={t('inl.res.source')}
                value={source.id}
                options={[...sources.flatMap((q): Array<readonly [string, string]> => [[q.id, q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name], ...(q === pairSrc ? [[N_ON_P, nOnPName] as const] : [])]), ...more.map((q): readonly [string, string] => [q.id, q.label])]}
                onChange={choose}
              />
            </span>
          </label>
        )}
        <span className={s.info}>{t('inl.res.codesCount', { n: rows.length, name: source.name, line: source.table.chosen ? t(`inl.line.${source.table.chosen.kind}`) : '–' })}</span>
        <button type="button" className={s.btn} onClick={copy} data-testid="inl-codes-copy">{t('inl.res.copy')}</button>
        {copied && <span className={s.info} role="status">{copied}</span>}
      </div>
      <InlTable rows={rows} cols={cols} label={t('inl.res.codesTitle', { name: source.name })} testId="inl-codes-table" selected={sel}
        onSelect={(i) => onPick({ log: source.log, code: rows[i].code, visitMs: null, run: null })} scrollTo={pick?.seq} />
    </div>
  );
}
