/**
 * E1d-1 (docs/fft/notes-E1d-1.md; research notes-E1-research.md §2, §4, §6): the FFT tool's Export dialog, a chunk of
 * its own (../lazy.tsx), opened by the toolbar's Export button, Ctrl+E and the palette's Export (./ExportButton.tsx).
 * In the plotter's dialog look (styles/Plotter.module.css's modal, field and format-grid classes, imported unchanged;
 * styles/FftExport.module.css has only what they lack), as the INL & DNL analyser's FigureExport is its own dialog:
 * the file name, the formats (PNG, SVG, Vector PDF, Publication bundle, TikZ, Matplotlib ZIP), the plotter's
 * ExportSetupFields (imported unchanged; the setup under the shared key `ys.plotter.exportSetup.v1`, so a preset chosen
 * here is the plotter's and the analyser's too), the preview (the PNG's own drawing at 96 DPI × the device pixel ratio,
 * shown at its printed size), Download and Copy PNG.
 *
 * The figure is lib/fft/plot/figureExport.ts `exportFigureOf` at the setup's layout (`exportLayout`), built again only
 * when the layout changes, a turn after the dialog is drawn (a 2^20-bin figure takes a few tens of ms); its files are
 * `figureFileSteps` run on the page in 8 ms slices (`runSliced`), one at a time. Every file and every preview is a wait
 * of lib/fft/waits.ts (kind `export`, the share from the writers' `reportProgress`), shown after 150 ms in the dialog
 * with its share, the time left and Cancel (a file), and on the page's floating wait and status line. The focus moves
 * into the dialog and back to what had it (../useDialogFocus.ts); Escape, the close button and a press outside close it.
 *
 * E1d-2 (docs/fft/notes-E1d-2.md): the caption part (./ExportCaption.tsx: the switch, on by default and remembered in
 * the FFT's own `ys.fft.exportCaption.v1`, never in the shared setup; the caption's text with Copy; a note when this
 * size cuts it), the figure built with `{ caption: t }` while the switch is on; the parity note under the options (the
 * plotter's `parityNotes` of this figure's features and its words, the bundle as PDF and the Matplotlib ZIP as python,
 * `fonts` left out for SVG and PDF with a publication font, as the plotter's ExportModal); a build expected to take
 * longer than 150 ms (from the last build's time per spectrum point, `msPerPoint`) shows "Preparing the figure" before it starts; at
 * phone width the dialog is a bottom sheet (styles/FftExport.module.css).
 *
 * E1e (docs/fft/notes-E1e.md, P4): the formats in two groups, Figure and Data. The Data group (./ExportData.tsx) is
 * today's results writers and the Compare table's, unchanged, with today's file names; for them the dialog shows the
 * file's name, size and first lines in place of the preview, setup and caption, and Copy copies the text. The Compare
 * formats are disabled (`aria-disabled`: the keyboard still reaches them and their reason) unless the Compare dock
 * has two or more analysed datasets. The dialog opens at
 * `initial` (a card's link, or the format chosen last: ./exportRequest.ts). BL336: with no choice stored the caption
 * is on where it fits whole and off at a size that would cut it in PNG, SVG, PDF and the bundle, with a note saying
 * so; a press of the switch is stored and wins at every size.
 *
 * E2c-2 (docs/fft/notes-E2c-2.md): Report (PDF) and Report (HTML) first in the Data group: ./ExportReport.tsx, a chunk
 * of its own loaded when one is chosen, makes the file as a wait with its share (Cancel stops it; Download then makes
 * it again), shows its preview and the paper; the dialog saves it as `<data>_report.pdf` or `.html` and copies the
 * HTML's text.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import '../../../lib/ui/i18nRegister/plotterExport';
import '../../../lib/ui/i18nRegister/fftExport';
import { useI18n, type TFunc } from '../../../lib/ui/i18n';
import type { AnalysisResult, PlotThemeId } from '../../../lib/fft/types';
import type { FftView, FigureWords } from '../../../lib/fft/plot/figureParts';
import { exportFigureOf, exportLayout, figureFileSteps, figurePreviewSteps, labelRoom, runSliced, type ExportFigure, type FigureFile, type FigureFormat } from '../../../lib/fft/plot/figureExport';
import { captionText } from '../../../lib/fft/export/caption';
import { captionLayout, wrapCaption } from '../../../lib/plotter/scene/caption';
import { type ParityFormat, featureKey, figureFeatures, parityNotes, reasonKey } from '../../../lib/plotter/scene/parity';
import { type ExportSetup, type SetupLayout, formatSize, loadSetup, saveSetup } from '../../../lib/plotter/exportPresets';
import { triggerDownload } from '../../../lib/plotter/exportBasics';
import { fftWaits } from '../../../lib/fft/waits';
import { shownWaits, SHOW_AFTER_MS, type Wait, type WaitHandle } from '../../../lib/waits/registry';
import { estimateTimeLeft } from '../../../lib/waits/timeLeft';
import ExportSetupFields from '../../Plotter/ExportSetupFields';
import { useLatest } from '../../Plotter/useHostExport';
import { IconCheck, IconCopy, IconDownload, IconX } from '../../Plotter/PlotterIcons';
import { useDialogFocus } from '../useDialogFocus';
import { useWaitNow } from '../FftWait';
import ExportCaption from './ExportCaption';
import { loadCaptionChoice, saveCaptionChoice } from './captionSetting';
import { DATA_FORMATS, DataPreview, compareOff, dataFile, type DataFile } from './ExportData';
import { compareResults, isDataFormat, isReportFormat, lastExport, subscribeCompare, type DataFormat, type ExportFormat } from './exportRequest';
import { waited } from './waited';
import { FftLazyLoading } from '../lazy';
import type ExportReportComponent from './ExportReport';
import type { ReportFile } from './ExportReport';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

/** E2c-2: the report's part, a chunk of its own (with "module": "node16" TypeScript wants an extension Turbopack does
 *  not resolve: ../lazy.tsx). */
