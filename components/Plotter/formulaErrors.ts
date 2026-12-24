/** BL760: a formula's error in the visitor's language: the core gives a code and values (lib/plotter/formulaError.ts). */
import type { TFunc } from '../../lib/ui/i18n';

// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
// @ts-expect-error TS2835, see above.
const loadWords = () => import('../../lib/ui/i18nRegister/plotterFormula') as Promise<unknown>;

/** The words for `err`: a formula's own error translated, any other error's message, `fallback` for what is no error. */
export async function formulaErrorText(err: unknown, t: TFunc, fallback: string): Promise<string> {
  if (!(err instanceof Error)) return fallback;
  const params = (err as { params?: Record<string, string> }).params;
  if (typeof params?.why !== 'string') return err.message;
  try {
    await loadWords();
  } catch {
    return err.message;
  }
  const key = `plotter.formula.${params.why}`;
  const text = t(key as Parameters<TFunc>[0], params);
  return text === key ? err.message : text;
}
