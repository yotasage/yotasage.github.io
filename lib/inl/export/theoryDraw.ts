/**
 * K19c (BL478): the theory's figures as figures of the Export tab. A theory figure's data (`FigData`, lib/inl/theory/:
 * panels of items in a 340 × 220 view box, the numbers its words show, its word keys) is drawn by the page as inline
 * SVG with CSS classes (components/Inl/theoryFig/Kit.tsx, styles/InlTheoryFig.module.css). Here the same data becomes
 * the plotter's display list (`theoryList`), with every colour, width, dash, font and opacity Kit's classes give it
 * resolved for print, so figures.ts' PDF (vector, publication font), SVG, PNG and JPG writers, the preview and the
 * contact sheet take it unchanged. Its panels side by side or over each other (`theoryArrange`, whichever draws them
 * larger), each in a clip of its view box (so figures.ts' line width of a preset finds the data lines' width), with the
 * panel titles above and the figure's own title, when it has one, on top. The page a preset gives is kept as wide and
 * made as high as the figure needs at that width (`theoryPage`). K26b (BL596): the Export tab's look puts its palette on
 * the data colours (Greyscale and Black also on the accent and the faults), its grid, frame and ticks on every plot
 * (`TheoryLook`; `auto` is the Theory tab's own), and theoryCode.ts writes the list as Python and TikZ. Framework-free;
 * the part `exportTab` and the unit tests.
 */
import { font, type ChartTheme } from '../chart/theme';
import type { DisplayItem, DisplayList, DLPath, DLStroke, DLText } from '../../plotter/scene/list';
import { DEFAULT_PALETTES } from '../../ui/swatches';
import { FIG_BY_ID, type TheoryFig } from '../theory/figures';
import { FIG_HEADS } from '../theory/figHeads';
import { fillWords, FONT, FONT_SMALL, tickText, VIEW_H, VIEW_W, type FigData, type Item, type Loc, type Plot, type Role, type TextItem, type Tone } from '../theory/frame';
import type { FigureSize } from './figures';
import type { FrameMode, GridMode, TickMode } from '../exportTab/doc';
import { paletteOf, type PaletteId } from '../exportTab/palettes';

/** The catalogue's kind of theory figure `id` (`theory-<id>` in lower case, as the catalogue's kinds are), and back. */
export const THEORY_PREFIX = 'theory-';
export const theoryKind = (id: string): string => `${THEORY_PREFIX}${id.toLowerCase()}`;
const BY_KIND: ReadonlyMap<string, string> = new Map([...FIG_BY_ID.keys()].map((id) => [theoryKind(id), id]));
export const theoryIdOf = (kind: string): string | null => BY_KIND.get(kind) ?? null;
export const isTheoryKind = (kind: string): boolean => theoryIdOf(kind) !== null;

/** Figures whose panels have vertical grid lines too (Kit's `xGrid`: the Allan deviation's log X axes). */
export const THEORY_XGRID: ReadonlySet<string> = new Set(['allan']);

/** Layout in figure units: the panels' gap, their titles' row and size, the figure title's, the margin round it all. */
export const THEORY_GAP = 12;
export const PANEL_TITLE = 12;
export const PANEL_TITLE_ROW = 20;
export const FIG_TITLE = 13;
export const FIG_TITLE_ROW = 24;
export const THEORY_MARGIN = 4;

/** The analyser's log order (components/Inl/format.ts LOG_COLOURS) as slots of DEFAULT_PALETTES, as Kit.tsx. */
const LOG_SLOTS = [4, 5, 2, 6, 0, 1, 3, 7] as const;
/** The light theme's data colours `--fig-c0` … `--fig-c7`, the print colours of the theory's figures. */
export const THEORY_COLOURS: readonly string[] = LOG_SLOTS.map((s) => DEFAULT_PALETTES.light[s]);
/** The studio's light `--pl-ink-3` (StudioTokens.module.css) and the site's light `--ds-bad`. */
const INK3 = '#526075';
const BAD = '#dc2626';

export interface TheoryShape {
  panels: number;
  titles: boolean;
}

/** How many panels figure `id` has and whether they have titles. */
export function theoryShape(id: string): TheoryShape {
  const f: TheoryFig | undefined = FIG_BY_ID.get(id);
  return { panels: f?.panels ?? 1, titles: !!FIG_HEADS[id]?.titles?.length };
}

export type TheoryDir = 'row' | 'column';

