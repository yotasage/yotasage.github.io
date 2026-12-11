# U5b-2: 40 px targets and the phone's tables

milestones.md U5b-2 (design.md §9 after the plotter's F26 rule; P36, BL307, BL308). Done when: every target at 390×844
is ≥ 40 px in both dimensions (check boxes through their label), nothing scrolls sideways in any sheet, and no check id
shows in any tab. With it **U5 is done**.

## What the page does

- **40 px targets (P36).** One rule in FftShell.module.css's phone part (`.shell[data-mode='phone']`, so below 768 px
  only) gives every button, select, summary, link, tab, option, switch, menu item and `tabindex=0` in the shell a
  `min-width` and `min-height` of 40 px, fields 40 px of height, and a check box or radio its label's 40 px
  (`label:has(> input)` as a flex row). It covers the title bar (home, Theory, the theme switch, EN/NB, the palette,
  the settings), the top bar (the view menu, Undo, Redo, More: 40 px, were 36), More and its Show and Export menus, the
  view menu, the plot's legend and chips, the sheets with every section, list (PlSelect's options are in place, inside
  the shell), the Coherent setup dialog, the dock's tabs and tables, Theory and the bottom bar (3 px above its buttons
  now, so they are 40 px, were 39). `min-*` wins over the components' fixed `height`, so no shared component changed
  (nothing under `components/Plotter/` or the plotter's styles).
- **Drawn as before, hit at 40 px** where a 40 px drawing would cover the plot or the rows: the plot's chips (the 20 px
  pill is the chip's `::before`, the row moved 10 px down so the pills stay where they were), Results' "i" (the 19 px
  ring is its `::before`, negative margins keep the row's layout) and the links in running text (Theory's citations
  and DOIs, the Window figures' source: `padding: 13px` with `margin: 0 -13px`, so the text sets as before; every
  `a[href]` but the skip, home and Simulation setup links, which are the page's only other links).
- The theme switch's well lost its 2 px padding on the phone so the title bar's second row stays one target high
  (two rows: 85 px); the plot's share of 390×844 on arrival is 76.1 % (79.0 % before; at least 60 % asked).
- **The tables (BL308).** Below 600 px the dock's Harmonics and Compare tables are stacked rows (`.stackTable` in
  Fft.module.css, after P35's Figures of Merit): the row's name across (`data-head`: the order; Compare's colour and show
  box with the dataset's name), then each value under its column's name (`data-label`, shown by `::before`; the
  header words as they are, U6 translates them), two to a line; a wide cell (`data-wide`: Compare's Checks, a pending
  row) takes the line. The header row stays for screen readers only. The Spurs table (4 columns) fits 390 px and is
  unchanged. Every value of both tables is still shown.
- **Compare's Checks in words (BL307).** The cell says the count in Results' words ("All clear", "1 to look at",
  "3 to look at") and under it each check's level (Note, Warning, Error, coloured as in Results) and finding, the same
  words as the checks list (`checkWords`, now exported by ChecksList.tsx); the id is only in `data-check`. On wide
  layouts the column is 16–26 rem wide and its findings wrap. The show box is now a label with the row's swatch, so it
  is a 40 px target on a phone.
- **Wide layouts unchanged:** every rule is under `[data-mode='phone']` or below 600 px. Screenshots at 1440×900 and
  in Norwegian at 1280×800 before and after this step are byte for byte the same.

## Checks

- Area `phone` (13 checks, 1 note; was 11 and 2):
  - `smallTargets` (in the page) lists every shown target under 40 px in either dimension, named with its size, in
    the shell and any dialog, listbox or menu; it runs in every state of the reach walk, which now has 44 (the Window
    field's list open and the Coherent setup dialog added). New check: none under 40 px in any state, naming each with
    the state that showed it. Before this step's CSS: **173** distinct targets under 40 px (21 on arrival, the rest in
    More, its menus, the view menu, the sheets, the legends, the dock's tabs, Theory's citations); after: **none**.
  - A table scrolling sideways inside its own box now counts as sideways scroll (`isSideways`), so the sheet check
    and the walk's "nothing scrolls sideways" fail on it; U5a's NOTE (BL308) is gone. Before: the Harmonics table
    409/374 px and Compare 898/374 px failed both; after: none in 44 states.
  - New `tables`: two starters opened (three datasets), the dock's Harmonics and Compare tables at 390 px are stacked
    rows (header for screen readers only), nothing scrolls sideways, every value under its column's name (the
    `::before` equals `data-label`), inside the sheet, Compare's Checks in words with no id, every target 40 px.
  - The title bar's two rows of 40 px targets: at most 88 px (was 80 for two rows of 28 px controls); a third row would
    be 120.
- Area `numbers`: a 36th state, the Compare tab with every example opened (several rows with checks), so its check-id
  rule (`CHECK_IDS`) covers Compare's Checks column; run against this step's page with the old CompareDock.tsx it
  fails on "C1", "C1, C4".
- Area `compare`: the phone check clicks the overlay toggle as a visitor would (it clicked it in the DOM because the
  target was too small).

## Numbers

- `npm run typecheck`, `npm test` (988 pass), `npm run check:repo` pass; `npm run build:export` passes (68 routes).
- Harness `npm run check`: 458 PASS, 0 FAIL, 1 XFAIL (E2).
- Harness `npm run ui`, whole: **246 PASS** (244 before; area `phone` 13 checks, was 11), 0 FAIL, 0 XFAIL. Area `phone`
  measured 1959 targets over its 44 states, none under 40 px (173 distinct ones under 40 px before the CSS); no
  sideways scroll in any state (the Harmonics table 409 px and Compare 898 px in a 374 px box before).
- `npm run perf` (5 runs, against `next start`): **B-PHONE** median p95 5.9 ms (p95 over the runs 6.1 ms; U5b-1 5.3),
  budget 16 ms; **B-SETTING** median 206 ms (worker 194, page 12.0 ms; one run of 287 ms on a busy machine);
  B-HOVER median 1.4 ms; B-PAN median 1.6 ms. Unchanged rows: B-OPEN-WAV OVER (median 1.55 s, ≤ 1.5 s; earlier runs
  1.37–1.67 s), B-JS XFAIL [P2] 267.5 kB (this step adds CSS and a few attributes, no JavaScript module).

## For U6

- The table header words (Order, Ideal freq, Folded freq, Zone, Level (dBc), Overlap; Dataset, fs, N, Window, the
  metric labels, Checks) are English in DockTables.tsx and CompareDock.tsx, also as the stacked rows' `data-label`;
  translate both together.
- The plot's chips row clips the chips that do not fit at 390 px (SFDR and THD on the example; `.chips` has
  `overflow: hidden` since U3c): their values are in Results; a wrap or a scroll would cover more of the plot.
- The active starter button (e.g. "12-bit ADC (Diff)") has white text on the light accent wash in the Light theme:
  low contrast, seen in the screenshots before and after this step (not changed here).
- The legend's entries are 40 px rows on a phone, so a legend of three entries is about 120 px high.
- docs/fft/modules-page.md (40.7 kB) is now an index with the styles and words and three parts
  (modules-page-shell.md, modules-page-plot.md, modules-page-panels.md); modules-harness.md (39.5 kB, reached 40 kB with
  this step's lines) is split the same way: the `npm run ui` areas are in modules-harness-ui.md.
