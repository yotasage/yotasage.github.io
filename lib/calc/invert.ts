// Symbolic single-occurrence equation rearranger and numerical root-finding fallback
// for bidirectional Equation Layouts in Smart Calculator.
// Framework-free; zero external dependencies; no node:* imports.

import {
  attachNode,
  binaryNode,
  callNode,
  containsVar,
  type Expr,
  exprToLatex,
  exprToText,
  numNode,
  unaryNode,
} from './ast';
import { simplifyExpr } from './calculus';
import { evalAstNumeric } from './eval';
import { findRealRoot, type ResidualSample } from './numeric';
import { parseExpression } from './parse';
import { dimEqual, dimIsZero, type UnitSpec } from './units';
import { CalcError, type CalcValue, fromNumberAndUnit, makeScalar } from './value';

export interface ParsedEquation {
  lhs: Expr;
  rhs: Expr;
}

/** Split an equation string `"lhs = rhs"` into two ASTs. */
export function parseEquation(equation: string): ParsedEquation {
  const parts = equation.split('=');
  if (parts.length !== 2) {
    throw new CalcError('Equation must contain exactly one "=" sign (e.g. "tau = R * C")');
  }
  const lhsStr = parts[0].trim();
  const rhsStr = parts[1].trim();
  if (!lhsStr || !rhsStr) {
    throw new CalcError('Both sides of "=" must be non-empty');
  }
  return { lhs: parseExpression(lhsStr), rhs: parseExpression(rhsStr) };
}

/** Count how many times identifier `varName` appears in an AST. */
export function countVarOccurrences(expr: Expr, varName: string): number {
  switch (expr.kind) {
    case 'num':
    case 'unit':
      return 0;
    case 'ident':
      return expr.name === varName ? 1 : 0;
    case 'attach':
    case 'convert':
    case 'assign':
      return countVarOccurrences(expr.expr, varName);
    case 'unary':
      return countVarOccurrences(expr.arg, varName);
    case 'binary':
      return countVarOccurrences(expr.left, varName) + countVarOccurrences(expr.right, varName);
    case 'call':
      return expr.args.reduce((sum, a) => sum + countVarOccurrences(a, varName), 0);
  }
}

/**
 * Recursively peel off outer operations from `targetSide` (which contains `x` exactly once)
 * until `targetSide` is just `ident(x)`, moving inverse operations onto `otherSide`.
 */
function isolateSingle(targetSide: Expr, otherSide: Expr, x: string): Expr | null {
  if (targetSide.kind === 'ident' && targetSide.name === x) {
    return simplifyExpr(otherSide);
  }

  if (targetSide.kind === 'unary') {
    if (targetSide.op === '+') return isolateSingle(targetSide.arg, otherSide, x);
    return isolateSingle(targetSide.arg, unaryNode('-', otherSide), x);
  }

  if (targetSide.kind === 'attach') {
    if (targetSide.unit.tempKind || targetSide.unit.logKind) return null;
    return isolateSingle(
      targetSide.expr,
      binaryNode('/', otherSide, attachNode(numNode(1), targetSide.unit)),
      x,
    );
  }

  if (targetSide.kind === 'convert') {
    if (targetSide.target.logKind) {
      if (targetSide.target.logKind === 'dBm') {
        return isolateSingle(targetSide.expr, callNode('fromDbm', [otherSide]), x);
      }
      return null;
    }
    return isolateSingle(targetSide.expr, otherSide, x);
  }

  if (targetSide.kind === 'binary') {
    const inLeft = containsVar(targetSide.left, x);
    const inRight = containsVar(targetSide.right, x);
    if (inLeft && inRight) return null;
    if (!inLeft && !inRight) return null;

    const L = targetSide.left;
    const R = targetSide.right;

    switch (targetSide.op) {
      case '+':
        return inLeft
          ? isolateSingle(L, binaryNode('-', otherSide, R), x)
          : isolateSingle(R, binaryNode('-', otherSide, L), x);
      case '-':
        return inLeft
          ? isolateSingle(L, binaryNode('+', otherSide, R), x)
          : isolateSingle(R, binaryNode('-', L, otherSide), x);
      case '*':
        return inLeft
          ? isolateSingle(L, binaryNode('/', otherSide, R), x)
          : isolateSingle(R, binaryNode('/', otherSide, L), x);
      case '/':
        return inLeft
          ? isolateSingle(L, binaryNode('*', otherSide, R), x)
          : isolateSingle(R, binaryNode('/', L, otherSide), x);
      case '^':
        if (inLeft) {
          // L^R = other -> L = other^(1/R) (or sqrt(other) when R === 2)
          if (R.kind === 'num' && Math.abs(R.value - 2) < 1e-12) {
            return isolateSingle(L, callNode('sqrt', [otherSide]), x);
          }
          if (R.kind === 'num' && Math.abs(R.value - 0.5) < 1e-12) {
            return isolateSingle(L, binaryNode('^', otherSide, numNode(2)), x);
          }
          return isolateSingle(L, binaryNode('^', otherSide, binaryNode('/', numNode(1), R)), x);
        }
        // L^R = other -> R = ln(other) / ln(L)
        if (L.kind === 'num' && Math.abs(L.value - 10) < 1e-12) {
          return isolateSingle(R, callNode('log10', [otherSide]), x);
        }
        if (L.kind === 'ident' && L.name === 'e') {
          return isolateSingle(R, callNode('ln', [otherSide]), x);
        }
        return isolateSingle(R, binaryNode('/', callNode('ln', [otherSide]), callNode('ln', [L])), x);
      case '||': {
        // L || R = other -> 1/L = 1/other - 1/R -> L = (other * R) / (R - other)
        const known = inLeft ? R : L;
        const unknown = inLeft ? L : R;
        return isolateSingle(
          unknown,
          binaryNode('/', binaryNode('*', otherSide, known), binaryNode('-', known, otherSide)),
          x,
        );
      }
      default:
        return null;
    }
  }

  if (targetSide.kind === 'call' && targetSide.args.length === 1) {
    const arg = targetSide.args[0];
    const fn = targetSide.name.toLowerCase();
    switch (fn) {
      case 'sqrt':
        return isolateSingle(arg, binaryNode('^', otherSide, numNode(2)), x);
      case 'cbrt':
        return isolateSingle(arg, binaryNode('^', otherSide, numNode(3)), x);
      case 'exp':
        return isolateSingle(arg, callNode('ln', [otherSide]), x);
      case 'ln':
        return isolateSingle(arg, callNode('exp', [otherSide]), x);
      case 'log':
      case 'log10':
        return isolateSingle(arg, binaryNode('^', numNode(10), otherSide), x);
      case 'log2':
        return isolateSingle(arg, binaryNode('^', numNode(2), otherSide), x);
      case 'sin':
        return isolateSingle(arg, callNode('asin', [otherSide]), x);
      case 'cos':
        return isolateSingle(arg, callNode('acos', [otherSide]), x);
      case 'tan':
        return isolateSingle(arg, callNode('atan', [otherSide]), x);
      case 'asin':
        return isolateSingle(arg, callNode('sin', [otherSide]), x);
      case 'acos':
        return isolateSingle(arg, callNode('cos', [otherSide]), x);
      case 'atan':
        return isolateSingle(arg, callNode('tan', [otherSide]), x);
      case 'sinh':
        return isolateSingle(arg, callNode('asinh', [otherSide]), x);
      case 'cosh':
        return isolateSingle(arg, callNode('acosh', [otherSide]), x);
      case 'tanh':
        return isolateSingle(arg, callNode('atanh', [otherSide]), x);
      case 'db':
        return isolateSingle(arg, callNode('fromDb', [otherSide]), x);
      case 'db20':
        return isolateSingle(arg, callNode('fromDb20', [otherSide]), x);
      case 'db10':
        return isolateSingle(arg, callNode('fromDb10', [otherSide]), x);
      case 'dbm':
        return isolateSingle(arg, callNode('fromDbm', [otherSide]), x);
      case 'fromdb':
      case 'fromdb20':
        return isolateSingle(arg, callNode('db', [otherSide]), x);
      case 'fromdb10':
        return isolateSingle(arg, callNode('db10', [otherSide]), x);
      case 'fromdbm':
        return isolateSingle(arg, callNode('dbm', [otherSide]), x);
      default:
        return null;
    }
  }

  return null;
}

