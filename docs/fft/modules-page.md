# FFT tool: module map, the page (`components/Fft/`, styles, words)

Part of the [module map](modules.md) (split out in U1c-1). One line per file with what it does and its main exports
(sizes in kB of source); read the part you need rather than the code. U5b-2 split this file into parts with this index
when it passed 40 kB (every line kept):

- [modules-page-shell.md](modules-page-shell.md): FftTool and its hooks, FftShell, the dock, the title bar, the notes,
  the store, slots, the session and Data & Setup (`setup/`).
- [modules-page-plot.md](modules-page-plot.md): the plot: PlotStage and its hooks (scene, size, hover, legend, exports,
  view, pointer, cursors, markers), the chips, the cursor readout, the keys, the view bar and PlotToolbar.
- [modules-page-panels.md](modules-page-panels.md): Results and the checks, the dock's tables, Coherent setup, Compare,
  Theory, the Window figures, the lazy parts and the waits.
- [modules-page-phone.md](modules-page-phone.md): the phone layout (U5a), touch on the plot (U5b-1) and the 40 px
  targets and stacked tables (U5b-2).
- [modules-page-a11y.md](modules-page-a11y.md): keyboard and screen readers (U6b-1): the plot's tab stop, text
  alternative and live region, the tabs, names, dialogs' focus and the Tab order.
- Below: the styles and the words.

## Styles and words

- [styles/Fft.module.css](../../styles/Fft.module.css) (10.9; U1c-2a removed the old panels' rules, U1c-2b the KPI
  strip's, the old plot toolbar's, the metric table's and the dock tables' wrapper): the page, the KPI tile classes the
  window strip uses, buttons, tables (U4c-2: `.numHead` for a numeric column's header), `.inputSmall` (the setup name
  under Results), the canvas's `data-hand` cursors, checks, `.stageCard`/`.canvasFill` (edge to edge), `.wait*`, `.lazy*` (P2);
  U5b-2: `.stackTable` (below 600 px a table of stacked rows, BL308) and the phone's 40 px "i" (`.infoBtn` drawn as its `::before`).
  U6b-2b: `.table[data-wrap]` (column names may wrap: the Theory's window table; an attribute, so the first load's class map does not grow).
- [styles/FftPlot.module.css](../../styles/FftPlot.module.css) (2.6, U2b-2; U4c-2: the legend's place and look and
  the chips' place read the custom properties their components set): the hover overlay (`.hover`, `.hoverV`,
  `.hoverH`, `.hoverDot` with `[data-snap=bin]` a ring, `.badge`) and the legend (`.legend`, `.legendGrip`, `.legendEntry`
  dimmed when `aria-pressed=false`, `.legendSwatch`, `.legendLabel`); U5b-2: on a phone the chips are 40 px targets drawn
  as the same pill (`::before`).
- [styles/FftPanels.module.css](../../styles/FftPanels.module.css) (7.6, U1c-2b): the Results list (`.section`,
  `.secHead`, `.row` wrapping its value under the label when needed, `.label`, `.value`, `.unit`, `.sub`, `.subBtn`,
  `.conditions`, `.actions`), the dock's tab strip and captions, the toolbar's `.bar`, `.seg`/`.segItem`, `.compact`
  PlSelect, `.toggle`, the menus (`.menuWrap`, `.menuBtn`, `.menuPanel`, `.menuItem`); U5b-2: `.compareShowLabel`,
  `.compareChecks` and the stacked Compare row's lead; `--pl-*` tokens only.
- [styles/FftSetup.module.css](../../styles/FftSetup.module.css) (10.0, U1c-2a): the Data & Setup column: sections
  edge to edge, each a grid with a `fit-content(48%)` label column and subgrid rows (a section's controls line up,
  label words are never broken), fields at `--pl-ctrl-h`, chips, the datasets list; `--pl-*` tokens only.
- [styles/FftKeySheet.module.css](../../styles/FftKeySheet.module.css) (2.8, X2b-2): the shortcut sheet (KeySheet.tsx) in the
  plotter's ShortcutsModal look (backdrop, dialog, head, groups in two columns, one from 960 px down, `kbd`) from the studio tokens.
