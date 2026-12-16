/**
 * E2c-2 (docs/fft/notes-E2c-2.md; research notes-E2-research.md §4.4): the Export dialog's one-page measurement report,
 * a chunk of its own (./ExportDialog.tsx loads it with next/dynamic only when Report (PDF) or Report (HTML) is chosen),
 * so the report's code (lib/fft/export/report*.ts) and words (lib/ui/i18nRegister/fftReport) stay off the dialog's and
 * the page's first load.
 *
 * In the preview column: the paper (A4 by default, or Letter; the FFT's own `ys.fft.reportPaper.v1`)
 * and a few words on what the page holds and what the fit left out, then the preview (the paper above it, in view
 * without scrolling the dialog: research §4.4 had it under). The file is made a turn after the format or the
 * paper is chosen (./reportSteps.ts: E2b's writers on the results model, as the Data group's files), as a wait of
 * lib/fft/waits.ts of kind `export` with its share, so the dialog's wait row shows it after 150 ms with the time left and
 * Cancel; the dialog downloads it (and copies the HTML's text) through `onFile`.
 *
 * The PDF's preview is the file's own drawing: its layout's display list (laid out with the PDF's measure, so it wraps
 * as the file does) drawn by the plotter's canvas writer, `drawDisplayListSteps`, at one point per unit, and the
 * figure's own preview (`figurePreviewSteps`, the same figure the PDF embeds) in its rectangle. The HTML's is the file in
 * a sandboxed `srcdoc` iframe (no script allowed; the file's CSP holds as well).
 */
import { useEffect, useRef, useState } from 'react';
import '../../../lib/ui/i18nRegister/fftReport';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult, PlotThemeId } from '../../../lib/fft/types';
import type { Words } from '../../../lib/fft/resultsWords';
import type { FftView, FigureWords } from '../../../lib/fft/plot/figureParts';
import { exportFigureOf, exportLayout, figurePreviewSteps, runSliced } from '../../../lib/fft/plot/figureExport';
import { resultsModel } from '../../../lib/fft/export/reportModel';
import type { ReportFigure } from '../../../lib/fft/export/reportPdf';
import type { ReportLayout } from '../../../lib/fft/export/reportLayout';
import { PAPER, REPORT_PAPERS, reportFigureSetup, type ReportPaper } from '../../../lib/fft/export/reportParts';
import type { ExportSetup } from '../../../lib/plotter/exportPresets';
import { loadPubFont, registerCanvasFaces } from '../../../lib/plotter/fonts/load';
import { drawDisplayListSteps } from '../../../lib/plotter/scene/canvas';
import { fftWaits } from '../../../lib/fft/waits';
import { reportHtmlShared, reportPdfShared } from './reportSteps';
import { waited, type WaitLike } from './waited';
import type { ReportFormat } from './exportRequest';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

/** The visitor's paper, in the FFT tool's own storage. */
export const FFT_REPORT_PAPER_KEY = 'ys.fft.reportPaper.v1';

function loadPaper(): ReportPaper {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(FFT_REPORT_PAPER_KEY);
    return (REPORT_PAPERS as readonly string[]).includes(v ?? '') ? (v as ReportPaper) : 'a4';
  } catch {
    return 'a4';
  }
}

function savePaper(p: ReportPaper): void {
  try {
    localStorage.setItem(FFT_REPORT_PAPER_KEY, p);
  } catch {
    // Storage full or blocked: the choice still holds for this visit.
  }
}

/** A report's file as the dialog saves it (and, for the HTML, copies its text). */
export interface ReportFile {
  blob: Blob;
  text: string | null;
  filename: string;
  mime: string;
}

interface Made {
  fmt: ReportFormat;
  paper: ReportPaper;
  at: Date;
  layout: ReportLayout;
  html: string | null;
  file: ReportFile;
}

/** The preview canvas's longest side in device pixels (the dialog's figure preview's cap). */
const PREVIEW_MAX_SIDE = 2400;

