/**
 * E5c (D88, D94): the Figures panel's Data and documents: each of the catalogue's file items (the Codes tables, the
 * ADC tables, visits, runs, levels over time, the one-page report as PDF or HTML, the numpy script) is a row with its
 * own source (the sources that give it now, by `kindsFor`; the session-wide items also every log or source at once,
 * the first choice) and a Save button, saved through exportRun.ts (saving.ts `saveData`). The Analyser's selection is
 * never read. An item no source gives yet is shown disabled with why. E6m: the Codes and ADC tables also save as TSV
 * (`inl-xt-data-save-tsv`), as the Analyser's Export ▾ did. K17 (BL278): the report's rows choose its length, one page
 * (the default) or the longer report (`inl-xt-report-length`, shared by the PDF and HTML rows).
 */
import { useState } from 'react';
import { CATALOG, kindsFor } from '../../../lib/inl/exportTab/catalog';
import type { SourceRef } from '../../../lib/inl/exportTab/doc';
import { useI18n } from '../../../lib/ui/i18n';
import '../../../lib/ui/i18nRegister/inlReport';
import PlSelect from '../../Plotter/PlSelect';
import css from '../../../styles/InlExportTab.module.css';
import type { AdcShown } from '../adcView';
import type { ResultSource } from '../resultSources';
import type { InlSession } from '../useInlSession';
import type { SourceEntry } from './inputs/facts';
import { loadSaving, type Outputs } from './Outputs';

/** Items of the whole session: their first choice is every log (the report: every source). */
const WIDE = new Set(['visits-csv', 'runs-csv', 'levels-csv', 'numpy-script', 'report-pdf', 'report-html']);
const ALL = '*';
/** Items with a TSV beside their CSV. */
const TSV = new Set(['codes-csv', 'adc-codes-csv']);
const keyOf = (r: SourceRef) => `${r.kind}:${r.id}`;
/** K17: the report's length as last chosen in this visit (the rows unmount when the Analyser is shown). */
let longChosen = false;

export default function DataRows({ entries, x, sources, adc, label, say }: { entries: readonly SourceEntry[]; x: InlSession; sources: readonly ResultSource[]; adc: readonly AdcShown[]; label(r: SourceRef): string; say: Outputs['say'] }) {
  const { t, locale } = useI18n();
  const [picks, setPicks] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [long, setLongState] = useState(longChosen);
  const setLong = (v: boolean) => {
    longChosen = v;
    setLongState(v);
  };
  const items = CATALOG.filter((k) => k.formats === 'file');
  return (
    <ul className={css.dataList} data-testid="inl-xt-data">
      {items.map((k) => {
        const refs = entries.filter((e) => kindsFor(e.facts).some((q) => q.kind === k.kind && q.available)).map((e) => e.ref);
        const opts: (readonly [string, string])[] = [
          ...(WIDE.has(k.kind) && refs.length ? [[ALL, t(k.kind.startsWith('report') ? 'inl.xt.dataAllSources' : 'inl.xt.dataAll')] as const] : []),
          ...refs.map((r) => [keyOf(r), label(r)] as const),
        ];
        const pick = opts.some((o) => o[0] === picks[k.kind]) ? picks[k.kind] : opts[0]?.[0];
        const ref = pick && pick !== ALL ? (refs.find((r) => keyOf(r) === pick) ?? null) : null;
        const name = t(`inl.xt.kind.${k.kind}`);
        const ext = (k.ext ?? '').toUpperCase();
        const save = (sep: ',' | '	' = ',') => {
          setBusy(k.kind);
          void loadSaving()
            .then((m) => m.saveData(k.kind, ref, { x, sources, adc, t, lang: locale }, sep, long))
            .then((file) => say('saved', t('inl.xt.saved', { name: file })))
            .catch((e: unknown) => say('failed', t('inl.xt.saveFailed', { why: e instanceof Error ? e.message : String(e) })))
            .finally(() => setBusy(null));
        };
        return (
          <li key={k.kind} className={css.dataRow} data-testid="inl-xt-data-row" data-kind={k.kind} data-available={opts.length ? 'true' : 'false'} data-pick={pick ?? ''}>
            <span className={css.dataName}>{name}</span>
            {opts.length > 1 && <PlSelect value={pick ?? ''} options={opts} onChange={(v) => setPicks((p) => ({ ...p, [k.kind]: v }))} ariaLabel={t('inl.xt.dataSource', { name })} testId="inl-xt-data-source" className={css.dataPick} />}
            {opts.length === 1 && <span className={css.src}>{opts[0][1]}</span>}
            {k.kind.startsWith('report') && (
              <span title={t('inl.rep2.lengthTip')} data-long={long ? 'true' : 'false'}>
                <PlSelect value={long ? 'long' : 'one'} options={[['one', t('inl.rep2.one')], ['long', t('inl.rep2.long')]]} onChange={(v) => setLong(v === 'long')}
                  ariaLabel={t('inl.rep2.length')} testId="inl-xt-report-length" className={css.dataPick} />
              </span>
            )}
            <button type="button" className={css.chip} onClick={() => save()} disabled={!opts.length || busy !== null} title={opts.length ? t('inl.xt.dataSaveTip', { name, source: opts.find((o) => o[0] === pick)?.[1] ?? '' }) : t('inl.xt.dataNone')} data-testid="inl-xt-data-save">
              {t('inl.xt.dataSave', { ext })}
            </button>
            {TSV.has(k.kind) && (
              <button type="button" className={css.chip} onClick={() => save('	')} disabled={!opts.length || busy !== null} title={opts.length ? t('inl.xt.dataSaveTip', { name, source: opts.find((o) => o[0] === pick)?.[1] ?? '' }) : t('inl.xt.dataNone')} data-testid="inl-xt-data-save-tsv">
                {t('inl.xt.dataSave', { ext: 'TSV' })}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
