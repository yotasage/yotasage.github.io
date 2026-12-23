/**
 * K24b (BL297): words for a log that is a ratio to its reference (V ÷ Vref, reference.ts): its levels have no unit, so
 * where volts would be written it reads V/V, with volts' prefixes kept (mV/V, µV/V). The engine marks such results
 * (`LogView.unit`, `LinearityResult.unit`); every text is written as for volts and turned here, so the charts, tables and
 * exports keep one set of words. Framework-free; the page's first load carries it (keep it small).
 */
/** The page's words (lib/ui/i18n's `TFunc`; its own copy, as the engine's checks compile without JSX). */
type TFunc = (key: string, vars?: Record<string, string | number>) => string;

/** The unit of a log's values where they are not volts. */
export type LevelUnit = 'V/V';

// A volt after a number or an opening bracket ("3.1 mV", "(V)", "(µV per code)"); not "V ÷ Vref", "V−" or a word.
const VOLT = /(\d[ \u202f\u00a0]?|[([])([nµm]?)V(?![\w÷−-])(?!\/V)(?! [÷−])(\/)?/g;

/** `s` with every voltage as a ratio: "96.1762 mV" → "96.1762 mV/V", "Level (V)" → "Level (V/V)", "V/s" → "V/V per s". */
export const ratioText = (s: string): string => s.replace(VOLT, (_, a: string, p: string, per?: string) => `${a}${p}V/V${per ? ' per ' : ''}`);

/** `s` in the unit of `u`: as it is for volts (no unit), else as a ratio. */
export const inUnitOf = (u: LevelUnit | undefined, s: string): string => (u ? ratioText(s) : s);

/** `t` whose words are in the unit of `u`; `t` itself for volts. */
export const unitT = (t: TFunc, u: LevelUnit | undefined): TFunc => (u ? (k, v) => ratioText(t(k, v)) : t);

/** A drawn chart's texts as a ratio's when `ratio` (inside its groups too), else the same list. */
export const ratioItems = <T extends { k: string }>(items: T[], ratio?: boolean): T[] =>
  ratio ? items.map((i) => {
    const q = i as unknown as { text?: string; items?: T[] };
    return i.k === 'text' ? { ...i, text: ratioText(q.text!) } : q.items ? { ...i, items: ratioItems(q.items, true) } : i;
  }) : items;

/** A table's number columns in the unit of `u` (heads, tooltips and cells); the same columns for volts. */
export const unitCols = <C extends { label: string; title?: string; num?: boolean; text(r: never): string }>(cols: C[], u: LevelUnit | undefined): C[] =>
  u ? cols.map((c) => (c.num ? { ...c, label: ratioText(c.label), ...(c.title && { title: ratioText(c.title) }), text: (r: never) => ratioText(c.text(r)) } : c)) : cols;

/** A CSV whose first row (its heads, no visitor's text in them) is in the unit of `u`. */
export const unitHead = (u: LevelUnit | undefined, csv: string): string => (u ? csv.replace(/^[^\r\n]*/, ratioText) : csv);
