# K24b: the change per run on the page, units of a ratio, fitted clocks, code logs

Step K24b of the backlog sweep (2026-12-22 to 23), on `inl-dnl-3` beside K23 in one working tree. Items BL292 (page part,
after notes-K24a.md), BL297, BL293, BL296 and BL295, one commit each. Recorded Auxiliary figure hashes and a guard in the drift CSV came in a commit after them.

## What was built

**BL292, the change per run.** Inspector > Drift model has "Change per run": None (default), Automatic, Always. Its
facts name the largest changes ("b5 by 861 µV") or say that none was needed or why it was left out. The Drift model chart
gets a third panel ([driftChange.ts](../../lib/inl/chart/driftChange.ts)): the offset and every bit, a dot per run in the
run's colour with its bar (t at the fit's residual degrees of freedom). Python and TikZ draw the same panel, the report
and the session script say "with a change per run", and undo, session, link and kept settings carry it. The legend keeps
off a panel's few dots before it keeps off lines and shades (`ChartPanel.sparse`, legend.ts); before that it hid bit 5
on the owner's A0.

**BL297, units.** A log divided by its reference is marked `V/V` (`LogView.unit` → `LinearityResult.unit`). Every text is
still written as for volts and turned in one place ([unitWords.ts](../../lib/inl/unitWords.ts): `ratioText`, `unitT`,
`ratioItems`, `unitCols`, `unitHead`), so tiles, tables, charts, legends, TSV, CSV, Python, TikZ and the report agree.
`FrameInput.ratio` turns a chart. The auxiliary slope reads "per °C" (or whatever unit the auxiliary file names), else "per
unit". A pair of one ratio and one voltage gets a note that its difference means nothing.

**BL293, fitted clocks** ([linkClock.ts](../../lib/inl/linkClock.ts), [linkWander.ts](../../lib/inl/linkWander.ts)), in this
order:

1. Both logs stamped by a PC's clock: nothing to fit.
2. Steps both logs show, by the pairing engine's vote. When the steps fit at more than one offset (a repeated staircase)
   there is no fit, unless the typed offset tells them apart.
3. Shared small movements: the changes of both logs, cross-correlated, with a peak of at least 8 times the noise of all
   other offsets.
4. Otherwise the typed offset with the reason: too steady, nothing shared, too short, repeats.

The report (`clock` on the reference, code-log and auxiliary reports) says which. In the engine `defaults` can carry a
reference, a code log and an auxiliary log for every log but themselves (null on a log gives none).

**BL296, Linked logs** (now [InspectorLinks.tsx](../../components/Inl/InspectorLinks.tsx)). Each link has a clock (typed or
fitted); the reference also the match (interpolated or nearest) and the largest gap. Opening a file of clock time and whole
numbers marks the log (`LogInfo.codes`, [codeKind.ts](../../lib/inl/codeKind.ts)): it is named as "whole numbers: codes or
ADC readings", and a button uses it as the code log of the log it fits. **Nothing is linked or switched by itself**: the
ADC test (K21, K22) sees the file exactly as before. When a session is opened on files with other names but the same
SHA-256, its links, names and settings follow the files
([sessionRename.ts](../../lib/inl/export/sessionRename.ts)).

**BL295, code log per visit** ([codelogLevels.ts](../../lib/inl/codelogLevels.ts)). A visit whose code differs from its
level's moves to that code's level, two levels given one code become one, and the runs' first and last codes and the
missing codes are the code log's. The Inspector counts what moved.

## Decisions

- A fitted clock is asked for, never the default, and undo takes it back. A wrong lock is worse than no fit, so the
  limits lean to "no fit".
- The auxiliary log's fit has a cache slot of its own, so a linearity setting does not fit it again.
- A ratio reads V/V with volts' prefixes (mV/V, µV/V): every number keeps its size.
- K24a's note that both upper panels are flat at 0 on A0 is said in the facts ("no drift over time beside it").

## Checks

- Unit tests: k24bChange, unitWords, linkWander, linkClock, linkTicks, codeKind, codelogLevels, sessionRename.
- numpy: [check-k24b.mjs](../../scripts/harness/inl/check-k24b.mjs) with `ref_k24b.py`, part of `npm run check`.
- Page: [ui-k24b.mjs](../../scripts/harness/inl/ui-k24b.mjs) and `ui-k24b-links.mjs`, in area `drift`.
- Figures: the `k24b-` cases of [k24bCases.ts](../../lib/inl/export/k24bCases.ts) in check-py and check-tex.