const ExportReport = dynamic(
  // @ts-expect-error TS2835, see above.
  () => import('./ExportReport') as Promise<{ default: typeof ExportReportComponent }>,
  { ssr: false, loading: () => <FftLazyLoading /> },
);

/** The formats in the grid's order. */
const FORMATS: readonly FigureFormat[] = ['png', 'svg', 'pdf', 'bundle', 'tikz', 'mpl'];
/** The formats the setup draws (TikZ and the matplotlib script keep their own size and fonts). */
const SET = new Set<FigureFormat>(['png', 'svg', 'pdf', 'bundle']);
/** The preview's longest side in device pixels (the plotter's: a large custom size is previewed at a lower scale). */
const PREVIEW_MAX_SIDE = 2400;

/** The parity matrix's column of each format: the bundle's figure is its PDF, the Matplotlib ZIP its script. */
const PARITY: Record<FigureFormat, ParityFormat> = { png: 'png', svg: 'svg', pdf: 'pdf', bundle: 'pdf', tikz: 'tikz', mpl: 'python' };

/**
 * The figure build's time per spectrum point, from the last build (the dialog's chunk stays loaded, so a later opening
 * knows it); before any, a guess well above what was measured (E1d-2: a 2^20-point DFT's 524 289 bins build in about
 * 1 ms on a desktop, the plot's cached units doing the work; the guess, 0.15 µs per point, says 80 ms).
 */
let msPerPoint = 0.00015;
const pointsOf = (r: AnalysisResult): number => Math.max(1, r.spectrum.freqs.length + (r.cztView?.freqs.length ?? 0));

/** What the figure is built from: its size in units, the text size and the points per unit. */
const keyOf = (l: SetupLayout): string => `${l.widthU}|${l.heightU}|${l.textSize}|${l.ptPerUnit}`;

/** The dialog's own waits (kind `export`), with a clock that ticks while one runs (the time left counts down). */
function useExportWaits(): { wait: Wait | null; now: number } {
  const [list, setList] = useState<readonly Wait[]>(() => fftWaits.list());
  useEffect(() => fftWaits.subscribe(() => setList(fftWaits.list())), []);
  const mine = useMemo(() => list.filter((w) => w.what.kind === 'export'), [list]);
  const on = mine.length > 0;
  // E2c-2: the status line's clock (../FftWait.tsx), which also ticks the moment a wait reaches 150 ms: with a tick
  // every 250 ms alone, a report's file of 150 to 250 ms (its chunk and the file together) showed nothing.
  const now = useWaitNow(on, mine);
  return { wait: on ? (shownWaits(mine, Math.max(now, performance.now()), SHOW_AFTER_MS)[0] ?? null) : null, now };
}

