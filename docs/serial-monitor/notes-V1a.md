# Notes from V1a: captures built of steps (engine)

Step V1a of [feedback-2.md](feedback-2.md) (R24, R25; D502, D508). Decisions D520–D531 in
[decisions-build-6.md](decisions-build-6.md). Engine only: no page code.

## What a step means (D523, D526)

A `StepCapture` is `{ steps, name, unit?, mods? }`. Steps come in three parts, in this order (checkSteps refuses any
other): which-lines steps, narrowing steps, at most one read. A `number` step is the value itself and must be last.

| Step | Meaning |
|---|---|
| `contains` text | The line holds the text somewhere. |
| `startsWith` text | The line starts with the text. |
| `notContains` text | The line does not hold the text. |
| `after` text | What follows the text, to the end of the part. |
| `before` text | What comes before the first place of the text in the part; the text must be in the part. |
| `between` text, until | `after` text, then `before` until: the first `until` after the text. |
| `wordAfter` text | `after` text, then any white space, then one word (not empty). |
| `field` n, sep | Split the part by `sep` (`,` `;` tab, space, `\|`) as CSV does: field n, empty fields count, each space counts. |
| `word` n | Word n of the part; words are separated by white space and `,` `;` `\|`. |
| `number` n | Number n of the part: `[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?` not right after a letter, digit, `_`, `.`, `+` or `-` (`U10` and `x-5` hold none, `3-5` holds 3). It is the value. |
| `read` as | The whole part, spaces included, must be: `number` `-?\d+(?:\.\d+)?` (with `exponent`: and `(?:[eE][-+]?\d+)?`), `integer` `-?\d+`, `digits` `\d{N}`, `hex` `(?:0[xX])?[0-9a-fA-F]+`, `binary` `(?:0[bB])?[01]+`, `time` `\d+:\d\d:\d\d(?:\.\d+)?`, `text` anything (also empty). No read: text. |

- Every text step has `ignoreCase` ("upper or lower case", D508): each character matches itself, its lower case and its
  upper case when each is one UTF-16 unit. It changes what is found, never the value (lower and upper case are
  modifiers).
- **The first find** (D523): when the first narrowing step is `after`, `between` or `wordAfter`, its text is tried at
  each place on the line in turn, and the first place where every later step works wins, as a regex search does. Every
  later step takes the first match in its part. So `T1 -- C, T1 31.25 C` with between `T1 ` and ` C`, read as a number,
  gives 31.25.
- A step that finds nothing (or a read that does not fit) means the line gives no value.
- `devtime` and the logger's own column names are refused as value names (D529); a time read gives a column whose
  number is seconds (D522). A device time from steps is left for V1b.

## The compile (D502, D524, D525)

`compileSteps(c)` → `{ kind: 'regex', pattern, columns: [{ name, group: name, type?, unit?, read?, mods? }] }`: one
named group, no flags, no `(?i:)`. The lab board's steps (between `T1 ` and ` C`, read as a number) compile to the
owner's regex itself, `T1 (?<temp>-?\d+(?:\.\d+)?) C` (asserted in steps.test.ts). Other examples:

| Steps | Regex |
|---|---|
| contains `t1` (any case), after `T1 ` | `^(?=[\s\S]*?[tT]1)[\s\S]*?T1 (?<v>[\s\S]*)$` |
| between `[` and `]` | `^[^\[]*\[(?<v>[^\]]*)\]` (the first `[`: equal, and linear) |
| starts with `$GPGGA,`, field 3 by `,` | `^(?=\$GPGGA,)(?:[^,]*,){2}(?<lat>[^,]*)(?=,\|$)` |

How it stays exact: the parts of the line are frames (the line; up to a text; a field; a word). Each atom inside a
frame is guarded so it cannot be where the frame ends (separators left out of its class; `(?!text)` only when the
frame's end text can start with a character the atom matches). "The first X" is a tempered skip that can stop only
at the first X. A read is followed by its frame's end; outer frames are then closed in turn. Steps that can never
match (a field split by `,` asked to find a `,`) compile to `(?!)(?<name>)`.

Cost: every loop is over characters that exclude what follows, so nothing is exponential and each place is passed
once per place tried; the only search is the first find's, tried at each place its text occurs (like the same regex
by hand: `after 1, a number` on a line of `1111…` is quadratic, as `1(?<v>\d+)` is).

Tested: steps.test.ts runs 500 generated step lists per step kind on 8 generated lines each (seeded, 44 000 lines in
all, on texts that overlap on purpose) and compares the regex's value and place with runSteps; every compiled spec
passes `capturesError`.

## Modifiers (D521, D522, D532)

`ColumnSpec.mods` (and `ValuesCaptureSpec.mods: { name, mods }[]`), run by `modValue(text, read, mods)` in mods.ts.
After each modifier, `texts[c]` (what a CSV writes) and `nums[c]` (what a tile shows) are:

