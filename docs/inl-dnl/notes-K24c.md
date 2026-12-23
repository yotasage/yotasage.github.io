# K24c: several pairs, a range and settings per log

Step K24c of the backlog sweep (2026-12-23), on `inl-dnl-3` beside K28 in one working tree. Items BL256, BL255 and BL251,
after a split of the worker core.

| Commit | What |
|---|---|
| `dcec6291` | `core.ts` split in three (39 to 28.5 kB), no change in behaviour |
| `2d9ea7de` | BL256, Steps and Levels settings per log (parts of it went in with K28's `29ba2be8`, see below) |
| `1f81ff23` | BL255, a log's own range |
| `49400a50`, `9680c85e` | BL251, several pairs (the second holds the lines in ExportView.tsx) |
| `852f645a` | the ui check, the guide |

## What was built

**BL256, settings per log.** With a log selected and more than one open, Steps and Levels in the Inspector start with
"Settings for": every log (default) or only this one. Choosing the log copies the shared settings, so nothing is measured
anew until one is changed. The card, the Inspector and the report say which stages are the log's own; "Use the shared
settings" takes them away; each change is one undo entry. In the session file, the settings link and the kept settings
(`own`). A changed setting reruns that log and its pair only (rerun counts in `k24cOwn.test.ts`).

**BL255, own range.** Ctrl+drag (⌘ on a Mac) on a log's lane, or "Own range…" on its line under the controls, to type.
"Use the shared range" goes back. A change of the shared range does not reach such a log. When a pair's logs have
different ranges its box says what is used: matched in time, only what both have in range; pooled, each its own. A short
range on a regular staircase can fit the other log at several offsets; the box then asks to check the clock.

**BL251, several pairs.** `InlEditState.pairs` may hold up to eight. The core took a list already; `settingsFor` now sends
all of them, and one suggestion among the logs left over. Each pair has a box with its clock chip, a group in the
Results rail, tiles, charts, tables, a Sweep lane, rows and columns in the exports, and its part of the report. No view
is left that shows the first pair only.

## Decisions

- **A pair's id.** The first is `pair`, as always, so old sessions, notes, figures and headline references read as before.
  A pair accepted beside it is `pair:<key of P>:<key of N>`, kept with it (`as`) through swap, rename and the unpairing of
  others, so nothing kept by a source ever names another pair. Sweep traces are `diff`, `diff:2`, and so on.
- `ResultSource.pnLogs` marks a pair. Test that, never `id === 'pair'`.
- **The suggestion** takes the logs left over in order and looks first for a log's "other half" by name (A/B, P/N, +/−:
  one character differs), and goes past a dismissed one. One suggestion at a time. With two logs it is as before.
- P's, N's and (P + N)/2 of the further pairs are hidden on the Sweep until shown in Traces.
- N's typed ideal values hold for every pair's N.
- A settings link holds no pairs (as before). It holds own settings; own ranges only with "Copy settings link with each
  log’s choices" (K12), as every range.

## Edits in K28's files

`components/Inl/export/`: ExportView.tsx, FigurePanel.tsx, figureInput.ts, saving.ts, sessionPy.ts, inputs/compare.ts,
inputs/facts.ts; `lib/inl/export/`: figLink.ts, session.ts; a comment in `lib/inl/exportTab/doc.ts`. All of one kind: a
pair is found by its id or by `pnLogs`, no longer by the constant.

`29ba2be8` (K28) took in parts of BL256 that were staged at the time (session.ts, useInlSession.ts, LogCards.tsx,
reportInput.ts, words); that commit alone does not typecheck, the next one of this step does. Lesson: two agents in
one tree share git's index. Commit through an index of your own (`GIT_INDEX_FILE`).

## Checks

On `852f645a`, with the owner's logs:

- `npm run typecheck` and `check:repo` (9 checks) pass. INL unit tests on Node 22: 767 of 768; the one is the known 16-bit
  timing in levels.test.ts. New: `k24cOwn`, `k24cRange`, `k24cPairs`.
