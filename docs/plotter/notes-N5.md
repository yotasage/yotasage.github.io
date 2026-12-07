# Plotter step N5: notes (several traces in Histogram and Eye, 2026-12-07)

Step N5 of [milestones-2.md](milestones-2.md) (BL219): translucent histograms of several traces with mean and σ, and eye
diagrams of several traces in lanes of their own. Module map: [modules-page-eye.md](modules-page-eye.md) "N5".

## What the visitor sees

- **Choosing the traces.** Inspector › Figure › Mode, in Histogram and Eye: the list "Histogram of" / "Eye of"
  (`plotter-mode-trace`) is the first trace, as before; under it "Also show" (`plotter-mode-traces`) ticks the other
  visible traces (`plotter-mode-trace-<id>`, up to 4 traces in all, `MAX_MODE_TRACES`), and "One trace"
  (`plotter-mode-one-trace`) is the way back (ux.md §1 principle 5). Each tick, untick and One trace is one undo entry
  ("Traces shown", "One trace"). With one trace shown, choosing another first trace only changes the trace (its eye
  settings stay, as before N5); with several, the chosen one leads and the others stay.
- **Histogram of several traces.** Every trace is counted on the **same bins**: their count is the figure's Bins
  setting (4–120, as one trace's), laid over the union of every chosen trace's finite range, so the bars compare bin
  for bin. Each trace is drawn translucent (36 % of its opacity) in its colour with its outline on top, then its mean
  (solid line) and mean ± σ (dashed), and its Gaussian (dotted) when Gaussian is on. The X label lists the traces
  ("a, b [V]"). The dock's Measurements tab shows "Per trace" (`plotter-hist-stats`): mean, σ, min, max and count of
  each whole trace from the data core's `stats` job, i.e. `computeStats` (σ with n − 1), each row with its own busy
  note while it runs, and a line saying how the bins are chosen.
- **Eye of several traces.** One lane per trace, side by side while each lane keeps at least 220 px of plot
  (`MIN_LANE_W`), else stacked (phone width), each with its own X axis (0 to its UI × span), Y axis (its fold's range)
  and labels. Each lane has its own UI: measured on its own trace when the lane is added (O2c's automatic UI per lane,
  all lanes measured in one amend, no undo entry of their own), its own UI, offset, span, Whole/Half period, Use measured
  and Align in its dock box (`plotter-eye-lane-<id>`, every change one undo entry), its own UI chip along its bottom and
  its own busy note at its top while its UI is measured. The mask settings are the figure's (one toggle, one place, one
  margin), each lane's mask in its own opening; each lane's badge in its own lane, clear of the legend (one legend for
  the figure, in the first lane, listing the lanes' traces). Each lane's dock box shows its eye height, width, jitter and
  mask PASS/FAIL from the `eye` job on its own trace and settings.
- **Exports.** SVG, PDF and PNG draw every trace from the display list (each lane's own axes, picture, mask, badge;
  each histogram's bars, outline, mean and ±σ). TikZ and matplotlib place each lane at its own rectangle with its own
  X axis; matplotlib folds each lane with its own UI, offset and span (`X0, X1` set per lane and back), and draws each
  histogram with `ax.hist` on the shared `edges` plus a step outline and `axvline` at the mean and mean ± σ (σ with
  `ddof=1`); TikZ writes a comment "% Histograms of N traces on shared bins …", one `ybar interval` plot per trace and
  `\draw` lines for the mean and ±σ. Parity matrix (parity.ts): two new rows, `histogramMulti` (full in every format)
  and `eyeMulti` (approx in TikZ and matplotlib for the same reason as one eye: the persistence as cells / a 2-D
  histogram), with EN/NB reasons.

## Engine

- `lib/plotter/modeTraces.ts`: the choice. Histogram: `histogram.traceId` + `histogram.moreTraceIds`; Eye: `eye.traceId`
  with the eye's own UI fields + `eye.lanes: EyeLaneConfig[]` (traceId, uiPeriod, triggerOffset, uiSpan, uiFrom,
  uiTraceId; `hold` transient). `pickModeTraces`, `laneEye` / `laneFigure` (a lane's settings as an `EyeConfig`, so
  every O2 function, hook and control works on a lane unchanged), `withLaneEye` (writes a lane's UI fields back;
  mask/style/palette changes go to every lane), `modeTracesPatch` (a new lane starts at the first lane's UI and span,
  unmeasured, so it is measured on its own trace; the first's fields move into a lane and back when the order
  changes).
- `lib/plotter/histMulti.ts`: `histStats` (computeStats's mean, σ, min, max and count, same filtering and order of
  operations: equal bit for bit, unit-tested; `x` null for a channel's time axis, whose times are finite, so the 80 MB
  float64 copy of a uniform axis is not made), `sharedHistograms` (union edges; population mean/σ per trace for the
  Gaussian, as `computeHistogram`), `histBinCount`. layout.ts keeps the last shared histogram (`sharedHistMemo`) and
  puts it in `PlotLayout.cachedHistograms`; `cachedHistogram` is the first's (the overlay's readout); the Y range is
  the highest bar of all.
- `lib/plotter/eyeLanes.ts`: `eyeLanesLayout` (called by `computePlotLayout` for two or more eye traces): lane boxes
  (`eyeLaneBoxes`), each lane's `xDomain`, `xLabel`, `eyeLane` (settings, fold, metrics) on its `SubplotRect`; a zoom
  (`xLim`) is the same share of every lane's range; the figure's Y limits apply to the first lane. The fold of each lane
  is eyeFold.ts's (once per trace and settings); `eyeFoldsInUse(n)` keeps the n newest folds whatever their size (two
  10 M-sample lanes would otherwise evict each other every frame). `eyeNeeds` names the first lane still missing
  something; the core's `eyePrep` makes it, says `ready`, the page asks the frame again and the next lane's needs come
  (no core change; scene/figure.ts sets a mask or picture need only when none is set).
