# FFT tool: findings register, page (P1–P60)

Every problem found on the page (`pages/fft/main.tsx`, `components/Fft/`, `styles/Fft*.module.css`, the words) by the
page review of 2026-12-07 ([research.md](research.md) §3). The engine's findings are in [findings.md](findings.md).
The yardstick was the plotter's [design.md](../plotter/design.md) and [ux.md](../plotter/ux.md) and the site rules of
CLAUDE.md. A step that fixes a finding sets its status to **Fixed (step, commit)**.

**Label:** **Verified** = read in the code; **Measured** = seen or timed in headless Edge against `next dev` at 1440×900
and 390×844 (touch), with a generated 1 048 576-sample 16-bit WAV for long records (dev-server times are pessimistic;
S0 repeats them on a production build); **Suspected** = not confirmed. Screenshots were kept in the session's scratch
folder only; S2 makes the matrix in the repo's harness.

## 1. Information architecture

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P1 | The six headline numbers are shown twice: the KPI strip above the plot and the Figures of Merit table below it, with different sub-lines | Verified; **Fixed (U4b-1, D35)**: every figure has one row in the results rail (the six headline rows first, not repeated in the full list, one sub-line each), and a chip is a pointer to its row (the same value; a click opens and flashes the row); onehome's P1 rows pass | `PlotStage.tsx:205-262`; `ResultsAndChecks.tsx:126-160` | U4 |
| P2 | Coherence has four entry points that look different: the f₀ KPI badge, "Coherent setup…" by N, "Snap to integer cycles" (changes N silently) and the link to the Simulation setup calculator (`/simsetup/main`) | Verified | `PlotStage.tsx:248-258`; `SetupPanel.tsx:82-92, 127-134, 575-577` | U4 |
| P3 | The same six presets live in three places with three looks: Starter waveforms in the Data panel, the Examples workspace, "+ preset" chips in Compare | Verified; **in part (U1c-3a)**: Compare's "+ preset" chips are gone (an example opened in the Datasets section is a Compare row); **Fixed (U1c-3b)**: the Examples workspace went, so the Datasets section's list is the examples' one home (each described in its tooltip; onehome's row a plain PASS, area `theory` opens one) | `DataPanel.tsx:148-162`; `FftTool.tsx:603-622`; `CompareWorkspace.tsx:130-142` | X1, U4 |
| P4 | Export is split over three rows in three cards (figure, results, compare), with no preview, size, font or preset; "Copy settings link" and "Save setup" sit in the Results card, far from the Setup they save | Verified | `PlotStage.tsx:448-500`; `ResultsAndChecks.tsx:104-245`; `CompareWorkspace.tsx:104-126` | E1, X2 |
| P5 | Plot settings are spread: Y unit and X scale only on Spectrum, the plot theme (MPL Default/Grid/Dark) apart from the site theme, the Window tab's own controls in the same row; the visible controls change between tabs (54 → 49/46/48) | Measured | `PlotStage.tsx:286-399` | U1c, U4 |
| P6 | "Conventions & bin rules" (harmonic count, interleave, gain, power, Z ref, five switches) is hidden in a closed `<details>` at the bottom of Setup, yet changes every headline number; the codes shown instead (`snr:excl-H2..H10`, `thdn:-SNDR`, `enob:fs-corr`) are developer tokens | Verified; **Fixed in the setup (U1c-2a)**: a Conventions section, open by default, says each setting in words with it inline ("Harmonics counted: 10" with "H2 to H10 (MATLAB uses 6)", "SNR leaves out H2–H10 (IEEE 1241); off, they count as noise", …); interleave and input gain moved to Signal, two-tone to Band. The codes in Results' conditions line remain (U4, E2). **Fixed (U4b-1)**: no code is shown on the page; the Results rows' tooltips and the Theory panel say each convention in words (`lib/fft/resultsWords.ts`), the codes stay in the results exports; area `numbers` fails on any code in the text or tooltips | `SetupPanel.tsx:432-571` | U4 |
| P7 | Words drift: the legend says "Mean bin floor", the switch "Mean floor"; "Auto (rectangular)" vs "rectangular"; a Welch analysis is titled "blackman-harris (N = 1,048,576)" with no word Welch or segment length | **Fixed (U4a)**: the floor is "Mean floor" / "Snittgulv" in the switch, its line on the plot, the undo label and the Results row; every label and title names a window by `windowShortName` ("Rectangular", "4-term Blackman–Harris", "Kaiser β 17.2"); a Welch spectrum is titled "name — Welch, window, K segments of L"; area `numbers` checks it ([notes-U4a.md](notes-U4a.md)) | screenshots of the first view and the 1 M record | U4 |

