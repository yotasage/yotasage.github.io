# Plotter: findings register

Every problem found in the plotter by the two reviews (`.local/November_Review/`, summarised in [research.md](research.md) §3) and by the coordinator on 2026-12-04. A step that fixes a finding sets its status to **Fixed (step, commit)**; S0 turns every **Reported** row into Verified, Wrong or Changed.

**Source:** G = Gemini 4 Neon review; S = Claude Sonnet 5.5's check of G against the code; C = the coordinator (Claude Opus 5.5) in the planning chat.
**Label:** **Verified** = read in the code on 2026-12-04 at the given place; **Reported** = claimed, not checked by C; **Overstated** = true but smaller than claimed; line numbers are from commit `1fa5977`.

## Correctness

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F1 | The legend position list writes `top-right`, `top-left`, `bottom-right`, `bottom-left` and `hidden`, but `LegendPosition` is `upper-right`, `upper-left`, `lower-right`, `lower-left`, `outside-top`, `none`. The `as LegendPosition` cast hides it, so four corners and "Hidden" do nothing | G, S, C | Verified: `StyleAndAxesPanel.tsx:271-281`, `types.ts:31` | B1 |
| F2 | Undo after a drag: moves call `onUpdateFigure(patch, false)`, which overwrites `present`; pointer-up calls `onUpdateFigure({}, true)`, which pushes the already-moved state. The first Undo then changes nothing visible, the second skips past the pre-drag state, which can no longer be reached. A click without movement also adds an empty entry | G, S, C | Verified: `usePlotCanvasPointer.ts:789-791`, `PlotterTool.tsx:183-188`, `history.ts` `pushHistory` | B2 |
| F3 | Pan and zoom go into the document undo history, besides the separate zoom history | C | Verified: `PlotterTool.tsx:183-200` (`handleUpdateFigure` records limits in both) | B2 |
| F14 | The legend reads traces only from the first analog subplot; traces in lanes 2–4 are missing in stacked mode | G, S | Verified: `interaction.ts:667` | B1 |
| F15 | Histogram and Eye draw only `sub.traces[0]` | G, S | Verified: `engine.ts:336`, `engineExtras.ts:69` | B1 shows which trace is used; several traces in N5 (was BL219) |
| F17 | Reset view and Fullscreen use the same icon | G, S | Verified: `PlotStageToolbar.tsx:334`, `:375` | B1 |
| F18 | Formula chips append `+ fn(...)` at the end instead of inserting at the caret | G, S | Reported (S checked `AnalysisPanel.tsx:908`, `:926`) | B1 |
| F24 | Two stacked hint strips; the first says "Scroll to zoom", but plain scrolling over the plot does not zoom | G | Reported | B1 (text), U3 (one status line) |
| F29 | `V` and `H` place a cursor or switch tools depending on where the pointer is | G | Reported | X3 |

