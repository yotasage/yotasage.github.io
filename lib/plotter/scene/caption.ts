/**
 * A caption under the figure (FFT plan E1b): `FigureConfig.caption`, a paragraph of plain text (the FFT tool's
 * conditions, lib/fft/export/caption.ts), drawn under the X axis label across the figure's width. The layout
 * (`computePlotLayout`, layout.ts) wraps it here into lines and adds their height to the bottom margin, so the plot
 * shrinks and nothing else moves; every format draws the same lines at the same place: the display list (PNG, SVG,
 * PDF; `captionItems`), TikZ (`captionTikz`) and matplotlib (`captionPy`). Without a caption nothing is added
 * anywhere, so every file is byte for byte as before.
 *
 * The text size is the tick labels' (`tickFontPx` of the figure's font size: a publication preset's text size, so the
 * CP3 floor holds). The layout has no text measure (the scene's comes later, and a publication font's differs), so
 * the lines are wrapped with a width per character that is at or above a proportional sans face's (DejaVu Sans, the
 * widest of the faces an export uses); a face that still sets a line wider is condensed to the width (`maxWidth`).
 * A caption longer than 40 % of the figure's height ends its last line with an ellipsis. The code writers hand in
 * their own escapers (escape.ts), so the layout, which imports this file, does not load them.
 */
import { tickFontPx } from '../ticks';
import type { SceneFigure } from './figure';
import type { DisplayItem } from './list';

/** Where the layout put the caption: its lines and their block (figure units, y down). */
export interface CaptionLayout {
  lines: string[];
  /** Text size in figure units. */
  size: number;
  /** Distance from one line's top to the next one's. */
  lineHeight: number;
  /** The block's left edge, the first line's top and the width the lines are wrapped to. */
  x: number;
  y: number;
  width: number;
  /** Units the layout added to the bottom margin for the caption (the X label is drawn this much higher). */
  room: number;
}

/** Line pitch as a multiple of the text size. */
export const CAPTION_LINE = 1.3;
/** The block's margin left and right, and the room below its last line (figure units). */
const SIDE = 10;
const BELOW = 4;
/** The most of the figure's height the caption takes. */
const MOST = 0.4;

const NARROW = new Set("il.,:;!|'`Ij");
const SEMI = new Set('fjrt()[]{}-/ ');
const WIDE = new Set('mwMW@%—');

/** An upper bound of `text`'s width at `size` in a proportional face (em widths at or above DejaVu Sans'). */
export function captionWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) {
    if (NARROW.has(ch)) em += 0.32;
    else if (SEMI.has(ch)) em += 0.4;
    else if (WIDE.has(ch)) em += 1;
    else if (ch >= 'A' && ch <= 'Z') em += 0.78;
    else if (ch >= '0' && ch <= '9') em += 0.64;
    else if (ch >= 'a' && ch <= 'z') em += 0.63;
    else em += 0.7;
  }
  return em * size;
}

/** `text` broken into lines at most `width` wide (at spaces; a word wider than a line is broken where it must be). */
export function wrapCaption(text: string, width: number, size: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let word of words) {
    const joined = line ? `${line} ${word}` : word;
    if (captionWidth(joined, size) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    while (captionWidth(word, size) > width) {
      let n = 1;
      const chars = [...word];
      while (n < chars.length && captionWidth(chars.slice(0, n + 1).join(''), size) <= width) n++;
      lines.push(chars.slice(0, n).join(''));
      word = chars.slice(n).join('');
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The caption's place in a `width` × `height` figure whose font size is `fontSize` (FigureConfig.fontSize), or
 * undefined without a caption (blank counts as none).
 */
export function captionLayout(caption: string | undefined, fontSize: number | undefined, width: number, height: number): CaptionLayout | undefined {
  const text = caption?.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  const size = tickFontPx(fontSize);
  const lineHeight = size * CAPTION_LINE;
  const w = Math.max(size * 8, width - 2 * SIDE);
  let lines = wrapCaption(text, w, size);
  const most = Math.max(1, Math.floor((height * MOST - BELOW) / lineHeight));
  if (lines.length > most) {
    lines = lines.slice(0, most);
    let last = lines[most - 1];
    while (last && captionWidth(`${last}…`, size) > w) last = last.slice(0, -1);
    lines[most - 1] = `${last.trimEnd()}…`;
  }
  const room = lines.length * lineHeight + BELOW;
  return { lines, size, lineHeight, x: SIDE, y: height - room, width: w, room };
}

/** The caption's text items (one per line, in the theme's text colour and the labels' face, regular weight). */
export function captionItems(fig: SceneFigure, out: DisplayItem[]): void {
  const c = fig.layout.caption;
  if (!c) return;
  const font = { weight: '400', size: c.size, family: fig.fonts.label.family };
  for (let i = 0; i < c.lines.length; i++) {
    out.push({ k: 'text', text: c.lines[i], x: c.x, y: c.y + i * c.lineHeight, font, color: fig.theme.fg, align: 'left', baseline: 'top', maxWidth: c.width });
  }
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * The caption as a TikZ node at its place (TikZ's 0.75 pt per unit, tikz.ts); `colour` names a colour there, `tex`
 * escapes text (escape.ts `texText`).
 */
export function captionTikz(fig: SceneFigure, colour: (value: string) => string, tex: (text: string) => string): string[] {
  const c = fig.layout.caption;
  if (!c) return [];
  const pt = (u: number) => `${r2(u * 0.75)}pt`;
  // `{}` after each `\\` so a line that starts with `[` is not read as the break's option.
  const body = c.lines.map(tex).join(' \\\\{} ');
  return ['', '% Caption', `\\node[anchor=north west, inner sep=0pt, align=left, text=${colour(fig.theme.fg)}, font=\\fontsize{${pt(c.size)}}{${pt(c.lineHeight)}}\\selectfont] at (${pt(c.x)},${pt(-c.y)}) {${body}};`];
}

/**
 * The caption as matplotlib's `fig.text` at its place (the script's `W` × `H` units, 0.72 pt per unit); `str` makes a
 * Python string of text, `colour` of a colour (escape.ts `pyStr(mplText(…))`, `pyColour`).
 */
export function captionPy(fig: SceneFigure, str: (text: string) => string, colour: (value: string, fallback: string) => string): string[] {
  const c = fig.layout.caption;
  if (!c) return [];
  return ['', '# Caption', `fig.text(${r2(c.x)} / W, 1 - ${r2(c.y)} / H, ${str(c.lines.join('\n'))}, ha="left", va="top", fontsize=${r2(c.size * 0.72)}, color=${colour(fig.theme.fg, '#0f172a')}, linespacing=${CAPTION_LINE})`];
}
