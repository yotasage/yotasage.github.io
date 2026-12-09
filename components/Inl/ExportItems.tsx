/**
 * L9a, P6c-1 (B-JS): the Export menu's items, the part `exportMenu` (exportMenuPart.ts), shown inside ExportMenu.tsx's
 * ToolbarMenu once loaded: the tables (Codes of the shown source as CSV or TSV, Visits and Runs of every log, the
 * levels over time for the Plotter), the figures (overview, the shown chart tab, the settling chart while the Inspector
 * shows it) as PNG, SVG or PDF, the report, the script, the session file (save and open) and the settings link. The
 * work is in exportRun.ts, loaded on first use; outcomes and refusals go to the message beside the menu. L11c: the ADC
 * log shown (`adc`) adds its Codes as CSV/TSV and its code histogram as CSV, the ADC box's chart (slot `adc`) its
 * PNG/SVG/PDF, and the report also opens when only ADC tests have results. When the items arrive after the menu opened
 * (`late`), they take the focus and keep the popup inside the window as ToolbarMenu does when they are there at once.
 * P6c-2: each figure also has "<figure>: figure for publication…" (`inl-exp-fig-<slot>-pub`), opening the dialog (FigureButton.tsx `openFigExport`);
 * `FigureItems` are the charts' export buttons' items (FigureButton.tsx), loaded with this part.
 */
import { useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import '../../lib/ui/i18nRegister/inlExportMenu';
import { useI18n } from '../../lib/ui/i18n';
import { MenuItem, MenuSeparator } from '../Plotter/ToolbarMenu';
import { figureOf, onFigures, type FigureSlot } from './figureRegistry';
import { exportRun, type ExportMenuProps, type RunModule } from './ExportMenu';
import { openFigExport } from './FigureButton';

const FORMATS = ['png', 'svg', 'pdf'] as const;
const ITEMS = '[role=menuitem]:not([disabled])';

export interface ExportItemsProps extends Omit<ExportMenuProps, 'msg' | 'openSession' | 'phone'> {
  /** Opens the session file input (it stays in the first load: ExportMenu.tsx). */
  pickSession(): void;
  /** The items arrived after the menu opened. */
  late: boolean;
}

/** Items that arrived after their menu opened: the first focused, the popup kept inside the window (a hidden mark's parent). */
function useLate(late: boolean) {
  const mark = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const pop = mark.current?.parentElement;
    if (!late || !pop || pop.style.visibility === 'hidden') return;
    const r = pop.getBoundingClientRect();
    if (r.right > window.innerWidth - 4) pop.style.left = `${Math.max(4, window.innerWidth - r.width - 4)}px`;
    const a = document.activeElement;
    if (!a || a === document.body || a === pop || a.getAttribute('aria-controls') === pop.id) pop.querySelector<HTMLElement>(ITEMS)?.focus();
  }, [late]);
  // P6c-2: a menu taller than the room under its button scrolls inside the window (it holds every figure's items).
  useEffect(() => {
    const pop = mark.current?.parentElement;
    if (!pop) return undefined;
    const id = requestAnimationFrame(() => {
      const r = pop.getBoundingClientRect();
      const room = Math.floor(window.innerHeight - r.top - 4);
      if (r.bottom > window.innerHeight - 4 && room >= 120) {
        pop.style.maxHeight = `${room}px`;
        pop.style.overflowY = 'auto';
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return mark;
}

/** A chart's export button's outcome (FigureButton.tsx keeps it on the button). */
export interface FigState {
  kind: 'done' | 'error';
  text: string;
}

/** P6c-2: the items of a chart's export button (FigureButton.tsx): PNG, SVG, PDF, then "Figure for publication…". */
export function FigureItems({ slot, testId, setState, late }: { slot: FigureSlot; testId: string; setState(s: FigState | null): void; late: boolean }) {
  const { t } = useI18n();
  const mark = useLate(late);
  const save = (fmt: (typeof FORMATS)[number]) => {
    setState(null);
    void exportRun()
      .then((m) => m.saveFigure(slot, fmt))
      .then((name) => setState({ kind: 'done', text: t('inl.exp.saved', { name }) }))
      .catch((e: unknown) => setState({ kind: 'error', text: t('inl.exp.failed', { why: e instanceof Error ? e.message : String(e) }) }));
  };
  return (
    <>
      <span ref={mark} hidden />
      {FORMATS.map((fmt) => (
        <MenuItem key={fmt} onSelect={() => save(fmt)} testId={`${testId}-${fmt}`}>{fmt.toUpperCase()}</MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem onSelect={() => openFigExport(slot)} testId={`${testId}-pub`}>{t('inl.exp.pub')}</MenuItem>
    </>
  );
}

export function ExportItems({ x, sources, source, adc, adcAll, view, setMsg, pickSession, late }: ExportItemsProps) {
  const { t, locale: lang } = useI18n();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onFigures(bump), []);
  const mark = useLate(late);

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
  if (chart) figs.push({ slot: 'chart', label: t('inl.exp.figChart', { name: chart.title ?? chart.name }) });
  if (figureOf('settling')) figs.push({ slot: 'settling', label: t('inl.exp.figSettling') });
  const adcFig = figureOf('adc');
  if (adcFig) figs.push({ slot: 'adc', label: t('inl.adc.exp.fig', { name: adcFig.title ?? adcFig.name }) });

  return (
    <>
      <span ref={mark} hidden />
      <MenuItem onSelect={() => source && run((m) => m.saveCodes(x, source, ','))} disabled={!ready || !source} testId="inl-exp-codes-csv">{t('inl.exp.codesCsv', { name: source?.name ?? '' })}</MenuItem>
      <MenuItem onSelect={() => source && run((m) => m.saveCodes(x, source, '\t'))} disabled={!ready || !source} testId="inl-exp-codes-tsv">{t('inl.exp.codesTsv', { name: source?.name ?? '' })}</MenuItem>
      {adc && (
        <>
          <MenuItem onSelect={() => run((m) => m.saveAdcCodes(adc, ','))} disabled={!adcReady} testId="inl-exp-adc-codes-csv">{t('inl.adc.exp.codes', { name: adc.name, format: 'CSV' })}</MenuItem>
          <MenuItem onSelect={() => run((m) => m.saveAdcCodes(adc, '\t'))} disabled={!adcReady} testId="inl-exp-adc-codes-tsv">{t('inl.adc.exp.codes', { name: adc.name, format: 'TSV' })}</MenuItem>
          {adc.result?.histogram && <MenuItem onSelect={() => run((m) => m.saveAdcHist(adc, ','))} disabled={!adcReady} testId="inl-exp-adc-hist-csv">{t('inl.adc.exp.hist', { name: adc.name })}</MenuItem>}
        </>
      )}
      <MenuItem onSelect={() => run((m) => m.saveVisits(x))} disabled={!ready} testId="inl-exp-visits">{t('inl.exp.visitsCsv')}</MenuItem>
      <MenuItem onSelect={() => run((m) => m.saveRuns(x))} disabled={!ready} testId="inl-exp-runs">{t('inl.exp.runsCsv')}</MenuItem>
      <MenuItem onSelect={() => run((m) => m.saveLevels(x, sources))} disabled={!ready} title={t('inl.exp.levelsTitle')} testId="inl-exp-levels">{t('inl.exp.levelsCsv')}</MenuItem>
      <MenuSeparator />
      {figs.flatMap((f) =>
        [
          ...FORMATS.map((fmt) => (
            <MenuItem key={`${f.slot}-${fmt}`} onSelect={() => run((m) => m.saveFigure(f.slot, fmt))} testId={`inl-exp-fig-${f.slot}-${fmt}`}>
              {t('inl.exp.as', { what: f.label, format: fmt.toUpperCase() })}
            </MenuItem>
          )),
          <MenuItem key={`${f.slot}-pub`} onSelect={() => openFigExport(f.slot)} testId={`inl-exp-fig-${f.slot}-pub`}>{t('inl.exp.pubOf', { what: f.label })}</MenuItem>,
        ],
      )}
      {figs.length > 0 && <MenuSeparator />}
      <MenuItem onSelect={() => run((m) => m.saveReport(x, sources, adcAll, 'pdf', t, lang))} disabled={!reportReady} title={t('inl.exp.reportTitle')} testId="inl-exp-report-pdf">{t('inl.exp.reportPdf')}</MenuItem>
      <MenuItem onSelect={() => run((m) => m.saveReport(x, sources, adcAll, 'html', t, lang))} disabled={!reportReady} title={t('inl.exp.reportTitle')} testId="inl-exp-report-html">{t('inl.exp.reportHtml')}</MenuItem>
      <MenuItem onSelect={() => run((m) => m.saveScript(x))} disabled={!ready} title={t('inl.exp.scriptTitle')} testId="inl-exp-script">{t('inl.exp.script')}</MenuItem>
      <MenuSeparator />
      <MenuItem onSelect={() => run((m) => m.saveSession(x, view))} disabled={x.phase !== 'ready'} title={t('inl.exp.saveSessionTitle')} testId="inl-exp-session-save">{t('inl.exp.saveSession')}</MenuItem>
      <MenuItem onSelect={pickSession} testId="inl-exp-session-open">{t('inl.exp.openSession')}</MenuItem>
      <MenuItem onSelect={copyLink} title={t('inl.exp.copyLinkTitle')} testId="inl-exp-link">{t('inl.exp.copyLink')}</MenuItem>
    </>
  );
}
