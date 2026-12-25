// Shareable bidirectional Equation Layouts (`SmartCalcLayoutV1`), curated presets,
// strict JSON import/export validator, and bidirectional solver for Smart Calculator.
// Framework-free; zero external dependencies; no node:* imports.

import { exprToLatex, exprToText } from './ast';
import { evalAstNumeric, suggestValueConversions } from './eval';
import { parseEquation, solveEquationNumeric, solveEquationSymbolic } from './invert';
import { parseExpression } from './parse';
import { evaluateVariableSet } from './scope';
import { type CompanionHint, getCompanionHints } from './hints';
import { dimIsZero, parseUnitExpr, type UnitSpec } from './units';
import {
  applyUnit,
  CalcError,
  type CalcValue,
  formatBaseSI,
  formatValueLatex,
  formatValueText,
  vConvert,
} from './value';

export type LayoutCategory = 'rc-rlc' | 'rf-waves' | 'power-dc' | 'decibels' | 'mechanics' | 'geometry' | 'custom';

export interface LayoutVariable {
  symbol: string;
  label: string;
  defaultUnit?: string;
  example?: string;
}

export interface LayoutSolverOverride {
  expr: string;
  latex?: string;
}

export interface SmartCalcLayoutV1 {
  schemaVersion: 1;
  id: string;
  name: string;
  category: LayoutCategory;
  description: string;
  equation: string;
  latex?: string;
  variables: LayoutVariable[];
  solvers?: Record<string, LayoutSolverOverride>;
  builtIn?: boolean;
}

export interface SmartCalcLayoutBundleV1 {
  schemaVersion: 1;
  layouts: SmartCalcLayoutV1[];
}

export interface LayoutSolveResult {
  solveFor: string;
  value: CalcValue;
  text: string;
  latex: string;
  baseSI: string;
  formulaLatex: string;
  expressionText: string;
  calculatorExpr: string;
  hints: CompanionHint[];
  conversions: UnitSpec[];
  method: 'preset' | 'symbolic' | 'numeric';
}

export const LAYOUT_CATEGORIES: readonly LayoutCategory[] = [
  'rc-rlc',
  'rf-waves',
  'power-dc',
  'decibels',
  'mechanics',
  'geometry',
  'custom',
];

const VALID_CATEGORY_SET = new Set<string>(LAYOUT_CATEGORIES);

/** The built-in presets live in `./layoutPresets` (kept out of this file for the 40 kB budget). */
export { BUILTIN_LAYOUTS } from './layoutPresets';

// ---------------------------------------------------------------------------
// JSON Serialization & Strict Validation
// ---------------------------------------------------------------------------

function stripRuntimeFlags(layout: SmartCalcLayoutV1): SmartCalcLayoutV1 {
  const clean: SmartCalcLayoutV1 = {
    schemaVersion: 1,
    id: layout.id,
    name: layout.name,
    category: layout.category,
    description: layout.description,
    equation: layout.equation,
    variables: layout.variables.map((v) => ({
      symbol: v.symbol,
      label: v.label,
      ...(v.defaultUnit ? { defaultUnit: v.defaultUnit } : {}),
      ...(v.example ? { example: v.example } : {}),
    })),
  };
  if (layout.latex) clean.latex = layout.latex;
  if (layout.solvers && Object.keys(layout.solvers).length > 0) clean.solvers = layout.solvers;
  return clean;
}

export function serializeLayout(layout: SmartCalcLayoutV1): string {
  return JSON.stringify(stripRuntimeFlags(layout), null, 2);
}

export function serializeLayoutBundle(layouts: readonly SmartCalcLayoutV1[]): string {
  const bundle: SmartCalcLayoutBundleV1 = {
    schemaVersion: 1,
    layouts: layouts.map(stripRuntimeFlags),
  };
  return JSON.stringify(bundle, null, 2);
}

export type ValidationResult =
  | { ok: true; layouts: SmartCalcLayoutV1[] }
  | { ok: false; errors: string[] };