/** The size of a figure's panels in `dir` at scale 1, with its title row when `title`, and the margin. */
export function theoryBox(sh: TheoryShape, dir: TheoryDir, title = false): FigureSize {
  const ph = VIEW_H + (sh.titles ? PANEL_TITLE_ROW : 0);
  const n = Math.max(1, sh.panels);
  const w = dir === 'row' ? n * VIEW_W + (n - 1) * THEORY_GAP : VIEW_W;
  const h = dir === 'row' ? ph : n * ph + (n - 1) * THEORY_GAP;
  return { width: w + 2 * THEORY_MARGIN, height: h + (title ? FIG_TITLE_ROW : 0) + 2 * THEORY_MARGIN };
}

export interface TheoryArrangement {
  dir: TheoryDir;
  /** Figure units per view-box unit. */
  s: number;
  /** Where the scaled box starts (centred). */
  x0: number;
  y0: number;
}

/** The panels side by side or over each other, whichever draws them larger in `w` × `h` (side by side on a tie). */
export function theoryArrange(sh: TheoryShape, w: number, h: number, title = false): TheoryArrangement {
  let best: TheoryArrangement | null = null;
  for (const dir of (sh.panels > 1 ? ['row', 'column'] : ['row']) as TheoryDir[]) {
    const b = theoryBox(sh, dir, title);
    const s = Math.min(w / b.width, h / b.height);
    if (!best || s > best.s + 1e-9) best = { dir, s, x0: (w - b.width * s) / 2, y0: (h - b.height * s) / 2 };
  }
  return best!;
}

/** A theory figure's own size (the Default preset draws it so): its panels side by side at the view box's scale. */
export const theoryOwnSize = (id: string, title = false): FigureSize => theoryBox(theoryShape(id), 'row', title);

/** The own size of an Export tab figure of a theory kind (its title row when it has a title), or null for another kind. */
export function theoryFigSize(fig: { kind: string; title?: string }): FigureSize | null {
  const id = theoryIdOf(fig.kind);
  return id ? theoryOwnSize(id, !!fig.title?.trim()) : null;
}

/** `theoryPage` keeps the panels side by side while that draws them at least this share of their size over each other. */
export const ROW_RATHER = 0.8;

/** The page fields `theoryPage` reads and sets (the plotter's ExportSetup has them). */
export interface PageLike {
  widthPt: number;
  heightPt: number | null;
  textPt: number | null;
}

/**
 * The page figure `id` is drawn on at a preset with a height: as wide as the preset, as high as the figure needs there
 * (its panels side by side unless over each other draws them more than 1 / `ROW_RATHER` times larger, never above the
 * view box's scale, so the text is at most the preset's size). A two-panel figure on one IEEE column is drawn with its panels over each other on a page
 * about 252 × 360 pt; a preset without a height keeps the figure's own aspect anyway.
 */
export function theoryPage<S extends PageLike>(setup: S, id: string, title = false): S {
  if (!(setup.heightPt !== null && setup.heightPt > 0) || !(setup.widthPt > 0)) return setup;
  const sh = theoryShape(id);
  const own = theoryBox(sh, 'row', title);
  const k = setup.textPt !== null && setup.textPt > 0 ? setup.textPt / FONT_SMALL : setup.widthPt / own.width;
  const wu = setup.widthPt / k;
  const at = (dir: TheoryDir) => {
    const b = theoryBox(sh, dir, title);
    const s = Math.min(1, wu / b.width);
    return { s, h: b.height * s };
  };
  const row = at('row');
  const col = sh.panels > 1 ? at('column') : row;
  // Side by side unless that draws the text far smaller (a two-column page keeps its panels in a row).
  const pick = row.s >= ROW_RATHER * col.s ? row : col;
  return { ...setup, heightPt: Math.round(pick.h * k * 100) / 100 };
}

// ---- The data ----

/** The two interactive figures' positions (the Figure tab's field; the Theory tab's slider starts at the same):
 *  `delta`, code 4's level moved, in LSB (Figure `sum`); `pos`, the ramp's samples as a position 0 … 6 of
 *  adcFig.ts `RAMP_SAMPLES` (Figure `ramp`). */
