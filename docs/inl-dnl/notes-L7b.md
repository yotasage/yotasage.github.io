# Notes from step L7b (tables and warnings)

## Built

- **Hand edits of visits** as a stage of the core: `LogSettings.visits` (`VisitEdit[]`: `exclude`, `split`, `merge`,
  each at `atMs`), checked by `checkSettings` (kind, finite time, at most `PROTOCOL_LIMITS.list`). The stage `visits`
  (in `STAGES` between `steps` and `levels`, wait words `inl.wait.visits`) runs only for a log with edits:
  `lib/inl/visitEdits.ts` `applyVisitEdits` works on a copy of the kept steps result (never changed), measures split
  and merged visits with the steps stage's own statistics (`visitMeasurer` in steps.ts, resolved window and trims),
  renumbers the segments, and works out the dwell classes, the schedule and its off marks again. An excluded visit
  keeps its row (`VISIT_EXCLUDED`, role `excluded`): the levels stage and the pairs leave it out.
- **The keys:** each edit finds its visit by time on the log's own clock (the segment holding the reading at or
  before `atMs`): exclude and merge use the visit's middle, split the typed time (the reading there starts the second
  half). So edits survive a rerun of the steps stage with other settings; one that finds no visit is counted
  (`StepsResult.visitEdits` `{ applied, missed }`, shown in the Visits tab). The visits key is
  `stageKey('visits', [steps key], edits)` (the steps key itself with no edits); levels take it, so an edit reruns
  visits, levels, pairs and linearity, never the detection. Unit test in `core.test.ts` ("visit edits (L7b)").
- **The dock** (`InlDock.tsx`, its tab now InlTool's state): Visits (`DockVisits.tsx`), Runs and Levels
  (`DockRuns.tsx`), all in the virtualised `InlTable.tsx` (sortable, keyboard, a selection from elsewhere scrolls into
  view); a choice of log when there are several. Runs: the counts box writes L7a's "which runs count" as a list (the
  run of that number in every log). Levels: per code the pooled level, u, spread, visits, runs, readings used, and the
  first 12 runs against the pooled level in µV (so no backlog item for it; L8's per-code table is the linearity one).
  Codes still says it comes later.
- **The pick** (BL252 closed): `InlPick` (log, code, visit by its middle time, run) set by a band click, a table row
  or a warning; marked on the overview's band (`BandSet.marks`), the tables' rows and a summary row ("Code 40
  (picked)": level, INL, DNL into it); a chip on the status line with ×; Escape clears it; on the focused overview
  ←/→ step the code and Enter opens Visits. "Show in overview" zooms to a visit (`OverviewFocus`).
- **Warnings** (`warnings.ts`) per log as chips on the status line: non-monotonic, missing codes, partial runs, edges
  off the schedule (zoom plus Visits), codes with one visit, flagged readings left out (scrolls to the readings used).
- EN/NB words in `lib/ui/i18n/inlTables.ts`; styles in `styles/InlTables.module.css`; the status note updated; the
  page's module map moved to [modules-page.md](modules-page.md) (modules.md was at 40 kB).

## Harness

`npm run ui` (Edge 158, `next build` + `next start -p 3028`): 121 checks pass in the areas `shell`, `overview`,
`settings` and `tables` (`ui-tables.mjs`):

- Example: 219 visits of A (= the overview's band); leaving out visit 109 lowers code 4's readings 596 → 298 and
  changes the summary, undo restores; a split gives 220 (67 ms), merging the first half 219, undo twice 220 → 219;
  run 2's counts box → Runs that count 3, 4 (Inspector list, box off), undo; the chips "partial run 1, 4" and "708
  flagged readings left out" lead to their places; a band click picks code 40 (4 marks, row 137, summary), → 41,
  Enter opens Visits, Escape clears; Show zooms 52 961 s → 49 s.
- Owner's A0/B0: 151 visits of A; leaving out visit 75 lowers code 36's readings 2 701 → 1 353 and changes the summary;
  split/merge/undo as above; run 2 → Runs that count 3; chips partial run, "one visit only at code 0, 1, 2, 3 …",
  flagged; band click picks code 12; Show zooms 143 867 s → 6 748 s.
- 390×844: the dock sheet's table 364 px wide, no sideways overflow.
- `npm run verify` passes (864 unit tests, check:repo, static export of 69 routes).

## What L8 needs

- The Codes tab is still empty: L8's per-code table (virtualised, sortable, TSV) can use `InlTable` and the pick
  (`pick.code` selects its row; a row click calls `onPick`). The charts can take the pick the same way (hover and
  keyboard reading; ←/→ already step codes on the overview).
- The summary's tiles can replace ResultReadout's rows, including the picked code's row.
- Leftovers: BL259 (split and merge on the overview), BL260 (a harness log with off-schedule edges and a
  non-monotonic code for the chips not yet followed), BL261 (warnings in Notes with links; one chip on a phone).
