/**
 * E4b (D88, D90): the provider's file jobs for the Export tab's runner (lib/inl/exportTab/batch.ts): one job per
 * figure and checked format, each made from the figure's E2 input (`make`) with E3's look (look.ts), at the doc's page
 * setup and file settings:
 *
 * - PDF, SVG, PNG and JPG from one display list per figure (figures.ts; PNG with its pHYs DPI, JPG on white at the
 *   files' quality with its JFIF DPI, both at `files.dpi` over the setup's);
 * - Python (python.ts, saving `<stem>_matplotlib.pdf/.png` so running it never overwrites the drawn files; the data in
 *   `<stem>_matplotlib_data.csv` once the figure has more than `files.embedPoints` points), TikZ (tikz.ts, `.dat`
 *   tables past `files.embedPoints` rows) and the CSV of the plotted data (figCsv.ts, `files.csv`'s shape) from one
 *   `PyFigure` per figure.
 *
 * Jobs run figure by figure, so only the current figure's list and spec are held; the fonts and pdf-lib load inside
 * the first drawn job. Nothing here touches the DOM until a drawn job runs, so the code formats run in Node (checks).
 * `pdfJobs` and `bookCombine` make One PDF (pdfBook.ts).
 *
 * E5c: the files equal the Export tab's preview (Preview.tsx): the figure's own page (`FileFigure.setup`, its own size
 * as a Custom setup), its notes (look.ts `LookExtra.notes`), the legend measured on the canvas with the publication
 * font (`FilesContext.measureFor`, after `registerCanvasFaces`), and with the look's background none the paper and the
 * plots left clear in PDF, SVG and PNG (a JPG is always on white). A figure drawn without the look (the settling
 * chart, `plain`) has the drawn formats, and (K18b, BL489) the code formats from its `code` input without the look. E7a: the Python and TikZ files too are at the drawn files' size, text, line
 * width, font and DPI (figures.ts `codeSetup`), and draw the figure's notes with the page's marker words (`FileFigure.extra`).
 */
import { setupLayout, type ExportSetup } from '../../../lib/plotter/exportPresets';
import { LIGHT_THEME, type ChartTheme } from '../../../lib/inl/chart/theme';
import { figureCsv } from '../../../lib/inl/export/figCsv';
import { codeSetup, figureLayout, figureList, figurePdf, figurePng, figureSvg, layoutAtDpi, pubFont, type FigureLayout, type FigureSize, type FigureSource } from '../../../lib/inl/export/figures';
import { withJpgDpi } from '../../../lib/inl/export/jpgDpi';
import { pdfBook } from '../../../lib/inl/export/pdfBook';
import { withDpi } from '../../../lib/inl/export/pngDpi';
import type { PyExtras } from '../../../lib/inl/export/pyspec/common';
import { figureSpec, type FigureInput } from '../../../lib/inl/export/pyspec/index';
import type { PyFigure } from '../../../lib/inl/export/pyspec/types';
import { pythonScript, type PythonFile } from '../../../lib/inl/export/python';
import { isStackKind } from '../../../lib/inl/export/stack';
import { tikzFile } from '../../../lib/inl/export/tikz';
import { shapesPython, shapesTikz } from '../../../lib/inl/export/theoryCode';
import type { BatchFile, BatchJob, BatchOut } from '../../../lib/inl/exportTab/batch';
import type { ExportFigure, ExportFiles, ExportLook, FormatId } from '../../../lib/inl/exportTab/doc';
import type { NameValues } from '../../../lib/inl/exportTab/names';
import type { Measure, MoreLabel } from '../../../lib/inl/plot/legend';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import type { NoteOptions } from '../../../lib/inl/plot/annotate';
import type { DisplayList } from '../../../lib/plotter/scene/list';
import { registerCanvasFaces } from '../../../lib/plotter/fonts/load';
import { lookInput, lookSource, spotOf } from './look';

/** A figure to make files of. */
export interface FileFigure {
  figure: ExportFigure;
  /** Its name (the PDF's title, the scripts' comment, figures.tex's caption). */
  title: string;
  /** names.ts tokens (source, chart, code; session, preset and date are the same for the batch). */
  values: NameValues;
  /** The chart's own size in figure units (the Default preset's). */
  size: FigureSize;
  /** The E2 builder: the family's input at a theme and size (absent for a figure drawn without the look: `plain`). */
  make?(theme: ChartTheme, width: number, height: number): FigureInput;
  /** E6m: the markers' source and words (figureInput.ts `FigureMake.notes`). */
  noteOpts?: NoteOptions;
  /** E5c: a figure drawn without the look (the settling chart): its display list; drawn formats only. */
  plain?(theme: ChartTheme, width: number, height: number): DisplayList;
  /** K18b (BL489): a plain figure's family input for its Python, TikZ and CSV (no look; figureInput.ts `FigureMake.code`). */
  code?(theme: ChartTheme, width: number, height: number): FigureInput;
  /** K26b (BL896): a plain figure whose Python and TikZ are its drawn shapes (theoryCode.ts; the theory's figures, no CSV). */
  shapes?: boolean;
  /** E5c: the figure's own page (its own size as a Custom setup; absent: the look's). */
  setup?: ExportSetup;
  /** The notes and the legend's place for the Python and TikZ figures. */
  extra?: PyExtras;
  /** Weight for the time left (default 1). */
  weight?: number;
}