## Performance

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F4 | Autosave runs 800 ms after every change, view changes included. It always calls `serializeWorkspace` (`Array.from` + `JSON.stringify` of every dataset) on the main thread and stores a string in IndexedDB; small sessions (≤ 60 000 points) are serialised a second time for `localStorage`. When IndexedDB fails, a third copy goes to another `localStorage` key | G, S, C | Verified: `PlotterTool.tsx:174-181`, `workspace.ts:173`, `idbAutosave.ts:44-47` | P1 (split), P3b (worker saves data) |
| F5 | `resolvedTraces` depends on the whole `figure`, so every pan frame builds new trace objects; `activeTrace` gets a new identity, and the Analysis panel's measurements, statistics (copy and sort of all samples), fit and delay recompute per frame | S, C | Verified: `PlotterTool.tsx:274-285`; Analysis memos Reported by S | P1 |
| F6 | Any trace with gain, offset or X offset, and **every visible analog trace after the first when waterfall offset is on**, gets new `Float64Array`s on each resolve. The pyramid and bounds caches are keyed on the array, so they are rebuilt from scratch per pan frame. (S called G's claim overstated; that holds only for traces without transforms) | G, C | Verified: `layout.ts:65-92`, `pyramid.ts:21`, `layout.ts:101` | P1 (memo), P2 (draw-time transforms) |
| F7 | Zoomed auto-Y scans every visible sample per frame instead of asking the pyramid (2.5M samples at 50 % zoom of 5M) | G, S, C | Verified: `layout.ts:706-728` | P1 |
| F8 | `decimateSeries` converts its output with `Array.from`; the output is about twice the canvas width, so this costs almost nothing | G | Overstated (C): `layout.ts:372` | P2 (goes away with typed-array output) |
| F9 | Protocol decoders (with `sliceAnalogToDigital`) run inside the base paint on every redraw, uncached | G, S | Reported (S: `engineExtras.ts:432`) | P1 |
| F10 | Analysis computations run even when their tab is closed | G, S | Reported (`AnalysisPanel.tsx:183-230`) | P1 |
| F11 | Worker replies are copied, not transferred | G, S, C | Verified: `worker.ts:62`, `:71`, `:79` | P1 |
| F12 | The minimap has no `ResizeObserver` and may blur after a resize; unsorted X is not handled | G, S | Verified (no `ResizeObserver` in `OverviewMinimap.tsx`); unsorted X Reported | P1 |
| F13 | Digital lanes scan all transitions instead of the visible window; XY plots are not reduced above 100k points | G | Reported | P2 |
| F41 | Large files are read whole (`file.text()` / one `ArrayBuffer`) before parsing; no progress, no Cancel | C | Verified: `PlotterTool.tsx:326`, `workerClient.ts:66-92` | P4 |
| F42 | The page, its exporters, decoders and fit code load together | C | Reported (S0 measures the first-load size) | P5 |

## UI and UX

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F16 | `StyleAndAxesPanel` is mounted twice (right Figure tab and the bottom Figure & code tab) | G, S, C | Verified: `PlotterTool.tsx:911`, `AnalysisPanel.tsx:938` | U2 |
| F22 | Selection controls live in four places (left Inspector tab, right Inspector tab, the floating bar, the footer bar), and the two Inspectors have drifted apart (left: swatch picker, opacity, marker size, formula, text box style; right: native colour input, deskew, gain, offset, fill-between, slice to digital, peak/pit jumps) | G | Reported | U2 |
| F23 | Axis limits in four places (footer, style panel, axis popovers, toolbar); active trace, snap and Y1/Y2 each in two | G | Reported | U2, U3 |
| F25 | At 1440×900 the page is 1719 px tall; the canvas is 714×520 between sidebars of 276 and 292 px and seven bars; sidebars stop at 820 px and leave empty gutters | G | Reported | U1 |
| F26 | At 390 px the Traces panel comes before the plot and pushes it off screen | G | Reported | U5 |
| F27 | Native `<select>` and `<input type="color">` in the dark right Inspector | G | Reported | U2 |
| F28 | The scrub glyph shows in narrow or empty `SiNumberInput` fields | G | Reported | U4 |
| F20 | The minimap's unzoomed shade `rgba(15,23,42,0.22)` nearly disappears on the dark canvas | G, S | Reported (S: `PlotterStudio.module.css:263`) | U4 |
| F21 | Ctrl+K opens the plotter's own palette (with `stopPropagation`) while the site's palette also binds Ctrl+K | G, S, C | Verified: `PlotCanvasStage.tsx:380-382`, `lib/ui/commandPalette.tsx:34` | X3 |
| F35 | Two icon modules, `PlotterIcons.tsx` and `StudioIcons.tsx` | C | Verified | U3 |
| F40 | High Contrast is treated as dark for the canvas (`isSiteDark` includes `hc`); whether the plot meets the HC contrast rules is unchecked | C | Verified: `PlotterTool.tsx:111`; contrast Reported | U6 |
| F43 | The built-in examples (`PLOTTER_PRESETS`) are not offered on a start screen; an empty page shows only a drop overlay | C | Partly verified (`presets.ts:587`); empty state Reported | X1 |

## Export

| ID | Finding | Source | Label | Fix in |
|---|---|---|---|---|
| F19 | SVG, PDF and code export still use `computePolynomialRegression` (no exponential, Gaussian, damped-sine, power fits or residuals); PDF skips outside-top legends; Mini-FFT insets, fill-between, decoders, Y1/Y2 and extra cursors and eye heatmaps are missing; PDF arrows lack heads; PDF text boxes lack fill, border, padding and alignment | G, S, C | Verified: regression `exportCode.ts:293`, `exportPdf.ts:409`, `exportSvg.ts:359`; legend `exportPdf.ts:501`; the rest Reported | E1, E2 |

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
| F38 | 37 unit tests in three files (`plotter.test.ts` 10, `studio.test.ts` 13, `upgrades.test.ts` 14); nothing tests above the pure history stack, nothing runs in a browser, nothing would have caught F1 or F2 | S, C | Verified (test names listed) | S1 |
| F39 | `lib/waveforms/` is shared with the FFT tool (`components/Fft/FftTool.tsx`, `lib/waveforms/handoff.ts`); loader changes must keep it working | C | Verified | P2, P4, N1 (harness checks the FFT handoff) |
