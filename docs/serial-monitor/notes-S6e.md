# Notes from S6e: B-JS under 120 kB again, terminalView.ts split once more

Step S6e (2026-12-09) brought the serial monitor's first load (B-JS, performance.md) back under its 120 kB budget
after the review fixes S6c1, S6c2, S6d1 and S6d2, and split `components/Serial/terminalView.ts` (38.6 kB of the 40 kB
per-file budget) once more. Decisions D330–D333.

## How the growth was found

The build has no source maps and Turbopack hoists most of the page into one module, so the chunks alone do not say
which file grew. Two scratch scripts (not kept) did it instead:

- a walk of the static imports from `pages/serial-monitor/main.tsx` (value imports only; `import type` and `import()`
  left out) at a99c88a8 and at eb29ef28, with each file's gzip size, compared file by file;
- a count of every serial word key's users, marking the keys that no file on the first load uses.

The first showed `lib/serial/logger/logger.ts` (the whole logger engine, with `gate.ts`, `rotate.ts` and `throttle.ts`)
on the first load since S6c1: `lib/serial/page/exampleSeed.ts` imported the six-line `fromPreset` from it. The rest of
the growth is the terminal's own (S6d1's wrap: `terminalRows.ts`'s share, `terminalLayout.ts`, `lib/serial/view/wrap.ts`,
about 5 kB of source gzip), `exampleSeed.ts` itself (1.1 kB), `useKeyMap.ts` (0.7 kB) and new words.

## What moved