## 2. The plot

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P8 | The plot cannot be zoomed or panned: the wheel scrolls the page, drag and double click do nothing, no keys. On a 1 M-sample record the 12.3 kHz tone and its harmonics sit in the left 5 % of a 0–500 kHz axis | **Fixed (U2b-1)**: Ctrl/Shift/Alt wheels, Zoom box and Pan tools, Space-drag, Fit (R, double click), Back and Forward (B, Shift+B); a plain wheel still scrolls and hints | `PlotStage.tsx:411-421` (only mousemove and leave) | U2b-1 |
| P9 | No cursors or markers of the visitor's own: no Δf/ΔdB, no marker on a chosen spur, no peak search, no band power or integrated noise between two frequencies, no noise density at a frequency; only a hover line under the plot | **Fixed (U3b, U3c)**: cursors A and B with Δf, ΔdB, band power, integrated noise, density and peak search (U3b); pinned markers (M or a hover badge's click), named and removed in the dock's Markers tab, in every figure export with A and B; measurement chips along the plot's bottom (U3c) | `PlotStage.tsx:425-438` | U3 |
| P10 | The plot takes 39 % of a 1440×900 window (canvas 938×540), capped at 540 px tall whatever the window; the matplotlib-style figure adds its own white frame and margins | Measured; **partly fixed (U1c-1)**: the cap is gone and the canvas fills the shell's stage (ResizeObserver, kept during a splitter drag): 822×732 = 46.4 % with both panels open (288 + 300 px), 79.6 % with both closed (`npm run ui` area `shell`; ≥ 60 % open is U1c-2's, notes-U1c-1.md §3); **fixed (U1c-2b)**: Data & Setup 240 px, Results a 200 px list, the toolbar one row, the plot edge to edge: 988×799 = 60.9 % with both panels open, 88.0 % closed (area `shell`'s row PASS) | `PlotStage.tsx:120` (`canvasH = max(320, min(540, w·0.62))`) | U1c-1, U1c-2 |
| P11 | The Dark site theme still draws a white plot (the plot has its own theme select); High Contrast takes the same path. S0, production build: with `site.theme` = `hc` (`lib/ui/theme.tsx`: localStorage `site.theme`, `html[data-ds-theme]`) the page is black (`rgb(0, 0, 0)`) and the plot's canvas white (255, 255, 255 at its corner and middle); nothing in `components/Fft/` reads `useTheme` | Measured (Dark, HC; S0) | `FftTool.tsx:100`; `PlotStage.tsx:132` | U2a; **fixed in U2a-3a**: the scene draws in the site theme (Light, Dark, HC by pixel in `ui` area `scene`; `today` passes), the toolbar's style "Site theme" by default with the matplotlib looks as a way back |
| P12 | Axes: the unit "(Hz)" in the label while every tick repeats "10.00 MHz"; marker labels clip at the right edge and overlap the noise; the hover readout is a text line with no badges on the axes | Measured | first view; `hoverReadout` | U2a, U3; **axes fixed in U2a-3a**: the plotter's ticks with the SI prefix in the label ("Frequency [MHz]", dBFS without a prefix; `ui` area `scene`), marker labels placed (U2a-2); the badges stay U2b/U3 |
| P13 | Hover works only with a mouse (`onMouseMove`): on a phone there is no readout, tap or pinch | Verified; pinch and two-finger pan **fixed (U2b-1)**; the tap readout **fixed (U2b-2)**: a tap shows the snapped readout and badges until a tap off the plot (`ui` area `hover`); the phone layout is U5's | `PlotStage.tsx:414-420` | U2b-2, U5 |
| P14 | Every mouse move sets React state, re-rendering the whole `PlotStage` and redrawing the canvas. S0 corrects the number: the review's 16.5 ms was the frame interval of its rAF-paced loop, not the work. On a production build with the 1 M Welch spectrum a move costs **1.2 ms** of main-thread work (CDP `TaskDuration`, 60 moves), **5.9 ms at 4× CPU** (1440×900) and **4.9 ms at 4× CPU** at 390×844, no long task, 60 frames per second kept: the stutter on slow devices is not seen. The structure (React state per move) stays U2b's to replace | Measured; slow devices Wrong (S0); **fixed (U2b-2)**: the hover is outside React (`usePlotHover.ts` writes the crosshair, the marker, the axis badges and the readout into the DOM), 40 moves make no React commit (`ui` area `hover`) | `PlotStage.tsx:106, 146-157, 414-419` | U2b |
| P15 | No legend control (fixed top right, can cover peaks), no way to hide a series, no grid switch but the theme, no typed Y limits | Verified; legend and hide **fixed (U2b-2)**: the page's legend moves by its grip (kept per tab over a reload) and each entry hides its series at its one home (notes-U2b-2.md); the grid switch and typed Y limits stay U4's | `PlotStage.tsx` toolbar | U2b, U4 |

## 3. Results

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P16 | The f₀ KPI sub-line is cut ("Non-coherent · 889…") with no tooltip of the full text | Measured; **Fixed (A4b)**: the f₀ sub-line wraps at its word breaks (`.kpiSubWrap`) and carries its full text in `title` and `aria-label` (with "Choose a coherent setup" on the button) | the 1 M record's screenshot | A4 |
| P17 | The results do not say in one place which settings produced them (estimator, segments, overlap, band and conventions are missing from the subtitle); an exported figure has no such caption | Verified; **Fixed on the page (U4b-1)**: "Measured with" under Results says the data, the estimator (single DFT with N and fs, Welch with its segments and overlap, the CZT zoom for the plot only), the window (chosen by Auto or not) with its ENBW, the band, H2–Hn in SNR and THD, ENOB's full-scale reference, the noise fill and the impedance, in English and Norwegian. The exported figure's caption is E1's (D24) | `ResultsAndChecks.tsx:108-111` | U4, E1 |
| P18 | The checks' header is "OK" / "N item(s)" in English only; checks show ids like `C-LEAK` as codes; nothing links a check to the setting that fixes it | Verified | `ResultsAndChecks.tsx:67-99` | U4 |
| P19 | Precision is fixed per metric (`940.0 mVpk`, `0.0122 %`, `1753.0000 coherent`, DC `-596.0 nV`); the harmonic and spur tables have English headers | **Fixed in its numbers (U4a)**: one formatter, `lib/fft/format.ts`, with significant figures and no padded zeros (`940 mVpk`, `1753 coherent`, `-596 nV`), dB at fixed decimals by kind, counts whole and grouped, locale-free; area `numbers` finds none of these forms in 33 states ([notes-U4a.md](notes-U4a.md)). The English table headers remain (U6) | `ResultsAndChecks.tsx:259-295` | U4, U6 |

## 4. First minute

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P20 | No start state: a 12-bit ADC example is analysed at once (good), but a visitor with a file sees someone else's data and must find the small drop zone in the sidebar; it names 5 formats while the picker takes 17 extensions | Measured | `FftTool.tsx:88-92`; `DataPanel.tsx:96-101` | X1 |
| P21 | Files open only through the sidebar's drop zone or picker: no drop anywhere on the page, no Ctrl+V or Ctrl+O; "Paste data" opens a text area | Verified | `DataPanel.tsx:78-110` | X1 |
| P22 | **Opening a file, choosing a dataset or loading a preset resets the whole setup** (window, band, conventions) to the dataset's defaults, with no notice and no undo; settings from a shared link are lost the moment the visitor opens a file | Verified; **Fixed (A4a)**: fields the visitor chose are kept when a dataset is opened, chosen or a starter is loaded; fs and N follow the data with chips and a way back (`carrySetup` in FftTool.tsx) | `FftTool.tsx:178-186, 276-282` (`activateDataset` → `setSetup(defaultSetupFor(ds))`) | A4 (D18) |
| P23 | Read errors show the raw `err.message` (English, no line or column, no fix); the paste fallback is a hard-coded English string | Verified **Fixed in part (A3)**: a failed read shows its file, line and column in English or Norwegian (`lib/ui/i18n/fftData.ts`) with the readers' fixes as buttons that read the file again; pasted text goes through the same readers and gets the same errors. X1 still does the error card's design, the raw-samples form and the 'pick the missing file' button | `FftTool.tsx:316-318, 341-343` | A3, X1 |
| P24 | Strength: the plotter handoff says what arrived, its range and any dropped datasets, and the receive wait shows name, size and progress | Verified | `FftTool.tsx:137-238, 534-546`; since U1c-1 `FftNotes.tsx` (`ReceivedStatus` on the status line, the whole text in its tooltip) | keep (**moved to the status line in U1c-1**) |

## 5. State, undo, forced modes

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P25 | Nothing survives a reload: window, plot tab, N and the opened files return to their defaults; the hash is written only by "Copy settings link" | Measured; **Fixed (U1b)**: the session (setup, signal, plot choices, datasets, workspace, open panels) is saved 500 ms after a change and restored on reload, files the page holds come back from IndexedDB, a file only the worker holds is named once as not kept; `today`'s reload row and `undo`'s reload row pass | `FftTool.tsx:404-421` | U1b, X1 |
| P26 | No undo or redo anywhere; "Snap to integer cycles", typing, a preset or a file change the analysis for good; only the Coherent setup panel has Cancel | Verified; **Fixed (U1b)**: every edit is one labelled entry (fields on commit, a slider's drag, Snap, a saved setup, a link, Coherent setup's Done; Cancel adds none), Undo and Redo buttons with the label in the tooltip, Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y | no "undo" in `components/Fft/` | U1b |
| P27 | The settings link carries the setup, Y unit, X scale and theme but not the dataset or preset, signal mode, columns, gain, offset or plot tab, so a shared link reproduces another analysis | Verified | `FftTool.tsx:404-411`; `settings.ts:43-50` | X2 |
| P28 | Long records switch to Welch on their own (with the estimator select as the way back), but the choice is undone on every dataset switch; Window "Auto" resolves silently, its result only in the option's text | Verified | `FftTool.tsx:67-84`; `SetupPanel.tsx:163-165` | X2 (D17) |

## 6. Waits and responsiveness

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P29 | **Every keystroke in a number field starts an analysis**, and exponent notation cannot be typed: "50e6" into fs leaves **506 Hz** (the "e" keystroke is not a number and is undone) | Measured; **Fixed (A4a)**: fields keep a draft and commit on Enter, Tab, blur or a step button; "50e6" gives 50 MHz with one analysis (`NumField`, `parseSiNumber`) | `SetupPanel.tsx:64-75` | A4 (D19) |
| P30 | **N cannot be retyped:** select all, type "1024", and it stays 8192, since "1", "10", "102" are below 16 and the field snaps back; Start, band and bits behave the same | Measured; **Fixed (A4a)**: N, Start, band and bits commit whole values; a value out of range says its limit and keeps the last good one | `SetupPanel.tsx:94-105` | A4 (D19) |
| P31 | The first paint runs the analysis on the page in a `useState` initialiser, then the mount effect runs it again in the worker: one 370 ms long task on arrival (dev server); on a production build (S0) 1–2 long tasks of 55–79 ms, and 68–243 ms (five tasks) at 4× CPU | Measured **Fixed (P1b)**: the example is analysed once, in the worker (`runAnalysisAsync(…, preferWorker)`), the plot and results hold their place until it arrives; B-START has no long task (notes-P1b.md) | `FftTool.tsx:113-115, 249-274` | P1 |
| P32 | Compare analyses every other dataset on the page in a `useMemo`, with that dataset's defaults instead of the visitor's setup; with long records this blocks the page with no wait shown. S0, production build, two 1 M-sample WAVs open: switching to Compare is **one long task of 182–186 ms** (784–796 ms at 4× CPU), no wait shown; a changed setting with Compare open runs it again (150 ms); it grows with the record | Verified; blocking Measured (S0) **Fixed (P1a, P1b)**: each Compare entry is its own panel in the worker (P1a), and the overlay draws each one's reduced series from the worker instead of every bin on the page (P1b); B-COMPARE passes (notes-P1b.md). The entries keep their own default setups (N2) | `FftTool.tsx:444-451` | P1, N2 |
| P33 | Strength: a 1 M-sample record opens in 0.5 s, analyses in the worker in about 150 ms, and changing the window gives no long task; the wait is shown | Measured | — | keep |

## 7. Phone, keyboard, screen readers, High Contrast, EN/NB

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P34 | At 390×844 the plot starts 2065 px down a 3867 px page, after the whole sidebar: none of the first screen is plot | Measured | — | U5 |
| P35 | The Figures of Merit table is cut off on the phone (the Value column) | Measured; **Fixed (A4b)**: below 600 px the Figures of Merit table is stacked rows (name with its i, value, note; `.metricTable`): 14 rows, none cut, no sideways scroll at 390 px | — | A4 |
| P36 | 95 of 96 visible controls on the phone are under 32 px in one dimension; the plotter's rule is 40 px | Measured | — | U5 |
| P37 | The canvas has no role, label or text alternative and cannot take focus; the readout is not a live region | Measured | `PlotStage.tsx:411` | U6 |
| P38 | The plot tabs use `role=tab` without `tabpanel`, `aria-controls` or arrow keys | Measured | `PlotStage.tsx:269-283` | U6 |
| P39 | The metric info dialog neither takes the focus nor closes on Escape, and gives no focus back; the Coherent setup panel does all three | Measured; **Fixed (A4b)**: the dialog takes the focus, keeps Tab inside, closes on Escape or the backdrop and gives the focus back to its i button, through `useDialogFocus` (shared with the Coherent setup panel); `npm run ui` today passes. U1c-3b: the dialog went; the "i" opens the Theory panel, which takes the focus at the metric's part, closes on Escape and gives the focus back to the "i" (area `theory`) | `ResultsAndChecks.tsx:314-350` vs `CoherentSetup.tsx:263-292` | A4 |
| P40 | The per-dataset compare checkbox has no accessible name | Verified | `DataPanel.tsx:186-192` | U6 |
| P41 | Much text is English only: KPI and table headers, metric names, "Band f1/f2 (Hz)", "est. bound", grid notes, "Full Nyquist", preset names, canvas legend and axis words, aria-labels, and most of the Theory prose (11 `t()` calls in the file) | Measured | `PlotStage.tsx:205, 248, 267`; `SetupPanel.tsx:52-56, 368, 392`; `ResultsAndChecks.tsx:68, 142, 240, 259-295`; `CompareWorkspace.tsx:152-160`; `TheoryWorkspace.tsx:33-64` | U6 |
| P42 | In Norwegian the "Koherent oppsett…" button runs out of the Setup card; in English it squeezes "Record length N" onto three lines | Measured; **Fixed (A4b)**: the button sits beside the N field (`NumField`'s `beside`), dropping under it when the column is narrow: "Record length N" and "Opptakslengde N" stay one line and the button stays in the card at 1440 and 390 px; since U1c-2a it sits right under N with "Snap to integer cycles" in the Record section (`NumField`'s `after`) | `SetupPanel.tsx:79-92` | A4 |
| P43 | No keys of the page's own (Ctrl+K is the site palette); the canvas cannot be focused | Measured | no keydown handler in `components/Fft/` | X2 |

## 8. Compare, Examples, Theory

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P44 | Compare overlays spectra with no hover, zoom, own Y unit or legend control, cannot remove a dataset inside the workspace, and analyses every other dataset with its own defaults, so the rows are not comparable | Verified; **in part (U1c-3a)**: the overlays are on the Analyzer's plot in its Y unit, scale and X axis (and its zoom once U2b has one), the Compare tab's table removes a dataset and shows or hides each one; still open for N2: the rows analysed with their own defaults, no hover or legend control on the overlays | `CompareWorkspace.tsx:31-197`; `FftTool.tsx:444-451` | N2 |
| P45 | Compare at 1440 px leaves half the window empty under a 480 px plot | Measured; **Fixed (U1c-3a)**: Compare is the dock's Compare tab and overlays on the Analyzer's one plot, which keeps its full stage (area `compare`: the plot fills its stage, ≥ 60 % of 1440×900 with the dock closed and the overlays on) | — | U1c |
| P46 | Examples is a gallery of the same six presets (P3) with text only, no picture of the spectrum | Measured; U1c-3b: the gallery went (the Datasets list is the examples' home); their pictures come with X1's start screen | `FftTool.tsx:603-622` | X1 |
| P47 | Theory is one long card of formulas and prose with citations, not linked from the numbers (the "i" buttons open a separate dialog) and mostly English | Verified; **in part (U1c-3b)**: Theory is a panel over the Results pane (title bar's Theory button, Full width), each metric's "i" opens it at that metric's part with its formula, convention and source, the separate dialog went; the words (U6) and links from every number (N9) are left | `TheoryPanel.tsx` | U6 (words), N9 (links) |

## 9. Code health of the page

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P48 | `FftTool.tsx` (25 kB) holds about 30 `useState`s and passes 26 props to `PlotStage`; any change re-renders the whole workbench | Verified; **Fixed (U1b)**: the document lives in the store; the plot choices are read only by `PlotSlot`/`CompareSlot` (components/Fft/slots.tsx), the panels' open state by `usePanel`, the undo labels by `UndoRedo`; FftTool reads setup, signal and datasets (the split into consumers is U1c); **Fixed (U1c-2c)**: FftTool (9.4 kB) composes the store's consumers: `useFftData` (the samples), `useFftSession` (the start), `useFftOpen`, `useFftReceive`, `useSavedSetups`, `useCoherent` with `CoherentOverlay`, and `AnalysisRunner` (the one reader of the setup and signal that starts the worker's jobs), each ≤ 7.3 kB; it reads only the datasets and the signal's kind, so a setting renders it 2 times instead of 3 (Results 2 instead of 3) | `FftTool.tsx:89-118, 560-588` | U1b |
| P49 | Files near the budget: `CoherentSetup.tsx` 23 kB, `SetupPanel.tsx` 20 kB, `PlotStage.tsx` 19 kB, `lib/ui/i18n/fft.ts` 31 kB (EN and NB in one file; will pass 40 kB once P41 is done) | Verified; **SetupPanel fixed (U1c-2a)**: split by section into `components/Fft/setup/` (largest 8.1 kB); `DataPanel.tsx` folded in; CoherentSetup remains; **PlotStage fixed (U2b-2)**: 18.6 → 10.3 kB, split into `usePlotScene`, `usePlotSize`, `usePlotHover`, `usePlotPointer`, `usePlotKeys`, `PlotLegend`, `PlotExports` and `plotStageTypes` (each ≤ 10.9 kB, `usePlotView` 16.2 → 10.9); **FftTool fixed (U1c-2c)**: 34.3 → 9.4 kB, its parts in seven files of at most 7.3 kB | `wc -c` | U1c, U2b, U6 |
| P50 | Inline styles and one-off sizes, native `<select>`s instead of shared controls | Verified; **Data & Setup fixed (U1c-2a)**: no inline style, every list the plotter's `PlSelect`, fields at `--pl-ctrl-h` on `--pl-*` tokens, each section reads the store itself instead of a prop chain; PlotStage and Compare remain | `SetupPanel.tsx:89, 130`; `PlotStage.tsx:289-320`; `CompareWorkspace.tsx:98` | U4 |
| P51 | `TheoryWorkspace` builds a new `Bibliography` on every render; `CompareWorkspace` lays the plot out again on every render; the hash is written by `replaceState` but read only on mount | Verified; the hash **Fixed (U1b)**: "Copy settings link" only copies (v2), a `#s=` link is read once on load as one undo entry and then taken off the address; the Theory and Compare re-renders remain (X2) | `TheoryWorkspace.tsx:14`; `CompareWorkspace.tsx:69-81`; `FftTool.tsx:413` | U1a, X2 |

## 10. Seen in the screenshot matrix (S2a)

Pictures in `scripts/harness/fft/out/shots/S2/` (`npm run shots`, production build, Edge 158); the name is the picture's.

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| P52 | A harmonic with next to no power is printed as a number: HD2 / HD3 "−2996.5 / −141.7 dBc" on the coherent 16-bit tone, and the ENOB deficit as "−0.00 bits"; no "below the floor" | Measured | `coherent-16-1440-light.png` | A2b, U4 |
| P53 | A record without a tone still gets tone metrics: white noise (Welch, 2^20) shows a fundamental at a noise peak (338 kHz, "f0" marker), SNDR −34.5 dB, THD 262 %, SFDR −0.63 dBc, with no "no tone found" state | Measured | `welch-1M-1440-light.png` | A2b |
| P54 | Check C10 on the non-coherent tone with Auto (Blackman-Harris) says to "use a deeper window (Blackman-Harris, Kaiser, Chebyshev)", naming the window already in use | Measured | `noncoherent-auto-1024-hc.png` | A2b, U4 |
| P55 | At 1024 px the site header cuts the title ("FFT & Spectr…") and the Theory workspace tab falls off the end of the pill row | Measured | `noncoherent-auto-1024-hc.png` | U1c |
| P56 | At 1024×768 the page is one column (under 1040 px), so the plot starts about 1300 px down, below the first screen; P34 is the same at 390 | Measured | `*-1024-*.png` (page 3010 px tall on arrival) | U1c |
| P57 | Compare draws datasets of 100 MS/s, 48 kS/s and the SPICE preset's rate on one linear 0–50 MHz axis: the 48 kHz audio spectrum is squeezed into the first pixel and cannot be seen, the SPICE one into the first 5 % | Measured | `compare-3-1440-dark.png` | N2 |
| P58 | The Window tab's Response at 390 px: the title wraps over two lines and the "−3 dB" label at the top runs into the legend | Measured | `window-response-390-light.png` | U2a |
| P59 | Metrics shown in two or three places besides P1's headline rows: the cycles in the record M (the f₀ row's coherence line, the "Cycles in record" row, the status line's summary), HD2 and HD3 (their row in the full list and the dock's Harmonics table), ENBW (the conditions line under Results at 3 decimals and the dock's Window figures at 2) | Measured (U1c-2c's inventory, area `onehome`) | `ResultsList.tsx`, `ResultsAndChecks.tsx` (conditions), `DockTables.tsx`, `WindowFigures.tsx`, `lib/fft/layout.ts` `analysisSummary` | U4 |
| P60 | Removing a dataset is in two places since U1c-3a: the Datasets list's × and the Compare dock tab's row (the step asked for both; which one is its home is U4's) | Measured (area `onehome`, XFAIL) | `setup/DatasetsSection.tsx`, `CompareDock.tsx` | U4 |

## Facts the steps need (page)

- **Workspaces:** Analyzer, Compare, Examples, Theory (`pages/fft/main.tsx:23-28`) in the site's `ToolHeader` (wide
  view, theme, EN/NB, Ctrl+K). **Analyzer:** a 330 px sidebar (Data & Signal, Analysis Setup) and a main column (KPI
  strip of 6, plot card, Diagnostics & Warnings, Figures of Merit); one column under 1040 px.
- **Plot tabs:** Spectrum, Time domain, Harmonics, Window (Shape / Response, Compare with), Integrated noise.
- **Controls:** 102 visible at 1440 px (54 in the first view), 97 at 390 px (23 in the first view). Data & Signal 14
  plus 3 per dataset; Setup 13 plus up to 5 by estimator and window, Conventions 5 fields and 5 switches; plot toolbar
  5 tabs and up to 7; export row 5; results 15 "i" buttons, 4 exports, setup name and Save, saved presets.
- **Plot share:** 39.1 % of 1440×900; 0 % of 390×844 on arrival. **Page height:** 1912 px (Analyzer), 949 (Compare,
  Examples), 1730 (Theory) at 1440; 3867 px at 390.
- **Interaction:** hover readout (mouse only); automatic markers on f₀, H2–H10 and the worst spur; no zoom, pan,
  cursors, own markers or legend control; no keys of its own; no undo.
- **What persists:** saved setups in `localStorage` `fft:presets`; `#s=` only after Copy settings link (read once on
  mount, applied to the default example); `?fs=&f0=&n=` from `/simsetup/main`; `?handoff=<id>`, IndexedDB and the
  BroadcastChannel from the plotter. Files, the active dataset, the plot tab and the toggles are lost on reload.
- **Measured on the dev server:** long tasks on arrival 61, 370, 92, 65 ms; 1 M-sample WAV opened in 0.51 s, Welch
  by default, about 150 ms in the worker, no long task on a window change; hover redraw 16.5 ms a frame.
