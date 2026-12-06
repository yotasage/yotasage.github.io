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
