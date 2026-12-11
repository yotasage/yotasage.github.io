# Notes from step V4b-1: views on every chart (page)

Step V4b-1 of [milestones-2.md](milestones-2.md) (D36, D37). Module lines in [modules-page-view.md](modules-page-view.md);
the area in [modules-harness.md](modules-harness.md) (`plotview`); the rules for visitors in [ux.md](ux.md) and
[howto.md](howto.md).

## Where the view state lives

- **One store for the page**, [components/Inl/plotViews.ts](../../components/Inl/plotViews.ts), outside React (module
  state with `subscribeViews`): `views` (V4a's `Views`, histories per chart key), the tool, Space held, the hint's time
  and the active chart. Kept in memory while the page is open, never undone (D37), not saved anywhere yet. React reads
  it with `useChartView(key)` / `useViewStrip()`; the Sweep subscribes directly so a wheel turn draws without a React
  render (B-PAN).
- **Chart keys**: `chartKey(kind, source.id)` with the kinds `transfer`, `inl`, `dnl`, `hist`, `runs`, `updown`,
  `drift`, `logs`, `pair`, `noise`, `bits`, `allan`, `model`, `aux`, `adc-hist`, `adc-trans` (ADC by log id) and
  `sweep:lanes` for the Sweep (`SWEEP_KEY` in Overview.tsx; its lanes are `lane:<k>` until V4b-2 passes
  `LaneInput.id`, so a lane's y view moves to another lane when the lanes change). Other logs on the Sweep
  `forgetView(SWEEP_KEY)`.
- **The session's `plots`** (V4b-2): `shownViews(getViews())` is what `sessionText` takes; on reading a session,
  replace the store's views with `viewsFrom(plots.views)` (add a `setViews` to plotViews.ts that emits). The Sweep
  then picks the `time` domain up through its subscription.

## How the builders are called

Each chart component calls `usePlotView({ key, wrap })` (Overview.tsx: `usePlotInput` with `axes: ['x']`), passes
`view` to the builder **and** to its layout function for the pointer maths (`resultsLayout(…, view)`,
`compareLayout(input)` with `input.view`, `bitsLayout`, `allanLayout`, `driftModelLayout`, `auxLayout`, `adcLayout`), and
calls `drawn(c.panels, c.list.items)` right after building the frame it draws. The figure slots (`chart`, `adc`,
`overview`) build with the same `view` (exports as on screen); the report does not use the slots and stays fitted.
The Sweep draws `overviewChart` with `fromMs/toMs` = the clamped span it holds (`applyView`: at least 20 ms, at most
four spans) and `view` = the store's view without `time` (`laneView`), so lane y views apply; the worker is asked for
envelopes over that span at the plot's width (`fetchView`, unchanged), so a zoom shows finer data down to readings.
ResultCharts widens the INL chart's y for the faint comparison only when no y view is set.

## For V4b-2 (the looks)

- **Style**: pass `styleOf(plots, kind)` as `style` and the EN/NB `names` next to `view` at every call above (the same
  places, the figure builds included); the kind for `styleOf` is the chart key's kind (`kindOfKey`).
- **Legend**: the chart's `traces` and `panels` come back from the same builder call that `drawn` is fed from; the
  legend draws after `drawDisplayList` in each component's draw effect (the Sweep: in `draw`). Its hit test must run
  before the hook's gestures: the hook listens in the **capture** phase on the chart box and takes the press only for
  Pan, Zoom box, Space or the middle button, so with the Select tool a press on the legend reaches the component's own
  handlers; with Pan/Zoom box the legend needs its own check in `usePlotView.ts`' `onDown` (skip when the point is on
  the legend's box: pass a `skip(px, py)` in the options). A legend drag must call `stopPropagation` so the Select
  tool's pick or range drag does not start.
- **Traces ▾** belongs in the strip next to `ViewTools` (ResultCharts, AdcBox, InlTool's no-DAC strip).
- The hook writes `data-view-panels` on each box; area `plotview` reads it. Extend the same area for the looks.

## Checks and numbers

- Area `plotview`: 170 PASS (the whole `npm run ui`: 673 PASS, 18 areas), every chart kind of the example (Sweep,
  transfer, inl, dnl, hist, runs, drift, logs, pair, noise, updown, bits, model), the drift fixture (model, aux), the
  owner's A0/B0 (bits, allan) and the ADC fixture (hist, trans).
- B-PAN at 10 M readings on the Sweep, measured as before (area `overview`, `window.__inlFrames` draw times while the
  harness turns the wheel with Ctrl and Shift, now through the hook and the store): draw p50 0.6 ms, p95 1.1 ms, max
  1.5 ms over 241 frames; worker replies p95 16.9 ms.
- The plain wheel's hint shows once per wheel gesture (a gap of 600 ms starts a new one), for 2 s.
- Touch (two fingers, double tap) is built on pointer events but not checked by the harness (BL428). The Runs map's
  panel ignores a y view, yet the wheel and box still write one there (BL429).
- A fix found on the way: when the Sweep's lanes change (a trace shown or hidden) with the span unchanged, it now draws and
  asks for the new lanes' columns itself (before, `setView` always did; `applyView` returns early on the same span).