- [styles/FftShell.module.css](../../styles/FftShell.module.css) (19.4, U1c-1): the shell after PlotterShell.module.css:
  title bar, toolbar row (above the stage for its menus; the plot's part takes what is left, basis 0, so below 1280 px it
  wraps inside itself), grid with `--sh-left`/`--sh-right`/`--sh-dock`, splitters, dock (a flex column: tab strip, then
  `.dockPanel` scrolling), status line, the medium and narrow overlays, the phone part (U5a, U5b-2's 40 px targets:
  modules-page-phone.md), X2b-2's `.endGroup` and `.helpBtn` (Undo, Redo and Keyboard shortcuts 1 px apart, so the row
  keeps one line at 1280 px with 11 px to spare in English),
  U7 (D40): the shell's grid rows (each part `grid-column: 1`), `.titleLeft`, `.wsTabs`, `.contents`, `[data-away]`
  hidden, the Theory view (`.theory` over rows 2 to the end, rows 4 to the end on a phone; `.theorySection`,
  `.theoryHead` with `.theoryBack`, `.theoryTitle`, `.theoryBody`, `.theoryMeasure` at most 880 px wide), an open phone
  sheet hidden under it.
- [styles/StudioTokens.module.css](../../styles/StudioTokens.module.css) (U1c-1): the studios' `--pl-*` tokens on
  `.studioRoot` (moved from PlotterTokens.module.css, now a shim; `--pl-scrim-faint` added for Coherent setup). Every
  FFT style module uses only these (`scripts/harness/plotter/check-tokens.mjs`, in `check:repo`). U4c-2 (P50): font sizes
  a text token fits (11–12.8 px) use `--pl-text-s|head|m`, spacing of 4, 8, 12 and 16 px `--pl-space-1…4`, radii of 8, 12
  and 16 px `--pl-radius-s|ctrl|pop` (the sizes left as numbers: [notes-U4c-2.md](notes-U4c-2.md) §3); the FFT harness's
  group `style` fails on a font size a token fits written as a number.