const SYMBOL_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function validateSingleLayout(raw: unknown, prefix: string): { layout?: SmartCalcLayoutV1; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: [`${prefix}: expected a JSON object`] };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.schemaVersion !== 1) {
    errors.push(`${prefix}.schemaVersion must be 1`);
  }
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id || id.length > 80) errors.push(`${prefix}.id must be a non-empty string (≤ 80 chars)`);

  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || name.length > 100) errors.push(`${prefix}.name must be a non-empty string (≤ 100 chars)`);

  const category = typeof obj.category === 'string' && VALID_CATEGORY_SET.has(obj.category)
    ? (obj.category as LayoutCategory)
    : 'custom';
  if (obj.category !== undefined && (typeof obj.category !== 'string' || !VALID_CATEGORY_SET.has(obj.category))) {
    errors.push(`${prefix}.category must be one of: ${LAYOUT_CATEGORIES.join(', ')}`);
  }

  const description = typeof obj.description === 'string' ? obj.description.trim() : '';
  const equation = typeof obj.equation === 'string' ? obj.equation.trim() : '';
  if (!equation) {
    errors.push(`${prefix}.equation is required`);
  } else {
    try {
      parseEquation(equation);
    } catch (err) {
      errors.push(`${prefix}.equation invalid: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (!Array.isArray(obj.variables) || obj.variables.length < 2) {
    errors.push(`${prefix}.variables must be an array of at least 2 variables`);
  }

  const variables: LayoutVariable[] = [];
  const seenSyms = new Set<string>();
  if (Array.isArray(obj.variables)) {
    for (let i = 0; i < obj.variables.length; i++) {
      const v = obj.variables[i] as Record<string, unknown> | null;
      if (!v || typeof v !== 'object' || Array.isArray(v)) {
        errors.push(`${prefix}.variables[${i}] must be an object`);
        continue;
      }
      const sym = typeof v.symbol === 'string' ? v.symbol.trim() : '';
      const label = typeof v.label === 'string' ? v.label.trim() : '';
      if (!sym || !SYMBOL_RE.test(sym)) {
        errors.push(`${prefix}.variables[${i}].symbol "${sym}" must be a valid identifier`);
      } else if (seenSyms.has(sym)) {
        errors.push(`${prefix}.variables[${i}].symbol "${sym}" is duplicated`);
      } else {
        seenSyms.add(sym);
      }
      if (!label) errors.push(`${prefix}.variables[${i}].label is required`);
      const defaultUnit = typeof v.defaultUnit === 'string' && v.defaultUnit.trim() ? v.defaultUnit.trim() : undefined;
      if (defaultUnit && !parseUnitExpr(defaultUnit)) {
        errors.push(`${prefix}.variables[${i}].defaultUnit "${defaultUnit}" is not a recognized unit`);
      }
      const example = typeof v.example === 'string' && v.example.trim() ? v.example.trim() : undefined;
      variables.push({ symbol: sym, label: label || sym, defaultUnit, example });
    }
  }

  let solvers: Record<string, LayoutSolverOverride> | undefined;
  if (obj.solvers !== undefined) {
    if (!obj.solvers || typeof obj.solvers !== 'object' || Array.isArray(obj.solvers)) {
      errors.push(`${prefix}.solvers must be an object mapping variable symbols to { expr, latex? }`);
    } else {
      solvers = {};
      for (const [key, val] of Object.entries(obj.solvers as Record<string, unknown>)) {
        if (!val || typeof val !== 'object' || Array.isArray(val)) {
          errors.push(`${prefix}.solvers.${key} must be an object`);
          continue;
        }
        const sv = val as Record<string, unknown>;
        const expr = typeof sv.expr === 'string' ? sv.expr.trim() : '';
        if (!expr) {
          errors.push(`${prefix}.solvers.${key}.expr is required`);
          continue;
        }
        try {
          parseExpression(expr);
        } catch (err) {
          errors.push(`${prefix}.solvers.${key}.expr invalid: ${err instanceof Error ? err.message : String(err)}`);
        }
        solvers[key] = {
          expr,
          latex: typeof sv.latex === 'string' && sv.latex.trim() ? sv.latex.trim() : undefined,
        };
      }
    }
  }

  if (errors.length > 0) return { errors };

  return {
    errors: [],
    layout: {
      schemaVersion: 1,
      id,
      name,
      category,
      description,
      equation,
      latex: typeof obj.latex === 'string' && obj.latex.trim() ? obj.latex.trim() : undefined,
      variables,
      solvers,
    },
  };
}

/** Validate a JSON string containing either a single `SmartCalcLayoutV1` or a `SmartCalcLayoutBundleV1`. */
export function validateLayoutJson(rawText: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return { ok: false, errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`] };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['Root JSON value must be a layout object or bundle object'] };
  }

  const root = parsed as Record<string, unknown>;
  if (Array.isArray(root.layouts)) {
    const errors: string[] = [];
    if (root.schemaVersion !== 1) errors.push('bundle.schemaVersion must be 1');
    if (root.layouts.length === 0) errors.push('bundle.layouts must contain at least one layout');
    const layouts: SmartCalcLayoutV1[] = [];
    for (let i = 0; i < root.layouts.length; i++) {
      const res = validateSingleLayout(root.layouts[i], `layouts[${i}]`);
      errors.push(...res.errors);
      if (res.layout) layouts.push(res.layout);
    }
    return errors.length > 0 ? { ok: false, errors } : { ok: true, layouts };
  }

  const single = validateSingleLayout(root, 'layout');
  if (single.errors.length > 0 || !single.layout) return { ok: false, errors: single.errors };
  return { ok: true, layouts: [single.layout] };
}

