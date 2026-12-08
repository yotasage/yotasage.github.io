/**
 * L11b: the dock's Codes tab for an ADC log: one row per code with its samples and the ideal count (histogram), the
 * transition level into it with u, the DNL on the end-point line, the INL on the end-point and best-fit lines with
 * the chosen bar, and its state (missing, not monotonic, not reached); missing codes are marked rows. The source choice
 * lists the DAC sources and the ADC logs (shared with the charts). "Copy as TSV" writes a header row with units and
 * every code in full precision (also `window.__inlTsv` for the harness).
 */
import { useMemo, useState } from 'react';
import { idealCounts } from '../../lib/inl/chart/adc';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { signed } from './format';
import type { AdcShown } from './adcView';
import type { ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import s from '../../styles/InlTables.module.css';

export interface AdcRow {
  code: number;
  samples: number;
  ideal: number;
  t: number;
  tU: number;
  dnl: number;
  dnlBar: number;
  inlT: number;
  inlTBar: number;
  inlB: number;
  inlBBar: number;
  state: '' | 'missing' | 'nonmono' | 'notFound';
}

/** The rows of an ADC result (bars k·u). */
export function adcRows(a: AdcShown): AdcRow[] {
  const r = a.result;
  if (!r) return [];
  const tr = r.transitions;
  const ideal = r.histogram ? idealCounts(r.histogram, tr.m) : null;
  const miss = new Set(tr.missing);
  const mono = new Set(tr.nonMonotonic ?? []);
  const nf = new Set(tr.notFound);
  const rows: AdcRow[] = [];
  for (let i = 0; i < tr.m; i++) {
    const code = tr.codeMin + i;
    rows.push({
      code, samples: r.histogram ? r.histogram.counts[i] : NaN, ideal: ideal ? ideal[i] : NaN, t: tr.t[i], tU: tr.tU[i],
      dnl: tr.terminal.dnl[i], dnlBar: tr.terminal.dnlU[i] * a.k, inlT: tr.terminal.inl[i], inlTBar: tr.terminal.inlU[i] * a.k, inlB: tr.bestFit.inl[i], inlBBar: tr.bestFit.inlU[i] * a.k,
      state: miss.has(code) ? 'missing' : mono.has(code) ? 'nonmono' : nf.has(code) ? 'notFound' : '',
    });
  }
  return rows;
}

const tsvNum = (v: number) => (Number.isFinite(v) ? String(v) : '');
const STATE_TSV = { '': '', missing: 'missing', nonmono: 'not monotonic', notFound: 'not reached' } as const;

/** The table as TSV: a header row with units, then one row per code. */
export function adcTsv(rows: readonly AdcRow[], unit: string, hist: boolean, k: number): string {
  const bar = k === 1 ? 'u' : 'U95';
  const head = ['Code', ...(hist ? ['Samples', 'Ideal samples'] : []), `Transition (${unit})`, `Transition u (${unit})`, 'DNL end-point (LSB)', `DNL ${bar} (LSB)`, 'INL end-point (LSB)', `INL end-point ${bar} (LSB)`, 'INL best fit (LSB)', `INL best fit ${bar} (LSB)`, 'State'];
  const lines = [head.join('\t')];
  for (const r of rows) lines.push([String(r.code), ...(hist ? [tsvNum(r.samples), tsvNum(r.ideal)] : []), tsvNum(r.t), tsvNum(r.tU), tsvNum(r.dnl), tsvNum(r.dnlBar), tsvNum(r.inlT), tsvNum(r.inlTBar), tsvNum(r.inlB), tsvNum(r.inlBBar), STATE_TSV[r.state]].join('\t'));
  return lines.join('\n');
}

const num = (v: number, d: number) => (Number.isFinite(v) ? signed(v, d) : '–');
const levelCell = (v: number, unit: string) => (!Number.isFinite(v) ? '–' : unit === 'LSB' ? v.toFixed(4) : String(Number(v.toPrecision(7))));

function columns(t: TFunc, a: AdcShown, hist: boolean): Array<TableCol<AdcRow>> {
  const bar = a.k === 1 ? 'u' : 'U95';
  const c = (id: string, label: string, width: number, text: (r: AdcRow) => string, sort: (r: AdcRow) => number, title?: string): TableCol<AdcRow> => ({ id, label, width, num: true, text, sort, title });
  return [
    c('code', t('inl.vis.col.code'), 56, (r) => String(r.code), (r) => r.code),
    ...(hist ? [
      c('samples', t('inl.adc.col.samples'), 80, (r) => String(r.samples), (r) => r.samples),
      c('ideal', t('inl.adc.col.ideal'), 80, (r) => (Number.isFinite(r.ideal) ? r.ideal.toFixed(1) : '–'), (r) => r.ideal),
    ] : []),
    c('t', t('inl.adc.col.t', { unit: a.unit }), 112, (r) => levelCell(r.t, a.unit), (r) => r.t, t('inl.adc.col.tTitle')),
    c('tU', 'u', 72, (r) => (Number.isFinite(r.tU) ? Number(r.tU.toPrecision(3)).toString() : '–'), (r) => r.tU),
    c('dnl', t('inl.adc.col.dnl'), 96, (r) => num(r.dnl, 4), (r) => r.dnl),
    c('dnlBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.dnlBar) ? r.dnlBar.toFixed(4) : '–'), (r) => r.dnlBar),
    c('inlT', t('inl.adc.col.inl'), 96, (r) => num(r.inlT, 4), (r) => r.inlT),
    c('inlTBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.inlTBar) ? r.inlTBar.toFixed(4) : '–'), (r) => r.inlTBar),
    c('inlB', t('inl.adc.col.inlB'), 96, (r) => num(r.inlB, 4), (r) => r.inlB),
    c('inlBBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.inlBBar) ? r.inlBBar.toFixed(4) : '–'), (r) => r.inlBBar),
    { id: 'state', label: t('inl.adc.col.state'), width: 104, text: (r) => (r.state ? t(`inl.adc.state.${r.state}`) : ''), sort: (r) => ['missing', 'nonmono', 'notFound', ''].indexOf(r.state) },
  ];
}

export default function AdcCodes({ shown, adcAll, sources, onSource, pick, onPick }: {
  shown: AdcShown;
  adcAll: readonly AdcShown[];
  sources: readonly ResultSource[];
  onSource(id: string): void;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);
  const hist = !!shown.result?.histogram;
  const rows = useMemo(() => adcRows(shown), [shown]);
  const cols = useMemo(() => columns(t, shown, hist), [t, shown, hist]);
  if (!shown.result) return <p className={s.info}>{shown.state.error === 'need-code' ? t('inl.adc.needCode') : t('inl.adc.working')}</p>;
  const sel = pick && pick.log === shown.id && pick.code !== null ? rows.findIndex((r) => r.code === pick.code) : -1;
  const copy = async () => {
    const text = adcTsv(rows, shown.unit, hist, shown.k);
    (window as unknown as { __inlTsv?: string }).__inlTsv = text;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(t('inl.res.copied', { n: rows.length }));
    } catch {
      setCopied(t('inl.res.copyFailed'));
    }
  };
  const choices = [...sources.map((q) => ({ id: q.id, label: q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name })), ...adcAll.map((a) => ({ id: a.id, label: t('inl.adc.source', { name: a.name }) }))];
  return (
    <div className={s.tab} data-testid="inl-adc-codes" data-source={shown.id} data-count={rows.length}>
      <div className={s.bar}>
        {choices.length > 1 && (
          <label className={s.check}>
            {t('inl.res.source')}
            <select value={shown.id} onChange={(e) => onSource(e.target.value)} data-testid="inl-codes-source">
              {choices.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
            </select>
          </label>
        )}
        <span className={s.info}>{t('inl.adc.codesCount', { n: rows.length, name: shown.name })}</span>
        <button type="button" className={s.btn} onClick={copy} data-testid="inl-codes-copy">{t('inl.res.copy')}</button>
        {copied && <span className={s.info} role="status">{copied}</span>}
      </div>
      <InlTable rows={rows} cols={cols} label={t('inl.adc.codesTitle', { name: shown.name })} testId="inl-adc-codes-table" selected={sel}
        marked={(r) => r.state === 'missing'} onSelect={(i) => onPick({ log: shown.id, code: rows[i].code, visitMs: null, run: null })} scrollTo={pick?.seq} />
    </div>
  );
}
