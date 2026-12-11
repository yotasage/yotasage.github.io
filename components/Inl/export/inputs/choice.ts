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
