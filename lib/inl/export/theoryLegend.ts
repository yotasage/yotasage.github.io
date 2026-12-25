/**
 * K27b (BL803): the legend of a theory figure in the Export tab. `ENTRIES` says what each figure's colours are (its own
 * words where it has them, else the shared `inl.th.fig.lg.*`); the swatch draws what the figure draws in that colour.
 * A legend is shown when the look or the figure places one, or in Greyscale and Black for a figure that does not name
 * its curves itself (`legendSpec`, `namesOwn`). It never covers a mark by itself: automatic and
 * below put it in rows under the panels, outside right beside them, both in room of its own that the figure's size and
 * page grow by (`legendRoomOf`, counted from the entries, so the size needs no words); a corner or a dragged place is in
 * the first plot, where the visitor put it. Framework-free; the part `exportTab` and the unit tests.
 */
import type { ChartTheme } from '../chart/theme';
import type { DisplayItem } from '../../plotter/scene/list';
import type { LegendPlace } from '../exportTab/doc';
import { fillWords, FONT_SMALL, val, type FigData, type FigValue, type Loc, type Rect, type Role, type Tone } from '../theory/frame';
import { circlePoly, isMono, lookPaint, markerPoly, markShape, pathItemOf, textOf, transparent, type Place, type TheoryInk, type TheoryLook } from './theoryLook';

export interface TheoryEntry {
  key: string;
  c?: number;
  tone?: Tone;
  vals?: Record<string, FigValue>;
}

const c = (i: number, key: string): TheoryEntry => ({ key, c: i });
const tone = (t: Tone, key: string): TheoryEntry => ({ key, tone: t });
const run = (i: number): TheoryEntry => ({ key: 'lg.run', c: i, vals: { r: val(i + 1, 0) } });

/** What a figure's colours are, in the legend's order; a figure not here has one curve and marks named beside them. */
const ENTRIES: Readonly<Record<string, readonly TheoryEntry[]>> = Object.freeze({
  anatomy: [c(0, 'lg.measured'), c(1, 'lg.ideal')],
  lines: [c(0, 'lg.measured'), c(1, 'endLine'), c(2, 'bestLine')],
  offsetGain: [c(0, 'measuredLine'), tone('muted', 'idealLine')],
  nonMono: [c(0, 'lg.measured'), tone('muted', 'lg.ideal')],
  visits: [run(0), run(1), run(2), tone('accent', 'lg.pooled')],
  blocks: [c(0, 'white'), c(1, 'slow'), tone('accent', 'lg.blocks')],
  runTerm: [run(0), run(1), run(2), tone('ink', 'truth'), tone('muted', 'lg.narrow'), tone('accent', 'lg.wide')],
  normalise: [run(0), run(1)],
  drift: [run(0), run(1), run(2), run(3), tone('accent', 'lg.model')],
  topBit: [c(0, 'lg.measured'), tone('muted', 'lineLeg'), tone('accent', 'fitLeg')],
  weights: [0, 1, 2].map((i) => c(i, `w${i}`)),
  allan: [c(0, 'white'), c(1, 'slow'), tone('muted', 'guide')],
  sine: [c(0, 'lg.measured'), c(1, 'lg.ideal')],
  stepped: [c(0, 'share'), tone('muted', 'noise')],
  bit0: [tone('accent', 'even'), tone('muted', 'others')],
  lsbDef: [c(0, 'lg.levels'), tone('muted', 'lg.ideal')],
});

/** The figures that name every curve beside it or in a list of their own: no legend of its own accord. */
const NAMED: ReadonlySet<string> = new Set(['lines', 'offsetGain', 'normalise', 'topBit', 'weights', 'allan', 'sine', 'stepped', 'bit0']);
/** Whether Greyscale and Black give figure `id` a legend by themselves. */
export const namesOwn = (id: string): boolean => NAMED.has(id) || theoryEntries(id).length < 2;

/** Figure `id`'s legend entries (none for a figure whose marks are all named beside them). */
export const theoryEntries = (id: string): readonly TheoryEntry[] => ENTRIES[id] ?? [];

export interface LegendSpec {
  entries: readonly TheoryEntry[];
  place: LegendPlace;
  columns: number;
  frame: boolean;
}

/** Figure `id`'s legend in `look`, or null: none. */
export function legendSpec(id: string, look: TheoryLook | undefined): LegendSpec | null {
  const entries = theoryEntries(id);
  const lg = look?.legend;
  const place: LegendPlace = lg?.place ?? 'auto';
  if (!entries.length || place === 'none' || (place === 'auto' && (!isMono(look) || namesOwn(id)))) return null;
  return { entries, place, columns: Math.max(1, Math.min(6, Math.floor(lg?.columns ?? 1) || 1)), frame: lg?.frame !== false };
}

/** Sizes in view-box units: a row, a swatch, its gap to the word, the box's padding, the gap to the panels, a cell in a
 *  row under the panels and the column beside them. */
export const THEORY_LEGEND = Object.freeze({ row: 14, swatch: 20, gap: 5, pad: 5, out: 6, cell: 165, side: 176 });
const G = THEORY_LEGEND;

/** The columns of a legend under panels `w` wide: the look's when more than one, else as many as fit. */
function under(sp: LegendSpec, w: number): number {
  const fit = Math.max(1, Math.floor((w - 2 * G.pad) / G.cell));
  return Math.min(sp.entries.length, sp.columns > 1 || sp.place === 'below' ? Math.min(fit, sp.columns) : fit);
}
const isUnder = (sp: LegendSpec) => sp.place === 'auto' || sp.place === 'below';

