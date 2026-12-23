/**
 * E5c (D88, D90–D92): the Export tab's files, the clipboard and the code views, loaded with `await import` by
 * Outputs.tsx and CodeView.tsx on the first Save, Copy, code view or data row (so the part `exportTab` stays light and
 * the first load gains nothing). Every figure is made as the preview draws it (figureInput.ts `figureMake` (for the theory's figures too: K19c, folded in by K26b), `ownSetup`
 * and `ownSize`, the Sweep's lanes asked at the figure's size with its own `SweepRequests`, the legend measured by
 * `legendMeasure` with the publication font, the notes and the clear background: files.ts), then run through E4b's
 * runner (lib/inl/exportTab/batch.ts): Save (the chosen figure in the checked formats: one file as it is, several as a
 * ZIP), Save all as a ZIP of the checked figures, One PDF; a figure whose source is gone is left out and counted.
 * Cancel stops at the next step and nothing is saved. The data and documents rows save through exportRun.ts with the
 * row's own source (`saveData`), never the Analyser's.
 */
import { isStackKind } from '../../../lib/inl/export/stack';
import { runBatch, type BatchProgress, type BatchRun } from '../../../lib/inl/exportTab/batch';
import { batchOf, figureOf, PAIR_ID, type ExportDoc, type ExportFigure, type FormatId, type SourceRef } from '../../../lib/inl/exportTab/doc';
import { fileStem, localDate, safeStem, zipName } from '../../../lib/inl/exportTab/names';
import { figureCsv } from '../../../lib/inl/export/figCsv';
import { figureLayout } from '../../../lib/inl/export/figures';
import { triggerDownload } from '../../../lib/plotter/exportBasics';
import type { TFunc } from '../../../lib/ui/i18n';
import type { AdcShown } from '../adcView';
import * as run from '../exportRun';
import { legendMeasure, legendMore } from '../plotLooks';
import type { ResultSource } from '../resultSources';
import type { InlSession } from '../useInlSession';
import { isTheoryKind } from '../../../lib/inl/export/theoryDraw';
import { settlingLoad } from './inputs/settling';
import { theoryLoad, theoryReady } from './theory';
import { followPage } from './pageCodes';
import { figureMake, ownSetup, ownSize, sweepRange, sweepTraces, type FigureEnv } from './figureInput';
import { autoNameWith, FORMAT_NAME, nameValues } from './fileNames';
import { figLinkText, FIG_LINK_KEY, FIG_LINK_MAX_CHARS } from '../../../lib/inl/export/figLink';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import { bookCombine, fileJobs, fileSpec, pdfJobs, type FileFigure, type FilesContext } from './files';
import { SweepRequests } from './inputs/sweep';

/** What the tab needs to make files. */
export interface SaveEnv {
  doc: ExportDoc;
  env: FigureEnv;
  t: TFunc;
  /** The session's stem (fileNames.ts `sessionStem`). */
  session: string;
}

/** A step of a save for the toolbar's line and the status line. */
export interface SaveProgress {
  label: string;
  /** The share done (0–1), null while it cannot be counted. */
  share: number | null;
  step: number;
  steps: number;
  bytes: number;
  leftMs: number | null;
}

export type SaveOutcome =
  | { k: 'saved'; name: string; skipped: number }
  | { k: 'cancelled' }
  | { k: 'none' }
  | { k: 'plain'; name: string };

export interface SaveRun {
  result: Promise<SaveOutcome>;
  cancel(): void;
}

