# Notes from step V0: research for the studio rework (phase 5)

Research only; no code changed. The owner's test of R1 (2026-12-08) asked for R13–R16 (plan.md). This file answers
how: the layout, the Results rail, Theory as a panel, the differential sweep, the charts and their interaction layer,
and the split of V1–V6 into steps. Decisions D27–D37 are in [decisions.md](decisions.md); the steps and their "done
when" in [milestones-2.md](milestones-2.md). Read with the FFT branch's U1c and U2a notes (`E:\repos\yotasage-fft`,
read-only) for the pattern; nothing of that branch is imported or copied (agreed with the FFT coordinator).

## 1. Layout spec (R13, R14)

### Regions (D27)

```
+-------------------------------------------------------------------------------------------+
| title bar 37: home · INL & DNL analyser · session name · Theory · Keys · theme · language   |
+-------------------------------------------------------------------------------------------+
| toolbar 40: File ▾ · Export ▾ | Source: [A − B ▾] | Undo Redo | ... | Logs&Setup ◧  Results ◨ |
+------------------+------------------------------------------------+-----------------------+
| Logs & Setup     | stage                                          | Results rail          |
|  Logs (list,     |  tab strip 32: Sweep Transfer INL DNL Hist     |  source head + chips  |
|  clock, pair,    |   More ▾ | Show ▾ | tools V H Z T A M | Fit ⟲   |  common FoMs (8 rows) |
|  range)          |  ---------------------------------------------  |  selected code        |
|  Setup sections  |  one chart, full height; legend in the canvas; |  What stands out (3)  |
|  (Data, Test,    |  the Sweep tab adds a 28 px minimap when zoomed|  More figures ▸       |
|  Linked logs,    |                                                |  other sources ▸ (1   |
|  Steps, Levels,  |                                                |   line each)          |
|  Pair, Linearity,|                                                |  [Theory panel opens  |
|  Drift, Advanced)|                                                |   over the rail]      |
+------------------+------------------------------------------------+-----------------------+
| dock (closed by default): Codes · Visits · Runs · Levels · Notes                           |
+-------------------------------------------------------------------------------------------+
| status 24: wait · assumption chips · warnings · picked code · undo label · Dock ▴          |
+-------------------------------------------------------------------------------------------+
```

- **Logs & Setup** (left, `inl-left`): the Logs panel (`LogsPanel`, as today) on top, then the Inspector's nine
  sections (`InlInspector`, `data-testid=inl-inspector` kept) in one scrolling column, as the FFT's "Data & Setup".
  The Logs part folds to its header so the settings get the height when wanted. The Inspector's content still follows
  the selection (a log, a code) inside its Data section.
- **Stage**: a tab strip (32 px) and one chart filling the rest. No result tiles and no overview strip above or under
  the chart any more (they were what pushed the INL chart below the fold).
- **Results rail** (right, `inl-results`): §2. The toolbar toggle `inl-toggle-right` now opens and closes the rail.
- **Dock**: as today (Codes, Visits, Runs, Levels, Notes), closed by default; the hints move to the rail (§2).
- **Status line**: as today (assumption chips, warnings, `inl-pick`, undo label, dock toggle).
- **Source switch** in the toolbar row (D31): one control (`inl-chart-source`, moved, still a `<select>`) for what both
  the chart and the rail show: the pair (A − B), each log, each ADC log. Today's chart-only source select and the ADC
  box's log select (`inl-adc-log`) are merged into it.

### Sizes (D28)

