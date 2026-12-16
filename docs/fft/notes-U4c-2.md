# Notes from step U4c-2: shared controls and tokens (P50's rest)

Step U4c-2 of [milestones.md](milestones.md) ("U4: One home per control"), the last part of U4. Done when: no inline
style (other than CSS custom properties set from data) and no native `<select>` is left in `components/Fft/`,
checked by the harness. **U4 done.**

## 1. What was done

- **Inline styles.** The 20 JSX `style={{…}}` props of `components/Fft/` are gone or are custom properties:
  - The right-aligned headers of the dock tables (Harmonics, Spurs), the Cursors tab's A and B, the Markers tab, the
    Compare table and the Theory panel's window table take `.numHead` (`.table th.numHead`, Fft.module.css); the
    Markers tab's left-aligned "Name" header needed nothing (the table's default).
  - Results' setup name field (the one with `padding: 3px 7px; font-size: 0.74rem` inline) takes `.inputSmall`.
  - The chips (PlotChips) give the plot area's left, bottom and width as `--area-l`, `--area-b`, `--area-w`; the
    6 px, 4 px and 12 px insets are in FftPlot.module.css's `.chips` (`calc()` on the custom properties).
  - The legend (PlotLegend) gives its place and the plot theme's look as `--lg-right`, `--lg-top`, `--lg-bg`,
    `--lg-line`, `--lg-ink`; its drag writes the place with `style.setProperty` (it wrote `style.right`/`top` before);
    a swatch's colour is `--sw` (set only when the series is shown; a hidden one is `currentColor`, the legend's ink, as
    before) and its dash `data-dashed`.
  - The Compare table's swatch colour is `--sw` (FftPanels.module.css `.swatch`).
- **The canvas's hand** (Pan tool, Space held, a pan drag) was written as `style.cursor` in usePlotPointer, usePlotKeys
  and usePlotView; it is `data-hand="grab|grabbing"` on the canvas now, read by `.plotCanvas[data-hand]`.
- **Native `<select>`:** none was left in `components/Fft/` (U1c-2a moved Data & Setup's lists onto the plotter's
  `PlSelect`, and nothing added one since), so nothing was swapped; the harness now keeps it so.
- **Tokens in the FFT's style modules** (Fft, FftPlot, FftWindow, FftCoherent; FftPanels, FftShell and FftSetup were on
  tokens since U1c): 80 declarations moved onto `--pl-*`:
  - font sizes a text token fits: 0.69–0.72 rem and 11 px → `--pl-text-s` (11 px); 0.73–0.76 rem and 12 px → `--pl-text-head` (12 px, used as the 12 px step of the type scale, not only for heads); 0.78 rem and 0.8 rem →
    `--pl-text-m` (12.5 px). The largest change is 0.52 px (0.72 rem → 11 px); tables read 12.5 px instead of 12.8 px and their heads 12 px
    instead of 11.7 px. 0.72 rem (`.btnSmall`, a Window strip label, a Coherent setup caption) first went to 12 px, the
    nearer token by 0.04 px: the toolbar's Undo and Redo (`btn btnSmall`) then grew 2 px each and the dock area's
    "NB 1280 px: the toolbar is one row on every plot view" failed on Spectrum (67 px, two rows). On 11 px it is one
    row again (40 px): the Norwegian toolbar at 1280 px has almost no slack, which U5 should know.
  - spacing (`padding`, `margin`, `gap`) of 4, 8, 12 and 16 px → `--pl-space-1…4`, also inside shorthands
    (`7px var(--pl-space-2)`).
  - radii of 8 px → `--pl-radius-s` (12 and 16 px did not occur).
- **Dead rules removed:** `.shellWide`, `.datasetMeta` (Fft.module.css), `.compareSelect` (FftWindow.module.css) and
  `.badgeButton` (FftCoherent.module.css; the f₀ coherence button of the old KPI strip) were used nowhere.

## 2. What stays, and why

- **Custom properties set from data** (allowed by the done-when): `--area-l|b|w` (PlotChips), `--lg-right|top|bg|line|ink`
  and `--sw` (PlotLegend), `--sw` (CompareDock), and FftShell's `style={L.style}`, the shared shell's `--sh-left|right|
  dock|rail` from `components/Plotter/useShellLayout.ts`.
