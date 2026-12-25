# Notes K13a: first-load JS budget (BL499), 2026-12-18

Step K13a of [backlog-sweep.md](backlog-sweep.md). B-JS (`check-bjs.mjs`, the analyser's own first-load scripts,
gzip) was 119.9 of its 120 kB after K8. Nothing the visitor sees changed: every move is code or words that only parts
loaded later (the log cards, the dock, the Inspector, the headline strip's chunk, the Export tab) or the tests use.
No plotter or studio file changed (`lib/plotter/ticks.ts` `logTicks`, `wheel.ts`, `render/ctx.ts`, `scene/list.ts`
and `shellLayout.ts` also have export-only values; they are plotter files).

## How it was found

Turbopack keeps whole modules (E7a), so an export no first-load module imports is first-load weight. A static import
graph of `pages/inl-dnl/main.tsx` (static imports only, `import type` and `await import` left out) gave the first-load
modules; for each, the exported values no first-load module imports; for each first-load word file, the keys no
first-load module names (literal or by a `${…}` prefix). Two finds weighed most: `StatusLine.tsx` imported `aheadWords`
from `ClockChip.tsx`, which pulled the whole clock chip into the first load, and `stageEdit.ts` imported
`studentT975` from `robust.ts`, which pulled the engine's robust statistics with it.

## B-JS

| Step | B-JS (kB gzip, measured) |
|---|---|
| Start (K8's build) | 119.9 |
| Code moves below | 116.5 |
| Words moves below | **115.7** |

Per module, the gzip of each module's source without comments (an estimate: minified and gzipped together the
chunks fall about two thirds as much, 6.1 kB estimated against 4.2 kB measured):

| Module | Before | After | What moved, and where |
|---|---|---|---|
| components/Inl/ClockChip.tsx | 1.48 | 0 | `aheadWords` → `format.ts` (+0.14); the chip loads with the log cards only |
| lib/inl/robust.ts | 0.87 | 0 | `studentT975` → new `lib/inl/studentT.ts` (0.20; robust.ts re-exports it for the engine) |
| lib/inl/pairClocks.ts | 1.18 | 0 | `swapPair` (LogsPanel.tsx) → new `components/Inl/pairSwap.ts`; `invertClock` → new `lib/inl/clockInvert.ts` (pairClocks.ts re-exports it) |
| components/Inl/LogsPanel.tsx | 1.52 | 1.30 | `swapPair` (above) |
| lib/inl/headline/config.ts | 3.93 | 3.01 | `shownTiles`, `figOf`, `editHead`, `headUndoLabel` → new `lib/inl/headline/edit.ts` (BL499); `put`, `goodRef` exported for it |
| components/Inl/stageEdit.ts | 1.78 | 1.19 | `idealLsb`, `parseCodes`, `parseNumber`, `commitStages`, `withKey` → new `components/Inl/stageOps.ts` |
| lib/inl/plot/plotState.ts | 3.84 | 3.73 | `legendOf`, `setPlotView`, `setNotes` → new `lib/inl/plot/plotEdit.ts` (BL499) |
| lib/inl/plot/view.ts | 3.51 | 3.31 | `kindOfKey`, `fitPanel`, `pointsYExtent` (only view.test.ts uses them) → new `lib/inl/plot/viewMore.ts` (BL499) |
| lib/ui/i18n/inlPage.ts | 5.20 | 4.46 | 38 keys of the log cards (`inl.log.*`, `inl.reason.*`, `inl.pair.*`) and the dock (`inl.dock.*`) → new `inlLater3.ts` |
| lib/ui/i18n/inlSettings.ts | 0.92 | 0.78 | 9 keys of the setting fields (`inl.set.*`) → `inlLater3.ts` |

`inlLater3.ts` (Norwegian in `inlLater3Nb.ts`, in the Norwegian loader of `lib/ui/i18nRegister/inl.ts` and in
`lib/ui/translations.ts`) is registered in English by `lib/ui/i18nRegister/inlLater3.ts`, which LogCards.tsx,
InlDock.tsx, SettingFields.tsx and InspectorStages.tsx import, so the words are there before any of them draws.

## Looked at and left

- K8's parts: the chart note's popover (`ChartNote`) is a few lines around the browser's `popover`; the warnings box
  and the range chip draw with the status line on arrival; the minimap's keys are one handler in Overview. Making them
  lazy would gain little and could make the first press wait.
- `plotLooks.ts` (trace ops: `soloTrace`, `colourTrace`, `closeTrace`, `useTraceTarget`, …) and `plotNotes.ts`
  (`useSelectedNote`, `sendNote`, `noteMeasure`, …): about 3 kB of source, but they share the modules' state; moving
  them needs that state exported through accessors, for perhaps 0.5 kB.
- `lib/inl/export/session.ts` (K5's file this step) imports `plotsJson`, `linkPlots`, `readLinkPlots` (plotState.ts)
  and `headlineJson`, `readHeadline`, `withSources` (config.ts): about 1 kB more once session.ts can import them from
  another module.
- `frame.ts` `plotClip`, `panelX`, `panelY`, `panelXValue` (annotate.ts and tests only), `stageEdit.ts` `dfOfK` with
  the t975 table (the tiles' tooltips need it at once), `useTheoryTab.ts` `sessionWorkspace`: small or needed.
- Four words no file uses: `inl.shell.logs`, `inl.sum.runs`, `inl.fs.none`, `inl.looks.traces` (left in place).

## Checks

Unit tests ran in a clean worktree of HEAD with only this step's files (K5's linearity work was in progress in the
shared worktree); the browser areas ran in the shared worktree, so with K5's engine changes of the moment:

- `npm run typecheck` (in the shared worktree before K5's file appeared) and `npm run check:repo` (EN/NB parity, 40 kB
  budgets): pass.
- Unit tests of every changed module and its users (inputs, inputsE2b, look, looks, golden, plotState, view,
  headline config and view, pairs, t975, pyspec, session, memory, levels): 98 of 98 pass. In the shared worktree,
  `npm test` had 11 failures, all in K5's area (the pooled, drift and comparison goldens, BL245's new test) or timing
  budgets and the serial monitor's `colorRules`, none in this step's files; the same golden tests pass in the clean worktree.
- `npm run ui -- --area shell,headline,bjs` then `--area studio,tables,plotview,exporttab,a11y`: every check passes
  (183 + 607). B-JS 115.7 kB. D42 at 390×844 on arrival: the chart keeps 60.8 % (strip 73 px, note 32 px), as at K8.
  One run of area studio missed W4d's keyboard choice of Line once (the undo button stayed disabled, a 30 s click
  timeout); its rerun passed it, and nothing in the Line field's path changed but the import of `commitStages`.