// ---------------------------------------------------------------------------
// Bidirectional Layout Solver
// ---------------------------------------------------------------------------

/** Give a bare dimensionless number (real or complex) the variable's `defaultUnit`. */
function withDefaultUnit(val: CalcValue, variable: LayoutVariable): { value: CalcValue; applied: boolean } {
  if (variable.defaultUnit && dimIsZero(val.dim) && !val.logKind && !val.tempKind && !val.dataKind && !val.angleKind) {
    const defUnit = parseUnitExpr(variable.defaultUnit);
    if (defUnit) return { value: applyUnit(val, defUnit), applied: true };
  }
  return { value: val, applied: false };
}

/**
 * Evaluate the value fields of every variable but `solveFor`. A field may use the other fields (`2*R_1`) and the
 * stored variables in `storedVars`, in any order; a field of the same name as a stored variable wins.
 */
function evaluateLayoutInputs(
  layout: SmartCalcLayoutV1,
  solveFor: string,
  inputs: Readonly<Record<string, string>>,
  storedVars: Readonly<Record<string, CalcValue>>,
): { values: Record<string, CalcValue>; order: string[]; defaultApplied: Set<string> } {
  const known = layout.variables.filter((v) => v.symbol !== solveFor);
  for (const v of known) {
    if (!(inputs[v.symbol] ?? '').trim()) throw new CalcError(`Enter a value for ${v.label}`);
  }
  const bySymbol = new Map(known.map((v) => [v.symbol, v]));
  const defaultApplied = new Set<string>();
  const scope = evaluateVariableSet(
    known.map((v) => ({ name: v.symbol, expr: inputs[v.symbol].trim() })),
    {
      base: storedVars,
      finish: (name, value) => {
        const res = withDefaultUnit(value, bySymbol.get(name)!);
        if (res.applied) defaultApplied.add(name);
        return res.value;
      },
      blocked: new Map([[solveFor, `Uses ${solveFor}, which is being solved for`]]),
    },
  );
  for (const v of known) {
    const entry = scope.entries[v.symbol];
    if (entry?.error) throw new CalcError(`${v.label}: ${entry.error}`);
    if (!Object.prototype.hasOwnProperty.call(scope.values, v.symbol)) {
      throw new CalcError(`${v.label} must evaluate to a numeric value`);
    }
  }
  return { values: scope.values, order: scope.order, defaultApplied };
}

const PLAIN_NUMBER_RE = /^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/;

/** Build a human-friendly calculator expression with substituted input values for "Send to Calculator". */
function buildCalculatorExpr(
  targetRhs: string,
  inputs: Readonly<Record<string, string>>,
  variables: readonly LayoutVariable[],
  solveFor: string,
  order: readonly string[],
  defaultApplied: ReadonlySet<string>,
): string {
  // Each assignment after the fields it uses, so the lines evaluate top to bottom.
  const rank = new Map(order.map((name, i) => [name, i]));
  const assignments = variables
    .filter((v) => v.symbol !== solveFor && (inputs[v.symbol] ?? '').trim())
    .sort((a, b) => (rank.get(a.symbol) ?? 0) - (rank.get(b.symbol) ?? 0))
    .map((v) => {
      const raw = inputs[v.symbol].trim();
      if (defaultApplied.has(v.symbol) && v.defaultUnit) {
        const rhs = PLAIN_NUMBER_RE.test(raw) ? `${raw} ${v.defaultUnit}` : `(${raw}) ${v.defaultUnit}`;
        return `${v.symbol} = ${rhs}`;
      }
      return `${v.symbol} = ${raw}`;
    });
  return assignments.length > 0 ? `${assignments.join('\n')}\n${solveFor} = ${targetRhs}` : `${solveFor} = ${targetRhs}`;
}

/**
 * Solve any variable `solveFor` in `layout` given string values for the remaining variables. A value may be an
 * expression of the other fields and of `storedVars` (the calculator's Variables table).
 */