Title 37, toolbar 40, status 24 px (the plotter's tokens, measured on the FFT shell). The status note row (about
40 px, closable) is extra on a first visit. First-visit widths, kept in `inl.layout.v2` (v1's right width was the
Inspector's, so it is not reused; its left width, open flags and dock height are):

| Screen | Logs & Setup | Rail | Stage (w × h) | Chart canvas | Plot share | Rail height for FoMs |
|---|---|---|---|---|---|---|
| 1440×900 | 280 (240–420) | 280 (240–400) | 872 × 799 | 872 × 767 | 51.6 % | 799 px (needs ~580) |
| 1280×800 | 260 | 260 | 752 × 699 | 752 × 667 | 49.0 % | 699 px (needs ~580; 659 with the note open) |
| 1024–1279 (medium) | overlays, starts closed | 260 in the grid | e.g. 1024: 760 × 699 | 760 × 667 | 63 % | as above |
| 768–1023 (narrow) | overlays | overlays, starts closed | full width | full width − 32 | — | headline strip (below) |
| 390×844 (phone) | sheet | sheet | 390 × 300 | 390 × 300 | 36 % | headline strip 104 px |

- At medium width the **rail** stays in the grid and Logs & Setup overlays (today it is the other way round): the
  values matter more than the settings once the logs are read (R14). Below 1024 both overlay.
- Rail budget at 280 px: head with the source name, its colour dot and its chips (matched/pooled, drift, assumed) 48;
  a verdict row when limits are typed 40; eight common rows at 40 (label left, value right on one line, its sub-line
  small under it) 320; the selected code block 56; "What stands out" 3 lines + head 100; "More figures ▸" and the other
  sources' one-liners 64 → about 630 px with limits and a pick, 540 without. Fits 699 px.
- **Narrow and phone**: a headline strip of four FoMs (max |INL|, max |DNL|, missing codes, monotonic; 2 × 2, 104 px,
  `inl-headline`) right under the chart; tapping it opens the Results sheet. Phone order: title 37, toolbar 40 (File,
  Export, Source, Undo, Redo, Keys), tab strip 36 (scrolls sideways), chart 300 px (`min(40vh, 360px)`), headline
  strip 104, sticky status 24 = 541 of 844 px. The bottom nav (`inl-phone-nav`) has Setup, Results, Dock and Theory
  (`inl-sheet-left`, `-right`, `-dock`, `-theory`); Theory covers the screen.

### The overview becomes the Sweep tab (D29)

The overview strip (`Overview.tsx`) moves into the stage as the first tab, **Sweep** (`inl-chart-tab-sweep`), at the
stage's full size. It keeps everything it has (range drag, Leave out mode, exclusions, flags, colour by code, its
Ctrl/Shift wheel, `inl-ov-*` ids), loses the fullscreen button's meaning (`inl-ov-fullscreen` becomes the stage's
fullscreen, `F`, which hides both side panels for any chart) and gains a 28 px minimap at its bottom while zoomed: the
whole-span lanes it already asks for first, with the view's window; a drag on it pans. Not the plotter's
`OverviewMinimap`: that one is tied to the plotter's plot host. No strip above the other charts: the range is shown by
the range chip on the status line and as shading on the Sweep tab, and the chip opens the Sweep tab.

### Which chart opens (D30)

