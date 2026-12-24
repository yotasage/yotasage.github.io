# Plotter & waveform viewer: plan

| | |
|---|---|
| Page | `/plotter/main` (`pages/plotter/main.tsx`), live since 2026-11-28 |
| Branch | These docs go on `main` (tag `plotter-plan`). From S0 on, Claude Code works on `plotter` (workstation) and Gemini 4 Neon on `main` (cloud), one commit per step; see "Two runs side by side" |
| Written | 2026-12-04, from a planning chat: two outside reviews (Gemini 4 Neon, then Claude Sonnet 5.5 checking it against the code), the coordinator's own reading of the code, and the owner's goal and answers. Modelled on `docs/python/` |
| Status | Plan written and answered (Q1–Q7, 2026-12-04). Every step's state is in "Phases and status" below; each step's details are in its `notes-<step>.md`. As of 2026-12-07: S, B, P, U, X1, X3, X4, E1, E2, O1, O4, N1r, N1b-1…3, N6, N7 and N10 done. |

**How to read this set.** What the owner asked for is a requirement (R1–R9). A decision marked **Approved** was recommended in the chat and agreed by the owner on 2026-12-04; **Proposed** waits for the owner; **Deferred** waits for the owner's go. Facts carry a label: **Verified** (read in the code on 2026-12-04, with `file:line`), **Reported** (claimed by a review, not checked by the coordinator), **General knowledge** (confirm in the named step before relying on it). [findings.md](findings.md) holds every finding with its label and the step that fixes it.

## Goal

A plotter and waveform viewer that people choose over matplotlib, MATLAB, Excel, LTspice's viewer and oscilloscope software, and that feels like a polished program from a large software company. In practice that means three things, in this order:

1. **It never stutters.** Pan, zoom and hover stay smooth on 10 million points, and no click freezes the page. Measured by budgets in [performance.md](performance.md).
2. **It is consistent.** Every control has one home, one look and one behaviour. Defined in [design.md](design.md) and [ux.md](ux.md).
3. **The first minute is good.** Opening a file is effortless, the first figure already looks finished, and exporting gives a publication-ready result.

The tool already has more features than most people use. It got there in six commits over a week without a plan, a module map or a harness, and that shows as duplicated panels, controls that drifted apart, undo bugs and main-thread stalls. This plan fixes speed, consistency and the first minute first (phases 0–5), then adds every feature the owner approved (phases 6–7).

## Owner requirements

| ID | Requirement | Planned in |
|---|---|---|
| R1 | A tool people want to use and choose over other common plotting methods | X1, X3, X4, E3, phases 6–7; benchmark in [research.md](research.md) §6 |
| R2 | Feels polished and high-end, could be mistaken for a program from a large company such as Adobe | U1–U6, design.md |
| R3 | Better performance | P1–P5 |
| R4 | Better UI and UX | U1–U6, X1–X4 |
| R5 | Act on the two reviews in `.local/November_Review/` (summarised in research.md §3 because `.local/` is not in git) | findings.md, B1–B3 and later steps |
| R6 | Document everything as recommended, split into several documents | this set |
| R7 | No accidental panning or zooming in the plot: every wheel action needs a modifier (2026-12-04, Q6) | D38, X3 |
| R8 | The plotter does not have to match the rest of the site; whatever improves the tool is done (2026-12-04, Q5) | D14, design.md |
| R9 | Every proposed feature is built, in a reasonable order (2026-12-04, Q7) | phases 6–7 |

## Ground rules (CLAUDE.md applied to this tool)

- **Static export, no server.** Everything runs in the browser.
- **Files never leave the device.** No uploads, analytics or third-party requests. The harness checks that the page makes no request outside the site.
- **Self-hosted assets only**, and a **licence check** for every new dependency (MIT/BSD/Apache-2.0/ISC fine; SIL OFL-1.1 fonts fine; see CLAUDE.md for the rest). Every new library or font goes on `/licenses`.
- **Site rules that still apply to the plotter** even with its own design (R8): `components/PageHead.tsx`, the home link, the site footer from `_app.tsx`, EN/NB text with parity (`check:repo`), the site's theme choice (Light, Dark, High Contrast) as the starting point of the plotter's theme, phone width.
- **Text in EN and NB** in `lib/ui/i18n/plotter.ts` and `plotterStudio.ts`. `plotter.ts` is 35.7 kB, so new strings go into new part files (for example `plotterShell.ts`) before it reaches 40 kB.
- **Size.** No file over 40 kB. `PlotterTool.tsx` is 40.7 kB already (F37); steps that touch a large file split it.
- **Where things go.** `lib/plotter/` (framework-free), `lib/waveforms/` (loaders, **shared with the FFT tool** `components/Fft/FftTool.tsx`), `components/Plotter/`, `styles/Plotter*.module.css`, `scripts/harness/plotter/` (own `package.json`, `playwright-core` and `tsx` as in `scripts/harness/smith/`), `docs/plotter/`.
- **Verify** with `npm run verify` and the plotter harness (`npm run check`, `npm run ui`, `npm run perf`) before a step is done.
- **Test files are made, not collected** (Q2): the owner has none. The harness generates them, and makes real ones with the tools on the owner's PC ([performance.md](performance.md) §3). Generated files are git-ignored.
- **Ports.** Dev `3020`; the harness's `next start` uses `3026` (proposed; `3021`–`3024` are taken and `3025` is proposed for the notes tool; S0 confirms).
- **Commits.** One per step on `plotter`, explicit paths, no push, one paragraph of tagged sentences (`ADDED:`, `CHANGED:`, `FIXED:`, `REMOVED:`, `UPDATED:`). The plotter's earlier `feat:` commits do not follow this; new ones do.
- **The owner does not review code or run checks.** Quality comes from the harness, the budgets and the screenshot matrix, and the coordinator runs the benchmark (Q3).

