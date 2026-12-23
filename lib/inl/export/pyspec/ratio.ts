/**
 * K24b (BL297): a figure of a ratio to a reference log: every text the script draws (axis labels, legend entries, texts,
 * the markers' unit) reads V/V where it would read volts, as the drawn chart does (unitWords.ts). Numbers, fields and
 * series ids stay.
 */
import { ratioText } from '../../unitWords';
import type { PyFigure } from './types';

const TEXT = new Set(['xLabel', 'yLabel', 'label', 'text', 'name', 'title']);

function turn<T>(v: T, key = ''): T {
  if (typeof v === 'string') return (key === 'unit' && v === 'V' ? 'V/V' : TEXT.has(key) ? ratioText(v) : v) as T;
  if (Array.isArray(v)) return (v.length && typeof v[0] === 'number' ? v : v.map((q) => turn(q, key))) as T;
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, q]) => [k, turn(q, k)])) as T;
  return v;
}

/** The visitor's own notes keep their text; a marker's label has its unit from the marks. */
export const ratioFigure = (fig: PyFigure): PyFigure => ({ ...fig, panels: turn(fig.panels), legend: turn(fig.legend) });
