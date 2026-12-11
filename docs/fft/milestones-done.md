# FFT tool: finished steps of phase 3 (U1–U6)

Moved out of [milestones.md](milestones.md) in U7g so that file stays under the repo's 40 kB limit; the entries are
as they were when each step finished. Status lives in [status.md](status.md).

## Phase 3: consistent (U1–U6)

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