export function solveLayout(
  layout: SmartCalcLayoutV1,
  solveFor: string,
  inputs: Readonly<Record<string, string>>,
  storedVars: Readonly<Record<string, CalcValue>> = {},
): LayoutSolveResult {
  const targetVar = layout.variables.find((v) => v.symbol === solveFor);
  if (!targetVar) throw new CalcError(`Variable "${solveFor}" is not part of layout "${layout.name}"`);

  const { values: knownVars, order, defaultApplied } = evaluateLayoutInputs(layout, solveFor, inputs, storedVars);

  let value: CalcValue;
  let formulaLatex: string;
  let expressionText: string;
  let method: 'preset' | 'symbolic' | 'numeric';

  const override = layout.solvers?.[solveFor];
  if (override) {
    const ast = parseExpression(override.expr);
    value = evalAstNumeric(ast, { vars: knownVars });
    expressionText = override.expr;
    formulaLatex = override.latex ?? `${exprToLatex(parseExpression(solveFor))} = ${exprToLatex(ast)}`;
    method = 'preset';
  } else {
    const symbolic = solveEquationSymbolic(layout.equation, solveFor);
    if (symbolic) {
      value = evalAstNumeric(symbolic.expr, { vars: knownVars });
      expressionText = symbolic.text;
      formulaLatex = symbolic.latex;
      method = 'symbolic';
    } else {
      const targetUnit = targetVar.defaultUnit ? parseUnitExpr(targetVar.defaultUnit) : null;
      value = solveEquationNumeric(layout.equation, solveFor, knownVars, targetUnit);
      expressionText = layout.equation;
      const eq = parseEquation(layout.equation);
      formulaLatex = layout.latex ?? `${exprToLatex(eq.lhs)} = ${exprToLatex(eq.rhs)}`;
      method = 'numeric';
    }
  }

  // If target variable's default unit is a log unit (e.g. dBm) or affine temperature, honor it nicely.
  if (targetVar.defaultUnit && !value.unitForced) {
    const defUnit = parseUnitExpr(targetVar.defaultUnit);
    if (defUnit && (defUnit.logKind || defUnit.tempKind)) {
      try {
        value = vConvert(value, defUnit);
      } catch {
        // Keep smart auto-prefixed unit
      }
    }
  } else if (value.unitForced && value.unitHint?.symbol === 'Hz' && targetVar.defaultUnit === 'Hz') {
    value = { ...value, unitForced: false };
  }

  const targetRhs =
    method === 'numeric'
      ? `${formatValueText(value, { digits: 10 })}  # solved numerically from ${layout.equation}`
      : expressionText;

  return {
    solveFor,
    value,
    text: formatValueText(value),
    latex: formatValueLatex(value),
    baseSI: formatBaseSI(value),
    formulaLatex,
    expressionText,
    calculatorExpr: buildCalculatorExpr(targetRhs, inputs, layout.variables, solveFor, order, defaultApplied),
    hints: getCompanionHints(value),
    conversions: suggestValueConversions(value),
    method,
  };
}

export interface LayoutDraftFields {
  name: string;
  category: LayoutCategory;
  description: string;
  equation: string;
  variables: LayoutVariable[];
}

/**
 * Build a `SmartCalcLayoutV1` candidate from editor fields.
 * When editing an existing layout whose `equation` is unchanged, preserve its custom `latex` and `solvers`;
 * when the equation changes, drop them so the solver rearranges the new equation automatically.
 */
export function mergeEditedLayout(
  existing: SmartCalcLayoutV1 | null,
  draft: LayoutDraftFields,
  fallbackId: string,
): SmartCalcLayoutV1 {
  const nextEq = draft.equation.trim();
  const equationUnchanged = Boolean(existing && nextEq === existing.equation.trim());
  const out: SmartCalcLayoutV1 = {
    schemaVersion: 1,
    id: existing?.id ?? fallbackId,
    name: draft.name.trim(),
    category: draft.category,
    description: draft.description.trim(),
    equation: nextEq,
    variables: draft.variables,
  };
  if (equationUnchanged && existing?.latex) out.latex = existing.latex;
  if (equationUnchanged && existing?.solvers) out.solvers = existing.solvers;
  return out;
}

/** Get the display LaTeX for a layout's equation (falling back to AST-generated LaTeX). */
export function getLayoutEquationLatex(layout: SmartCalcLayoutV1): string {
  if (layout.latex) return layout.latex;
  try {
    const eq = parseEquation(layout.equation);
    return `${exprToLatex(eq.lhs)} = ${exprToLatex(eq.rhs)}`;
  } catch {
    return exprToText(parseExpression('0'));
  }
}
