/**
 * BL760: what went wrong in a formula, as a code with its values, so that the page can say it in the visitor's language
 * (components/Plotter/formulaErrors.ts). `message` is the English sentence, for logs, tests and any other reader. The
 * core's `error` reply carries `formulaErrorParams` (protocol.ts `params`: texts only).
 */
import { en } from '../ui/i18n/plotterFormula';

type Strip<K> = K extends `plotter.formula.${infer C}` ? C : never;
export type FormulaWhy = Strip<keyof typeof en>;

export class FormulaError extends Error {
  readonly params: Record<string, string>;

  constructor(readonly why: FormulaWhy, params: Record<string, string | number> = {}) {
    const texts = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]));
    super(en[`plotter.formula.${why}`].replace(/\{(\w+)\}/g, (all, k: string) => texts[k] ?? all));
    this.name = 'FormulaError';
    this.params = texts;
  }
}

/** The reply's `params` of a formula's error: `why` and its values; undefined for any other error. */
export function formulaErrorParams(err: unknown): Record<string, string> | undefined {
  return err instanceof FormulaError ? { ...err.params, why: err.why } : undefined;
}
