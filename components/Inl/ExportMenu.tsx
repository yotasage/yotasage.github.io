/**
 * L9a: the toolbar's Export menu (milestones.md L9a): the tables (Codes of the shown source as CSV or TSV, Visits and
 * Runs of every log, the levels over time for the Plotter), the figures (overview, the shown chart tab, the settling
 * chart while the Inspector shows it) as PNG, SVG or PDF, the session file (save and open) and the settings link.
 * The work is in exportRun.ts, loaded on first use; outcomes and refusals show in a message beside the menu. L11c: the
 * ADC log shown (`adc`) adds its Codes as CSV/TSV and its code histogram as CSV, the ADC box's chart (slot `adc`) its
 * PNG/SVG/PDF, and the report also opens when only ADC tests have results.
 */
import { useEffect, useReducer, useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem, MenuSeparator } from '../Plotter/ToolbarMenu';
import { IconDownload, IconX } from '../Plotter/PlotterIcons';
import { figureOf, onFigures, type FigureSlot } from './figureRegistry';
import type { ResultSource } from './resultSources';
import type { AdcShown } from './adcView';
import type { InlSession } from './useInlSession';
import type { ExportMessage } from './useSessionFile';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/InlShell.module.css';

type RunModule = typeof import('./exportRun');
let runMod: Promise<RunModule> | null = null;
export function exportRun(): Promise<RunModule> {
  // @ts-expect-error -- TypeScript wants a .js extension for our own dynamic import, which Turbopack does not resolve.
  runMod ??= import('./exportRun') as Promise<RunModule>;
  return runMod;
}

const FORMATS = ['png', 'svg', 'pdf'] as const;

export function useFigures(): void {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onFigures(bump), []);
}

