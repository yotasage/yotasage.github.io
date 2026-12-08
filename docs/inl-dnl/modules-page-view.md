# INL & DNL analyser: module map (the page's chart views)

The chart views of the page (step V4b-1, D36), split from [modules-page.md](modules-page.md) so that file stays under
40 kB. The pure view functions are in [modules-charts.md](modules-charts.md) (`lib/inl/plot/view.ts`); what V4b-2 must
know is in [notes-V4b-1.md](notes-V4b-1.md).

- [plotViews.ts](../../components/Inl/plotViews.ts) (V4b-1): the page's one view store, in memory while the page is
  open (not undone, not saved yet): `Views` (V4a's histories per chart key), the pointer tool (`select`, `pan`,
  `zoom`), Space held, the wheel hint's time and the **active chart** (`ActiveChart`: key, the panels and items last
  drawn, the panel last under the pointer, the axes a drag and `+`/`-` change), registered by the hook of the chart box
  that has a size. `changeView(key, next, gesture?)`, `viewBack`, `viewForward`, `forgetView`, `setTool`, `setSpace`,
  `showHint`; `fitActive`, `fitYActive` (`fitY` with `itemsYExtent(panelItems(items, panel))`), `zoomActive` (`+`/`-`),
  `backActive`, `forwardActive`; `useChartView(key)` and `useViewStrip()` (useSyncExternalStore); `installViewKeys(ready)`
  (V H Z R Y B Shift+B + - and Space held, not in a field, dialog or menu, nor with Ctrl, ⌘ or Alt; Space on a button
  still presses it), installed once by InlTool.tsx.
- [usePlotView.ts](../../components/Inl/usePlotView.ts) (V4b-1): `usePlotInput({ key, wrap, axes? })` listens on the
  chart box in the capture phase (a gesture it takes never reaches the chart's own pick, hover or range drag; the click
  after it is swallowed): the wheel (lib/plotter/wheel.ts' rule: plain = hint once per gesture; Ctrl zooms X,
  Ctrl+Shift Y, Shift pans X, Alt Y, about the pointer, over an axis that axis; tags `wheel:x|y`), the Pan tool, Space
  held and the middle button pan (`pan:<down time>`), the Zoom box tool (a box drawn as a `div` `inl-zoom-box`, Alt
  zooms out), double-click and a double tap fit, two fingers pan and pinch (`pinch:<time>`); cursor and
  `touch-action` follow the tool. It works on `panelsWithView(drawn panels, view)`, so events between two frames add up.
  Returns the stable `drawn(panels, items)` the chart calls after each frame (it writes `data-view-panels`
  `id,x,y,w,h,x0,x1,y0,y1,xLog,yLog;…` on the box for the harness). `usePlotView(opts)` adds `view` (a render when
  this key's view changes).
- [ViewTools.tsx](../../components/Inl/ViewTools.tsx) (V4b-1): the strip's tools (`inl-view-tools` with `data-key`,
  `data-tool`): the radio group Select, Pan, Zoom box (`inl-tool-v|h|z`), Fit (`inl-fit`), Back and Forward
  (`inl-view-back`, `inl-view-fwd`, disabled with nothing to go to); in ResultCharts' strip (also while the Sweep shows
  and before the first result), AdcBox's strip and InlTool's strip with no DAC source. `ViewHint` on the status line
  (`inl-view-hint`, 2 s). Words `inl.view.*` and the key map's `inl.keys.view-*` in `lib/ui/i18n/inlView.ts`; styles
  `.viewTools`, `.viewGroup`, `.viewBtn` in styles/InlResults.module.css.
- **The charts** (V4b-1): ResultCharts (`chartKey(rkind, source.id)`; the faint comparison widens y only without a y
  view), CompareBox (`chartKey(kind, source.id)`), ArchBox (`bits`/`allan`), DriftBox (`model`/`aux`) and AdcBox
  (`adc-hist`/`adc-trans`, key by log) call `usePlotView` on their `inl-chart` (`inl-adc-chart`) box, pass `view` to
  the builder, its layout for the pointer maths and the `chart` (`adc`) figure, and call `drawn(c.panels, c.list.items)`.
  Overview.tsx (the Sweep, `SWEEP_KEY` = `sweep:lanes`) calls `usePlotInput` on its canvas box with `axes ['x']`,
  subscribes to the store itself (no React render per frame): the view's `time` x is the span it draws (clamped as
  before, `applyView`), each lane's y its own panel's (`laneView` strips `time` and passes the rest to `overviewChart`);
  its own pan mode, minimap, zoom buttons and a warning's focus write the store through `setView`; other logs forget
  the key (fitted, no history). Its old wheel handler is gone.
