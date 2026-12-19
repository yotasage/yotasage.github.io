// What an example of the Examples tab shows: its input typeset and the result the engine gives for it, worked out
// live (in the current display format) so a card can never show a wrong result. Framework-free.

import { type EvalResult, evaluateInput, evaluateNotebook } from './eval';
import type { CalcExamplePreset } from './examples';
import type { HintKey } from './hints';
import { evaluateVariableSet } from './scope';

export interface ExampleMathLine {
  /** The input typeset (the engine's `inputLatex`). */
  readonly inputLatex: string;
  /** The result typeset; empty when the line failed. */
  readonly resultLatex: string;
  /** The result as text (for checks and as a fallback). */
  readonly resultText: string;
  readonly error?: string;
}

export interface ExampleNotebookLine {
  readonly lineNumber: number;
  readonly kind: 'comment' | 'value' | 'symbolic' | 'error';
  /** A comment's text, without its `#`; a line's inline comment. */
  readonly comment?: string;
  readonly math?: ExampleMathLine;
}

export interface ExampleHint {
  readonly key: HintKey;
  readonly label: string;
  readonly text: string;
}

export interface ExampleReadout {
  /** The variables' assignments typeset (`R = 10\,\text{k}\Omega`). */
  readonly variables: readonly ExampleMathLine[];
  /** The Hybrid or Quick Bar expression and its result. */
  readonly main?: ExampleMathLine;
  readonly hints: readonly ExampleHint[];
  /** A Notebook example's lines (empty lines left out). */
  readonly lines: readonly ExampleNotebookLine[];
  /** How many of its lines (or the expression and variables) failed; 0 for every example the tab ships. */
  readonly errors: number;
}

const MAX_HINTS = 4;

const mathOf = (res: EvalResult): ExampleMathLine => ({
  inputLatex: res.inputLatex,
  resultLatex: res.latex,
  resultText: res.text,
});

const failed = (input: string, err: unknown): ExampleMathLine => ({
  inputLatex: `\\texttt{${input.replace(/[\\{}$&#^_%~]/g, (ch) => `\\${ch}`)}}`,
  resultLatex: '',
  resultText: '',
  error: err instanceof Error ? err.message : String(err),
});

function inlineComment(raw: string): string | undefined {
  const idx = raw.indexOf('#');
  if (idx < 0) return undefined;
  const text = raw.slice(idx + 1).trim();
  return text || undefined;
}

/** Evaluate an example as the tab shows it: its variables and expression, or every line of its Notebook sheet. */
export function evaluateExample(ex: CalcExamplePreset): ExampleReadout {
  let errors = 0;

  if (ex.workflow === 'notebook') {
    const evaluation = evaluateNotebook(ex.notebookText ?? '');
    const lines: ExampleNotebookLine[] = [];
    for (const line of evaluation.lines) {
      if (line.kind === 'empty') continue;
      if (line.kind === 'comment') {
        lines.push({ lineNumber: line.lineNumber, kind: 'comment', comment: line.raw.trim().replace(/^#+\s*/, '') });
      } else if (line.kind === 'error' || !line.result) {
        errors++;
        lines.push({
          lineNumber: line.lineNumber,
          kind: 'error',
          math: failed(line.raw.trim(), line.error ?? 'Error'),
        });
      } else {
        lines.push({
          lineNumber: line.lineNumber,
          kind: line.kind,
          comment: inlineComment(line.raw),
          math: mathOf(line.result),
        });
      }
    }
    return { variables: [], hints: [], lines, errors };
  }

  const scope = evaluateVariableSet(ex.variables);
  const variables = ex.variables.map((v) => {
    const entry = scope.entries[v.name];
    if (!entry?.result) {
      errors++;
      return failed(`${v.name} = ${v.expr}`, entry?.error ?? 'Error');
    }
    try {
      // The assignment's own typesetting (`R = 10\,\text{k}\Omega`), with the other variables in scope.
      return mathOf(evaluateInput(`${v.name} = ${v.expr}`, { vars: scope.values }));
    } catch (err) {
      errors++;
      return failed(`${v.name} = ${v.expr}`, err);
    }
  });

  let main: ExampleMathLine;
  let hints: ExampleHint[] = [];
  try {
    const res = evaluateInput(ex.expr, { vars: scope.values });
    main = mathOf(res);
    if (ex.showHints && res.kind === 'value') {
      hints = res.hints.slice(0, MAX_HINTS).map((h) => ({ key: h.key, label: h.label, text: h.text }));
    }
  } catch (err) {
    errors++;
    main = failed(ex.expr, err);
  }
  return { variables, main, hints, lines: [], errors };
}