- Scene: `SceneSubplot.xOwn` (a lane's X axis: grid, ticks, label in display.ts; a lane's Y label left of its own box),
  `SceneEye.config` (the lane's settings), `SceneHistogram.multi` (displayPlot.ts `histogramMultiItems`). Snapshots
  carry a lane's `xDomain`/`xLabel` (not its fold).
- Validation (validateFigure.ts): `moreTraceIds` (ids, the first's and duplicates dropped, at most 3) and `lanes`
  (each needs a trace id; duplicates and the first's trace dropped; UI fields checked as the eye's; `hold` kept only in
  the core's document). A figure saved before N5 has neither and opens as one trace, as before.
- The page's hold (O2d) per lane: usePlotterController.ts sends `lane.hold` for every lane whose UI is still to be
  measured on its own analog trace (`eyeLanesHeld`, `withLanesHeld` in eyeHold.ts), so no lane is folded at a UI about
  to be replaced.

## Checks

- Unit tests `lib/plotter/multiTrace.test.ts` (5): `histStats` equals `computeStats` bit for bit (NaN X and Y, n = 2,
  123 457, no X); shared bins over the union, every sample counted, one trace equal to `computeHistogram`, densities
  integrating to 1; two-trace histogram scene (stats equal `computeStats`, bars and dashed ±σ in both colours, One trace
  back); two NRZ traces (1 µs and 0.5 µs bits) in Eye: each lane's UI measured on its own trace (`bit`), side by side
  at 960 px, own X axis, own fold, mask inside its own opening, badge inside its lane and clear of the legend, stacked
  at 380 px, One trace and swapping the order; save/load round trip, a one-trace save, repairs. parity.test.ts: the two
  new rows.
- Harness `ui-multi.mjs`, areas `multi` and `multinb`: a CSV of a 50 kHz (0–1 V) and a 125 kHz (0.5–2.5 V) square
  wave: the per-trace table equals mean, σ, min, max and count computed in the script from the CSV's values; the SVG
  has each trace's bars and dashed ±σ; One trace and Undo; Eye: a lane each, side by side, a 20.0006 µs and b 8.0001
  µs; Half period in each lane and the mask: lane b PASS, two "MASK PASS", two pictures, the badges in the left and
  right halves, clear of the legend; at 390 px the lanes stack. The owner's WFMSS16 and WFMSS17 by exact path: C3 and
  C4 in two lanes at 20.00003 µs and 19.99988 µs (period). NB: "Vis også", "Ett spor", "Middel", "Enhetsintervall for b".
- `npm test` 738 pass; `npm run typecheck`; `npm run check:repo`; harness `npm run check` 316 PASS;
  `UI_ONLY=multi,multinb,eyeui,eyeuinb,panels` 37 PASS; full `npm run ui` 601 PASS, 0 FAIL (618 checks, 1114 s; no earlier expectation changed). No perf run: the frame path of one trace is unchanged.

## Left

- With no trace chosen yet (`traceId` absent), the Inspector's list shows the first of its own trace order while the
  plot draws the first of the data core's, and the two can differ (seen with a two-column CSV: the list said `a`, the
  plot drew `b`; earlier than N5). Ticking or choosing a trace sets `traceId` and ends it; the harness chooses the first
  trace explicitly. Backlog candidate.
- Pointer readouts, cursors and the Y zoom of the eye's lanes after the first use the first lane's X axis and Y limits
  (the eye has no cursors of its own; a zoom is the same share of every lane's X range). Fixed in F1 (notes-F1.md).
- The legend is one for the figure (in the first lane), not one per lane. F1: a legend per lane.
- The opening finder (O2a) gave `atEdge` for NRZ data with 13 or fewer samples per bit and 1-sample edges in the unit
  test (20 samples per bit found the opening); not changed here.
