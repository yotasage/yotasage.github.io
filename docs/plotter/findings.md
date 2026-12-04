# Plotter: findings register

Every problem found in the plotter by the two reviews (`.local/November_Review/`, summarised in [research.md](research.md) §3) and by the coordinator on 2026-12-04. A step that fixes a finding sets its status to **Fixed (step, commit)**; S0 turns every **Reported** row into Verified, Wrong or Changed.

**Source:** G = Gemini 4 Neon review; S = Claude Sonnet 5.5's check of G against the code; C = the coordinator (Claude Opus 5.5) in the planning chat.
**Label:** **Verified** = read in the code on 2026-12-04 at the given place; **Reported** = claimed, not checked by C; **Overstated** = true but smaller than claimed; line numbers are from commit `1fa5977`. **(S0)** marks labels set by S0 on the branch `plotter`, whose plotter code equals `1fa5977`; details in [notes-S0.md](notes-S0.md).

## Correctness

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F1 | The legend position list writes `top-right`, `top-left`, `bottom-right`, `bottom-left` and `hidden`, but `LegendPosition` is `upper-right`, `upper-left`, `lower-right`, `lower-left`, `outside-top`, `none`. The `as LegendPosition` cast hides it, so four corners and "Hidden" do nothing | G, S, C | Verified: `StyleAndAxesPanel.tsx:271-281`, `types.ts:31` | B1 |
| F2 | Undo after a drag: moves call `onUpdateFigure(patch, false)`, which overwrites `present`; pointer-up calls `onUpdateFigure({}, true)`, which pushes the already-moved state. The first Undo then changes nothing visible, the second skips past the pre-drag state, which can no longer be reached. A click without movement also adds an empty entry | G, S, C | Verified: `usePlotCanvasPointer.ts:789-791`, `PlotterTool.tsx:183-188`, `history.ts` `pushHistory` | B2 |
| F3 | Pan and zoom go into the document undo history, besides the separate zoom history | C | Verified: `PlotterTool.tsx:183-200` (`handleUpdateFigure` records limits in both) | B2 |
| F14 | The legend reads traces only from the first analog subplot; traces in lanes 2–4 are missing in stacked mode | G, S | Verified: `interaction.ts:667` | B1 |
| F15 | Histogram and Eye draw only `sub.traces[0]` | G, S | Verified: `engine.ts:336`, `engineExtras.ts:69` | B1 shows which trace is used; several traces in N5 (was BL219) |
| F17 | Reset view and Fullscreen use the same icon | G, S | Verified: `PlotStageToolbar.tsx:334`, `:375` | B1 |
| F18 | Formula chips append `+ fn(...)` at the end instead of inserting at the caret | G, S | Verified (S0): `AnalysisPanel.tsx:926` appends `+ fn`, `:908` appends signals with a space; the caret is never read | B1 |
| F24 | Two stacked hint strips; the first says "Scroll to zoom", but plain scrolling over the plot does not zoom | G | Verified (S0): strip `PlotCanvasStage.tsx:785-788` (text `plotterStudio.ts:14`) plus the hint line in the readout bar `PlotStageFooter.tsx:351`; a plain wheel off the axis strips returns unhandled `PlotCanvasStage.tsx:296` and scrolls the page | B1 (text), U3 (one status line) |
| F29 | `V` and `H` place a cursor or switch tools depending on where the pointer is | G | Verified (S0): `PlotCanvasStage.tsx:409-423` (cursor if `createCursorAtPointer` hits, else tool `cursors`/`pan`) | X3 |
| F44 | A CSV whose first column is a timestamp with decimal-comma milliseconds (`2026-12-04 10:00:00,040`, as Norwegian Excel writes it) is read by the automatic reader with every X value `NaN`; the import dialog suggests that column as X but does not detect it as a timestamp, and importing with the suggestion is refused ("Could not parse at least 2 valid numeric rows") | S1a | Verified (S1a): harness `gen-csv-messy` NOTE lines; `loaders.ts` `parseDelimitedText` takes column 0 as X, `csvMapper.ts` `parseTimestampSeconds` | X4 (coordinator, S1: timestamps with decimal-comma fractions are detected and read; the gen-csv-messy fixture covers it) |