export default function ExportMenu({ x, sources, source, adc, adcAll, view, msg, setMsg, openSession, phone }: {
  x: InlSession;
  /** L11c: the ADC log shown (its tables) and every ADC log (the report). */
  adc: AdcShown | null;
  adcAll: readonly AdcShown[];
  sources: readonly ResultSource[];
  source: ResultSource | null;
  view: { source: string | null; pick: number | null };
  msg: ExportMessage | null;
  setMsg(m: ExportMessage | null): void;
  openSession(file: File, others: File[]): void;
  phone: boolean;
}) {
  const { t, locale: lang } = useI18n();
  useFigures();
  const input = useRef<HTMLInputElement | null>(null);
  const ready = x.phase === 'ready' && !!x.result;
  const adcReady = x.phase === 'ready' && !!adc?.result;
  const reportReady = ready || (x.phase === 'ready' && adcAll.some((a) => !!a.result));
  const run = (f: (m: RunModule) => string | Promise<string>) => {
    void exportRun()
      .then(async (m) => {
        const name = await f(m);
        setMsg({ kind: 'info', text: t('inl.exp.saved', { name }) });
      })
      .catch((e: unknown) => setMsg({ kind: 'error', text: t('inl.exp.failed', { why: e instanceof Error ? e.message : String(e) }) }));
  };
  const copyLink = () => {
    void exportRun().then(async (m) => {
      const link = m.settingsLink(x);
      if (!link) return setMsg({ kind: 'error', text: t('inl.exp.linkTooLong') });
      try {
        await navigator.clipboard.writeText(link);
        setMsg({ kind: 'info', text: t('inl.exp.linkCopied'), link });
      } catch {
        setMsg({ kind: 'info', text: t('inl.exp.linkShown', { link }), link });
      }
    });
  };
  const figs: Array<{ slot: FigureSlot; label: string }> = [];
  const chart = figureOf('chart');
  if (figureOf('overview')) figs.push({ slot: 'overview', label: t('inl.exp.figOverview') });
  if (chart) figs.push({ slot: 'chart', label: t('inl.exp.figChart', { name: chart.name }) });
  if (figureOf('settling')) figs.push({ slot: 'settling', label: t('inl.exp.figSettling') });
  const adcFig = figureOf('adc');
  if (adcFig) figs.push({ slot: 'adc', label: t('inl.adc.exp.fig', { name: adcFig.name }) });

  return (
    <>
      <ToolbarMenu label={t('inl.exp.menu')} icon={<IconDownload />} text={phone ? undefined : t('inl.exp.menu')} testId="inl-export-menu">
        <MenuItem onSelect={() => source && run((m) => m.saveCodes(x, source, ','))} disabled={!ready || !source} testId="inl-exp-codes-csv">{t('inl.exp.codesCsv', { name: source?.name ?? '' })}</MenuItem>
        <MenuItem onSelect={() => source && run((m) => m.saveCodes(x, source, '\t'))} disabled={!ready || !source} testId="inl-exp-codes-tsv">{t('inl.exp.codesTsv', { name: source?.name ?? '' })}</MenuItem>
        {adc && (
          <>
            <MenuItem onSelect={() => run((m) => m.saveAdcCodes(adc, ','))} disabled={!adcReady} testId="inl-exp-adc-codes-csv">{t('inl.adc.exp.codes', { name: adc.name, format: 'CSV' })}</MenuItem>
            <MenuItem onSelect={() => run((m) => m.saveAdcCodes(adc, '	'))} disabled={!adcReady} testId="inl-exp-adc-codes-tsv">{t('inl.adc.exp.codes', { name: adc.name, format: 'TSV' })}</MenuItem>
            {adc.result?.histogram && <MenuItem onSelect={() => run((m) => m.saveAdcHist(adc, ','))} disabled={!adcReady} testId="inl-exp-adc-hist-csv">{t('inl.adc.exp.hist', { name: adc.name })}</MenuItem>}
          </>
        )}
        <MenuItem onSelect={() => run((m) => m.saveVisits(x))} disabled={!ready} testId="inl-exp-visits">{t('inl.exp.visitsCsv')}</MenuItem>
        <MenuItem onSelect={() => run((m) => m.saveRuns(x))} disabled={!ready} testId="inl-exp-runs">{t('inl.exp.runsCsv')}</MenuItem>
        <MenuItem onSelect={() => run((m) => m.saveLevels(x, sources))} disabled={!ready} title={t('inl.exp.levelsTitle')} testId="inl-exp-levels">{t('inl.exp.levelsCsv')}</MenuItem>
        <MenuSeparator />
        {figs.flatMap((f) =>
          FORMATS.map((fmt) => (
            <MenuItem key={`${f.slot}-${fmt}`} onSelect={() => run((m) => m.saveFigure(f.slot, fmt))} testId={`inl-exp-fig-${f.slot}-${fmt}`}>
              {t('inl.exp.as', { what: f.label, format: fmt.toUpperCase() })}
            </MenuItem>
          )),
        )}
        {figs.length > 0 && <MenuSeparator />}
        <MenuItem onSelect={() => run((m) => m.saveReport(x, sources, adcAll, 'pdf', t, lang))} disabled={!reportReady} title={t('inl.exp.reportTitle')} testId="inl-exp-report-pdf">{t('inl.exp.reportPdf')}</MenuItem>
        <MenuItem onSelect={() => run((m) => m.saveReport(x, sources, adcAll, 'html', t, lang))} disabled={!reportReady} title={t('inl.exp.reportTitle')} testId="inl-exp-report-html">{t('inl.exp.reportHtml')}</MenuItem>
        <MenuItem onSelect={() => run((m) => m.saveScript(x))} disabled={!ready} title={t('inl.exp.scriptTitle')} testId="inl-exp-script">{t('inl.exp.script')}</MenuItem>
        <MenuSeparator />
        <MenuItem onSelect={() => run((m) => m.saveSession(x, view))} disabled={x.phase !== 'ready'} title={t('inl.exp.saveSessionTitle')} testId="inl-exp-session-save">{t('inl.exp.saveSession')}</MenuItem>
        <MenuItem onSelect={() => input.current?.click()} testId="inl-exp-session-open">{t('inl.exp.openSession')}</MenuItem>
        <MenuItem onSelect={copyLink} title={t('inl.exp.copyLinkTitle')} testId="inl-exp-link">{t('inl.exp.copyLink')}</MenuItem>
      </ToolbarMenu>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept=".json,application/json,*/*"
        data-testid="inl-session-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          const ses = files.find((f) => /\.json$/i.test(f.name));
          if (ses) openSession(ses, files.filter((f) => f !== ses));
          else if (files.length) x.openFiles(files);
        }}
      />
      {msg && (
        <span className={s.exportMsg} role={msg.kind === 'error' ? 'alert' : 'status'} data-testid="inl-export-msg" data-kind={msg.kind} data-link={msg.link ?? undefined} title={msg.text}>
          {msg.text}
          <button type="button" className={tb.btn} onClick={() => setMsg(null)} aria-label={t('inl.exp.close')} title={t('inl.exp.close')}>
            <IconX />
          </button>
        </span>
      )}
    </>
  );
}
