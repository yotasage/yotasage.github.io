# Notes from step V4a: views and plot state (engine)

Step V4a of [milestones-2.md](milestones-2.md) (D36, D37). Module lines in [modules-charts.md](modules-charts.md)
(plot/view.ts, plot/plotState.ts) and [modules.md](modules.md) (export/session.ts, memory/prefs.ts).

## What V4b calls

- **View ops** (lib/inl/plot/view.ts), each `(view, panels, panelId, …) → ChartView`, with `panels` the chart's
  `FrameOutput.panels` as last drawn: `zoomAt(view, panels, id, { x?, y? }, px, py)` (factor < 1 zooms in),
  `zoomCentre(…, inward, axes)` for `+`/`-`, `panBy(…, { x?: dx, y?: dy })` (a drag's px; content follows the pointer),
  `boxZoom(…, { x0, y0, x1, y1 }, { out: altKey, axes })`, `fitAll()`, `fitPanel(…, axes)`, `fitY(…, extent)` with
  `extent = (x0, x1) => itemsYExtent(panelItems(list.items, panel), panel)` or `pointsYExtent(xs, ys, x0, x1, log)`.
  An x change on a panel with `xFrom` is written to the owner (`main`, `dnl`, `o`, `time`). A result that cannot be
  drawn (not finite, not increasing by a few ulps, not positive on a log axis) leaves the view as it was.
- **Wheel**: use lib/plotter/wheel.ts (`wheelRule`, `wheelDelta`, `zoomFactor`, framework-free and 3 kB, fine to import)
  for the rule and the factor; a wheel pan is `panBy` with `-panFraction(d) × span` px on the axis
  (the plotter's `panBy` on x and on y alike: up the screen is up the axis).
- **History** in React state: `views: Views`, then `pushView(views, key, next, gesture?)`, `backView`, `forwardView`,
  `canBack`, `canForward`, `viewOf(views, key)` (the `view` to pass to the builder). The key is `chartKey(kind, source)`.
- **Look state**: `plots: PlotsState` (plot/plotState.ts): `styleOf(plots, kind)` is the builder's `style`,
  `legendOf(plots, kind)` the legend's place; changes `setHidden`, `setColour`, `setLegend`, `resetLook`, each one undo
  entry labelled by `plotUndoLabel({ kind: 'hide' | 'show' | 'colour' | 'ownColour', name } | { kind: 'legend' |
  'legendAuto' | 'reset' }, t)`. The plot state's undo is the page's to wire: the looks are not in `InlEditState`
  today, so V4b either adds `plots` to it (then `commit(label, { ...edit, plots })` and the session already reads it) or
  keeps a stack of its own; views never go into undo (D37).

## The history and its merge rule

At most `HISTORY_MAX` = 50 views per chart key (back + shown + forward); a new view keeps the shown one for Back (the
oldest dropped past 49) and drops the forward ones; an equal view changes nothing. **Merge**: a change passed with a
`gesture = { tag, at }` whose tag equals the last change's tag and comes within `MERGE_GAP_MS` = 600 ms of it (the
plotter's wheel gesture gap) replaces the view shown without a new entry. Tags: `wheel:x`, `wheel:y` (each wheel or
pinch event), `pan:<pointer-down timeStamp>` (every move of one drag; `at` = the event's time, so a still pointer for
over 600 ms in a drag starts a second entry); box zoom, fit, `Y`, `+`/`-` and Back/Forward pass none. Back and Forward
clear the tag, so a wheel turn after Back is a new entry.

## The forms and their caps

- **Session file** (`.inl.json`): an optional `plots` `{ views: { [chartKey]: ChartView }, looks: { [kind]: { traces:
  { [id]: { hidden?, colour? } }, legend? } }, notes: { [chartKey]: PlotNote[] } }`, written by `sessionText` only when
  something is set (so a session without plots is byte for byte today's), read by `readPlots`: at most 128 chart keys
  (views, notes), 16 panels a view, 64 kinds, 64 traces a kind, 64 notes a key, 4096 characters a note; a domain only
  finite and increasing, ids without control characters (≤ 160), kinds `^[a-z][a-z0-9-]{0,31}$`, colours hex or
  numeric `rgb()`/`hsl()` (nothing that could break out of an SVG attribute), legend `corner` or `fx`/`fy` in [0, 1].
  A bad entry is dropped, never the file. Only the views shown are saved; histories start again from them
  (`shownViews`, `viewsFrom`).
- **Link** (`#inl=`): `p: { [kind]: { h: [ids], c: { id: hex without # } } }`, only trace ids of the form `name` or
  `name:<n>` (so no `log:<id>`, the link names no log; BL427), at most 1200 JSON characters; `linkHash` adds it only
  when the whole link stays under 4096 with it, else writes today's link. `parseLinkHash` returns it as `looks`
  (`KindLook`s without legend); `withLinkLooks(own, link)` puts them over the kept looks, legend places kept.
- **Kept settings**: `inl.plots.v1` = `{ v: 1, looks }` (≤ 64 kB), `keptLooks()` and `setKeptLooks(looks)` in
  memory/prefs.ts; a record that is not JSON or not v 1 is removed, a bad entry dropped. The storage manager already
  lists it with the tool's `inl.` group.
- **Annotations**: `PlotNote` is an opaque JSON object with a `kind` (`plainNote` keeps it as is, within its cap).
  V5a gives the real type and passes its checker to `readPlots(v, readNote)` (session.ts calls `readPlots(o.plots)`
  today; V5a changes that call).

## What the page must pass (V4b)

The `panels` of the chart as drawn (never a stale list after a resize), the `view` from `viewOf` and the `style` from
`styleOf` to every builder, `plots` to `sessionText` and from `parseSession`, `looks` (from `plots.looks`) to `linkHash`
and from `parseLinkHash`, `setKeptLooks(plots.looks)` after a look change (debounced as the other kept settings), and
the EN/NB words of `inl.undo.*` through its `t`.

## Checks

`plot/view.test.ts` (8 tests: 4000 random cases of zoom and pan equal to the plotter's functions within 1e-12
relative; 1000 panels with `zoomAt`/`panBy` on both axes; 1000 boxes and their Alt-box inverses; the shared x axis on
every panel of the 29 golden charts; Y fit on the INL chart; history, cap and merge) and `plot/plotState.test.ts` (5:
the changes; session, link and kept forms read back exactly; old files and links as before; bad entries dropped;
undo labels in EN and NB). The chart goldens are unchanged (no builder was touched).