The **INL** chart (the result the tool is for). When the visitor accepts a pair, the stage switches **once** to the
Sweep tab showing A − B (R15's "after defining a differential pair I would expect to see the sweep"), with the tab
strip as the visible way back; reopening the session goes back to the kept chart (`setViewPref('chart')`). Owner
question Q1.

### Tab strip

Primary tabs always shown: Sweep, Transfer, INL, DNL, Histogram (ADC sources: Sweep, Histogram, Transitions). The
offered extras (Runs, Drift, Logs, Pair, Noise, Up/down, Bits, Allan, Drift model, Aux) are in **More ▾**
(`inl-chart-more`, items keep `inl-chart-tab-<k>`); the chosen extra shows as a sixth tab while chosen. The chart's
options (A − B view `inl-chart-diff`, side by side `-side`, ±0.5/±1 LSB `-half`/`-one`, change `-change`, polynomial
`-poly`, before/after drift `-afterdrift`) go in **Show ▾** (`inl-chart-show`, checkbox items keep their ids). The
figure export button (`inl-chart-export`) stays at the strip's right end. Then the tools and Fit/Back (V4, V5).

## 2. The Results rail (R14)

### Today's readouts (inventory, nothing may be lost)

- `ResultTiles.tsx` (`inl-summary`, groups `inl-summary-pair`/`inl-summary-log` with `data-name`, rows `data-k`):
  `lsb`, `zero`, `offset`, `gain` (both with `data-assumed`), `dnl`, `inl` (with `data-value`, bars), `rms`,
  `resolution` (`data-noise-free`), `limits` (`data-state`, `data-fails`, `data-inl-fails`, `data-dnl-fails`), `mono`
  (`data-state`), `runs`, `readings`, `levels`, `cm`, `pick`; group head: pair names, matched/pooled, chip
  `inl-summary-chip`, drift `inl-summary-drift`; notes `inl.sum.shows95|showsU`, busy `inl-summary-busy`, error
  `inl-error`.
- `AdcBox.tsx` / `adcView.ts` `adcTiles` (`inl-adc-tiles`): `input`, `max-dnl`, `max-inl`, `missing`, `amplitude`,
  `offset`, `range`, `steps`, `lsb`, `overdrive`, `rms`, `beta`, `samples`; notes `inl-adc-notes`, `inl-adc-note`,
  errors `inl-adc-error`, readout keys `inl.adc.read.*` (the chart hover).
- `HintList.tsx` (`inl-hints` in the dock's Notes tab): per source "What stands out" with `inl-hint-link`, none text.

### Rows per source (D32)

Each source is a group with today's test ids and `data-k` rows; the **shown** source's group is open, the others are
folded to one line ("A · max |INL| 0.41 · max |DNL| 0.22 LSB") whose click switches the source. Order in a group:

| Source | Common (always shown, in this order) | Folded ("More figures ▸", open state kept) |
|---|---|---|
| Pair A − B, or one DAC log | verdict `limits` (only when limits are typed); max \|INL\| `inl`; max \|DNL\| `dnl`; missing codes `missing` (new); monotonic `mono`; offset error `offset`; gain error `gain`; LSB `lsb`; effective resolution `resolution` | `zero`, `rms`, `runs`, `readings`, `levels`, `cm` (pair), the bar meaning (95 % or u) |
| ADC log | max \|DNL\| `max-dnl`; max \|INL\| `max-inl`; missing `missing`; LSB `lsb` (stepped) or amplitude `amplitude` (sine) or range `range` (ramp); offset `offset` (sine); RMS DNL `rms`; input `input` | `overdrive`, `steps`, `beta`, `samples`, `range` where not common; the ADC notes |

- **Missing codes** for a DAC source is new as a row: from the table's steps that span missing codes
  (`linearityTypes.ts`: the step's code difference and whether codes inside it are missing) plus the levels stage's
  `missing` reports (`levelTypes.ts` `MissingCodes`: `gap`, `not-measured`); "none" otherwise. A pure function in
  `components/Inl/resultsRail.ts` with unit tests.
- **Selected code** (`pick`) is a block under the common rows when a code is picked (level, INL, DNL into it), not a
  tile among the others.
- **Each row links** three ways: the value is a button that opens its chart and picks its code (max |INL| → INL at
  its code; max |DNL| → DNL at the step's upper code; missing → DNL at the first; monotonic → DNL at the first
  non-monotonic code; offset, gain, LSB → Transfer; resolution → Noise; rms → Histogram; runs → Runs; cm → Pair;
  verdict → INL or DNL at the first failing code with its limit guide on), through `chartLink.ts`'s
  `onChartRequest`; the label is a `TermLink`; an "i" button opens the Theory panel at `tileTopic(k, assumed)` /
  `adcTileTopic(k)`.
- **What stands out** (the hints, `inl-hints`, `inl-hint-link`) moves from the dock's Notes into the rail under the
  common rows: the shown source's first three, "All (n)" unfolds the rest in place. **Warnings** stay where they lead
  from: the status line's chips (`inl-warn`) and the dock's Notes; the rail's head shows a count chip ("2 warnings")
  that opens Notes. Nothing is shown twice.
- The rail's group is dimmed with "Updating…" while busy (today's `data-busy`, `inl-summary-busy`).

## 3. Theory as a panel (R13; D33)

As the FFT's U1c-3b: `TheoryPanel` (frame in the main chunk; the content, `Theory.tsx` with `theoryTopics.ts` and
KaTeX, lazily loaded so B-JS holds) is a non-modal `role=dialog` drawn in the stage row **over the Results rail**, at
least 480 px wide (it covers part of the stage), with **Full width** (covers the row) and ×; on a phone it covers the
screen. It opens from the title bar's Theory button (`inl-theory-open`), each FoM's "i", every `TermLink`
(`inl-theory-link`, now opening the panel at its topic instead of a jump down the page) and a `#inl-theory-<topic>`
hash on load. Escape or × closes it and gives the focus back. The `<details>` under the tool in
`pages/inl-dnl/main.tsx` is removed; `getStaticProps` still loads the bib. Ids inside stay (`inl-theory`,
`inl-theory-<topic>`, `inl-theory-refs`, `inl-theory-eq`).

## 4. The differential sweep (R15; D34)

**What the engine has.** `pairs.ts` `analysePair` pairs readings **per visit** (`PairedVisit`: P's index range
`pFrom..pTo`, the median index lag, clipping beyond `clipSigma`, and only the means: `diff`, `cm`, σ, SE); between
visits nothing is paired, and no reading-by-reading series is kept. `overview.ts` `overviewLane(view, clock, from,
to, width)` reduces any `LogView` to min/max columns with the plotter's pyramid (NaN-safe: `rangeMinMax` takes finite
values only) or to the points themselves when few.

