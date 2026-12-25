/**
 * What a theory figure's marks are drawn with in the Export tab (K19c, BL478; split from theoryDraw.ts by K27b): the
 * print colours, Kit's classes as widths, dashes and fills (`rolePaint`), a look's palette on them, and the display
 * list's primitives (paths, circles, texts placed in a panel). K27b (BL803): a palette's dash and marker cycle on the
 * data colours (`lookPaint`, `markerPoly`): Greyscale and Black tell the lines apart by dash (the accent's wider), the
 * points by shape (the accent's a diamond) and the areas by tint or outline; a coloured palette's second round of
 * colours takes its dashes. Framework-free; the part `exportTab` and the unit tests.
 */
import { font, type ChartTheme } from '../chart/theme';
import type { DLPath, DLStroke, DLText } from '../../plotter/scene/list';
import type { MarkerShape } from '../../plotter/types';
import { DEFAULT_PALETTES } from '../../ui/swatches';
import type { FrameMode, GridMode, LegendLook, TickMode } from '../exportTab/doc';
import { GREYS, paletteOf, type PaletteEntry, type PaletteId } from '../exportTab/palettes';
import type { Role, TextItem, Tone } from '../theory/frame';

/** The analyser's log order (components/Inl/format.ts LOG_COLOURS) as slots of DEFAULT_PALETTES, as Kit.tsx. */
const LOG_SLOTS = [4, 5, 2, 6, 0, 1, 3, 7] as const;
/** The light theme's data colours `--fig-c0` … `--fig-c7`, the print colours of the theory's figures. */
export const THEORY_COLOURS: readonly string[] = LOG_SLOTS.map((s) => DEFAULT_PALETTES.light[s]);
/** The studio's light `--pl-ink-3` (StudioTokens.module.css) and the site's light `--ds-bad`. */
const INK3 = '#526075';
const BAD = '#dc2626';

// ---- Looks (Kit.tsx's classes, styles/InlTheoryFig.module.css) ----

export interface Paint {
  fill?: string;
  stroke?: { colour: string; width: number; dash?: number[] };
  alpha?: number;
}

/** The print colours: the theme's ink, ink-2, grid, axis and accent, the light data colours. */
export interface TheoryInk {
  ink: string;
  ink2: string;
  ink3: string;
  grid: string;
  axis: string;
  canvas: string;
  accent: string;
  bad: string;
  data: readonly string[];
}

/** K26b (BL896): what of the Export tab's look a theory figure takes (`auto` or absent: the Theory tab's own). */
export interface TheoryLook {
  palette?: PaletteId;
  grid?: GridMode;
  frame?: FrameMode;
  ticks?: TickMode;
  /** K27b (BL803): the legend (the figure's own, or the look's). */
  legend?: LegendLook;
}

/** K26b: the data colours in a look's palette (the analyser's: the Theory tab's own; a palette's grey or black entries
 *  stand in for the colours in order). */
export function lookColours(look: TheoryLook | undefined): readonly string[] {
  const id = look?.palette ?? 'analyser';
  if (id === 'analyser') return THEORY_COLOURS;
  return paletteOf(id, THEORY_COLOURS.length).map((e, i) => e.colour ?? THEORY_COLOURS[i]);
}

/** The palettes without colours: marks are told apart by dash, shape and tint. */
export const isMono = (look: TheoryLook | undefined): boolean => look?.palette === 'grey' || look?.palette === 'black';

export function theoryInk(th: ChartTheme, look?: TheoryLook): TheoryInk {
  const ink: TheoryInk = { ink: th.ink, ink2: th.ink2, ink3: INK3, grid: th.grid, axis: th.axis, canvas: th.plot, accent: th.accent, bad: BAD, data: lookColours(look) };
  // Greyscale and Black: the accent and the faults in black too, as the charts' guides go grey or black.
  // K27b (BL803): the muted marks (the ideal, a guide) too, grey or black.
  if (isMono(look)) return { ...ink, accent: '#000000', bad: '#000000', ink3: look?.palette === 'black' ? '#000000' : GREYS[1] };
  return ink;
}

const toneOf = (ink: TheoryInk, tone: Tone | undefined): string => (tone === 'accent' ? ink.accent : tone === 'bad' ? ink.bad : tone === 'muted' ? ink.ink3 : ink.ink);