| Change | B-JS after |
|---|---|
| Before (eb29ef28, measured on the coordinator's build) | 123.9 kB |
| **D330:** `fromPreset` in `lib/serial/logger/preset.ts`, re-exported by `logger.ts` (its API and the worker's import unchanged); `exampleSeed.ts` imports it from there, so the logger engine leaves the first load | 119.3 kB (−4.6) |
| **D332:** the words only a part loaded on first use reads move to a word file of that part, registered by the part's own module as the key map's (S6d2): 236 keys, about 16 kB of English | **116.2 kB** (−3.1) |

D332's files (each with its `<stem>Nb.ts`, registered by `lib/ui/i18nRegister/<stem>.ts`, imported by the part):

| New file | Moved from | Keys | Part that imports the register |
|---|---|---|---|
| `lib/ui/i18n/serialLoggerEd.ts` | serialLoggers.ts | 90 (`serialLoggers.ed.*`, the format, time, start, stop, rotate and where choices, `files`/`files1`) | `LoggerEditor.tsx` |
| `serialReview.ts` | serialSession.ts | 44 (the review's parts and codes) | `SessionReview.tsx` |
| `serialTile.ts` | serialValues.ts | 39 (`serialValues.ins.*`) | `TileInspector.tsx` |
| `serialMacro.ts` | serialSend.ts | 30 | `MacroEditor.tsx` |
| `serialRules.ts` | serialSend.ts | 33 | `RulesInspector.tsx` |

The keys keep their names, so no `t(…)` call changed, and `lib/ui/translations.ts` imports each pair (types, EN/NB
parity). A key was moved only when every file that names it, literally or by a template or string prefix of it,
is that one part; keys shared with the first load (`serialLoggers.ed.dest`, used by `LogsFolder.tsx`, for one) stay.
Left where they are: ReadingPops' 8 and TermMenu's 9 keys (under 1 kB together) and two keys no file uses
(`serialSend`, `serialPhone`; not removed in this step).

The words arrive with their part, so a part never shows a key: the parts are fetched on idle after the first paint
(`usePreloadParts`, D234), and on a slow first open the part's own "Loading the …" wait covers its words too. With
Norwegian chosen, the part's registration starts its Norwegian at once (`registerI18nNbLoader` runs a loader
registered after `wantLocale('nb')` right away), so on idle the Norwegian is fetched with the part; opened before
that, the part reads English for the moment its Norwegian takes, as the key map since S6d2.

Chunks after (gzip): 71.7 kB (the page's own, 74.9 kB before), 18.7, 16.2, 8.7 and 0.9 kB; 248.7 kB with the shared ones.

**D333: the example seeding stays on the first load.** `exampleSeed.ts` (about 0.7 kB minified gzip) runs when an
example opens and makes the colour rules, loggers and tiles one undo entry with the open. Loaded on first use, the
seeding would come a fetch later than the open, the entry would be made after the example's first lines, and the
saving would not reach the 116 kB aim on its own. With the engine gone through D330 it costs little; it can move
later if B-JS needs it.

## The split of terminalView.ts (D331)

`components/Serial/terminalInput.ts` (11.0 kB): `TermInput`, the view's input. It holds the scroll listener (the
sideways scroll without wrap, the echo of the view's own write, a resize's scroll while following, D216), the wheel,
touch, a press and drag that selects with its scroll past the edges, the right-click (D144) and the keys (the caret
of D140, Ctrl+A, the one copy, End, Home, the pages of D268, the rows, sideways without wrap, Space, Escape), and the
listeners they need, added in its constructor and removed by `dispose()`. It owns `wrote`, `resizedAt`, `touchPan`
and the drag (`dragging` for "Log this value"); TerminalView writes `input.wrote` when its frame scrolls and
`input.resizedAt` on a resize. What it needs of the view's private state comes through `InputHost` (getters for the
source, row height, cell width, wrap, the sideways scroll, and `setSx`, `resize`, `invalidate`, `reveal`); the page's
hooks (`keyHook`, `onSelect`, `onContext`, `onCopyKey`, `onFreezeKey`) and the public `hit`, `topLine`, `bottomLine`,
`selectAll`, `follow`, `clearSelection` are read from the view itself. `SrcState` is exported (as a type) for it.

`terminalView.ts` is **30.5 kB** (was 39.1 kB; 38.6 kB in the brief's count) and keeps the frame, the bars' clicks
(`onBar`, which needs the row pool and the layout) and the hit test. Its public API is unchanged: no member was added,
removed or renamed. The listeners are the same events on the same elements; the view adds the bars' `click` and the
input the rest.

## Measured

| Check | Result |
|---|---|
| `npm run verify` | PASS: typecheck, `npm test` 1054 tests 0 failed, check:repo 9 of 9 (file-size budget, EN/NB parity), build:export 69 routes |
| B-JS (`check-bjs.mjs --out`, D238) | **116.2 kB** in 5 chunks (was 123.9 kB) |
| `UI_ONLY=bjs,start,terminal,select,wrap,keys,loggers,values,phone npm run ui` (next start on 3050) | **149 rows, 149 PASS**, 0 FAIL in 428 s: bjs 1 (116.2 kB from `.next`), start 13, terminal 13, select 15, wrap 34, keys 10, loggers 19, values 16, phone 24, session's page checks 4 (no page or console error) |

## For the coordinator to merge

- **modules-page.md**
  - The terminalView.ts line (line 26): "(30.5 kB after S6e)"; after the terminalRows.ts line add:
    "- [terminalInput.ts](../../components/Serial/terminalInput.ts) (11.0 kB, S6e, D331): `TermInput`, the view's
    input: the scroll (sideways without wrap, the echo of the view's write, a resize's scroll while following), the
    wheel, touch, the press and drag that selects, the right-click, the keys; `InputHost` (the view's state it reads);
    it owns `wrote`, `resizedAt`, `touchPan` and the drag (`dragging`). terminalView.ts keeps the frame, the bars'
    clicks and the hit test and exports the type `SrcState`."
  - S6c1's line on exampleSeed.ts: add "`fromPreset` from lib/serial/logger/preset.ts (D330)".
  - The words: "S6e (D332): the words read only by a part loaded on first use are that part's: `serialLoggerEd.ts`
    (LoggerEditor.tsx), `serialReview.ts` (SessionReview.tsx), `serialTile.ts` (TileInspector.tsx), `serialMacro.ts`
    (MacroEditor.tsx), `serialRules.ts` (RulesInspector.tsx), each + `<stem>Nb.ts`, registered by
    `lib/ui/i18nRegister/<stem>.ts`, which the part imports; the keys keep their names."
- **modules.md**, logger.ts's line: "`fromPreset` (in [preset.ts](../../lib/serial/logger/preset.ts) since S6e, D330,
  re-exported)".
- **performance.md**, B-JS's row or its notes: "116.2 kB after S6e (D330, D332)".
- **decisions-build-4.md**, new rows:
  - `| D330 | **The example seeding takes fromPreset from lib/serial/logger/preset.ts,** re-exported by logger.ts, so the logger engine (Logger, LoggerSet, gate, rotate, throttle) is not on the page's first load | Chosen 2026-12-09 (S6e) | B-JS: S6c1's exampleSeed.ts brought the engine in through a six-line function (−4.6 kB) |`
  - `| D331 | **terminalView.ts's input in terminalInput.ts:** TermInput holds the scroll, wheel, touch, pointer and key handlers with their listeners and state (wrote, resizedAt, touchPan, the drag), reading the view's private state through InputHost and its public members directly; the view keeps the frame, the bars' clicks and the hit test, its API unchanged | Chosen 2026-12-09 (S6e) | The 40 kB file budget (38.6 kB before; 30.5 kB after) |`
  - `| D332 | **A part's own words travel with the part:** keys read only by a part loaded on first use (logger editor, session review, tile settings, macro editor, colour rules) move to a word file of that part (+ Nb), registered by lib/ui/i18nRegister/<stem>.ts, which the part imports; key names unchanged; a key any first-load file names stays | Chosen 2026-12-09 (S6e) | B-JS (−3.1 kB); the parts load on idle, so their words are there before they open; the key map's pattern (S6d2) |`
  - `| D333 | **The example seeding stays on the first load** (about 0.7 kB), so an example's rules, loggers and tiles stay one undo entry made with the open | Chosen 2026-12-09 (S6e) | Loaded on first use it would come a fetch after the open; B-JS reached 116.2 kB without it |`
- **plan.md**, new row: `| S6e | B-JS under 120 kB again (123.9 → 116.2 kB: the logger engine off the first load, D330; the parts' words with their parts, D332) and terminalView.ts split (input in terminalInput.ts, 39.1 → 30.5 kB, D331) | **Done** 2026-12-09 ([notes-S6e.md](notes-S6e.md)) |`