export interface ExportReportProps {
  fmt: ReportFormat;
  result: AnalysisResult;
  view: FftView;
  words: FigureWords;
  plotTheme: PlotThemeId;
  /** The Figure group's setup: the figure's line width and publication font (the size is the report's). */
  setup: ExportSetup;
  /** Raised by the dialog to make the file again (after a cancel or a failure). */
  again: number;
  /** When the dialog asked for this report (`performance.now()`): the first file's wait counts from there. */
  askedAt: number;
  /** The file once made, null while it is being made. */
  onFile: (file: ReportFile | null) => void;
  onError: (err: unknown) => void;
}

const slugOf = (name: string): string => name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';

export default function ExportReport({ fmt, result, view, words, plotTheme, setup, again, askedAt, onFile, onError }: ExportReportProps) {
  const { t, locale } = useI18n();
  const [paper, setPaper] = useState<ReportPaper>(loadPaper);
  const choose = (p: ReportPaper) => {
    setPaper(p);
    savePaper(p);
  };
  const calls = useRef({ onFile, onError });
  calls.current = { onFile, onError };
  // The ask whose file was last shown: until a file answers it, every start (the words' registration changes `t` once
  // after the chunk arrives) counts from the ask.
  const used = useRef(0);
  const ask = useRef(askedAt);
  ask.current = askedAt;

  // The file: a turn after the format, the paper, the result or the figure's setup changes.
  const [made, setMade] = useState<Made | null>(null);
  useEffect(() => {
    let gone = false;
    setMade(null);
    calls.current.onFile(null);
    const w = t as Words;
    const asked = ask.current;
    const fresh = asked > 0 && asked !== used.current;
    const wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitData', { format: t(`fft.export.fmt.${fmt}`) }), format: fmt }, { cancel: () => {}, ...(fresh ? { startedAt: asked } : {}) });
    const handle: WaitLike = { progress: (d) => wait.progress(d), get cancelled() { return gone || wait.cancelled; } };
    const id = window.setTimeout(async () => {
      try {
        const at = new Date();
        const model = resultsModel(result, view, w, at, locale);
        const fig: ReportFigure = { result, view, words, theme: plotTheme, setup };
        const base = `${slugOf(result.datasetName)}_report`;
        let next: Made;
        if (fmt === 'report-pdf') {
          const r = await runSliced(waited(reportPdfShared(model, w, fig, paper), handle));
          const mime = 'application/pdf';
          next = { fmt, paper, at, layout: r.layout, html: null, file: { blob: new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: mime }), text: null, filename: `${base}.pdf`, mime } };
        } else {
          const r = await runSliced(waited(reportHtmlShared(model, w, fig, paper), handle));
          const mime = 'text/html;charset=utf-8';
          next = { fmt, paper, at, layout: r.layout, html: r.html, file: { blob: new Blob([r.html], { type: mime }), text: r.html, filename: `${base}.html`, mime } };
        }
        if (gone) return;
        used.current = asked;
        setMade(next);
        calls.current.onFile(next.file);
      } catch (err) {
        if (!gone) calls.current.onError(err);
      } finally {
        wait.end();
      }
    }, 0);
    return () => {
      gone = true;
      window.clearTimeout(id);
      wait.end();
    };
  }, [fmt, result, view, words, plotTheme, setup, paper, t, locale, again]);

  // The harness's hook (only when it set `window.__fft`, as ExportDialog's `exportData`): the file shown, its paper,
  // time and the PDF's fit.
  useEffect(() => {
    const h = (window as unknown as { __fft?: { exportReport?: unknown } }).__fft;
    if (h) h.exportReport = made ? { fmt: made.fmt, paper: made.paper, at: made.at.toISOString(), cut: made.layout.cut, figure: made.layout.figure, filename: made.file.filename } : null;
  }, [made]);

  // The PDF's preview: the page's display list, then the figure's own preview in its rectangle, drawn off screen and
  // shown at once.
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<Made | null>(null);
  useEffect(() => {
    if (!made || made.fmt !== 'report-pdf') return undefined;
    let gone = false;
    const wait = fftWaits.begin({ kind: 'export', name: t('fft.export.waitPreview') });
    const handle: WaitLike = { progress: (d) => wait.progress(d), get cancelled() { return gone; } };
    (async () => {
      try {
        const P = PAPER[made.paper];
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const s = Math.min((96 * dpr) / 72, PREVIEW_MAX_SIDE / P.h);
        await registerCanvasFaces(await loadPubFont(setup.pubFont || 'stix'));
        const off = document.createElement('canvas');
        off.width = Math.round(P.w * s);
        off.height = Math.round(P.h * s);
        const ctx = off.getContext('2d');
        if (!ctx || gone) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, off.width, off.height);
        ctx.setTransform(s, 0, 0, s, 0, 0);
        await runSliced(waited(drawDisplayListSteps(ctx, made.layout.list), handle));
        const R = made.layout.figure;
        const fs = reportFigureSetup(setup, R.w, R.h);
        const lay = exportLayout(fs);
        const fig = exportFigureOf(result, { ...view, tab: 'spectrum' }, words, plotTheme, lay);
        const img = await runSliced(waited(figurePreviewSteps(fig, fs, s * lay.ptPerUnit), handle));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (img) ctx.drawImage(img as CanvasImageSource, R.x * s, R.y * s, R.w * s, R.h * s);
        const c = canvas.current;
        if (gone || !c) return;
        c.width = off.width;
        c.height = off.height;
        c.style.maxWidth = `min(100%, ${Math.round((P.w * 96) / 72)}px)`;
        c.getContext('2d')?.drawImage(off, 0, 0);
        setDrawn(made);
      } catch {
        // A preview that cannot be drawn leaves the file as it is (the dialog still saves it).
      } finally {
        wait.end();
      }
    })();
    return () => {
      gone = true;
      wait.end();
    };
    // The preview follows the file (`made` carries the paper and the layout).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [made]);

  const pdf = fmt === 'report-pdf';
  const mine = made && made.fmt === fmt ? made : null;
  const cutRows = mine ? mine.layout.cut.harmonics + mine.layout.cut.spurs + mine.layout.cut.checks : 0;
  const ready = mine !== null && (pdf ? drawn === mine : true);
  return (
    <div
      className={x.report}
      data-testid="fft-export-report"
      data-format={fmt}
      data-paper={paper}
      data-file={mine?.file.filename ?? ''}
      data-preview={ready ? 'ready' : 'drawing'}
      data-cut={mine ? `${mine.layout.cut.harmonics},${mine.layout.cut.spurs},${mine.layout.cut.checks}` : ''}
    >
      <div className={styles.field}>
        <span id="fft-export-paper" className={styles.fieldLabel}>{t('fft.report.paper')}</span>
        <div className={styles.segmented} role="group" aria-labelledby="fft-export-paper">
          {REPORT_PAPERS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={paper === p}
              className={`${styles.segBtn} ${paper === p ? styles.segBtnActive : ''}`}
              onClick={() => choose(p)}
              data-testid={`fft-export-paper-${p}`}
            >
              {t(`fft.report.paper.${p}`)}
            </button>
          ))}
        </div>
      </div>
      <p className={styles.infoNote} data-testid="fft-export-report-about">{t(pdf ? 'fft.report.about' : 'fft.report.aboutHtml')}</p>
      {cutRows > 0 && (
        <p className={styles.infoNote} data-testid="fft-export-report-cut">{cutRows === 1 ? t('fft.report.cutOne') : t('fft.report.cut', { n: cutRows })}</p>
      )}
      <div className={x.reportFrame} data-paper={paper}>
        {pdf ? (
          <canvas ref={canvas} className={x.reportCanvas} role="img" aria-label={t('fft.report.previewPdf')} data-testid="fft-export-report-preview" style={drawn ? undefined : { visibility: 'hidden' }} />
        ) : (
          <iframe
            className={x.reportIframe}
            sandbox=""
            referrerPolicy="no-referrer"
            title={t('fft.report.previewHtml')}
            srcDoc={mine?.html ?? ''}
            data-testid="fft-export-report-frame"
          />
        )}
      </div>
    </div>
  );
}