## For the coordinator to merge

- BL499 (`docs/backlog/inl-dnl-2.md`): done in K13a → done-inl.md: "plotState.ts `setNotes`/`legendOf` (with
  `setPlotView`) → plot/plotEdit.ts, headline/config.ts `figOf`/`headUndoLabel` (with `editHead`, `shownTiles`) →
  headline/edit.ts, view.ts `pointsYExtent` (with `fitPanel`, `kindOfKey`) → plot/viewMore.ts; B-JS 119.9 → 115.7 kB
  (notes-K13a.md)".
- New backlog row: "B-JS: `lib/inl/export/session.ts` imports `plotsJson`, `linkPlots`, `readLinkPlots` and
  `headlineJson`, `readHeadline`, `withSources` from first-load modules (about 1 kB); `plotLooks.ts`/`plotNotes.ts`
  ops used only by lazy parts share module state (about 0.5 kB); notes-K13a.md".
- backlog-sweep.md "Rules for every step": B-JS 115.7 kB at K13a.
- modules.md (lib/inl): add `lib/inl/studentT.ts` (studentT975, out of robust.ts, which re-exports it) and
  `lib/inl/clockInvert.ts` (invertClock, out of pairClocks.ts, which re-exports it); headline: `headline/edit.ts`
  (`editHead`, `headUndoLabel`, `figOf`, `shownTiles`; HeadlineStrip.tsx and headline/view.ts); plot:
  `plot/plotEdit.ts` (`legendOf`, `setPlotView`, `setNotes`; annotateForm.ts), `plot/viewMore.ts` (`kindOfKey`,
  `fitPanel`, `pointsYExtent`; tests only).
- modules-page.md: `components/Inl/stageOps.ts` (`idealLsb`, `parseCodes`, `parseNumber`, `commitStages`, `withKey`,
  out of stageEdit.ts; the Inspector, the dock, the headline's editor), `components/Inl/pairSwap.ts` (`swapPair`, out
  of LogsPanel.tsx; LogCards.tsx, InspectorStages.tsx); `format.ts` holds `aheadWords` (was ClockChip.tsx); words
  `lib/ui/i18n/inlLater3.ts`/`inlLater3Nb.ts` registered by `lib/ui/i18nRegister/inlLater3.ts`.
