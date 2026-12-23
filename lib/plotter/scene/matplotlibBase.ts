/**
 * What every part of the matplotlib writer shares (BL715, split from matplotlib.ts): the script being written and the
 * short forms for strings, numbers, sizes in points, line styles, marker shapes and colours.
 */
import { mplRuns, mplText, pyColour, pyNum, pyStr } from '../escape';
import { parseScientificRichText } from '../richText';
import type { LineStyle, MarkerShape } from '../types';
import { sig7 } from './code';
import type { ExportFigure } from './export';
import type { SceneFigure, SceneSeries, SceneSubplot } from './figure';

/** Points per figure unit (100 units per inch). */
export const PT = 0.72;
const LS: Record<LineStyle, string> = { solid: '"-"', dashed: '"--"', dotted: '":"', dashdot: '"-."' };
const MK: Record<MarkerShape, string> = { none: '"o"', circle: '"o"', square: '"s"', triangle: '"^"', diamond: '"D"', cross: '"x"' };

export const str = (v: unknown) => pyStr(mplText(v));
export const rich = (v: string) => pyStr(mplRuns(parseScientificRichText(v)));
export const num = (v: number, fallback = 0) => pyNum(v, fallback);
export const n7 = (v: number) => pyNum(sig7(v));
export const pt = (units: number) => pyNum(Math.round(units * PT * 100) / 100);
export const ls = (s: LineStyle) => LS[s] ?? '"-"';
export const mk = (s: MarkerShape) => MK[s] ?? '"o"';

/** A numpy array literal, twelve numbers a line. */
export function arr(values: ArrayLike<number>): string {
  const parts: string[] = [];
  for (let i = 0; i < values.length; i += 12) {
    const row: string[] = [];
    for (let j = i; j < Math.min(values.length, i + 12); j++) row.push(n7(values[j]));
    parts.push(row.join(', '));
  }
  return parts.length <= 1 ? `np.array([${parts[0] ?? ''}])` : `np.array([\n    ${parts.join(',\n    ')},\n])`;
}

/** A colour with its alpha baked in: `to_rgba("#rrggbb", a)`. */
export const rgba = (c: string, fallback: string, alpha: number) => `to_rgba(${pyColour(c, fallback)}, ${num(Math.max(0, Math.min(1, alpha)), 1)})`;

/** A fill colour and the alpha the canvas paints it with (`#…` colours take the opacity, others carry their own). */
export function fillArgs(color: string, fallback: string, opacity: number | undefined, def: number): string {
  const c = color || fallback;
  return c.startsWith('#')
    ? `color=${pyColour(c, fallback)}, alpha=${num(Math.max(0.02, Math.min(0.85, typeof opacity === 'number' ? opacity : def)))}`
    : `color=${pyColour(c, fallback)}`;
}

export class Script {
  readonly lines: string[] = [];
  constructor(
    readonly fig: SceneFigure,
    readonly ef: ExportFigure,
    readonly cols: Map<string, string>
  ) {}
  push(...l: string[]): void {
    this.lines.push(...l);
  }
  /** The variable of a lane's axes (`ax0`) and of its right axis (`ax0r`). */
  axOf(s: SceneSubplot, right = false): string {
    return `ax${s.index}${right && s.yRight ? 'r' : ''}`;
  }
  col(se: SceneSeries): string | null {
    return this.cols.get(se.id) ?? null;
  }
}
