// Logger rules (D6, D39): which lines a logger takes. A rule is a chain of include and exclude steps that a line
// must pass in order (an include keeps only lines it matches, an exclude drops lines it matches); no steps takes
// every line. A source filter picks the ports a logger listens to. Plain text that is case sensitive is matched with
// `includes` (no regex); everything else with one precompiled RegExp without the `g` flag, so `test` keeps no state.

import { escapeRegExp } from '../../logging/text';

/** A text to look for: plain text or a JavaScript regex source; case sensitive unless `caseSensitive` is false. */
export interface PatternSpec {
  text: string;
  regex?: boolean;
  caseSensitive?: boolean;
}

export type LineTest = (text: string) => boolean;

/** A test for one pattern; throws a SyntaxError (with the browser's message) for a bad regex. */
export function compilePattern(p: PatternSpec): LineTest {
  if (!p.regex && p.caseSensitive !== false) {
    const s = p.text;
    return (t) => t.includes(s);
  }
  const re = new RegExp(p.regex ? p.text : escapeRegExp(p.text), p.caseSensitive === false ? 'i' : '');
  return (t) => re.test(t);
}

/** The editor's check of a pattern: null when it compiles, else the message. */
export function patternError(p: PatternSpec): string | null {
  if (p.text === '') return 'The text is empty.';
  try {
    compilePattern(p);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export interface RuleStep extends PatternSpec {
  kind: 'include' | 'exclude';
}

export interface RuleSpec {
  /** Steps in order; absent or empty: every line. */
  steps?: readonly RuleStep[];
  /** Source names the logger listens to; absent: every source. */
  sources?: readonly string[];
}

export class Rule {
  /** True when the rule takes every line of its sources (no steps). */
  readonly every: boolean;
  private readonly tests: LineTest[];
  private readonly keep: boolean[];
  private readonly sources: ReadonlySet<string> | null;

  constructor(spec: RuleSpec = {}) {
    const steps = spec.steps ?? [];
    this.tests = steps.map(compilePattern);
    this.keep = steps.map((s) => s.kind === 'include');
    this.every = steps.length === 0;
    this.sources = spec.sources ? new Set(spec.sources) : null;
  }

  takesSource(source: string): boolean {
    return this.sources === null || this.sources.has(source);
  }

  test(text: string): boolean {
    const tests = this.tests;
    const keep = this.keep;
    for (let i = 0; i < tests.length; i++) if (tests[i](text) !== keep[i]) return false;
    return true;
  }
}
