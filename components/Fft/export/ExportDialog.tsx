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
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import '../../../lib/ui/i18nRegister/plotterExport';
import '../../../lib/ui/i18nRegister/fftExport';
import { useI18n, type TFunc } from '../../../lib/ui/i18n';
import type { AnalysisResult, PlotThemeId } from '../../../lib/fft/types';
import type { FftView, FigureWords } from '../../../lib/fft/plot/figureParts';
import { exportFigureOf, exportLayout, figureFileSteps, figurePreviewSteps, runSliced, type ExportFigure, type FigureFile, type FigureFormat } from '../../../lib/fft/plot/figureExport';
import { captionText } from '../../../lib/fft/export/caption';
import { captionLayout, wrapCaption } from '../../../lib/plotter/scene/caption';
import { type ParityFormat, featureKey, figureFeatures, parityNotes, reasonKey } from '../../../lib/plotter/scene/parity';
import { type ExportSetup, type SetupLayout, formatSize, loadSetup, saveSetup } from '../../../lib/plotter/exportPresets';
import { triggerDownload } from '../../../lib/plotter/exportBasics';
import { setProgressSink } from '../../../lib/plotter/worker/sliced';
import type { Steps } from '../../../lib/plotter/scene/steps';
import { fftWaits } from '../../../lib/fft/waits';
import { shownWaits, SHOW_AFTER_MS, type Wait, type WaitHandle } from '../../../lib/waits/registry';
import { estimateTimeLeft } from '../../../lib/waits/timeLeft';
import ExportSetupFields from '../../Plotter/ExportSetupFields';
import { useLatest } from '../../Plotter/useHostExport';
import { IconCheck, IconCopy, IconDownload, IconX } from '../../Plotter/PlotterIcons';
import { useDialogFocus } from '../useDialogFocus';
import ExportCaption from './ExportCaption';
import { loadCaptionOn, saveCaptionOn } from './captionSetting';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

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

class Cancelled extends Error {
  code = 'cancelled';
}

/** `g` with `reportProgress` pointed at `wait` around each step; throws `Cancelled` once the wait was cancelled. */
function* waited<T>(g: Steps<T>, wait: { progress(done: number | null): void; readonly cancelled: boolean }): Steps<T> {
  // At most one report per percent (each is a change of the page's waits).
  let last = -1;
  const sink = (f: number) => {
    if (f - last < 0.01 && f < 1) return;
    last = f;
    wait.progress(f);
  };
  for (;;) {
    if (wait.cancelled) throw new Cancelled('cancelled');
    const was = setProgressSink(sink);
    let s: IteratorResult<void | PromiseLike<unknown>, T>;
    try {
      s = g.next();
    } finally {
      setProgressSink(was);
    }
    if (s.done === true) return s.value;
    yield s.value;
  }
}