export interface FilesContext {
  look: ExportLook;
  files: ExportFiles;
  measure?: Measure;
  /** E5c: the legend's measure for the drawn theme (the preview's `legendMeasure`), over `measure`. */
  measureFor?(theme: ChartTheme): Measure | undefined;
  more?: MoreLabel;
  /** The status line's words for a step: format, figure number (1-based), figures, title. */
  label?: (format: FormatId, n: number, of: number, title: string) => string;
}

const enc = new TextEncoder();
const blobBytes = async (b: Blob): Promise<Uint8Array> => new Uint8Array(await b.arrayBuffer());
export const DRAWN = new Set<FormatId>(['pdf', 'svg', 'png', 'jpg']);
export { layoutAtDpi };
/** Background none: the paper and the plots unpainted (as the preview, matplotlib's `transparent=True`). */
const CLEAR = { bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' };

/** The figure's Python/TikZ/CSV spec with the look, at its page's size (the print colours). K27b (BL893): a stack's
 *  legend is placed where the drawn figure has it, its words measured by `ctx` as the drawn files' (else estimated). */
export function fileSpec(f: FileFigure, look: ExportLook, ctx?: Pick<FilesContext, 'measure' | 'measureFor' | 'more'>): PyFigure {
  const lay = figureLayout(f.setup ?? look.setup, f.size);
  if (!f.make) {
    if (f.code) return figureSpec(f.code(LIGHT_THEME, lay.widthU, lay.heightU), f.extra ?? {});
    throw new Error('This figure has no data spec');
  }
  const fi = lookInput(f.make(LIGHT_THEME, lay.widthU, lay.heightU), f.figure, look);
  const spot = fi.family === 'stack' ? spotOf(fi, ctx?.measureFor?.(LIGHT_THEME) ?? ctx?.measure, ctx?.more) : null;
  return figureSpec(fi, spot ? { ...f.extra, spot } : (f.extra ?? {}));
}

/** K18c (BL452): the figure's Python file as its Python job writes it (`<stem>_matplotlib`, the drawn files' page, text
 *  and DPI), its data always embedded: a chart of the session script (sessionPy.ts). */
export function pythonFile(f: FileFigure, ctx: FilesContext, stem: string): PythonFile {
  const fig = fileSpec(f, ctx.look, ctx);
  return pythonScript(fig, codeSetup(f.setup ?? ctx.look.setup, f.size, ctx.files.dpi, fig.tickSize), { stem: `${stem}_matplotlib`, title: f.title, embedLimit: Number.MAX_SAFE_INTEGER });
}

/** The points a spec draws (for `embedPoints`). */
export function specPoints(fig: PyFigure): number {
  let n = 0;
  for (const p of fig.panels) for (const s of p.series) {
    if (s.kind === 'mesh') n += s.rows.length * s.x.length;
    else if (s.kind === 'step') n += s.y.length;
    else if ('x' in s && typeof s.x !== 'number') n += s.x.length;
  }
  return n;
}

/** One figure's makers: the list and spec made once, on the first job that needs them. */
function figureMaker(f: FileFigure, ctx: FilesContext) {
  const page = f.setup ?? ctx.look.setup;
  const clear = ctx.look.background === 'none';
  let drawn: Promise<{ lay: FigureLayout; list: ReturnType<typeof figureList>; set: Awaited<ReturnType<typeof pubFont>> }> | null = null;
  let spec: PyFigure | null = null;
  const draw = () =>
    (drawn ??= (async () => {
      const lay = layoutAtDpi(figureLayout(page, f.size), ctx.files.dpi);
      const set = await pubFont(lay.font);
      const theme: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css, ...(clear ? CLEAR : {}) };
      if (ctx.measureFor) await registerCanvasFaces(set);
      const measure = ctx.measureFor?.(theme) ?? ctx.measure;
      const { make, plain } = f;
      let src: FigureSource;
      if (make) src = lookSource(make, f.figure, ctx.look, f.size, measure, ctx.more, { notes: f.figure.notes as readonly InlNote[], noteOpts: f.noteOpts });
      else if (plain) src = { size: f.size, build: (th, s) => plain(th, s.width, s.height) };
      else throw new Error('A figure needs make or plain');
      return { lay, set, list: figureList(src, theme, lay) };
    })());
  // K27b (BL893): a stack's legend measured in the drawn files' font, so the scripts have it where those do.
  const pyFig = async (): Promise<PyFigure> => {
    if (spec) return spec;
    let measure = ctx.measure;
    if (ctx.measureFor && isStackKind(f.figure.kind)) {
      const set = await pubFont(figureLayout(page, f.size).font);
      await registerCanvasFaces(set);
      measure = ctx.measureFor({ ...LIGHT_THEME, sans: set.css, mono: set.css }) ?? measure;
    }
    return (spec = fileSpec(f, ctx.look, { measure, more: ctx.more }));
  };
  // E7a: the scripts at the drawn files' size, text and DPI (the Default preset's 608 × 352 pt at 180 DPI too).
  const pySetup = (fig: PyFigure): ExportSetup => codeSetup(page, f.size, ctx.files.dpi, fig.tickSize);

  return async (format: FormatId, stem: string): Promise<BatchFile[]> => {
    if (DRAWN.has(format)) {
      const { lay, set, list } = await draw();
      if (format === 'svg') return [{ name: `${stem}.svg`, data: figureSvg(list, set, lay.ptPerUnit) }];
      if (format === 'pdf') return [{ name: `${stem}.pdf`, data: await figurePdf(list, set, f.title, lay.ptPerUnit) }];
      if (format === 'png') return [{ name: `${stem}.png`, data: withDpi(await blobBytes(await figurePng(list, set, lay.pngScale, 'image/png', undefined, !clear)), lay.dpi) }];
      return [{ name: `${stem}.jpg`, data: withJpgDpi(await blobBytes(await figurePng(list, set, lay.pngScale, 'image/jpeg', ctx.files.jpgQuality)), lay.dpi) }];
    }
    if (f.shapes && f.plain && !f.code) {
      // K26b (BL896): the list at the page's size and line width (as the drawn files, without the fonts: the scripts
      // name their own), written as shapes.
      const plain = f.plain;
      const lay = layoutAtDpi(figureLayout(page, f.size), ctx.files.dpi);
      const theme: ChartTheme = { ...LIGHT_THEME, ...(clear ? CLEAR : {}) };
      const list = figureList({ size: f.size, build: (th, s) => plain(th, s.width, s.height) }, theme, lay);
      if (format === 'python') return [{ name: `${stem}_matplotlib.py`, data: shapesPython(list, lay, { stem: `${stem}_matplotlib`, title: f.title, clear }) }];
      return [{ name: `${stem}.tex`, data: shapesTikz(list, lay, { stem, title: f.title, clear }) }];
    }
    const fig = await pyFig();
    if (format === 'python') {
      const py = pythonScript(fig, pySetup(fig), { stem: `${stem}_matplotlib`, title: f.title, embedLimit: specPoints(fig) <= ctx.files.embedPoints ? Number.MAX_SAFE_INTEGER : 0 });
      return [{ name: `${py.stem}.py`, data: py.script }, ...(py.csv !== null && py.csvName ? [{ name: py.csvName, data: py.csv }] : [])];
    }
    if (format === 'tikz') {
      const tz = tikzFile(fig, setupLayout(pySetup(fig), fig.width / fig.height), { stem, title: f.title, inlineLimit: ctx.files.embedPoints });
      return [{ name: `${tz.stem}.tex`, data: tz.tex }, ...tz.dat.map((d) => ({ name: d.name, data: d.text }))];
    }
    return [{ name: `${stem}.csv`, data: enc.encode(figureCsv(fig, ctx.files.csv).text) }];
  };
}