export const SUM_RANGE = Object.freeze({ min: -1.6, max: 1, step: 0.05 });
export const RAMP_POSITIONS = 7;
/** The ramp's samples at each position (adcFig.ts `RAMP_SAMPLES`, which a unit test holds them to), for the field. */
export const RAMP_COUNTS: readonly number[] = Object.freeze([1e3, 3e3, 1e4, 3e4, 1e5, 3e5, 1e6]);

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Figure `id`'s data from its module of lib/inl/theory/ (`m`, loaded by the caller): `<id>Fig()`, the sum at its
 *  `delta`, the ramp at its `pos` (each at the Theory tab's first position when not set). */
export function theoryData(m: Readonly<Record<string, unknown>>, id: string, options: Readonly<Record<string, unknown>> = {}): FigData {
  const fn = m[`${id}Fig`];
  if (typeof fn !== 'function') throw new Error(`No data for theory figure ${id}`);
  if (id === 'sum') {
    const first = (m.SUM_SLIDER as { value: number } | undefined)?.value ?? 0;
    return (fn as (d: number) => FigData)(Math.max(SUM_RANGE.min, Math.min(SUM_RANGE.max, num(options.delta, first))));
  }
  if (id === 'ramp') {
    const first = num(m.RAMP_DEFAULT, 2);
    return (fn as (p: number) => FigData)(Math.max(0, Math.min(RAMP_POSITIONS - 1, Math.round(num(options.pos, first)))));
  }
  return (fn as () => FigData)();
}

// ---- Paths ----

const NUM = /[MmLlHhVvQqCcZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;

/** An SVG path's `d` (M, L, H, V, Q, C, Z, absolute or relative: what frame.ts writes) as polylines: each subpath's
 *  points, curves in 8 steps, a closed subpath ending at its start. */
export function pathPolys(d: string): number[][] {
  const tok = d.match(NUM) ?? [];
  const out: number[][] = [];
  let cur: number[] | null = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;
  const num = (): number => Number(tok[i++]);
  const isNum = (j: number) => j < tok.length && !/[A-Za-z]/.test(tok[j]);
  const to = (nx: number, ny: number) => {
    x = nx;
    y = ny;
    cur!.push(x, y);
  };
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    else if (!cmd) {
      i++;
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toUpperCase();
    if (c === 'Z') {
      if (cur && cur.length) {
        cur.push(sx, sy);
        x = sx;
        y = sy;
      }
      cur = null;
      cmd = '';
      continue;
    }
    if (c === 'M') {
      const nx = num() + (rel ? x : 0);
      const ny = num() + (rel ? y : 0);
      cur = [];
      out.push(cur);
      sx = nx;
      sy = ny;
      to(nx, ny);
      cmd = rel ? 'l' : 'L';
      continue;
    }
    if (!cur) {
      cur = [x, y];
      out.push(cur);
      sx = x;
      sy = y;
    }
    if (c === 'L') to(num() + (rel ? x : 0), num() + (rel ? y : 0));
    else if (c === 'H') to(num() + (rel ? x : 0), y);
    else if (c === 'V') to(x, num() + (rel ? y : 0));
    else if (c === 'Q' || c === 'C') {
      const pts: number[] = [x, y];
      const m = c === 'Q' ? 2 : 3;
      for (let k = 0; k < m; k++) pts.push(num() + (rel ? x : 0), num() + (rel ? y : 0));
      for (let s = 1; s <= 8; s++) {
        const u = s / 8;
        const v = 1 - u;
        if (c === 'Q') to(v * v * pts[0] + 2 * v * u * pts[2] + u * u * pts[4], v * v * pts[1] + 2 * v * u * pts[3] + u * u * pts[5]);
        else to(v * v * v * pts[0] + 3 * v * v * u * pts[2] + 3 * v * u * u * pts[4] + u * u * u * pts[6], v * v * v * pts[1] + 3 * v * v * u * pts[3] + 3 * v * u * u * pts[5] + u * u * u * pts[7]);
      }
    } else {
      // A command frame.ts never writes: skip its numbers.
      while (isNum(i)) i++;
      cmd = '';
    }
  }
  return out.filter((p) => p.length >= 4);
}

// ---- Looks (Kit.tsx's classes, styles/InlTheoryFig.module.css) ----

interface Paint {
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

/** K26b (BL596): what of the Export tab's look a theory figure takes (`auto` or absent: the Theory tab's own). */
export interface TheoryLook {
  palette?: PaletteId;
  grid?: GridMode;
  frame?: FrameMode;
  ticks?: TickMode;
}

/** K26b: the data colours in a look's palette (the analyser's: the Theory tab's own; a palette's grey or black entries
 *  stand in for the colours in order). */
export function lookColours(look: TheoryLook | undefined): readonly string[] {
  const id = look?.palette ?? 'analyser';
  if (id === 'analyser') return THEORY_COLOURS;
  return paletteOf(id, THEORY_COLOURS.length).map((e, i) => e.colour ?? THEORY_COLOURS[i]);
}

export function theoryInk(th: ChartTheme, look?: TheoryLook): TheoryInk {
  const ink: TheoryInk = { ink: th.ink, ink2: th.ink2, ink3: INK3, grid: th.grid, axis: th.axis, canvas: th.plot, accent: th.accent, bad: BAD, data: lookColours(look) };
  // Greyscale and Black: the accent and the faults in black too, as the charts' guides go grey or black.
  if (look?.palette === 'grey' || look?.palette === 'black') return { ...ink, accent: '#000000', bad: '#000000' };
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

// ---- The list ----

/** A theory figure's words: the raw word of a key (`inl.th.fig.<id>.<key>`, placeholders kept) and the language. */
export interface TheoryWords {
  raw(key: string): string;
  loc: Loc;
}

export interface TheoryListOptions {
  /** The figure's own title, drawn on top when not empty. */
  title?: string;
  xGrid?: boolean;
  /** K26b (BL596): the Export tab's look. */
  look?: TheoryLook;
}

interface Place {
  x: number;
  y: number;
  s: number;
}

const transparent = (c: string) => /^rgba\([^)]*,\s*0\)$/.test(c.replace(/\s+/g, ' ').trim());

/** One path item as a display list path in figure units (null when it draws nothing). */
function pathItemOf(polys: number[][], p: Paint, at: Place, closeFill: boolean): DLPath | null {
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
function circlePoly(cx: number, cy: number, r: number): number[] {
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

function textOf(text: string, x: number, y: number, size: number, family: string, colour: string, anchor: TextItem['anchor'], at: Place, weight = '400', rotate?: number): DLText {
  const sz = size * at.s;
  const it: DLText = { k: 'text', text, x: at.x + x * at.s, y: at.y + y * at.s - (rotate ? 0 : MID * sz), font: font(family, sz, weight), color: colour, align: ALIGN[anchor], baseline: 'middle' };
  if (rotate) {
    // Turned a quarter anticlockwise: the baseline's offset is along x.
    it.x -= MID * sz;
    it.rotate = rotate;
  }
  return it;
}

/** Kit's `Axes`: the frame, the grid, the zero line, tick marks, tick labels and the axis words of one plot; K26b: the
 *  look's frame (box, axes: left and bottom, none), grid (none, major or both: the y and x ticks' lines) and ticks (in). */
function axesItems(plot: Plot, fig: FigData, words: TheoryWords, ink: TheoryInk, th: ChartTheme, xGrid: boolean, at: Place, out: DisplayItem[], look: TheoryLook = {}): void {
  const r = plot.rect;
  const right = r.x + r.w;
  const bottom = r.y + r.h;
  const inY = (v: number) => v >= r.y - 0.01 && v <= bottom + 0.01;
  const yt = plot.y.ticks.filter((tk) => inY(tk.at));
  const push = (it: DisplayItem | null) => {
    if (it) out.push(it);
  };
  const frame = look.frame ?? 'auto';
  const gridMode = look.grid ?? 'auto';
  if (frame === 'auto' || frame === 'box') push(pathItemOf([[r.x, r.y, right, r.y, right, bottom, r.x, bottom, r.x, r.y]], { stroke: { colour: ink.axis, width: 0.75 } }, at, false));
  else if (frame === 'axes') push(pathItemOf([[r.x, r.y, r.x, bottom, right, bottom]], { stroke: { colour: ink.axis, width: 0.75 } }, at, false));
  const grid: number[][] = [];
  const yGrid = gridMode === 'auto' ? plot.zeroAt === undefined : gridMode !== 'none';
  const xLines = gridMode === 'auto' ? xGrid : gridMode !== 'none';
  if (yGrid) for (const tk of yt) if (plot.zeroAt === undefined || Math.abs(tk.at - plot.zeroAt) > 0.01) grid.push([r.x, tk.at, right, tk.at]);
  if (xLines && plot.x) for (const tk of plot.x.ticks) grid.push([tk.at, r.y, tk.at, bottom]);
  push(pathItemOf(grid, { stroke: { colour: ink.grid, width: 0.75 } }, at, false));
  if (plot.zeroAt !== undefined && inY(plot.zeroAt)) push(pathItemOf([[r.x, plot.zeroAt, right, plot.zeroAt]], { stroke: { colour: ink.ink2, width: 1 } }, at, false));
  const tick = look.ticks === 'in' ? -3 : 3;
  if (plot.x) push(pathItemOf(plot.x.ticks.map((tk) => [tk.at, bottom, tk.at, bottom + tick]), { stroke: { colour: ink.axis, width: 0.75 } }, at, false));
  for (const tk of yt) out.push(textOf(tickText(tk, words.loc), r.x - 5, tk.at + 3.5, FONT_SMALL, th.mono, ink.ink2, 'end', at));
  if (plot.x) for (const tk of plot.x.ticks) out.push(textOf(tickText(tk, words.loc), tk.at, bottom + 14, FONT_SMALL, th.mono, ink.ink2, 'middle', at));
  if (plot.y.key) out.push(textOf(fillWords(words.raw(plot.y.key), fig, words.loc), 13, r.y + r.h / 2, FONT_SMALL, th.sans, ink.ink2, 'middle', at, '400', -Math.PI / 2));
  if (plot.x?.key) out.push(textOf(fillWords(words.raw(plot.x.key), fig, words.loc), r.x + r.w / 2, Math.min(VIEW_H - 4, bottom + 30), FONT_SMALL, th.sans, ink.ink2, 'middle', at));
}

/** One item of a panel (Kit's `ItemView`). */
function itemOf(it: Item, fig: FigData, words: TheoryWords, ink: TheoryInk, th: ChartTheme, at: Place): DisplayItem | null {
  if (it.t === 'text') {
    const s = it.key ? fillWords(words.raw(it.key), fig, words.loc, it.vals) : (it.text ?? '');
    if (!s) return null;
    return textOf(s, it.x, it.y, it.size ?? FONT, it.role === 'mono' ? th.mono : th.sans, it.tone === 'muted' ? ink.ink2 : ink.ink, it.anchor, at);
  }
  const p = rolePaint(it.role, markColour(ink, it), ink);
  if (it.t === 'circle') return pathItemOf([circlePoly(it.x, it.y, it.r)], p, at, true);
  return pathItemOf(pathPolys(it.d), p, at, false);
}

/**
 * Figure `fig` as a display list of `width` × `height` figure units in theme `th` (the export's print theme: its ink,
 * grid, axis, accent and fonts; the light data colours): every panel at the scale `theoryArrange` gives, centred.
 */
export function theoryList(fig: FigData, words: TheoryWords, th: ChartTheme, width: number, height: number, o: TheoryListOptions = {}): DisplayList {
  const ink = theoryInk(th, o.look);
  const title = (o.title ?? '').trim();
  const sh: TheoryShape = { panels: fig.panels.length, titles: fig.panels.some((p) => !!p.key) };
  const a = theoryArrange(sh, width, height, !!title);
  const items: DisplayItem[] = [];
  if (!transparent(th.bg)) items.push({ k: 'rect', x: 0, y: 0, w: width, h: height, fill: th.bg });
  const box = theoryBox(sh, a.dir, !!title);
  let y = a.y0 + THEORY_MARGIN * a.s;
  const x = a.x0 + THEORY_MARGIN * a.s;
  if (title) {
    items.push(textOf(title, (box.width - 2 * THEORY_MARGIN) / 2, FIG_TITLE_ROW - 8, FIG_TITLE, th.sans, ink.ink, 'middle', { x, y, s: a.s }, '600'));
    y += FIG_TITLE_ROW * a.s;
  }
  const ph = VIEW_H + (sh.titles ? PANEL_TITLE_ROW : 0);
  fig.panels.forEach((panel, i) => {
    const px = a.dir === 'row' ? x + i * (VIEW_W + THEORY_GAP) * a.s : x;
    const py = a.dir === 'row' ? y : y + i * (ph + THEORY_GAP) * a.s;
    if (panel.key) items.push(textOf(fillWords(words.raw(panel.key), fig, words.loc), VIEW_W / 2, PANEL_TITLE_ROW - 6, PANEL_TITLE, th.sans, ink.ink2, 'middle', { x: px, y: py, s: a.s }, '600'));
    const at: Place = { x: px, y: py + (sh.titles ? PANEL_TITLE_ROW * a.s : 0), s: a.s };
    const inner: DisplayItem[] = [];
    if (!transparent(th.plot) && th.plot !== th.bg) inner.push({ k: 'rect', x: at.x, y: at.y, w: VIEW_W * a.s, h: VIEW_H * a.s, fill: th.plot });
    for (const plot of panel.plots) axesItems(plot, fig, words, ink, th, !!o.xGrid, at, inner, o.look);
    for (const it of panel.items) {
      const d = itemOf(it, fig, words, ink, th, at);
      if (d) inner.push(d);
    }
    items.push({ k: 'clip', x: at.x, y: at.y, w: VIEW_W * a.s, h: VIEW_H * a.s, items: inner });
  });
  return { width, height, items };
}

/** Every text a figure's list shows (the tests' and the harness' check that its words are there). */
export function theoryTexts(list: DisplayList): string[] {
  const out: string[] = [];
  const walk = (xs: readonly DisplayItem[]) => {
    for (const it of xs) {
      if (it.k === 'clip') walk(it.items);
      else if (it.k === 'text') out.push(it.text);
    }
  };
  walk(list.items);
  return out;
}