/** The dialog's own waits (kind `export`), with a clock that ticks while one runs (the time left counts down). */
function useExportWaits(): { wait: Wait | null; now: number } {
  const [list, setList] = useState<readonly Wait[]>(() => fftWaits.list());
  useEffect(() => fftWaits.subscribe(() => setList(fftWaits.list())), []);
  const mine = list.filter((w) => w.what.kind === 'export');
  const [now, setNow] = useState(0);
  const on = mine.length > 0;
  useEffect(() => {
    if (!on) return undefined;
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [on]);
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
  onClose: () => void;
}

export default function ExportDialog({ result, view, words, plotTheme, base, onClose }: ExportDialogProps) {
  const { t } = useI18n();
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose);
  const [name, setName] = useState(base);
  const [format, setFormat] = useState<FigureFormat>('png');
  // The publication setup (preset, size, text, lines, font, DPI), the plotter's and the analyser's (one stored key).
  const [setup, setSetup] = useState<ExportSetup>(() => loadSetup());
  useEffect(() => saveSetup(setup), [setup]);
  const layout = useMemo(() => exportLayout(setup), [setup]);
  const layoutKey = keyOf(layout);
  // E1d-2: the conditions caption under the figure (the FFT's own key, never the shared setup).
  const [captionOn, setCaptionOn] = useState<boolean>(() => loadCaptionOn());
  useEffect(() => saveCaptionOn(captionOn), [captionOn]);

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
  const label = (f: FigureFormat) => t(`fft.export.fmt.${f}`);
  const fileName = name.trim().replace(/[^a-zA-Z0-9_-]+/g, '_') || base;

  /** The file of `fmt` with its wait (cancellable), one at a time. */
  const make = (fmt: FigureFormat, f: ExportFigure): Promise<FigureFile> => {
    const wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitSave', { format: label(fmt) }), format: fmt }, { cancel: () => {} });
    return runSliced(waited(figureFileSteps(f, fmt, fileName, setup), wait)).finally(() => wait.end());
  };
  const failed = (err: unknown) =>
    setStatus({ kind: 'error', text: (err as { code?: string }).code === 'cancelled' ? t('fft.export.cancelled') : t('fft.export.failed', { why: err instanceof Error ? err.message : String(err) }) });

  const download = async () => {
    if (running.current || !figOk) return;
    running.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const file = await make(format, figOk);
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

  // E1d-2: the caption's whole text (shown and copied with the switch off too), and the lines the figure keeps when it
  // cuts it at this size (lib/plotter/scene/caption.ts at the figure's text size, as exportFigureOf lays it out).
  const caption = useMemo(() => captionText(result, view, t), [result, view, t]);
  const cutAt = useMemo(() => {
    const L = captionLayout(caption, layout.textSize !== undefined ? layout.textSize + 0.5 : undefined, layout.widthU, layout.heightU);
    if (!L) return null;
    return wrapCaption(caption.replace(/\s+/g, ' ').trim(), L.width, L.size).length > L.lines.length ? L.lines.length : null;
  }, [caption, layout.textSize, layout.widthU, layout.heightU]);
  // E1d-2: what the chosen format draws approximately or leaves out of this figure (the plotter's parity matrix).
  const parityFmt = PARITY[format];
  const features = useMemo(() => (figOk ? figureFeatures(figOk.figure, figOk.traces, figOk.cursors, false) : null), [figOk]);
  const parity = useMemo(() => {
    if (!features) return [];
    const f = new Set(features);
    if (setup.pubFont && (parityFmt === 'svg' || parityFmt === 'pdf')) f.delete('fonts');
    return parityNotes(parityFmt, f);
  }, [features, parityFmt, setup.pubFont]);

  // Marker labels the layout has no room for (lib/fft/plot/figureLabels.ts hides them; their pins stay).
  const labelled = figOk ? figOk.figure.markers.filter((m) => m.label) : [];
  const hidden = labelled.filter((m) => m.showLabel === false).length;
  const set = SET.has(format);
  const png = format === 'png' || format === 'bundle';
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
        data-preset={setup.preset}
        data-figure={figOk ? 'ready' : 'building'}
        data-preview={preview && figOk ? 'ready' : 'drawing'}
        data-preview-css={Math.round(previewCssW * 10) / 10}
        data-labels-hidden={figOk ? `${hidden}/${labelled.length}` : ''}
        data-caption={captionOn ? 'on' : 'off'}
        data-features={features ? [...features].sort().join(' ') : ''}
        data-build-ms={buildMs === null ? '' : Math.round(buildMs * 10) / 10}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 id="fft-export-title" className={styles.modalTitle}>{t('fft.export.title')}</h2>
            <p className={styles.modalSubtitle}>{t('fft.export.sub')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('fft.export.close')} title={t('fft.export.close')} onClick={onClose} data-testid="fft-export-close">
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.exportModalGrid}>
          <div className={styles.exportControls}>
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor="fft-export-name">{t('fft.export.name')}</label>
              <input id="fft-export-name" type="text" className={styles.input} value={name} spellCheck={false} onChange={(e) => setName(e.target.value)} data-testid="fft-export-name" />
            </div>
            <div className={styles.field} role="group" aria-labelledby="fft-export-format">
              <span id="fft-export-format" className={styles.fieldLabel}>{t('fft.export.format')}</span>
              <div className={styles.formatGrid}>
                {FORMATS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={format === f}
                    className={`${styles.formatBtn} ${format === f ? styles.formatBtnActive : ''}`}
                    onClick={() => setFormat(f)}
                    data-testid={`fft-export-fmt-${f}`}
                  >
                    <span className={styles.formatBtnLabel}>{label(f)}</span>
                    <span className={styles.formatBtnMeta}>{t(`fft.export.fmt.${f}Meta`)}</span>
                  </button>
                ))}
              </div>
            </div>
            {set ? (
              <ExportSetupFields setup={setup} layout={layout} showDpi={png} onChange={setSetup} />
            ) : (
              <p className={styles.infoNote} data-testid="fft-export-code-note">{t('fft.export.codeSize')}</p>
            )}
            <ExportCaption on={captionOn} onChange={setCaptionOn} text={caption} cutAt={set ? cutAt : null} />
            {parity.length > 0 && (
              <div className={styles.infoNote} data-testid="fft-export-parity" data-format={parityFmt}>
                {t('plotter.export.parity', { format: label(format) })}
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
            <div className={styles.exportPreviewFrame}>
              <canvas ref={canvas} className={styles.exportPreviewCanvas} role="img" aria-label={t('fft.export.preview')} data-testid="fft-export-preview" />
            </div>
            <div className={styles.exportDimRow} data-testid="fft-export-dims">
              <span>{size}</span>
              {setup.textPt !== null && <span>{t('plotter.export.textAt', { pt: setup.textPt })}</span>}
              {png && <span data-testid="fft-export-png-size">{t('fft.export.pngSize', { w: layout.pngW, h: layout.pngH, dpi: layout.dpi })}</span>}
            </div>
            {png && layout.dpi < setup.dpi && (
              <p className={styles.infoNote} data-testid="fft-export-dpi-capped">{t('plotter.export.dpiCapped', { dpi: layout.dpi })}</p>
            )}
            {hidden > 0 && (
              <p className={styles.infoNote} data-testid="fft-export-no-room">{t('fft.export.noRoom', { n: hidden, of: labelled.length })}</p>
            )}
          </div>
        </div>

        <div className={styles.modalFooter}>
          <button type="button" className={styles.toolBtn} onClick={copyPng} disabled={busy || !figOk} data-testid="fft-export-copy">
            {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
            {copied ? t('fft.export.copied') : t('fft.export.copyPng')}
          </button>
          <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={download} disabled={busy || !figOk} data-testid="fft-export-download">
            <IconDownload size={13} />
            {busy ? t('fft.export.working') : t('fft.export.download')}
          </button>
        </div>
      </div>
    </div>
  );
}
