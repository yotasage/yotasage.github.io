# FFT & Spectrum Analyzer: plan

| | |
|---|---|
| Page | `/fft/main` (`pages/fft/main.tsx`), live since 2026-11-27 (`f32c8c9`) |
| Branch | `fft`, made from `main` at `b2d0858`, checked out in its own folder `E:\repos\yotasage-fft` (a git worktree), so it runs beside the INL & DNL analyser's session in `E:\repos\yotasage.github.io` without sharing a working tree (Q1). The docs and the work are on `fft`; one commit per step, explicit paths, no push |
| Written | 2026-12-07 by the coordinator (Claude Code, Opus 5.5) from the owner's request "the FFT tool gets the same kind of treatment as the plotter did" (backlog BL229), two independent reviews of the code made for this plan (engine and page, [research.md](research.md) §3), and the plotter's plan as the model (`docs/plotter/`) |
| Status | Plan written and answered (Q1–Q5, 2026-12-07, "Owner answers"). Each step's state is in "Phases and status" |

**How to read this set.** What the owner asked for is a requirement (R1–R10). A decision is **Approved** (the owner
said so), **Chosen** (the coordinator chose the recommended option so the work does not stop; the owner may overrule
it) or **Proposed** (waits for the owner or for a step's research); all are in [decisions.md](decisions.md). Facts carry
a label: **Verified** (read in the code on 2026-12-07 at `b2d0858`, with `file:line`), **Measured** (run in Node, Python
or Edge on 2026-12-07 by a reviewer, with the numbers), **Suspected** (seen but not confirmed; S0 settles it),
**General knowledge** (confirm in the named step before relying on it). Every finding is in [findings.md](findings.md)
(engine, E1–E45) and [findings-page.md](findings-page.md) (page, P1–P60) with the step that fixes it.

## Goal

An FFT and spectrum analyser that an engineer chooses over a numpy/scipy script, MATLAB's `snr`/`sinad`/`pwelch`, an
oscilloscope's FFT or a vendor's ADC evaluation software, because it gives **the right number faster** and shows why.
In this order:

1. **The numbers are right.** Every figure of merit (SNR, SINAD, ENOB, SFDR, THD, noise density, IMD) agrees with an
   independent computation on signals whose answer is known, for every window and for coherent and non-coherent
   records, or the page says plainly why it cannot. Measured by the budgets in [accuracy.md](accuracy.md). Today it
   does not: a 96 dB tone reads 74.8 dB when it is 1e-4 cycles off coherent, and 35 dB with a Hann window (E10, E11).
2. **It never stutters.** Typing, changing a setting, panning and hovering stay smooth on 10 M-sample records, and a
   newer setting cancels a running analysis. Measured by [performance.md](performance.md).
3. **It is consistent.** Every control has one home, one look and one behaviour, in the plotter's studio design
   language and interaction rules, so moving between the two tools (Send to FFT) feels like one program.
   [design.md](design.md), [ux.md](ux.md).
4. **The first minute is good.** Opening a file is effortless, the first spectrum already looks finished and can be
   measured with cursors, and exporting gives a publication-ready figure and a report.

The tool has a broad feature set (13 windows, three estimators, five Y units, IMD, interleaving spurs, jitter bound,
FoMs, a coherent-setup search, a window view, a plotter handoff). It grew in about 25 commits without a plan, a harness
of its own or independent reference numbers, and that shows as wrong numbers that pass its tests (E40), a plot with no
zoom or cursors (P8, P9), number fields that cannot be typed into (P29, P30), settings lost on every file (P22) and
on every reload (P25), and code duplicated with the plotter (E44).

## Owner requirements

| ID | Requirement | Planned in |
|---|---|---|
| R1 | The same kind of treatment as the plotter: research, findings, decisions, budgets, design, UX, security, module maps, harness, benchmark, steps (owner, 2026-12-07) | this set |
| R2 | Carry over what the plotter built and taught: its plot engine and interaction rules, waits, exports, file readers, design language (BL229, owner, 2026-12-07) | D12, D15–D17, A3, U1–U3, E1 |
| R3 | RTB2000 header and data pairs open in the FFT tool (BL225) | A3 |
| R4 | Integer decimation with an anti-alias filter in the setup and the Coherent setup panel, so one FFT covers more whole periods (BL228) | N1 |
| R5 | The window view's leftovers: zoom around the tone, the Shape legend at phone width, the crowded −3 dB label (BL230) | U2, U5 (the Shape legend at phone width done in U5a) |
| R6 | Every wait shown with what runs, progress and time left (CLAUDE.md, owner 2026-12-07) | P1, every page step |
| R7 | No forced modes: anything chosen automatically (window, estimator, Welch, units) is a default with a visible way back and undo (CLAUDE.md) | D8, D17, D18, U1, U4, X2 |
| R8 | No accidental panning or zooming: every wheel action needs a modifier (the plotter's R7, carried over) | D17, U2 |
| R9 | Site rules: static export, files never leave the device, phone width, EN and NB, Light/Dark/High Contrast | every step |
| R10 | Act on both reviews of 2026-12-07 | findings.md, findings-page.md |

## Ground rules (CLAUDE.md applied to this tool)

- **Static export, no server.** Everything runs in the browser, heavy work in a Web Worker.
- **Files never leave the device.** No uploads, analytics or third-party requests; the harness checks that the page
  makes no request outside the site.
- **Self-hosted assets only**; a **licence check** for every new dependency; every new library goes on `/licenses`.
  The plan expects no new site dependency: the readers, the renderer, the PDF writer and the fonts are the plotter's.
- **Site rules:** `components/PageHead.tsx`, the home link, the site footer, the home card, the Open Graph image
  `public/og/fft.png` (remade in R1), EN/NB text with parity (`check:repo`), Light/Dark/High Contrast, phone width.
- **Text in EN and NB** in `lib/ui/i18n/fft*.ts`. `fft.ts` is 30.8 kB: new words go into new part files
  (`fftStudio.ts`, `fftMetrics.ts`, `fftTheory.ts`, …) and `fft.ts` is split in U6 before it reaches 40 kB.
- **Size.** No file over 40 kB, docs included. `engine.ts` (34.3 kB) and `analyze.ts` (32.9 kB) take no growth: a step
  that touches them splits them first (E43).
- **Where things go.** Shared DSP in `lib/dsp/` (D4; used by this tool, the plotter and the INL & DNL analyser),
  the tool's engine in `lib/fft/`, the page in `components/Fft/`, styles in `styles/Fft*.module.css`, the harness in
  `scripts/harness/fft/` (own `package.json`, `node_modules` ignored), docs in `docs/fft/`. Readers stay in
  `lib/waveforms/`; a change there runs the plotter's checks too. A change to `lib/plotter/` (shared renderer, scene,
  exports) runs the plotter's `npm run check` and the areas of its `npm run ui` that the module map names.
- **Verify** with `npm run verify` and the FFT harness (`npm run check`, `npm run ui`, `npm run perf`) before a step
  is done. The FFT scripts now in `scripts/harness/plotter/` (`ui-fft*.mjs`, the `sendfft` and `waits3` areas) move
  or are mirrored in S1; the plotter's harness keeps its own side of Send to FFT.
- **Test files are made, not collected.** Signals with a known answer are generated (accuracy.md §3); references come
  from numpy/scipy and, where present, MATLAB. The owner's RTB2004 captures in `E:\OneDrive - NTNU\MEAS\` are read in
  place by exact path, as `docs/plotter/test-files.md` says, never copied or searched; so are the owner's DAC signals in
  the same folder (Q5).
- **Ports.** Dev `3000` is the main folder's; the `fft` worktree's dev server uses **3030**. The harness's `next start` uses **3029** (3021–3026 are the other harnesses', 3028 is the INL
  & DNL analyser's; S0 confirms 3029 is free).
- **Commits.** One per step on `fft`, explicit paths, no push, one paragraph of tagged sentences (`ADDED:`,
  `CHANGED:`, `FIXED:`, `REMOVED:`, `UPDATED:`), ending with the Co-Authored-By line.
- **The owner does not review code or run checks.** Quality comes from the accuracy budgets against independent
  computations, the performance budgets and the screenshot matrix.
- **Do not stop at checkpoints or for small questions** (owner, 2026-12-04, plotter Q13): small questions are decided
  with the recommended option, recorded in decisions.md and named in the progress message.

## Owner answers (2026-12-07)

| Q | Question | Answer |
|---|---|---|
| Q1 | Order against the plotter's last steps and the INL & DNL analyser | **In parallel with the INL & DNL analyser, in a folder of its own on a branch of its own**: the git worktree `E:\repos\yotasage-fft` on `fft` (D30). This plan still runs one step agent at a time itself |
| Q2 | Harness packages `playwright-core`, `tsx`, `axe-core` in `scripts/harness/fft/` | **Yes** (D27) |
| Q3 | Studio design or Design System v2 | **The plotter's studio design** (D16); the owner wants the INL & DNL analyser to use it too, and its session was told on 2026-12-07 |
| Q4 | New features N1–N10 | **All**, in the order of milestones.md phase 6 |
| Q5 | Real captures to test with | No ADC captures; **the owner's DAC signals are in `E:\OneDrive - NTNU\MEAS`** (D31): read by exact path only, never searched or copied; S0 learns their names from that folder's `notes.txt` (read by its exact path), `docs/plotter/test-files.md` and `docs/inl-dnl/test-files.md` |

## Phases and status

Details and each step's "Done when" are in [milestones.md](milestones.md).

| Step | What | Status |
|---|---|---|
| S0 | Survey: settle every Suspected row, the module map moved to `docs/fft/modules.md`, reference tools on the workstation, baseline on a production build (research) | Done ([notes-S0.md](notes-S0.md)): E37 and P32 confirmed, P11 measured in HC, P14 wrong (1.2 ms per hover, 5.9 ms at 4× CPU); D15 needs a small seam; MATLAB has the Signal Processing Toolbox; WFMSS12–23 are the DAC sines for spectra |
| S1 | Harness `scripts/harness/fft/`, generated fixtures with known answers, Python/MATLAB references, the accuracy and performance tables with today's failures as expected failures | **S1 done** ([notes-S1a.md](notes-S1a.md), [notes-S1b.md](notes-S1b.md), [notes-S1c.md](notes-S1c.md)): `npm run check` prints the A-table, 307 rows in about 9 s, every budget with a row, PASS 181, XFAIL 95 (each naming its finding or step), FAIL 0; E10 reproduced to 0.05 dB, E11 within about 1 dB; new findings E46 (Kaiser figures) and E47 (Markdown names). S1b: `npm run ui` (next build, `next start` on 3029): areas `window` and `coherent` moved from the plotter's harness, `waits` split from its `ui-waits3.mjs`, `today` with P8, P11, P22, P25, P29, P30 and P39 as XFAIL and the plotter's Send to FFT passing; no FAIL. S1c: `npm run perf` prints every budget of performance.md §1 (median and p95 of 5 runs, about 3.5 min): PASS B-HOVER (2.2 ms), B-PHONE (hover 8–9 ms) and B-OPEN-WAV on its line (1.4–1.6 s); OVER B-SETTING (312–334 ms), B-WELCH (no time left before 1 s), B-LONG (115–139 ms), B-OPEN-CSV (a 1.7–2.2 s task), B-MEM (+171 MB), B-START (a 60 ms task), B-EXPORT (PDF task 54–63 ms); XFAIL B-TYPE, B-CANCEL, B-PAN, B-COMPARE (a 450–510 ms task) and B-JS (baseline 335.3 kB, target 251.5 kB); B-RECEIVE SKIP. Proposed moves for B-WELCH and B-EXPORT in notes-S1c §3 |
| S2 | Screenshot matrix and benchmark baseline | **S2 done** ([notes-S2a.md](notes-S2a.md), [notes-S2b.md](notes-S2b.md)): `npm run shots` (next build, `next start` on 3029, about 1 min) writes 130 pictures into `scripts/harness/fft/out/shots/S2/` with `index.html`: 13 of today's states × 390, 1024, 1440 × Light, Dark, High Contrast, and Norwegian at 1440 Light; start screen (X1), cursors (U3) and the Export dialog (E1) listed as not built; new findings P52–P58. S2b: `npm run bench` (about 3 min with the build) runs research.md §6 for the FFT tool, numpy/scipy and MATLAB, with HSDC Pro, VisualAnalog and the RTB2004 counted, every number judged against the truth: the tool is wrong on T1 (SNR −1.41 dB, SINAD −0.29 dB, ENOB −0.045 bit: E11; the figure 6.4 × 4.8 in, not 3.5 in at 8 pt), right on T2–T4; fewer actions on T1 and T2 but not on T4 (13 against the RTB2004's 8 counted); faster than the scripts on T1 and T4, not on T2 (3.65 s: a band change reruns the 10 M Welch) |
| A1 | Shared DSP core `lib/dsp/`: FFT for every length, windows equal to scipy, one window-facts module, one limits module; the plotter calls it (engine) | A1 done (A1a, A1b: [notes-A1a.md](notes-A1a.md), [notes-A1b.md](notes-A1b.md)) |
| A2a | Metric definitions and reference behaviour: IEEE 1241, MATLAB, the auto window and exclusion rules (research) | Done ([notes-A2a.md](notes-A2a.md)): MATLAB's `snr`/`sinad`/`thd`/`sfdr`/`toi` read from source and ported to numpy (`matlabLike`, equal within 5e-8 dB), every A-MATLAB difference explained (harmonics past Nyquist: `'aliased'` matches the tool); rules for D7 (rectangular leakage 20 dB under the total noise or δ within 3σ), D8 (regions from the exact leakage, Auto = Kaiser β by Kaiser & Schafer from a β 30 first pass: every `tone-nc` within 0.07 dB; fixed windows within 0.2 dB or leakage-limited with an exact limit), D9, D10, D11 (false-alarm threshold 0.1 %), D6 scales; Harris's misprints listed; accuracy.md §1, §2, §4 (A-SNR-W, A-MATLAB, A-FACTS, new A-ILV ±0.05 dB) |
| A2b | Tone metrics right: coherence by leakage, exclusion from the window's response, auto window, noise compensation, one tone estimator, sine fit, SFDR and THD rules, amplitude scaling (engine) | Done: A2b-1 (notes-A2b-1.md) and A2b-2 (notes-A2b-2.md); the page's scale switch (D6), the panel's `bits` (E18) and the C13 words on the page are A4's |
| A3 | Every file through `lib/waveforms/`: LTspice, decimal commas, errors with line and column, streaming, RTB pairs (BL225), resampling once with a filter (engine + small page part) | Done ([notes-A3.md](notes-A3.md)): A-READ and A-RESAMPLE pass, B-OPEN-CSV 1.59 s (one 80 ms task, P1's); the error card's design and the raw-samples form are X1's |
| A4 | Page bugs: number fields that commit, settings kept across files, presets checked, dialog focus, units on compare overlays | **A4 done** (A4a, A4b: [notes-A4a.md](notes-A4a.md), [notes-A4b.md](notes-A4b.md)): fields with a draft and SI input, settings kept across datasets with fs and N chips, presets sanitised, the scale switch, `bits` to the Coherent search; A4b: the metric dialog's focus (P39, a shared `useDialogFocus`), Compare overlays in the chosen unit (E27, tested), the f₀ sub-line (P16), "Coherent setup…" beside N (P42), stacked results on the phone (P35), names escaped in the results exports (E47) |
| | **Checkpoint 1: the numbers are right** (accuracy table green; the owner may try it; the work does not wait) | **Reached** (A4b, 2026-12-08): see the paragraph under this table |
| P1 | Analysis in the worker: arrays held once, results transferred, sliced and cancellable, newest setting wins, Compare in the worker, no double first analysis (engine, then page) | **Done** ([notes-P1a.md](notes-P1a.md), [notes-P1b.md](notes-P1b.md)): P1a the worker's protocol with a validator, the dataset store (D13), sliced cancellable jobs, one transferred power array, the spectrum cache (E48), the cost model per stage (E49) and the crash fallback (E37); P1b the plot, hover and Compare on the worker's reduced series, the example analysed once in the worker (P31), files read in the worker, every analysis in the worker when there is one, the worker-lost notice, and B-SETTING 229 ms (four lib/dsp costs cut); B-LONG's one task left is the PDF library's first load (export step) |
| P2 | First-load trim: exporters, theory, dialogs and NB words on first use | **Done** ([notes-P2.md](notes-P2.md)): KaTeX, Compare, Examples, Theory, Coherent setup, the Window figures, the exporters, the page's receiving of plotter sends and the Norwegian words load on first use, B-JS 225.6 kB gzip (≤ 251.5); B-OPEN-WAV 1.43 s (≤ 1.5) by cutting the FFT tool's own passes over the record; B-LONG judged without the first PDF export (B-LONG-PDF, XFAIL [E1]); a `ui` check for a lost worker (and the idle loss it found, fixed). **Phase 2 done** |
| U1a | State store with labelled undo and redo, autosave of the session (engine) | **Done** ([notes-U1a.md](notes-U1a.md)): `lib/fft/state/` store (reducer, typed actions, selectors, `useFftStore`), the plotter's undo stack with labelled entries and gestures, the session as checked JSON in `localStorage` (`ys.fft.session.v1`), datasets natively in IndexedDB `ys-fft` with a recent list (12, 256 MiB), `fft:presets` moved once to `ys.fft.presets.v1`, link v2 with everything but the samples (≤ 4 KiB, v1 still decodes); property, round-trip and hostile-record tests |
| U1b | The store on the page: undo and redo, the session restored on reload | **Done** ([notes-U1b.md](notes-U1b.md)): FftTool's document in the store (P48), one labelled entry per edit with Undo/Redo buttons and Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y (P26), the session and the files the page holds restored on reload (P25), the link copied only and read once (P51); area `undo` in `npm run ui` |
| U1c-1 | Studio shell and shared tokens (page) | **Done** ([notes-U1c-1.md](notes-U1c-1.md)): `styles/StudioTokens.module.css` (`.studioRoot`, the plotter's `--pl-*` moved, `PlotterTokens.module.css` a `composes` shim; `check-tokens.mjs` holds `Plotter*`, `Inl*`, `Fft*`, every FFT style converted), `FftShell.tsx` (title bar, toolbar row, Data & Setup \| plot \| Results with the plotter's splitters, dock with Harmonics and Spurs, status line with the summary, readout, wait, received note and saved state; `ys.fft.layout.v1`), the plot fills the stage (P10: 39 → 46 % with both panels open, 80 % closed); area `shell` in `npm run ui` |
| U1c-2a | Data & Setup panel (page) | **Done** ([notes-U1c-2a.md](notes-U1c-2a.md)): seven collapsible sections (`ys.fft.setup.v1`) with label-left fields and `PlSelect`, Conventions in words (P6), `components/Fft/setup/` reading the store (P49, P50), left pane 240 px (plot 46 → 49 % with both panels open); area `setup` in `npm run ui` |
| U1c-2b | Results list, dock tabs, one-row toolbar (page); done when the plot takes ≥ 60 % with both panels open | **Done** ([notes-U1c-2b.md](notes-U1c-2b.md)): Results one list of rows at 200 px (`ResultsList.tsx`), the dock's tabs Harmonics table, Spurs, Window figures (`dock.tsx`, `ys.fft.dock.v1`, the closed dock's tabs on the status line; the Window view's figure strip moved there), the toolbar one row at ≥ 1280 px (`PlotToolbar.tsx`, "Show ▾" and "Export ▾" in `ToolbarMenu.tsx`), the plot edge to edge (P10: 49 → 60.9 % with both panels open, 88 % closed); area `dock` in `npm run ui` |
| U1c-2c | FftTool split into the store's consumers (P48, each file ≤ about 15 kB) and the inventory check (`ui-onehome.mjs`-style) (page) | **Done** ([notes-U1c-2c.md](notes-U1c-2c.md)): FftTool 34.3 → 9.4 kB, its parts in `useFftData`, `useFftSession`, `useFftOpen`, `useFftReceive`, `useSavedSetups`, `useCoherent` and `useFftAnalysis` (`AnalysisRunner`), no visible change and fewer renders per setting; area `onehome` of `npm run ui` (141 controls and 25 metrics listed, every setting reachable with at most one opening click, the duplicates XFAIL with P1, P2, P3 and the new P59); `npm run ui` whole PASS 109, FAIL 0, XFAIL 13 |
| U1c-3a | Compare merged into the Analyzer (D22's Compare part, P45) (page) | **Done** ([notes-U1c-3a.md](notes-U1c-3a.md)): the dock's Compare tab (`CompareDock.tsx`: a row per dataset with fs, N, the metrics, shown or hidden, remove; CSV and LaTeX) and the "Show on the plot" toggle drawing the other shown datasets over the analysed one on the one plot (`plot.compare`, `useOverlaySeries.ts`); one undo entry each, kept by the autosave and the link; the Compare workspace tab and its "+ preset" chips gone; old sessions and links in Compare mapped; area `compare` in `npm run ui` (whole: PASS 121, FAIL 0, XFAIL 14 with the new P60) |
| U1c-3b | Examples and Theory (D22's rest): the presets with one home in the Datasets section, Theory as a panel from each number's "i", the workspace tabs gone; shots in all themes (page) | **Done** ([notes-U1c-3b.md](notes-U1c-3b.md)): the examples only in the Datasets list (P3 fixed); Theory a panel over the Results pane (`TheoryDrawer.tsx`, lazy `TheoryPanel.tsx`) from the title bar's Theory button and each metric's "i" (at its part, Escape and the focus back; the info dialog went), Full width; the workspace tabs gone, old sessions and links naming `examples` or `theory` mapped; the phone's stacked dock readable (≥ 120 px a tab); area `theory` in `npm run ui`. **U1c done**: the plot takes 61.0 % of 1440×900 with both panels open and 88.1 % closed, every setting reachable (onehome), shots checked in every theme; `npm run ui` whole PASS 133, FAIL 0, XFAIL 13 |
| U2a-1 | The plotter seam: log X columns, figure defaults without the readers, the export setup's key, the scene's weight measured (engine) | **Done** ([notes-U2a-1.md](notes-U2a-1.md)): `DrawWindow.logX` (columns equal in log10 X, peaks kept, every decade its share) through `scene/displayPlot.ts` `axisSeries` and `scene/code.ts`; `lib/plotter/figureDefaults.ts`; `loadSetup(key)`/`saveSetup(s, key)`; a linear-X `drawSeries` unchanged; the scene adds about 57 kB gzip statically (38 kB without features, eye and the old engine), so no hooks: U2a-3 loads it with `await import`; no golden rewritten |
| U2a-2 | FFT figure builder `lib/fft/plot/figure.ts` for every view, checked against today's `buildPlotSpec` (engine) | **Done** ([notes-U2a-2.md](notes-U2a-2.md)): `buildFftFigure` for every tab with words through `words` (49 `fft.fig.*` keys, EN and NB), the shown unit made once per spectrum (bit for bit the old arrays), marker labels placed without overlap or clipping; FIG: 120 rows over 20 cases equal within 1e-9 with 10 intended differences named; 2^20 bins: first build of a unit 13–17 ms median, cached 0.04 ms |
| U2a-3a | The page draws through the plotter's scene: lazy scene chunk, site theme (P11), ticks (P12), hover on the scene's layout (page) | **Done** ([notes-U2a-3a.md](notes-U2a-3a.md)): every view through `lib/fft/plot/scene.ts` (loaded at idle with `await import`, "Drawing the plot…" while a spectrum waits for it), the site theme with the toolbar's style as a way back ("Site theme" the default), the plotter's SI ticks, the hover's peak snap on the scene's layout; the old engine only for the exports |
| U2a-3b | The old engine removed: `engine.ts`, `windowSpecs.ts`, `figureParity.ts`; exports off the old engine; leader lines and the dB `formatEng` unit (announced plotter changes); `fft.fig.*` words lazy (page) | **Done** ([notes-U2a-3b.md](notes-U2a-3b.md)): no import of the old engine left; every figure export through the plotter's exporters (`lib/fft/plot/figureExport.ts`, the same files and names, 'auto' as MPL Grid, in 8 ms slices); FIG keeps its 120 rows against fixed values taken where it matched the old engine (`figureCheck.ts`); the worker's reduced series dropped; plotter `formatEng` without prefixes on dB units and the moved callouts' dashed leader rule (announced); `fft.fig.*` English with the scene's chunk; B-SETTING 195 ms (page 11–12 ms), B-EXPORT PASS, B-JS 238.8 kB. **U2a done** (U2a-1 to U2a-3b) |
| U2b-1 | Zoom and pan: the store's view as the axes' limits, `lib/fft/plot/view.ts`, modifier wheels, Zoom box and Pan tools, Space-drag, Fit (R, double click), zoom history (B, Shift+B), two-finger pan and pinch, the view kept on reload and for a new analysis while it makes sense (page) | **Done** ([notes-U2b-1.md](notes-U2b-1.md)): gestures drawn outside React (B-PAN p95 1.5 ms, 120 draws in 120 frames); `ui` whole PASS 159, FAIL 0, XFAIL 11 with area `zoom` (12 checks) and P8 fixed |
| U2b-2 | Hover outside React with axis badges and peak snap on the reduced columns, Zoom to tone (T) and to band, legend drag and hide, tap readout, `PlotStage.tsx` split (page) | **Done** ([notes-U2b-2.md](notes-U2b-2.md)); **U2b done**: the hover reads the tone's peak bin within ±3 px on the 2^20-point DFT, Alt the bin under the pointer, badges on both axes, no React commit on a move (B-HOVER median 1.5 ms, as before); T and Zoom to band; the legend moves (kept per tab) and hides each series at its one home; a tap readout; PlotStage 18.6 → 10.3 kB; `ui` whole PASS 171, FAIL 0, XFAIL 11 with area `hover` (12 checks) |
| U3a | Cursors and markers, the engine: `lib/fft/cursors.ts` in the worker (cursor readings, band power, integrated noise, mean density and SNR between the cursors, peak search), the store's cursors and pinned markers on a bin grid with undo labels, autosave, link and the re-bin rule | **Done** ([notes-U3a.md](notes-U3a.md)): group `CUR` of `npm run check`, 13 rows PASS (`noise-white` band power −0.003 dB and integrated noise −0.003 dB from truth, the full-band SNR equal to the analysis's on four fixtures, the peak walk on `tone-harm`) |
| U3b | Cursors on the page: C / Shift+C, drag, arrows, the dock's Cursors tab and the status line, P / N / Shift+N, badges, the band shaded | **Done** ([notes-U3b.md](notes-U3b.md)) |
| U3c | Markers and chips: pin (badge or M), name, remove, the Markers list, markers in every export, measurement chips | **Done** ([notes-U3c.md](notes-U3c.md)); **U3 done**: M and a hover badge's click pin (one entry each), the dock's Markers tab (automatic markers read-only, pinned ones named and removed, Delete for the selected one), pinned markers and A/B with the band in every figure export through the plotter's writers, chips for SNR, SINAD, ENOB, SFDR, THD and the band opening their rows; P9 fixed; `ui` whole PASS 196, FAIL 0, XFAIL 12 with area `markers` |
| U4a | One number formatter with significant-figure rules (P19) and one vocabulary (P7) (engine, small page part) | **Done** ([notes-U4a.md](notes-U4a.md)): `lib/fft/format.ts` for every shown number (significant figures, no padded zeros, dB at fixed decimals by kind, counts whole, locale-free), "Mean floor" and one name per window, Welch titled with its segments; P7 and P19 fixed; `npm test` 973 pass, `check` 453 PASS 1 XFAIL, `ui` 200 PASS 0 FAIL 12 XFAIL (new area `numbers`), B-SETTING median 230 ms (page 12.3 ms), B-HOVER p95 1.6 ms |
| U4b-1 | Results rail and chips one home (D23, P1), the conditions line in words without developer codes (P6, P17) (page) | **Done** ([notes-U4b-1.md](notes-U4b-1.md)): one rail row per metric (headline rows first, not repeated), a chip a pointer to its row (D35), "Measured with" conditions and every convention in words (`lib/fft/resultsWords.ts`), no code on the page; P1, P6 fixed, P17 on the page (caption E1); `npm test` 976 pass, `npm run check` 453 PASS / 1 XFAIL (E2), `npm run ui` whole 203 PASS, 0 FAIL, 5 XFAIL (was 12), B-SETTING 224 ms, B-HOVER p95 1.6 ms |
| U4b-2 | The cycles M, HD2/HD3 and ENBW in one place each (P59), one place to remove a dataset (P60) (page) | **Done** ([notes-U4b-2.md](notes-U4b-2.md)); **U4b done**: M in the rail's Cycles row, HD2/HD3 in the Harmonics table, ENBW in the Window figures, removing in the Datasets section (D36); P59, P60 fixed; `npm test` 976 pass, `npm run check` 453 PASS / 1 XFAIL (E2), `npm run ui` whole 208 PASS, 0 FAIL, 1 XFAIL (P2; was 5), B-SETTING 239 ms, B-HOVER p95 1.6 ms |
| U4c-1 | One coherence home (P2), checks in words with a fix button (P18) (page) | **Done** ([notes-U4c-1.md](notes-U4c-1.md)): the coherence home under N in Record with the f₀ line as its pointer, Snap and Coherent setup as undo entries worded with N's change (D37); the checks in words with a fix button that clears them (C1, C5, C6, C8, C10, C13) or what to look at; P2, P18 fixed; `npm test` 986 pass, `npm run check` 453 PASS / 1 XFAIL (E2), `npm run ui` whole 219 PASS, 0 FAIL, 0 XFAIL (new area `fixes`), B-SETTING 209 ms, B-HOVER p95 1.6 ms |
| U4c-2 | Shared controls and tokens left in `components/Fft/` (P50) (page) | **Done** ([notes-U4c-2.md](notes-U4c-2.md)); **U4 done**: no inline style in `components/Fft/` but custom properties set from data (the chips' `--area-*`, the legend's `--lg-*` and `--sw`, Compare's `--sw`, the shell's `--sh-*`), numeric table heads `.numHead`, the canvas's hand `data-hand`, no native `<select>`; 80 font sizes, spacings and radii of the FFT's style modules on `--pl-*` tokens; the harness's group `style` (5 rows, `check-style.mjs`); check 458 PASS, 1 XFAIL (E2); ui whole 219 PASS, 0 XFAIL; B-SETTING 206 ms, B-HOVER p95 1.3 ms |
| U5a | Phone layout: plot first, top bar, bottom sheets, dock as a sheet, the Shape legend at phone width (page) | **Done** ([notes-U5a.md](notes-U5a.md)): below 768 px the plot first (79.0 % of 390×844 on arrival), a top bar with the view menu, Undo, Redo and More (the rest of the toolbar), Data & Setup, Results and the dock as bottom sheets from a bottom bar above the status line (P34); the Shape legend's names whole at 390 px (R5); wide layouts unchanged (NB at 1280 px identical); area `phone` (11 checks: all 160 inventory controls reached within two taps of a sheet or menu, nothing sideways in 42 states); check 458 PASS, 1 XFAIL (E2); ui whole 230 PASS, 0 XFAIL; B-SETTING 211 ms, B-HOVER p95 1.4–1.6 ms; BL308 |
| U5b-1 | Touch gestures: axis-locked pan and pinch, long press for cursor A, double tap Fit, badges, B-PHONE (page) | **Done** ([notes-U5b-1.md](notes-U5b-1.md)): two-finger pinch and pan each locked to an axis within 20° (both outside), one zoom-history entry each; a long press places A with the peak snap and a ring, one undo entry; a double tap fits; the tap readout's badges equal the mouse's; one finger with Pointer moves the readout; the sheet swipe checked; area `touch` 14 rows; `check` 458 PASS / 1 XFAIL (E2), `ui` 244 PASS / 0 FAIL / 0 XFAIL; B-PHONE on a two-finger pan p95 5.3 ms (≤ 16) |
| U5b-2 | 40 px targets at phone width (P36), the Harmonics and Compare tables without sideways scroll (BL308), the Compare tab's Checks in words (BL307) (page) | **Done** ([notes-U5b-2.md](notes-U5b-2.md)); **U5 done**: below 768 px every target in the shell, sheets, menus, lists, dialogs and Theory is ≥ 40 × 40 px (check boxes through their label; chips, "i" and text links drawn as before with a 40 px hit area): area `phone` measures 1959 targets in 44 states, none under 40 px (173 before); the dock's Harmonics and Compare tables are stacked rows below 600 px, nothing scrolls sideways in any state; Compare's Checks in Results' words, and area `numbers`' check-id rule reads the Compare tab; wide layouts byte for byte the same; check 458 PASS, 1 XFAIL (E2); ui 246 PASS, 0 FAIL; B-PHONE p95 5.9 ms, B-SETTING 206 ms; modules-page.md and modules-harness.md split into parts |
| U5c | First load back under budget: B-JS ≤ 251.5 kB, its XFAIL owner removed (page) | **Done** ([notes-U5c.md](notes-U5c.md)): B-JS 267.5 → 246.8 kB gzip, a plain PASS (the page's analysis engine and tone fit load only when the page analyses without a worker; the default setup in `metrics/setupDefaults.ts`); B-OPEN-WAV median 1.41 s (1.22–1.50 s over 5 runs), PASS; B-SETTING 182 ms, `npm run ui` 246 PASS |
| U4d-1 | The headline strip (D38): tiles, Customize…, pins, presets, units, chips replaced, phone row (page) | **Done** ([notes-U4d-1.md](notes-U4d-1.md)): the seven presets' tiles equal their homes on the fixtures, a click flashes the home, Customize… on first use, pins, a tile's menu, undo, reload, session and `ys.fft.strip.v1`; B-JS 250.2 kB; `npm run check` 458 PASS; `npm run ui` 265 PASS, 2 FAIL (the 1440×900 share, 55.2 % with both panels open, left for the owner); 390×844 plot 67.4 % |
| U4d-2a | The strip's limits with pass/fail and collapse; plot-share rows by D39 (page) | **Done** ([notes-U4d-2a.md](notes-U4d-2a.md)): limits per tile (menu and Customize…) flip exactly at the exact value, THD's convert with its unit, kept in reload, undo and the session; collapse to a 6 px bar with a tab; shares 1440×900 both panels open 55.2 % shown, 60.5 % collapsed (D39, both PASS); B-JS 250.3 kB; `npm run check` 458 PASS; `npm run ui` 281 PASS, 0 FAIL |
| U4d-2b | The meter view and compare to a reference dataset (page) | **Done** ([notes-U4d-2b.md](notes-U4d-2b.md)): ▣ opens the meter view (values 96 px at 1440×900, 79 px at 1280×800, 32 px at 390×844), Escape, ▣ or Back to plot give the plot back as it was; the strip follows the analysed dataset; a reference chosen in Customize… gives each tile its difference, equal to the Compare tab's; kept and undoable; npm run ui 293 PASS, 0 FAIL; check 458 PASS; B-JS 250.3 kB. **U4d done** |
| U6a-1 | Every word in the words files: `fft.ts` split by area (P49), English-only strings and canvas words in EN and NB (P41, D25), a JSX text check (page) | **Done** ([notes-U6a-1.md](notes-U6a-1.md)): every word of the page and the canvas outside the Theory from the words files in EN and NB (table headers and stacked labels, metric labels, values and sub-lines by `MetricValue.words`, window names on the page and the canvas, examples, undo values, aria-labels); fft.ts split by area into five new files and the existing parts (largest words file fftData.ts 7.0 kB), four registered with their chunks; group `words` (check-words.mjs) fails on English literal text, the Theory XFAIL U6a-2; `npm run check` 460 PASS, 0 FAIL, 2 XFAIL; `npm run ui` 293 PASS, 0 FAIL; B-JS 249.1 kB, B-SETTING 232 ms, B-START 258 ms |
| U6a-2 | The Theory's prose in the words files, EN and NB (page) | **Done** ([notes-U6a-2.md](notes-U6a-2.md)): the Theory's prose, sentences with inline formulas and citations (`{name}` places, citations numbered as in EN), window table, metric headings (`metricText`) and descriptions (`metricDescription`, fftTheoryMetrics.ts) and `\text{}` words in EN and NB (fftTheory.ts 3.2 kB, fftTheoryMetrics.ts 2.7 kB); `check-words.mjs` reads TeX by its syntax, the Theory row a plain PASS; `npm run check` 461 PASS, 1 XFAIL (E2); `npm run ui` 293 PASS, 0 FAIL, 0 XFAIL; B-JS 249.2 kB |
| U6b-1 | Keyboard and screen reader: ux.md §9, P37–P40, axe-core over the matrix (page) | **Done** ([notes-U6b-1.md](notes-U6b-1.md)): area `a11y`, axe 0 serious/critical in 199 scans (contrast to U6b-2); `npm run ui` 335 PASS, 0 FAIL; B-JS 250.8 kB |
| U6b-2 | Contrast in Dark, Light and High Contrast (strip, limits, meter view included), the NB matrix (page) | Not started |
| | **Checkpoint 2: consistent and smooth** (benchmark again) | |
| X1 | Start screen, drop anywhere, Ctrl+O and Ctrl+V, recent files, examples with thumbnails, errors with a fix | Not started |
| X2 | Keys and palette from one table, a settings link that reproduces the analysis, automatic choices as chips | Not started |
| E1 | Exports through the plotter's scene: SVG, PDF with embedded fonts, PNG, TikZ, matplotlib, parity matrix; one Export dialog with preview and publication presets; the conditions caption | Not started |
| E2 | Results exports and a one-page measurement report | Not started |
| | **Checkpoint 3: benchmark; the owner uses it** | |
| N1–N10 | New features (all approved, Q4): decimation (BL228), Compare as overlays with a shared setup, complex and I/Q input, averaging and hold modes, ADC sweep across files, phase noise and jitter, two-tone and multitone, spur hunting, theory linked from each number, links to the other tools | Not started |
| R1 | Release: status note, `howto.md`, README, CLAUDE.md section, Open Graph image, final benchmark | Not started |

**Checkpoint 1 (for the owner): the numbers are right.** The accuracy table (`npm run check` in `scripts/harness/fft`)
went from PASS 181, XFAIL 95 (S1) to PASS 312, FAIL 0, with one expected failure left (the results report, step E2).
On a non-coherent tone with a true SNR of 96 dB the tool read 86.0 dB with Auto (Blackman–Harris), 33.0 with Hann and
31.5 with Hamming (S1a, N = 65 536, half a bin off); now Auto (a Kaiser window fitted to the level) reads every such tone within 0.07 dB, and Hann,
Blackman, Blackman–Harris, Kaiser and Tukey within 0.05 dB (the other windows say that leakage limits them and stay
within 0.06 dB of that limit). A tone 1e-4 cycles off an integer, which read 74.8 dB as "coherent", now reads within
0.2 dB. A tone's peak reads its level in dBFS with every window (A-LEVEL, 12 windows), the plotter's spectrum agrees
with this tool to the digit, and every format the plotter reads opens here too. The benchmark's T1 (a 16-bit ADC,
SNR −1.41 dB off in S2b) is next measured at Checkpoint 2.

## How a step is run

Follow [docs/agent-workflow.md](../agent-workflow.md):

- The main session is the coordinator. One step agent at a time **within this plan**, with the watchdog the workflow
  describes; the INL & DNL analyser's session runs its own steps beside it (Q1). Every command runs in
  `E:\repos\yotasage-fft` (absolute paths, or `git -C`), never in the main folder.
- Shared code (`lib/waveforms/`, `lib/plotter/`, `lib/dsp/`, the studio tokens, `CLAUDE.md`, `docs/BACKLOG.md`) may
  also change on `inl-dnl`: a step that changes it says so in its commit and its notes, and the coordinator tells the
  other session (SendMessage) what moved, so the merge into `main` is planned rather than found.
- Heavy steps split into research (`notes-<step>.md`, under 10k tokens), code (a fresh agent from the brief and the
  notes) and check. Engine steps (framework-free, checked by tests, no browser) are separate from page steps; give page
  steps less than seems to fit.
- A brief names the files to read **from the module map** (`docs/fft/modules.md`, written in S0), never "read
  everything". Files over 40 kB are read in parts.
- Every step updates the module map for the files it adds, splits or removes, and the findings it closes.
- Work left out of a step goes to `docs/backlog/fft.md` (made in S0) with the next free `BL<n>` from
  [docs/BACKLOG.md](../BACKLOG.md).
- Budgets are judged with the interleaved A/B timing of agent-workflow.md ("Timing a step against the commit before
  it"); accuracy budgets are exact checks and need no A/B.

## Start here (prompt for a new session)

> Read `CLAUDE.md` and `docs/agent-workflow.md`, then `docs/fft/plan.md`, `decisions.md`, `milestones.md` and the
> parts of `findings.md`, `findings-page.md`, `accuracy.md`, `performance.md`, `architecture.md`, `design.md`, `ux.md`
> and `security.md` that the next step names. You are the coordinator, on the branch `fft` in the worktree
> `E:\repos\yotasage-fft` (`git worktree add -b fft E:/repos/yotasage-fft main` if missing; never work in the main
> folder, where the INL & DNL analyser's session works). Set up the watchdog, then run the first step in the status table that is not done, as milestones.md
> describes, one agent at a time. Do not stop at checkpoints or for small questions: decide, record, continue.

## Files of this plan

- [decisions.md](decisions.md): every decision with its status and reason (D1 and on).
- [findings.md](findings.md): the engine's findings (E1–E45), labelled, with the step that fixes each.
- [findings-page.md](findings-page.md): the page's findings (P1–P60), labelled, with the step that fixes each.
- [accuracy.md](accuracy.md): what "right" means for every number, the references, the signals with known answers and
  the accuracy budgets (A-…).
- [performance.md](performance.md): budgets (B-…), fixtures, how they are measured.
- [architecture.md](architecture.md): the code as it is and the target (shared DSP core, worker, state, renderer).
- [design.md](design.md): the studio layout for this tool, what it takes from the plotter, the screenshot matrix.
- [ux.md](ux.md): interaction rules: fields, undo, the plot, cursors, files, keys, touch, accessibility.
- [security.md](security.md): trust boundaries and checks.
- [milestones.md](milestones.md): every step with its scope and "Done when".
- [research.md](research.md): the request, what was read, the two reviews, options considered, alternatives and the
  benchmark tasks.
- [modules.md](modules.md): the module map (S0). [notes-S0.md](notes-S0.md): the survey.
- [test-files.md](test-files.md) (S1a): every fixture and reference, how it is made, and where the owner's captures are.
  [modules-harness.md](modules-harness.md): the harness's files. [notes-S1a.md](notes-S1a.md): the harness step; [notes-S1b.md](notes-S1b.md): its browser checks.
