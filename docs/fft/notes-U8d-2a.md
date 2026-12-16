# U8d-2a: notes, the tools, the press router and the editor (D43)

milestones.md U8, step U8d-2a of [notes-U8d-research.md](notes-U8d-research.md) §8, after U8d-1
([notes-U8d-1.md](notes-U8d-1.md): the model, the figure, the exports). **Done.** U8d-2b (the Notes list, phone, touch)
and U8d-3 (styling) follow.

## Room first (B-JS)

Measured from the build's script list (15 scripts every time, gzip 9, `.next/server/pages/fft/main.html`):

| State | B-JS | Change |
|---|---|---|
| U8d-1's end | 251.43 kB | 0.07 left |
| (a) the moved callouts checked off the first load | 251.24 kB | −0.19 |
| U8d-2a's first-load parts added (tools, key A, the grips, the part's loader and wait, the mount) | 251.71 kB | +0.47 (over) |
| (b1) the settings link's encoder off the first load | 251.51 kB | −0.20 (still over by 0.01) |
| (b2) the settings link's reader off the first load | 250.72 kB | −0.79 |
| Undo and Redo's names as `aria-label` (the toolbar's room, below) | **250.75 kB** | +0.03 |

`npm run perf` says 250.7 kB: **0.75 kB left for U8d-2b and U8d-3.**

- **(a)** `isLabelId`, `isLabelOffset` and `sanitizeLabels` moved from doc.ts to the new
  **lib/fft/state/labelsCheck.ts**. `sanitizeDoc` no longer reads `labels`; session.ts `checkSession` keeps the raw
  `doc.labels` as `rawLabels` beside `rawNotes`, and notesCheck.ts `withNotes` is now the late check of both (the pinned
  callouts kept only with their markers, as before). autosave.ts `restoreSession` loads notesCheck for a session with
  either; a failed load drops what it held, named `notes` or `labels`. labelEdits.ts (scene chunk) imports the two
  checks from labelsCheck. labels.test.ts reads them through `withNotes`.