export interface SymbolicInversion {
  expr: Expr;
  text: string;
  latex: string;
}

/**
 * Symbolically rearrange `equation` (`"lhs = rhs"`) to isolate `targetVar` when it occurs once.
 * Returns `null` if `targetVar` occurs multiple times or involves non-invertible operations.
 */
export function solveEquationSymbolic(equation: string, targetVar: string): SymbolicInversion | null {
  const { lhs, rhs } = parseEquation(equation);
  const lc = countVarOccurrences(lhs, targetVar);
  const rc = countVarOccurrences(rhs, targetVar);

  let isolated: Expr | null = null;
  if (lc === 1 && rc === 0) {
    isolated = isolateSingle(lhs, rhs, targetVar);
  } else if (rc === 1 && lc === 0) {
    isolated = isolateSingle(rhs, lhs, targetVar);
  }
  if (!isolated) return null;

  const simplified = simplifyExpr(isolated);
  const targetLatex = exprToLatex(parseExpression(targetVar));
  return {
    expr: simplified,
    text: exprToText(simplified),
    latex: `${targetLatex} = ${exprToLatex(simplified)}`,
  };
}

/**
 * Scale-invariant numerical root-finding fallback (log-spaced bracketing + Brent-Dekker)
 * for equations where `targetVar` cannot be isolated symbolically.
 */
export function solveEquationNumeric(
  equation: string,
  targetVar: string,
  knownVars: Readonly<Record<string, CalcValue>>,
  targetUnit?: UnitSpec | null,
): CalcValue {
  const { lhs, rhs } = parseEquation(equation);

  const makeCandidate = (x: number): CalcValue =>
    targetUnit ? fromNumberAndUnit(x, targetUnit) : makeScalar(x);

  const residual = (x: number): ResidualSample | null => {
    try {
      const vars = { ...knownVars, [targetVar]: makeCandidate(x) };
      const l = evalAstNumeric(lhs, { vars });
      const r = evalAstNumeric(rhs, { vars });
      if (!dimEqual(l.dim, r.dim) && !(dimIsZero(l.dim) && dimIsZero(r.dim))) return null;
      const sideScale = Math.max(Math.abs(l.re), Math.abs(r.re));
      const imagTol = 1e-12 * sideScale;
      if (Math.abs(l.im) > imagTol || Math.abs(r.im) > imagTol) return null;
      const diff = l.re - r.re;
      if (!Number.isFinite(diff) || !Number.isFinite(sideScale)) return null;
      return { f: diff, sideScale };
    } catch {
      return null;
    }
  };

  return makeCandidate(findRealRoot(residual, targetVar));
}
