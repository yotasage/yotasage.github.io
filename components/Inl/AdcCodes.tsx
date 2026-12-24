/**
 * L11b: the dock's Codes tab for an ADC log: one row per code with its samples and the ideal count (histogram), the
 * transition level into it with u, the DNL on the end-point line, the INL on the end-point and best-fit lines with
 * the chosen bar, and its state (missing, not monotonic, not reached); missing codes are marked rows. The source choice
 * lists the DAC sources and the ADC logs (shared with the charts). "Copy as TSV" writes a header row with units and
 * every code in full precision (also `window.__inlTsv` for the harness). L11c: the rows and the text are in
 * lib/inl/export/adcTables.ts, shared with the Export menu's CSV/TSV files.
 */
import '../../lib/ui/i18nRegister/inlAdc2';
import '../../lib/ui/i18nRegister/inlLater';
import { useMemo, useState } from 'react';
import { adcExtraOf, adcRows, adcTsv, type AdcExtra, type AdcRow } from '../../lib/inl/export/adcTables';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import InlTable, { type TableCol } from './InlTable';
import { inputUnitOf } from './adcTiles';
import { signed } from './format';
import type { AdcShown } from './adcView';
import type { ResultSource } from './resultSources';
import type { InlPick } from './warnings';
import { Pick } from './SettingFields';
import s from '../../styles/InlTables.module.css';

const num = (v: number, d: number) => (Number.isFinite(v) ? signed(v, d) : '–');
const levelCell = (v: number, unit: string) => (!Number.isFinite(v) ? '–' : unit === 'LSB' ? v.toFixed(4) : String(Number(v.toPrecision(7))));

function columns(t: TFunc, a: AdcShown, hist: boolean, x: AdcExtra): Array<TableCol<AdcRow>> {
  const bar = a.k === 1 ? 'u' : 'U95';
  const u3 = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(3)).toString() : '–');
  const c = (id: string, label: string, width: number, text: (r: AdcRow) => string, sort: (r: AdcRow) => number, title?: string): TableCol<AdcRow> => ({ id, label, width, num: true, text, sort, title });
  return [
    c('code', t('inl.vis.col.code'), 56, (r) => String(r.code), (r) => r.code),
    ...(hist ? [
      c('samples', t('inl.adc.col.samples'), 80, (r) => String(r.samples), (r) => r.samples),
      c('ideal', t('inl.adc.col.ideal'), 80, (r) => (Number.isFinite(r.ideal) ? r.ideal.toFixed(1) : '–'), (r) => r.ideal),
    ] : []),
    c('t', t('inl.adc.col.t', { unit: a.unit }), 112, (r) => levelCell(r.t, a.unit), (r) => r.t, t('inl.adc.col.tTitle')),
    c('tU', 'u', 72, (r) => u3(r.tU), (r) => r.tU),
    ...(x.volts ? [
      c('v', t('inl.adc.col.t', { unit: x.volts }), 112, (r) => levelCell(r.v, x.volts!), (r) => r.v, t('inl.adc.col.vTitle')),
      c('vU', 'u', 72, (r) => u3(r.vU), (r) => r.vU),
    ] : []),
    c('dnl', t('inl.adc.col.dnl'), 96, (r) => num(r.dnl, 4), (r) => r.dnl),
    c('dnlBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.dnlBar) ? r.dnlBar.toFixed(4) : '–'), (r) => r.dnlBar),
    c('inlT', t('inl.adc.col.inl'), 96, (r) => num(r.inlT, 4), (r) => r.inlT),
    c('inlTBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.inlTBar) ? r.inlTBar.toFixed(4) : '–'), (r) => r.inlTBar),
    c('inlB', t('inl.adc.col.inlB'), 96, (r) => num(r.inlB, 4), (r) => r.inlB),
    c('inlBBar', `± ${bar}`, 64, (r) => (Number.isFinite(r.inlBBar) ? r.inlBBar.toFixed(4) : '–'), (r) => r.inlBBar),
    ...(x.hyst ? [
      c('h', t('inl.adc.col.h', { unit: a.unit }), 112, (r) => levelCell(r.h, a.unit), (r) => r.h, t('inl.adc.hyst.title')),
      c('hU', 'u', 72, (r) => u3(r.hU), (r) => r.hU),
    ] : []),
    { id: 'state', label: t('inl.adc.col.state'), width: 104, text: (r) => (r.state ? t(`inl.adc.state.${r.state}`) : ''), sort: (r) => ['missing', 'nonmono', 'notFound', ''].indexOf(r.state) },
    ...(x.limits ? [{ id: 'limit', label: t('inl.lim.col'), width: 92, text: (r: AdcRow) => (r.limit ? t(`inl.lim.state.${r.limit}`) : '–'), sort: (r: AdcRow) => ['pass', 'dnl', 'inl', 'both', ''].indexOf(r.limit), title: t(x.limits === 'value' ? 'inl.lim.titleValue' : 'inl.lim.title') }] : []),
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
  const rows = useMemo(() => adcRows(shown.result, shown.k, shown.limits, shown.line, inputUnitOf(shown)), [shown]);
  const extra = useMemo(() => adcExtraOf(shown.result, inputUnitOf(shown), shown.limits), [shown]);
  const cols = useMemo(() => columns(t, shown, hist, extra), [t, shown, hist, extra]);
  if (!shown.result) return <p className={s.info}>{shown.state.error === 'need-code' ? t('inl.adc.needCode') : t('inl.adc.working')}</p>;
  const sel = pick && pick.log === shown.id && pick.code !== null ? rows.findIndex((r) => r.code === pick.code) : -1;
  const copy = async () => {
    const text = adcTsv(rows, shown.unit, hist, shown.k, extra);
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
            <span className={s.barPick}>
              <Pick id="inl-codes-source" label={t('inl.res.source')} value={shown.id} options={choices.map((q): readonly [string, string] => [q.id, q.label])} onChange={onSource} />
            </span>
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