On the committed state (the owner's logs read by exact path): typecheck and check:repo clean; 728 unit tests of
`lib/inl` pass on Node 22; check-py (246 cases) and check-tex (228 documents) pass; `npm run a3` passes on A3/B3 and A8/B8;
the ui areas drift, compare, results, settings, memory, tables, headline, overview, exports, a11y and bjs pass, and
drift, results, tables and bjs again with the owner's A0 and B0. B-JS is 111.6 kB (bar 113.5).

- Fitted clocks: within 33 ms of the truth on six synthetic pairs of 1 s readings (numpy within 17 ms without a rate);
  none of 300 pairs that share nothing, 60 steady references and 60 sines was fitted. A0 with B0 gives the pair
  stage's own offset (147 steps). The reference first used a correlation coefficient, which is pulled half an interval
  off by noise when b is interpolated; it now uses the mean product.
- Owner's A0 with Automatic: bit 5 moved by 861 µV and the offset by 797 µV between the runs; the run-to-run spread
  falls from 267 to 16.8 µV.
- `npm run check` fails on the 10 known t-factor differences and on timings. B-REDETECT (limit 300 ms) and B-1M (2000 ms)
  passed in the first run (237 and 1337 ms) and failed later, when the machine ran slower. The code before this step,
  run in turn with it, was as slow (506 to 572 against 461 to 585 ms; 2282 to 2563 against 1790 to 2297 ms).
- The commits were split from one tree by file; only the last state was built and tested, not each commit alone.

## For the owner

1. **Should the change per run be Automatic by default?** It is off. notes-K24a.md has the numbers for and against, and
   suggests yes: it is the case A0 and B0 show.
2. **Should a file that fits as a code log be linked by itself?** Now it is offered with a button, because the same file
   could be an ADC's readings.

## Left over

- A session's links follow files of the same name or the same content. Opened on truly different logs they are dropped
  as before; nothing asks which new log should take a link's place.
- The ADC's stepped test uses a code log's typed clock offset, not a fitted one.
- `defaults.reference` works in the engine; the page has no control for "this reference for every log".

## For the coordinator to merge

Module map, `modules.md` (engine):

- "[driftChange.ts](../../lib/inl/chart/driftChange.ts) (K24b, BL292): the change-per-run panel of the Drift model chart:
  `driftChangeData`, `largestChanges`, `changeLayout`, `drawChange`, `changeIndexAt`. `ChartPanel.sparse` (frame.ts): the
  legend's automatic corner keeps off that panel's dots (`roomItems`, legend.ts)."
- "[unitWords.ts](../../lib/inl/unitWords.ts) (K24b, BL297): volts to V/V in texts, chart items, columns and CSV heads; in
  the first load, keep it small. `LogView.unit`, `LinearityResult.unit`, `FrameInput.ratio`."
- "[linkClock.ts](../../lib/inl/linkClock.ts) (K24b, BL293): `fitClockJob`, the offset between two logs by PC clock, shared
  steps or shared movements, or the typed one with the reason (`LinkClockReport`);
  [linkWander.ts](../../lib/inl/linkWander.ts): the cross-correlation of the changes."
- "[codeKind.ts](../../lib/inl/codeKind.ts) (K24b, BL296): whether a log is whole numbers by clock time (`LogInfo.codes`)."
- "[codelogLevels.ts](../../lib/inl/codelogLevels.ts) (K24b, BL295): `relabel`, the levels rebuilt from a code log's moves."
- Worker: "[linkTicks.ts](../../lib/inl/worker/linkTicks.ts) (K24b): the ticks of a link's fit, the reference stage and the
  levels with a code log; `linkFor` (defaults). core.ts is at 39.1 kB: split before it grows."

`modules-export*.md`: "[sessionRename.ts](../../lib/inl/export/sessionRename.ts) (K24b, BL296): a session's names follow
renamed files (`SessionFile.sha256`)." "[pyspec/ratio.ts](../../lib/inl/export/pyspec/ratio.ts) (K24b): a figure spec in V/V."
"[k24bCases.ts](../../lib/inl/export/k24bCases.ts): look cases of the change per run and of ratios."

`modules-page.md`: "[InspectorLinks.tsx](../../components/Inl/InspectorLinks.tsx) (K24b): the Linked logs section, split out
of InspectorDrift.tsx; links.ts holds `LinkClock`, `match`, `maxGapS`."

`modules-harness.md`: "check-k24b.mjs with ref_k24b.py (called by check-drift.mjs): fitted clocks, ratio units, code-log
levels against numpy. ui-k24b.mjs and ui-k24b-links.mjs: area `drift`."

Backlog: close BL292, BL293, BL295, BL296 and BL297. New:

- "INL & DNL: a session opened on other logs asks which log takes the place of each link (reference, code, auxiliary)."
- "INL & DNL: the ADC stepped test uses a code log's fitted clock."
- "INL & DNL: one control for a reference that holds for every log (the engine's `defaults.reference`)."
