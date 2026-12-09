# FFT tool: steps

Status lives in [status.md](status.md). Size every step by context: one agent stays under about 200k tokens; engine steps
(framework-free, checked by tests and `npm run check`, no browser) are separate from page steps (build, browser,
screenshots). Research steps write `docs/fft/notes-<step>.md` (under 10k tokens) and change no product code. Every
step ends with `npm run verify` and the FFT harness passing (expected failures only where a later step owns them),
the module map and the findings files updated, and one commit on `fft`. A step that changes `lib/plotter/` or
`lib/waveforms/` also runs the plotter's `npm run check` and the `npm run ui` areas its module map names.

## Harness

`scripts/harness/fft/` with its own `package.json` (`playwright-core`, `tsx`, `axe-core`; Q2), like the plotter's:

| Command | Runs |
|---|---|
| `npm run check` | the accuracy table of [accuracy.md](accuracy.md) §4 against the fixtures and references, the reader equality, security checks, the worker protocol in Node |
| `npm run ui [base URL]` | `next build`, then browser scripts against `next start` on **3029**: open each fixture, fields, undo, cursors, keys, waits, exports, Send to FFT from the plotter, network and storage checks |
| `npm run perf [base URL]` | the budgets of [performance.md](performance.md) §1 as one table, each the median and p95 of 5 runs (`-- --budget=B-…` for some, `--runs=`); the baseline is in [notes-S1c.md](notes-S1c.md) |
| `npm run shots` | the screenshot matrix of [design.md](design.md) §7 |
| `npm run bench` | the benchmark of [research.md](research.md) §6 |
| `npm run recheck` | all of the above as one table of every step's "Done when" |

## Phase 0: foundation

### S0: Survey (research; the first step on `fft`)

Read: `CLAUDE.md`, `docs/agent-workflow.md`, this set, `docs/plotter/modules-handoff.md` (the FFT lines),
`docs/plotter/modules-scene.md`, `modules-engine.md` (render and data core parts), `modules-export.md`, and the files
the Suspected rows name.

- Settle every **Suspected** row (E37, P11 for High Contrast, P14 on a phone emulation, P32 with two long records).
- Repeat the page review's measurements on a production build (`next start`): arrival long tasks, plot share, page
  heights, the 1 M record, hover frame time.
- **Module map:** write `docs/fft/modules.md` (one line per file with its main exports), starting from the FFT lines
  of `docs/plotter/modules-handoff.md`, which then point to it. Make `docs/backlog/fft.md`, move BL225, BL228, BL229
  and BL230 into this plan (recorded in `docs/backlog/done.md`), and update `docs/BACKLOG.md`.
- **The renderer seam (D15):** how `lib/plotter/scene/` and `lib/plotter/render/` are bound to the plotter's figure
  types and data core; what an FFT figure builder needs; whether exports and presets work from a scene alone. Write
  the seam's shape for U2a.
- **References on the workstation:** Python, numpy and scipy versions; MATLAB and whether the Signal Processing
  Toolbox is licensed (`matlab -batch "ver"`), by `command -v` and known install paths only (CLAUDE.md: never search
  the home or OneDrive folders). Port 3029 free.
- **The owner's DAC signals (Q5, D31):** read `E:\OneDrive - NTNU\MEAS\notes.txt` by its exact path (never list or
  search the folder) together with `docs/plotter/test-files.md` and `docs/inl-dnl/test-files.md`, and record in
  `notes-S0.md` which files are DAC signals, their format, length and rate, and which suit a spectrum (an RTB2004
  capture of a DAC output) or not (a slow multimeter staircase log).
- List the FFT scripts in `scripts/harness/plotter/` (`ui-fft.mjs`, `ui-fftwindow.mjs`, `ui-fftcoherent.mjs`, the
  `sendfft` and `waits3` areas) and decide which move to the FFT harness and which stay as the plotter's side.

**Done when:** `notes-S0.md` answers every item; no Suspected row is left; `modules.md` exists and the backlog moves
are recorded.

### S1: Harness, fixtures and references

Create the harness, `fixtures/generate.mjs` (accuracy.md §3, with truth sidecars), `ref-*.py` (numpy, scipy, the IEEE
1057 fit) and `ref-matlab.m` (skipped with a note without the toolbox), `docs/fft/test-files.md`, and
`docs/fft/modules-harness.md`. `npm run check` prints the A-table with today's failures as XFAIL naming their finding
(E1, E10–E17 at least); `npm run ui` covers today's page with the moved FFT scripts, failing checks marked XFAIL with
their finding (P8, P22, P25, P29, P30…). Run `npm run perf` once and write the baseline into `notes-S1c.md` next to the
budgets.

**Done when:** all commands run from a clean clone (MATLAB rows skipped with a note where missing); every accuracy
budget has at least one fixture; the baseline table is in `notes-S1.md`.

### S2: Screenshot matrix and benchmark baseline

S2a: `npm run shots` for design.md §7; `notes-S2a.md` with the set's path and what looks wrong. S2b: the
benchmark of research.md §6: the tool's side as scripted sessions, numpy/scipy and MATLAB as scripts, the RTB2004's
FFT and the vendor tools as counted steps from their manuals.

