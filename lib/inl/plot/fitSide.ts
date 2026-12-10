/**
 * E4c, E7a: the texts of a figure the on-screen charts place themselves (split from fitText.ts so the page's first load
 * carries only these; the export-only rules stay there). Framework-free and in any unit, y down.
 *
 * - `fitSide`: a text beside a point (the DNL's major carry note): the first of `texts` (longest first) that fits on
 *   the preferred side of the point, else on the other; none fits: the last on the side with more room.
 * - `carryTexts`: the carry note's candidate texts; `pastLines`: a text band moved past the guide lines it would cross.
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
