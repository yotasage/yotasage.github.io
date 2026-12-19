/**
 * E2b (D83): a chart's code choice (V6c, moved from CodeSelector.tsx so the input builders stay plain TypeScript): the
 * code shown, the codes with data, the chart's own suggestion and why the code is shown.
 */

/** Why a chart shows its code: picked, or the chart's own suggestion (the largest spread, mid-scale, the first code). */
export type CodeWhy = 'picked' | 'spread' | 'mid' | 'first';

export interface CodeChoice {
  /** The code shown. */
  code: number;
  /** The codes with data for this chart, ascending. */
  codes: readonly number[];
  /** The chart's own suggestion and its reason. */
  suggestion: number;
  sugWhy: Exclude<CodeWhy, 'picked'>;
  why: CodeWhy;
}

export function codeChoice(code: number, codes: readonly number[], pick: number | null, suggestion: number, sugWhy: CodeChoice['sugWhy']): CodeChoice {
  return { code, codes, suggestion, sugWhy, why: code === suggestion ? sugWhy : code === pick ? 'picked' : 'first' };
}

/**
 * The `n`-th code with data above (`d` 1) or below (−1) `code`, which need not have data itself; the last one there
 * when fewer than `n` are left; null at the end.
 */
export function stepCode(codes: readonly number[], code: number, d: 1 | -1, n = 1): number | null {
  let lo = 0;
  let hi = codes.length;
  // The first index whose code is above `code` (d 1) or at least `code` (d −1).
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (d > 0 ? codes[m] <= code : codes[m] < code) lo = m + 1;
    else hi = m;
  }
  const i = d > 0 ? lo : lo - 1;
  if (i < 0 || i >= codes.length) return null;
  return codes[Math.max(0, Math.min(codes.length - 1, i + d * (Math.max(1, n) - 1)))];
}

/** The step a Page or arrow key makes: ten codes with Shift (BL439). */
export const keyStep = (shift: boolean): number => (shift ? 10 : 1);

/** K11 (BL439): the code of the largest |INL| and the step into the code of the largest |DNL|, among `codes`. */
export interface CodeJumps {
  inl: number | null;
  dnl: number | null;
}

/** The codes of the largest |INL| (`codes`/`inl`) and |DNL| (`stepCodes`/`dnl`) that are in `have` (sorted). */
export function codeJumps(have: readonly number[], s: { codes: ArrayLike<number>; inl: ArrayLike<number>; stepCode: ArrayLike<number>; dnl: ArrayLike<number> } | null): CodeJumps {
  if (!s || !have.length) return { inl: null, dnl: null };
  const set = new Set(have);
  const best = (cs: ArrayLike<number>, vs: ArrayLike<number>): number | null => {
    let c: number | null = null;
    let m = -1;
    for (let i = 0; i < cs.length; i++) {
      const v = Math.abs(vs[i]);
      if (Number.isFinite(v) && v > m && set.has(cs[i])) (m = v), (c = cs[i]);
    }
    return c;
  };
  return { inl: best(s.codes, s.inl), dnl: best(s.stepCode, s.dnl) };
}