**Done when:** the shot set exists and the benchmark table in `notes-S2b.md` has every task for the tool and each
alternative, each number labelled timed, counted or checked.

## Phase 1: the numbers are right

### A1: Shared DSP core (engine)

Create `lib/dsp/` (architecture.md §3): FFT plans for every length (smooth lengths mixed-radix, Bluestein cached per
length for the rest, real input packed, cached twiddles; E3, E4), windows equal to scipy (Chebyshev periodic, E1; I0
by series, E9), one window-facts module used by metrics and view (E2): `lib/fft/dsp/windowFacts.ts` and its tests (FW1, checked against Harris 1978) **move** to `lib/dsp/` and replace the coarse 256-point figures of `windows.ts`; nothing is rewritten, one limits module (E39, E5), the sliced
generators. Move the FFT tool and the plotter (`harmonics.ts`, `spectrogram.ts`, `fftSliced.ts`) onto it (E44);
remove dead code (E45). Welch segment lengths become smooth (E4).

**Done when:** A-WIN, A-FACTS and A-FFT pass; the plotter's `npm run check` and its spectrogram and harmonic areas
pass; a 2^20 − 1 FFT uses ≤ 3× the memory of a 2^20 one; `npm run verify` passes.

### A2a: Metric definitions and reference behaviour (research)

Read IEEE 1241 and 1057's definitions (from the sources the theory already cites, or general knowledge marked so),
MATLAB's documentation for `snr`, `sinad`, `thd`, `sfdr`, `toi`, and run `ref-matlab.m` on the fixtures where MATLAB is
present. Write accuracy.md §2 for real, the auto window rule of D8 (the floor estimate, the needed sidelobe level, β
from it), the bins rule, the spur rule's margin (D11), and the sine fit's method and limits (record length in the
worker's budget). Decide the default harmonic count (keep 10, say MATLAB's 6) and how aliased harmonics are labelled.

**Done when:** `notes-A2a.md` gives A2b every rule with its formula and the fixture that checks it.

### A2b: Tone metrics right (engine)

Split `analyze.ts` by stage (architecture.md §8, E43); implement D6–D11 in `lib/dsp/metrics.ts` and `tone.ts`:
coherence by leakage (E10), the tone's bins from the response and the Auto window (E11), the f0 hint only as the start
(E12), the spur rule (E13), the noise fill on by default (E14), overlapped harmonics (E15), one tone estimator (E16),
the sine fit (E17, E19), the Coherent setup search's target leakage (E18), amplitude-correct scaling with the switch
(E6), dBFS without a full scale labelled right (E7), CZT in every unit with its limits said (E8). New checks: a
leakage-limited check naming the limit; the conditions of a result as data for the page.

**Done when:** A-SNR-C, A-SNR-NC, A-SNR-W, A-HARM, A-NOSPUR, A-F0, A-SINE, A-DENS, A-LEVEL, A-IMD pass; A-MATLAB passes
or every difference is in accuracy.md §2; A-PLOTTER passes; `runAnalysis` has no function over 150 lines; no file over
40 kB.

### A3: Every file through `lib/waveforms/` (engine, then a small page part)

