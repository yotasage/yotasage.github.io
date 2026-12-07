/**
 * N4b: the page's side of comparing captures (docs/plotter/notes-N4.md "N4b"): which formula traces to evaluate again
 * when a trace's transform changes (an alignment, a typed X offset, undo), and the difference trace A − B. Pure; the
 * page loads it with `await import` only when it needs it, since it reads the formula reader (math.ts `formulaNames`),
 * which otherwise lives only in the data core.
 */
import { formulaRefForSignal } from './formulaInsert';
import { formulaNames } from './math';
import type { TraceConfig } from './types';

type Formulaic = Pick<TraceConfig, 'id' | 'label' | 'expression'>;

/**
 * The formula traces to evaluate again, in an order where a formula comes after every formula it reads: those whose
 * own transform changed (`changedIds`: their grid offset is their X offset) and those that read, by label, a trace whose
 * transform changed or a formula evaluated again before them.
 */
export function followTargets(traces: readonly Formulaic[], changedIds: ReadonlySet<string>): string[] {
  const dirty = new Set<string>();
  for (const t of traces) if (changedIds.has(t.id)) dirty.add(t.label.toLowerCase());
  const reads = new Map<string, string[]>();
  for (const t of traces) if (t.expression !== undefined) reads.set(t.id, formulaNames(t.expression).map((n) => n.toLowerCase()));
  // Every formula reached (a reader of a reader too), then in order: one is next when no formula left reads into it.
  const hit = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of traces) {
      const names = reads.get(t.id);
      if (!names || hit.has(t.id) || (!changedIds.has(t.id) && !names.some((n) => dirty.has(n)))) continue;
      hit.add(t.id);
      dirty.add(t.label.toLowerCase());
      grew = true;
    }
  }
  const out: string[] = [];
  const left = traces.filter((t) => hit.has(t.id));
  while (left.length > 0) {
    const waiting = new Set(left.map((t) => t.label.toLowerCase()));
    let k = left.findIndex((t) => !(reads.get(t.id) ?? []).some((n) => n !== t.label.toLowerCase() && waiting.has(n)));
    if (k < 0) k = 0; // a cycle: any order
    out.push(left[k].id);
    left.splice(k, 1);
  }
  return out;
}

/**
 * The difference trace of reference `a` and trace `b`: the formula `a − b` by their labels (their transformed copies,
 * X offsets included) and a label not yet taken ("C3 − C4", "C3 − C4 (2)"); null when a label cannot be written in a
 * formula (it holds both quote characters).
 */
export function differenceFormula(a: Pick<TraceConfig, 'label'>, b: Pick<TraceConfig, 'label'>, taken: readonly string[]): { expression: string; label: string } | null {
  const ra = formulaRefForSignal(a.label, '');
  const rb = formulaRefForSignal(b.label, '');
  if (!ra || !rb) return null;
  const base = `${a.label} − ${b.label}`;
  const used = new Set(taken.map((l) => l.toLowerCase()));
  let label = base;
  for (let k = 2; used.has(label.toLowerCase()); k++) label = `${base} (${k})`;
  return { expression: `${ra} - ${rb}`, label };
}
