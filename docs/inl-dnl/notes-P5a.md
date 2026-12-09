# Notes of step P5a: trace looks (engine)

Step P5a of [milestones-4.md](milestones-4.md) (D53, amends D37). Engine only: no page, no browser. P5b builds the
inspector on this.

## What a look is

`TraceStyle` (lib/inl/plot/frame.ts) gains, beside `hidden`, `shown` and `colour`:

| Field | Values (`LOOK_RANGE`) | Drawn on |
|---|---|---|
| `width` | 0.5–6 px | the stroked paths of a `line` or `guide` trace |
| `dash` | `LINE_STYLES`: `solid`, `dashed`, `dotted`, `dashdot` (the plotter's `dashOf`, not scaled by the width, as the plotter) | the same paths; `solid` takes a dash away |
| `marker` | `MARKER_SHAPES`: `none`, `circle`, `square`, `triangle`, `diamond`, `cross` | a `line` trace: reshapes its own markers if it draws any, else adds one markers item after each of its stroked paths at that path's points (in its colour and alpha); `none` drops its own markers. A `points` trace: its symbol (`none` changes nothing there) |
| `markerSize` | 2–12 px radius (`LOOK_MARKER_SIZE` 3 when a look adds markers without a size) | the markers of `line` and `points` traces |
| `opacity` | 0.1–1 (1 = as drawn, never stored) | multiplies the alpha of every item of the trace, inside clips too |
| `label` | 1–80 characters, no control characters | the trace's name (`ChartTrace.label`, so the legend, Traces ▾ and the exports); no item changes |

A kind ignores what it does not draw (a band has no width). `restyle(item, style, kind)` restyles one item;
`TraceSink.put` uses it and adds or drops a line trace's markers (`lineMarkers`). No style, or a style with only
hidden and colour, gives the same list as before (the 29 goldens; `hasLook`).

`ChartTrace.drawn` (`DrawnLook`: `width`, `dash`, `marker`, `markerSize`) is the trace's own look, read from its first
stroked path and first markers as they are put (a dash that is none of the four styles leaves `dash` out; a line trace
with lines and no markers has `marker: 'none'`). **The inspector shows these where the style sets nothing.**

The legend (legend.ts): `LegendEntry` carries the style's looks (present only when set); `legendItems` draws a line's
swatch at the width and dash, a line's marker on the swatch, a points trace's symbol, and every swatch's alpha times
the opacity; marker sizes in the legend are capped at `LEGEND.markerMax` 5 px so a row stays 14 px. The name is the
style's `label` when set.

## The API P5b calls (lib/inl/plot/plotState.ts)

- `ALL_KINDS` (`'*'`): the looks' kind of a log's look in every chart. `styleOf(p, kind)` merges `looks['*']` under
  `looks[kind]` field by field, so "Only in this chart" is the same setter on the chart's kind.
- Setters, each `(p, kind, id, value | null)` with `null` = its own again: `setWidth` (clamped 0.5–6), `setDash`,
  `setMarker`, `setMarkerSize` (clamped 2–12), `setOpacity` (clamped 0.1–1; 1 removes it), `setLabel` (trimmed, cut to
  80; empty removes it), and `resetTrace(p, kind, id)` (every look and the colour back; hidden or shown kept).
  `setColour` as before. A value that is not allowed (not finite, an unknown style or shape, a control character)
  returns `p` unchanged, so no undo entry should be made for it (compare by identity).
- Undo labels: `plotUndoLabel({ kind, name }, t)` with kinds `width`, `dash`, `marker` (also for the size), `opacity`,
  `label`, `resetTrace` → `inl.undo.traceWidth|traceDash|traceMarker|traceOpacity|traceName|traceReset`, in
  lib/ui/i18n/inlLooks.ts and inlLooksNb.ts (with the annotations' labels, not inlPage.ts).
- Forms: the session's `plots` and the kept looks (`looksText`, `parseLooksText`, `LOOKS_MAX_CHARS`) carry every look
  and the kind `*`; `readTraceStyle` (now exported) drops each bad field on its own. The link (`linkPlots`) is unchanged:
  hidden and colour only, never `*`; `withLinkLooks` keeps the visitor's other looks under a link's hidden and colours.
- A log's colour: `InlEditState.colours[log.id]` is `number | string` (a palette index 0–63 or a hex colour
  `#rgb`/`#rrggbb`/`#rrggbbaa`); session.ts reads both (anything else refuses the file, as a bad index did);
  `logColour` (components/Inl/logLook.ts) returns a hex as is. LogsPanel's stepping starts from the log's place when the
  colour is a hex (P5b removes the stepping).

## What the display list could not express

Nothing: width, dash, alpha and the six marker shapes are all in lib/plotter/scene/list.ts. Two limits of the engine:
a line trace's markers are added only after stroked paths put as items of their own (a clip put as one item gets its
opacity, width and dash but no added markers; no builder puts a line that way today, checked on every golden trace);
and a line trace's own markers are found in put order, so markers added after its paths are taken out again when its
own come later (`TraceSink` keeps where it put them).

## Checks

- lib/inl/plot/looks.test.ts: the goldens with no style and with every trace's drawn look given explicitly (95 traces
  with a width, dash or markers given back); on every golden case and trace (123) each property changes only that
  trace's items and only that property (width 97 items, dash 97, opacity 332, marker size 65, shapes 65, added markers
  18 lines, counted point by point, `none` 36); the name renames without changing an item; the legend's swatch and
  name follow on all 123 rows; restyle on clips and the sink's own markers after its path.
- lib/inl/plot/looksState.test.ts: setters, clamps, refusals, reset; the kind `*` merged; the session and kept forms
  byte for byte; the link's text the same with the looks; a bad stored look losing only its bad fields; an old session
  and kept record byte for byte; hex and index log colours; the undo labels in EN and NB.
- frame.test.ts: the sink's trace now carries `drawn`.
- `npm test` (1036 pass), `npm run typecheck`, `npm run check:repo`, harness `npm run check` pass. B-JS was not measured
  (no page step); frame.ts, legend.ts and plotState.ts grew by about 15 kB of source, much of it comments; P5b measures B-JS with the page.
