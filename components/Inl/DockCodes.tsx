/**
 * L8a: the dock's Codes tab, the per-code table of the linearity (design.md: virtualised, sortable, copy as TSV):
 * code, level with its u or 95 % interval, the DNL of the step into the code with its bar, the INL against the
 * end-point and best-fit lines (and the ideal one when typed) with the chosen line's bar, visits, readings and the
 * spread of the level over the runs. One source at a time (the charts' choice, shared); a row picks its code. "Copy as
 * TSV" writes a header row with units and one row per code, numbers in full precision with a decimal point.
 */
import { useMemo, useState } from 'react';
import { studentT975 } from '../../lib/inl/robust';
import { useI18n } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { signed, voltText } from './format';
import type { ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import { checkLimits, type Limits } from '../../lib/inl/noise';
import { NO_LIMITS } from './stageEdit';
import s from '../../styles/InlTables.module.css';

interface CodeRow {
  code: number;
  level: number;
  /** The level's bar (V): u or the 95 % interval. */
  levelBar: number;
  dnl: number;
  dnlBar: number;
  inlT: number;
  inlB: number;
  inlI: number;
  inlBar: number;
  visits: number;
  readings: number;
  spread: number;
  /** L8c: the typed limits at this code ('' when none typed). */
  limit: '' | 'pass' | 'inl' | 'dnl' | 'both';
}

const num = (v: number, d: number) => (Number.isFinite(v) ? signed(v, d) : '–');
const tsvNum = (v: number) => (Number.isFinite(v) ? String(v) : '');

export function codeRows(src: ResultSource, interval: '95' | 'u', limits: Limits = NO_LIMITS): CodeRow[] {
  const tb = src.table;
  const chk = checkLimits(tb, limits);
  const ch = tb.chosen;
  const stepOf = new Map(tb.steps.map((q, j) => [q.code, j]));
  return tb.levels.map((lv, i) => {
    const j = stepOf.get(lv.code);
    const bar = (u: number, k: number) => (interval === '95' ? k * u : u);
    return {
      code: lv.code, level: lv.value, levelBar: bar(lv.u, studentT975(lv.df)),
      dnl: ch && j !== undefined ? ch.dnl[j] : NaN, dnlBar: ch && j !== undefined ? bar(ch.dnlU[j], ch.dnlK[j]) : NaN,
      inlT: tb.terminal?.inl[i] ?? NaN, inlB: tb.best?.inl[i] ?? NaN, inlI: tb.ideal?.inl[i] ?? NaN, inlBar: ch ? bar(ch.inlU[i], ch.inlK[i]) : NaN,
      visits: lv.visits, readings: lv.readings, spread: src.spread.get(lv.code)?.sd ?? NaN,
      limit: !chk ? '' : chk.inl[i] === 'fail' ? (chk.dnl[i] === 'fail' ? 'both' : 'inl') : chk.dnl[i] === 'fail' ? 'dnl' : 'pass',
    };
  });
}

/** The table as TSV: a header row with units, then one row per code. */
export function codesTsv(rows: readonly CodeRow[], ideal: boolean, interval: '95' | 'u'): string {
  const bar = interval === '95' ? 'U95' : 'u';
  const head = ['Code', 'Level (V)', `Level ${bar} (V)`, 'DNL (LSB)', `DNL ${bar} (LSB)`, 'INL end-point (LSB)', 'INL best fit (LSB)', ...(ideal ? ['INL ideal (LSB)'] : []), `INL ${bar} (LSB)`, 'Visits', 'Readings', 'Spread over runs (V)'];
  const lim = rows.some((r) => r.limit !== '');
  if (lim) head.push('Limits (95 % interval inside)');
  const lines = [head.join('\t')];
  for (const r of rows) {
    lines.push([String(r.code), tsvNum(r.level), tsvNum(r.levelBar), tsvNum(r.dnl), tsvNum(r.dnlBar), tsvNum(r.inlT), tsvNum(r.inlB), ...(ideal ? [tsvNum(r.inlI)] : []), tsvNum(r.inlBar), String(r.visits), String(r.readings), tsvNum(r.spread), ...(lim ? [LIMIT_TSV[r.limit]] : [])].join('\t'));
  }
  return lines.join('\n');
}

const LIMIT_TSV = { '': '', pass: 'pass', inl: 'fail INL', dnl: 'fail DNL', both: 'fail INL and DNL' } as const;

export default function DockCodes({ sources, source, onSource, interval, pick, onPick, limits = NO_LIMITS }: {
  sources: readonly ResultSource[];
  source: ResultSource | null;
  onSource(id: string): void;
  interval: '95' | 'u';
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  limits?: Limits;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);
  const rows = useMemo(() => (source ? codeRows(source, interval, limits) : []), [source, interval, limits]);
  const hasLimits = limits.inl !== null || limits.dnl !== null;
  const ideal = !!source?.table.ideal;
  const cols = useMemo<Array<TableCol<CodeRow>>>(() => {
    const bar = interval === '95' ? 'U95' : 'u';
    const c = (id: string, label: string, width: number, text: (r: CodeRow) => string, sort: (r: CodeRow) => number, title?: string): TableCol<CodeRow> => ({ id, label, width, num: true, text, sort, title });
    return [
      c('code', t('inl.vis.col.code'), 52, (r) => String(r.code), (r) => r.code),
      c('level', t('inl.lev.col.value'), 116, (r) => voltText(r.level, 7), (r) => r.level),
      c('levelBar', `${bar} (µV)`, 72, (r) => (Number.isFinite(r.levelBar) ? (r.levelBar * 1e6).toFixed(1) : '–'), (r) => r.levelBar, t(interval === '95' ? 'inl.res.col.bar95' : 'inl.res.col.barU')),
      c('dnl', 'DNL (LSB)', 80, (r) => num(r.dnl, 4), (r) => r.dnl, t('inl.res.col.dnlTitle')),
      c('dnlBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.dnlBar) ? r.dnlBar.toFixed(4) : '–'), (r) => r.dnlBar),
      c('inlT', t('inl.res.col.inlT'), 88, (r) => num(r.inlT, 4), (r) => r.inlT),
      c('inlB', t('inl.res.col.inlB'), 88, (r) => num(r.inlB, 4), (r) => r.inlB),
      ...(ideal ? [c('inlI', t('inl.res.col.inlI'), 88, (r) => num(r.inlI, 4), (r) => r.inlI)] : []),
      c('inlBar', `INL ± ${bar}`, 76, (r) => (Number.isFinite(r.inlBar) ? r.inlBar.toFixed(4) : '–'), (r) => r.inlBar, t('inl.res.col.inlBarTitle')),
      c('visits', t('inl.runs.col.visits'), 56, (r) => String(r.visits), (r) => r.visits),
      c('readings', t('inl.lev.col.readings'), 76, (r) => String(r.readings), (r) => r.readings),
      c('spread', t('inl.res.col.spread'), 84, (r) => (Number.isFinite(r.spread) ? (r.spread * 1e6).toFixed(1) : '–'), (r) => r.spread, t('inl.res.col.spreadTitle')),
      ...(hasLimits ? [{ ...c('limit', t('inl.lim.col'), 92, (r) => (r.limit ? t(`inl.lim.state.${r.limit}`) : '–'), (r) => ['pass', 'dnl', 'inl', 'both', ''].indexOf(r.limit), t('inl.lim.title')), num: false }] : []),
    ];
  }, [t, interval, ideal, hasLimits]);
  if (!source) return <p className={s.info}>{t('inl.sum.working')}</p>;
  const sel = pick && pick.code !== null ? rows.findIndex((r) => r.code === pick.code) : -1;
  const copy = async () => {
    const text = codesTsv(rows, ideal, interval);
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
        {sources.length > 1 && (
          <label className={s.check}>
            {t('inl.res.source')}
            <select value={source.id} onChange={(e) => onSource(e.target.value)} data-testid="inl-codes-source">
              {sources.map((q) => <option key={q.id} value={q.id}>{q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name}</option>)}
            </select>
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
