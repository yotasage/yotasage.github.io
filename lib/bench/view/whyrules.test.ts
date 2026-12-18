// BL542 (review 4, finding 7): the page puts the worker's reasons into words by matching its English sentences
// (`whyOf`). This test reads the source of lib/bench/worker/*.ts, collects every sentence a `new Error(…)` is made
// with (a string or template literal, each branch of a `?:`, a constant named in capitals), and checks that `whyOf`
// knows each one and that its words are there in English and Bokmål with the same values. A worker sentence
// reworded, or a new one, then fails here instead of showing in English on the Bokmål page.
//
// Not checked (`EXCLUDED`, with why): reasons the page can never cause (a command it never sends that way, the
// client's own checks of the worker's replies, the worker failing to start, which the page words itself). Reasons
// passed through from elsewhere (`throw new Error(why)` with `why` from lib/bench/scpi/policy.ts, lib/bench/log/*.ts
// and the like) are no literal here and are checked by the tests of those files' words (clocks.test.ts and others).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { en, nb } from '../../ui/translations';
import { whyOf } from './console';

const DIR = join(process.cwd(), 'lib', 'bench', 'worker');
/** The value put in for a `${…}` that holds no literal of its own. */
const VALUE = '7';

/** Sentences the page can never be shown, by their source text (`${…}` as written). */
const EXCLUDED: ReadonlyMap<string, string> = new Map([
  ['The worker sent no file.', "the client's check of the worker's reply: a worker of another version, which `hello` refuses first"],
  ['The worker sent no diagnostics.', 'as above'],
  ['The worker sent no debug report.', 'as above'],
  ['The worker sent no reply.', 'as above'],
  ['The worker sent no combined file.', 'as above'],
  ['The worker sent no clocks.', 'as above'],
  ['The worker sent no list.', 'as above'],
  ['Unknown command "${(cmd as { type: string }).type}".', 'the page sends only commands the protocol has'],
  ['A log plan is given per instrument key.', 'the page always sends a plan per key'],
  ['Plan levels are an object.', "BL530: the page always sends `planLevels` of its settings"],
  ['Plan levels: ${what} are given by name.', 'as above'],
  ['Cancelled.', "BL538: the page's own Cancel; CombineFiles says it in its own words, never as a reason"],
  ['Say list, read or cancel.', 'the page sends only these actions'],
  ['Say EXT (its USB stick) or INT (its internal memory).', 'the page sends only these places'],
  ['The debug log needs a list of categories.', 'the debug dialog always sends a list'],
  ['Unknown debug log category "${String(bad)}"; known: ${CATEGORY_IDS.join(\', \')}.', 'the debug dialog sends only categories the worker has'],
  ['Unknown trace mode "${String(trace)}"; known: ${TRACE_MODES.join(\', \')}.', 'the page sends only the trace modes the worker has (G6b; its choice is G9)'],
  ['Name the instruments whose clocks are to be set.', 'Set clocks is off while no instrument is ticked'],
  ['Name the instruments to stop.', 'the page never sends an empty list of keys'],
  ['${key}: ${why}', "a key put before a reason of lib/bench/log/plan.ts (`planRefusal`); the page's plan fields refuse those first"],
  ['${sent}: ${e.message}', "the line sent put before the session's own error (a timeout or a closed link), which is no sentence of this folder"],
]);

/** The end of the literal or template that starts at `i` (the quote), or -1. */
function literalEnd(s: string, i: number): number {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === q) return j;
    else if (q === '`' && s[j] === '$' && s[j + 1] === '{') j = braceEnd(s, j + 1);
  }
  return -1;
}

/** The index of the `}` that closes the `{` at `i`, past literals inside. */
function braceEnd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "'" || c === '"' || c === '`') j = literalEnd(s, j);
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j;
  }
  return -1;
}

/** The top-level literals of an expression, each with the values it can take; a literal compared with (`x === 'EXT'
 * ? …`) or handed to a call (`join(', ')`) is no value of it. */
function literals(expr: string, consts: ReadonlyMap<string, string>): { src: string; values: string[] }[] {
  const out: { src: string; values: string[] }[] = [];
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c !== "'" && c !== '"' && c !== '`') continue;
    const end = literalEnd(expr, i);
    const body = expr.slice(i + 1, end);
    const before = expr.slice(0, i).trimEnd();
    const after = expr.slice(end + 1).trimStart();
    if (!/(===|!==|\()$/.test(before) && !/^(===|!==)/.test(after)) {
      out.push({ src: body, values: c === '`' ? template(body, consts) : [body.replace(/\\(.)/g, '$1')] });
    }
    i = end;
  }
  return out;
}

/** Every text a template can give: each `${…}` is the values of its own literals (a `?:` of words) or of the constant
 * it names, else `VALUE`. */