/** The room a legend adds to panels `w` wide in all: below them or right of them (none for one inside a plot). */
export function legendRoomOf(sp: LegendSpec | null | undefined, w: number): { w: number; h: number } {
  if (!sp) return { w: 0, h: 0 };
  if (isUnder(sp)) return { w: 0, h: Math.ceil(sp.entries.length / under(sp, w)) * G.row + 2 * G.pad + G.out };
  return { w: sp.place === 'outside-right' ? G.side + G.out : 0, h: 0 };
}

const LINES: readonly Role[] = ['line', 'dash', 'dotted'];

/** The swatch of an entry at (0 … swatch, row middle `y`): the figure's own line, point or area in that colour. */
function swatchItems(fig: FigData, e: TheoryEntry, x: number, y: number, ink: TheoryInk, look: TheoryLook | undefined, at: Place): DisplayItem[] {
  const roles = new Set<Role>();
  for (const p of fig.panels) for (const it of p.items) if (it.t !== 'text' && (e.c !== undefined ? it.c === e.c : it.c === undefined && (it.tone ?? 'ink') === e.tone)) roles.add(it.role);
  const out: DisplayItem[] = [];
  const add = (polys: number[][], role: Role, close: boolean) => {
    const d = pathItemOf(polys, lookPaint(role, e, ink, look), at, close);
    if (d) out.push(d);
  };
  const box = (h: number) => [[x + 2, y - h, x + G.swatch - 2, y - h, x + G.swatch - 2, y + h, x + 2, y + h, x + 2, y - h]];
  const line = LINES.find((r) => roles.has(r));
  if (roles.has('band')) add(box(4.5), 'band', true);
  if (line) add([[x, y, x + G.swatch, y]], line, false);
  const dot: Role | null = roles.has('dot') ? 'dot' : roles.has('hollow') ? 'hollow' : null;
  if (dot) add([markerPoly(markShape(dot, e, look), x + G.swatch / 2, y, 3)], dot, true);
  else if (roles.has('cross')) add([[x + 7, y - 3, x + 13, y + 3], [x + 7, y + 3, x + 13, y - 3]], 'cross', false);
  if (!line && !dot && roles.has('fill')) add(box(4), 'fill', true);
  if (!out.length) add([circlePoly(x + G.swatch / 2, y, 3)], 'dot', true);
  return out;
}

/** The estimate of a word's width at the legend's size (view-box units), for a box inside a plot. */
const wide = (s: string) => s.length * FONT_SMALL * 0.52;

/**
 * The legend's items. `panels`: the box of the panels as drawn, `plot`: the first panel's first plot, both in view-box
 * units from `at`.
 */
export function legendItemsOf(sp: LegendSpec, fig: FigData, raw: (key: string) => string, loc: Loc, ink: TheoryInk, th: ChartTheme, look: TheoryLook | undefined, at: Place, panels: Rect, plot: Rect): DisplayItem[] {
  const names = sp.entries.map((e) => fillWords(raw(e.key), fig, loc, e.vals));
  const n = names.length;
  const cols = isUnder(sp) ? under(sp, panels.w) : sp.place === 'outside-right' ? 1 : Math.min(n, sp.columns);
  const rows = Math.ceil(n / cols);
  const colW = names.reduce((m, s) => Math.max(m, wide(s)), 0) + G.swatch + G.gap + 6;
  const cell = isUnder(sp) ? Math.min(colW, (panels.w - 2 * G.pad) / cols) : sp.place === 'outside-right' ? Math.min(colW, G.side - 2 * G.pad) : colW;
  const w = cols * cell + 2 * G.pad;
  const h = rows * G.row + 2 * G.pad;
  let x: number;
  let y: number;
  if (isUnder(sp)) {
    x = panels.x + (panels.w - w) / 2;
    y = panels.y + panels.h + G.out;
  } else if (sp.place === 'outside-right') {
    x = panels.x + panels.w + G.out;
    y = plot.y;
  } else if (typeof sp.place === 'object') {
    x = plot.x + Math.max(0, Math.min(1, sp.place.fx)) * (plot.w - w);
    y = plot.y + Math.max(0, Math.min(1, sp.place.fy)) * (plot.h - h);
  } else {
    x = sp.place.endsWith('l') ? plot.x + 4 : plot.x + plot.w - w - 4;
    y = sp.place.startsWith('t') ? plot.y + 4 : plot.y + plot.h - h - 4;
  }
  const out: DisplayItem[] = [];
  if (sp.frame) {
    const inside = !isUnder(sp) && sp.place !== 'outside-right';
    const d = pathItemOf([[x, y, x + w, y, x + w, y + h, x, y + h, x, y]], { ...(inside && !transparent(th.plot) ? { fill: th.plot } : {}), stroke: { colour: ink.axis, width: 0.75 } }, at, true);
    if (d) out.push(d);
  }
  sp.entries.forEach((e, i) => {
    // Filled row by row under the panels (the reading order of a line of names), column by column in a box.
    const col = isUnder(sp) ? i % cols : (i / rows) | 0;
    const row = isUnder(sp) ? (i / cols) | 0 : i % rows;
    const ex = x + G.pad + col * cell;
    const ey = y + G.pad + (row + 0.5) * G.row;
    out.push(...swatchItems(fig, e, ex, ey, ink, look, at));
    out.push(textOf(names[i], ex + G.swatch + G.gap, ey + 3.4, FONT_SMALL, th.sans, ink.ink, 'start', at));
  });
  return out;
}

