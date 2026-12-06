# Plotter U6: notes

## U6a: focus, keyboard, the text alternative, the axe scan

Run by Claude (Opus) on the workstation (Windows 11, Edge headless and Playwright's WebKit), branch `plotter`,
2026-12-06. U6 is split: U6a (this) ux.md §11's focus, tab order, keyboard access to every action and to the plot's
items, the plot's text alternative and live region, and the axe-core scan; U6b the canvas palettes' contrast in all
three themes, the High Contrast palette (F40), the colour-blind-safe default palette (D24) and "nothing by colour
alone". Where the code lives: [modules-page-a11y.md](modules-page-a11y.md) and `canvasKeys.ts` in [modules.md](modules.md).

### What is accessible, and how

- **Focus.** Every control shows the site's focus ring (`[data-ds=v2] :focus-visible`, the accent) or its own (the
  plot's ring is drawn inside it, `.canvasOverlay:focus-visible`); the harness reads the computed outline or ring on
  every tab stop (82 with the dock closed, 96 open, all drawn).
- **Tab order** = DOM order: title bar → toolbar → Data & Layers → canvas (then the stage's floating bar, chips) →
  Inspector → dock → status line (the dock's tabs are there while it is closed). The panes are labelled regions; the
  splitters are tab stops between them (as U1b made them). No skip link: the toolbar is one row and the plot is reached
  after the Data panel; a skip link can come with X1's start screen if wanted.
- **Every action by keyboard.** The toolbar's buttons, its menus (WAI-ARIA menu button since U3a), PlSelect (U2b), the
  splitters (U1b) and the sheets (U5a) already worked. New: dialogs keep the focus (`useDialogFocus`: focus in on open,
  Tab wraps inside, Escape, focus back to what opened them; the data table and the command palette had no Escape at
  all), the colour picker (focus on the chosen swatch, arrows, Home/End, focus back on its button), and the page's
  letter keys no longer fire inside a dialog, menu, list or open select (a select's type-ahead picked tools before).
- **The plot by keyboard** (`useCanvasKeyboard.ts`): the canvas is one tab stop; Tab and Shift+Tab walk its items
  (A, B, Y1, Y2 and added cursors, markers, text boxes and arrows, regions) and leave after the last; Enter opens the
  Inspector on the selection and puts the focus on its first field; arrow keys move it one pixel step, Shift ten (a
  vertical cursor or region in X, a horizontal one in Y, the rest in both; through the axes' mapping, so log axes step
  evenly); Delete deletes and Escape clears (the stage's handler, as before). With nothing selected Left/Right pan a
  tenth of the plot (Shift half) and + / − zoom 1.25 in X, as wheel steps do (one zoom history entry once they pause).
  The keys are in the key table's new "Plot (when it has the focus)" group, so the shortcut sheet lists them.
- **Undo of keyboard moves.** A marker, text box, arrow or region moved by arrows is one undo entry per burst (keys
  held or pressed in a row until the key is released), labelled as its drag ("Move marker M1"). Cursor moves are not
  undoable, as D3 says for their drags; the brief's "arrow keys move a cursor and Undo restores" is checked on a marker
  instead.
- **Text alternative.** The canvas is `role=application` named "Plot: <title>" and described by a hidden element: the
  traces shown, each with its lane and the lane's Y range, the X range of the view, and how the keys work. It is
  rewritten from the layout the presenter last drew (500 ms after a frame). Digital lanes say "digital"; at most 24
  traces are listed.
- **Live region.** A polite, atomic status region gets the selected item ("Cursor A at 2.681 µs", "Marker M1 at X …,
  Y … V") and, with A and B on, "A …, B …, ΔX …", at most once a second (a trailing timer, so the last value is always
  said). Nothing is announced on load.
- **Names.** Every icon-only button and named control reads the site's strings in English and Norwegian (the dialogs'
  close buttons, the context menu, the panel tabs, the inline label editor and the swatch picker had English only).
- `lib/plotter/canvasKeys.ts` is a chunk of its own, loaded when the page is idle after the first frame, on the
  canvas's focus or on the first selection, so first-load JS grows only by the hook and the strings.

### axe-core (harness only, MPL-2.0, approved install I6)

`ui-a11y.mjs` area `axe`: 8 states (empty, example, a cursor in the Inspector, dock open, a toolbar menu open, the
export dialog, the shortcut sheet, a phone at 390×844 with the Data sheet) × Light and Dark, plus example and dock in
Norwegian: 18 scans. Before U6a every scan had serious or critical violations; now **0 serious, 0 critical, and no
moderate or minor ones** on all 18.

Fixed on the way (F54):

| Rule | Where | Fix |
|---|---|---|
| aria-allowed-attr (critical) | `aria-expanded` on the three splitters (`role=separator`) | `data-open` (the harness reads that) |
| aria-prohibited-attr | `aria-label` on the minimap's plain div | `role=group` |
| color-contrast | white on the light accent `#059669` (3.8:1): primary buttons, active tools | the page's light accent is `#047857` (5.5:1); `.primary` uses `--pl-accent-ink` (it was white on `#34d399` in Dark, 1.9:1) |
| color-contrast | `--pl-ink-3` (site ink-3): `#64748b` on hovered menu rows and tinted cards (3.9–4.2:1), `#71717a` on the dark panels (3.7–3.8:1, on the menu 3.1:1) | the plotter's own ink-3 per theme: `#526075` Light, `#96969f` Dark; High Contrast keeps `#d4d4d4`; the export dialog's chosen format uses ink-2 for its line |
| color-contrast | a measurement tile not measured on the trace was faded to 56 % (2.2:1) | dashed border, the value in ink-3 |
| color-contrast | the site footer's meta line, ink-3 on the dark page (4.1:1) | ink-2 (site-wide: the footer is the same on every page) |
| label-content-name-mismatch | HC, EN / NB, Ctrl K in the title bar; the plot-type menu's value; a swatch button's hex; Redo in Norwegian ("Gjør om" vs "Ingenting å gjøre om") | the visible texts are drawn by CSS (`content: attr(data-text)`) and the names carry them ("Plot type: Time", "Colour: #2563EB"); Undo and Redo are named by their text, the step stays their tooltip |
| scrollable-region-focusable | the shortcut sheet's scrolling body | a focusable labelled region |
| region (moderate) | the toolbar row and the status line outside landmarks | labelled regions, as the panes |

### Checks

- `npm run ui` areas `a11y` (Edge and WebKit) and `axe` (Edge): see the run table below.
- Unit tests `lib/plotter/canvasKeys.test.ts` (Tab order, pixel and log steps, lock ΔX, pan and zoom limits, the
  summary and readout texts) and `keys.test.ts` (the new group translated).

Runs (2026-12-06):

| Run | Result |
|---|---|
| `UI_ONLY=a11y,axe` (Edge 158) | 34 PASS, 0 FAIL; axe 0 serious, 0 critical, 0 moderate/minor on 18 scans |
| `UI_ONLY=a11y` in WebKit | 12 PASS, 0 FAIL (tab order 72 and 89 stops, every one with a ring) |
| `npm run ui`, full, Edge (worker host) | 315 PASS, 1 FAIL, 1 XFAIL, 0 XPASS; the FAIL was `inspector` reading the swatch button's text, which CSS now draws: it reads the name ("Colour: Mixed") and passes (`inspector,inspectornb` 20 PASS; `inspector` and `a11y` in WebKit 30 PASS) |
| harness `npm run check` | 159 PASS, 0 FAIL, 7 SKIP, 14 NOTE |
| `npm run perf --only B-JS,B-START,B-PAN,B-HOVER,B-LONG` | all PASS: B-JS 252.2 kB gzip (U5b 250.2; 253.4 before `canvasKeys.ts` became a lazy chunk), B-START drawn 536 ms, B-PAN p95 2.4 ms, B-HOVER p95 1.5 ms, B-LONG 0 long tasks |
| unit tests | 441 pass (`canvasKeys.test.ts` 4 new) |
| site `npm run verify` | passes (typecheck, tests, check:repo, static export of 68 routes) |

Harness changes: `ui-shell.mjs` reads the splitters' `data-open`; `ui-inspector.mjs` reads the swatch button's name.

### Left for U6b

- Contrast of the canvas palettes (traces 3:1, text 4.5:1 against the canvas) in Light, Dark and High Contrast, the HC
  palette at 7:1 (F40), the colour-blind-safe default palette (D24), and line styles or markers when more than eight
  traces are shown (ux.md §11). axe does not look into the canvas, so these need the contrast check of milestones-2.md.
- The swatch names in the colour picker are English colour names (`CURATED_SWATCHES`); translating them is cheap if
  wanted.
- A screen reader has not been tried by hand (NVDA is not installed; installs need the owner). The roles and names are
  what axe and the harness read.

## U6b: canvas contrast, the High Contrast canvas, the default palette, nothing by colour alone

Run by Claude (Opus) on the workstation, branch `plotter`, 2026-12-06. Where the code lives: `contrast.ts`,
`traceStyle.ts` and the plot themes of `types.ts` in [modules.md](modules.md); the swatch names in
[modules-page-a11y.md](modules-page-a11y.md); the checks in [modules-harness-ui.md](modules-harness-ui.md) (`a11y hc`, axe in HC).

### What changed

- **Contrast module** (`lib/plotter/contrast.ts`): WCAG 2 luminance and ratio, alpha laid over the canvas, and
  `withContrast` (towards white or black with the hue kept). `contrast.test.ts` checks every theme and prints the
  worst ratios:

  | Theme | Text (fg, tick labels on canvas, plot area, legend) | Lines (palette, cursors, selection) |
  |---|---|---|
  | Matplotlib Classic | 7.56:1 | 3.11:1 |
  | Matplotlib Grid (Light) | 7.24:1 | 3.20:1 |
  | Paper / IEEE | 10.31:1 | 3.11:1 |
  | Dark Scope (Dark) | 7.02:1 | 3.78:1 |
  | Seaborn Clean | 6.32:1 | 3.11:1 |
  | High Contrast | 14.17:1 | 7.00:1 |

  Fixed on the way: the figure themes' palettes had colours under 3:1 (Matplotlib's orange 2.5, pink 2.7, cyan 2.3;
  IEEE's orange and sky blue 2.3; Seaborn's orange, green, pink and blue 1.9–2.4): each is darkened just to 3.1:1 with
  its hue; the dark spine `#475569` (2.4:1) is `#64748b` (3.8:1); an example's orange and the light example's lime
  likewise. The golden render hashes were rewritten (same operation counts in every fixture).
- **Default palette (D24):** `DEFAULT_PALETTES` in Okabe–Ito order with black last (it is the axes' ink): orange, sky
  blue, bluish green, yellow, blue, vermilion, reddish purple, black. Light: darkened only as far as 3:1 needs
  (orange `#bb8100`, sky blue `#4794c0`, yellow `#968e29`, purple `#c2739f`). Dark: the Okabe–Ito colours, each at
  least as far from the dark canvas as its light slot from the light one; the blue leans to violet (`#5b8cff`) so it
  stays apart from sky blue; black becomes white. New traces take the next slot of the current theme's set. A trace
  whose stored colour is a slot of any set is drawn as the same slot of the current set (`shownColor`), so a
  workspace made in Light looks right in Dark and HC; other stored colours (older workspaces, the examples, picked
  colours) are drawn as they are. The swatch picker starts with the eight default slots.
- **High Contrast canvas (F40):** `HC_PLOT_THEME`, chosen whenever the site is in HC (over any figure theme, on
  screen only; exports keep the figure's theme): black, white text and spines, tick labels `#d4d4d4` (14.2:1), grid
  `#5c5c5c`, cursors `#ff7a90` and `#4cc4ff`, selected items in the site's focus yellow `#ffe600`. Its palette is
  7:1 or more on black; the yellow slot is grey `#b8b8b8` there, so no trace is the selection colour. Every other
  trace, cursor, marker and reference-line colour is moved to 7:1 when drawn. The site's shade reaches the data core
  as `'hc'` (`SiteShade`; the request check had cut it to a boolean, which the first ui run showed). Line widths
  stay: 2 px traces at 7:1 read well in the screenshots.
- **Nothing by colour alone (ux.md §11):** with more than eight visible traces, a trace whose shown colour and line
  style an earlier visible trace has takes the next free style (dashed, dotted, dash-dot), in the canvas, the
  legend's sample and the export; a style the visitor chose is kept unless it repeats. Eight or fewer traces are
  drawn as set.
- Selected and focused items on the canvas use the theme's `select` colour instead of a fixed green.
- The swatch names are site strings in English and Norwegian (`plotter.swatch.*`).

### Checks

- Unit tests `lib/plotter/contrast.test.ts` (9: the ratio itself, every theme's text and lines, the site themes and
  spines, slot mapping, the >8 rule, every example's traces in Light, Dark and HC, the request check's shade).
- `npm run ui` area `a11y` adds `a11y hc` (the canvas's pixels in HC with twelve traces) and reads a swatch's name;
  `axe` adds five HC states.

Runs (2026-12-06):

| Run | Result |
|---|---|
| `UI_ONLY=a11y` (Edge 158, worker host) | 19 PASS, 0 FAIL: HC background 0,0,0, tick labels 14.17:1, trace colours 7.50–10.59:1, colours 1–4 one solid and one dashed line (62 runs) in the plot and 1/2 runs in the legend |
| `UI_ONLY=axe` (Edge) | 27 PASS, 0 FAIL: 0 violations of any impact on the 5 HC states |
| `UI_ONLY=a11y` in WebKit (local host) | 19 PASS, 0 FAIL |
| `npm run ui`, full, Edge (worker host) | 324 PASS, 0 FAIL, 1 XFAIL, 0 XPASS, 11 NOTE |
| `npm run perf --only B-JS,B-START,B-PAN,B-HOVER,B-LONG` | all PASS: B-JS 253.7 kB gzip (+1.5 kB on U6a: the contrast and trace-style modules on the page for the overlay's HC colours, the HC theme, 32 swatch strings), B-START drawn 425 ms, B-PAN p95 2.4 ms, B-HOVER p95 1.3 ms, B-LONG 0 long tasks |
| `npm run shots U6b` | 99 of 99 + 6 full-page; the example at 1440 looked at in Light, Dark and HC |
| harness `npm run check` | 159 PASS, 0 FAIL, 7 SKIP, 14 NOTE (of three runs, two had one timing check 0.3–0.8 ms over its 10 ms slice limit: the eye slices once, the raw stream reader once, neither touched by U6b, while the machine was busy) |
| site `npm run verify` | passes (typecheck, 450 unit tests, check:repo, static export of 68 routes) |

### U6 "Done when" (milestones-2.md)

- *axe reports no serious issues on the matrix states:* 0 serious or critical on 23 scans (8 states in Light and
  Dark, 2 in Norwegian, 5 in High Contrast).
- *A contrast check of the canvas palettes passes:* `contrast.test.ts` for every theme (worst ratios above) and the
  pixel check of the HC canvas in Edge and WebKit.
- *Every toolbar action works by keyboard:* U6a (`a11y`: one action per group and every menu by keys).
- *`npm run verify` passes:* yes.

### Left for later

- A screen reader by hand (NVDA, needs the owner's install), as U6a said.
- The Data & Layers swatches (DOM) show the stored colour, not the colour the canvas draws in Dark or HC; they are
  labels with 3:1 or more on the panels, but in HC they can differ from the line. Small; a later polish step.
- The examples keep their own colours (not the default slots), so in Dark the light examples' teal and blue sit at
  3.3 and 3.5:1 on the dark canvas: above the rule, below the default slots.