function template(body: string, consts: ReadonlyMap<string, string>): string[] {
  let texts = [''];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '$' && body[i + 1] === '{') {
      const end = braceEnd(body, i + 1);
      const expr = body.slice(i + 2, end).trim();
      const inner = literals(expr, consts).flatMap((l) => l.values);
      const named = consts.get(expr);
      const options = named !== undefined ? [named] : inner.length > 0 ? [...new Set(inner)] : [VALUE];
      texts = texts.flatMap((t) => options.map((o) => t + o));
      i = end;
    } else {
      const ch = body[i] === '\\' ? body[++i] : body[i];
      texts = texts.map((t) => t + ch);
    }
  }
  return texts;
}

/** Each `new Error(…)` argument of the worker's files, with where it is. */
function errorArgs(): { where: string; arg: string }[] {
  const out: { where: string; arg: string }[] = [];
  for (const name of readdirSync(DIR).sort()) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts') || name === 'testrig.ts') continue;
    const text = readFileSync(join(DIR, name), 'utf8');
    for (const m of text.matchAll(/new Error\(/g)) {
      const open = (m.index as number) + m[0].length - 1;
      let depth = 0;
      let j = open;
      for (; j < text.length; j++) {
        const c = text[j];
        if (c === "'" || c === '"' || c === '`') j = literalEnd(text, j);
        else if (c === '(') depth++;
        else if (c === ')' && --depth === 0) break;
      }
      out.push({ where: `${name}:${text.slice(0, open).split('\n').length}`, arg: text.slice(open + 1, j).trim() });
    }
  }
  return out;
}

/** Exported or file constants in capitals that hold a sentence (`throw new Error(STUCK)`). */
function constants(): Map<string, string> {
  const out = new Map<string, string>();
  for (const name of readdirSync(DIR)) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
    for (const m of readFileSync(join(DIR, name), 'utf8').matchAll(/^(?:export )?const ([A-Z_]+) = '((?:[^'\\]|\\.)*)';$/gm)) out.set(m[1], m[2]);
  }
  return out;
}

/** A sentence a person reads: a capital (or a value) first and a full stop (or a value) last. */
const sentence = (s: string): boolean => /^([A-Z"]|\$\{)/.test(s) && /[.)}]$/.test(s);

test('BL542: every sentence the worker rejects with has a whyOf rule and words in English and Bokmål', () => {
  const consts = constants();
  const found: { where: string; src: string; texts: string[] }[] = [];
  for (const { where, arg } of errorArgs()) {
    const named = consts.get(arg);
    if (named !== undefined) {
      found.push({ where, src: named, texts: [named] });
      continue;
    }
    for (const l of literals(arg, consts)) if (sentence(l.src)) found.push({ where, src: l.src, texts: l.values });
  }
  assert.ok(found.length > 60, `sentences found: ${found.length}`);
  const unused = new Set(EXCLUDED.keys());
  const missing: string[] = [];
  const dict = en as Record<string, string>;
  const words = nb as Record<string, string>;
  for (const f of found) {
    if (EXCLUDED.has(f.src)) {
      unused.delete(f.src);
      continue;
    }
    for (const text of f.texts) {
      const w = whyOf(text);
      if (w.key === 'bench.con.why.other') {
        missing.push(`${f.where}: ${text}`);
        continue;
      }
      assert.ok(typeof dict[w.key] === 'string' && dict[w.key] !== '', `English ${w.key} (${f.where})`);
      assert.ok(typeof words[w.key] === 'string' && words[w.key] !== '', `Bokmål ${w.key} (${f.where})`);
      const names = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort();
      assert.deepEqual(names(words[w.key]), names(dict[w.key]), `the same values in ${w.key}`);
      assert.deepEqual(Object.keys(w.vars ?? {}).sort(), [...new Set(names(dict[w.key]))], `whyOf gives the values ${w.key} uses (${f.where})`);
    }
  }
  assert.deepEqual(missing, [], 'worker sentences whyOf does not know');
  assert.deepEqual([...unused], [], 'excluded sentences that are no longer in the worker');
});

test("BL542: the folder's state texts, which a save can reject with, have their words too", () => {
  assert.deepEqual(whyOf('The folder "Logs" can no longer be written (the browser took its permission away). The files are kept in the browser; reconnect the folder and the copy catches up.'), { key: 'bench.folder.refused', vars: { name: 'Logs' } });
  assert.deepEqual(whyOf('Copying to the folder "Logs" failed: The disk is full. The files are kept in the browser; the copy is tried again every 10 s.'), { key: 'bench.folder.failed', vars: { name: 'Logs', why: 'The disk is full.' } });
  assert.deepEqual(whyOf('A.csv could not be saved to the folder: The disk is full.'), { key: 'bench.folder.why.save', vars: { name: 'A.csv', why: 'The disk is full.' } });
});
