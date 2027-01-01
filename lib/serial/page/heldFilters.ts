// Filters that are left out because their pattern ran away on a line (BL857, D734): the other filters go on, the lines it
// hid show again, and the filter bar says why, with a way back. A filter is tried anew once it is changed, turned off and
// on, or turned on again by the visitor; only for this visit, per source. Framework-free.

import type { Stuck } from '../worker/protocol';
import type { FilterSpec } from './readingSettings';

type Spec = Pick<FilterSpec, 'text' | 'regex' | 'caseSensitive'>;

const keyOf = (f: Spec): string => JSON.stringify([f.text, f.regex, f.caseSensitive]);

export class HeldFilters {
  private readonly by = new Map<string, Map<string, Stuck>>();

  /** Why a filter of this source is left out (null: it is not). */
  why(source: string, f: Spec): Stuck | null {
    return this.by.get(source)?.get(keyOf(f)) ?? null;
  }

  /** The filters to run: on, with a text, not held. Forgets those that are no longer on as they were. */
  use(source: string, list: readonly FilterSpec[]): FilterSpec[] {
    const on = list.filter((f) => f.on && f.text !== ''), held = this.by.get(source);
    if (!held) return on;
    const keys = new Set(on.map(keyOf));
    for (const k of held.keys()) if (!keys.has(k)) held.delete(k);
    if (held.size === 0) this.by.delete(source);
    return on.filter((f) => !held.has(keyOf(f)));
  }

  /** Holds the filter `s.part` of those that ran, or each of them that `risky` names when it is not known which it was. */
  hold(source: string, ran: readonly FilterSpec[], s: Stuck, risky: (f: FilterSpec) => boolean): void {
    const which = s.part >= 0 ? ran.slice(s.part, s.part + 1) : ran.filter(risky);
    if (which.length === 0) return;
    let held = this.by.get(source);
    if (!held) this.by.set(source, (held = new Map()));
    for (const f of which) held.set(keyOf(f), s);
  }

  /** The visitor turned it on again. */
  free(source: string, f: Spec): void {
    this.by.get(source)?.delete(keyOf(f));
  }
}
