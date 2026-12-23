// V1a (R25; D521, D522, D532): a capture's modifiers and reads, run after the match. Loading this file registers it
// with capture.ts (`registerMods`): the worker's core imports it, so files and tiles get the changed values, and so
// will the capture builder; the page's first load does not, so it does not carry this code (B-JS).
//
// After each modifier, the text (what a CSV writes) and the number (what a tile shows):
// - lower, upper, trim, replace: the changed text, its number read again (with the column's `read`);
// - scale (× factor ÷ div + offset), words to numbers: the number, written as the shortest text that reads back as it;
// - decimals: the number rounded, written with exactly that many places (−0.00 as 0.00);
// a number modifier on a value that is no number leaves it. A `text` column's number stays NaN. The values are made
// again from the line's own text at each exec, so a value kept from an earlier line (`keep`) is not changed twice.

import { parseDeviceTime, registerMods, toNumber, type Capture, type CaptureColumn, type CaptureSpec, type NumberRead, type ValueMod } from './capture';
import { Rule } from './rule';

const HEX_TEXT = /^(?:0[xX])?([0-9a-fA-F]+)$/;
const BIN_TEXT = /^(?:0[bB])?([01]+)$/;

/** A column's number from its text by its `read` (D522); NaN when the text is not one. */
export function readNumber(text: string, read?: NumberRead): number {
  if (read === undefined) return toNumber(text);
  if (read === 'hms') return parseDeviceTime(text, 'hms');
  const m = (read === 'hex' ? HEX_TEXT : BIN_TEXT).exec(text);
  return m === null ? NaN : Number((read === 'hex' ? '0x' : '0b') + m[1]);
}

/** The text and number a column's read and modifiers give for a captured text (D521, D522). */
export function modValue(text: string, read: NumberRead | undefined, mods: readonly ValueMod[]): { text: string; num: number } {
  let t = text;
  let n = readNumber(t, read);
  for (let k = 0; k < mods.length; k++) {
    const m = mods[k];
    switch (m.kind) {
      case 'lower':
        t = t.toLowerCase();
        n = readNumber(t, read);
        break;
      case 'upper':
        t = t.toUpperCase();
        n = readNumber(t, read);
        break;
      case 'trim':
        t = t.trim();
        n = readNumber(t, read);
        break;
      case 'replace':
        if (m.find !== '') {
          t = t.split(m.find).join(m.with);
          n = readNumber(t, read);
        }
        break;
      case 'scale':
        if (n === n) {
          n = (n * m.factor) / (m.div ?? 1) + (m.offset ?? 0);
          t = String(n);
        }
        break;
      case 'words': {
        const key = t.trim().toLowerCase();
        for (const w of m.words) {
          if (w.text.trim().toLowerCase() === key) {
            n = w.value;
            t = String(n);
            break;
          }
        }
        break;
      }
      case 'decimals':
        if (Number.isFinite(n)) {
          t = n.toFixed(m.places);
          n = Number(t);
          if (n === 0) {
            n = 0;
            if (t.charCodeAt(0) === 45) t = t.slice(1);
          }
        }
        break;
    }
  }
  return { text: t, num: n };
}

interface ColumnMods {
  read?: NumberRead;
  mods: readonly ValueMod[];
}

/** A capture with its columns' modifiers run after each match. */
class ModCapture implements Capture {
  readonly texts: string[] = [];
  nums = new Float64Array(0);
  private per: (ColumnMods | null)[] = [];

  constructor(private readonly base: Capture, private readonly of: (c: CaptureColumn, i: number) => ColumnMods | null) {
    this.size();
  }

  get columns(): readonly CaptureColumn[] {
    return this.base.columns;
  }

  get devTime(): number {
    return this.base.devTime;
  }

  /** A values capture learns its columns on its first line. */
  private size(): void {
    const cols = this.base.columns;
    if (cols.length === this.per.length) return;
    this.per = cols.map(this.of);
    this.texts.length = cols.length;
    this.texts.fill('');
    this.nums = new Float64Array(cols.length).fill(NaN);
  }

  exec(text: string): boolean {
    if (!this.base.exec(text)) return false;
    this.size();
    const cols = this.base.columns;
    const bt = this.base.texts;
    const bn = this.base.nums;
    for (let i = 0; i < cols.length; i++) {
      const c = this.per[i];
      const raw = bt[i];
      if (c === null || raw === '') {
        this.texts[i] = raw;
        this.nums[i] = bn[i];
        continue;
      }
      const r = modValue(raw, c.read, c.mods);
      this.texts[i] = r.text;
      this.nums[i] = cols[i].type === 'text' ? NaN : r.num;
    }
    return true;
  }
}

/** Whether a capture has modifiers or reads to run. */
export function hasMods(spec: CaptureSpec): boolean {
  if (spec.kind === 'values') return !!spec.mods && spec.mods.some((m) => m.mods.length > 0);
  return !!spec.columns && spec.columns.some((c) => (c.mods && c.mods.length > 0) || c.read !== undefined);
}

/** A capture with modifiers wrapped to run them, else the capture itself (registered with capture.ts). */
export function withMods(spec: CaptureSpec, capture: Capture): Capture {
  if (spec.lines && spec.lines.length > 0) {
    // BL666 (D731): only the lines its own steps take
    const rule = new Rule({ steps: spec.lines });
    const exec = capture.exec.bind(capture);
    capture.exec = (text) => rule.test(text) && exec(text);
  }
  if (spec.kind === 'values' && (spec.as || spec.units) && spec.names) {
    // V1b (D545): a values capture's columns named and given units by position (its columns are known: names given).
    const cols = capture.columns as CaptureColumn[];
    for (let i = 0; i < cols.length; i++) {
      const as = spec.as?.[i];
      if (as) cols[i].name = as;
      const unit = spec.units?.[i];
      if (unit) cols[i].unit = unit;
    }
  }
  if (!hasMods(spec)) return capture;
  if (spec.kind === 'values') {
    const byName = new Map((spec.mods ?? []).filter((m) => m.mods.length > 0).map((m) => [m.name, m.mods] as const));
    return new ModCapture(capture, (c) => {
      const mods = byName.get(c.name);
      return mods ? { mods } : null;
    });
  }
  const cols = spec.columns ?? [];
  return new ModCapture(capture, (_c, i) => {
    const s = cols[i];
    return s && ((s.mods && s.mods.length > 0) || s.read) ? { read: s.read, mods: s.mods ?? [] } : null;
  });
}

registerMods(withMods);
