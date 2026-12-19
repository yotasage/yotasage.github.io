// Named expressions that may use each other in any order: the Variables table and a layout's value fields.
// Each is evaluated after the ones it uses; circular references and uses of a failed one get their own message.
// Framework-free; zero external dependencies; no node:* imports.

import type { Expr } from './ast';
import { evaluateInput, type EvalResult } from './eval';
import { parseExpression } from './parse';
import type { CalcValue } from './value';

export interface VariableDef {
  readonly name: string;
  readonly expr: string;
}

export interface ScopeEntry {
  /** The evaluation as written (before `finish`), when it did not fail. */
  result?: EvalResult;
  error?: string;
}

export interface VariableScope {
  /** Every definition that gave a number (after `finish`), keyed by name; `base` is not included. */
  values: Record<string, CalcValue>;
  /** One entry per definition. */
  entries: Record<string, ScopeEntry>;
  /** The definitions that gave a number, each after the ones it uses. */
  order: string[];
}

export interface ScopeOptions {
  /** Values the expressions may use besides each other (stored variables); a definition of the same name wins. */
  base?: Readonly<Record<string, CalcValue>>;
  /** Applied to each value before the others use it (a layout's default unit for a bare number). */
  finish?: (name: string, value: CalcValue) => CalcValue;
  /** Names an expression may not use, with the message it gets (the quantity a layout solves for). */
  blocked?: ReadonlyMap<string, string>;
}

const BOUND_VAR_CALLS: ReadonlySet<string> = new Set(['diff', 'int', 'integrate']);

/**
 * The names an expression reads as variables: identifiers (`R` in `2*R`, `h` in `100 km / h`, `m` in `5 N * m`).
 * A unit after a number or expression without an operator (`5 m`, `100 km/h`, `5 N*m`) is never a variable.
 */
export function referencedNames(expr: Expr, out: Set<string> = new Set()): Set<string> {
  switch (expr.kind) {
    case 'num':
    case 'unit':
      break;
    case 'ident':
      out.add(expr.name);
      break;
    case 'attach':
      referencedNames(expr.expr, out);
      break;
    case 'unary':
      referencedNames(expr.arg, out);
      break;
    case 'binary':
      referencedNames(expr.left, out);
      referencedNames(expr.right, out);
      break;
    case 'convert':
    case 'assign':
      referencedNames(expr.expr, out);
      break;
    case 'call': {
      const bound = BOUND_VAR_CALLS.has(expr.name.toLowerCase()) && expr.args[1]?.kind === 'ident'
        ? expr.args[1].name
        : null;
      expr.args.forEach((arg, i) => {
        if (bound === null) {
          referencedNames(arg, out);
        } else if (i === 0) {
          // The variable of `diff(x^2, x)` or `int(x*R, x, 0, 1)` is its own, not a stored `x`.
          for (const n of referencedNames(arg)) if (n !== bound) out.add(n);
        } else if (i > 1) {
          referencedNames(arg, out);
        }
      });
      break;
    }
  }
  return out;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Evaluate `defs` (unique names) so that each may use any other, whatever their order. */
export function evaluateVariableSet(defs: readonly VariableDef[], opts: ScopeOptions = {}): VariableScope {
  const base = opts.base ?? {};
  const byName = new Map<string, VariableDef>();
  for (const d of defs) byName.set(d.name, d);

  const deps = new Map<string, string[]>();
  const entries: Record<string, ScopeEntry> = Object.create(null) as Record<string, ScopeEntry>;
  for (const d of defs) {
    try {
      const names = referencedNames(parseExpression(d.expr));
      const blocked = [...names].find((n) => opts.blocked?.has(n));
      if (blocked !== undefined) {
        entries[d.name] = { error: opts.blocked!.get(blocked)! };
        deps.set(d.name, []);
        continue;
      }
      // A definition that uses its own name means the stored value of that name (`R_1` in the field R_1).
      deps.set(d.name, [...names].filter((n) => n !== d.name && byName.has(n)));
      if (names.has(d.name) && !Object.prototype.hasOwnProperty.call(base, d.name)) {
        entries[d.name] = { error: `${d.name} uses itself` };
      }
    } catch (err) {
      entries[d.name] = { error: message(err) };
      deps.set(d.name, []);
    }
  }

  const scope: Record<string, CalcValue> = Object.assign(Object.create(null), base) as Record<string, CalcValue>;
  const values: Record<string, CalcValue> = Object.create(null) as Record<string, CalcValue>;
  const order: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const path: string[] = [];

  const visit = (name: string): void => {
    const st = state.get(name);
    if (st === 'done') return;
    if (st === 'visiting') {
      const cycle = [...path.slice(path.indexOf(name)), name];
      const text = `Circular reference: ${cycle.join(' → ')}`;
      for (const n of cycle) entries[n] ??= { error: text };
      return;
    }
    state.set(name, 'visiting');
    path.push(name);
    const uses = deps.get(name) ?? [];
    for (const dep of uses) visit(dep);
    path.pop();
    state.set(name, 'done');
    if (entries[name]) return;

    for (const dep of uses) {
      if (entries[dep]?.error) {
        entries[name] = { error: `Uses ${dep}, which has an error` };
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(values, dep)) {
        entries[name] = { error: `Uses ${dep}, which is not a number` };
        return;
      }
    }
    try {
      const result = evaluateInput(byName.get(name)!.expr, { vars: scope });
      entries[name] = { result };
      if (result.kind === 'value') {
        const value = opts.finish ? opts.finish(name, result.value) : result.value;
        scope[name] = value;
        values[name] = value;
        order.push(name);
      }
    } catch (err) {
      entries[name] = { error: message(err) };
    }
  };

  for (const d of defs) visit(d.name);
  return { values, entries, order };
}
