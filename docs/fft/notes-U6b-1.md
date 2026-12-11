# Notes from step U6b-1: keyboard and screen reader (ux.md §9, P37–P40)

**Done**: milestones.md U6b-1. The plot is a tab stop with a role, a name and a text alternative, its arrow keys move
the active cursor, and a polite live region says the cursors' or hover readout at most once a second; the view tabs are
real tabs over the plot as their panel; every control has a name; the dialogs and popovers take the focus, Escape
closes them and gives it back; the Tab order follows ux.md §9 with a focus ring on every stop in the three themes. axe-core
finds no serious or critical violation in any state of the screenshot matrix (colour contrast left to U6b-2). Where the
code lives: [modules-page-a11y.md](modules-page-a11y.md); the checks: area `a11y` in
[modules-harness-ui.md](modules-harness-ui.md).

## 1. What changed on the page

- **The plot (P37).** The canvas is `role=application`, named "Plot: <the figure's title>" ("Plott: …"), one Tab stop,
  described by a hidden element: the title, "Tone at 25.1 MHz, −0.50 dBFS", "Figures:" with the rail's six headline
  rows exactly as they read (SNR, SINAD, ENOB, SFDR, THD, f₀), "Harmonics:" H2 on with folded frequency and dBc as the
  dock's table (≤ under the noise, the overlap or "left out"; nine at most, then "and n more"), then the keys. It is
  renewed with the result, the view and the language, never on a hover or a cursor move (`lib/fft/plotSummary.ts`).
  The arrow keys on the focused plot move the active cursor one bin, Shift ten (there since U3b). The live region
  (`role=status`, polite, atomic, not seen) gets the status line's cursor readout ("A 25.1099 MHz −133.51 dBFS", with B
  the Δ and the band) or, when only the hover changed, the hover readout, at most once a second with a trailing timer;
  nothing on load, not the idle hint (`usePlotLive.ts`, a MutationObserver on the status line's readout place, so the
  hover's and the cursors' code is untouched).
- **Tabs (P38).** The view tabs control `#fft-plot-panel` (the plot's box, `role=tabpanel`, labelled by the chosen
  tab); arrows, Home and End move the focus with one roving Tab stop, Enter or Space chooses. Manual activation on
  purpose: a view change is an undo entry, and Window opens the dock, so walking the tabs must not do either. On a
  phone the views stay a menu (no tabpanel there). The dock's tabs were already WAI-ARIA tabs that choose as they move;
  their panel is now a Tab stop so a tab that holds only a table scrolls by keys.
- **Names (P40).** The compare checkboxes were named since U1c-3a. New: the setups' name field ("Name of the setup to
  save" / "Navn på oppsettet som lagres"); Undo and Redo are named by their text (axe found "Gjør om" against the name
  "Ingenting å gjøre om" in Norwegian), the step stays their tooltip and description.
- **Dialogs and popovers (P39).** Checked by keys: the Coherent setup (modal: focus in, Tab kept inside, Escape, focus
  back), Customize…, a tile's ⋮ menu, the meter view (the focus stays on its toggle in the meter view, the rest of the
  stage inert, Escape gives the plot back), the Show and Export menus (disclosures: the first Tab goes in, Escape gives
  the focus back), the phone's sheets. Changed: More now puts the focus on its first control when it opens, and a
  button in it that acts closes it with the focus on More; the phone's view menu gives the focus back to its button
  when a view is picked (the picked tab went with the panel, leaving the focus on the page).
- **Found by axe and fixed:** the Theory's links and citations are underlined (link-in-text-block: in Light they
  differed from the prose by colour only), its formula boxes and window table scroll by keys (scrollable-region-
  focusable), its drawer is a `div` (an `aside` may not be `role=dialog`), Customize…'s title is an `h2`
  (heading-order).

## 2. Focus order

