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
- Below: the styles and the words.

## Styles and words

- [styles/Fft.module.css](../../styles/Fft.module.css) (10.9; U1c-2a removed the old panels' rules, U1c-2b the KPI
  strip's, the old plot toolbar's, the metric table's and the dock tables' wrapper): the page, the KPI tile classes the
  window strip uses, buttons, tables (U4c-2: `.numHead` for a numeric column's header), `.inputSmall` (the setup name
  under Results), the canvas's `data-hand` cursors, checks, `.stageCard`/`.canvasFill` (edge to edge), `.wait*`, `.lazy*` (P2);
  U5b-2: `.stackTable` (below 600 px a table of stacked rows, BL308) and the phone's 40 px "i" (`.infoBtn` drawn as its `::before`).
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
- [styles/FftShell.module.css](../../styles/FftShell.module.css) (19.4, U1c-1): the shell after PlotterShell.module.css:
  title bar, toolbar row (above the stage for its menus; the plot's part takes what is left, basis 0, so below 1280 px it
  wraps inside itself), grid with `--sh-left`/`--sh-right`/`--sh-dock`, splitters, dock (a flex column: tab strip, then
  `.dockPanel` scrolling), status line, the medium and narrow overlays, the phone part (U5a, U5b-2's 40 px targets:
  modules-page-phone.md),
  the Theory drawer (`.theory` over the Results pane, at
  least 480 px, `[data-wide]` the whole row, fixed over the screen on a phone; `.theoryHead`, `.theoryTitle`,
  `.theoryBody`, `.theoryMeasure` at most 880 px wide).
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
- [lib/ui/i18n/fft.ts](../../lib/ui/i18n/fft.ts) (15.9): `en`, 456 keys `fft.*` (page, workspaces, panels, plot,
  results, checks, received, `fft.coh.*`, `fft.win.*`, theory). New words go into new part files; split in U6.
- [lib/ui/i18n/fftWaits.ts](../../lib/ui/i18n/fftWaits.ts) (1.7): `en` with `fft.wait.*`.
- [lib/ui/i18n/fftFigure.ts](../../lib/ui/i18n/fftFigure.ts) (3.3, U2a-2): `fft.fig.*`, the figure builder's titles, axis
  labels (units in brackets), legend names and the labels of floors, spans and markers (D25). U2a-3b: registered in English
  by [lib/ui/i18nRegister/fftFigure.ts](../../lib/ui/i18nRegister/fftFigure.ts), which the scene's chunk imports, so
  they are not in the first load.
- [lib/ui/i18n/fftShell.ts](../../lib/ui/i18n/fftShell.ts) (U1c-1): `fft.shell.*` (panels, toggles, splitters, status);
  U1c-2b: `fft.dock.*` (tabs, open, no spurs), `fft.toolbar.*` (views, Show, Export), `fft.results.headline`/`all`.
- [lib/ui/i18n/fftResults.ts](../../lib/ui/i18n/fftResults.ts) (U4b-1): `fft.cond.*` (the conditions under Results)
  and `fft.conv.*` (each metric's convention in words), read by lib/fft/resultsWords.ts; Norwegian in fftResultsNb.ts.
- [lib/ui/i18n/fftChecks.ts](../../lib/ui/i18n/fftChecks.ts) (U4c-1): `fft.checks.*` counts and levels, `fft.fix.*`, `fft.look.C1`–`C15`, `fft.coh.home`; NB in fftChecksNb.ts.
- [lib/ui/i18n/fftStrip.ts](../../lib/ui/i18n/fftStrip.ts) (U4d-1, D38): the headline strip's first-load words: the rail
  pins (`fft.strip.pin|unpin`), the figures' and presets' names (`fft.strip.fig.*`, `fft.strip.preset.*`), the units and
  the undo labels `fft.undo.strip*`; NB in fftStripNb.ts. [fftStripView.ts](../../lib/ui/i18n/fftStripView.ts): the strip's
  own words (label, sub-lines `fft.strip.sub.*`, reasons `fft.strip.why.*`, Customize… and a tile's menu), registered in
  English by lib/ui/i18nRegister/fftStripView.ts with the strip's chunk; NB in fftStripViewNb.ts.
- [lib/ui/i18n/fftCursors.ts](../../lib/ui/i18n/fftCursors.ts) (U3b): `fft.cursor.*` (the canvas's label, the Cursors
  tab, the status line, the re-bin note); Norwegian in fftCursorsNb.ts.
- [lib/ui/i18n/fftSetup.ts](../../lib/ui/i18n/fftSetup.ts) (U1c-2a): `fft.setup.sec.*` (the sections' names) and the
  column's new field words; the older field words (`fft.setup.*`, `fft.data.*`) stay in fft.ts and fftData.ts, some
  shortened for the 240 px column.
- [lib/ui/i18n/fftData.ts](../../lib/ui/i18n/fftData.ts) (5.2, A3): `en` with `fft.data.*`, `fft.checks.C14`, `C15`.
- [lib/ui/i18n/fftUndo.ts](../../lib/ui/i18n/fftUndo.ts) (U1b): `fft.undo.*` (buttons, labels, `fft.undo.f.<field>`),
  `fft.session.*`, `fft.link.*`, `fft.results.linkCopiedWithout`.
- P2: each one's `nb` is in its `*Nb.ts` twin; [lib/ui/i18nRegister/fft.ts](../../lib/ui/i18nRegister/fft.ts) (1.0)
  registers the English (the figure's with the scene, above) and loads the twins with `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5).