**What is missing.** A reading-by-reading A − B (and (A + B)/2) series over the whole time, transitions included.

**Proposal.** `lib/inl/pairSweep.ts` (engine, framework-free): `pairSweepViews(p: LogView, n: LogView, clock:
LogClock, within: number)` → two `LogView`s, `pair:diff` and `pair:cm`, on P's times (P's `tMs` array shared, not
copied): one merge pass over P's times and N's corrected times (`correctedTimes`), each P reading paired with N's
nearest reading when `|Δt| ≤ pairWithin × max(intervalMs)` (the pairs stage's own rule), else NaN; flags are the union
of the two readings' flags; `partStarts` are P's. No clipping (it is the raw signal; the pair's analysis keeps its
own). The core builds them when an overview asks for them and keeps them while the pair's P, N, clock and
`pairWithin` are unchanged; `cm` only when its trace is shown. They are served through the **existing overview
request** as lanes `{ log: 'pair:diff', clock: <P's lane clock> }`, so pan, zoom, the run bands (P's runs), the range
drag and the exclusions work on it unchanged (the range is on the reference clock, which P's lane uses).

**Cost at 10 M readings per side.** One pass, O(nP + nN): about 50–100 ms in V8 (estimate; V2a measures it, budget
**B-SWEEP ≤ 300 ms** at 10 M for the first build); memory 80 MB for `diff` values + its pyramid (about 30 % more) +
10 MB flags; `cm` the same again only when shown. At the owner's 141 k readings it is under 5 ms.

**Where.** `lib/inl/worker/core.ts` is at the 40 kB budget (39.9 kB): V2a moves the overview serving (its lane
lookup, the sweep cache) into `lib/inl/worker/coreOverview.ts` first, then adds the `pair:*` ids there. Protocol
unchanged (the lane id is a string; the core rejects unknown ids as today).

**The check (V2a/V2b).** For every paired visit with `clipped = 0`, the mean of `pair:diff` over P's `pFrom..pTo`
equals `PairedVisit.diff` within 10⁻¹² relative; with clipping, within its `diffSe`; the page's drawn diff lane at a
zoom where it draws points equals the core's values (harness reads `inl-overview` data attributes). Also opens BL285
(Allan of the differential from paired readings).

## 5. Charts as figures (R16; D35)

### Chart kinds today (`lib/inl/chart/`, each returns a `DisplayList` drawn by the plotter's canvas writer and written
by `export/figures.ts` as PNG, SVG or PDF)

| Kind (tab) | Module | Content | In the plotter's `SceneFigure`? |
|---|---|---|---|
| sweep (overview) | `overview.ts` | lanes of min/max envelopes or points per log, run and step bands, flagged marks, exclusions, used range | Scene reduces `ResolvedTrace`s itself from page-side data; INL's reduction is the worker's: does not fit |
| transfer | `results.ts` | levels as points, the line, a residual panel below | series + subplot: yes; error bars: no |
| inl | `results.ts` | INL pieces broken at missing codes, ± bar band, limit guides, carry marks, polynomial overlays, pick/hover | lines yes; band as `SceneFill` needs a peer trace; carry marks as markers |
| dnl | `results.ts` | bars per code with error bars, limits, major carries | **no** (no per-code bars, no error bars) |
| hist | `results.ts` | DNL histogram bins | `SceneHistogram` bins a trace itself; prepared bins do not fit |
| runs, updown | `compare.ts` | per-run INL lines, pooled bold with bars, up/down/diff | lines yes, error bars no |
| drift | `compare.ts` | per-run points over time with bars; code × run **heat map** (`divergingColour`) | no heat map (only the spectrogram image), no bars |
| logs, pair | `compare.ts` | per-source lines in panels, P, N, diff, cm | yes, but multi-panel layouts are INL's own |
| noise | `noise.ts` | σ per code per source | yes |
| bits | `arch.ts` | categorical bars with error bars | **no** |
| allan | `arch.ts` | log-log with error bars and slope guides | log axes yes, error bars no |
| model | `driftfit.ts` | points with bars, fitted curve, run bands | spans yes, bars no |
| aux | `driftfit.ts` | scatter of the aux value | yes |
| adc hist / trans | `adc.ts` | counts vs ideal counts per code (bars + line); transition levels with bars | **no** |
| (settling) | `settling.ts` | the Steps section's profile in the Inspector | not a stage chart; stays as it is |

### The options

- **(a) Convert every chart to the plotter's figure model** (`buildFigure`, `toDisplayList`), custom layers for the
  rest. Gains: the plotter's look, legend and annotation drawing, TikZ and matplotlib export (`scene/code.ts`). Costs:
  error bars, per-code bars, prepared histograms, heat maps and INL's worker-side reduction are missing, and phase 5
  may not change `lib/plotter/` (agreed), so most of each chart would be a custom layer and the scene would draw only
  axes and some lines; the scene's static weight is about 54–59 kB gzip (FFT notes-U2a-1) against B-JS's 120 kB, of
  which about 113 kB is used (L10: 112.8; L11–L14 added more), so it would have to load lazily and every chart's first
  draw would wait on that chunk; 14 chart kinds rewritten, their golden checks and exports redone. Two to three steps
  more than (b) and a risk to every passing check.
- **(b) Keep `lib/inl/chart/`'s display lists and add a frame contract** in `lib/inl/plot/`: each chart builder takes
  a `ChartView` (x and y domain per panel, null = fit) and a `ChartStyle` (per trace id: hidden, colour) and returns,
  with its list, its `traces` (id, label, kind line/band/bars/points/guide, default colour, panel) and its panels
  (plot rect and domains, for the pointer maths and the annotations); the plot area is clipped (`DLClip`) so a zoom
  never draws over the axes. The legend and the annotations are display items too, so the exports, which already call
  the same builders, carry zoom, hidden traces, colours, legend and annotations with no export change.

**Recommendation: (b)** (D35). It touches only INL files, keeps B-JS, keeps every chart's checks comparable (with the
default view and style the list must be **identical** to today's, which V3 checks), and costs two engine steps (V3a,
V3b). The plotter's pieces it reuses: the display-list types and writers (as today), `ColorSwatchPicker` and its
`CURATED_SWATCHES`, the `PlotAnnotation` type (type import), the wheel rules and the key letters. Lost against (a):
TikZ and matplotlib figure export of the INL charts → backlog BL414; BL413 later unifies the view maths with the FFT's.

## 6. The interaction layer and its state (R16; D36, D37)

- **View** (`lib/inl/plot/view.ts`, framework-free): per chart key `<kind>:<source>` and panel, the x and y domain
  (null = fit to data), and a history (back/forward, at most 50 views per key). Operations: zoom around a point by a
  factor per axis, pan by pixels, box zoom (a pixel rect → domains; Alt-drag zooms out), fit (both, Y only over the X
  in view), with the same maths as the plotter's `panDomainByPixels` and `zoomDomainAroundPx` (linear and log10).
  They are **not imported**: `components/Plotter/canvasPointerHelpers.ts` also imports `overlayRenderer` and
  `cursors`, which would join the page chunk; the unit tests compare the two over random domains instead.
- **Input**, as the plotter (docs/plotter/ux.md) and INL's ux.md: plain wheel does nothing over a chart and the status
  line says "Ctrl+wheel to zoom, Shift+wheel to pan" for 2 s; Ctrl+wheel zooms X, Ctrl+Shift+wheel zooms Y, Shift+wheel
  pans X, Alt+wheel pans Y; the listener is not passive and calls `preventDefault` only with a modifier. Tools in the
  strip: Select `V` (default: a click picks a code; on Sweep a drag sets the range as today), Pan `H`, Zoom box `Z`,
  Text `T`, Arrow `A`, Marker `M`; Space held pans from any tool, middle-drag pans; double-click or `R` fits; `Y` fits
  Y; `B`/`Shift+B` back/forward; `+`/`-` zoom around the centre; `F` stage fullscreen. Arrow keys keep stepping codes
  (INL's own); none of these letters is taken in today's key map (KeyMap.tsx's 24 keys). Touch: one finger is the
  tool, two fingers pan and pinch, double tap fits.
- **Legend**: drawn in the canvas (a box in the corner with least data, or where the visitor drags it), each entry a
  swatch and a name; a click on the name hides or shows the trace, a click on the swatch opens `ColorSwatchPicker` as a
  popover at the entry. The accessible form of the same is **Traces ▾** in the strip (`inl-chart-traces`: a checkbox
  and a colour button per trace). Trace ids are stable across sources (`level`, `line`, `inl`, `band`, `dnl`, `bars`,
  `run:<k>`, `pooled`, `log:<id>`, `diff`, `cm`, `p`, `n`, `limit`, `carry`, `poly:<d>`, …); guides (limits, carries,
  polynomials) are traces too, so they can be hidden from the legend as well as from Show ▾ (one state, two ways in).
- **Annotations** (V5): the plotter's `PlotAnnotation` (`lib/plotter/types.ts`: `textbox` or `arrow`, data-space `x,y`
  and `x2,y2`, text, colours, font, padding, `subplot`, `yAxis`) as the type, with `subplot` = the chart's panel; plus
  a **code marker** (`kind: 'marker'` in INL's own union) pinned to a code of a trace, its label the code and the
  trace's value there, following the data when settings change. Drawing and hit tests are INL's own in
  `lib/inl/plot/annotate.ts`: the plotter's `annotationItems` is private to `scene/displayOverlay.ts` and its
  `hitTestAnnotation` needs a `PlotLayout`; the handles (body, tip, tail) and sizes follow the plotter's. Annotations
  belong to a chart key (`<kind>:<source>`), so they stay with their data.
- **What goes where** (D37):

| State | Undo | Zoom history | Session file | Settings link | Kept settings (this browser) | Figure export | Report |
|---|---|---|---|---|---|---|---|
| View (domains) | no | yes | yes | no | no | as on screen | fitted |
| Hidden traces | yes ("Hide B") | — | yes | yes | yes, per chart kind | as on screen | as chosen |
| Colours | yes ("Colour of B") | — | yes | yes | yes, per chart kind | as on screen | as chosen |
| Legend place | yes | — | yes | no | yes | as on screen | auto |
| Annotations | yes (add, move, edit, delete) | — | yes | no | no | yes | yes, on their charts |
| Chart, tool | no | — | chart yes | chart yes | chart yes (today) | — | — |

  The session file gains a `plots` field (views, styles, annotations; old files read without it); the link gains
  hidden and colour per kind in its short form; `lib/inl/memory/prefs.ts` keeps styles beside today's view prefs.

## 7. Steps

Twelve steps; engine apart from page; each under about 150k tokens. Full "done when" in
[milestones-2.md](milestones-2.md). V1a–V1d first (the owner's main complaint), then V2, then V3–V5, then V6.

| Step | Kind | Scope | Harness areas changed |
|---|---|---|---|
| V1a | page | Regions: Logs & Setup left (Logs + Inspector), the rail with today's tiles moved as they are, the stage with the Sweep tab (the overview moved), layout v2 and modes | shell, overview, settings, tables, memory |
| V1b | page | Tab strip (primary, More ▾, Show ▾, export), the toolbar's source switch, ADC charts as tabs | results, compare, noise, arch, drift, adc, exports |
| V1c | page | The Results rail proper: common and folded rows per source, missing codes, row links, selected code, hints in the rail, warnings count | results, theory, adc, arch |
| V1d | page | Theory panel; narrow/phone headline strip and sheets; the inventory area | theory, a11y, a11y-keys, new `inventory` |
| V2a | engine | `pairSweep.ts`, `worker/coreOverview.ts` split, `pair:diff`/`pair:cm` lanes, B-SWEEP | `npm run check` (pairs, core) |
| V2b | page | Sweep tab: A − B as the main lane with a pair, P, N and CM as traces that can be shown; switch on accepting a pair | overview, shell |
| V3a | engine | `lib/inl/plot/frame.ts` and `legend.ts`; results.ts, adc.ts, arch.ts on the frame (view, style, traces, clip) | `npm test`; check goldens |
| V3b | engine | compare.ts (split first: 31 kB), noise.ts, driftfit.ts, overview.ts on the frame | `npm test`; check goldens |
| V4a | engine | `view.ts` (zoom, pan, box, fit, history), `plotState.ts` (session `plots`, link, prefs, undo labels) | `npm test`, session tests |
| V4b | page | `usePlotView` on every chart canvas, tools, keys, legend with visibility and colour, Traces ▾, exports | new `plotview`; exports, a11y-keys |
| V5a | engine | `annotate.ts` (items, hit tests, code marker), in `plots` | `npm test` |
| V5b | page | Text, Arrow and Marker tools, inline editor, drag, delete, undo, exports and report | new `annotate`; exports, report |
| V6 | check | Every area on the new layout, shots in three themes and phone, docs, status note | all |

**Test ids that move or change** (V1a–V1d update the areas that use them; a helper `chartTab(page, k)` in the harness
opens More ▾ when the tab is there):

- Move, id kept: `inl-inspector` (left column), `inl-summary`, `inl-summary-pair`, `inl-summary-log`, rows `data-k`
  (rail), `inl-hints`, `inl-hint-link` (dock Notes → rail), `inl-adc-tiles`, `inl-adc-notes` (rail), `inl-overview`,
  `inl-overview-canvas`, `inl-ov-*` (Sweep tab), `inl-chart-source` (toolbar), `inl-chart-tab-<extra>` (More ▾ items),
  `inl-chart-diff|side|half|one|change|poly|afterdrift` (Show ▾ items), `inl-adc-tab-hist|trans`, `inl-adc-chart`
  (stage tabs and canvas), `inl-theory`, `inl-theory-<topic>`, `inl-theory-link` (panel).
- Changed meaning: `inl-toggle-right` and `inl-sheet-right` (the rail, not the Inspector; areas settings and a11y
  open the Inspector with `inl-toggle-left`/`inl-sheet-left`), `inl-ov-fullscreen` (stage fullscreen).
- Gone: `inl-adc-log` (merged into the source switch), the ADC box frame `inl-adc` (its parts are tabs and rail rows;
  area adc and a11y read the tabs), the dock Notes' hint list.
- New: `inl-left`, `inl-results`, `inl-headline`, `inl-chart-tab-sweep`, `inl-chart-more`, `inl-chart-show`,
  `inl-theory-open`, `inl-theory-close`, `inl-theory-full`, `inl-sheet-theory`; V4/V5: `inl-chart-traces`,
  `inl-tool-<v|h|z|t|a|m>`, `inl-fit`, `inl-view-back`, `inl-view-fwd`, `inl-legend-*`, `inl-ann-*`.

## 8. Questions for the owner (defaults taken; D-rows say Chosen)

1. **The chart that opens.** Default: INL; accepting a pair switches once to the Sweep tab showing A − B (D30).
   Alternative: always open on Sweep.
2. **The common FoMs.** Default: limits verdict (when set), max |INL|, max |DNL|, missing codes, monotonic, offset,
   gain, LSB, effective resolution; the rest one click away (D32). Is anything missing for a first look (RMS DNL,
   common mode)?
3. **Other sources in the rail.** Default: the shown source in full, the others as one line each (max |INL|, max
   |DNL|). Alternative: the pair and both sides side by side in columns (narrow at 280 px).
4. **Trace colours.** Default: today's (each log's colour from the Logs panel, Okabe–Ito; the pair's A − B in the
   theme's ink; runs in `runColour`), changeable per trace. Alternative: A − B in the accent colour.
5. **A marker on a code** as a third annotation kind beside text and arrow (default yes, D36).
