// Framework-free history replay and committed-variable serialization helpers for Smart Calculator.
// Keeps `ansN` aligned 1:1 with the history tape (including symbolic/failed entries as `undefined`)
// and serializes self/history-referencing variable assignments into full-precision round-trippable text.
// Zero external dependencies; no node:* imports.

import { type EvalEnv, type EvalResult, evaluateInput } from './eval';
import { parseExpression } from './parse';
import { referencedNames } from './scope';
import { chooseSmartUnit, formatDimBaseSI, snapTempDisplay } from './display';
import { DIM_FREQ, dimEqual, dimIsZero } from './units';
import type { CalcValue } from './value';

const ZERO_EPS = 1e-14;
const HISTORY_REF_RE = /^(?:ans|prev|ans\d+|line\d+)$/;

export interface HistoryExprItem {
  readonly expr: string;
}

/** Clean IEEE-754 scaling noise (e.g. `3.0000000000000004` for `3°`) only when exact bit-for-bit round-trip holds. */
function cleanFullNumber(valInUnit: number, siVal: number, toSi: (x: number) => number): string {
  if (valInUnit === 0) return '0';
  const p15 = Number(valInUnit.toPrecision(15));
  if (Number.isFinite(p15) && toSi(p15) === siVal) return String(p15);
  return String(valInUnit);
}

/**
 * Serialize a `CalcValue` to an ASCII-minus expression string that `parseExpression` + `evaluateInput`
 * reads back to the same value, even when user variables share names with units (via units-first syntax).
 */
export function serializeValueForStorage(val: CalcValue): string {
  const c = chooseSmartUnit(Math.max(Math.abs(val.re), Math.abs(val.im)), val.dim, {
    unitHint: val.unitHint,
    unitForced: val.unitForced,
    angleKind: val.angleKind,
    logKind: val.logKind,
    tempKind: val.tempKind,
    dataKind: val.dataKind,
    torque: val.torque,
    angularFreq: val.angularFreq,
  });

  let re: number;
  let im: number;
  let reStr: string;
  let imStr: string;

  if (c.tempKind === 'C') {
    re = snapTempDisplay(val.re - 273.15, val.re);
    im = 0;
    reStr = cleanFullNumber(re, val.re, (x) => x + 273.15);
    imStr = '0';
  } else if (c.tempKind === 'F') {
    re = snapTempDisplay((val.re - 273.15) * (9 / 5) + 32, val.re);
    im = 0;
    reStr = cleanFullNumber(re, val.re, (x) => (x - 32) * (5 / 9) + 273.15);
    imStr = '0';
  } else if (val.logKind) {
    re = val.re === 0 ? 0 : val.re;
    im = 0;
    reStr = String(re);
    imStr = '0';
  } else {
    re = val.re / c.scale;
    im = val.im / c.scale;
    reStr = cleanFullNumber(re, val.re, (x) => x * c.scale);
    imStr = cleanFullNumber(Math.abs(im), Math.abs(val.im), (x) => x * c.scale);
  }

  const hasIm = im !== 0 && Math.abs(im) > ZERO_EPS * Math.abs(re);
  const hasRe = re !== 0 && Math.abs(re) > ZERO_EPS * Math.abs(im);

  let numPart: string;
  let isCompound = false;
  if (!hasIm) {
    numPart = reStr;
  } else if (!hasRe) {
    numPart = im < 0 ? `-j*${imStr}` : `j*${imStr}`;
    isCompound = true;
  } else {
    numPart = `${reStr}${im < 0 ? ' - j*' : ' + j*'}${imStr}`;
    isCompound = true;
  }

  let sym = c.symbol;
  if (val.unitHint?.symbol === 'Np' && dimIsZero(val.dim) && !val.logKind && !val.angleKind && !val.dataKind) {
    sym = 'Np';
  } else if (val.dataKind === 'data' && !dimIsZero(val.dim) && !dimEqual(val.dim, DIM_FREQ)) {
    const baseSym = formatDimBaseSI(val.dim).symbol;
    sym = baseSym.startsWith('1/') ? `bit/${baseSym.slice(2)}` : `bit·${baseSym}`;
  }

  if (!sym) return numPart;
  if (sym.startsWith('1/')) {
    const den = sym.slice(2);
    const denBody = den.startsWith('(') && den.endsWith(')') ? den.slice(1, -1) : den;
    const lhs = isCompound ? `(${numPart})` : numPart;
    return `${lhs} / (1 ${denBody})`;
  }
  if (sym === '°' || sym === '%') {
    return isCompound ? `(${numPart})${sym}` : `${numPart}${sym}`;
  }
  return isCompound ? `(${numPart}) ${sym}` : `${numPart} ${sym}`;
}

/**
 * Determine the expression string to store in the Variables table when committing an assignment.
 * - If the RHS references `ans`/`ansN`/`prev`/`lineN` or the variable's own name (`R = ans * 2`, `R = R * 2`),
 *   store the committed numeric result as full-precision parseable text so the Variables table can evaluate it later.
 * - Otherwise keep the raw RHS expression so dependent variables (`tau = R * C`) stay live.
 */
export function resolveCommittedVariableExpr(committedExpr: string, result: EvalResult): string | null {
  if (!result.assignedName) return null;
  const eqIdx = committedExpr.indexOf('=');
  const rawRhs = eqIdx !== -1 ? committedExpr.slice(eqIdx + 1).trim() : committedExpr.trim();
  if (!rawRhs) return null;

  let needsMaterialize = false;
  try {
    const ast = parseExpression(committedExpr);
    if (ast.kind === 'assign') {
      const names = referencedNames(ast.expr);
      for (const n of names) {
        if (n === ast.name || HISTORY_REF_RE.test(n)) {
          needsMaterialize = true;
          break;
        }
      }
    }
  } catch {
    // Fall back to raw RHS
  }

  if (needsMaterialize) {
    return result.kind === 'value' ? serializeValueForStorage(result.value) : result.text;
  }
  return rawRhs;
}

/**
 * Replay the committed history list so `historyValues` stays aligned 1:1 with `history`:
 * symbolic or failed rows occupy their index with `undefined`, so `ansN` always refers to row `N`.
 */
export function buildHistoryEnv(
  history: readonly HistoryExprItem[],
  sharedVars: Readonly<Record<string, CalcValue>>,
): EvalEnv {
  const historyValues: (CalcValue | undefined)[] = [];
  const runningVars: Record<string, CalcValue> = Object.assign(Object.create(null), sharedVars) as Record<string, CalcValue>;
  let lastAns: CalcValue | undefined;

  for (const item of history) {
    try {
      const res = evaluateInput(item.expr, {
        vars: runningVars,
        ans: lastAns,
        historyValues,
      });
      if (res.kind === 'value') {
        historyValues.push(res.value);
        lastAns = res.value;
        if (res.assignedName) {
          runningVars[res.assignedName] = res.value;
        }
      } else {
        historyValues.push(undefined);
      }
    } catch {
      // Keep 1:1 index alignment even when an earlier variable was deleted or an entry fails
      historyValues.push(undefined);
    }
  }

  return {
    vars: sharedVars,
    ans: lastAns,
    historyValues,
  };
}