/** A mark's colour (Kit's `--k`): a data colour by index, or a tone. */
export const markColour = (ink: TheoryInk, it: { c?: number; tone?: Tone }): string => (it.c !== undefined ? ink.data[((it.c % ink.data.length) + ink.data.length) % ink.data.length] : toneOf(ink, it.tone));

/** What role `role` draws with, colour `k` (the CSS of each class). */
export function rolePaint(role: Role, k: string, ink: TheoryInk): Paint {
  switch (role) {
    case 'line':
      return { stroke: { colour: k, width: 1.75 } };
    case 'dash':
      return { stroke: { colour: k, width: 1.5, dash: [5, 3] } };
    case 'dotted':
      // Round caps of a 0.5 dash make dots in the page; butt caps need a longer dash.
      return { stroke: { colour: k, width: 1.5, dash: [1.5, 2] } };
    case 'ring':
    case 'arrow':
    case 'brace':
      return { stroke: { colour: k, width: 1.25 } };
    case 'cross':
      return { stroke: { colour: k, width: 1.5 } };
    case 'errbar':
      return { stroke: { colour: k, width: 1 } };
    case 'dot':
      return { fill: k, stroke: { colour: ink.canvas, width: 1 } };
    case 'hollow':
      return { fill: ink.canvas, stroke: { colour: k, width: 1.5 } };
    case 'fill':
    case 'head':
      return { fill: k };
    case 'band':
      return { fill: k, alpha: 0.18 };
    case 'guide':
      return { stroke: { colour: ink.ink3, width: 0.75, dash: [4, 3] } };
    case 'zero':
      return { stroke: { colour: ink.ink2, width: 1 } };
    case 'leader':
      return { stroke: { colour: ink.ink3, width: 0.75 } };
    default:
      return { stroke: { colour: k, width: 1 } };
  }
}

// ---- K27b (BL803): the palette's cycle ----

/** The palettes' dashes for a theory figure's lines (view-box units, on and off). */
export const CYCLE_DASH: Readonly<Record<string, readonly number[]>> = Object.freeze({ dashed: [7, 3.5], dotted: [1.75, 2.5], dashdot: [7, 2.5, 1.75, 2.5] });
/** The accent's line in Greyscale and Black, and a muted reference line's dash there (apart from the data's dashes). */
const MONO_ACCENT_W = 2.75;
const MONO_MUTED_DASH = [2.5, 2];
/** The areas' tints in Black after solid (0) and outline (1), and a muted area's in both. */
const TINTS: readonly string[] = ['#8c8c8c', '#cccccc'];
const MUTED_TINT = '#b3b3b3';

/** The palette's entry of data colour `c` (its dash and marker), or null for a tone or the analyser's own. */
export function cycleOf(look: TheoryLook | undefined, c: number | undefined): PaletteEntry | null {
  if (c === undefined || !look?.palette || look.palette === 'analyser') return null;
  const i = ((c % THEORY_COLOURS.length) + THEORY_COLOURS.length) % THEORY_COLOURS.length;
  return paletteOf(look.palette, i + 1)[i];
}

type Mark = { c?: number; tone?: Tone };

/** What a mark draws with in `look`: its role's paint, with the palette's dash on a data line and, in Greyscale and
 *  Black, the accent's line wider, a muted reference finely dashed and the areas told apart by tint or outline. */
export function lookPaint(role: Role, it: Mark, ink: TheoryInk, look: TheoryLook | undefined): Paint {
  const k = markColour(ink, it);
  const p = rolePaint(role, k, ink);
  const e = cycleOf(look, it.c);
  const isLine = role === 'line' || role === 'dash';
  if (e?.dash && e.dash !== 'solid' && isLine && p.stroke) p.stroke.dash = [...CYCLE_DASH[e.dash]];
  if (!isMono(look)) return p;
  const own = it.c === undefined;
  if (role === 'line' && own && it.tone === 'accent' && p.stroke) p.stroke.width = MONO_ACCENT_W;
  else if (role === 'dash' && own && it.tone === 'muted' && p.stroke) p.stroke.dash = [...MONO_MUTED_DASH];
  else if (role === 'fill') {
    const outline: Paint = { fill: ink.canvas, stroke: { colour: k, width: 1 } };
    if (own) return it.tone === 'accent' ? outline : it.tone === 'muted' ? { fill: MUTED_TINT } : p;
    const c = it.c as number;
    if (look?.palette === 'black' && c > 0) return c === 1 ? outline : { fill: TINTS[(c - 2) % TINTS.length] };
  }
  return p;
}