## Performance

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F4 | Autosave runs 800 ms after every change, view changes included. It always calls `serializeWorkspace` (`Array.from` + `JSON.stringify` of every dataset) on the main thread and stores a string in IndexedDB; small sessions (≤ 60 000 points) are serialised a second time for `localStorage`. When IndexedDB fails, a third copy goes to another `localStorage` key | G, S, C | Verified: `PlotterTool.tsx:174-181`, `workspace.ts:173`, `idbAutosave.ts:44-47` | P1 (split), P3b (worker saves data) |
| F5 | `resolvedTraces` depends on the whole `figure`, so every pan frame builds new trace objects; `activeTrace` gets a new identity, and the Analysis panel's measurements, statistics (copy and sort of all samples), fit and delay recompute per frame | S, C | Verified: `PlotterTool.tsx:274-285`; Analysis memos Verified (S0): `AnalysisPanel.tsx:171-229`, all keyed on `activeTrace` or `analogTraces` | P1 |
| F6 | Any trace with gain, offset or X offset, and **every visible analog trace after the first when waterfall offset is on**, gets new `Float64Array`s on each resolve. The pyramid and bounds caches are keyed on the array, so they are rebuilt from scratch per pan frame. (S called G's claim overstated; that holds only for traces without transforms) | G, C | Verified: `layout.ts:65-92`, `pyramid.ts:21`, `layout.ts:101` | P1 (memo), P2 (draw-time transforms) |
| F7 | Zoomed auto-Y scans every visible sample per frame instead of asking the pyramid (2.5M samples at 50 % zoom of 5M) | G, S, C | Verified: `layout.ts:706-728` | P1 |
| F8 | `decimateSeries` converts its output with `Array.from`; the output is about twice the canvas width, so this costs almost nothing | G | Overstated (C): `layout.ts:372` | P2 (goes away with typed-array output) |
| F9 | Protocol decoders (with `sliceAnalogToDigital`) run inside the base paint on every redraw, uncached | G, S | Verified (S0): `engineExtras.ts:432` runs `runDecoder` per paint, `:391` slices analog traces, called from `engine.ts:496`; no cache | P1 |
| F10 | Analysis computations run even when their tab is closed | G, S | Verified (S0): the memos `AnalysisPanel.tsx:171-229` have no `tab` dependency and the panel is always mounted (`PlotterTool.tsx:863`); the fit (`:219`) runs even with the fit off | P1 |
| F11 | Worker replies are copied, not transferred | G, S, C | Verified: `worker.ts:62`, `:71`, `:79` | P1 |
| F12 | The minimap has no `ResizeObserver` and may blur after a resize; unsorted X is not handled | G, S | Verified (no `ResizeObserver`; draw effect deps `OverviewMinimap.tsx:104`); unsorted X Verified (S0): the range is `x[0]`..`x[n-1]` (`OverviewMinimap.tsx:39-41`) | P1 |
| F13 | Digital lanes scan all transitions instead of the visible window; XY plots are not reduced above 100k points | G | Verified (S0): digital lanes loop every transition (`engine.ts:159`, `:179`); XY draws every point at any size, never reduced (`engine.ts:388`) | P2 (coordinator, S0: P2 reduces XY plots at every size, not only above 100k points) |
| F41 | Large files are read whole (`file.text()` / one `ArrayBuffer`) before parsing; no progress, no Cancel | C | Verified: `PlotterTool.tsx:326`, `workerClient.ts:66-92` | P4 |
| F42 | The page, its exporters, decoders and fit code load together | C | Verified (S0): first load of `/plotter/main` is 1349 kB raw, 394 kB gzip in 16 scripts (home: 610 / 186); the page chunk (431 / 112) holds exporters, decoders and fits; KaTeX (258 / 75) comes from `PlotterGuide.tsx:1`; pdf-lib is already lazy (`exportPdf.ts:106`) | P5 |

## UI and UX

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F16 | `StyleAndAxesPanel` is mounted twice (right Figure tab and the bottom Figure & code tab) | G, S, C | Verified: `PlotterTool.tsx:911`, `AnalysisPanel.tsx:938` | U2 |
| F22 | Selection controls live in four places (left Inspector tab, right Inspector tab, the floating bar, the footer bar), and the two Inspectors have drifted apart (left: swatch picker, opacity, marker size, formula, text box style; right: native colour input, deskew, gain, offset, fill-between, slice to digital, peak/pit jumps) | G | Verified (S0): left Inspector `TracesAndInspectorPanel.tsx:436` (swatches, opacity `:800`, marker size `:817`, text box style `:522`), right `RightInspectorPanel.tsx` (colour `:211`, deskew `:603`, gain `:618`, fill-between `:638`, slice `:662`, jumps `:353`), `FloatingSelectionBar.tsx`, `PlotStageFooter.tsx:98` | U2 |
| F23 | Axis limits in four places (footer, style panel, axis popovers, toolbar); active trace, snap and Y1/Y2 each in two | G | Verified, toolbar part Wrong (S0): limits in the footer `PlotStageFooter.tsx:356`, style panel `StyleAndAxesPanel.tsx:164-176` and `AxisPopover.tsx`; the toolbar has only log X/Y and Reset (`PlotStageToolbar.tsx:252`, `:259`, `:332`). Active trace in three places (`PlotStageFooter.tsx:297`, `AnalysisPanel.tsx:344`, `:656`); snap in two (`PlotStageToolbar.tsx:172`, `CanvasToolRail.tsx:46`); Y1/Y2 in two (`TracesAndInspectorPanel.tsx:863`, `RightInspectorPanel.tsx:566`) | U2, U3 |
| F25 | At 1440×900 the page is 1719 px tall; the canvas is 714×520 between sidebars of 276 and 292 px and seven bars; sidebars stop at 820 px and leave empty gutters | G | Verified (S0, Edge 158): 1719 px; canvas 714×520; sidebars 276×790 and 292×820; 7 bars (toolbar 2 rows, rail, minimap, hint strip, readout, limits); notes-S0.md | U1 |
| F26 | At 390 px the Traces panel comes before the plot and pushes it off screen | G | Verified (S0): Traces panel (270 px) and a 199 px toolbar first; canvas top at 649 px, 195 of its 437 px on the first 844 px screen; notes-S0.md | U5 |
| F27 | Native `<select>` and `<input type="color">` in the dark right Inspector | G | Verified (S0): 5 `<select>` and 1 `<input type="color">` (`RightInspectorPanel.tsx:211`, `:237`); the panel follows the site theme (white in Light, `color-scheme: dark` in Dark and HC) | U2 |
| F28 | The scrub glyph shows in narrow or empty `SiNumberInput` fields | G | Verified (S0): the glyph shows whenever the field is not being edited, with no width or value test (`SiNumberInput.tsx:234-237`); 10 fields at 1440 px, 4 empty, narrowest 76 px | U4 |
| F20 | The minimap's unzoomed shade `rgba(15,23,42,0.22)` nearly disappears on the dark canvas | G, S | Verified (S0): `PlotterStudio.module.css:263`, no dark override; shaded vs unshaded 1.01:1 on the Dark and HC minimap, 1.60:1 on Light | U4 |
| F21 | Ctrl+K opens the plotter's own palette (with `stopPropagation`) while the site's palette also binds Ctrl+K | G, S, C | Verified: `PlotCanvasStage.tsx:380-382`, `lib/ui/commandPalette.tsx:34` | X3 |
| F35 | Two icon modules, `PlotterIcons.tsx` and `StudioIcons.tsx` | C | Verified | U3 |
| F40 | High Contrast is treated as dark for the canvas (`isSiteDark` includes `hc`); whether the plot meets the HC contrast rules is unchecked | C | Verified: `PlotterTool.tsx:111` (HC draws `dark-scope`, `types.ts:547`); contrast partly checked (S0): text, cursors and palette ≥ 6.7:1, spine 2.4, grid 1.2, minor grid 1.1, legend border 1.7:1; overlay, selection and HUD colours unchecked (U6) | U6 |
| F43 | The built-in examples (`PLOTTER_PRESETS`) are not offered on a start screen; an empty page shows only a drop overlay | C | Partly Wrong (S0): the page never opens empty; it loads `PLOTTER_PRESETS[0]` (`PlotterTool.tsx:113`) and the last dataset cannot be removed (`:454`); examples are in the header's Examples tab (`PlotterTool.tsx:759`); with every trace removed the plot keeps empty 0–1 axes and the old title, and the drop overlay shows only while dragging (`PlotCanvasStage.tsx:769`) | X1 (the start screen of D22 replaces opening with preset 0; the last dataset becomes removable) |

## Export

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F19 | SVG, PDF and code export still use `computePolynomialRegression` (no exponential, Gaussian, damped-sine, power fits or residuals); PDF skips outside-top legends; Mini-FFT insets, fill-between, decoders, Y1/Y2 and extra cursors and eye heatmaps are missing; PDF arrows lack heads; PDF text boxes lack fill, border, padding and alignment | G, S, C | Verified: regression `exportCode.ts:293`, `exportPdf.ts:409`, `exportSvg.ts:359`; legend `exportPdf.ts:501`; the rest Verified (S0): no mini-FFT, fill-between, decoders, Y1/Y2 or extra cursors or eye heatmap in the three exporters; PDF arrow is a bare line `exportPdf.ts:581`; PDF text box is text only `exportPdf.ts:571-577` | E1, E2 |

## Security

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F30 | A `.ysplot.json` workspace's `traces` and `figure` are used as loaded, without type checks | C | Verified: `workspace.ts:159-162` | B3 |
| F31 | The Python export writes trace colours into the script unescaped (`color="${tr.config.color}"`), and `escapePy` does not escape line breaks. A colour in a shared workspace file can put code into a script the visitor later runs | C | Verified by reading (`exportCode.ts:17-19`, `:239`, `:248`); not exploited | B3 |
| F32 | `escapeTex` leaves `\`, `~` and `^`, so a label such as `\input{...}` reaches LaTeX | C | Verified: `exportCode.ts:13-15` | B3 |
| F33 | The SVG export writes colours into `stroke="..."` unescaped in 13 places | C | Verified: `exportSvg.ts` | B3 |
| F34 | `.npz` files are unzipped with `unzipSync` without size or entry caps; a ZIP bomb exhausts the worker's memory | C | Verified: `lib/waveforms/loaders.ts:647-649` | B3 |

## Process and code health

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F36 | No plan, module map, harness or CLAUDE.md entry; commits use `feat:` instead of the repo's tagged style | C | Verified | S0–S2 (this set closes the docs part) |
| F37 | Files at or over 40 kB: `PlotterTool.tsx` 40.7 kB (over), `TracesAndInspectorPanel.tsx` 38.5, `usePlotCanvasPointer.ts` 37.6, `AnalysisPanel.tsx` 37.3, `engine.ts` 36.6, `lib/ui/i18n/plotter.ts` 35.7 | C | Verified | The U- and P-steps that touch them split them |
| F38 | 37 unit tests in three files (`plotter.test.ts` 10, `studio.test.ts` 13, `upgrades.test.ts` 14); nothing tests above the pure history stack, nothing runs in a browser, nothing would have caught F1 or F2 | S, C | Verified (test names listed). **Partly fixed (S1a):** `scripts/harness/plotter/` `npm run check` runs the readers on every fixture, history and drag properties (F2, F3 as expected failures), transforms, pyramid queries, the FFT handoff, export escaping, workspace validation and archive limits in Node; the browser part (`npm run ui`, F1, F14) is S1b | S1 |
| F39 | `lib/waveforms/` is shared with the FFT tool (`components/Fft/FftTool.tsx`, `lib/waveforms/handoff.ts`); loader changes must keep it working | C | Verified | P2, P4, N1 (harness checks the FFT handoff) |