## Decisions

Every decision (D1–D42 and later), with its status and reason, is in [decisions.md](decisions.md).

## Open questions

- **Q10: install (D23).** Say go when you want X2; until then it waits.
These are for the Claude run only; the Gemini run asks nothing (rule 9 of "Two runs side by side").

## Approved installs (Q11)

The owner approved every item below on 2026-12-04 for the workstation; S0 installs only those the workstation lacks and records what it installed in `notes-S0.md` and `test-files.md`. Anything not in this list still needs the owner's approval first (CLAUDE.md). Expected to be on the workstation already (S0 checks): Python with numpy, scipy, pandas, matplotlib; MATLAB; LTspice; ngspice; Excel; a TeX distribution; Edge.

  | ID | Software | Licence | For | Needed by |
  |---|---|---|---|---|
  | I1 | ngspice (only if the workstation lacks it) | BSD-3 | real ngspice `.raw`, stepped runs | S1, N2 |
  | I2 | Python `h5py` | BSD-3 | HDF5 fixtures (MATLAB covers `.mat` v7.3) | N1a |
  | I3 | Python `pyarrow` | Apache-2.0 | Parquet fixtures and a reference reader | N1a |
  | I4 | Python `npTDMS` | LGPL-3.0 (harness only, never served) | TDMS fixtures and a reference reader | N1a |
  | I5 | Playwright's Firefox and WebKit builds (`npx playwright install firefox webkit`, into `%LOCALAPPDATA%\ms-playwright`) | Playwright Apache-2.0; the browsers under their own (Firefox MPL-2.0, WebKit LGPL/BSD); harness only | the UI checks in Firefox and in WebKit (Safari's engine, which matters for the `OffscreenCanvas` fallback) | S1, P3c |
  | I6 | npm packages in `scripts/harness/plotter/`: `playwright-core`, `tsx`, `axe-core` | Apache-2.0, MIT, MPL-2.0 | the harness itself; the accessibility scan | S1, U6 |
  | I7 | Python reference readers for oscilloscope files (for example `RigolWFM`, BSD-3; N1a names the rest) | per reader | checking the N1 readers against an independent implementation | N1a |
  | I8 | `sigrok-cli` (optional) | GPL-3.0 (harness only) | an independent reference for the UART, SPI, I2C and CAN decoders | B-steps that touch decoders, N10 |

## Owner answers (2026-12-04)

| Q | Answer |
|---|---|
| Q1 | Docs on `main` before the work starts; the work on a separate branch (`plotter`) |
| Q2 | No test files exist; the plan makes them (D39) |
| Q3 | Tools the owner has: matplotlib, Python, ngspice, LTspice, MATLAB, Excel, maybe more. The owner will not run benchmarks (D36) |
| Machine | The work runs on the owner's **workstation**, not the laptop the plan was written on. S0 lists the workstation's tools with `command -v` and known install paths only (never searching the home or OneDrive folders) and records them in `test-files.md`. For reference, the laptop had on 2026-12-04: Python 3.11 with numpy, matplotlib, scipy, pandas (no h5py, pyarrow, npTDMS); MATLAB R2025a; LTspice; TeX Live 2026; Edge and Chrome; no ngspice found |
| Q8 | No toasts on Undo and Redo (D37) |
| Q9 | CMU Serif for the LaTeX look, STIX Two for the Times look of IEEE papers (D40) |
| Q11 | All suggested installs approved (I1–I8, "Approved installs"); anything else still needs approval |
| Q12 | Gemini works on `main` (its cloud session cannot use other branches), Claude on `plotter`; `main` may later be replaced by Claude's work. Gemini may install whatever it wants in its sandbox, and must not stop to ask the owner anything: it works through to the end (rules 1 and 9 of "Two runs side by side") |
| Q4 | A setting, with the described behaviour as default (D9) |
| Q5 | The plotter need not match the site; do whatever improves it (R8, D14) |
| Q6 | Key map approved; plain wheel panning not approved, modifiers for every wheel action (R7, D38) |
| Q7 | All of N1–N4 and the backlog rows, in a reasonable order (R9, phases 6–7; the rows BL210–BL222 moved into this plan) |
| D33, D34 | Agreed |
| D23 | Wait with install; build everything ready for it; do it now only if quick and easy (it is not: D23) |
| Q13 (later on 2026-12-04) | **Do not stop at checkpoints or for small questions: finish the work.** The Claude run continues through every checkpoint without waiting; the coordinator decides small questions itself, records them, and raises only what truly needs the owner. Budgets of performance.md kept as written (B-JS target: 30 % below the 403 kB S1c baseline). LTspice install approved. Dev port stays 3000 (the Gemini cloud session uses it). sigrok-cli installed by the owner with its example data |
| RTB2004 (2026-12-06) | Support the owner's R&S RTB2004 files (header + data pairs `.BXM`/`.BIN` and `.FXM`/`.FLT`, and its CSV; captures in `E:OneDrive - NTNUMEAS`): step N1r, run after P5. Formats are recognised by content, never by a device menu (milestones-2.md N1a). Small excerpts of the captures may be committed (the repo is public, which is fine) and generators make the large files (test-files.md) |

