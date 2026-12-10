/**
 * E6 (D93): the Export tab's Data and documents (under the Figures, FiguresPanel.tsx's `data`): the catalogue's file
 * items, each saved by a press through exportRun.ts (loaded on first use; FileSession.tsx `exportRun`), as the
 * Analyser's Export ▾ did: the Codes table (CSV, TSV) and the ADC tables of the source chosen here (the Analyser's at
 * first; `inl-xt-data-source`), Visits, Runs and Levels over time of every log, the one-page report (PDF, HTML) and
 * the numpy script. A button per format: `inl-xt-data-<kind>` (CSV or the item's own) and `inl-xt-data-<kind>-tsv`;
 * an item the sources cannot give is disabled with its reason. The outcome shows under the list (`inl-xt-data-msg`).
 */
import { useState } from 'react';
import { kindsFor } from '../../../lib/inl/exportTab/catalog';
import { PAIR_ID, type SourceRef } from '../../../lib/inl/exportTab/doc';
import { useI18n } from '../../../lib/ui/i18n';
import PlSelect from '../../Plotter/PlSelect';
import css from '../../../styles/InlExportTab.module.css';
import ps from '../../../styles/InlPanels.module.css';
import type { AdcShown } from '../adcView';
import type { AnalyserLink } from '../ExportTab';
import type { RunModule } from '../FileSession';
import { PAIR_SOURCE, type ResultSource } from '../resultSources';
import type { InlSession } from '../useInlSession';
import type { SourceEntry } from './inputs/facts';

/** Items of one source (the rest are the session's). */
const OWN = new Set(['codes-csv', 'adc-codes-csv', 'adc-hist-csv']);
/** Items with a TSV beside their CSV. */
const TSV = new Set(['codes-csv', 'adc-codes-csv']);

export interface DataDocsProps {
  /** FileSession.tsx' loader of exportRun.ts (ExportTab.tsx `ANALYSER_LINK`). */
  run: AnalyserLink['exportRun'];
  x: InlSession;
  sources: readonly ResultSource[];
  adcAll: readonly AdcShown[];
  entries: readonly SourceEntry[];
  label(r: SourceRef): string;
  /** The Analyser's source key (`<kind>:<id>`), chosen first. */
  start: string | null;
  /** The catalogue's file items and whether any source gives them. */
  kinds: readonly { kind: string; ext: string; available: boolean }[];
}

const keyOf = (r: SourceRef) => `${r.kind}:${r.id}`;

export default function DataDocs({ run: exportRun, x, sources, adcAll, entries, label, start, kinds }: DataDocsProps) {
  const { t, locale: lang } = useI18n();
  const own = entries.filter((e) => e.ref.kind === 'dac' || e.ref.kind === 'adc');
  const [pick, setPick] = useState<string | null>(null);
  const key = [pick, start].find((k) => k && own.some((e) => keyOf(e.ref) === k)) ?? (own[0] ? keyOf(own[0].ref) : '');
  const entry = own.find((e) => keyOf(e.ref) === key);
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const dac = entry?.ref.kind === 'dac' ? sources.find((s) => s.id === (entry.ref.id === PAIR_ID ? PAIR_SOURCE : entry.ref.id)) : undefined;
  const adc = entry?.ref.kind === 'adc' ? adcAll.find((a) => a.id === entry.ref.id) : undefined;
  const run = (f: (m: RunModule) => string | Promise<string>) => {
    setMsg(null);
    void exportRun()
      .then(async (m) => setMsg({ kind: 'info', text: t('inl.exp.saved', { name: await f(m) }) }))
      .catch((e: unknown) => setMsg({ kind: 'error', text: t('inl.exp.failed', { why: e instanceof Error ? e.message : String(e) }) }));
  };
  /** The work of `kind` with the delimiter `d`, or null when the chosen source has none. */
  const job = (kind: string, d: ',' | '\t'): ((m: RunModule) => string | Promise<string>) | null => {
    switch (kind) {
      case 'codes-csv':
        return dac ? (m) => m.saveCodes(x, dac, d) : null;
      case 'adc-codes-csv':
        return adc ? (m) => m.saveAdcCodes(adc, d) : null;
      case 'adc-hist-csv':
        return adc ? (m) => m.saveAdcHist(adc, ',') : null;
      case 'visits-csv':
        return (m) => m.saveVisits(x);
      case 'runs-csv':
        return (m) => m.saveRuns(x);
      case 'levels-csv':
        return (m) => m.saveLevels(x, sources);
      case 'report-pdf':
        return (m) => m.saveReport(x, sources, adcAll, 'pdf', t, lang);
      case 'report-html':
        return (m) => m.saveReport(x, sources, adcAll, 'html', t, lang);
      case 'numpy-script':
        return (m) => m.saveScript(x);
    }
    return null;
  };
  const ownKinds = entry ? kindsFor(entry.facts) : [];
  const btn = (kind: string, d: ',' | '\t', text: string, ok: boolean, why: string | undefined, id: string) => {
    const f = ok ? job(kind, d) : null;
    return (
      <button type="button" className={css.chip} disabled={!f} title={f ? t('inl.xt.saveAs', { what: t(`inl.xt.kind.${kind}`), format: text }) : why} onClick={() => f && run(f)} data-testid={id}>
        {text}
      </button>
    );
  };
  return (
    <>
      <h3 className={css.groupHead}>{t('inl.xt.data')}</h3>
      {own.length > 0 && (
        <label className={css.addField}>
          <span>{t('inl.xt.source')}</span>
          <PlSelect value={key} options={own.map((e) => [keyOf(e.ref), label(e.ref)] as const)} onChange={setPick} ariaLabel={t('inl.xt.dataSource')} testId="inl-xt-data-source" />
        </label>
      )}
      <ul className={css.dataList} data-testid="inl-xt-data">
        {kinds.map((d) => {
          const mine = OWN.has(d.kind);
          const q = mine ? ownKinds.find((k) => k.kind === d.kind) : undefined;
          const ok = mine ? !!q?.available : d.available;
          const why = mine ? (q?.reason ? t(q.reason) : t('inl.xt.dataOther')) : t('inl.xt.dataNone');
          const tip = ['levels-csv', 'report-pdf', 'report-html', 'numpy-script'].includes(d.kind) ? t(`inl.xt.dataTip.${d.kind.replace('-html', '-pdf')}`) : undefined;
          return (
            <li key={d.kind} className={css.dataRow} data-kind={d.kind} data-available={ok ? 'true' : 'false'}>
              <span title={tip}>{t(`inl.xt.kind.${d.kind}`)}</span>
              <span className={css.dataBtns}>
                {btn(d.kind, ',', d.ext.toUpperCase(), ok, why, `inl-xt-data-${d.kind}`)}
                {TSV.has(d.kind) && btn(d.kind, '\t', 'TSV', ok, why, `inl-xt-data-${d.kind}-tsv`)}
              </span>
            </li>
          );
        })}
      </ul>
      {msg && (
        <p className={msg.kind === 'error' ? css.saveMsg : ps.muted} role={msg.kind === 'error' ? 'alert' : 'status'} data-testid="inl-xt-data-msg" data-kind={msg.kind}>
          {msg.text}
        </p>
      )}
    </>
  );
}
