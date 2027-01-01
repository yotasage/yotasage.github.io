// The queries of find and filters, and the lists of lines they give (S2, B-FIND, D37). Framework-free; on the page and in
// the worker, where scan.ts runs them over a line store.
//
// A query (plain text or a regex, case on or off) matches a LINE when it matches the line's text on its own; find counts
// and steps through matching lines, filters show or hide them. Plain text is a regex of the escaped text (V8 searches a
// literal with its string search).

import { cannotRunAway } from '../logging/patternCost';
import { escapeRegExp } from '../logging/text';

export { escapeRegExp };

export interface Query {
  text: string;
  /** The text is a JavaScript regex (else plain text). */
  regex?: boolean;
  /** Upper and lower case differ (default true). */
  caseSensitive?: boolean;
}

export interface Matcher {
  readonly query: Query;
  /** Global, multiline: runs over stretches of lines. */
  readonly global: RegExp;
  /** For one line's text. */
  readonly line: RegExp;
  /** The global regex over joined lines gives exactly the per-line answer (no lookaround). */
  readonly lineSafe: boolean;
  /** Plain text, or a regex whose work on a line has a small fixed limit: it may run anywhere (patternCost.ts, BL856). */
  readonly bounded: boolean;
}

/** 'show': only lines that match; 'hide': lines that match are hidden. */
export type FilterMode = 'show' | 'hide';

export type Compiled = { matcher: Matcher; error?: undefined } | { matcher?: undefined; error: string };

export function compileQuery(query: Query): Compiled {
  if (query.text === '') return { error: 'The search text is empty.' };
  const source = query.regex ? query.text : escapeRegExp(query.text);
  const flags = query.caseSensitive === false ? 'i' : '';
  try {
    const global = new RegExp(source, `${flags}gm`);
    const line = new RegExp(source, `${flags}m`);
    const lineSafe = !(query.regex && /\(\?<?[=!]/.test(source));
    return { matcher: { query, global, line, lineSafe, bounded: !query.regex || cannotRunAway(source) } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Does the matcher match this one line? (The brute-force answer.) */
export function matchesLine(m: Matcher, text: string): boolean {
  return m.line.test(text);
}

// --- sorted line lists -----------------------------------------------------------------------------------------------

/** The page's query lists start their running index here, so entries added in front never take it below 0 (D136). */
export const ROWS_BASE = 2 ** 40;

/** A growing sorted list of line numbers (Float64, so numbers past 2³² stay exact) with a movable front. */
export class LineList {
  /** A running index: entry i is row `dropped + i` of a filtered view. Entries dropped from the front add to it and
   * entries added in front take from it, so every entry keeps its row (S5b, D136). */
  dropped: number;
  private a = new Float64Array(1024);
  private h = 0;
  private n = 0;

  constructor(dropped = 0) {
    this.dropped = dropped;
  }

  get length(): number {
    return this.n - this.h;
  }

  at(i: number): number {
    return this.a[this.h + i];
  }

  push(x: number): void {
    if (this.n === this.a.length) {
      const live = this.n - this.h;
      if (live * 2 > this.a.length) {
        const b = new Float64Array(this.a.length * 2);
        b.set(this.a.subarray(this.h, this.n));
        this.a = b;
      } else this.a.copyWithin(0, this.h, this.n);
      this.n = live;
      this.h = 0;
    }
    this.a[this.n++] = x;
  }

  /** Puts sorted entries, all below the first one, in front. */
  prepend(src: Float64Array): void {
    const k = src.length;
    if (k === 0) return;
    if (this.h < k) {
      const live = this.n - this.h;
      const room = Math.max(k + live, 1024);
      const b = new Float64Array(room + 2 * live + 1024);
      b.set(this.a.subarray(this.h, this.n), room);
      this.a = b;
      this.h = room;
      this.n = room + live;
    }
    this.h -= k;
    this.a.set(src, this.h);
    this.dropped -= k;
  }

  /** The entries (a view: valid until the list changes). */
  view(): Float64Array {
    return this.a.subarray(this.h, this.n);
  }

  /** Index of the first entry ≥ x (length when none). */
  lowerBound(x: number): number {
    let lo = this.h, hi = this.n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.a[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo - this.h;
  }

  /** Drops the entries below `first`. */
  dropBefore(first: number): void {
    if (this.n > this.h && this.a[this.h] < first) {
      const k = this.lowerBound(first);
      this.h += k;
      this.dropped += k;
    }
  }

  clear(): void {
    this.dropped += this.n - this.h;
    this.h = 0;
    this.n = 0;
  }

  toArray(): number[] {
    return Array.from(this.a.subarray(this.h, this.n));
  }
}