| Modifier | texts[c] | nums[c] |
|---|---|---|
| `lower`, `upper`, `trim`, `replace` find → with (every occurrence, plain text) | the changed text | the changed text read again (`read` applies) |
| `scale` × factor ÷ div + offset | the shortest text that reads back as the number (`String(n)`) | the number; a value that is no number is left as it is |
| `words` (`ON` → 1; case and outer spaces ignored) | the number's shortest text | the word's number; other texts left |
| `decimals` places | `n.toFixed(places)`, `-0.00` written `0.00` | `Number` of that text |

A `type: 'text'` column keeps `nums` NaN. `read` (`hex`, `binary`, `hms`) reads the number from the text. An empty
value (the line lacked it) stays empty.

Where they run (D532, for B-JS): capture.ts holds only a hook, `registerMods`. mods.ts, when loaded, registers
`withMods`, which wraps a capture that has modifiers or reads in a `ModCapture` (the base capture runs its own loop;
the wrapper makes each value again from the line's text, so a kept value is not changed twice) and leaves any other
capture as it is. lib/serial/worker/core.ts imports mods.ts, so the worker (and the page core when no worker can be
made) runs them. **The page does not**: a capture made on the page (the logger editor's preview) shows the values as
the line has them until something imports mods.ts; V3's builder must import `lib/serial/logger/mods` for its previews.
loggerCheck.ts is unchanged, so a logger spec read from a session or link drops `read` and `mods`; if V1b needs them
there, call `cleanMods` (modsCheck.ts) in loggerCheck's column and values parts and measure B-JS again (about
+0.4–0.5 kB; B-JS stood at 120.0 kB of 120 after V1a, `UI_ONLY=bjs npm run ui`).

## API for V1b and V3

- `lib/serial/logger/steps.ts`: the types; `checkSteps(x, compilePattern)` → `{ value }` or `{ problem: { key, params } }`
  (word keys `serialCapture.err.*`); `checkMods(x)`; `nameProblem(name)`; `stepText(step, t)`, `stepsWords(capture, t)`,
  `modWords(mod)`; the limits (`MAX_STEPS` 12, `MAX_STEP_TEXT` 64, …, `MAX_COMPILED` 1024).
- `lib/serial/logger/stepsCompile.ts`: `compileSteps(capture)` → `RegexCaptureSpec`; `compilePattern(capture)`.
- `lib/serial/logger/stepsRun.ts`: `runSteps(capture | steps, line)` → `{ value, start, end, steps: { ok, start, end }[] }`:
  what each step left (for a which-lines step, the text it found), up to the one that failed. The builder shows these
  under each step.
- `lib/serial/logger/suggest.ts`: `suggestSteps(line, start, end)` → `{ steps, name, unit, value, start, end }` or null
  (the page may then fall back to `suggestRule`, which is unchanged).
- `lib/serial/page/explain.ts`: `explainRegex(source)` → `{ start, end, source, key, params, depth }[]`; `pieceText(piece, t)`.
  Import `lib/ui/i18nRegister/serialCapture.ts` with it (the words). Nothing first-load may import explain.ts.
- `lib/serial/logger/mods.ts`: `modValue`, `readNumber`, `hasMods`, `withMods`; import it to run modifiers.
  `lib/serial/logger/modsCheck.ts`: `cleanMods` (the rules; small, for a first-load check if ever needed).

## B-JS (D532)

`UI_ONLY=bjs npm run ui` (scripts/harness/serial): 120.0 kB of 120 with V1a (V0 measured 119.97 before it; 121.5
with the modifiers in capture.ts and a modifier check in loggerCheck, the first version of this step).

## Bench (D531)

bench-loggers.mjs, Node 26 on the workstation (two runs, the second in `npm run check` on a busy machine): the
compiled lab capture 109 / 192 ns a line against 112 / 164 ns by hand: 0.96× / 1.17× (it is the same regex, so the
spread is the machine's; budget ≤ 1.5×); contains `t1` any case + between 1.26× / 1.07×; GPS field 3 0.78× / 0.89×;
modifiers (× 1.8 + 32, 1 decimal) 319 ns a line against 184 ns without. A capture without modifiers is not wrapped and
runs capture.ts's loop unchanged (an earlier version of this step had a branch in it: against capture.ts before V1a,
equal within the machine's noise, −6 % to +6 %). `npm run check` (scripts/harness/serial): 158 PASS, 0 FAIL, 3 SKIP
(the information rows).

## Left

- V1b: the captures list holds `StepCapture`s and compiles them with `compileSteps`; a device time from steps
  (`devtime`) is refused today; `Edit` (steps → hand-written regex) is `compilePattern`.
- V3: the words of the steps are first drafts (`serialCapture.step.*`), the Guide may want them shorter; the builder
  should show texts with visible spaces (`T1 `, ` C`).
- A `number` step has no read options (it is always a number with sign, decimals and exponent).