- **(b1)** `encodeLink` (and `setupDiff`) moved to **lib/fft/state/linkEncode.ts**, fetched when the page is idle
  (lazy.tsx `whenIdle`, which `preloadMarkersTable` now shares) and by "Copy settings link" if it is not yet here
  (components/Fft/useSavedSetups.ts; the clipboard is written in the click's own turn once it is). Tests import it from
  linkEncode.
- **(b2)** lib/fft/state/link.ts (the reader: `decodeLink`, `docFromLink`) is no longer on the first load:
  components/Fft/useFftSession.ts fetches it only when the address has `s=`, from the start of the effect, beside the
  session's restore (which already waits for IndexedDB), and applies the link after the restore as before. A visit
  without a link loads nothing more; a link visit fetches one small chunk in parallel. components/Fft/session.ts
  `linkDoc` takes `docFromLink` as its last argument.
- Tried and not needed: the tool icons drawn by the lazy part (the two icons are about 100 bytes raw), the Show ▾
  menu's items.

## The tools and the press router

- **PlotViewBar**: Text (`fft-tool-text`, no key: T is Zoom to tone; no `aria-keyshortcuts`) and Arrow
  (`fft-tool-arrow`, A) after Pan, the plotter's IconType and IconArrowUpRight; words `fft.view.text`,
  `fft.view.arrow` (EN, NB). **usePlotKeys**: A picks Arrow. The canvas's description (`fft.cursor.canvas`) names A and
  the selected note's Delete. `PlotTool` is `'pointer' | 'zoom' | 'pan' | 'text' | 'arrow'`; `data-tool` on `fft-plot`
  shows it; a crosshair with Text and Arrow (FftPlot.module.css).
- **usePlotPointer**: the callouts' grip and the notes' grip are both a `PressGrip` (`hit`, `start`, `move`, `end`,
  `reset`), given as `PointerContext.grips = [labels, notes]` and tried in that order after the cursor's line, before
  the strips and the box; the drag kind `label` carries its grip. With Pan, Zoom box or Space the tool wins over a
  note (they return earlier). With Text or Arrow and no notes grip yet (the part still loading) a press does nothing
  and marks `data-label-press`, so usePlotMarkers' click neither pins nor selects; the press after the part arrives
  works. **usePlotView** `fitAt` asks each grip's `reset` before Fit (a double click on a note edits it).
- usePlotMarkers is unchanged: the notes' grip sets `data-label-press` on its start, as the callouts' does.
- **Room in the toolbar**: the two buttons (50 px) made the toolbar two rows at 1280 px on Spectrum and in NB on
  Window (area `dock`), and More 42 px wider than a phone (area `phone`). Undo and Redo now show their arrows only
  between 768 and 1365 px (`.undoWord`, display none, in Fft.module.css; their names stay through `aria-label`, their
  tooltips are unchanged), and in the phone's More the view bar wraps its zoom group under the tools
  (FftShell.module.css).

## The notes part (components/Fft/notes/NotesLayer.tsx)

- Loaded by lazy.tsx `notesPart(now, got)`: at once (`now`) when the tool is Text or Arrow or the document has notes,
  with the wait kind `notes` ("Loading the notes" / "Laster notatene", FftWait after 150 ms); else when the page is
  idle after the first scene. `?fftSlowParts=<ms>` (≤ 10 s) delays the load and keeps the idle load off. PlotStage
  mounts it inside `fft-plot` with every value as a prop (the store, `t`, the scene module, the view, the tool); it
  imports no first-load module (notes-U8b.md), only the plotter's ItemTextEditor and types.
- **The grip**: `hit` finds the topmost note (`noteAt` on `notePlaces`, cached per scene) with Pointer, Text or Arrow,
  else with Text or Arrow a point of the plot area is a new note's place (a press elsewhere clears the selection).
  `start` begins the gesture ("Add note", "Add arrow", "Move note", "Move arrow"); a new note is added at once
  (`noteAdd` with the press read back through `dragNote`, its unit, scale or view from `noteWhere`, text "Note" /
  "Notat" for a text box, empty for an arrow; none past NOTES_MAX: cancelled). `move` dispatches `noteMove` with `at`
  from `dragNote` of the note as it was at the press, at most once per animation frame; under 1 px nothing (a new
  arrow: 5 px). `end`: a move commits, a click cancels (no entry, the note selected); a new note opens the editor and
  the gesture stays open until it ends (a new arrow from a click gets a tail 40 px right and 40 px up). Escape during a
  drag cancels it (a document capture listener) and the release then does nothing.
- **The editor**: components/Plotter/ItemTextEditor.tsx unchanged, mounted (keyed by id) only once the note is in
  `scene.figure.annotations` (it reads the box once). Its sinks: `drag.update` → `noteEdit`, `drag.commit|cancel` → the
  store's, `onUpdateFigure` → `noteEdit` as one entry ("Edit note" / "Edit arrow"), the view sinks no-ops. Its words
  `plotter.a11y.editTextbox|editArrow` are mapped to `fft.notes.editText|editArrow` (in fftFigure*.ts, which the scene
  chunk registers). A capture `pointerdown` on the wrap commits an open edit before the press acts; the press then
  goes on (`editRef` cleared at once).
- **Keys** (document, capture; not while typing, editing, or with the analyzer inert under the Theory tab): Delete
  removes the selected note (one entry, before the marker's and cursor's Delete), Enter or F2 with the plot focused
  edits it, Escape with Text or Arrow goes back to Pointer, else clears the selection.
- **For the harness**: `data-notes` ("id|kind|tipX|tipY|tailX|tailY|boxX|boxY|boxW|boxH;…", canvas px, 0.1) and
  `data-note-sel` on `fft-plot`; the selection's dashed box `fft-note-sel`; `data-note` on the canvas over a note
  (`cursor: move`).

## Checks

- `npm test`: 1127 pass, 0 fail, 2 skipped (1129 tests; labels.test.ts reads the callouts through `withNotes`; the
  link tests import `encodeLink` from linkEncode). `npm run typecheck` and `npm run verify` pass.
- `scripts/harness/fft` `npm run check`: 487 PASS, 1 XFAIL (E2), 0 FAIL (unchanged).
- `npm run ui`: area **`notes`** (scripts/harness/fft/ui-notes.mjs, 29 rows; modules-harness-ui-2.md). The first
  whole run had 465 PASS, 4 FAIL: the toolbar's row at 1280 px (`dock`, EN and NB) and More sideways on a phone
  (`phone`, two rows), fixed above. Later runs failed once each, in different states, on reaching a state of `a11y` or
  `layout` (a tab or a tile's ⋮ not there yet: the phone's view menu and the headline strip are lazy, and the page now
  has two more idle loads); the menu stays open while the notes part mounts (checked at 390 px, four loads). The state
  helpers now wait up to 5 s: shots-states.mjs `tab` (opening the phone's view menu again while it is not open),
  ui-contrast.mjs `limitOn` and ui-a11y.mjs's `tile-menu` state; `a11y` and `layout` then passed twice alone (90
  PASS each). The final whole run: **469 PASS, 0 FAIL**, 11 NOTE (480 rows, CPU at 2–4 %).
- `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE`: all PASS: B-JS 250.7 kB (15 scripts, 787 kB raw), B-PAN
  p95 1.7 ms, B-HOVER p95 2.2 ms, B-PHONE p95 8.0 ms (the median runs 1.1, 1.3 and 5.3 ms).

## For U8d-2b

- **Room**: 0.75 kB of B-JS left.
- **Notes list**: render it from the notes part (export a `NotesList` from components/Fft/notes/, dynamic inside
  MarkersTable; pass the store and `t` as props). The words `fft.notes.*` for it can join fftFigure*.ts (the scene
  chunk registers them) or a register of their own.
- **Touch**: the router already gives a note's press to the grip for one finger (held until the 10 px slop, as a
  callout's), so a finger drag moves a note and a tap with Text places one (with `held` the press's `start` comes
  first, the editor opens on the release). Check it with the touch rows; plotTouch's long press returns for the drag
  kind `label`, so a long press on a note does nothing yet: open the editor there (G).
- **Rows**: `onehome` (`fft-tool-text`, `fft-tool-arrow`, `fft-notes-list`), `a11y` EXTRA `notes-editor` (a note
  placed, its editor open), `phone` (both tools in More at ≥ 40 px), `touch` (the rows of notes-U8d-research.md §7).
- The Text and Arrow buttons make the view bar two icons wider; check its fit at 1024 px and in More on a phone.