## Phases and status

Details are in [milestones.md](milestones.md) (S, B, P) and [milestones-2.md](milestones-2.md) (U, X, E, N, R).

| Step | What | Status |
|---|---|---|
| S0 | Survey: measure the page, check every Reported finding, browser capabilities, ports (research) | Done (Claude, 2026-12-04; notes-S0.md) |
| S1 | Harness, fixtures (generated and real), `modules-harness.md`, `test-files.md`, baseline numbers | Done except the owner's budget decision (Claude, 2026-12-04; notes-S1.md) |
| S2 | Screenshot matrix and baseline benchmark | Done (Claude, 2026-12-04; notes-S2.md) |
| B1 | Small bug fixes (legend values, legend over lanes, chips at the caret, icons, hint text) | Done (F1, F14, F15, F17, F18, F24 text, F46 label, F50) |
| B2 | Undo model (D3, D4, D37, D41) | Done (B2a engine c6645f0, B2b page; F2, F3; notes-B2.md) |
| B3 | Security fixes (D33) | Done (B3a exports X1–X5, a7287f1; B3b imports I1–I5 and L2: F30, F34, F45; notes-B3.md) |
| P1 | Main-thread quick wins (memo, tab gating, decoder cache, zoomed Y by pyramid, autosave split, transfers) | Done (P1a f130620: F5, F6 per frame, F7, F9, F10; P1b: F4 split, F11, F12, selection instead of sorts; B-LONG still over on the Analysis tabs, P3b; notes-P1.md) |
| | **Checkpoint 1: the owner compares `plotter` with `main`; the owner uses the tool for a few days** (Claude run: does not wait, Q13) | |
| P2 | Data model: time axis as start and step, transforms at draw time, precision setting (engine) | Done (P2a, P2b, P2c; P2a: time axes, uniform detection with tolerance 1e-2 of a step, precision setting, `PlotDataset` conversion, reader caps as a 1.5 GiB byte budget; P2b: pyramid at the values' precision, 0.30 × values, progressive; draw-time transforms; typed drawing series; digital window search; XY reduction; P2c: the page on `PlotDataset`s with draw-time transforms and the new pyramid, the precision setting in the Data panel, native autosave; notes-P2.md) |
| P3a–c | Data worker and `OffscreenCanvas` renderer: research, engine, page | P3a done (notes-P3a.md: split, protocol, ImageBitmap frames presented by the page, fallback, worker-owned storage, risks; P3b1–P3b3 engine and P3c1–P3c3 page steps). P3a, P3b1, P3b2 done (notes-P3b.md: renderer in `lib/plotter/render/`, layout snapshot, moved-frame transform, recording context, F51; P3b2: data core, protocol with M1/M2 checks, queries, sliced analysis jobs, hosts, P2c leftovers; P3b3: storage in `lib/plotter/storage/` owned by the core, `store.save`/`store.restore`, `slice`/`series`/`fftHandoff` jobs, F39 split; P3b4: every analysis computation resumable, slices ≤ 6 ms on 10M samples, hover within 8 ms during a job). P3c1 done (notes-P3c.md: `usePlotHost`, frames from the core, layout snapshot, load and autosave through the host, shims for P3c2/P3c3). P3c2 done (analysis and matrix as sliced jobs, hover and cursor queries, moved frames; B-PAN, B-PAN-W, B-HOVER, B-LONG pass). P3c3a done (minimap as a core picture, Y-cursor defaults and edge jump, Studio searches, digital slice and formulas across datasets in the core, footer from queries and metadata; B-LONG OVER by one 190 ms page pyramid build, notes-P3c.md). P3c3b done (the page keeps dataset shells and sampleless traces; exports, the code preview, copy PNG, the data table, the FFT handoff and the workspace file through the core; the `datasetCopy` shim gone; `PLOTTER_BROWSER=webkit npm run ui`; all P3c budgets and B-MEM pass, notes-P3c.md). P3d done (WebKit's three FAILs: a marker pin takes the release point's snap, the autosave probe reads one snapshot, copy PNG's toast a SKIP in WebKit; notes-P3c.md). **P3 done.** Next: P4 |
| P4 | Streaming load with progress and Cancel | P4a done (notes-P4.md: `lib/waveforms/stream/` reads CSV/TSV, VCD, WAV, `.npy` and binary `.raw` in chunks at the chosen precision, caps as data arrives, pyramids built while reading, progress and Cancel in the core, import errors with line, column and fixes; gen-csv-100MB 0.53 s and gen-raw-50MB 58 ms in Node with tasks ≤ 10 ms). P4b done (notes-P4.md: the load panel over the plot with progress, the core's early overview and Cancel; the error card with line, column and fix buttons; the precision re-read offer and the 32-bit offer at the cap; B-OPEN-CSV first overview 51 ms / loaded 0.67 s, B-OPEN-RAW 0.2 s, B-CANCEL 1.4 MB). **P4 done.** Next: P5 |
| P5 | Lazy loading and the first-load budget | Done (notes-P5.md: first load 403.2 → 281.6 kB gzip, B-JS ≤ 282 kB passes; the guide, examples, dialogs, Style panel, analysis panel, Data and Inspector tabs, item properties, load panel, canvas popovers, the local data core, the workspace reader and the Norwegian strings load on first use; `ui-lazy.mjs`). P5c (notes-P5c.md): first load 263.1 kB |
| N1r | Rohde & Schwarz RTB2000 files (`.BXM`/`.BIN`, `.FXM`/`.FLT`, CSV), early (owner, 2026-12-06) | N1r-a done (notes-N1r.md: `lib/waveforms/rsRtb.ts` and `stream/rsRtb.ts`, recognition by content, `pairRtbFiles`, `companion` in `load`, the scope CSV's `C2 in V`, excerpts and generators; the 40 MB pairs open in 0.1–0.2 s); N1r-b done (the page: the file picker and drop take `.bxm .bin .fxm .flt`, pairs found among the files opened together load as one dataset, a lone header or data file gets an error card naming the file it needs with a button to pick it, EN/NB; the pairing and its words load on first use; `ui-rtb.mjs`). **Done.** Next: P5b, then U1 |
| P5b | Site-wide first-load trim: the shared code every page loads (footer page metadata and citations, site-wide translations, the PDF tool list) loaded only where and when it is needed, so the plotter has room under B-JS for U1 (coordinator, 2026-12-06: B-JS was at 282.0 of 282 kB after N1r) | Done (notes-P5b.md: translations registered by the modules that use them, `common` split into the shell's words and the dialogs' and pages' own, the footer and PageHead on the small `page-head.json` excerpt with `lib/citation.ts` on first use, the tool catalog after first paint, the file inputs out of `PdfTools/ToolPage.tsx`; first load `/` 190.4 → 168.6, `/text-case/main` 277.0 → 183.3, `/pdf/main` 237.4 → 200.3, `/plotter/main` 282.0 → 237.9 kB gzip; `scripts/harness/site/` measures it and checks every route). **Done.** Next: U1 |
| U1 | Studio shell and the plotter's own design tokens | U1a done (notes-U1a.md: the `--pl-*` tokens in `styles/PlotterTokens.module.css` on the page root, every plotter CSS colour and `--ds-*` through them, `check-tokens.mjs` in `check:repo` and the harness; `PlotterTool.tsx` 37.5 → 2.2 kB, split into `usePlotterController`, `usePlotterUi`, `usePlotterData`, `usePlotterEdits` and the regions of `PlotterRegions.tsx`, the toolbar and footer out of `PlotCanvasStage`; no visible change in the matrix; B-JS 238.9 kB). **U1b done** (notes-U1b.md: the studio shell of design.md §3 in `PlotterShell.tsx`: own title bar instead of `ToolHeader`, toolbar row, Data & Layers and Inspector with splitters kept in `ys.plotter.layout.v1`, the Analysis dock, the status line, breakpoints and fullscreen; canvas at 1440×900 46.1 % of the window (was 28.6 %), the 60 % waits for U3's rows, F25 moved to U3; B-JS 240.1 kB). U1 done. Next: U2 |
| U2 | One Inspector | **Done.** **U2a done** (notes-U2.md: the inventory of every setting, all 73 still reachable; one contextual Inspector in the right region, `Inspector.tsx` and `inspector/`: header with the selection and its colour dot, sections Appearance, Data / Transform, Axes, Mode, Advanced collapsible and kept in `ys.plotter.inspector.v1`, label-left fields, several items with "Mixed", the Figure through one `StyleAndAxesPanel` with nothing selected, Quick mode shows Appearance and Axes; the left Inspector tab, `RightInspectorPanel`, `ItemProperties`, `SpanInspector` and 60 strings deleted; F22 fixed for the Inspectors; `ui-inspector.mjs`; B-JS 240.3 kB)). **U2b done** (notes-U2.md "U2b": the floating bar keeps a swatch that opens the Inspector, duplicate and delete; the footer's annotation and limits bars, the dock's second Style panel (F16) and the rail's snap switch deleted; the Figure in field rows (`inspector/FigureParts.tsx`, `FigureMode.tsx`), mode settings only in their mode; `PlSelect` for every list in the panels (F27); scrub glyph on hover or focus (F28); the reload race fixed (F53); one-home check `ui-onehome.mjs`; all 73 settings reachable; B-JS 236.7 kB). Done; next: U3 |
| U3 | Toolbar, removing duplicates, status line, one icon set | **Done.** **U3b done** (notes-U3.md: one 24 px status line with the tool hint from the key table, the A/B readout and deltas, points and saved state (F24 closed); the readout bar removed, Send to FFT in the File menu; the 28 px minimap; the closed dock's tabs on the status line; the canvas 64.1 % of 1440×900 with the Inspector closed, 49.2 % open (F25 closed)). **U3a done** (notes-U3.md: the one toolbar row of design.md §4 with File, View, Tools, Cursors and grid, Scale and the right end, menus and the bookmarks popover, no second row at 1024, 1280 and 1440 px in English and Norwegian; the tool rail removed; one icon module (F35, F17); the key table `lib/plotter/keys.ts` that tooltips, the shortcut sheet, the palette and the key handlers read; F23 closed). Next: U4. |
| U4 | Axes, readouts, typography, motion, minimap | **U4a done** (notes-U4.md: tick rules in `ticks.ts` (SI prefix in the axis label, fewest exact decimals, minor ticks, no overlapping labels at 200–2000 px, log decades with labelled minors, timestamps with the date on the first tick and at day changes, ready for readers that keep the time origin), grid and axis lines on device pixels at DPR 1 and 2, readouts on the canvas in JetBrains Mono, the last frame moved for X and Y, linear and log, during gestures (`movedFrames`, used by the page), F52 fixed). **U4b done** (notes-U4.md: the crosshair's X and each trace's value as badges on the axes in the trace's colour, A and B's too, the status line keeps the deltas; measurement chips of the active trace along the plot's bottom that open the measurement in the dock; the minimap's scrim 1.99:1 in Dark (F20) and 8 px handles with a grip; fit, zoom-box release, bookmark jumps and zoom back/forward animate over 150 ms by moving frames, none with reduced motion, a gesture ends one at once; the dock over 220 ms, at most two toasts with 150 ms in and out; the floating bar inside the plot area above the chips). **Done.** Next: U5 |
| U5 | Phone layout and touch | **Done** (notes-U5.md: U5a plot first, 69.1 % of the height at 390×844; top bar with a More panel; bottom sheets; 40 px targets, F26 closed. U5b two fingers pan and pinch (axis-locked within 20°), one finger the active tool (Cursor), long press a vertical cursor, double tap Fit; B-PHONE PASS). Next: U6 |
| U6 | Accessibility and High Contrast | **Done** (U6b: `contrast.ts` and its test, worst ratios Light 3.11–3.20:1 lines and 6.32:1 text, Dark 3.78/7.02, HC 7.00/14.17; `HC_PLOT_THEME`; Okabe–Ito `DEFAULT_PALETTES` with light, dark and HC slots mapped by `traceStyle.ts`; repeated colours dashed past eight visible traces, canvas and legend; swatch names in EN and NB; axe 0 serious/critical also in 5 HC states). U6a done (notes-U6.md: visible focus on every stop and the tab order toolbar → Data & Layers → canvas → Inspector → dock → status line; dialogs keep and give back the focus; the plot is a tab stop whose Tab walks its cursors, markers, annotations and regions, Enter opens the Inspector, arrows move one pixel step (Shift ten; marker moves one undo entry per burst, cursors not undoable, D3), Left/Right and + / − pan and zoom; a text alternative with the traces and their ranges and a polite live region at most once a second; axe-core 0 serious or critical on 18 scans (F54); `ui-a11y.mjs`; B-JS 252.2 kB). Next: X1 |
| | **Checkpoint 2: compare and decide; the owner uses it on the PC and the phone** (Claude run: does not wait, Q13) | |
| X1 | Start screen and recent files | **Done** (notes-X1.md: the page opens empty on a start screen in the canvas region (Continue where you left off, drop zone with Open and Paste, recent files, the examples, formats, "Files stay on this device"), Start in the title bar; recent files in the autosave database (`recent` in `sessions`, 12 entries, 256 MiB, the dataset shared with the autosave, an envelope thumbnail made by the core, F43 closed); paste opens as a file; B-START 622 ms median (card shown 448 ms; 540 ms before, preset drawn on load); B-JS 256.0 kB). Next: X3 |
| X3 | Keys, wheel, command palette, Space-pan, inline text editing | **Done** (notes-X3.md: X3a ux.md §3's key map from the one table and one handler, the same wherever the pointer is (F29); Space-pan; the wheel of D38 (plain wheel only shows the hint); the plotter's commands in the site palette and its own palette removed (F21); B-START's slow card traced and fixed. X3b inline editing on the canvas: text boxes, arrow labels and marker labels in a field over the item (double click, double tap, Enter or F2, or at once when placed), one undo entry per edit, placing and typing one entry, a new empty text box removed with none; the field a lazy chunk, B-JS 257.9 kB). Next: X4 |
| X4 | Import errors and smart defaults | **Done** (notes-X4.md: timestamps with decimal-comma fractions read as clock time with dates on the X axis (F44); traces named by file when names clash (F49); defaults by unit (one axis, left and right, lanes), AC data as Bode lanes, digital lanes, line width by point density, labels from the channels, in `lib/plotter/defaults.ts`; the skipped-line note counts lines without a readable value too; harness check-defaults (table of 6 examples and 12 fixtures) and the import/importnb ui areas) |
| E1 | Shared figure description (engine) | **Done** (notes-E1.md, modules-scene.md: `lib/plotter/scene/` with the semantic figure (`buildFigure`: every feature once, samples by reference, text raw) and the display list (`toDisplayList`: rect, path over `Float64Array`, rounded rect, text run, markers, image, clip group); the base layer draws through it (`drawDisplayList`, state only when it changes); render/analog, digital, extras, legend removed; all 30 render fixtures paint the same (effect streams), golden rewritten; shots 100 of 117 byte-identical against the old renderer, the rest anti-aliasing, loading progress and panel state; perf unchanged within spread). Next: E2 |
| O1 | The owner's requests of 2026-12-07: Fit Y to the selected or all traces over the view or the whole X axis; sampling rate in trace info; a dataset info dialog with the file's header fields and likely instrument; RTB pairs by drag and drop with a drop zone in the missing-file card; Send to FFT that says what it sends and opens the FFT tool in a new tab or the one already open (milestones-2.md O1) | **Done** (notes-O1.md: O1a Fit Y keys Y, Shift+Y, Alt+Y, Shift+Alt+Y and rate on the Stats tab; O1b Send to FFT in a new or open tab; O1c dataset info dialog, RTB drop zone; O1d-1 every sample, optional anti-alias decimation; O1d-2 Quick (Q) and Advanced (Shift+Q) Send to FFT) O1e (item 9) done. |
| O2 | Edge and period counter; the eye's unit interval (owner, 2026-12-07; milestones-2.md O2) | O2a done (notes-O2.md: the engine, `edges` job with auto/single/Schmitt levels, eye UI helpers, mask in the measured opening; the owner's C3/C4/C3 − C4 count 400/399/400 rising as the independent count); O2b done (the Calc tab's edge counter, the Stats and A–B auto estimates, the busy note with progress and time left; core cache key fixed); O2c done (the eye's UI measured on opening, Use measured period, Align, Half period, the mismatch note, the mask in the opening, the badge clear of the legend); O2d done (data's UI is its bit time; the eye folded once after the UI is measured: 10 M-sample switch 11 s → 1.6 s); O2e done (B-MEM back to 10.49 MB; the eye folded once in ≤ 6 ms steps, shown at 1.4 s; neutral measuring note). **O2 done.** |
| O3 | Every wait shows what runs, its progress and the time left (owner, 2026-12-07; milestones-2.md O3) | **Done**: O3a done (every analysis reports its share; each result place busy with its share and time left, never older numbers; the status line names the longest-running job with "+n more" and cancel, "Cancelled" with Run again; the registry of waits and the one estimate for O3b/O3c; the Stats tab's rate and step as tiles; [notes-O3.md](notes-O3.md)); O3b done (file loads, restore, workspace file, exports: share, count, time left, cancel); O3d: the B-PHONE and B-MEM OVERs measured A/B against 199fe7c, the same on both (machine drift, no code change); O3c done (Send to FFT's preparing wait with share and Cancel in the dialog, then opening or sending until the tab acks; the FFT tool's receiving, analysis (Welch segments, FFT stages) and file-read waits with the plotter's estimate, now in lib/waits/) |
| E2 | Exporters rebuilt on it; parity matrix | **Done** (notes-E2.md: E2a SVG, E2b PDF/PNG, E2c TikZ/matplotlib, E2d parity matrix 167 full / 23 approx / 5 none, sliced jobs; F19 closed) |
| E3 | Publication presets and live export preview | **Done** (notes-E3a.md: fonts embedded; notes-E3b.md: presets, preview = PNG, bundle) |
| | **Checkpoint 3: compare and decide; benchmark again** | Benchmark done: goal met (notes-CP3.md) |
| N1a–c | File formats: research; scope binaries and MATLAB v5; HDF5 (MATLAB v7.3), TDMS, Parquet | N1a done (notes-N1a.md: signatures and test order, spec, fixtures and reference reader per format; N1b = own readers for Keysight/Rigol `.bin`, Rigol `.wfm`, Tektronix `.isf`/`.wfm`, LeCroy `.trc`, `.mat` v5, about 7 agent-steps; N1c = `h5wasm` (approved by the owner 2026-12-07 instead of `jsfive`, lazy-loaded in a worker) for HDF5 and `.mat` v7.3, own TDMS reader, `hyparquet` (MIT) for Parquet, about 4 agent-steps). N1b-1…5 done (notes-N1b.md: recognition by content with Read as raw samples; Keysight/Rigol `.bin`, every Rigol `.wfm` family, Tektronix `.wfm`/`.isf`, LeCroy `.trc`, all equal to RigolWFM). N1b-6 done (MATLAB v5 `.mat`, compressed or not: vectors, matrix columns, structs, cells, complex as real/imag; equal to scipy on 75 files; v7.3 refused until N1c). N1c-1 done (notes-N1c.md: HDF5 and `.mat` v7.3 through h5wasm served from `/h5wasm/`, mounted in the worker; equal to h5py on 11 files and to -v7 twins). N1c-2 TDMS done (own reader, DAQmx scaling, clock time; equal to npTDMS on 16 files). N1c-3 done (Parquet through hyparquet and hyparquet-compressors: every codec but LZO, timestamps as clock time; equal to pyarrow on 21 files). N1d-6 done (notes-N1d.md: the owner's HMC8012 logs and RTB2004 two-channel CSV read right, flags as digital channels). N1d-3 done (Tektronix `.r3f` and `.r3h` + `.r3a`: frames by the header's descriptor, counter gaps, IF in V; synthetic files only) |
| N2 | Sweeps and corners (BL221) | Done: N2a engine (notes-N2a.md), N2b page (notes-N2b.md) |
| N3 | Linked cursors across lanes | Done (notes-N3.md) |
| O4 | Clock time across datasets (align by timestamp), clock-time axis in every layout, day marks (owner, 2026-12-07) | **Done** (notes-O4.md: O4a the origin bug, align by clock time, Clock time / Seconds from start; O4b day marks, X limits in clock time, a layout chip and palette ways out of every automatic choice; O4c: the O3 share test counts steps, not time; B-JS 279 → 262 kB, the layout and the Norwegian wait and clock words out of the first load); N4 next |
| N4 | Compare and align captures; cross-correlation and H(f) (BL215) | Done. N4a (notes-N4.md: jobs `alignEdge`, `alignXcorr`; formulas `xcorr`, `tfmag`, `tfphase`, `tfcoh`); N4b done (the Align dialog, Reset, the difference that follows, own-X results in a lane of their own; `ui-align.mjs`); N4c done (every edge pair's median, same or opposite slope, the one-capture note; the owner's C3/C4 skew) |
| N5 | Several traces in Histogram and Eye (BL219) | N5 done (notes-N5.md: Also show / One trace; shared bins, mean and ±σ, per-trace table = computeStats; an eye lane per trace with its own UI, mask, badge; parity rows `histogramMulti`, `eyeMulti`) |
| N6 | Bode gain and phase margins (BL222) | **Done** (notes-N6.md: Measurements › Margins on Bode data: GM/PM tiles, chips and cursors at the crossovers; analytic loops within 0.003 dB and 0.002°) |
| N7 | Spectrogram and harmonic table (BL213) | Done. N7a done (engine: STFT raster, mode, exports, harmonic table); N7b done (page: the mode, its settings, busy note, hover level, the harmonic table and inset marks; B-PAN-SPEC; notes-N7.md) |
| N8 | Error bars and ±σ bands (BL214) | Not started |
| N9a–b | Density view and GPU eye persistence | Not started |
| N10 | Protocol packet table (BL216) | **Done** (notes-N10.md: the dock's Packets tab lists every enabled decoder's frames with time, protocol, address/ID, data, ASCII and flags, from the data core in pages, virtualised (100 000 frames, scroll p95 5.7 ms a frame), search and protocol filters; a row click or Enter zooms to the frame, a click on a frame on the plot selects its row; CAN frames decoded whole with CRC; harness areas packets, packetsnb, packetsbig) |
| F2 (fix) | One current trace: the Inspector, the trace list, the status line, the dock, the cursor dots and the snap name the same trace | **Done** (notes-F2.md: `lib/plotter/currentTrace.ts`, unit test, `ui-current.mjs`) |
| | **Checkpoint 4: compare and decide; the owner uses the analysis features** | |
| N11 | Formula editor (BL220) | Not started |
| N12 | Rich text in every label (BL218) | Not started |
| N13 | Canvas editing: draggable reference lines, marquee, group move, align (BL212, BL211) | Not started |
| N14 | Layers panel (BL217) | Not started |
| N15 | Multi-figure tabs (BL210) | Not started |
| F1 | Fixes: N7b's log Y left on the time plot; N5's eye lanes read on the first lane's axes, one legend | **Done** (notes-F1.md: `spectrogram.freqScale`; each lane's own X/Y for hover, cursors, Y zoom; a legend per lane; usePlotHost.ts split) |
| R1 | Release: page status note, `howto.md`, README, CLAUDE.md, final benchmark | Not started |
| X2 | Installable app | Deferred (D23, Q10) |

## Two runs side by side

The owner has two sessions build this plan from the same docs, to compare them (2026-12-04):

| Run | Where | Branch | Has |
|---|---|---|---|
| Claude Code | the owner's workstation | `plotter` | the owner's tools (LTspice, MATLAB, Python, Excel, ngspice, Edge; S0 confirms) |
| Gemini 4 Neon | a cloud session | `main` (the cloud session can only work on `main`; owner, 2026-12-04) | the repo only: no access to the owner's PCs, their tools or `.local/` |

The plan docs are committed to `main` first; both runs start from that commit (tag `plotter-plan`, so it can always be found).

Rules for both runs:

1. **Branches.** The Gemini run commits to `main`. The Claude run works only on `plotter`, branched from `plotter-plan`, and **never merges, rebases onto or pulls `main` into `plotter`** while both runs go on, because `main` then holds Gemini's work. The Claude run never pushes to `main`. The checkpoints do not merge `plotter` into `main`: the owner compares the two at each checkpoint, and when the comparison ends, `main` may be replaced by Claude's work if the owner prefers it (owner, 2026-12-04).
1a. **`main` is the live site.** Every push of the Gemini run to `main` deploys to https://yotasage.github.io/ through the Pages workflow, so the live plotter changes with each pushed step. Each Gemini step must leave the page working (`npm run verify` passes before every push).
2. **The required harness works without the owner's PCs.** Generated fixtures (performance.md §3, Node only) are the required set; fixtures made by LTspice, MATLAB, Python, ngspice or Excel are extras that `make-real.mjs` skips with a note where a tool is missing. A "Done when" that names an extra is met by the generated equivalent in the cloud, with the note saying so.
3. **The harness uses the browser it finds:** Edge, else Chrome, else Playwright's own Chromium (in a cloud sandbox, installing it there is allowed; on the owner's machines Playwright's browser builds are approved install I5).
4. **Installs:** on the owner's machines, only the approved list ("Approved installs") or after the owner approves (CLAUDE.md). The Gemini run may install whatever it wants inside its cloud sandbox (owner, 2026-12-04) and lists it in the step's notes. The site's `package.json` follows the usual licence rules in both runs: a dependency of the site whose licence CLAUDE.md does not already allow is not added; the Gemini run picks an allowed alternative or leaves the feature out and records why.
5. **Numbers name their machine.** Each `notes-<step>.md` starts with the run (Claude or Gemini), the machine and the browser. Budgets are judged on the machine of the run; for the comparison, the Claude run on the workstation also runs `npm run perf`, `npm run shots` and `npm run bench` on `origin/main` (Gemini's work, checked out in a separate `git worktree`, never merged), so both are measured on the same machine.
6. **The benchmark's alternatives** (MATLAB, Excel, LTspice) run only on the workstation; the cloud run records the plotter's side and matplotlib (if Python is in the sandbox) and leaves the rest to the workstation run.
7. **Agent tools differ.** Where a session cannot start sub-agents, set a watchdog or resume agents (agent-workflow.md), it runs the steps itself, one at a time, with the same research/code/check split and the same notes files.
8. **Docs that both runs change** (findings.md status, module maps, plan status) are changed by each run in its own line of history (`main` for Gemini, `plotter` for Claude); the owner's comparison reads both.
9. **The Gemini run never stops to ask the owner anything; it works through every step to the end** (owner, 2026-12-04). Where the docs say to ask the owner, wait for the owner, or have the owner try something, the Gemini run instead takes the recommended or default option written in these docs (for budgets: the values in performance.md; for checkpoints: it continues without waiting), records the choice and why in the step's `notes-<step>.md`, and goes on. Steps that are **Deferred** until the owner says go (X2, the installable app) stay unbuilt. It does not commit anything that breaks `npm run verify`; a step it cannot finish is recorded as such in the plan's status table and in `docs/backlog/plotter.md`, and the run continues with the next step.

## How a step is run

Follow [docs/agent-workflow.md](../agent-workflow.md):

- The main session is the coordinator. One step agent at a time, with the watchdog the workflow describes.
- Heavy steps split into research (`notes-<step>.md`, under 10k tokens), code (a fresh agent from the brief and the notes) and check.
- Each step stays under about 200k tokens of context. Engine steps and page steps are separate; give page steps less than seems to fit.
- A brief names the files to read **from the module map** ([modules.md](modules.md), [modules-engine.md](modules-engine.md), [modules-page.md](modules-page.md)), never "read everything". Files over 40 kB are read in parts.
- Every step updates the module map for the files it adds, splits or removes, and [findings.md](findings.md) for the findings it closes.
- Work left out of a step goes to `docs/backlog/plotter.md` with the next free `BL<n>` from [docs/BACKLOG.md](../BACKLOG.md).
- Budgets are judged with the interleaved A/B timing of agent-workflow.md ("Timing a step against the commit before it").

## Start here (prompt for a new session)

> Read `CLAUDE.md` and `docs/agent-workflow.md`, then `docs/plotter/plan.md` (including "Two runs side by side"), `decisions.md`, `findings.md`, `milestones.md` and the parts of `architecture.md`, `performance.md`, `design.md`, `ux.md` and `security.md` that the next step names. You are the coordinator. Work only in your run's line of history: Claude Code on the workstation works on `plotter` (create it from the tag `plotter-plan` if missing, and never pull `main` into it); the Gemini cloud session works on `main`. Claude Code: ask me any open question the next step depends on. Gemini: ask me nothing and work through every step to the end, as rule 9 of "Two runs side by side" says. Then run the next step in the status table as the milestones describe, one agent at a time, and set up the watchdog if your environment has one.

## Files of this plan

- [decisions.md](decisions.md): every decision with its status and reason (D1 and on).
- [findings.md](findings.md): every finding from the two reviews and the coordinator, labelled, with the step that fixes it.
- [architecture.md](architecture.md): the code as it is, and the target: state model, undo, data model, data worker, storage, figure description, install-ready rules.
- [performance.md](performance.md): budgets, fixtures (generated and real), how they are measured, known hot spots.
- [design.md](design.md): the plotter's own design language: tokens, shell, one-home-per-control map, plot styling, motion, screenshot matrix.
- [ux.md](ux.md): interaction rules: tools, keys, wheel, undo, start screen, import, readouts, export, touch, accessibility.
- [security.md](security.md): trust boundaries, rules for imports, exports, storage, the worker and the service worker, and the check for each.
- [milestones.md](milestones.md) and [milestones-2.md](milestones-2.md): harness, fixtures, and every step with its "Done when".
- [research.md](research.md): the request, the two reviews in short, what was read, options considered, the benchmark, licence notes, general knowledge to confirm.
- [modules-harness-ui.md](modules-harness-ui.md): the harness's browser checks (more in [part 2](modules-harness-ui-2.md)), perf, shots, bench.
- [modules.md](modules.md) (`lib/plotter/`, `lib/waveforms/`, tests; the exporters in [modules-export.md](modules-export.md)), [modules-engine.md](modules-engine.md) (`lib/plotter/data/`, `render/`, `worker/`, `storage/`) and [modules-page.md](modules-page.md) (page, components, styles, text): the module map as of 2026-12-04.