const MIME: Record<string, string> = { pdf: 'application/pdf', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', py: 'text/x-python', tex: 'application/x-tex', csv: 'text/csv', zip: 'application/zip' };
const mimeOf = (name: string): string => MIME[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
const dec = new TextDecoder();
const textOf = (d: Uint8Array | string): string => (typeof d === 'string' ? d : dec.decode(d));

/**
 * A yield between the runner's steps that lets the page draw: a macrotask (`scheduler.yield`'s continuation would run
 * before React's updates, so the wait line and Cancel never showed), and a frame every 100 ms or so (or 50 ms where no
 * frame comes, a hidden tab).
 */
function yieldForPaint(): () => Promise<void> {
  let last = performance.now();
  return () =>
    new Promise<void>((resolve) => {
      if (performance.now() - last < 100) {
        window.setTimeout(resolve, 0);
        return;
      }
      last = performance.now();
      let done = false;
      const go = () => {
        if (done) return;
        done = true;
        window.setTimeout(resolve, 0);
      };
      requestAnimationFrame(go);
      window.setTimeout(go, 50);
    });
}

/** The files' context: the doc's look and file settings, the preview's legend measure, the steps' words. */
export function filesCtx(se: SaveEnv): FilesContext {
  return {
    look: se.doc.look,
    files: se.doc.files,
    measureFor: legendMeasure,
    more: legendMore(),
    label: (format, n, of, title) => se.t('inl.xt.w.step', { format: FORMAT_NAME[format], n, of, title }),
  };
}

/** `fig` as a file figure (null when its source is gone or gives nothing), with the Sweep's `lanes` when it is one. */
export function fileFigure(given: ExportFigure, se: SaveEnv, lanes: Parameters<typeof figureMake>[2], date: string): FileFigure | null {
  // K23: an ADC figure's codes as the page shows them, in every file.
  const fig = followPage(given, se.env.adc);
  const made = figureMake(fig, se.env, lanes, se.doc.look);
  if (typeof made === 'string') return null;
  const base = { figure: fig, title: fig.name, values: nameValues(fig, se.doc, se.session, se.t, date), size: made.size, setup: fig.size || isStackKind(fig.kind) || isTheoryKind(fig.kind) ? ownSetup(se.doc.look.setup, fig, se.doc.look) : undefined };
  // E7a: the notes and the marker words for the Python and TikZ specs too, as the drawn files have them.
  const n = 'make' in made ? made.notes : undefined;
  const extra = { notes: fig.notes as readonly InlNote[], ...(n ? { unit: n.unit, label: n.label, placeholder: n.placeholder } : {}) };
  return 'make' in made ? { ...base, make: made.make, noteOpts: n, extra } : { ...base, plain: made.build, code: made.code, shapes: made.shapes, extra };
}

/** The Sweep's lanes of a Sweep figure at its size (its own request; null for any other figure or when cancelled). */
async function lanesOf(fig: ExportFigure, se: SaveEnv, req: () => SweepRequests) {
  // K19c (BL478): a theory figure's data and words are loaded here, as a Sweep figure's lanes are asked.
  if (fig.source.kind === 'theory') {
    await theoryLoad([fig.kind]);
    return null;
  }
  await settlingLoad(se.env.x, fig);
  if (fig.source.kind !== 'sweep' || !se.env.x.logs?.logs.length) return null;
  const lay = figureLayout(ownSetup(se.doc.look.setup, fig), ownSize(fig));
  return req().lanes(se.env.x, { traces: sweepTraces(fig.options), range: sweepRange(fig.options), width: lay.widthU, height: lay.heightU, t: se.t });
}

/**
 * Save (`save`: the chosen figure in the checked formats), Save all (`zip`: the checked figures) or One PDF (`book`),
 * the file downloaded at the end; `onProgress` before each step.
 */
export function startSave(what: 'save' | 'zip' | 'book', se: SaveEnv, onProgress: (p: SaveProgress) => void): SaveRun {
  let cancelled = false;
  let batch: BatchRun | null = null;
  let sweep: SweepRequests | null = null;
  const req = () => (sweep ??= new SweepRequests());
  const { t, doc } = se;
  const result = (async (): Promise<SaveOutcome> => {
    const chosen = figureOf(doc, doc.selected);
    const figs = what === 'save' ? (chosen ? [chosen] : []) : batchOf(doc);
    if (!figs.length) return { k: 'none' };
    const date = localDate(new Date());
    const ffs: FileFigure[] = [];
    let skipped = 0;
    for (const fig of figs) {
      if (fig.source.kind === 'sweep') onProgress({ label: t('inl.xt.w.lanes', { name: fig.name }), share: null, step: 0, steps: 0, bytes: 0, leftMs: null });
      else if (fig.source.kind === 'theory' && !theoryReady([fig.kind])) onProgress({ label: t('inl.xt.w.theory'), share: null, step: 0, steps: 0, bytes: 0, leftMs: null });
      const lanes = await lanesOf(fig, se, req);
      if (cancelled) return { k: 'cancelled' };
      const ff = fileFigure(fig, se, lanes, date);
      if (ff) ffs.push(ff);
      else skipped++;
    }
    const ctx = filesCtx(se);
    const jobs = what === 'book' ? pdfJobs(ffs, ctx) : fileJobs(ffs, ctx);
    if (!jobs.length) return ffs.length ? { k: 'plain', name: ffs[0].title } : { k: 'none' };
    const last = what === 'book' ? 'inl.xt.w.book' : 'inl.xt.w.zip';
    const plan = {
      figures: ffs.map((f) => ({ values: f.values, title: f.title })),
      jobs,
      pattern: doc.files.namePattern,
      layout: doc.files.zip,
      zipName: what === 'save' ? `${fileStem(doc.files.namePattern, ffs[0].values)}.zip` : zipName(se.session),
      // One figure's Save: its own files only (one file as it is), no figures.tex or make_all.py.
      extras: what !== 'save',
      ...(what === 'book' ? { combine: bookCombine(`${safeStem(se.session, 'inl')}_figures.pdf`, se.session) } : {}),
    };
    const first = jobs[0];
    batch = runBatch(plan, (p: BatchProgress) => {
      if (p.done) return;
      const label = p.label ?? t(last, { n: what === 'book' ? ffs.length : p.files });
      onProgress({ label: p.step === 0 && first && /^(pdf|svg|png|jpg)$/.test(first.format) ? t('inl.xt.w.fonts', { step: label }) : label, share: p.steps ? p.step / p.steps : null, step: p.step, steps: p.steps, bytes: p.bytes, leftMs: p.leftMs });
    }, { yieldNow: yieldForPaint() });
    if (cancelled) batch.cancel();
    const r = await batch.result;
    if (!r || cancelled) return { k: 'cancelled' };
    triggerDownload(new Blob([r.data as Uint8Array<ArrayBuffer>], { type: mimeOf(r.name) }), r.name, mimeOf(r.name));
    return { k: 'saved', name: r.name, skipped };
  })();
  return {
    result,
    cancel() {
      cancelled = true;
      sweep?.cancel();
      batch?.cancel();
    },
  };
}

/** The chosen figure as a file figure, its lanes asked (null: none chosen, or its source gone). */
async function chosenFigure(se: SaveEnv): Promise<FileFigure | null> {
  const fig = figureOf(se.doc, se.doc.selected);
  if (!fig) return null;
  const req = new SweepRequests();
  return fileFigure(fig, se, await lanesOf(fig, se, () => req), localDate(new Date()));
}

/** A code format's files of the chosen figure: the main text and the names of the files beside it. */
export interface CodeText {
  name: string;
  text: string;
  beside: string[];
}

/** The chosen figure's Python, TikZ or CSV file as the Save writes it; 'plain' for a figure drawn only, null for none. */
export async function codeText(format: 'python' | 'tikz' | 'csv', se: SaveEnv): Promise<CodeText | 'plain' | null> {
  const ff = await chosenFigure(se);
  if (!ff) return null;
  // K26b (BL596): a theory figure's Python and TikZ are its drawn shapes (no CSV).
  if (!ff.make && !ff.code && !(ff.shapes && format !== 'csv')) return 'plain';
  const [job] = fileJobs([ff], filesCtx(se), [format]);
  const files = await job.run(fileStem(se.doc.files.namePattern, ff.values));
  return { name: files[0].name, text: textOf(files[0].data), beside: files.slice(1).map((f) => f.name) };
}

export type CopyKind = 'png' | 'svg' | 'python' | 'tikz' | 'data' | 'link';

/** What Copy puts on the clipboard: its type and contents, and the file a script reads beside it (null: none). */
export interface CopyOut {
  type: 'image/png' | 'text/plain';
  blob: Blob;
  beside: string | null;
  name: string;
  /** K19b (BL494): the link's figures part is past `FIG_LINK_MAX_CHARS` (nothing copied). */
  tooLong?: number;
}

/**
 * K19b (BL494): the page's address with the settings link's `#inl=` (when it fits its 4 kB) and the figures as
 * `&inlx=` (figLink.ts: no log or file name, defaults left out, deflated); `tooLong` past `FIG_LINK_MAX_CHARS`.
 */
export async function figuresLink(se: SaveEnv): Promise<{ link: string; chars: number } | { tooLong: number }> {
  const text = await figLinkText(se.doc, autoNameWith(se.t));
  if (text.length > FIG_LINK_MAX_CHARS) return { tooLong: text.length };
  const settings = run.settingsLink(se.env.x);
  const base = settings ?? `${location.origin}${location.pathname}`;
  const link = `${base}${settings ? '&' : '#'}${FIG_LINK_KEY}=${text}`;
  return { link, chars: text.length };
}

/** The chosen figure as Copy gives it (null: no figure, or one without this kind). */
export async function copyOut(kind: CopyKind, se: SaveEnv): Promise<CopyOut | null> {
  if (kind === 'link') {
    if (!se.doc.figures.length) return null;
    const l = await figuresLink(se);
    if ('tooLong' in l) return { type: 'text/plain', blob: new Blob([]), beside: null, name: '', tooLong: l.tooLong };
    return { type: 'text/plain', blob: new Blob([l.link], { type: 'text/plain' }), beside: null, name: String(se.doc.figures.length) };
  }
  const ff = await chosenFigure(se);
  if (!ff || (!ff.make && !ff.code && !(ff.shapes && kind !== 'data') && kind !== 'png' && kind !== 'svg')) return null;
  const ctx = filesCtx(se);
  const stem = fileStem(se.doc.files.namePattern, ff.values);
  if (kind === 'data') {
    const text = figureCsv(fileSpec(ff, se.doc.look), se.doc.files.csv, '\t').text;
    return { type: 'text/plain', blob: new Blob([text], { type: 'text/plain' }), beside: null, name: ff.title };
  }
  const format: FormatId = kind;
  const [job] = fileJobs([ff], ctx, [format]);
  const files = await job.run(stem);
  if (kind === 'png') return { type: 'image/png', blob: new Blob([files[0].data as Uint8Array<ArrayBuffer>], { type: 'image/png' }), beside: null, name: ff.title };
  return { type: 'text/plain', blob: new Blob([textOf(files[0].data)], { type: 'text/plain' }), beside: files[1]?.name ?? null, name: ff.title };
}

/** The session's parts a data row saves from. */
export interface DataEnv {
  x: InlSession;
  sources: readonly ResultSource[];
  adc: readonly AdcShown[];
  t: TFunc;
  lang: string;
}

/** The logs a DAC source stands for (the pair: P and N). */
const logsOf = (x: InlSession, ref: SourceRef): string[] => (ref.id === PAIR_ID ? (x.pairKey?.split('|') ?? []) : [ref.id]);

/** A data or document row saved with its own source (`ref` null: every log or source); `sep` a tab for the Codes
 *  and ADC tables' TSV; `long` the longer report (K17). Returns the file's name. */
export async function saveData(kind: string, ref: SourceRef | null, d: DataEnv, sep: ',' | '	' = ',', long = false): Promise<string> {
  const { x, sources, adc, t, lang } = d;
  const dac = ref && ref.kind === 'dac' ? sources.find((s) => (ref.id === PAIR_ID ? s.id === 'pair' : s.id === ref.id)) : undefined;
  const a = ref && ref.kind === 'adc' ? adc.find((q) => q.id === ref.id) : undefined;
  const only = ref && ref.kind === 'dac' ? { logs: logsOf(x, ref), stem: dac?.name ?? ref.name } : undefined;
  switch (kind) {
    case 'codes-csv':
      if (!dac) throw new Error('no source');
      return run.saveCodes(x, dac, sep);
    case 'adc-codes-csv':
      if (!a) throw new Error('no source');
      return run.saveAdcCodes(a, sep);
    case 'adc-hist-csv':
      if (!a) throw new Error('no source');
      return run.saveAdcHist(a, ',');
    case 'adc-results-csv':
      if (!a?.result) throw new Error('no source');
      return run.saveAdcResults(a, t, sep);
    case 'adc-steps-csv':
      if (!a?.result?.stepped) throw new Error('no source');
      return run.saveAdcSteps(a, sep);
    case 'adc-script':
      if (!a?.result) throw new Error('no source');
      return run.saveAdcScript(a);
    case 'visits-csv':
      return run.saveVisits(x, only);
    case 'runs-csv':
      return run.saveRuns(x, only);
    case 'levels-csv':
      return run.saveLevels(x, sources, only);
    case 'drift-csv':
      if (!dac?.drift) throw new Error('no drift model');
      return run.saveDrift(x, dac);
    case 'numpy-script':
      return run.saveScript(x, only);
    case 'report-pdf':
    case 'report-html': {
      const format = kind === 'report-pdf' ? 'pdf' : 'html';
      // K17 (BL278): `long` the longer report, chosen on the report's rows.
      if (!ref) return run.saveReport(x, sources, adc, format, t, lang, undefined, long);
      return run.saveReport(x, dac ? [dac] : [], a ? [a] : [], format, t, lang, dac?.name ?? a?.name ?? ref.name, long);
    }
    default:
      throw new Error(`unknown item ${kind}`);
  }
}
