# Notes K13b: studio controls (BL469, BL446, BL447, BL451, BL453), 2026-12-20

Step K13b of [backlog-sweep.md](backlog-sweep.md) (the first part of K13; BL454, BL431 and BL471 are left for a
later part). No plotter or FFT file changed: the plotter's `PlSelect` is imported unchanged.

## What the visitor gets

- **BL469, the selects are the studio's.** Every select outside the Inspector is the plotter's PlSelect (the themed
  list, keys as the WAI-ARIA select-only combobox): the toolbar's source switch (`inl-chart-source`), the Sweep's Show ▾
  band colour (`inl-ov-colour`), the dock's codes source (`inl-codes-source`, DAC and ADC) and log (`inl-dock-log`),
  the headline editor's unit (`inl-head-cz-unit`) and "Compare with" (`inl-head-ref`), and a note's size
  (`inl-ann-size`). The two in the first load (source switch, Show ▾) come through `LazyPick.tsx` (the part `pick`,
  `pickPart.tsx` re-exporting SettingFields.tsx' `Pick`), so the select's code stays out of B-JS; until it is there
  the chosen option's words stand in its place (`inl-pick-wait`), the wait on the status line after 150 ms
  (`inl.part.pick`: "the list" / "listen"). The source switch's wrapper `inl-source-switch` carries the ADC logs' ids
  in `data-adc` (the old `option[data-adc]`).
- **BL446, the headline as one toolbar.** The tiles' row (`inl-head-row`, `role=toolbar`, named "Figures (← → between
  them)" / "Tallene (← → mellom dem)") is one Tab stop: ← → move one button (each tile and its ⋮, in reading order),
  Home and End to the ends, no wrap-around; Tab leaves at once and Shift+Tab comes back to the button last focused (a
  roving tabindex set on the buttons in a layout effect, kept by the focused tile's fig and kind). The Tab walk passes
  one stop for the strip where DAC static had twelve (six tiles and six ⋮). The meter, Customize… and the reference
  chip stay Tab stops of their own after the row.
- **BL447, the preset under Customize….** The preset's name (or Custom) shows under Customize… (`inl-head-preset`,
  11 px, a click opens Customize…) only while every tile still fits the row with it (`presetFits` in
  lib/inl/headline/roving.ts: the tiles measured at their own widths, `.row[data-measure]` for one reading; once shown
  it stays while they fit, so it never flickers); else it stays in Customize…'s name and tooltip as before. Measured:
  1920×1080 shows it ("By source", 52 px), 1440×900 with both panels has the tiles fitting but not the name (not
  shown, nothing behind the fade), 390×844 never (the tiles scroll).
- **BL451, a trace's order.** The trace inspector of a chart's trace has "Order (n of m)" with ↑ Up, ↓ Down and To the
  front ("Rekkefølge (n av m)", ↑ Opp, ↓ Ned, Helt foran), each one undo entry ("order of <name>" / "rekkefølgen til
  <name>"), disabled at the ends. One order for the legend (top to bottom) and the drawing (first drawn first, the last
  on top), as the plotter's trace list; it is the kind's (`KindLook.order`), so kept where the looks are kept: the
  session file, the kept looks (`inl.plots.v1`), a link's looks leave it alone (the link carries hidden and colours
  only); Reset of the kind's look drops it. The position counts the drawing's order: before any move the legend is the
  builder's own order (for INL: INL, band) while the drawing is the band under the line, so the first move also puts the
  legend in drawing order. Moving traces never changes the order of the others: the traces the order keeps in their
  drawn order (the longest run, `keptInOrder`) stay exactly as the builder put them, interleaved or not; only the moved
  ones' items move (after the last item of a trace below them). Every golden case with two traces or more (28) draws
  the same items in its own drawing order, and reversed has the legend reversed (order.test.ts).
- **BL453, Zoom on the Sweep.** The Sweep's drag modes are Range, Leave out, Zoom, Pan (Zoom and Pan now drawn as the
  toolbar's view-tool icons, IconSearch and IconHand, their words as name and tooltip, so the row keeps one line at
  1280 px). In Zoom a plain drag shows a dashed stretch (ink colour) and zooms the Sweep's view to it on release (one
  view entry, `tag: 'ov-zoom'`; Back gives the view before); it is no edit (range and undo unchanged). Shift still
  leaves out, as in every mode. The canvas has `cursor: zoom-in`.

## Code