/** The marker shape of a point in `look`: the palette's by data colour; in Greyscale and Black the accent's a diamond. */
export function markShape(role: Role, it: Mark, look: TheoryLook | undefined): MarkerShape {
  if (role !== 'dot' && role !== 'hollow') return 'circle';
  if (it.c === undefined) return isMono(look) && it.tone === 'accent' ? 'diamond' : 'circle';
  return cycleOf(look, it.c)?.marker ?? 'circle';
}

/** A marker of about a circle of radius `r`'s size at (x, y), as a closed polygon. */
export function markerPoly(shape: MarkerShape, x: number, y: number, r: number): number[] {
  const at = (pts: readonly (readonly [number, number])[], s: number): number[] => {
    const out: number[] = [];
    for (const [u, v] of [...pts, pts[0]]) out.push(x + u * s * r, y + v * s * r);
    return out;
  };
  switch (shape) {
    case 'square':
      return at([[-1, -1], [1, -1], [1, 1], [-1, 1]], 0.95);
    case 'triangle':
      return at([[0, -1], [0.95, 0.75], [-0.95, 0.75]], 1.3);
    case 'diamond':
      return at([[0, -1], [1, 0], [0, 1], [-1, 0]], 1.35);
    case 'cross': {
      const w = 0.34;
      return at([[-1, -1 + w], [-1 + w, -1], [0, -w], [1 - w, -1], [1, -1 + w], [w, 0], [1, 1 - w], [1 - w, 1], [0, w], [-1 + w, 1], [-1, 1 - w], [-w, 0]], 1.1);
    }
    default:
      return circlePoly(x, y, r);
  }
}

// ---- Primitives ----

export interface Place {
  x: number;
  y: number;
  s: number;
}

export const transparent = (c: string) => /^rgba\([^)]*,\s*0\)$/.test(c.replace(/\s+/g, ' ').trim());

/** One path item as a display list path in figure units (null when it draws nothing). */
export function pathItemOf(polys: number[][], p: Paint, at: Place, closeFill: boolean): DLPath | null {
  if (!polys.length) return null;
  let n = 0;
  for (const q of polys) n += q.length;
  const xy = new Float64Array(n);
  const starts: number[] = [];
  let o = 0;
  for (const q of polys) {
    starts.push(o / 2);
    for (let j = 0; j < q.length; j += 2) {
      xy[o++] = at.x + q[j] * at.s;
      xy[o++] = at.y + q[j + 1] * at.s;
    }
  }
  const it: DLPath = { k: 'path', xy };
  if (starts.length > 1) it.starts = starts;
  if (p.fill && !transparent(p.fill)) it.fill = p.fill;
  if (p.stroke && !transparent(p.stroke.colour)) {
    const st: DLStroke = { color: p.stroke.colour, width: p.stroke.width * at.s };
    if (p.stroke.dash) st.dash = p.stroke.dash.map((v) => v * at.s);
    it.stroke = st;
  }
  if (closeFill && it.fill && polys.length === 1) it.close = true;
  if (p.alpha !== undefined) it.alpha = p.alpha;
  return it.fill || it.stroke ? it : null;
}

/** A circle as a closed polygon. */
export function circlePoly(cx: number, cy: number, r: number): number[] {
  const n = Math.max(12, Math.min(48, Math.ceil(r * 6)));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}

/** SVG text sits on its baseline; the list's `middle` is the em box's middle, about 0.32 em above it. */
const MID = 0.32;
const ALIGN: Readonly<Record<TextItem['anchor'], DLText['align']>> = { start: 'left', middle: 'center', end: 'right' };

export function textOf(text: string, x: number, y: number, size: number, family: string, colour: string, anchor: TextItem['anchor'], at: Place, weight = '400', rotate?: number): DLText {
  const sz = size * at.s;
  const it: DLText = { k: 'text', text, x: at.x + x * at.s, y: at.y + y * at.s - (rotate ? 0 : MID * sz), font: font(family, sz, weight), color: colour, align: ALIGN[anchor], baseline: 'middle' };
  if (rotate) {
    // Turned a quarter anticlockwise: the baseline's offset is along x.
    it.x -= MID * sz;
    it.rotate = rotate;
  }
  return it;
}