Tab from the top: the skip link and the home link, the title bar (Theory, HC, EN / NB, …), the toolbar row (the panel
toggle, the view tabs (one stop), the lists, Show ▾, the view bar, Export ▾, Undo, Redo, the panel toggle), Data &
Setup (every section), the splitter, the headline strip (tiles, ⋮, Customize…, meter, collapse), the plot (canvas,
legend, chips), the splitter, Results (rows' "i" and pins, checks, exports, setups), the dock's splitter, the dock (its
tabs as one stop, its panel), the status line (dock toggle), then the site footer: 133 stops at 1440×900 with the dock
open and every section expanded, each with a drawn focus ring in Light, Dark and High Contrast. The strip sits where it
reads naturally: it is the stage's first row, so it comes after Data & Setup and before the plot, as ux.md §9 now says.
No skip link of the tool's own: the site's skip link goes to the main content.

## 3. axe-core

`npm run ui -- --area=a11y` scans the 13 built states of the screenshot matrix at 390, 1024 and 1440 in Light, Dark
and High Contrast and at 1440 Light in Norwegian (130 scans), and Customize…, a tile's menu, the meter view, the Show
and Export menus and the open dock in the same ten lanes, and the Data & Setup and Results sheets and More at 390 in the
three themes (69 scans): **199 scans, 0 serious, 0 critical** (colour contrast not judged).

| Rule | Impact | Where | Now |
|---|---|---|---|
| label-content-name-mismatch | serious | Redo in Norwegian, every state at 1440-light-nb | named by its text |
| scrollable-region-focusable | serious | the dock's panel (dock open, every size); the Theory's formula boxes and window table | Tab stops |
| link-in-text-block | serious | the Theory's citations, Light at 390 and 1024 | underlined |
| aria-allowed-role | minor | `aside#fft-theory` with `role=dialog` | a `div` |
| heading-order | moderate | Customize…'s `h3` | `h2` |
| empty-table-header | minor | the Compare table's checkbox column (`compare-3`, 10 scans) | left: BL310 |
| color-contrast | serious | 147 of 199 scans (Light 79 with the NB lane, Dark 34, High Contrast 34) | U6b-2's (NOTE) |

The matrix's `compare-3` state could not be reached in Norwegian (it looked for the examples' English names): it opens
them by their test ids now, in shots.mjs too, so the NB shot of `compare-3` exists again.

## 4. Counts

- `npm run typecheck`, `npm test` (1037 pass, 0 fail, 2 skipped; new: plotSummary.test.ts, 3 tests),
  `npm run check:repo`, `npm run build:export` (68 routes): pass.
- `npm run check`: 461 PASS, 0 FAIL, 1 XFAIL (E2).
- `npm run ui` (whole): **335 PASS, 0 FAIL, 0 XFAIL**, 10 NOTE (U6a-2: 293); area `a11y` 42 PASS, 3 NOTE, about
  100 s. The first whole run had area `phone` stop on a click that timed out after 60 s while the machine was loaded;
  `phone` alone passed three times and the whole run again passed every row.
- `npm run perf -- --budget=B-JS,B-SETTING,B-HOVER,B-START` (5 runs): **B-JS 250.8 kB** of 251.5 (U6a-2: 249.2; the
  text alternative, the live region's hook and the tabs' keys are in the first load), B-SETTING median 229 ms,
  B-HOVER p95 1.8 ms (the live region adds no work to a hover frame but one mutation record), B-START 268 ms.

## 5. For U6b-2

- axe's colour-contrast findings are in the `a11y` area's NOTE ("axe: colour contrast"), by scan with the first pairs:
  e.g. `#0284c7` on `#e1f0f8` 3.51:1 (the footer's cite button, Light), the view tabs' accent text on white 4.09:1
  (Light). Turn the NOTE into a check when the ratios are fixed (U6b-2's done-when), and keep the area's other rows.
- The focus ring probe of the keyboard walk (`installRingProbe`) can give U6b-2 each stop's ring colour against its
  background for the 3:1 non-text ratio: the focused look's outline colour or box shadow is recorded per stop.
- The meter view, Customize…, a tile's menu and the limits are in the axe scans in all three themes (no shot of their
  own in the matrix): U6b-2's contrast check can reuse `EXTRA` in ui-a11y.mjs for its states.
- A screen reader has not been tried by hand (NVDA is not installed; installs need the owner): BL310 notes it.
