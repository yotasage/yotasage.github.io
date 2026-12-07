/**
 * The Calculator's chips (F18, F50): what a signal chip inserts, so the formula reader of `math.ts` finds the
 * signal, and how a chip's text goes into the formula at the caret or around the selection.
 */

/** Function names of the formula reader that a bare signal name must not shadow, and its constants. */
const RESERVED = new Set([
  'pi', 'e', 'x', 't', 'time',
  'abs', 'sqrt', 'log', 'ln', 'log10', 'exp', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'db20', 'db10', 'sign', 'pow', 'min', 'max', 'clip', 'clamp', 'unwrap', 'diff', 'integ', 'movavg', 'smooth',
  'detrend', 'norm', 'ch', 'rms', 'envelope', 'if', 'savgol', 'lowpass', 'highpass', 'bandpass', 'delay',
  'xcorr', 'tfmag', 'tfphase', 'tfcoh',
]);

/**
 * The text a signal chip inserts for `name`: the bare name when the reader takes it as one identifier
 * (`[A-Za-z_][A-Za-z0-9_]*`, not a function or constant), else the name quoted (`"v [V]"`, which the reader looks up
 * as written), else `fallback` (the signal's `c<n>` name) when the name holds both quote characters.
 */
export function formulaRefForSignal(name: string, fallback: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED.has(name.toLowerCase())) return name;
  if (name.length > 0 && !name.includes('"')) return `"${name}"`;
  if (name.length > 0 && !name.includes("'")) return `'${name}'`;
  return fallback;
}

export interface FormulaEdit {
  value: string;
  /** Caret (or selection) to set after the edit. */
  selStart: number;
  selEnd: number;
}

const JOINS = /[A-Za-z0-9_.)\]"']/;

/**
 * Inserts a signal reference at the caret, replacing the selection. A space is put between it and a name, number or
 * closing bracket it would otherwise run into.
 */
export function insertSignal(value: string, selStart: number, selEnd: number, ref: string): FormulaEdit {
  const a = clampIndex(Math.min(selStart, selEnd), value);
  const b = clampIndex(Math.max(selStart, selEnd), value);
  const before = value.slice(0, a);
  const after = value.slice(b);
  const lead = before.length > 0 && JOINS.test(before[before.length - 1]) ? ' ' : '';
  const trail = after.length > 0 && JOINS.test(after[0]) ? ' ' : '';
  const text = lead + ref + trail;
  const caret = a + lead.length + ref.length;
  return { value: before + text + after, selStart: caret, selEnd: caret };
}

/**
 * Inserts a function template such as `movavg(, 11)` at the caret. The selection, if any, goes into the first
 * argument (`movavg(c1, 11)`) and the caret goes after the call; without a selection the caret is left in the first
 * argument so the next chip or typing fills it.
 */
export function insertFunction(value: string, selStart: number, selEnd: number, template: string): FormulaEdit {
  const a = clampIndex(Math.min(selStart, selEnd), value);
  const b = clampIndex(Math.max(selStart, selEnd), value);
  const selected = value.slice(a, b).trim();
  const hole = template.indexOf('(') + 1;
  const head = hole > 0 ? template.slice(0, hole) : template;
  const tail = hole > 0 ? template.slice(hole) : '';
  const before = value.slice(0, a);
  const after = value.slice(b);
  const lead = before.length > 0 && JOINS.test(before[before.length - 1]) ? ' ' : '';
  const text = lead + head + selected + tail;
  const next = before + text + after;
  const caret = selected
    ? a + text.length
    : a + lead.length + head.length;
  return { value: next, selStart: caret, selEnd: caret };
}

function clampIndex(i: number, value: string): number {
  if (!Number.isFinite(i)) return value.length;
  return Math.max(0, Math.min(value.length, Math.trunc(i)));
}
