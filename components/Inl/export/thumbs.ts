/**
 * K19a (BL495): a figure of the Export tab drawn small for the contact sheet (ContactSheet.tsx), the same way the
 * preview draws it (Preview.tsx): its own page (`ownSetup`, `ownSize`; K19c: through theory.ts, which answers for the theory's figures), the publication font, E2's input for its source
 * and kind (`figureMake`), E3's look (`lookSource` with the notes), `figureList`; then the list painted on a canvas of
 * the thumbnail's size. A Sweep figure asks the worker for its lanes first (its own `SweepRequests`, one ask at a time).
 * Plain TypeScript; the part `exportTab`.
 */
import { LIGHT_THEME, type ChartTheme } from '../../../lib/inl/chart/theme';
import type { FigureLayout, FigureSource } from '../../../lib/inl/export/figures';
import type { ExportFigure, ExportLook } from '../../../lib/inl/exportTab/doc';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import { registerCanvasFaces } from '../../../lib/plotter/fonts/load';
import { drawDisplayList } from '../../../lib/plotter/scene/canvas';
import type { DisplayList } from '../../../lib/plotter/scene/list';
import { legendMeasure, legendMore } from '../plotLooks';
import { settlingLoad } from './inputs/settling';
import { theoryLoad } from './theory';
import { followPage } from './pageCodes';
import { figureMake, ownSetup, ownSize, sweepRange, sweepTraces, type FigureEnv } from './figureInput';
import type { SweepRequests } from './inputs/sweep';
import { lookSource } from './look';

type FiguresMod = typeof import('../../../lib/inl/export/figures');
let figuresMod: Promise<FiguresMod> | null = null;
// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const loadFigures = (): Promise<FiguresMod> => (figuresMod ??= import('../../../lib/inl/export/figures').catch((e: unknown) => {
  figuresMod = null;
  throw e;
}));

/** The thumbnails' width in CSS px (the sheet's grid cell). */
export const THUMB_W = 220;

/** FNV-1a of `text`, 8 hex digits: a figure's drawing key (the figure, the look and the session's generation). */
export function thumbSig(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The thumbnail's CSS size for a page of `widthPt` × `heightPt` (as wide as the cell, at most 1.2 times as high). */
export function thumbSize(widthPt: number, heightPt: number, width = THUMB_W): { w: number; h: number } {
  const a = widthPt > 0 && heightPt > 0 ? heightPt / widthPt : 0.6;
  const h = Math.min(width * 1.2, width * a);
  return { w: Math.round(h / a), h: Math.round(h) };
}

export type ThumbOutcome = { k: 'drawn'; lay: FigureLayout } | { k: 'gone' } | { k: 'empty' } | { k: 'cancelled' };

/** The figure's display list at its page, or why it has none. `live()` false: stop (a newer drawing won). */
async function figureListOf(given: ExportFigure, look: ExportLook, env: FigureEnv, sweep: SweepRequests, live: () => boolean): Promise<{ list: DisplayList; lay: FigureLayout } | 'gone' | 'empty' | 'cancelled'> {
  const figure = followPage(given, env.adc);
  const m = await loadFigures();
  const lay = m.figureLayout(ownSetup(look.setup, figure, look), ownSize(figure, look));
  const set = await m.pubFont(lay.font);
  await registerCanvasFaces(set);
  if (!live()) return 'cancelled';
  let lanes = null;
  if (figure.source.kind === 'sweep' && env.x.logs?.logs.length) {
    lanes = await sweep.lanes(env.x, { traces: sweepTraces(figure.options), range: sweepRange(figure.options), width: lay.widthU, height: lay.heightU, t: env.t });
    if (!lanes || !live()) return 'cancelled';
  }
  // K19c (BL478): a theory figure's data and words first (one load per module, kept).
  if (figure.source.kind === 'theory') {
    await theoryLoad([figure.kind]);
    if (!live()) return 'cancelled';
  }
  await settlingLoad(env.x, figure);
  if (!live()) return 'cancelled';
  const made = figureMake(figure, env, lanes, look);
  if (typeof made === 'string') return made;
  const clear = look.background === 'none' ? { bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' } : {};
  const theme: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css, ...clear };
  let src: FigureSource;
  if ('make' in made) src = lookSource(made.make, figure, look, made.size, legendMeasure(theme), legendMore(), { notes: figure.notes as readonly InlNote[], noteOpts: made.notes });
  else {
    const plain = made.build;
    src = { size: made.size, build: (th, s) => plain(th, s.width, s.height) };
  }
  return { list: m.figureList(src, theme, lay), lay };
}

/** Draws `figure` on `canvas` at the thumbnail's size (`THUMB_W` wide, its page's aspect). */
export async function drawThumb(canvas: HTMLCanvasElement, figure: ExportFigure, look: ExportLook, env: FigureEnv, sweep: SweepRequests, live: () => boolean): Promise<ThumbOutcome> {
  const r = await figureListOf(figure, look, env, sweep, live);
  if (r === 'cancelled' || !live()) return { k: 'cancelled' };
  if (r === 'gone' || r === 'empty') return { k: r };
  const { list, lay } = r;
  const { w, h } = thumbSize(lay.widthPt, lay.heightPt);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { k: 'cancelled' };
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (look.background !== 'none') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.setTransform(canvas.width / list.width, 0, 0, canvas.height / list.height, 0, 0);
  drawDisplayList(ctx, list);
  return { k: 'drawn', lay };
}