Open files by `streamWaveform` and paste by `loaders.ts` (D12): LTspice and ngspice `.raw` with names (E20, E21),
decimal commas in whitespace text (E22), errors with line and column (E23, P23), streaming large text (E24), every
format the plotter reads, RTB pairs from the picker and drop (BL225, R3; the plotter's `pairRtbFiles`) (E25 formats).
Resample once per dataset and rate with an anti-alias filter (`lib/waveforms/decimate.ts`) and a visible cap (E26).
Remove `lib/fft/data/parsers.ts`. Page part: the file input takes several files; the error card with line, column and
fixes (the plotter's).

**Done when:** A-READ and A-RESAMPLE pass; a 100 MB CSV opens without "Invalid string length"; an LTspice `.raw`
made on the workstation (or the plotter's generated one) opens with its names; an RTB pair opens; `npm run verify`.

### A4: Page bugs (page)

Number fields with a draft and commit, SI and exponents (D19; P29, P30); settings kept across datasets with fs and N
as chips (D18; P22); presets sanitised (E38); limits said beside fields (E39); the info dialog's focus and Escape
(P39); the compare overlay's unit (E27); the f₀ sub-line's full text (P16); the Coherent setup button's place (P42);
the results table on the phone (P35).

**Done when:** typing "50e6" gives 50 MHz with one analysis; retyping N works; opening a file keeps the window and
band; a hostile preset loads as a sanitised one with a note; the expected failures for these findings pass.

**Checkpoint 1.** The accuracy table is green. The coordinator writes a short note for the owner of what changed in
the numbers (with before and after on the fixtures). The work does not wait.

## Phase 2: never stutters

### P1: Analysis in the worker (engine P1a, page P1b)

P1a: the worker's dataset store (records once, 32/64-bit), the protocol (architecture.md §4) with request checks,
results with one transferred power array and units on request (E33), sliced jobs with cancel (E34), the thread by
work (E35), one pass for stats, clip and the time plot, a copy only with non-finite samples (E36), the crash
fallback (E37). P1b: the page on the new client; the first analysis in the worker only (P31); Compare's analyses in the
worker with the shared setup (P32); every wait through the FFT registry.

**Done when:** B-SETTING, B-WELCH, B-CANCEL, B-LONG, B-MEM, B-START and B-COMPARE pass; A-table still green.

### P2: First-load trim

Exporters, the Theory, the Coherent setup panel, the window view, the Norwegian words and the start screen's
thumbnails load on first use (the plotter's P5 and the site's P5b).

**Done when:** B-JS passes; `scripts/harness/site/` shows no other route grew.

## Phase 3: consistent

### U1a: Store, undo and autosave (engine)

The store of architecture.md §5 with labelled undo (D20) and gestures, the autosave (D21) with the plotter's storage
pattern, old presets read once (E38), the link carrying everything but the samples (groundwork for X2). Unit tests as
the plotter's B2: any sequence of commits then as many undos returns the first state. Framework-free (a reducer and
selectors with a tiny React binding); no page change.

**Done when:** the property tests pass; autosave round trips (save, restore) pass in Node against a fake IndexedDB or
the store's own serialiser; `npm run verify`.

### U1b: The store on the page (page)

`FftTool.tsx`'s state moves into the store (P48); Undo and Redo buttons with their labels in the tooltips,
Ctrl+Z / Ctrl+Shift+Z (the full key table is X2's); autosave on and the session restored on reload (P25, P26).

**Done when:** the `today` area's P25 and a new undo check (change the window, Undo, it is back; one entry per commit)
pass; `npm run ui` whole has no FAIL; `npm run verify`.

### U1c: Studio shell (page)

The shell of design.md §3 with the shared tokens (moved from the plotter, its checks green), Data & Setup and Results
panels with splitters, the dock, the status line, breakpoints; `FftTool.tsx` split into the store's consumers (P48);
the four workspaces merged (D22); Compare's empty half gone (P45). Split in three page steps:

- **U1c-1: shell and tokens** (done, [notes-U1c-1.md](notes-U1c-1.md)): `styles/StudioTokens.module.css` with the
  plotter's tokens (PlotterTokens a shim), the token check over `Plotter*`, `Inl*`, `Fft*`; `FftShell.tsx` on the
  plotter's layout code (`ys.fft.layout.v1`), the panels' contents as they were, the plot filling the stage (P10), the
  status line (P24's note moved there), breakpoints; area `shell` of `npm run ui`. Done when: ≥ 75 % closed, the
  splitters and their keys kept across a reload, the status line's summary; `npm run ui` whole with no FAIL.
- **U1c-2a: Data & Setup panel** (done, [notes-U1c-2a.md](notes-U1c-2a.md)): one narrow column of collapsible
  sections (Datasets, Signal, Record, Estimator, Window, Band, Conventions; collapse kept in `ys.fft.setup.v1`) with
  label-left fields at `--pl-ctrl-h`, the plotter's `PlSelect`, Conventions in words (P6), `SetupPanel.tsx` split by
  section into `components/Fft/setup/` reading the store (P49, P50), the left pane 240 px; area `setup` of
  `npm run ui`. Done when: ≤ 240 px with nothing cut off in EN and NB, each section's collapse kept across a reload,
  a window change one undo entry; `npm run ui` whole with no FAIL.
- **U1c-2b: Results and dock** (done, [notes-U1c-2b.md](notes-U1c-2b.md)): the Results list narrow (200 px: the
  headline tiles and the metric table as one list of rows), the dock as tabs (Harmonics table, Spurs, Window figures;
  Cursors is U3's) with the closed dock's tabs on the status line and the tab kept in `ys.fft.dock.v1`, the toolbar in
  one row at ≥ 1280 px (segmented views, compact `PlSelect`s, "Show ▾" and "Export ▾" menus); area `dock` of
  `npm run ui`. Done when: the plot takes ≥ 60 % of 1440×900 with both panels open (60.9 %; was 49 % after U1c-2a).
- **U1c-2c: FftTool split and inventory** (done, [notes-U1c-2c.md](notes-U1c-2c.md)): `FftTool.tsx` (34 kB) split into the store's consumers (P48): the samples'
  `dataRef`, the analysis, opening files, Snap and Coherent setup into hooks or consumers of the store, each file at
  most about 15 kB; the inventory check (`ui-onehome.mjs`-style, as the plotter's U2a): every setting and every metric
  found in exactly one place on the page (today the headline figures are also in the full list: P1, U4's). Done when:
  `npm run ui` whole has no FAIL with the inventory's duplicates as XFAIL rows naming their finding.
- **U1c-3a: Compare merged into the Analyzer** (done, [notes-U1c-3a.md](notes-U1c-3a.md); D22's Compare part): the
  Compare workspace is the dock's Compare tab (a row per dataset: its colour, name, fs, N, window, the metrics, checks,
  shown on the plot or hidden, remove; the comparison CSV and LaTeX) and a "Show on the plot" toggle that draws the
  other shown datasets' spectra over the analysed one on the Analyzer's plot (P45: no page with an empty half); the
  toggle and the rows are document state (one undo entry each, kept by the autosave and the link); the title bar's
  Compare tab and Compare's "+ preset" chips are gone (P3); an old session or link in Compare opens the Analyzer with
  the tab and the overlays on; area `compare` of `npm run ui`. Each other dataset keeps its own defaults (N2, P44).
- **U1c-3b: Examples and Theory** (done, [notes-U1c-3b.md](notes-U1c-3b.md); U1c done): the Examples workspace's presets with one home (the Datasets section; X1 later
  builds the start screen with thumbnails), Theory as a panel opened from each number's "i" and kept readable as a
  page section, the workspace tabs gone, and the shots in all themes. P3's onehome row then XPASSes.

**Done when:** the plot takes ≥ 60 % of 1440×900 with both panels open and ≥ 75 % closed; every setting reachable
(an inventory as the plotter's U2a, `ui-onehome.mjs`-style check); the shots look right in all themes.

### U2a: The spectrum on the plotter's renderer (engine)

The seam S0 described (D15), the FFT figure builder (architecture.md §6): series reduced per pixel column with peaks
kept in log and linear X, markers placed without overlap, floor lines, the window views of FW1/FW2 ported, words
through the translator (D25), themes from the site theme (P11), ticks (P12). Remove `lib/fft/plot/engine.ts` and
`windowSpecs.ts` once every view is drawn.

**Done when:** every view of today draws through the scene (a check per view compares series and markers with the
old engine's specs before removal); the plotter's golden render tests still pass.

U2a is run in three steps:

- **U2a-1: the plotter seam (engine).** notes-S0.md §5 "What does not fit yet": log X columns in `data/draw.ts`
  (`DrawWindow.logX`) passed by `scene/displayPlot.ts` and `scene/code.ts`, `createBaseFigure` in
  `lib/plotter/figureDefaults.ts`, the export setup's storage key, and the weight of the scene measured (hooks for fit,
  decode and eye only if they decide B-JS). **Done when:** unit tests of the log columns (every decade its share, every
  peak kept), the plotter's `npm run check`, goldens and `ui` areas `spec`, `bode`, `export`, `pubfont`, `presets`
  pass, a linear-X `drawSeries` is no slower, the FFT harness is unchanged. **Done** ([notes-U2a-1.md](notes-U2a-1.md)).
- **U2a-2: FFT figure builder (engine).** `lib/fft/plot/figure.ts` per notes-S0.md §5 "The shape for U2a"
  (`buildFftFigure(result, view, words)` → figure, traces, cursors for every tab), words through `words` (D25), no page
  change. **Done when:** a check per view compares the builder's series and markers with today's `buildPlotSpec`.
- **U2a-3a: the page draws through the plotter's scene (page).** `lib/fft/plot/scene.ts` (the builder,
  `computePlotLayout`, `renderPlotBaseCanvas`) loaded with `await import` when the page is idle after its first paint,
  the plot's wait in words while it arrives, every view drawn from every bin, the site theme (P11) with the toolbar's
  style as a way back, the plotter's ticks (P12), the hover on the scene's layout with the peak snap. **Done when:** every
  view draws through the scene, `today`'s P11 passes, B-JS, B-SETTING and B-HOVER hold. **Done**
  ([notes-U2a-3a.md](notes-U2a-3a.md)).
- **U2a-3b: the old engine removed (page, with announced plotter changes).** `engine.ts`, `windowSpecs.ts` and
  `figureParity.ts` removed (the FIG rows go with them; FIG's own figure checks may stay without the old side); the
  figure exports routed so they no longer need the old engine (as far as E1 allows, else a thin export-only part, said
  so); the dashed leader lines of offset marker labels (a plotter flag for "placed, not moved") and the dB units in the
  plotter's `formatEng` (shared plotter changes, announced first); the `fft.fig.*` English words moved into the lazy
  chunk; the worker's reduced series (P1b's `seriesNow`/`seriesFor`, the analysis's `PlotHint`) dropped now that the
  page draws every bin. **Done when:** no import of the old engine is left, the exports pass `ui` and B-EXPORT, the
  plotter's goldens pass, B-JS holds.

### U2b: Zoom, pan and hover (page)

Split in two (coordinator, 2026-12-08):

- **U2b-1: zoom and pan, the view and its gestures (page).** The plot's X and Y limits from the store's `view` (outside
  undo, D17) as the axes' limits, log X included, redrawn from the cached figure; the view model framework-free in
  `lib/fft/plot/view.ts` (limits, zoom about a point on linear and log axes, pan, box, pinch, Fit, clamping, the zoom
  history, the keep rule), so it can move into `lib/plotter/` when the INL & DNL analyser's same interactions are
  unified with it; Ctrl/Shift/Alt wheels (a plain wheel scrolls and hints, R8), the Pointer, Zoom box and Pan tools,
  Space-drag, double click and R for Fit, Back and Forward (B, Shift+B) as toolbar icons, two-finger pan and pinch
  (P13's zoom part), gestures drawn outside React; the view autosaved and kept for a new analysis while it makes
  sense. **Done when:** B-PAN passes (a real check), B-HOVER and B-SETTING no worse, `ui` area `zoom` passes, `today`'s
  P8 passes. **Done** ([notes-U2b-1.md](notes-U2b-1.md)).
- **U2b-2: hover, zoom to tone and the legend (page).** The hover outside React with axis badges and peak snap on the
  reduced columns (P14, E28: hover on a 2^20 spectrum reads the tone's peak bin), Zoom to tone (T, ±32 bins around f₀)
  and Zoom to band (R5), legend drag and hide (P15), a tap readout on touch (P13's rest), and the `PlotStage.tsx` split
  (P49). **Done when:** B-HOVER passes with the hover outside React and the peak-bin check passes.

### U3: Cursors and markers (page, with a small engine part)

ux.md §5: cursors A and B with Δ, band power, integrated noise, mean density and SNR over a band (the worker's
`bandPower`), peak search keys, pinned markers saved and exported, measurement chips (P9). Split in three:

- **U3a: cursors and markers, the engine.** `lib/fft/cursors.ts` run in the worker (`cursors` and `peak` requests,
  checked): at A and B f, the level in the shown unit and the density; between them Δf, ΔdB, the band power, the
  integrated noise as the analysis counts it (its claimed bins filled or left out, said in the result), the mean
  density and the SNR over the band; the peak search (highest in a range, next lower, next higher) on the analysis's
  floor and D11 factor. The store's cursors `{a?, b?, active}` and pinned markers `{id, bin, name?}` on a bin grid,
  with labelled undo, autosave, the v2 link and the re-bin rule. **Done when:** group `CUR` of `npm run check` passes
  (`noise-white` band power and integrated noise within 0.05 dB of truth, the density at a cursor equal to the
  analysis's, Δf/ΔdB exact, the peak walk on `tone-harm`, the full-band SNR within 0.01 dB of the analysis's).
  **Done** ([notes-U3a.md](notes-U3a.md)).
- **U3b: cursors on the page.** C / Shift+C place A / B at the pointer, drag, arrow keys (Shift: ten bins), the
  dock's Cursors tab and the status line with every U3a number, the peak-search keys P / N / Shift+N, badges for A
  and B through the hover controller, the band shaded between them, the re-bin note. **Done when:** each cursor number
  on the page equals U3a's on the fixtures, and cursors survive reload and undo. **Done** ([notes-U3b.md](notes-U3b.md)).
- **U3c: markers and chips.** Pin from a hover badge or M, name, remove, the Markers list in the dock, pinned
  markers in every figure export, measurement chips along the plot's bottom for the shown metrics and the cursors'
  band, each opening its row. **Done when:** markers survive reload, undo and export. **Done** ([notes-U3c.md](notes-U3c.md)); **U3 done**.

### U4: One home per control (page)

The results rail and chips (D23; P1, P17), conventions in words (P6), one coherence home (P2), one presets home (P3),
checks with a fix button (P18), one SI formatter with significant-figure rules (P19), one vocabulary (P7), shared
fields (P50).

**Done when:** the inventory check finds each setting and each metric in one place; no developer code shown on the
page.

Split in three before it started (page steps reach 260–370k tokens):

- **U4a: one formatter and one vocabulary (engine, small page part).** **Done** ([notes-U4a.md](notes-U4a.md)). One number formatter in `lib/fft/` with SI
  prefixes and significant-figure rules (P19: no `940.0 mVpk`, `1753.0000 coherent`, `-596.0 nV`; dB at fixed
  decimals, counts as integers, percentages by significant figures), used by every shown number of the page, the hover
  and badges, the chips, the dock tables and the figure's labels (exports of data keep full precision); one words list
  for the floor, the windows and the Welch title (P7). Shared plotter code is not changed. **Done when:** unit tests of
  the formatter's rules pass, a harness check finds no number on the page in the forms P19 names in any state the
  areas visit, P7's words are the same in legend, switch and title, and the FIG goldens that changed are updated with
  the reason in the notes.
- **U4b: one home per metric (page).** Split in two before it started (U4a used 339k tokens):
  - **U4b-1: results rail and chips.** **Done** ([notes-U4b-1.md](notes-U4b-1.md)). D23's results rail with the chips (P1: each headline metric and its chip are one
    home, decided and recorded), the conditions line in words without developer codes and saying which settings
    produced the results (P6's rest, P17). **Done when:** onehome's P1 rows pass plainly (removed from `KNOWN`) and a
    check finds no developer code (`snr:excl-…`, `thdn:…`, `enob:…`) in the page's text.
  - **U4b-2: the other duplicates.** **Done** ([notes-U4b-2.md](notes-U4b-2.md)). **U4b done.** The cycles M, HD2/HD3 and ENBW in one place each (P59), one place to remove a
    dataset (P60). **Done when:** onehome's P59 and P60 rows pass plainly (removed from `KNOWN`).
- **U4c: coherence, checks and fields (page).** Split in two before it started:
  - **U4c-1: coherence and checks.** **Done** ([notes-U4c-1.md](notes-U4c-1.md)). One coherence home (P2: the f₀ badge, "Coherent setup…", "Snap to integer
    cycles", the Simulation setup link), checks in words instead of ids with a button that applies the setting that
    fixes them (P18). **Done when:** onehome has no XFAIL row left, no check id shows on the page, and each fix
    button's setting is checked to clear its check.
  - **U4c-2: shared controls.** **Done** ([notes-U4c-2.md](notes-U4c-2.md)). **U4 done.** The plotter's controls and tokens in the plot stage, Compare, the dock tables, the
    chips, the legend and the Theory panel (P50's rest). **Done when:** no inline style (other than CSS custom
    properties set from data) and no native `<select>` is left in `components/Fft/`, checked by the harness. **U4 done.**

### U4d: The headline strip (page, small engine part)

Added after U5c by the owner's decision D38 (2026-12-09), which brings back a strip of large figures above the plot as a
configurable view of the results rail. Split in two:

- **U4d-1: the strip.** The strip with its tiles (label, large value, sub-line in words), Customize…, the rail rows'
  pins, a tile's menu, units per tile, the seven presets, kept settings, workspace files and undo; the five metric
  chips removed (the cursors' band chips stay, and are tiles while A and B are placed); the phone row; onehome's rule
  for a tile (D35). **Done when:** each preset shows exactly its figures with values equal to the rail's on the
  fixtures, a tile's click flashes its row, a custom strip survives reload, undo and a workspace file, the plot keeps
  ≥ 60 % of 390×844 and its 1440×900 share is reported, and B-JS stays ≤ 251.5 kB (Customize… loaded on first use). **Done** ([notes-U4d-1.md](notes-U4d-1.md)).
- **U4d-2: limits, meter view, compare, collapse.** Split in two before it started (U4d-1 used 433k tokens):
  - **U4d-2a: limits and collapse.** Limits per tile with pass/fail in colour and the limit in the sub-line; collapse
    (one click, kept); the shell's and Compare's plot-share rows by D39 (≥ 55 % with the strip, ≥ 60 % collapsed).
    **Done when:** pass/fail flips exactly at the limit on the fixtures, limits and the collapsed state survive reload,
    undo and the session, both share rows pass, and B-JS stays ≤ 251.5 kB. **Done** ([notes-U4d-2a.md](notes-U4d-2a.md)).
  - **U4d-2b: meter view and compare.** The meter view; with several datasets the strip follows the active one and a
    tile can show its difference to a chosen reference dataset. **Done when:** the meter view's tiles are readable at
    1440×900 and 390×844 (sizes reported), the differences equal the Compare tab's, every state survives reload and
    undo, and B-JS stays ≤ 251.5 kB. **Done** ([notes-U4d-2b.md](notes-U4d-2b.md)). **U4d done.**

### U5: Phone layout and touch (page)

design.md §5 and ux.md §7 (P13, P34–P36); the Shape legend at phone width (R5).

**Done when:** the plot takes ≥ 60 % of 390×844 on arrival; all targets ≥ 40 px; B-PHONE passes.

Split in two before it started:

- **U5a: phone layout (page).** design.md §5: below the phone breakpoint the plot comes first, the toolbar is a top
  bar with More, Data & Setup and Results are bottom sheets, the dock is a sheet (P34); the Shape legend fits at phone
  width (R5). **Done when:** the plot takes ≥ 60 % of 390×844 on arrival, every control of the inventory is reachable
  at 390×844, and nothing scrolls sideways. **Done** ([notes-U5a.md](notes-U5a.md)).
- **U5b: touch and targets (page).** Split in two before it started (U5a used 313k tokens):
  - **U5b-1: touch gestures.** ux.md §7: two-finger pan and pinch locked to an axis within 20°, long press places
    cursor A, double tap Fit, the readout as badges, the sheet handle's swipe checked. **Done when:** each gesture is
    checked in the harness with touch events at 390×844 and B-PHONE passes on a pan. **Done**
    ([notes-U5b-1.md](notes-U5b-1.md)).
  - **U5b-2: targets and tables.** 40 px targets at phone width in the shell, sheets, menus and popovers (P36); the
    Harmonics and Compare tables without sideways scroll at 390 px (BL308); the Compare tab's Checks column in words,
    not ids (BL307). **Done when:** every target at 390×844 is ≥ 40 px in both dimensions (check boxes through their
    label), nothing scrolls sideways in any sheet, and no check id shows in any tab. **Done**
    ([notes-U5b-2.md](notes-U5b-2.md)). **U5 done.**

### U5c: First load back under budget (page)

**Done** ([notes-U5c.md](notes-U5c.md)).

Added by the coordinator after U5b-2: B-JS was 267.5 kB against its 251.5 kB budget (238.8 kB after U2a-3b), and the
harness still marked it an expected failure owned by P2, a step long done, so U3–U5 added about 29 kB without an
owner. **Done when:** B-JS is ≤ 251.5 kB, its row is a plain PASS/FAIL with no owner left over, every part moved out
of the first load still works on first use (the whole `npm run ui` passes), and B-OPEN-WAV's median over 5 runs is
said with its spread (≤ 1.5 s, or the cause named and an owner recorded).

### U6: Accessibility, High Contrast, EN and NB (page): done (U6b-2b, 2026-12-09)

ux.md §9 (P37, P38, P40), every visible word and canvas word translated (P41, D25), `fft.ts` split by area (P49),
the Theory prose in the words files, High Contrast checked by contrast ratios as the plotter's U6b.

**Done when:** axe-core finds no serious or critical issue in any state of the matrix; `check:repo` parity passes with
no English-only string left (a check for JSX text added to the harness); the matrix in NB looks right.

Split in three before it started (page steps reach 250–430k tokens):

- **U6a-1: every word in the words files.** `lib/ui/i18n/fft.ts` and `fftNb.ts` split by area (P49); every visible
  English-only string of the page, the canvas (plot titles, series labels, legend and axis words: D25), aria-labels,
  table headers (also the phone's stacked-row labels) and preset names into the words files with NB (P41); a harness
  check that fails on English literal text in `components/Fft/` JSX and canvas labels (the Theory files XFAIL, owned by
  U6a-2). **Done when:** that check passes outside the Theory, `check:repo` parity passes, and no words file passes 40 kB. **Done** ([notes-U6a-1.md](notes-U6a-1.md)).
- **U6a-2: the Theory in the words files.** The Theory panel's prose and equations' captions moved into words files
  (EN and NB, split by topic), NB written from the EN with the site's terms. **Done when:** the JSX text check has no
  XFAIL left and the NB Theory reads right in screenshots. **Done** ([notes-U6a-2.md](notes-U6a-2.md)).
- **U6b: accessibility and contrast.** Split in two before it started:
  - **U6b-1: keyboard and screen reader.** ux.md §9: focus order and visible focus, the plot as a tab stop with a text
    alternative (tone, metrics, harmonics) and a polite live region at most once a second (P37), the plot tabs as real
    tabs (P38), the compare checkbox's name (P40) and the setups' name field's, dialogs take and give back focus and
    close on Escape (P39). **Done when:** axe-core finds no serious or critical issue in any state of the screenshot
    matrix, and a keyboard-only walk reaches every control of the inventory in the ux.md order. **Done** ([notes-U6b-1.md](notes-U6b-1.md)).
  - **U6b-2: contrast and the NB matrix.** Split in two before it started (2026-12-09): **U6b-2a** the contrast
    ratios (the first half of the done-when below; axe's colour-contrast NOTE in area `a11y` becomes a check) and
    **U6b-2b** the NB matrix (the second half), with the Theory's window table that scrolls sideways at 390 px
    (notes-U6a-2.md) and BL310. **U6b-2a done** ([notes-U6b-2a.md](notes-U6b-2a.md)): axe's colour contrast 0 in
    219 scans of the three themes, every focus ring and limit mark at 3:1 or more. Contrast ratios in Dark, Light
    and High Contrast as the plotter's U6b, covering the strip, its limits, the collapsed tab and the meter view, and the selected starter button in Light; the
    screenshot matrix in NB looked through. **Done when:** every text and focus-ring pair meets its ratio (4.5:1 text,
    3:1 large text and non-text) in the three themes, and the NB matrix shows nothing cut off or overlapping.
    **U6b-2b done** ([notes-U6b-2b.md](notes-U6b-2b.md)): area `layout` finds nothing cut off, overlapping or
    sideways in any state of the matrix in NB and EN at 390, 1024 and 1440 (three exceptions allowed by name), the
    Theory's window table fits at 390, BL310 closed. **U6 done.**

- **U7: the Theory as a tab in the title bar (page; owner's D40). Done** ([notes-U7.md](notes-U7.md)). "Analyzer · Theory" PillTabs centred in the studio
  title bar and the phone's top bar; the Theory a full-width view in place of the drawer, the analyzer laid out under
  it hidden and inert; `#theory` and the section ids, the "i" buttons, Escape and "← Back to the analyzer" with the
  focus restored; the session keeps the tab while it shows. **Done when:** the drawer and its wide/close buttons are
  gone; every way in and out works by mouse and keys in EN and NB at 390, 1024 and 1440; a reload and an old link open
  the right section; switching back redraws nothing and sends the worker nothing; the harness's `theory`, `a11y`
  (axe and the keyboard walk with the tab), `layout` and `onehome` areas pass with the new place; B-JS ≤ 251.5 kB (the
  Theory stays loaded on first use).

- **U7b: three small page fixes (owner, 2026-12-09: "fix BL312 and BL313 after U7"). Done** ([notes-U7b.md](notes-U7b.md)). BL312: SFDR with no spur above
  the noise reads a short value ("> 126.94 dB") with the words in the sub-line, the rail's row changed with it so the
  tile stays exactly its home's (D35); BL313: at 390×844 the Shape legend no longer covers the coherent-gain note;
  BL315: the Theory's section is the page's `main` while it shows. **Done when:** no headline strip scrolls sideways at
  1440 or 1024 in EN and NB in any state of the matrix; area `strip` still finds every tile equal to its row; a check
  finds the legend and the note apart at 390 in EN and NB; axe on the Theory has no landmark-one-main; B-JS ≤ 251.5 kB.


- **U7c: three more small fixes (owner, 2026-12-09).** BL317: reference-line labels that would overlap are stacked in
  `lib/plotter/scene/displayPlot.ts` `refLineItems` (cleared with the INL & DNL coordinator `-9b`: INL does not use it);
  labels that do not overlap stay where they are. BL318: SNR's capped value short, its words in the sub-line, as SFDR's
  (U7b). BL319: what axe's `region` counts outside a landmark on the analyzer's tab panel gets a landmark or none.
  **Done when:** the Shape view with Rectangular shows both labels apart in EN and NB at 390 and 1440; the plotter's
  `npm test` and harness `npm run check` pass unchanged; area `strip` finds every tile equal to its row; axe's moderate
  list has no `region` in any scan; B-JS ≤ 251.5 kB.
- **U7d: Welch levels and frequency (engine; Checkpoint 2).** BL320: a tone's level on a Welch spectrum reads 0.81 dB
  low (T2's spur, 0.23 bin off the segment's grid; right in S2b): find the cause (the band summed around the peak, the
  window Auto picks on a Welch, the bin centre) and fix it with an A-row against the truth. BL321: on a Welch estimate the
  frequency is interpolated as on a single record and "coherent" is judged per segment honestly (or not claimed).
  **Done when:** an accuracy row reads a tone's level on a Welch spectrum within ±0.2 dB and its frequency within ±0.1 bin
  at 0, 0.23 and 0.5 bin off the grid for Auto, Hann and Blackman–Harris; no Welch estimate says "coherent" unless every
  segment is; the benchmark's T2 is right again.
- **U8: drag zoom, movable labels, annotations (owner, 2026-12-09:** "the same drag action zoom features as the plotter
  tool", "The text boxes for the harmonics and fundamental should be movable", "Annotations should be possible to add
  same as for the plotter tool"**).** U8a researches and proposes D41–D43 and the code steps ([notes-U8a.md](notes-U8a.md));
  drag zoom follows the INL & DNL analyser's D51 so the two tools work alike.

**Checkpoint 2.** The benchmark runs again; the work does not wait.

## Phase 4: the first minute

### X1: Start screen and opening files (page)

ux.md §6: the start screen (Continue, drop zone, Open, Paste, recent files with thumbnails, examples with thumbnails,
formats in one line, "Files stay on this device"), drop anywhere, Ctrl+O and Ctrl+V (P20, P21, P46); error cards
(P23).

**Done when:** a scripted first visit opens a file in two actions; the examples and recent files open in one.

### X2: Keys, link and automatic choices (page)

The key table (ux.md §8; P43), the commands in the site palette, the shortcut sheet; the settings link reproducing
the analysis (P27); automatic choices as chips remembered once chosen (P28, R7).

**Done when:** every key in the table works from anywhere on the page; a link opened in a new tab with the same file
shows the same numbers.

## Phase 5: export

### E1: Figures through the plotter's exporters

SVG, PDF with embedded fonts, PNG, TikZ and matplotlib from the scene (E29–E32), the publication presets with the 8 pt
rule, one Export dialog with a live preview (P4), the conditions caption (P17, D24); `lib/fft/plot/exporters.ts`
removed; a parity matrix as the plotter's E2d.

**Done when:** the parity matrix has no "none" row for a view this tool draws; B-EXPORT passes; an IEEE one-column PDF
has no text under 8 pt and every Greek letter and unit right.

### E2: Results and the report

Results exports and a one-page measurement report (figure, metrics with conditions, checks, harmonics, spurs) from one
model; escaping through the plotter's (security.md §2).

**Done when:** A-EXPORT passes; the report opens as PDF and HTML.

**Checkpoint 3.** Benchmark; the owner uses the tool. The work does not wait.

## Phase 6: new features (Q4: all approved, in this order)

| Step | What | Why |
|---|---|---|
| N1 | Integer decimation with an anti-alias filter in the setup and the Coherent setup panel, coherent setups counted at fs/D, the filter's passband ripple and stopband said (BL228, R4) | at 1.25 GS/s a 50 kHz tone has 25 000 samples a period |
| N2 | Compare as overlays in the same plot with one shared setup (or per-row setups said plainly), a difference trace, a remove button, the compare table in the dock (P44) | today's rows are not comparable |
| N3 | Complex input (I/Q from two columns, Tek IQ, `.npz` complex) and a two-sided spectrum (E25) | SDR and RF captures |
| N4 | Averaging modes over Welch segments and captures: RMS, peak hold, min hold, exponential; spur table over averages | noise and intermittent spurs |
| N5 | ADC sweeps across files: the same setup over many captures, SNR/SINAD/SFDR against input level or frequency as a table and a plot | ADC characterisation |
| N6 | Phase noise from a tone (dBc/Hz against offset, log-spaced) and integrated jitter over a band | clocks and ADC aperture |
| N7 | Multitone and two-tone details: NPR, IMD across tone pairs, OIP3 against level | RF linearity |
| N8 | Spur hunting: a spur table with harmonic relations named (k·f0 ± m·fs, interleaving, clock mixing) | finding where a spur comes from |
| N9 | Theory linked from each number's "i", a teaching mode (the plotter's TeachingCallout), Theory sections per metric (P47) | learning |
| N10 | Links between tools: Open in Plotter (the time record), a sine capture to the INL & DNL analyser's histogram test (its L11), the Simulation setup calculator's coherent setup as the same core | one workbench (BL207) |

## Release

### R1: Release

The page's status note (what works, what is checked and how; CLAUDE.md's friendly words), `docs/fft/howto.md` for
visitors, the README entry, a CLAUDE.md section like the plotter's (where code lives: the module map), the Open Graph
image remade, the final benchmark.

**Done when:** `npm run recheck` is green; the benchmark meets research.md §6's bar.
