/**
 * E4c: where a text of a figure fits, the same rules for the drawn chart, the Python script (which runs them again
 * with matplotlib's own text sizes) and the TikZ document. Framework-free and in any unit, y down.
 *
 * - `fitSide`: a text beside a point (the DNL's major carry note): the first of `texts` (longest first) that fits on
 *   the preferred side of the point, else on the other; none fits: the last on the side with more room.
 * - `fitStack`: the turned y labels of panels stacked in one column. A panel without a label lends its height to the
 *   labelled panel above it (the top ones to the first labelled panel below), so a label shared by several panels
 *   has their room. Each label stays centred on its own panel and within its room: one line at its size, else two
 *   lines (broken at the space nearest the middle), else one or two lines shrunk to at least `minSize`, else shrunk
 *   until it fits. Two labels in one column then never touch.
 */

export type Side = 'left' | 'right';

export interface SideFit {
  text: string;
  /** The side of the point the text goes to. */
  side: Side;
  fits: boolean;
}

/** `room` = the room left and right of the point; `width(text)` in the same unit. */
export function fitSide(texts: readonly string[], prefer: Side, room: Readonly<Record<Side, number>>, width: (t: string) => number): SideFit {
  const other: Side = prefer === 'left' ? 'right' : 'left';
  for (const text of texts) {
    const w = width(text);
    if (w <= room[prefer]) return { text, side: prefer, fits: true };
    if (w <= room[other]) return { text, side: other, fits: true };
  }
  const text = texts[texts.length - 1] ?? '';
  return { text, side: room[other] > room[prefer] ? other : prefer, fits: false };
}

/** The candidate texts of the major carry note, longest first: words, codes and bit; codes and bit; codes. */
export function carryTexts(words: string, prev: number, code: number, bit: string): string[] {
  const codes = `${prev}→${code}`;
  const out = [`${words} ${codes}${bit}`, `${codes}${bit}`, codes];
  return out.filter((t, i) => out.indexOf(t) === i);
}

export interface StackSlot {
  /** The panel's top and bottom edge (y down). */
  top: number;
  bottom: number;
  /** Its y label ('' none). */
  text: string;
}

export interface StackFit {
  lines: string[];
  size: number;
  /** The room's length (the label is centred on its panel within it). */
  room: number;
}

/** The two lines of `t` broken at the space nearest its middle (null: no space). */
export function twoLines(t: string): [string, string] | null {
  let cut = -1;
  for (let i = 0; i < t.length; i++) if (t[i] === ' ' && (cut < 0 || Math.abs(i - t.length / 2) < Math.abs(cut - t.length / 2))) cut = i;
  return cut < 0 ? null : [t.slice(0, cut), t.slice(cut + 1)];
}

/**
 * The y labels of one column (`slots` top to bottom). `width(text, size)` is a line's length; `gap` is kept clear at
 * each end of a room; `wrap` false keeps one line (the drawn chart). null for a panel without a label.
 */
export function fitStack(slots: readonly StackSlot[], width: (t: string, size: number) => number, size: number, minSize: number, gap = 0, wrap = true): (StackFit | null)[] {
  const owner = slots.map((s, i) => (s.text ? i : -1));
  let last = -1;
  for (let i = 0; i < slots.length; i++) if (owner[i] >= 0) last = i;
  else owner[i] = last;
  const first = owner.findIndex((o) => o >= 0);
  for (let i = 0; i < slots.length && owner[i] < 0; i++) owner[i] = first;
  return slots.map((s, i) => {
    if (!s.text) return null;
    let top = Infinity;
    let bottom = -Infinity;
    owner.forEach((o, j) => {
      if (o !== i) return;
      top = Math.min(top, slots[j].top);
      bottom = Math.max(bottom, slots[j].bottom);
    });
    const c = (s.top + s.bottom) / 2;
    const room = Math.max(0, 2 * Math.min(c - top, bottom - c) - 2 * gap);
    const one = [s.text];
    const two = wrap ? twoLines(s.text) : null;
    const long = (ls: string[], z: number) => Math.max(...ls.map((l) => width(l, z)));
    if (long(one, size) <= room) return { lines: one, size, room };
    if (two && long(two, size) <= room) return { lines: two, size, room };
    const shrunk = (ls: string[]) => Math.min(size, (size * room) / Math.max(1e-9, long(ls, size)));
    if (shrunk(one) >= minSize) return { lines: one, size: shrunk(one), room };
    if (two && shrunk(two) >= minSize) return { lines: two, size: shrunk(two), room };
    const ls = two ?? one;
    return { lines: ls, size: shrunk(ls), room };
  });
}

// ── E4d: builders' texts in free space ─────────────────────────────────────────────────────────────────────────────

export type TextCorner = 'tr' | 'tl' | 'br' | 'bl';

/** Does the segment (ax, ay) → (bx, by) touch the box (x0, y0)–(x1, y1)? (Liang–Barsky; false with a NaN end.) */
export function segmentMeets(ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number): boolean {
  if (!(Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(bx) && Number.isFinite(by))) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const sides: [number, number][] = [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * The corner of a plot (`x`, `y`, `w`, `h`, y down) for a `tw` × `th` text inset by `ix`, `iy` from its edges: the first
 * of `order` whose box crosses no segment of the polyline `xy` (x, y pairs in the same unit; a NaN breaks it, a lone
 * point counts); the first, not `free`, when none is. Both the drawn chart and the Python and TikZ specs ask it in the
 * chart's own pixels, so every writer puts the text in the same corner.
 */
export function freeCorner(x: number, y: number, w: number, h: number, tw: number, th: number, ix: number, iy: number, xy: ArrayLike<number>, order: readonly TextCorner[] = ['tr', 'tl', 'br', 'bl']): { corner: TextCorner; free: boolean } {
  for (const c of order) {
    const x0 = c[1] === 'l' ? x + ix : x + w - ix - tw;
    const y0 = c[0] === 't' ? y + iy : y + h - iy - th;
    let hit = false;
    for (let i = 0; i + 1 < xy.length && !hit; i += 2) {
      const j = i + 2 < xy.length && Number.isFinite(xy[i + 2]) ? i + 2 : i;
      hit = segmentMeets(xy[i], xy[i + 1], xy[j], xy[j + 1], x0, y0, x0 + tw, y0 + th);
    }
    if (!hit) return { corner: c, free: true };
  }
  return { corner: order[0], free: false };
}

/**
 * The offset from a plot's edge of a text band `h` high first put `off` from it, moved past every line (its distance
 * from the same edge) it would cross, `gap` clear of it; `off` itself when that would take it past `max`.
 */
export function pastLines(off: number, h: number, lines: readonly number[], gap: number, max: number): number {
  let o = off;
  for (let k = 0; k <= lines.length; k++) {
    const crossed = lines.filter((d) => d > o - gap && d < o + h + gap);
    if (!crossed.length) return o + h <= max ? o : off;
    o = Math.max(...crossed) + gap;
  }
  return off;
}

/** A spec's text set in a corner of its panel (axes fractions 0 or 1), which Python's fit_corner and tikz.ts may move. */
export const cornerText = (s: { kind: string; frame?: string; x?: unknown; y?: unknown }): boolean => s.kind === 'text' && s.frame === 'axes' && (s.x === 0 || s.x === 1) && (s.y === 0 || s.y === 1);
