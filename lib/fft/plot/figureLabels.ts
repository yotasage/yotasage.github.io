// Marker label places for the FFT figure (U2a-2, P12): each labelled marker's callout (the plotter's caption box,
// lib/plotter/scene/displayOverlay.ts: "<label> (<x>, <y>)" in the 10.5 px mono caption font + 12 px, 20 px tall) gets
// `labelDx`/`labelDy` so that no two callouts overlap, none clips at the plot's edges, none covers a floor's label or
// the legend, and each keeps clear of the curve under it where it can (the spectrum's noise). Markers are placed in
// priority order; a callout with no free place is hidden (its pin stays; the tables and the hover still read it).
// U8c (D42): the callouts the visitor moved are placed first, at their offset from the pin clamped inside the plot and
// never hidden, with a solid leader (`leaderDash: false`); the automatic ones keep clear of them, their leaders dashed.
// E1a: at a publication preset the exporter raises every text below the preset's size to it (CP3), so the callouts
// are measured at `calloutPx(floor)` (`measureAtFloor`, given to the figure by ./scene): their boxes are the ones drawn.
// F4 (BL341): a callout with no free place falls back to its short form, the marker's name alone ("H3", "Spur"), placed
// by the same rule (inside the plot, off the other labels, the floors' labels and the legend, the curve and the other
// pins at a cost) next to its pin, where a name with no leader still reads as the pin's. It is drawn as the plotter's
// text box (a PlotAnnotation, `SHORT_PREFIX` + the marker's id, the text alone: no fill, no border), which every writer draws, so no
// plotter change is needed; the marker keeps `showLabel: false`. Only when the short form has no room either is the
// label left out (as before F4). The short forms are placed after every full callout, so the full callouts are the
// ones placed before F4; only when that leaves a name out are other placements tried (`placeMarkerLabels`), the one
// naming the most markers kept: names come before numbers, which the results and the report carry. Where every full
// callout fits nothing changes: no short label is made, and the places are the ones before F4.
// Framework-free: the text measure comes from the caller.

import { formatEng, type FigureConfig, type PlotAnnotation, type PlotMarker, type RefLineItem, type ResolvedTrace } from '../../plotter/types';
import { traceWindowY } from '../../plotter/traceData';
import { stackLabel } from '../../plotter/scene/displayPlot';

/** The callouts' caption size (px, figure units): the plotter's marker caption font. */
export const CAPTION_PX = 10.5;

/** E1a: the size a callout's caption is drawn at with a text floor (a preset's text size, CP3), else CAPTION_PX. */
export const calloutPx = (floor?: number): number => (floor !== undefined && floor > CAPTION_PX ? floor : CAPTION_PX);

/**
 * E1a: `measure` that measures every size below `floor` at `floor` (the plotter's `flooredMeasure` for the callouts,
 * the reference lines' labels and the legend this module keeps clear of), so places are chosen for the raised text.
 */
export function measureAtFloor(measure: (text: string, px: number) => number, floor: number | undefined): (text: string, px: number) => number {
  return floor === undefined ? measure : (text, px) => measure(text, px < floor ? floor : px);
}
const BOX_H = 20;
const EDGE = 4;
const GAP = 3;

/** F4: the id prefix of a short label's annotation (the marker's id follows). */
export const SHORT_PREFIX = 'short:';
/** F4: the annotation `id` is a short label, not a visitor's note. */
export const isShortLabel = (id: string): boolean => id.startsWith(SHORT_PREFIX);
/**
 * F4: a short label is the plotter's text box (displayOverlay.ts `annotationItems`, and the TikZ and matplotlib
 * writers alike) with no fill and no border, its text left-aligned: so only the text shows, starting `SHORT_PAD`
 * right of the anchor and centred on the anchor's height, whatever the box's own minimum width. Its room is the text:
 * the caption font's width (monospace) × SHORT_W, as a proportional font's capitals are wider than a monospace
 * advance ("H" 0.72 em in Helvetica against 0.6), and SHORT_H tall (the callouts' 10.5, a preset's floor raises it to 11).
 */
