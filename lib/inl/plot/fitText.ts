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
