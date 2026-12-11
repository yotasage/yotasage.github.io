# Notes from step W5b: the Traces tab (R26, D60)

Step W5b of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. W5c gives the Data tab its start (BL470).

## What changed

- **The Traces tab** (LeftPanel.tsx' `TracesTab`) lists the traces of the chart shown (`useViewStrip`'s key,
  `useShownTraces`), so it follows the chart as the visitor switches tabs (Sweep, the strip's tabs, More ▾ charts, the
  ADC box's). While no chart with traces shows it says so (`inl-traces-none`, `inl.left.noTraces`, EN and NB).
- **The rows** ([TracesRows.tsx](../../components/Inl/TracesRows.tsx)) are the plotter's Data & Layers trace rows
  (components/Plotter/TracesPanel.tsx), drawn with the plotter's own Plotter.module.css classes and icons, imported
  unchanged: the solo hint, then per trace the eye (`inl-trace-<id>`, `aria-pressed` while shown; Alt-click solos), the
  mark (the sample of the line as drawn: colour, width, dash, marker, opacity; faded while hidden), the name
  (`inl-trace-name-<id>`) and the inspect button (`inl-trace-props-<id>`, the id Traces ▾'s "Properties…" had). A
  press on the row's box opens the trace in the Inspector, as a log row does (W2's rule: not on a button, not a
  double-click's second press); the row opened in the Inspector is `data-current` (`traceRowSelected`). No Delete: a
  trace is hidden, never removed. Under the rows, "Default looks" and "Legend back in the emptiest corner" as before.
  The row colour picker and "own colour" of Traces ▾ are gone: the colour is the Inspector's (done-when "colour through
  the Inspector"); "Reset this trace" there gives the own colour back.
- **Solo** (plotLooks.ts' `soloTrace`, the plotter's rule): Alt-click on an eye shows only that trace while another
  shows, else every trace again; one undo entry, "show only INL" / "show every trace" (new PlotChange kinds `solo` and
  `allTraces` in lib/inl/plot/plotState.ts, words `inl.undo.soloTrace`, `inl.undo.allTraces`).
- **The toolbar's Traces button** ([TracesButton.tsx](../../components/Inl/TracesButton.tsx), was TracesMenu.tsx) is a
  plain toolbar button now (`inl-chart-traces`, the same place and icon, no caret), disabled with its reason while no
  chart with traces shows. It calls LeftPanel.tsx' `openTracesTab()`: the Traces tab chosen, the left panel shown
  (InlTool's new `onShow` prop: `L.toggle('left')` while hidden; a phone's Data sheet) and `inl-left-tab-traces`
  focused once drawn. The legend's "+ n more" calls the same; the legend's popover stays the canvas's shortcut.
- **The part `traces`** ([tracesPart.ts](../../components/Inl/tracesPart.ts)): TracesRows.tsx with chartName.ts, the
  plotter's PlotterIcons.tsx and Plotter.module.css; asked for while the tab is chosen, prefetched on idle. Its wait
  (`PartLoading`, "Loading the traces…") is mounted only while the tab shows, so the 150 ms count from the choice.
  The part `look` no longer holds the rows.

## Numbers

- B-JS 114.6 kB gzip (114.3 before; budget for the step 116.6). InlTool.tsx 39 333 B (one prop added).
- Whole `npm run ui`: 1613 PASS, 0 FAIL (1603 before). `npm run verify`, `npm run typecheck` and the harness's
  `npm run check` pass.
- Timing: one whole run failed area `inventory`'s drift fixture (two drift items not reached under load: rail 33 of 35);
  alone and in the next whole run it passed. A first run of the new focus check raced the focus (moved a frame after
  the list shows): the check now waits for the focus, and the opener retries each frame for up to 1.5 s.

## Harness

- `openTraces(page)` in ui-insp.mjs: the toolbar's button, then the tab's list waited for.
- Areas `plotlooks`/`traceinsp` (ui-traceinsp.mjs) and `plotview` (ui-plotlooks.mjs) read and act through the tab: the
  eye's `aria-pressed`, the row's `data-colour` and `data-look`; new checks: the button opens and focuses the tab, the
  tab follows INL → DNL → Sweep → INL, a press on a row's name opens it, solo and back with undo labels and undo, the
  band hidden by its eye and INL coloured through the Inspector with its row `data-current`; the slowed part's wait.
- Area `parts`: the slowed Traces tab (nothing under 150 ms, then "Loading the traces…" in the tab and on the status
  line, then the rows). Area `a11y` scans the Traces tab instead of Traces ▾ with its picker. `studio` (phone): the
  button opens the Data sheet at Traces, focused. `overview` (ui-sweep.mjs) and `plotview` (ui-legendfit.mjs: "+ n
  more" opens the tab with every trace) through the tab. `remove` waits for the tab's content before reading it.
- Shots in Dark: out/w5b-traces-<sweep|inl>-<1440|390>.png (area plotlooks). Looked at: at 1440 the tab sits under
  Data · Traces with the plotter's rows, eye, mark, name and pencil, the INL chart's two traces and the Sweep's logs;
  at 390 the Data sheet opens at Traces over the chart with the same rows, nothing cut.

## For W5c and W6

- After the Traces button the left panel stays at Traces; an area that then needs Logs clicks `inl-left-tab-data`
  (ui-traceinsp.mjs does before `inl-log-swatch`, ui-sweep.mjs before `inl-pair-unpair`). W5c's focus after a remove is unaffected (the Data tab's own rows).
- The Traces tab has no markers, annotations or spans list as the plotter's has under its traces; the notes are
  per chart in INL (plotNotes.ts) and could be listed there (BL471).
- W6's sheets: the shots above are the Traces tab's.