- [styles/FftCoherent.module.css](../../styles/FftCoherent.module.css) (5.0): the Coherent setup panel.
- [styles/FftWindow.module.css](../../styles/FftWindow.module.css) (1.2): the window strip, on the KPI tiles.
- [styles/FftStrip.module.css](../../styles/FftStrip.module.css) (U4d-1): the headline strip (one row: tiles sharing it,
  never a value cut, labels and sub-lines with an ellipsis, a sideways scroll with a fade at the side with more; the row
  `contain: layout style`; the phone's swiped row; `.hold` while the chunk arrives) and
  [FftStripPop.module.css](../../styles/FftStripPop.module.css) (Customize… and a tile's menu, fixed under their button).
  U4d-2b: `.top`/`.delta`/`.vs` (the difference on the label's line), `.meterBtn`, and `.strip.meter` with `.meterHead`,
  `.back`, `.grid` (the meter view's type from `--mf`: the unit 0.42, the label 0.3, the sub-line and difference 0.26,
  never under 13 px; a long unit `[data-below]` under its number); `.refRow`/`.refSelect` in FftStripPop.
- U6a-1 (P49, P41): fft.ts was split by area; every visible word of the page and the canvas is in these files, in English
  and in Norwegian in each one's `*Nb.ts` twin (largest now fftData.ts 7.0 kB); `check-words.mjs` keeps literal English out.
- [lib/ui/i18n/fft.ts](../../lib/ui/i18n/fft.ts) (2.8): the page's title and description, the Plotter's hand-over
  (`fft.received.*`), the worker's loss and the coherence badge (`fft.kpi.*`).
- [lib/ui/i18n/fftPlot.ts](../../lib/ui/i18n/fftPlot.ts) (4.0, U6a-1): `fft.plot.*` (tabs, Y units, axes, the stage),
  `fft.view.*`, `fft.legend.*`, `fft.hover.*` and `fft.wname.*`, the windows' catalogue names (`windowLabel` and
  `windowShortName` in lib/fft/format.ts take them as `words`; the canvas's figure builder too).
- Registered with their chunks, not in the first load (U6a-1, as fftStripView): [fftCoh.ts](../../lib/ui/i18n/fftCoh.ts)
  (2.4, `fft.coh.*`, CoherentSetup), [fftWin.ts](../../lib/ui/i18n/fftWin.ts) (2.3, `fft.win.*`, WindowFigures),
  [fftCompare.ts](../../lib/ui/i18n/fftCompare.ts) (1.3, `fft.compare.*` with the Compare table's headers, CompareDock) and
  [fftTheory.ts](../../lib/ui/i18n/fftTheory.ts) (3.2, `fft.theory.*`: the Theory's sections, sentences with `{name}`
  places for inline formulas and citations, the window table, the words inside `\text{}` of section 4; U6a-2) with
  [fftTheoryMetrics.ts](../../lib/ui/i18n/fftTheoryMetrics.ts) (2.7, `fft.theory.d.<id>`, each metric's description, the
  English exactly the engine's; U6a-2), both registered by `i18nRegister/fftTheory.ts`, each by its
  `lib/ui/i18nRegister/fft<Area>.ts` that the component imports. The Theory view's frame words (`fft.theory.title`, `fft.theory.back`) are in fftShell.ts, the tabs' (`fft.ws.*`) in fft.ts.
- [lib/ui/i18n/fftWaits.ts](../../lib/ui/i18n/fftWaits.ts) (2.0): `en` with `fft.wait.*`; U6a-1: `fft.coh.computing` and `computingLeft` (the coherent search's waits).
- [lib/ui/i18n/fftFigure.ts](../../lib/ui/i18n/fftFigure.ts) (3.3, U2a-2): `fft.fig.*`, the figure builder's titles, axis
  labels (units in brackets), legend names and the labels of floors, spans and markers (D25). U2a-3b: registered in English
  by [lib/ui/i18nRegister/fftFigure.ts](../../lib/ui/i18nRegister/fftFigure.ts), which the scene's chunk imports, so
  they are not in the first load.
- [lib/ui/i18n/fftShell.ts](../../lib/ui/i18n/fftShell.ts) (U1c-1): `fft.shell.*` (panels, toggles, splitters, status);
  U1c-2b: `fft.dock.*` (tabs, open, no spurs), `fft.toolbar.*` (views, Show, Export), `fft.results.headline`/`all`.
- [lib/ui/i18n/fftResults.ts](../../lib/ui/i18n/fftResults.ts) (5.4, U4b-1): `fft.cond.*` (the conditions under Results)
  and `fft.conv.*` (each metric's convention in words), read by lib/fft/resultsWords.ts; Norwegian in fftResultsNb.ts.
  U6a-1: `fft.results.*` (moved from fft.ts), `fft.table.*` (the Harmonics and Spurs tables' headers, also the stacked
  rows' `data-label`, and a harmonic's overlap) and `fft.m.*` (the metrics' labels, values, units and sub-lines that are
  words: `MetricValue.words`, said by `metricText`).
- [lib/ui/i18n/fftChecks.ts](../../lib/ui/i18n/fftChecks.ts) (U4c-1): `fft.checks.*` counts, levels, title, `fft.fix.applied`, `fft.coh.home`; NB in fftChecksNb.ts. U7e: `fft.checks.C*`, `fft.fix.*` and `fft.look.*` moved to [fftCheckText.ts](../../lib/ui/i18n/fftCheckText.ts) (NB fftCheckTextNb.ts), off the first load (ChecksList).
- [lib/ui/i18n/fftStrip.ts](../../lib/ui/i18n/fftStrip.ts) (U4d-1, D38): the headline strip's first-load words: the rail
  pins (`fft.strip.pin|unpin`), the figures' and presets' names (`fft.strip.fig.*`, `fft.strip.preset.*`), the units and
  the undo labels `fft.undo.strip*`; NB in fftStripNb.ts. [fftStripView.ts](../../lib/ui/i18n/fftStripView.ts): the strip's
  own words (label, sub-lines `fft.strip.sub.*`, reasons `fft.strip.why.*`, Customize… and a tile's menu), registered in
  English by lib/ui/i18nRegister/fftStripView.ts with the strip's chunk; NB in fftStripViewNb.ts.
- [lib/ui/i18n/fftCursors.ts](../../lib/ui/i18n/fftCursors.ts) (U3b): `fft.cursor.*` (the canvas's label, the Cursors
  tab, the status line, the re-bin note); Norwegian in fftCursorsNb.ts.
- [lib/ui/i18n/fftSetup.ts](../../lib/ui/i18n/fftSetup.ts) (U1c-2a): `fft.setup.sec.*` (the sections' names) and the
  column's new field words; U6a-1 moved the older field words (`fft.setup.*`) here from fft.ts.
- [lib/ui/i18n/fftData.ts](../../lib/ui/i18n/fftData.ts) (7.0, A3): `en` with `fft.data.*`, `fft.checks.C14`, `C15`;
  U6a-1: the built-in examples' names and tooltips `fft.preset.<id>` and `.tip`.
- [lib/ui/i18n/fftUndo.ts](../../lib/ui/i18n/fftUndo.ts) (U1b): `fft.undo.*` (buttons, labels, `fft.undo.f.<field>`),
  `fft.session.*`, `fft.link.*`, `fft.results.linkCopiedWithout`.
- P2: each one's `nb` is in its `*Nb.ts` twin; [lib/ui/i18nRegister/fft.ts](../../lib/ui/i18nRegister/fft.ts) (1.0)
  registers the English (the figure's with the scene, above) and loads the twins with `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5).