const SHORT_PAD = 1;
const SHORT_W = 1.2;
const SHORT_H = 13;

/** F4: how far from its pin's centre a short label may be (px): close enough to read as the pin's without a leader. */
const SHORT_NEAR = 16;
/** F4: the pin's half size a short label keeps off (the pins' 14 px box with 1 px to spare). */
const PIN_HALF = 8;
const shortCache = new Map<string, [number, number, number][]>();

/**
 * F4: a short label's places as offsets of its `w` × `h` box's top-left from the pin and their rank: on a 2 px grid,
 * every box within SHORT_NEAR of the pin's centre that keeps off the pin, ranked by its distance (a quarter per px),
 * below the pin 1.5 more and half a rank per 25 px its centre is aside; then straight above one box higher, straight
 * below one box lower and straight above two boxes higher.
 */
function shortPlaces(w: number, h: number): [number, number, number][] {
  const key = `${w}|${h}`;
  const hit = shortCache.get(key);
  if (hit) return hit;
  const out: [number, number, number][] = [];
  for (let dy = -h - SHORT_NEAR; dy <= SHORT_NEAR; dy += 2) {
    for (let dx = -w - SHORT_NEAR; dx <= SHORT_NEAR; dx += 2) {
      // Off the pin: the box ends left of, starts right of, ends above or starts below its square.
      if (!(dx + w <= -PIN_HALF || dx >= PIN_HALF || dy + h <= -PIN_HALF || dy >= PIN_HALF)) continue;
      const nx = Math.max(dx, Math.min(0, dx + w));
      const ny = Math.max(dy, Math.min(0, dy + h));
      const d = Math.hypot(nx, ny);
      if (d > SHORT_NEAR) continue;
      const cy = dy + h / 2;
      out.push([dx, dy, d / 4 + (cy > 0 ? 1.5 : 0) + Math.abs(dx + w / 2) / 50]);
    }
  }
  out.push([-w / 2, -2 * h - PIN_HALF - 3, 6], [-w / 2, PIN_HALF + h + 3, 8], [-w / 2, -3 * h - PIN_HALF - 6, 9]);
  out.sort((a, b) => a[2] - b[2]);
  if (shortCache.size >= 64) shortCache.clear();
  shortCache.set(key, out);
  return out;
}

