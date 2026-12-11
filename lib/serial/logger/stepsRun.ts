// V1a (D502, D523): the steps of a capture done one by one as text operations (indexOf, a scan of separators), with
// no regex built from them: the reference the compiled regex is tested against, and what the builder shows under
// each step (the part of the line it leaves, or where it failed). The meaning of each step is in steps.ts's head.

import { firstFinds, findLit, isWordSep, isWs, litAt, NOT_BEFORE_NUMBER, NUMBER_TOKEN, partsOf, readPattern, type NarrowStep, type ReadStep, type Step, type StepCapture } from './steps';

/** What one step left: the part of the line [start, end), or for a which-lines step the text it found. */
export interface StepTrace {
  ok: boolean;
  start: number;
  end: number;
}

export interface StepRun {
  /** The value's text; null when the line gives none. */
  value: string | null;
  /** The value's span on the line (−1 when none). */
  start: number;
  end: number;
  /** One per step done, in order; the last is the one that failed when `value` is null. */
  steps: StepTrace[];
}

const reads = new Map<string, RegExp>();
function wholeRead(r: ReadStep): RegExp {
  const src = readPattern(r);
  let re = reads.get(src);
  if (!re) reads.set(src, (re = new RegExp(`^(?:${src})$`)));
  return re;
}

interface Part {
  s: number;
  e: number;
}

/** The number tokens of [s, e) until the `n`th: its span, or null. */
function nthNumber(line: string, s: number, e: number, n: number): Part | null {
  const text = line.slice(0, e);
  let k = 0;
  for (let i = s; i < e; ) {
    if (i === 0 || !NOT_BEFORE_NUMBER.test(line[i - 1])) {
      NUMBER_TOKEN.lastIndex = i;
      const m = NUMBER_TOKEN.exec(text);
      if (m !== null) {
        if (++k === n) return { s: i, e: i + m[0].length };
        i += m[0].length;
        continue;
      }
    }
    i++;
  }
  return null;
}

/** One narrowing step on the part [s, e); `at` is where its text was found when the caller looked already. */
function narrowStep(line: string, st: NarrowStep, p: Part, at: number): Part | null {
  let { s, e } = p;
  const after = (text: string, ic: boolean | undefined): boolean => {
    const i = at >= 0 ? at : findLit(line, text, ic, s);
    if (i < 0 || i + text.length > e) return false;
    s = i + text.length;
    return true;
  };
  switch (st.kind) {
    case 'after':
      return after(st.text, st.ignoreCase) ? { s, e } : null;
    case 'before': {
      const i = findLit(line, st.text, st.ignoreCase, s);
      return i < 0 || i + st.text.length > e ? null : { s, e: i };
    }
    case 'between': {
      if (!after(st.text, st.ignoreCase)) return null;
      const i = findLit(line, st.until, st.ignoreCase, s);
      return i < 0 || i + st.until.length > e ? null : { s, e: i };
    }
    case 'wordAfter': {
      if (!after(st.text, st.ignoreCase)) return null;
      while (s < e && isWs(line[s])) s++;
      if (s >= e || isWordSep(line[s])) return null;
      let w = s;
      while (w < e && !isWordSep(line[w])) w++;
      return { s, e: w };
    }
    case 'field': {
      for (let k = 1; k < st.n; k++) {
        const i = line.indexOf(st.sep, s);
        if (i < 0 || i >= e) return null;
        s = i + 1;
      }
      const i = line.indexOf(st.sep, s);
      return { s, e: i < 0 || i > e ? e : i };
    }
    case 'word': {
      for (let k = 1; ; k++) {
        while (s < e && isWordSep(line[s])) s++;
        if (s >= e) return null;
        let w = s;
        while (w < e && !isWordSep(line[w])) w++;
        if (k === st.n) return { s, e: w };
        if (w >= e) return null;
        s = w;
      }
    }
    case 'number':
      return nthNumber(line, s, e, st.n);
  }
}

function attempt(line: string, narrow: readonly NarrowStep[], read: ReadStep | null, at: number, traces: StepTrace[]): StepRun {
  let part: Part = { s: 0, e: line.length };
  for (let i = 0; i < narrow.length; i++) {
    const next = narrowStep(line, narrow[i], part, i === 0 ? at : -1);
    if (next === null) {
      traces.push({ ok: false, start: part.s, end: part.e });
      return { value: null, start: -1, end: -1, steps: traces };
    }
    part = next;
    traces.push({ ok: true, start: part.s, end: part.e });
  }
  const text = line.slice(part.s, part.e);
  if (narrow.length > 0 && narrow[narrow.length - 1].kind === 'number') return { value: text, start: part.s, end: part.e, steps: traces };
  const ok = wholeRead(read ?? { kind: 'read', as: 'text' }).test(text);
  if (read) traces.push({ ok, start: part.s, end: part.e });
  return ok ? { value: text, start: part.s, end: part.e, steps: traces } : { value: null, start: -1, end: -1, steps: traces };
}

/** The steps done on `line` one by one (D502): the value and what each step left. */
export function runSteps(c: StepCapture | readonly Step[], line: string): StepRun {
  const steps = 'steps' in c ? c.steps : (c as readonly Step[]);
  const { lines, narrow, read } = partsOf(steps);
  const traces: StepTrace[] = [];
  for (const s of lines) {
    let ok: boolean;
    let start = 0;
    let end = line.length;
    if (s.kind === 'startsWith') {
      ok = litAt(line, 0, s.text, s.ignoreCase);
      if (ok) end = s.text.length;
    } else {
      const i = findLit(line, s.text, s.ignoreCase, 0);
      ok = s.kind === 'contains' ? i >= 0 : i < 0;
      if (s.kind === 'contains' && ok) [start, end] = [i, i + s.text.length];
    }
    traces.push({ ok, start, end });
    if (!ok) return { value: null, start: -1, end: -1, steps: traces };
  }
  if (!firstFinds(narrow)) return attempt(line, narrow, read, -1, traces);
  // The first find: each place its text is on the line, in turn, until the steps after it work (steps.ts's head).
  const first = narrow[0] as { text: string; ignoreCase?: boolean };
  let failed: StepRun | null = null;
  for (let at = findLit(line, first.text, first.ignoreCase, 0); at >= 0; at = findLit(line, first.text, first.ignoreCase, at + 1)) {
    const r = attempt(line, narrow, read, at, [...traces]);
    if (r.value !== null) return r;
    failed ??= r;
  }
  if (failed) return failed;
  traces.push({ ok: false, start: 0, end: line.length });
  return { value: null, start: -1, end: -1, steps: traces };
}