- **Overlay geometry written outside React.** The hover (usePlotHover), cursors A and B (usePlotCursors), the selected
  marker's ring (usePlotMarkers), the zoom box (usePlotPointer) and the canvas's CSS size (PlotStage) write
  `el.style.transform`, `width`, `height`, `left`, `top`, and the plot theme's `color`, `background` and the badge
  `font` (the canvas's own, so the badge measures as drawn) straight to their elements on every pointer move, the
  plotter's pattern for the hover budget (B-HOVER). They are values from data, the same kind as the custom
  properties; moving them through custom properties would add a style recalculation per move for no change on
  screen. The harness pins them: each file may write only its listed properties (`OVERLAY_WRITES` in
  `check-style.mjs`), and any other file writing `.style.<prop>` fails.
- **Sizes left as numbers** (80 declarations in the four modules), where no token fits:
  - borders, outlines and their offsets (1–2.2 px), the hover dot, cursor dots, ring and swatch sizes (7–28 px), and
    the half-pixel centring margins: drawing details, not spacing;
  - spacing of 1, 2, 3, 5, 6, 7, 9, 10, 14, 18, 20 px (6 px is the most common, ten gaps): no token between 4 and
    8 px, and snapping them would move the layout, which this step must not do;
  - radii of 3, 4, 6, 7, 10 px and the pill's 999 px (no `--pl-radius-*` of those sizes; the plotter's own modules keep
    the same small radii);
  - font sizes outside the text tokens: 0.62 rem and 0.68 rem (the smallest captions, 9.9 and 10.9 px; 0.68 rem is
    0.1 px from `--pl-text-s` but the 0.62 rem it pairs with has no token), and 0.85–1.05 rem (titles and the
    Theory panel's prose, 13.6–16.8 px, above `--pl-text-m`);
  - the page's widths (`max-width: 1360px`, the old grid's 330 px column, the Theory drawer's 480 px, Coherent setup's
    560 px) and the `rem` sizes of the Theory prose's measure.
  U5 (phone) and U6 (accessibility, High Contrast) may revisit the small sizes; a `--pl-space-1-5` (6 px) token would be
  a plotter change for both studios, not taken here.

## 3. Checks

- **New group `style`** in the harness's `npm run check` (`scripts/harness/fft/check-style.mjs`, P50, 5 rows): the
  scanners on planted text (6 forms caught, 4 let through), then no native `<select>`, no inline style but custom
  properties, `.style.<prop>` writes only by the listed overlays, and no font size a `--pl-text-*` token fits written as
  a number in `styles/Fft*.module.css`. On the files as they were at `5e4c1956` the scanners find 26 problems in the sources (CompareDock 4, MarkersTab 4,
  PlotLegend 4, TheoryPanel 4, CursorReadout 2, DockTables 2, usePlotPointer 2, PlotChips, ResultsAndChecks,
  usePlotKeys and usePlotView 1 each) and 37 font sizes in the style modules; now none. `node check-style.mjs` runs it alone.
- The studio token check (`scripts/harness/plotter/check-tokens.mjs`, in `check:repo`) passes.
- `npm run typecheck`, `npm test` (986 pass, 0 fail), `npm run check:repo` and `npm run build:export` pass.
- `npm run check` (harness): 458 PASS, 0 FAIL, 1 XFAIL (E2) (453 and the group `style`'s 5).
- `npm run ui` whole: 219 PASS, 0 FAIL, 0 XFAIL (the run before the 0.72 rem fix in §1: 218 PASS, 1 FAIL, the NB
  toolbar at 1280 px).
- `npm run perf`: B-SETTING median 206 ms, p95 208 ms (page 11.7–12.2 ms; U4c-1: 209 ms); B-HOVER p95 1.3–1.4 ms
  (U4c-1: about 1.6 ms). The page's share and the hover are unchanged: the legend, the chips and the hand moved to
  custom properties and a data attribute, the hover's writes are as before.

## 4. Looks: before and after

Element screenshots at 1440×900 in Dark and High Contrast (the page follows the site theme) of the Results rail, the
chips (cursors A and B placed and a marker pinned), the dock's Harmonics, Spurs, Window, Cursors, Markers and Compare
tabs (three datasets, the overlay on), the legend, the Results rail with three datasets, and the Theory panel and its
window table, taken from a dev server before and after the change and compared pixel by pixel (a scratch script, not
kept):

- **Identical:** the chips, the legend and the Results rail, in both themes (the place, colours and dash now come
  through custom properties and `data-dashed`, to the pixel).
- **Changed, the token sizes:** every dock table and the Theory table: body text 12.5 px instead of 12.8 px and the
  heads 12 px instead of 11.7 px (the Theory table 493×299 instead of 485×304); the small buttons (Undo, Redo, "Export comparison LaTeX", the checks' fix buttons) 11 px instead of 11.5 px; the
  Window strip's captions. Side by side the tables read
  the same; the text is a hair smaller or larger, no column or row moved out of place.
- Nothing else differs; High Contrast's colours are unchanged (no colour was touched).

## 5. For U5 and U6

- The toolbar at 1280 px in Norwegian fits in one row with almost no slack (§1): anything that widens it (a larger
  button font, a longer word) wraps it on Spectrum.
- The FFT's own modules use `--pl-text-s|head|m` and `--pl-space-*`; a phone size for them (U5) can be set on the tokens
  per breakpoint in one place rather than per rule.
- New page code must keep to the group `style`: put a value from data in a custom property and read it in the module's
  CSS, use `data-*` attributes for states (as `data-hand`), and the plotter's `PlSelect` for a list. A new overlay that
  must write geometry per frame goes into `OVERLAY_WRITES` with its properties.
- BL307: the Compare tab's Checks column still lists check ids ("C1, C9") where Results writes the checks in words
  (P18's rest, seen in this step's screenshots); words are U6's.