/** The jobs of `figures` in `formats` (default: the checked ones), figure by figure in the formats' order. */
export function fileJobs(figures: readonly FileFigure[], ctx: FilesContext, formats: readonly FormatId[] = ctx.files.formats): BatchJob[] {
  const jobs: BatchJob[] = [];
  figures.forEach((f, i) => {
    const make = figureMaker(f, ctx);
    for (const format of formats) {
      if (!f.make && !f.code && !(f.shapes && format !== 'csv') && !DRAWN.has(format)) continue;
      jobs.push({
        figure: i,
        format,
        label: ctx.label?.(format, i + 1, figures.length, f.title) ?? `${format.toUpperCase()} ${i + 1} of ${figures.length}: ${f.title}`,
        weight: f.weight ?? 1,
        run: (stem) => make(format, stem),
      });
    }
  });
  return jobs;
}

/** One PDF: a PDF job per figure; `bookCombine` puts their pages in one document. */
export const pdfJobs = (figures: readonly FileFigure[], ctx: FilesContext): BatchJob[] => fileJobs(figures, ctx, ['pdf']);

/** The runner's `combine` for One PDF: the pages of every PDF made, in order, as `name`. */
export const bookCombine =
  (name: string, title: string) =>
  async (files: readonly BatchOut[], step: () => Promise<void>): Promise<{ name: string; data: Uint8Array }> => ({
    name,
    data: await pdfBook(
      files.filter((f) => f.format === 'pdf').map((f) => f.data),
      { title, onPage: step }
    ),
  });
