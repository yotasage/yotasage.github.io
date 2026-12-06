# Plotter & waveform viewer: plan

| | |
|---|---|
| Page | `/plotter/main` (`pages/plotter/main.tsx`), live since 2026-11-28 |
| Branch | These docs go on `main` (tag `plotter-plan`). From S0 on, Claude Code works on `plotter` (workstation) and Gemini 4 Neon on `main` (cloud), one commit per step; see "Two runs side by side" |
| Written | 2026-12-04, from a planning chat: two outside reviews (Gemini 4 Neon, then Claude Sonnet 5.5 checking it against the code), the coordinator's own reading of the code, and the owner's goal and answers. Modelled on `docs/python/` |
| Status | Plan written and answered (Q1–Q7, 2026-12-04). S0, S1 and S2 done on `plotter` (Claude run, 2026-12-04); S1 waits only for the owner's keep-or-move of the budgets. B1, B2, B3, P1, P2, P3a, P3b1, P3b2, P3b3, P3b4, P3c1 and P3c2 done, P3c3a and P3c3b done: P3 done (the page holds no samples; B-PAN, B-PAN-W, B-HOVER, B-LONG, B-MEM and B-EXPORT pass, notes-P3c.md); P3d fixed WebKit's three FAILs (notes-P3c.md). P4a done (streaming readers in the core), P4b done (the page's load panel: progress, early overview, Cancel, import error card with fixes, precision offers; B-OPEN-CSV and B-OPEN-RAW pass, notes-P4.md): **P4 done**. **P5 done** (notes-P5.md: first load 281.6 kB gzip). **N1r done** (R&S RTB2000 files in the core and on the page, notes-N1r.md). **P5b done** (notes-P5b.md: the site's shared first load trimmed; the plotter's first load 237.9 kB gzip, 44 kB under B-JS). **U1a done** (notes-U1a.md: tokens and the split of PlotterTool.tsx, no visible change). **U1b done** (notes-U1b.md: the studio shell; canvas 46.1 % of the window at 1440×900, the 60 % with U3). **U2a done** (notes-U2.md: one contextual Inspector, the inventory all reachable). **U2b done** (notes-U2.md: one home per control, the plotter's own lists, the reload race F53). **U3a done** (notes-U3.md: one toolbar row, one icon module, the key table). **U3b done** (notes-U3.md: one status line (F24), the readout bar and dock strip gone, the 28 px minimap; the canvas 64.1 % of the window at 1440×900 (F25)). **U4 done** (notes-U4.md: U4a the tick rules, device-pixel lines, canvas fonts, the moved frame in X and Y, F52; U4b value badges on the axes, measurement chips, the minimap's scrim and handles (F20), the view animation and motion of design.md §8, the floating bar kept off the chips and minimap). **U5a done** (notes-U5.md: the phone layout). Next: U5b. |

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

| ID | Decision | Status | Why |
|---|---|---|---|
| D1 | **Feature freeze** until U6 is done; new features come in phases 6–7 | Approved | The current problems come from adding without consolidating |
| D2 | Plan, module map, harness and baseline numbers first (S0–S2), before code changes | Approved | Every other large tool has them; the plotter has none (F36) |
| D3 | **Pan and zoom are not in undo.** View changes go to the zoom history (back and forward). Undo covers edits. A drag stores the state at pointer-down and commits one entry at pointer-up. Cursor moves are not undoable | Approved | Design programs keep the view out of undo; removes most of the drag-undo bug (F2, F3) |
| D4 | Undo entries carry a label ("Move marker M1"), shown in the Undo and Redo tooltips | Approved | |
| D5 | Gain, offset, X offset and waterfall offset are applied **when drawing**, never copied into new arrays | Approved | Copies are made on every pan frame today and rebuild the pyramid each time (F6) |
| D6 | Autosave stores arrays **natively** in IndexedDB, datasets only when they change; figure and view state are saved separately as small JSON | Approved | Today every pause serialises all data on the main thread (F4) |
| D7 | **One data worker** holds the arrays, builds the pyramids, draws the base layer on an `OffscreenCanvas`, runs analysis and decoders, and saves datasets. The page keeps only metadata. Without `OffscreenCanvas`, the same renderer runs on the main thread | Approved | Smooth panning even while React re-renders |
| D8 | Evenly sampled time axes are stored as start and step | Approved | 40 MB less per 5M points; finding a time becomes arithmetic |
| D9 | **Sample precision setting**: Auto (default: 64-bit below 20M samples per channel, 32-bit above), Always 64-bit, Always 32-bit; each dataset shows its precision | Approved (Q4) | Halves memory for large files; the owner keeps control |
| D10 | Large files load as a stream, with progress, Cancel, and the overview drawn as soon as its summary is ready | Approved | A 500 MB CSV is read as one string today |
| D11 | WebGL2 only for the density ("phosphor") view and eye persistence; Canvas 2D stays for normal lines | Approved | Lines are already reduced to about the canvas width |
| D12 | Exporters, decoders, curve fitting, the formula engine and the new readers load on first use; the page's first-load JavaScript has a budget | Approved | Faster first visit |
| D13 | Performance budgets are checks in the harness and fail the step when missed | Approved | Measured, not felt |
| D14 | **The plotter has its own design language** ("studio"), with its own tokens for colour, surfaces, type, density and motion ([design.md](design.md)). It follows the site's theme choice but not Design System v2's look | Approved (Q5) | R8 |
| D15 | **Full-height studio shell** with resizable side panels and a collapsible bottom dock; **one Inspector** on the right; a single-row toolbar; one status line | Approved | Removes the duplicated panels and about 140 px of chrome (F16, F22–F25) |
| D16 | A screenshot matrix in the harness (states × 390/1024/1440 px × Light/Dark/High Contrast) | Approved | The owner looks at pictures, not code |
| D17 | Axes like measurement software: SI prefix in the axis label, short tick labels, minor ticks, no overlapping labels, pixel-aligned grid lines, timestamps when the data has them | Approved | |
| D18 | Readouts: value badges on the axes for the crosshair, a row of measurement chips along the bottom, numbers in tabular figures | Approved | |
| D19 | Short animations (about 150 ms) for view jumps and panels; none with "reduce motion" | Approved | |
| D20 | The app theme and the figure theme are separate; export style is shown as a live preview | Approved | |
| D21 | Tooltips show the shortcut ("Pan · H"); each tool has its own pointer | Approved | |
| D22 | A **start screen**: drop zone, recent files (re-opened from IndexedDB), the built-in examples as thumbnail cards, a "paste from Excel" hint | Approved | The first ten seconds decide |
| D23 | **Installable app** (manifest, service worker scoped to `/plotter/`, file handling): built later, when the owner says go (X2). Until then every step follows the install-ready rules of [architecture.md](architecture.md) §11 | Deferred (owner, 2026-12-04) | Not quick to do well: a careless service worker serves stale files after deploys |
| D24 | Good defaults: separate axes or lanes by unit, Bode layout for complex AC data, a colour-blind-safe palette, line width by point density | Approved | Presentable with zero clicks |
| D25 | Export presets for publications (IEEE single and double column, thesis page, 16:9 slide), sizes in points | Approved | A reason to choose this over matplotlib |
| D26 | **One shared figure description** that canvas, SVG, PDF and the code exporters all draw from; then full export parity, checked by a feature × format test | Approved | Patching four exporters keeps them drifting apart (F19) |
| D27 | Plotter commands join the site's command palette (`lib/ui/commandPalette.tsx`, Ctrl+K); the plotter stops claiming Ctrl+K itself | Approved | One palette per site (F21) |
| D28 | The key map of [ux.md](ux.md) §3: a key does the same thing wherever the pointer is; Shift+letter places at the pointer; Space held pans | Approved (Q6) | F29 |
| D29 | Helpful import errors: line and column, what looks wrong, a one-click fix where possible | Approved | |
| D30 | Touch: two fingers pan and zoom, one finger uses the active tool (Cursor by default), long-press for a cursor; panels as bottom sheets on phones; plot first | Approved (changed by R7: one finger no longer pans by default) | F26, R7 |
| D31 | Accessibility: visible focus, every action by keyboard, `?` for shortcuts, readouts announced to screen readers, contrast checked in all themes | Approved | |
| D32 | Aim for the qualities of large-company tools, not their look; no copying another product's visual style or branding | Approved | |
| D33 | Workspace files and every loaded file are untrusted: schema validation on load, every string escaped in every export, size caps on archives ([security.md](security.md)) | Approved | F30–F34 |
| D34 | Progressive disclosure through the site's experience modes: **Quick** shows data, plot, cursors and export; **Standard** everything; **Teaching** adds short "why" notes | Approved | |
| D35 | Compare captures: align two captures on a trigger edge or by cross-correlation and show their difference | Approved (N4) | |
| D36 | **Benchmark run by the coordinator** (Q3): the plotter's side by harness scripts; matplotlib, Python and MATLAB by scripts run on the owner's PC; Excel and LTspice's viewer by counted steps, labelled as not timed ([research.md](research.md) §6) | Approved | The owner will not run benchmarks |
| D37 | Undo feedback: **no toasts** for Undo and Redo. The status line says "Undone: Move marker M1" for 2 s and the item flashes its selection outline once | Approved (Q8; the owner dropped the toast) | Toasts on every Ctrl+Z pile up when undoing many steps |
| D38 | **Every wheel action needs a modifier** (R7): Ctrl+wheel zooms (X over the plot, that axis over an axis), Shift+wheel pans X, Alt+wheel pans Y. Plain wheel over the plot does nothing but show the hint in the status line. A touchpad pinch (sent as Ctrl+wheel) zooms | Approved (Q6) | No accidental pan or zoom |
| D39 | Test files are generated by the harness, plus real files made by LTspice, MATLAB and Python on the owner's PC when present (ngspice when installed) | Approved (Q2) | The owner has no test files |
| D40 | Fonts for the LaTeX look in exports are SIL OFL fonts (CMU Serif for Computer Modern, STIX Two for a Times look as in IEEE papers), not GUST-licensed Latin Modern | Approved (Q9) | OFL is already approved in CLAUDE.md and allows embedding in documents; see the answer on GUST in research.md §7 |
| D41 | State is kept per figure (document, view, cursors, history keyed by a figure id) from B2 on, so multi-figure tabs (N15) drop in without another rewrite | Approved | Q7: tabs will be built |
| D42 | Phases 6–7 order: data and formats, then analysis, then editing, then workspace tabs (milestones-2.md) | Proposed | Each step builds on the one before; the largest structural change comes last |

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
| P5 | Lazy loading and the first-load budget | Done (notes-P5.md: first load 403.2 → 281.6 kB gzip, B-JS ≤ 282 kB passes; the guide, examples, dialogs, Style panel, analysis panel, Data and Inspector tabs, item properties, load panel, canvas popovers, the local data core, the workspace reader and the Norwegian strings load on first use; `ui-lazy.mjs`). Next: N1r, then U1 |
| N1r | Rohde & Schwarz RTB2000 files (`.BXM`/`.BIN`, `.FXM`/`.FLT`, CSV), early (owner, 2026-12-06) | N1r-a done (notes-N1r.md: `lib/waveforms/rsRtb.ts` and `stream/rsRtb.ts`, recognition by content, `pairRtbFiles`, `companion` in `load`, the scope CSV's `C2 in V`, excerpts and generators; the 40 MB pairs open in 0.1–0.2 s); N1r-b done (the page: the file picker and drop take `.bxm .bin .fxm .flt`, pairs found among the files opened together load as one dataset, a lone header or data file gets an error card naming the file it needs with a button to pick it, EN/NB; the pairing and its words load on first use; `ui-rtb.mjs`). **Done.** Next: P5b, then U1 |
| P5b | Site-wide first-load trim: the shared code every page loads (footer page metadata and citations, site-wide translations, the PDF tool list) loaded only where and when it is needed, so the plotter has room under B-JS for U1 (coordinator, 2026-12-06: B-JS was at 282.0 of 282 kB after N1r) | Done (notes-P5b.md: translations registered by the modules that use them, `common` split into the shell's words and the dialogs' and pages' own, the footer and PageHead on the small `page-head.json` excerpt with `lib/citation.ts` on first use, the tool catalog after first paint, the file inputs out of `PdfTools/ToolPage.tsx`; first load `/` 190.4 → 168.6, `/text-case/main` 277.0 → 183.3, `/pdf/main` 237.4 → 200.3, `/plotter/main` 282.0 → 237.9 kB gzip; `scripts/harness/site/` measures it and checks every route). **Done.** Next: U1 |
| U1 | Studio shell and the plotter's own design tokens | U1a done (notes-U1a.md: the `--pl-*` tokens in `styles/PlotterTokens.module.css` on the page root, every plotter CSS colour and `--ds-*` through them, `check-tokens.mjs` in `check:repo` and the harness; `PlotterTool.tsx` 37.5 → 2.2 kB, split into `usePlotterController`, `usePlotterUi`, `usePlotterData`, `usePlotterEdits` and the regions of `PlotterRegions.tsx`, the toolbar and footer out of `PlotCanvasStage`; no visible change in the matrix; B-JS 238.9 kB). **U1b done** (notes-U1b.md: the studio shell of design.md §3 in `PlotterShell.tsx`: own title bar instead of `ToolHeader`, toolbar row, Data & Layers and Inspector with splitters kept in `ys.plotter.layout.v1`, the Analysis dock, the status line, breakpoints and fullscreen; canvas at 1440×900 46.1 % of the window (was 28.6 %), the 60 % waits for U3's rows, F25 moved to U3; B-JS 240.1 kB). U1 done. Next: U2 |
| U2 | One Inspector | **Done.** **U2a done** (notes-U2.md: the inventory of every setting, all 73 still reachable; one contextual Inspector in the right region, `Inspector.tsx` and `inspector/`: header with the selection and its colour dot, sections Appearance, Data / Transform, Axes, Mode, Advanced collapsible and kept in `ys.plotter.inspector.v1`, label-left fields, several items with "Mixed", the Figure through one `StyleAndAxesPanel` with nothing selected, Quick mode shows Appearance and Axes; the left Inspector tab, `RightInspectorPanel`, `ItemProperties`, `SpanInspector` and 60 strings deleted; F22 fixed for the Inspectors; `ui-inspector.mjs`; B-JS 240.3 kB)). **U2b done** (notes-U2.md "U2b": the floating bar keeps a swatch that opens the Inspector, duplicate and delete; the footer's annotation and limits bars, the dock's second Style panel (F16) and the rail's snap switch deleted; the Figure in field rows (`inspector/FigureParts.tsx`, `FigureMode.tsx`), mode settings only in their mode; `PlSelect` for every list in the panels (F27); scrub glyph on hover or focus (F28); the reload race fixed (F53); one-home check `ui-onehome.mjs`; all 73 settings reachable; B-JS 236.7 kB). Done; next: U3 |
| U3 | Toolbar, removing duplicates, status line, one icon set | **Done.** **U3b done** (notes-U3.md: one 24 px status line with the tool hint from the key table, the A/B readout and deltas, points and saved state (F24 closed); the readout bar removed, Send to FFT in the File menu; the 28 px minimap; the closed dock's tabs on the status line; the canvas 64.1 % of 1440×900 with the Inspector closed, 49.2 % open (F25 closed)). **U3a done** (notes-U3.md: the one toolbar row of design.md §4 with File, View, Tools, Cursors and grid, Scale and the right end, menus and the bookmarks popover, no second row at 1024, 1280 and 1440 px in English and Norwegian; the tool rail removed; one icon module (F35, F17); the key table `lib/plotter/keys.ts` that tooltips, the shortcut sheet, the palette and the key handlers read; F23 closed). Next: U4. |
| U4 | Axes, readouts, typography, motion, minimap | **U4a done** (notes-U4.md: tick rules in `ticks.ts` (SI prefix in the axis label, fewest exact decimals, minor ticks, no overlapping labels at 200–2000 px, log decades with labelled minors, timestamps with the date on the first tick and at day changes, ready for readers that keep the time origin), grid and axis lines on device pixels at DPR 1 and 2, readouts on the canvas in JetBrains Mono, the last frame moved for X and Y, linear and log, during gestures (`movedFrames`, used by the page), F52 fixed). **U4b done** (notes-U4.md: the crosshair's X and each trace's value as badges on the axes in the trace's colour, A and B's too, the status line keeps the deltas; measurement chips of the active trace along the plot's bottom that open the measurement in the dock; the minimap's scrim 1.99:1 in Dark (F20) and 8 px handles with a grip; fit, zoom-box release, bookmark jumps and zoom back/forward animate over 150 ms by moving frames, none with reduced motion, a gesture ends one at once; the dock over 220 ms, at most two toasts with 150 ms in and out; the floating bar inside the plot area above the chips). **Done.** Next: U5 |
| U5 | Phone layout and touch | **U5a done** (notes-U5.md: plot first, 69.1 % of the height at 390×844; top bar with a More panel; bottom sheets; 40 px targets, F26 closed). Next: U5b (touch gestures, B-PHONE) |
| U6 | Accessibility and High Contrast | Not started |
| | **Checkpoint 2: compare and decide; the owner uses it on the PC and the phone** | |
| X1 | Start screen and recent files | Not started |
| X3 | Keys, wheel, command palette, Space-pan, inline text editing | Not started |
| X4 | Import errors and smart defaults | Not started |
| E1 | Shared figure description (engine) | Not started |
| E2 | Exporters rebuilt on it; parity matrix | Not started |
| E3 | Publication presets and live export preview | Not started |
| | **Checkpoint 3: compare and decide; benchmark again** | |
| N1a–c | File formats: research; scope binaries and MATLAB v5; HDF5 (MATLAB v7.3), TDMS, Parquet | Not started |
| N2 | Sweeps and corners (BL221) | Not started |
| N3 | Linked cursors across lanes | Not started |
| N4 | Compare and align captures; cross-correlation and H(f) (BL215) | Not started |
| N5 | Several traces in Histogram and Eye (BL219) | Not started |
| N6 | Bode gain and phase margins (BL222) | Not started |
| N7 | Spectrogram and harmonic table (BL213) | Not started |
| N8 | Error bars and ±σ bands (BL214) | Not started |
| N9a–b | Density view and GPU eye persistence | Not started |
| N10 | Protocol packet table (BL216) | Not started |
| | **Checkpoint 4: compare and decide; the owner uses the analysis features** | |
| N11 | Formula editor (BL220) | Not started |
| N12 | Rich text in every label (BL218) | Not started |
| N13 | Canvas editing: draggable reference lines, marquee, group move, align (BL212, BL211) | Not started |
| N14 | Layers panel (BL217) | Not started |
| N15 | Multi-figure tabs (BL210) | Not started |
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

> Read `CLAUDE.md` and `docs/agent-workflow.md`, then `docs/plotter/plan.md` (including "Two runs side by side"), `findings.md`, `milestones.md` and the parts of `architecture.md`, `performance.md`, `design.md`, `ux.md` and `security.md` that the next step names. You are the coordinator. Work only in your run's line of history: Claude Code on the workstation works on `plotter` (create it from the tag `plotter-plan` if missing, and never pull `main` into it); the Gemini cloud session works on `main`. Claude Code: ask me any open question the next step depends on. Gemini: ask me nothing and work through every step to the end, as rule 9 of "Two runs side by side" says. Then run the next step in the status table as the milestones describe, one agent at a time, and set up the watchdog if your environment has one.

## Files of this plan

- [findings.md](findings.md): every finding from the two reviews and the coordinator, labelled, with the step that fixes it.
- [architecture.md](architecture.md): the code as it is, and the target: state model, undo, data model, data worker, storage, figure description, install-ready rules.
- [performance.md](performance.md): budgets, fixtures (generated and real), how they are measured, known hot spots.
- [design.md](design.md): the plotter's own design language: tokens, shell, one-home-per-control map, plot styling, motion, screenshot matrix.
- [ux.md](ux.md): interaction rules: tools, keys, wheel, undo, start screen, import, readouts, export, touch, accessibility.
- [security.md](security.md): trust boundaries, rules for imports, exports, storage, the worker and the service worker, and the check for each.
- [milestones.md](milestones.md) and [milestones-2.md](milestones-2.md): harness, fixtures, and every step with its "Done when".
- [research.md](research.md): the request, the two reviews in short, what was read, options considered, the benchmark, licence notes, general knowledge to confirm.
- [modules.md](modules.md) (`lib/plotter/`, `lib/waveforms/`, tests), [modules-engine.md](modules-engine.md) (`lib/plotter/data/`, `render/`, `worker/`, `storage/`) and [modules-page.md](modules-page.md) (page, components, styles, text): the module map as of 2026-12-04.