/** F4: how the figure's marker labels fit: `short` drawn as the name alone, `out` left out, of `of` labelled markers. */
export function labelRoom(figure: Pick<FigureConfig, 'markers' | 'annotations'>): { short: number; out: number; of: number } {
  const shorts = new Set<string>();
  for (const a of figure.annotations ?? []) if (isShortLabel(a.id)) shorts.add(a.id.slice(SHORT_PREFIX.length));
  let short = 0;
  let out = 0;
  let of = 0;
  for (const m of figure.markers) {
    if (!m.label) continue;
    of++;
    if (m.showLabel !== false) continue;
    if (shorts.has(m.id)) short++;
    else out++;
  }
  return { short, out, of };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const overlaps = (a: Box, b: Box, gap: number): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export interface LabelFrame {
  xLim: [number, number];
  yLim: [number, number];
  xLog: boolean;
  width: number;
  height: number;
  /** The X axis's unit as the scene reads it from the label ("[Hz]"). */
  xUnit: string;
  measure: (text: string, px: number) => number;
  /** The unit of each trace's values (the caption's Y). */
  unitOf: (traceId: string | null) => string;
  /** The curves callouts keep clear of. */
  curves: ResolvedTrace[];
  refLines: RefLineItem[];
  /** The legend's entries when it is shown (upper right). */
  legend: string[];
  /** U8c: the moved callouts by marker id: the box's top-left minus the pin (px). */
  moved?: Readonly<Record<string, readonly [number, number]>>;
}

/** U8c: a box at `x`, `y` moved inside a `W` × `H` plot area by EDGE (the left and top win when it is wider). */
export function clampBox(x: number, y: number, w: number, h: number, W: number, H: number): { x: number; y: number } {
  return { x: Math.max(EDGE, Math.min(x, W - EDGE - w)), y: Math.max(EDGE, Math.min(y, H - EDGE - h)) };
}


/**
 * Sets `labelDx`/`labelDy` (or `showLabel: false`) on `markers` in place, in the order of `priority` (indices into
 * `markers`; markers not listed come after, in their order). F4: returns the short labels of the callouts with no
 * room (text boxes for the figure's annotations, drawn under the visitor's notes), empty when every callout fits.
 */
export function placeMarkerLabels(markers: PlotMarker[], frame: LabelFrame, priority: number[] = []): PlotAnnotation[] {
  const shorts: PlotAnnotation[] = [];
  const { width: W, height: H, xLim, yLim, xLog, measure } = frame;
  if (!(W > 20 && H > 20) || !(xLim[1] > xLim[0]) || !(yLim[1] > yLim[0])) return shorts;
  const lx0 = xLog && xLim[0] > 0 ? Math.log10(xLim[0]) : 0;
  const lx1 = xLog && xLim[0] > 0 ? Math.log10(xLim[1]) : 1;
  const log = xLog && xLim[0] > 0;
  const toPx = (x: number): number => (log ? ((Math.log10(Math.max(x, 1e-300)) - lx0) / (lx1 - lx0)) * W : ((x - xLim[0]) / (xLim[1] - xLim[0])) * W);
  const toX = (px: number): number => (log ? 10 ** (lx0 + (px / W) * (lx1 - lx0)) : xLim[0] + (px / W) * (xLim[1] - xLim[0]));
  const toPy = (y: number): number => (1 - (y - yLim[0]) / (yLim[1] - yLim[0])) * H;
  const toY = (py: number): number => yLim[0] + (1 - py / H) * (yLim[1] - yLim[0]);

  // What callouts keep off: the floors' labels (right end of their line) and the legend (upper right).
  const blocked: Box[] = [];
  const stacked: number[] = [];
  for (const r of frame.refLines) {
    if (r.orientation !== 'h' || !r.label || r.yAxis !== 'left') continue;
    const tw = measure(r.label, CAPTION_PX);
    const py = toPy(r.value);
    if (py < 0 || py > H) continue;
    const y = Math.max(EDGE, py - 18);
    blocked.push({ x: W - tw - 12, y: y + stackLabel(stacked, 0, 1, y, 15, EDGE, H), w: tw + 8, h: 15 });
  }
  if (frame.legend.length > 0) {
    let lw = 0;
    for (const l of frame.legend) lw = Math.max(lw, measure(l, 11.5));
    const w = lw + 44;
    blocked.push({ x: W - w - 8, y: 8, w, h: frame.legend.length * 18 + 12 });
  }
  // Every shown pin, as a small box (a callout may cover one, at a cost).
  const pins: (Box | null)[] = markers.map((m) => {
    const px = toPx(m.x);
    const py = toPy(m.y);
    return px >= -4 && px <= W + 4 && py >= -4 && py <= H + 4 ? { x: px - 7, y: py - 7, w: 14, h: 14 } : null;
  });

  // The highest point of the curves over a pixel range, as a pixel row (Infinity: no curve there).
  const curveTop = (pxA: number, pxB: number): number => {
    let top = Infinity;
    const xa = toX(Math.max(0, pxA));
    const xb = toX(Math.min(W, pxB));
    for (const tr of frame.curves) {
      const mm = traceWindowY(tr, xa, xb, false);
      if (mm.max === mm.max) top = Math.min(top, toPy(mm.max));
    }
    return top;
  };

  const captionW = (m: PlotMarker): number =>
    measure(`${m.label ? `${m.label} ` : ''}(${formatEng(m.x, frame.xUnit)}, ${formatEng(m.y, frame.unitOf(m.traceId))})`, CAPTION_PX) + 12;
  let placed: Box[] = [];
  // U8c: the moved callouts first, where the visitor put them (clamped inside the plot), never hidden.
  const done = new Set<number>();
  const moved = frame.moved;
  if (moved) {
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      const p = pins[i];
      const at = Object.prototype.hasOwnProperty.call(moved, m.id) ? moved[m.id] : undefined;
      if (!at || !p || m.showLabel === false || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) continue;
      const px = p.x + 7;
      const py = p.y + 7;
      const w = captionW(m);
      const b = clampBox(px + at[0], py + at[1], w, BOX_H, W, H);
      placed.push({ x: b.x, y: b.y, w, h: BOX_H });
      m.labelDx = b.x - px;
      m.labelDy = b.y - py;
      m.leaderDash = false;
      done.add(i);
    }
  }

  // F4: the curve's top over a box's columns, by its left edge (a short label's places share a few columns).
  let tops = new Map<number, number>();
  // The free place of least cost for marker `i`'s box `w` × `h` among `cands` (offsets from the pin, rank), or null.
  const bestPlace = (i: number, px: number, py: number, w: number, h: number, cands: readonly (readonly [number, number, number])[]): Box | null => {
    let best: Box | null = null;
    let bestCost = Infinity;
    tops = new Map();
    for (const [dx, dy, rank] of cands) {
      const b: Box = { x: px + dx, y: py + dy, w, h };
      if (b.x < EDGE || b.x + w > W - EDGE || b.y < EDGE || b.y + h > H - EDGE) continue;
      if (placed.some((q) => overlaps(b, q, GAP)) || blocked.some((q) => overlaps(b, q, GAP))) continue;
      let cost = rank;
      for (let j = 0; j < pins.length; j++) {
        const q = pins[j];
        if (j !== i && q && overlaps(b, q, 0)) cost += 200;
      }
      // Pixels of the box the curve reaches into (the noise under a harmonic, the tone's skirt).
      let top = tops.get(b.x);
      if (top === undefined) tops.set(b.x, (top = curveTop(b.x, b.x + w)));
      if (top < b.y + h) cost += 4 * Math.min(h, b.y + h - Math.max(top, b.y));
      if (cost < bestCost) {
        bestCost = cost;
        best = b;
      }
    }
    return best;
  };

  const order = [...priority, ...markers.map((_, i) => i).filter((i) => !priority.includes(i))];
  const base = placed;
  // The full callout's free place of marker `i`, or null.
  const fullPlace = (i: number, px: number, py: number): Box | null => {
    const w = captionW(markers[i]);
    const h = BOX_H;
    const cands: [number, number, number][] = [
      [10, -h - 6, 0],
      [-w - 10, -h - 6, 1],
      [10, -h / 2, 3],
      [-w - 10, -h / 2, 4],
    ];
    for (let k = 1; k <= 6; k++) {
      const dy = -h - 6 - k * (h + 4);
      cands.push([10, dy, 4 + 3 * k], [-w - 10, dy, 5 + 3 * k], [-w / 2, dy - 8, 6 + 3 * k]);
    }
    cands.push([10, 8, 8], [-w - 10, 8, 9], [-w / 2, 12, 9]);
    return bestPlace(i, px, py, w, h, cands);
  };
  // F4: the short form's free place of marker `i`, the name alone next to its pin (it has no leader, so only places
  // that touch the pin's neighbourhood: within SHORT_NEAR of it, never over it; nearer first, above before below,
  // centred before aside, then straight above it, higher up), or null (no name, or no room).
  const shortPlace = (i: number, px: number, py: number): Box | null => {
    const name = markers[i].label.trim();
    if (!name) return null;
    const sw = measure(name, CAPTION_PX) * SHORT_W + 2 * SHORT_PAD;
    return bestPlace(i, px, py, sw, SHORT_H, shortPlaces(sw, SHORT_H));
  };
  /** `first`: the priority rank of the first marker left out (Infinity: none). */
  type Pass = { full: Map<number, Box>; short: Map<number, Box>; named: number; missed: number; first: number };
  const rankOf = new Map(order.map((i, k) => [i, k]));
  // One placement of the automatic labels in priority order: each callout full where it has room (but the `demoted`
  // ones), else (F4) its short form, right away (`interleave`: a name for each marker in priority order) or after every
  // full callout (so with none demoted the full callouts are the ones placed before F4).
  const pass = (interleave: boolean, demoted: ReadonlySet<number>): Pass => {
    placed = [...base];
    const out: Pass = { full: new Map(), short: new Map(), named: 0, missed: 0, first: Infinity };
    const later: number[] = [];
    const tryShort = (i: number) => {
      const p = pins[i] as Box;
      const b = shortPlace(i, p.x + 7, p.y + 7);
      if (b) {
        placed.push(b);
        out.short.set(i, b);
        out.named++;
      } else if (markers[i].label.trim()) {
        out.missed++;
        out.first = Math.min(out.first, rankOf.get(i) ?? Infinity);
      }
    };
    for (const i of order) {
      const m = markers[i];
      const p = pins[i];
      if (!m || !p || m.showLabel === false || done.has(i)) continue;
      const best = demoted.has(i) ? null : fullPlace(i, p.x + 7, p.y + 7);
      if (best) {
        placed.push(best);
        out.full.set(i, best);
        out.named++;
      } else if (interleave) tryShort(i);
      else later.push(i);
    }
    for (const i of later) tryShort(i);
    return out;
  };
  // The better of two placements: more markers named, then the first one left out later in priority (H6 named before
  // H8), then more of them with their numbers.
  const better = (a: Pass, b: Pass): Pass => {
    if (b.named !== a.named) return b.named > a.named ? b : a;
    if (b.first !== a.first) return b.first > a.first ? b : a;
    return b.full.size > a.full.size ? b : a;
  };
  // F4: the short forms after the full callouts first. While a name is left out: the interleaved order, then the full
  // callouts made short one at a time from the lowest priority up (never a tone's, f0, f1, f2), each tried both ways;
  // the placement that names the most markers wins (ties: the higher priorities named, then the most full callouts),
  // and the search stops once all are named.
  let use = pass(false, new Set());
  if (use.missed > 0) {
    use = better(use, pass(true, new Set()));
    const demoted = new Set<number>();
    const fulls = [...use.full.keys()].filter((i) => !/^f[012]$/.test(markers[i].id)).sort((a, b) => (rankOf.get(b) ?? 0) - (rankOf.get(a) ?? 0));
    for (const i of fulls) {
      if (use.missed === 0) break;
      demoted.add(i);
      use = better(better(use, pass(false, demoted)), pass(true, demoted));
    }
  }

  for (const i of order) {
    const m = markers[i];
    const p = pins[i];
    if (!m || !p || m.showLabel === false || done.has(i)) continue;
    const px = p.x + 7;
    const py = p.y + 7;
    const full = use.full.get(i);
    if (full) {
      m.labelDx = full.x - px;
      m.labelDy = full.y - py;
      m.leaderDash = true;
      continue;
    }
    m.showLabel = false;
    const b = use.short.get(i);
    if (!b) continue;
    shorts.push({
      id: `${SHORT_PREFIX}${m.id}`,
      kind: 'textbox',
      x: toX(b.x),
      y: toY(b.y + b.h / 2),
      text: m.label.trim(),
      color: '',
      subplot: m.subplot,
      yAxis: m.yAxis,
      fontSize: CAPTION_PX,
      textAlign: 'left',
      padding: SHORT_PAD,
      borderWidth: 0,
      bgOpacity: 0,
    });
  }
  return shorts;
}