- BL469: `components/Inl/LazyPick.tsx`, `components/Inl/pickPart.tsx` (new), `lazyPart.tsx` (`PartName` + `pick`),
  SourceSwitch.tsx, ChartStrip.tsx, AdcCodes.tsx, DockCodes.tsx, InlDock.tsx (SettingFields' `Pick`), HeadlineEdit.tsx,
  NoteParts.tsx (PlSelect itself: several units per dialog, so no shared id), styles `sourcePick`, `pickWait`,
  `showPick`, `sizePick` (InlResults), `barPick` (InlTables), `unitPick`, `refPick` (InlHeadEdit).
- BL446/447: HeadlineStrip.tsx (`fitName`, `roveAt`, `onRowFocus`, `onRowKey`, the probe), `lib/inl/headline/roving.ts`
  (`rovingIndex`, `presetFits`), InlHeadline.module.css `.row[data-measure]`, InlHeadMeter.module.css `.preset`,
  `.probe`, `.stack[data-named]`; words `inl.head.tiles` in inlHeadView.ts / inlHeadViewNb.ts.
- BL451: frame.ts (`ChartStyle.order`, `ChartTrace.z` set at a trace's first put, `TraceSink` tracks which trace each
  item belongs to while a style has an order, `done()`, `OrderDone`/`setOrderDone`); restyle.ts (`mergeOrder`,
  `drawOrderOf`, `keptInOrder`, `orderTraces`, registered with `setOrderDone`: so the order is drawn with the part
  `lookDraw`, which `useKindLook` now also asks for when the style has an order; the first load gained only the
  tracking); the six chart builders return `traces: T.done()`; plotState.ts (`KindLook.order`, `readOrder`, kept by
  `styleOf`, `putLook`, `setLegend`; `PlotChange` `order` → `inl.undo.traceOrder`); plotForms.ts `withLinkLooks` keeps
  it; lookSetters.ts `moveTrace`, `TraceMove`; plotLooks.ts `styleFor` passes it (and `publishTraces`' signature counts
  each trace's `z`, so the inspector sees a reorder that leaves the list as it was); TraceInspector.tsx the Order field;
  words `inl.look.order*` (inlLooks2*.ts), `inl.undo.traceOrder` (inlLooks*.ts); InlSettings.module.css `.order`.
- BL453: Overview.tsx (`DragMode` `zoom`; on release `setView`), OverviewBar.tsx (fourth mode, icons), chart/overview.ts
  (`drag.kind` `zoom`, dashed), InlOverview.module.css (`.segIcon`, tighter `.segBtn`, zoom cursor); words
  `inl.ov.modeZoom` (inlPage.ts / inlPageNb.ts).

## Checks

- `npm run ui -- --area bjs,headline,toolbar,overview,plotlooks,a11y` (each area's last run after the fixes): bjs 3
  PASS, headline 98, toolbar 28, overview 51, plotlooks 56, a11y 60 PASS, no FAIL.
  New checks in `scripts/harness/inl/ui-k13b.mjs` (hooked into the areas as ui-k16.mjs): BL469 (the
  switch a combobox with its three sources, keys ↓ End Enter switch the chart, the dock's two and Show ▾'s band colour
  PlSelects, no native `<select>` left in the analyser), BL446 (named toolbar; one Tab stop; → End → Home ←: 0 1 11 11
  0 0 of 12; Tab out, Shift+Tab back to the third button; Enter still opens the rail row), BL447 (at 1440×900 light and
  dark, 1920×1080, 390×844 light and dark: the name only with every tile fitting, never past the strip, Customize…'s
  name naming the preset; shown at 1920, not on a phone), BL451 (Order 1 of 2 → To the front → 2 of 2, undo label
  "order of Uncertainty band", Up back, kept as `{"inl":{"traces":{},"order":["band","inl"]}}`, two undos give the
  chart's own order), BL453 (Zoom pressed; a drag over 20 % of the Sweep zooms 52 960 s → 11 516 s with the range and
  undo unchanged; the mode row fits 390 px).
- B-JS **110.8 kB** (110.2 before; ≤ 111). A first version with the order code in frame.ts measured 111.2 kB; the order
  moved to restyle.ts (the part lookDraw).
- Unit tests (`lib/inl/plot/order.test.ts` new: mergeOrder, keptInOrder, moveTrace, the order kept by storage, session
  forms, a link, the legend's place, a colour and dropped by reset, TraceSink.done on hand-made items, every golden
  case's own and reversed order; `lib/inl/headline/roving.test.ts` new) with looks, looksState, golden, legendChart:
  23 of 23. Node 22, the whole suite: 2 327 tests, 2 320 pass, 4 fail: `frame.test.ts`' sink check now saw the new
  `z` (expected value updated; frame and order tests 13 of 13 on Node 22) and three plotter timing budgets under
  K18c's load (rerun alone: F52 and the export slices pass, the sliced analysis' 10 ms yield fails again under load;
  no plotter file changed).
- `npm run check:repo`: 9 checks pass. `npm run typecheck`: both configs pass.
- The harness's `selectOption` calls on these selects moved to `pickChoice`, and its readings of `<option>`s to
  `choiceOptions` / `sourceOptions` (opening the list, reading it, Escape) and `data-adc` (new in ui-insp.mjs:
  `choiceOptions`, `sourceOptions`, `adcSourceIds`, `firstAdcSource`): ui-a11y, -a11y-keys, -adc, -annotate,
  -compare, -drift, -headedit, -headhome (the unit selects through their parent), -headline, -headmeter, -inventory,
  -k9, -k11, -k11b, -k14, -noise, -plotview, -remove, -report, -results, -shots, -studio, -theory, -toolbar.

## Left

- **ui-export*.mjs** (K18c's while it runs) still read and choose the old native selects: ui-exports.mjs:276
  (`selectOption` `inl-dock-log`), :293–294 (options of `inl-chart-source`, `selectOption`), :491 (`sourceNow` reads
  `.value`: use `dataset.value`), :605–607 (`option[data-adc]`, `selectOption`); ui-exporttab.mjs:57 (`.value`),
  :246–247 (`.options`, `selectOption`); ui-exporttab-c.mjs:140 (`.value`). Each becomes `pickChoice` /
  `choiceOptions` / `[data-testid=inl-source-switch]`'s `data-adc` / the button's `data-value` as in the other areas.
  Until then the areas exports, exportfiles and exporttab fail where they switch the source.
- The Sweep's row at 1280×900 keeps one line only with Zoom and Pan as icons and the segments 6 px a side (the EN
  check passes at 664 px); a fifth mode would need another layout.
- A stored order that equals the drawing's own one is kept (the legend then follows the drawing, not the builder's
  list); back to the chart's own order is the kind's Reset in the Traces tab.
- The Python and TikZ writers (K18c's) draw from their own spec; whether they follow `KindLook.order` (the figures
  drawn from display lists do) is for the writers' step.
- BL454, BL431, BL471 (the rest of K13) not started.

## For the coordinator to merge

- Backlog: BL469, BL446, BL447, BL451, BL453 done in K13b → done-inl.md ("K13b, notes-K13b.md"). New row: "ui-export*.mjs
  still use the native selects' `selectOption`/`option` (list in notes-K13b.md, Left)", unless K18c takes it.
- backlog-sweep.md: K13 split; K13b done (BL469, BL446, BL447, BL451, BL453); B-JS 110.8 kB at K13b; K13's rest
  BL454, BL431, BL471.
- modules-page.md (or its parts): `LazyPick.tsx` (K13b, BL469: `Pick` through the part `pick` for the first load's
  selects, the chosen words while it loads, `inl-pick-wait`), `pickPart.tsx` (the part `pick`: re-exports
  SettingFields' `Pick`); SourceSwitch.tsx line: PlSelect through LazyPick, `data-adc` on `inl-source-switch`;
  ChartStrip.tsx SweepShow's band colour through LazyPick; AdcCodes/DockCodes/InlDock: `Pick`; HeadlineEdit unit and
  reference, NoteParts size: PlSelect; lazyPart.tsx PartName `pick`.
- modules-headline.md / modules-page-theory.md (the headline strip): HeadlineStrip.tsx K13b: `inl-head-row`
  (`role=toolbar`, roving tabindex, ← → Home End), `inl-head-preset` (`presetFits`, `.row[data-measure]`, the probe);
  `lib/inl/headline/roving.ts` (`rovingIndex`, `presetFits`) with roving.test.ts.
- modules-charts.md: frame.ts `ChartStyle.order`, `ChartTrace.z`, `TraceSink.done`, `setOrderDone`; restyle.ts
  `mergeOrder`, `drawOrderOf`, `keptInOrder`, `orderTraces`; plotState.ts `KindLook.order`, `readOrder`; lookSetters.ts
  `moveTrace`, `TraceMove`; every builder returns `T.done()`; test order.test.ts.
- modules-page-results.md (TraceInspector, plotLooks): the Order field (`inl-look-order`, `-up`, `-down`, `-front`,
  `data-at`); plotLooks.ts `styleFor` with the order, `useKindLook` asks for lookDraw on an order, `publishTraces`'
  signature with `z`.
- modules-page-dock.md (the Sweep): `DragMode` `zoom` (`inl-ov-mode-zoom`; Zoom and Pan as icons), chart/overview.ts'
  dashed zoom stretch.
- modules-harness*.md: ui-k13b.mjs (`k13bHeadline`, `k13bToolbar`, `k13bOverview`, `k13bLooks` in the areas
  headline, toolbar, overview, plotlooks); ui-insp.mjs `choiceOptions`, `sourceOptions`, `adcSourceIds`,
  `firstAdcSource`.
- Words (EN/NB): `inl.part.pick` (inl.ts), `inl.head.tiles` (inlHeadView), `inl.look.order`, `.order.up|down|front`,
  `…Title` (inlLooks2), `inl.undo.traceOrder` (inlLooks), `inl.ov.modeZoom` (inlPage).
