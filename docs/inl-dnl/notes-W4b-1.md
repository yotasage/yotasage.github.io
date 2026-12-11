# Notes from step W4b-1: the right panel's Results and Inspector (R26, D61, D62)

Step W4b-1 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. W4b-2 makes the Inspector a lazy part.

## What moved

- **The left panel** `inl-left` ("Data", `inl.shell.left`) holds LogsPanel alone. W5a adds its tabs Data · Traces.
- **The right panel** `inl-results` (region "Results and Inspector", `inl.shell.right`; `data-tab` results|inspector)
  has a head `.rHead` with the tab list `inl-right-tabs` (the plotter's panel tabs, Plotter.module.css `.sidebarTabs`
  copied as InlShell's `.rTabs`/`.rTab`) and RailWarnings. Tabs `inl-right-tab-results` and `inl-right-tab-inspector`
  (ids the same, `aria-controls` the panels `inl-right-panel-results|inspector`, roving tabindex, ← → Home End move the
  choice and the focus). Both panels stay mounted; the hidden one has `hidden`. Results first and shown on a first visit.
- **The Inspector** (`inl-inspector`, InlInspector.tsx) is drawn in the plotter's `InspectorFrame` (imported unchanged):
  `data-target` analysis|log|pair|trace, the head `inl-inspector-title` ("Log · A", "Pair · A − B", "Trace · INL (INL)",
  "Analysis"), the dot `inl-inspector-dot`, the head button `inl-inspector-back` (× is `closeTrace`, back to Analysis
  with the focus given back as in W2; with nothing opened it hides the right panel, `inl.shell.hideRight`). What is
  opened comes from plotLooks' trace target: a log's (key null, id `log:<id>`), the pair's (the opening whose `seq`
  InlTool marked as `pairSeq` from the pair's box), else a chart's trace. Sections: a log's Trace, Data, Test, Links; the
  pair's Pair, Trace; a trace's Trace; then always Steps, Levels and codes, Linearity, Drift, Advanced (`<details>` as
  before, `data-section` ids and their kept open state unchanged). `chartName` moved from TraceInspector.tsx to
  plotLooks.ts for the head.
- **Openers.** Every trace opening (`setTraceOpener`: a log's press, the pair's box, the legend, Traces ▾) calls
  `L.showRight('inspector')`: the tab, a closed panel opened (an overlay below 1024, the phone's right sheet). A headline
  tile (`openRail`) calls `L.showRight('results')` and flashes its row as before. A rail row's "i" is unchanged.
- **Layout memory** `inl.layout.v3` (useInlLayout.ts): `rightTab`; v2 read (left, open flags, dock; its right width only
  when it was not v2's first-visit 280/260); first-visit 280/300 from 1440 px, 260/280 below, the right panel 240–420.
  Closed at wide or medium width the right panel is `inl-right-rail` (InspectorFrame collapsed, 38 px, the shown tab's
  name as the vertical label; its chevron and label open it).
- **Phone**: the bar `inl-sheet-left` (Data), `inl-sheet-right` (Results), `inl-sheet-inspector` (Inspector),
  `inl-sheet-dock` (Tables); Results and Inspector open the right sheet at their tab (`L.sheetTab`), the tabs in the
  sheet's head (SheetHead's `tabs`). A row's press opens the Inspector sheet, a tile's the Results sheet.
- **Words** `inl.shell.right|analysis|kindLog|kindPair|kindTrace|backToAnalysis|hideRight`; `inl.shell.left` is now
  "Data", the splitters' names follow (EN, NB).

## B-JS

HEAD (W4a) 116.7 kB; with the tabs, the frame (and PlotterInspector.module.css's class map) and the head 118.5 kB. The
Test section (InspectorAdc.tsx, with SettingFields and InlSettings.module.css's map) joined the part `setup`, since it
shows only with a log opened: **116.9 kB**. `setup` loads when a section it holds is open and shown for the target
(InlInspector's `OWN`), so a kept open Test, Links or Pair no longer loads it in Analysis.

## Harness

- New: `ui-insp.mjs` (the helpers every area reaches the Inspector with: `showInspector`, `showResults`, `showLogs`,
  `openTarget`, `openSection`, `openAllSections`) and `ui-rtabs.mjs` (run by `studio`: the W4b-1 checks).
- Changed to the helpers: adc, annotate, codesel, drift, exports, headedit, headhome, inventory (the Inspector's ids
  now in place `rail`; the pair's section with the pair opened), memory, noise, parts, plotview, results, settings,
  tables, a11y (every section with a log opened), a11y-keys (the walk stops on the shown tab only; the tabs' keys; the
  phone's four sheets), studio (sections reached through the tab; D62's widths in v3), studio-narrow (four sheets),
  rowopen and traceinsp (the phone's Inspector sheet).

## Checks

- The whole `npm run ui`: **1552 PASS, 1 FAIL** (W2 left 1538). The fail was area `overview`'s "the Sweep's row is one
  line" at 1280 × 900 EN: the stage is 20 px narrower with D62's right panel (280 at 1280–1439), and the row needed 666
  of 664 px. Fixed with a 6 px column gap in InlOverview.module.css `.row`; on the rebuilt page `overview` (44 PASS) and
  `studio` (64 PASS, with the shots) pass. Earlier single runs: settings, traceinsp, headline, headhome, results,
  memory, inventory, a11y, contrast, toolbar all pass (toolbar once failed its NB tooltip read before the language was
  applied, then passed alone).
- `npm run verify` passes; `npm test` 1075 pass.
- Shots (Dark, 1000 px): `out/w4b1-1440.png` (log A opened: Logs on the left with the cards in view, the right panel at
  Inspector with "Log · A", the Trace section and Data), `w4b1-1024.png` (Results with the rail's rows),
  `w4b1-390.png` (the Inspector sheet, its tabs Results · Inspector in the sheet's head).

## For W4b-2 and W5a

- InlInspector is still in the first load; W4b-2's part `inspector` can wrap the whole component in the Inspector tab's
  panel (`#inl-right-panel-inspector`) and the frame's head can stay eager (head words and `pairSeq` come from InlTool).
- The opener must keep showing the tab before the part is there; TraceInspector's focus on its heading needs the part.
- W5a's Data tab goes in `inl-left`'s `.column`; `ui-insp.mjs`'s `showLogs` is where a tab click would go.