- ui areas compare, settings, memory, results, tables, overview, remove, headline, exports, exporttab, a11y, bjs: 939 passes,
  1 failure (BL495's "Drawing the thumbnails" line was not seen in a sheet drawn in 299 ms). A second run of exporttab passed
  whole. B-JS 113.1 kB of 113.5.
- `npm run a3` passes. `npm run check`: 15 failures. Ten are the known t-factor differences, two are K28's figure case
  `k28-over@screen` (an ADC chart; no file of this step is in its path), three are timings.
- Each pair's results, clock, Codes and visits CSV rows and Pair chart equal those of the pair opened alone (synth logs).
- Screenshots seen: two pairs at 1000 and 390 px, own settings, own range at 1000 and 390 px.

Timings of the core alone, three runs (ms), beside the worst seen before this step:

| | Runs | Before | Budget |
|---|---|---|---|
| B-SETTING | 147, 143, 152 | 190 | 100 |
| B-REDETECT | 432, 379, 289 | 337 | 300 |
| B-1M (worker) | 2516, 1919, 1655 | 2207 | 2000 |

The runs spread too much to tell a small change from none, and one of three had a 58.5 ms event-loop delay at 10M (budget 50).
In the full check, run after an hour of other work, B-SETTING was 396 ms and B-REDETECT 754 ms. The stages rerun
are only those that a change should reach.

## For the owner

- In Logs with three or more logs, the third log and the first differential are both green (the differential is thicker).
  It was so before, but two pairs make it common. Should one of them get another colour? Each can be changed by hand.

## Left over

- One suggestion at a time: four logs take two presses.
- The commit before this step was not timed in turn (it needs a second copy of the repository, or the shared tree on another
  commit), so whether B-REDETECT is slower is open. In the engine only the split of core.ts could matter.

## For the coordinator to merge

`modules.md` (engine):

- "[pairId.ts](../../lib/inl/pairId.ts) (K24c, BL251): the ids of accepted pairs and the changes of their list (`withPair`,
  `namedPairs`, `furtherPairId`, `MAX_PAIRS`). [pairLane.ts](../../lib/inl/pairLane.ts): `isPairId`, `pairTraceId`, `FIRST_PAIR`,
  small enough for the first load."
- "[k24cFixture.ts](../../lib/inl/k24cFixture.ts): four made logs of two DACs for the tests and the harness."
- Worker: "[corePlan.ts](../../lib/inl/worker/corePlan.ts) (K24c, out of core.ts): the settings of each log and pair over the
  defaults and every stage's cache key (`planOf`); [coreFiles.ts](../../lib/inl/worker/coreFiles.ts): the parts' sizes and
  SHA-256." Drop the warning that core.ts must be split.
- "[sessionRead.ts](../../lib/inl/export/sessionRead.ts) (K24c, out of session.ts): the readers that check a session's and a
  link's values."

`modules-page.md`:

- "[ScopeField.tsx](../../components/Inl/ScopeField.tsx), [ownWords.ts](../../components/Inl/ownWords.ts) (K24c, BL256): whom Steps
  and Levels settings are for; `withOwn` in stageOps.ts, `OwnStages` in stageEdit.ts."
- "[rangeOps.ts](../../components/Inl/rangeOps.ts) (K24c, BL255): the shared range and a log's own, the left-out stretch, the
  pair's words (`pairRangeNote`); [LaneRange.tsx](../../components/Inl/LaneRange.tsx): a log's own range typed;
  [sweepMini.ts](../../components/Inl/sweepMini.ts): the Sweep's minimap, out of Overview.tsx."
- "[logLook.ts](../../components/Inl/logLook.ts) (K24c, BL251): `pairsOf`, `acceptedPairs`, `freeLogs`, `shownPair(x, id)`;
  resultSources.ts: `pnLogs`, `pairSource`; pairSwap.ts: `makePair`, `unpair`, `swapPair`."

`modules-harness.md`: "[ui-k24c.mjs](../../scripts/harness/inl/ui-k24c.mjs) (K24c): several pairs (areas compare, results,
exports), own settings (settings, memory), own range (overview), or `k24c` for all three."

Backlog: close BL251, BL255 and BL256. New:

- "INL & DNL: time B-SETTING, B-REDETECT and B-1M at `6b50d587` and at `852f645a` in turn on a quiet machine."
- "INL & DNL harness: K19a's thumbnail wait check depends on how fast the sheet is drawn; it failed once of two runs."
- "INL & DNL: the third log's colour is the first differential's green (Logs chart, Results rail)." After the owner's answer.