function leftText(t: TFunc, w: Wait, now: number): string | null {
  const left = estimateTimeLeft(w.progress, now);
  if (!left) return null;
  if (left.unit === 'underMinute') return t('fft.wait.underMinute');
  return t('fft.wait.left', { time: t(left.unit === 's' ? 'fft.wait.seconds' : 'fft.wait.minutes', { n: left.n }) });
}

export interface ExportDialogProps {
  result: AnalysisResult;
  /** The page's view with the figure's own legend, the pinned markers and cursors A and B (./ExportButton.tsx). */
  view: FftView;
  words: FigureWords;
  plotTheme: PlotThemeId;
  /** The file name's default (`<data>_<view>`, as the Export menu's were). */
  base: string;
  /** The format chosen at the opening (E1e: a card's link, else the last one). */
  initial: ExportFormat;
  onClose: () => void;
}

const noCompare = () => null;
/** A figure-only part kept mounted (the preview's canvas keeps its drawing) while a Data format is chosen. */
const HIDE = { display: 'none' } as const;

export default function ExportDialog({ result, view, words, plotTheme, base, initial, onClose }: ExportDialogProps) {
  const { t, locale } = useI18n();
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose);
  const [name, setName] = useState(base);
  // E1e: the Compare dock's analysed rows (null while its tab is not shown), and why its formats are off.
  const compare = useSyncExternalStore(subscribeCompare, compareResults, noCompare);
  const compareWhy = compareOff(t, compare);
  const usable = (f: ExportFormat) => !(f === 'compare-csv' || f === 'compare-tex') || compareWhy === null;
  // A Compare format asked for while Compare has fewer than two datasets: the Data group at Results CSV, the reason shown.
  const [format, setFormat] = useState<ExportFormat>(() => (usable(initial) ? initial : 'results-csv'));
  // The figure's format: the chosen one, or the last figure format while a Data format is chosen.
  const [figFmt, setFigFmt] = useState<FigureFormat>(() => (isDataFormat(initial) ? 'png' : initial));
  const data = isDataFormat(format) ? format : null;
  // E2c-2: the report's file (./ExportReport.tsx makes it), and a count the dialog raises to make it again.
  const report = isReportFormat(format) ? format : null;
  const [reportFile, setReportFile] = useState<ReportFile | null>(null);
  const [again, setAgain] = useState(0);
  // When the report was asked for (its chunk may still be loading): its file's wait counts from there, so a chunk and
  // a file each under 150 ms but together longer still show their wait.
  const askedAt = useRef(isReportFormat(initial) ? performance.now() : 0);
  useEffect(() => {
    lastExport.format = format;
  }, [format]);
  // A Compare format chosen while the dock's rows go away: Results CSV.
  useEffect(() => {
    if (!usable(format)) setFormat('results-csv');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareWhy]);
  const pick = (f: ExportFormat) => {
    if (isReportFormat(f) && f !== format) askedAt.current = performance.now();
    setFormat(f);
    if (!isDataFormat(f)) setFigFmt(f);
  };
  // The publication setup (preset, size, text, lines, font, DPI), the plotter's and the analyser's (one stored key).
  const [setup, setSetup] = useState<ExportSetup>(() => loadSetup());
  useEffect(() => saveSetup(setup), [setup]);
  const layout = useMemo(() => exportLayout(setup), [setup]);
  const layoutKey = keyOf(layout);
  // E1d-2: the conditions caption under the figure (the FFT's own key, never the shared setup). BL336 (E1e): with no
  // choice stored, on where it fits whole and off where this size cuts it (PNG, SVG, PDF and the bundle: TikZ and
  // Matplotlib wrap it to their own size); a press is stored and wins at every size.
  const [captionChoice, setCaptionChoice] = useState<boolean | null>(() => loadCaptionChoice());
  const onCaption = (on: boolean) => {
    setCaptionChoice(on);
    saveCaptionChoice(on);
  };
  // E1d-2: the caption's whole text (shown and copied with the switch off too), and the lines the figure keeps when it
  // cuts it at this size (lib/plotter/scene/caption.ts at the figure's text size, as exportFigureOf lays it out).
  const caption = useMemo(() => captionText(result, view, t), [result, view, t]);
  const cutAt = useMemo(() => {
    const L = captionLayout(caption, layout.textSize !== undefined ? layout.textSize + 0.5 : undefined, layout.widthU, layout.heightU);
    if (!L) return null;
    return wrapCaption(caption.replace(/\s+/g, ' ').trim(), L.width, L.size).length > L.lines.length ? L.lines.length : null;
  }, [caption, layout.textSize, layout.widthU, layout.heightU]);
  const set = SET.has(figFmt);
  const cuts = set && cutAt !== null;
  const captionOn = captionChoice ?? !cuts;

  // The figure at the layout, a turn after the dialog is drawn (and again when the layout's size or text or the
  // caption switch changes). A build expected to pass 150 ms shows "Preparing the figure" first: the row is painted
  // (two frames) before the build takes the main thread.
  const [fig, setFig] = useState<ExportFigure | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [buildMs, setBuildMs] = useState<number | null>(null);
  useEffect(() => {
    let wait: WaitHandle | null = null;
    let raf = 0;
    let id = 0;
    const build = () => {
      const t0 = performance.now();
      const f = exportFigureOf(result, view, words, plotTheme, layout, captionOn ? { caption: t } : {});
      const ms = performance.now() - t0;
      msPerPoint = ms / pointsOf(result);
      wait?.end();
      wait = null;
      setPreparing(false);
      setBuildMs(ms);
      setFig(f);
    };
    if (msPerPoint * pointsOf(result) > SHOW_AFTER_MS) {
      wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitFigure') });
      setPreparing(true);
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          id = window.setTimeout(build, 0);
        });
      });
    } else id = window.setTimeout(build, 0);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(id);
      wait?.end();
    };
    // `layout` is read through its key: the setup's DPI or font alone leave the figure as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, view, words, plotTheme, layoutKey, captionOn, t]);
  // The figure of this size with the setup's DPI and line width (the file's options read them from `fig.layout`), and
  // with the caption as the switch says (until the new one is built, nothing is saved from the old).
  const figOk = useMemo(
    () => (fig && keyOf(fig.layout) === layoutKey && (fig.figure.caption !== undefined) === captionOn ? (fig.layout === layout ? fig : { ...fig, layout }) : null),
    [fig, layout, layoutKey, captionOn],
  );

  // The preview: the PNG's drawing at 96 DPI per device pixel, shown at the printed size (96 CSS px per inch).
  const previewCssW = (layout.widthPt * 96) / 72;
  const preview = useLatest(
    figOk
      ? async () => {
          const dpr = Math.min(window.devicePixelRatio || 1, 3);
          const scale = Math.min((96 * dpr * layout.ptPerUnit) / 72, PREVIEW_MAX_SIDE / Math.max(layout.widthU, layout.heightU));
          const wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitPreview') });
          try {
            const image = await runSliced(waited(figurePreviewSteps(figOk, setup, scale), wait));
            return image ? { image: image as CanvasImageSource & { width: number; height: number }, cssW: previewCssW } : null;
          } finally {
            wait.end();
          }
        }
      : null,
    [figOk, setup.pubFont],
  );
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !preview) return;
    c.width = preview.image.width;
    c.height = preview.image.height;
    c.style.width = `${preview.cssW}px`;
    c.style.height = 'auto';
    c.getContext('2d')?.drawImage(preview.image, 0, 0);
  }, [preview]);

  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { wait, now } = useExportWaits();
  const label = (f: ExportFormat) => t(`fft.export.fmt.${f}`);
  const fileName = name.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || base;

  /** The file of `fmt` with its wait (cancellable), one at a time. */
  const make = (fmt: FigureFormat, f: ExportFigure): Promise<FigureFile> => {
    const wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitSave', { format: label(fmt) }), format: fmt }, { cancel: () => {} });
    return runSliced(waited(figureFileSteps(f, fmt, fileName, setup), wait)).finally(() => wait.end());
  };
  const failed = (err: unknown) =>
    setStatus({ kind: 'error', text: (err as { code?: string }).code === 'cancelled' ? t('fft.export.cancelled') : t('fft.export.failed', { why: err instanceof Error ? err.message : String(err) }) });

  // E1e: a Data format's file, made a turn after it is chosen as a wait of its own (shown after 150 ms as a figure
  // file's), then shown, downloaded and copied as it is.
  const [made, setMade] = useState<{ fmt: DataFormat; file: DataFile | null; compare: readonly AnalysisResult[] | null; at: Date } | null>(null);
  useEffect(() => {
    if (!data || isReportFormat(data)) return undefined;
    const w = fftWaits.begin({ kind: 'export', name: t('fft.export.waitData', { format: label(data) }), format: data });
    const id = window.setTimeout(() => {
      try {
        const at = new Date();
        setMade({ fmt: data, file: dataFile(data, result, view, t, compare, at, locale), compare, at });
      } finally {
        w.end();
      }
    }, 0);
    return () => {
      window.clearTimeout(id);
      w.end();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, result, view, compare, t, locale]);
  const file = data && made && made.fmt === data && made.compare === compare ? made.file : null;
  // The harness's hook (only when it set `window.__fft`, as ../commitCount.ts): the result and the Compare rows the
  // Data files are written from, with the view, the language and the time of the file shown, so area `report` checks
  // each file against the writers called on their own.
  const madeAt = made?.at.toISOString() ?? null;
  useEffect(() => {
    const h = (window as unknown as { __fft?: { exportData?: unknown } }).__fft;
    if (h) h.exportData = { result, compare, view, language: locale, at: madeAt };
  }, [result, compare, view, locale, madeAt]);

  const saveData = () => {
    if (running.current || !file) return;
    setStatus(null);
    const w = fftWaits.begin({ kind: 'export', name: t('fft.export.waitSaveData', { file: file.filename }), format: data ?? undefined });
    try {
      triggerDownload(new Blob([file.text], { type: file.mime }), file.filename, file.mime);
      setStatus({ kind: 'ok', text: t('fft.export.saved', { file: file.filename }) });
    } catch (err) {
      failed(err);
    } finally {
      w.end();
    }
  };

  const copyText = async () => {
    const text = report ? reportFile?.text : file?.text;
    if (running.current || typeof text !== 'string') return;
    setStatus(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatus({ kind: 'error', text: t('fft.export.noClipboardText') });
    }
  };

  /** E2c-2: the report's file as made, or (after a cancel or a failure) made again. */
  const saveReport = () => {
    if (running.current) return;
    setStatus(null);
    if (!reportFile) {
      setAgain((n) => n + 1);
      return;
    }
    try {
      triggerDownload(reportFile.blob, reportFile.filename, reportFile.mime);
      setStatus({ kind: 'ok', text: t('fft.export.saved', { file: reportFile.filename }) });
    } catch (err) {
      failed(err);
    }
  };

  const download = async () => {
    if (report) return saveReport();
    if (data) return saveData();
    if (running.current || !figOk) return;
    running.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const file = await make(figFmt, figOk);
      triggerDownload(file.blob, file.filename, file.blob.type);
      setStatus({ kind: 'ok', text: t('fft.export.saved', { file: file.filename }) });
    } catch (err) {
      failed(err);
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const copyPng = async () => {
    if (data) return copyText();
    if (running.current || !figOk) return;
    setStatus(null);
    if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      setStatus({ kind: 'error', text: t('fft.export.noClipboard') });
      return;
    }
    running.current = true;
    setBusy(true);
    try {
      // The promise goes into the ClipboardItem, so the copy still counts as the visitor's gesture.
      const blob = make('png', figOk).then((f) => f.blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      if ((err as { code?: string }).code === 'cancelled') failed(err);
      else setStatus({ kind: 'error', text: t('fft.export.noClipboard') });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  // E1d-2: what the chosen format draws approximately or leaves out of this figure (the plotter's parity matrix).
  const parityFmt = PARITY[figFmt];
  const features = useMemo(() => (figOk ? figureFeatures(figOk.figure, figOk.traces, figOk.cursors, false) : null), [figOk]);
  const parity = useMemo(() => {
    if (!features || data) return [];
    const f = new Set(features);
    if (setup.pubFont && (parityFmt === 'svg' || parityFmt === 'pdf')) f.delete('fonts');
    return parityNotes(parityFmt, f);
  }, [features, parityFmt, setup.pubFont, data]);

  // Marker labels the layout has no room for (lib/fft/plot/figureLabels.ts): F4 draws a callout without room as its
  // name alone ("H3") where that fits, and leaves out only the rest (their pins stay).
  const room = useMemo(() => (figOk ? labelRoom(figOk.figure) : { short: 0, out: 0, of: 0 }), [figOk]);
  const png = figFmt === 'png' || figFmt === 'bundle';
  const u = setup.unit;
  // The printed size in the setup's unit, and in points when that is another (units, no words: the same in EN and NB).
  const inUnit = (unit: typeof u) => `${formatSize(layout.widthPt, unit)} × ${formatSize(layout.heightPt, unit)} ${unit}`;
  const size = u === 'pt' ? inUnit('pt') : `${inUnit(u)} (${inUnit('pt')})`;
  const pct = wait && wait.progress.done !== null ? Math.floor(wait.progress.done * 100) : null;
  const left = wait ? leftText(t, wait, now) : null;
  // The row's words: a shown wait's, else the figure being prepared (shown at once: it was expected to be long).
  const waitName = wait ? wait.what.name : preparing ? t('fft.export.waitFigure') : null;

  return (
    <div className={`${styles.modalBackdrop} ${x.backdrop}`} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fft-export-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={`${styles.modalDialog} ${styles.modalDialogWide} ${x.dialog}`}
        data-testid="fft-export-dialog"
        data-format={format}
        data-kind={data ? 'data' : 'figure'}
        data-compare={compareWhy === null ? 'on' : 'off'}
        data-preset={setup.preset}
        data-figure={figOk ? 'ready' : 'building'}
        data-preview={preview && figOk ? 'ready' : 'drawing'}
        data-preview-css={Math.round(previewCssW * 10) / 10}
        data-labels-hidden={figOk ? `${room.out}/${room.of}` : ''}
        data-labels-short={figOk ? `${room.short}/${room.of}` : ''}
        data-caption={captionOn ? 'on' : 'off'}
        data-caption-choice={captionChoice === null ? 'default' : 'stored'}
        data-features={features ? [...features].sort().join(' ') : ''}
        data-build-ms={buildMs === null ? '' : Math.round(buildMs * 10) / 10}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 id="fft-export-title" className={styles.modalTitle}>{t('fft.export.title')}</h2>
            <p className={styles.modalSubtitle}>{t(data ? 'fft.export.subData' : 'fft.export.sub')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('fft.export.close')} title={t('fft.export.close')} onClick={onClose} data-testid="fft-export-close">
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.exportModalGrid}>
          <div className={styles.exportControls}>
            {!data && (
              <div className={styles.field}>
                <label className={styles.fieldLabel} htmlFor="fft-export-name">{t('fft.export.name')}</label>
                <input id="fft-export-name" type="text" className={styles.input} value={name} spellCheck={false} onChange={(e) => setName(e.target.value)} data-testid="fft-export-name" />
              </div>
            )}
            <div className={styles.field} role="group" aria-labelledby="fft-export-format">
              <span id="fft-export-format" className={styles.fieldLabel}>{t('fft.export.format')}</span>
              {(
                [
                  ['figure', FORMATS],
                  ['data', DATA_FORMATS],
                ] as const
              ).map(([group, list]) => (
                <div key={group} className={x.group} role="group" aria-labelledby={`fft-export-group-${group}`} data-testid={`fft-export-group-${group}`}>
                  <span id={`fft-export-group-${group}`} className={x.groupHead}>{t(group === 'figure' ? 'fft.export.groupFigure' : 'fft.export.groupData')}</span>
                  <div className={styles.formatGrid}>
                    {list.map((f: ExportFormat) => {
                      const off = !usable(f);
                      return (
                        <button
                          key={f}
                          type="button"
                          aria-pressed={format === f}
                          aria-disabled={off || undefined}
                          aria-describedby={off ? 'fft-export-compare-why' : undefined}
                          className={`${styles.formatBtn} ${format === f ? styles.formatBtnActive : ''} ${off ? x.off : ''}`}
                          onClick={() => !off && pick(f)}
                          data-testid={`fft-export-fmt-${f}`}
                        >
                          <span className={styles.formatBtnLabel}>{label(f)}</span>
                          <span className={styles.formatBtnMeta}>{t(`fft.export.fmt.${f}Meta`)}</span>
                        </button>
                      );
                    })}
                  </div>
                  {group === 'data' && compareWhy !== null && (
                    <p id="fft-export-compare-why" className={styles.infoNote} data-testid="fft-export-compare-why">{compareWhy}</p>
                  )}
                </div>
              ))}
            </div>
            {data ? null : set ? (
              <ExportSetupFields setup={setup} layout={layout} showDpi={png} onChange={setSetup} />
            ) : (
              <p className={styles.infoNote} data-testid="fft-export-code-note">{t('fft.export.codeSize')}</p>
            )}
            {!data && <ExportCaption on={captionOn} onChange={onCaption} text={caption} cutAt={set ? cutAt : null} offByDefault={captionChoice === null && cuts} />}
            {parity.length > 0 && (
              <div className={styles.infoNote} data-testid="fft-export-parity" data-format={parityFmt}>
                {t('plotter.export.parity', { format: label(figFmt) })}
                <ul className={styles.parityList}>
                  {parity.map((n) => (
                    <li key={n.feature} data-parity={`${n.feature}:${n.level}`}>
                      {t(featureKey(n.feature))} ({t(n.level === 'none' ? 'plotter.export.parityNone' : 'plotter.export.parityApprox')}): {t(reasonKey(parityFmt, n.feature))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {waitName !== null && (
              <div className={x.wait} role="status" data-testid="fft-export-wait" data-what={wait ? 'file' : 'figure'} data-progress={pct ?? ''} data-left={left ?? ''}>
                <span className={x.waitText}>
                  {waitName}…{pct !== null && ` ${t('fft.wait.percent', { pct })}`}
                  {left && ` · ${left}`}
                </span>
                {wait?.cancellable && (
                  <button type="button" className={styles.toolBtn} onClick={() => fftWaits.cancel(wait.id)} data-testid="fft-export-cancel">
                    {t('fft.wait.cancel')}
                  </button>
                )}
                {pct === null || !wait ? <progress className={x.waitBar} aria-label={waitName} /> : <progress className={x.waitBar} aria-label={waitName} max={1} value={wait.progress.done ?? 0} />}
              </div>
            )}
            <p className={styles.runMeta} role="status" aria-live="polite" data-testid="fft-export-status" data-kind={status?.kind ?? ''}>
              {status?.text ?? ''}
            </p>
          </div>

          <div className={styles.exportPreviewCol}>
            {data && !report && <DataPreview file={file} t={t} />}
            {report && (
              <ExportReport fmt={report} result={result} view={view} words={words} plotTheme={plotTheme} setup={setup} again={again} askedAt={askedAt.current} onFile={setReportFile} onError={failed} />
            )}
            <div className={styles.exportPreviewFrame} style={data ? HIDE : undefined}>
              <canvas ref={canvas} className={styles.exportPreviewCanvas} role="img" aria-label={t('fft.export.preview')} data-testid="fft-export-preview" />
            </div>
            <div className={styles.exportDimRow} data-testid="fft-export-dims" style={data ? HIDE : undefined}>
              <span>{size}</span>
              {setup.textPt !== null && <span>{t('plotter.export.textAt', { pt: setup.textPt })}</span>}
              {png && <span data-testid="fft-export-png-size">{t('fft.export.pngSize', { w: layout.pngW, h: layout.pngH, dpi: layout.dpi })}</span>}
            </div>
            {!data && png && layout.dpi < setup.dpi && (
              <p className={styles.infoNote} data-testid="fft-export-dpi-capped">{t('plotter.export.dpiCapped', { dpi: layout.dpi })}</p>
            )}
            {!data && room.short > 0 && (
              <p className={styles.infoNote} data-testid="fft-export-short-labels">{t('fft.export.shortLabels', { n: room.short, of: room.of })}</p>
            )}
            {!data && room.out > 0 && (
              <p className={styles.infoNote} data-testid="fft-export-no-room">{t('fft.export.noRoom', { n: room.out, of: room.of })}</p>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          {report !== 'report-pdf' && (
            <button type="button" className={styles.toolBtn} onClick={copyPng} disabled={busy || (report ? !reportFile : data ? !file : !figOk)} data-testid="fft-export-copy">
              {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
              {copied ? t('fft.export.copied') : t(data ? 'fft.export.copyText' : 'fft.export.copyPng')}
            </button>
          )}
          <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={download} disabled={busy || (report ? !reportFile && status?.kind !== 'error' : data ? !file : !figOk)} data-testid="fft-export-download">
            <IconDownload size={13} />
            {busy ? t('fft.export.working') : t('fft.export.download')}
          </button>
        </div>
      </div>
    </div>
  );
}
