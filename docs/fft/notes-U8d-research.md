# U8d research: notes (annotations) as the plotter's (D43)

Research for the coordinator's briefs of **U8d-1** (model, drawing, exports), **U8d-2** (the page) and **U8d-3**
(styling). Written 2026-12-09 while U8c-2 was changing `usePlotPointer.ts`, `usePlotView.ts`, `PlotStage.tsx`,
`usePlotMarkers.ts`, `usePlotTouch.ts` (+ new `plotTouch.ts`), `labelMarks.ts`, `scene.ts`, `lib/fft/waits.ts`,
`fftWaits*.ts`: **line numbers in those files are from the U8c-1 commit (3cf6485e) and will move; grep the named
anchors.** V = read in the code, G = a guess or a proposal.

## 1. Does `PlotAnnotation` fit unchanged? Yes (V)

`lib/plotter/types.ts:177-196`: `id, kind 'textbox'|'arrow', x, y, x2?, y2?, text, color, bgColor?, fontSize?,
fontWeight?, textAlign?, bgOpacity?, borderWidth?, padding?, subplot, yAxis`. The FFT builds `PlotAnnotation`s in the
figure (scene chunk) from its own `FftNote`s; nothing in the plotter changes, so the INL & DNL session's import is safe.
`color: ''` (absent in the note) makes every writer use the theme's ink (`ann.color || th.fg`, displayOverlay.ts:229,
tikz.ts:563, matplotlib.ts:640), so notes follow Light/Dark/HC until U8d-3 stores a colour. `subplot: 0` (the FFT has one
analog lane; writers fall back to `subplots[0]`, V). The INL keeps the same shape (`Omit<PlotAnnotation,…>`,
`lib/inl/plot/annotateForm.ts` on branch `inl-dnl-2` of the main repo, **not** on `fft`): prior art for the checks
(`NOTE_LIMITS`, `readStyle`, text allowing `\n` and `\t` only).

## 2. U8d-1: the model

**Type and checks, `lib/fft/state/doc.ts`** (30.6 kB; stays under 40 kB):
- `FftDoc` (115-131): add after `labels?` (129-130): `/** U8d (D43) */ notes?: FftNote[];` absent when none (as labels,
  so `defaultDoc` and session v1 are unchanged; `SESSION_VERSION` stays).
- New, next to the labels block (133-178) (G):
  ```ts
  export type NoteTab = PlotTabId;               // every plot tab
  export interface FftNote {
    id: string;                                  // /^n\d{1,6}$/ (never a record key; built fresh)
    kind: 'textbox' | 'arrow';
    tab: PlotTabId;
    x: number; y: number; x2?: number; y2?: number;   // data coordinates, finite, |v| <= 1e300
    text: string;                                // <= NOTE_TEXT_MAX, \n kept, other C0/DEL removed
    unit?: YAxisUnit; scale?: SpectrumScale;     // spectrum only (required there)
    view?: WindowViewId;                         // window only (Shape and Response have other axes)
  }
  export const NOTES_MAX = 64; export const NOTE_TEXT_MAX = 1000;
  export function sanitizeNotes(raw: unknown, problems: string[] = []): FftNote[] | undefined
  ```
  Rules: not an array → `notes`; each bad note dropped and named `notes.<i>` (first 16, then one `notes.…`); a text
  over 1000 cut (as `cleanText`, 381) and named `notes.<i>.text`; duplicate ids dropped; reading **stops** after
  NOTES_MAX kept and names the rest once (`notes.…`), so 100 000 notes cost a loop of 64 + one problem. Output
  objects are fresh literals of known fields, so a raw `"__proto__"` key is never copied; ids are only compared,
  never used as object keys. `cleanText` (381) removes `\n`: write a `noteText` that keeps `\n` (INL's
  `TEXT_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/`). Intnoise notes are on its right axis (`yAxis: 'right'`, the
  V rms axis that `view.yLim` zooms, figure.ts:376-378; independent of unit and scale, V).
- `sanitizeDoc` (724-755): `const notes = sanitizeNotes(raw.notes, problems);` and `...(notes ? { notes } : {})`.
- Hostile inputs only reach it through the unit test: `parseSession` refuses text over `MAX_SESSION_CHARS` 256 KiB
  (session.ts:18, 49), so a 1 MB text is a `sanitizeNotes`/`sanitizeDoc` test, plus one `parseSession` row that a
  300 kB session is refused whole. 64 × 1000 characters ≈ 64 k fits the session (G: keep NOTES_MAX × TEXT_MAX ≤ 100 k).

**Actions, new `lib/fft/state/notes.ts`** (lazy, in the notes part's chunk, G): pure functions over `FftNote[]`:
`addNote(list, note)` (none past 64), `editNote(list, id, text)`, `moveNote(list, id, handle 'body'|'tip'|'tail', dx,
dy in data units)`, `removeNote(list, id)`, `removeNotes(list, ids?)`, `nextNoteId(list)`, `notesShown(list, plot)`
(tab, unit+scale on spectrum, view on window) and `notesHidden(list, plot)` (count per other unit, for the list). They
import doc.ts **types only** (notes-U8b's lesson: a runtime import shared with the first load costs more than it
saves); the two limits are repeated in notes.ts with a unit test that they equal doc.ts's.

**Reducer (first load):** one action that carries the new list, built by the lazy part:
`{ type: 'notes'; notes: FftNote[]; label?: HistoryLabel }` in `DocAction` (store.ts:55-75), a case in `docAfter`
(near 186-190) that sets or deletes the key (as marks.ts `withLabels`, 54-60: `[]` → key deleted), and `'notes'` in
`DOC_ACTIONS` (239-241). Inside a gesture it is `updateGesture` (store.ts:256-257), so place+type and drags are one
entry with `begin`/`commit`/`cancel` (269-283). (`'apply'` with `{ notes }` would also work but leaves a `notes:
undefined` key; G.) `describeEdit` (history.ts:98) needs nothing: every notes dispatch carries its label.

**The unit rule (G):** a spectrum note keeps the `unit` and `scale` it was placed in; `notesShown` shows it only when
`plot.yUnit` and `plot.scale` match; window notes only on their `windowView`; Time, Harmonics, Integrated noise
always. Nothing is converted. The Notes list says "{n} notes kept for another unit (dBV, amplitude)" with a button that
switches the view there (one entry of the `plot` action). A new record keeps every note (data coordinates).
Edge (G, owner may care): Harmonics' x axis differs on two tones (`productsPart`, figure.ts:286); not tied in v1.

**Undo words (G):** `fft.undo.noteAdd` "Add note" / "Legg til notat", `fft.undo.arrowAdd` "Add arrow" / "Legg til pil",
`fft.undo.noteEdit` "Edit note" / "Rediger notat", `fft.undo.noteMove` "Move note" / "Flytt notat", `fft.undo.arrowMove`
"Move arrow" / "Flytt pil", `fft.undo.noteDelete` "Delete note" / "Slett notat", `fft.undo.notesDelete` "Delete all
notes" / "Slett alle notater". Such an entry only exists after the notes part loaded (history is not saved), so these
words can live in the part's lazy words (below), not in `fftUndo.ts` (G, saves ~0.15 kB of B-JS).

**Session in, link out (V by U8c-1's pattern):** `checkSession` (session.ts:59-71) goes through `sanitizeDoc`;
`encodeLink` picks its fields, so notes never enter the link; test that a doc with notes encodes to the same link.

## 3. U8d-1: drawing and exports

- **Figure.** `FftView` (figureParts.ts, `labels?` at 66-70): add `notes?: readonly FftNote[]` (the whole document
  list, stable between edits) and `noteDraft?` (G: the live arrow or moved note while dragging). `buildFftFigure`
  (figure.ts:356) maps `notesShown(view.notes, view)` to `PlotAnnotation`s (`subplot: 0`, `yAxis: tab === 'intnoise'
  ? 'right' : 'left'`, `color: ''`, the U8d-3 style fields when present) and passes `annotations` to `createBaseFigure`
  (403-425, beside `markers: part.markers`, 425). Put the mapping in a new `lib/fft/plot/figureNotes.ts` (scene chunk)
  so notes.ts's `notesShown` is not imported by both chunks; or keep `notesShown` here and let the lazy part import it
  from the scene chunk it already has (G, preferred: one copy, in the scene chunk). Notes whose anchor (and an arrow's
  tail) is outside `xLim`/`yLim` or at x ≤ 0 on a log axis are left out, as TikZ does (`inDom`, tikz.ts:555), so every
  format agrees (G; the overlay does not clip, displayOverlay.ts:203-258).
- **Page drawing: nothing to write (V).** `drawScene` (scene.ts:133-138) draws `toDisplayList(fig, { overlay: true })`,
  whose `overlayItems` calls `annotationItems` (displayOverlay.ts:280-287). `usePlotScene.ts` (selector beside the
  labels one, 49-56; `baseView` 59-80): `notes: s.history.present.notes` in the view and its deps.
- **Exports: nothing to write (V).** `PlotExports.tsx:52` passes the page's view, `exportFigureOf` (figureExport.ts:34)
  → `sceneFigure` → the same figure. SVG text through `xmlText` (svg.ts:190; `<` `>` `&` `"` `'` as entities, XML-invalid
  characters dropped, escape.ts:175); PDF through `pdfText` (escape.ts:197, non-ASCII → `?`); TikZ through `lines()` =
  `texText` per line joined by `\\` (tikz.ts:50, 553-571; escape.ts:120: `\ { } $ & # ^ _ % ~ < > |` as commands);
  matplotlib through `str = pyStr(mplText(v))` (matplotlib.ts:44, 627-650; escape.ts:21, 140: `\`, both quotes, line
  breaks, controls, U+2028/9 escaped, `$` → `\$`). A text `"""\` + `</svg>` + `\n$x$` is covered by all four (V).
  Note: SVG/PDF text items may parse rich text (`_`/`^` runs, svg.ts:190) — a typed `V_out` may show a subscript (G).
- **`lib/fft/plot/noteMarks.ts`** (new, scene chunk, re-exported by scene.ts beside `labelMarks`, scene.ts:28), after
  labelMarks.ts: `notePlaces(scene, measure?)` → `{ id, kind, box?: {x,y,w,h}, tip?: {x,y}, tail?: {x,y} }[]` with the
  geometry of `annotationItems` (displayOverlay.ts:213-255: textbox font `fontSize ?? 11.5`, weight 600 unless
  'normal', `th.fontFamily`, `pad 8`, `lineH round(size·1.35)`, `boxW = max(36, widest) + 2·pad`, `boxH = lines·lineH
  + 1.5·pad`, box left at the anchor, centred on y; arrow label `size 11`, `lineH round(size·1.32)`, `w + 12`,
  `lines·lineH + 8`, above the tail by 4); `noteAt(places, x, y)` topmost (last drawn) with handles `tip`/`tail`
  within 12 px, `body` on the box (± 4) or within 8 px of the shaft (plotter's `hitTestAnnotation`,
  interaction.ts:286-345, which only estimates widths: do not use it); `dragNote(scene, place, handle, p0, p)` →
  the new data coordinates (`pxToFigureX`/`mapPxToValue`, as usePlotCanvasPointer.ts:354-355). The measure: a canvas
  `measureText` in the theme's font (cached as labelMarks.ts `captionMeasure`).
- **Tests (new `lib/fft/state/notes.test.ts`, `lib/fft/plot/noteMarks.test.ts`, after labels.test.ts and
  labelMarks.test.ts):** hostile (100 000 notes; `JSON.parse('{"__proto__":{"p":1},…}')` and `({}).p === undefined`;
  `notes: {"__proto__": []}`; 1 MB text cut to 1000; NaN, ±Infinity, 1e301; unknown tab, kind, unit; duplicate ids;
  a note with `\u0000`); the unit rule; one entry per add/edit/move/delete and place+type in one gesture; undo/redo;
  session round trip; link unchanged; `notePlaces` boxes equal the display list's `rrect`s within 0.5 px (walk
  `toDisplayList(canvasFigure(createRecordingContext(), …))` as labelMarks.test.ts:16-24); SVG, TikZ and matplotlib
  of the hostile text through `figureFileSteps(fig, 'svg'|'tikz'|'mpl', base)` + `runStepsAsync` (labelMarks.test.ts:202)
  with the matplotlib zip read by fflate: the SVG parses (DOMParser-free check: no raw `</svg>` but the last, entities
  present), TikZ has `\textbackslash{}` and no bare `$`, the Python literal round-trips (`"""\` → `\"\"\"\\`).

## 4. U8d-2: the page

- **Tools.** `PlotTool` (usePlotPointer.ts:24) gains `'text' | 'arrow'`. `PlotViewBar.tsx` `tools` (30-34): add
  `{ id: 'text', label: t('fft.view.text'), icon: <IconType />, key: '' }` (no key: T is Zoom to tone, usePlotKeys.ts:47)
  and `{ id: 'arrow', label: t('fft.view.arrow'), icon: <IconArrowUpRight />, key: 'A' }` (the plotter's icons,
  PlotterIcons.tsx:223, 231; PlotStageToolbar.tsx:62-63); omit `aria-keyshortcuts` when empty. **A is free (V):** the
  FFT's keys are R, T, B, V, H, Z (usePlotKeys.ts:45-48), C, P, N, Delete (usePlotCursors.ts:220-224), M
  (usePlotMarkers.ts:93); ux.md §8 plans 1–5, E, ? (no A). usePlotKeys.ts:48: add `k === 'a'` → `setTool('arrow')`.
  `data-tool` on `fft-plot` (PlotStage.tsx:212) shows it. Esc returns to Pointer after placing (G, as the plotter).
- **Press router.** U8c-2 adds `labels?: RefObject<LabelGrip | null>` to `PointerContext` and a `{ kind: 'label' }`
  drag, its hit block right after the early-return line in `onPointerDown` (grep `c.labels?.current`). U8d-2 adds the
  same shape: `notes?: RefObject<NoteGrip | null>` (`hit(x, y)`, `start(hit, p)`, `move(x, y)`, `end(cancelled)`,
  `place(kind, p)`), a `{ kind: 'note'; id }` drag handled where `'cursor' | 'label'` are in move/up/cancel, and two
  blocks: (1) **after the label block, before `if (pair)`**, guarded by `!pair`: a note hit with Pointer, Text or Arrow
  (mouse/pen button 0 or one finger) starts its drag; (2) **after `if (pair)`, before `if (c.space.current || tool === 'pan')`**:
  `tool === 'text'` → `place('textbox', p)` on a press in the plot area (`where === 'plot'`); `tool === 'arrow'` →
  `place('arrow', p)` then the drag sets the tail. Order: cursor line → label → note → (pair) → text/arrow → pan/zoom →
  strip → box. With Zoom and Pan the tool wins over a note (G; the plotter lets notes win, usePlotCanvasPointer.ts:419).
  The grip lives in the lazy part; until it is loaded, `notes.current` is null and a Text/Arrow press starts the load
  (the wait below) and is replayed on arrival (G) or simply asks for a second press (simpler; say so in the status).
- **Clicks and keys besides.** usePlotMarkers' native click (usePlotMarkers.ts:109-126) would also select/clear or pin
  under a note: skip it when the press was a note's (a `pageMarks(store).note` signal beside `selected`,
  pageMarks.ts:25, G). Delete: the selected note first, then the marker (usePlotMarkers.ts:89), then cursor
  (usePlotCursors.ts:224 already yields to `selected`; add the note). Double click on a note opens the editor before
  `fitAt` (usePlotView.ts `onDoubleClick`, now ~321). F2/Enter on a selected note edits (G).
- **Editor.** `components/Plotter/ItemTextEditor.tsx` imported unchanged in the lazy part. Props (135-149): `edit`
  ({ kind 'annotation', id, isNew }), `figure` = `scene.figure`, `layout` = `scene.layout` (cast to
  `PlotLayout<PageTrace>`), `theme` = `resolvePlotTheme(scene.figure.theme, shade)` (as cursorMarks.ts:85), `width`,
  `height` (canvas CSS px), `t` mapping `plotter.a11y.editTextbox|editArrow` to `fft.notes.editText|editArrow`,
  `fieldRef`, `commitRef` (the stage's pointer-down in capture phase calls `commitRef.current?.()` before anything
  else), `onDone`; sinks: `drag` = { begin → `dispatch({type:'begin', label})`, update(patch) → map
  `patch.annotations` back to notes (only `text` changes) → `dispatch({type:'notes', notes})`, commit/cancel →
  `dispatch({type:'commit'|'cancel'})`, view/viewCommit/nudge no-ops }, `onUpdateFigure` → one labelled `notes` entry,
  `onSelectItem` → the note signal. It writes only `{ annotations }` patches (applyEdit, 108-133). **Pitfall (V):**
  `boxOf` reads the note from `figure.annotations` once at mount (152-153); a new note must already be in the scene's
  figure, so mount the editor (keyed by id) only when `scene.figure.annotations.some(a => a.id === id)`. Copy
  `useItemTextEdit.ts`'s state (1.5 kB) into the part or import it (it imports only types, V). Host: an absolutely
  placed layer inside `fft-plot`'s wrap (PlotStage.tsx:200-260), rendered by the lazy part.
- **Lazy part and its wait.** `components/Fft/notes/` (index `NotesLayer.tsx`: grip, editor host, sinks; `NotesList.tsx`;
  U8d-3's `NoteStyle.tsx`), loaded on a Text/Arrow press, when the document has notes, or at idle after the first
  spectrum (as `preloadMarkersTable`, lazy.tsx:135). The FFT has no slow-parts switch yet: add `?fftSlowParts=<ms>`
  (≤ 10 s, as the INL's `slowMs`, `components/Inl/lazyPart.tsx:32-36` on `inl-dnl-2`) to the part's loader, which also
  skips the idle preload while set. The wait: `fftWaits.begin({ kind: 'part', name: 'notes' })` (lib/fft/waits.ts; U8c-2
  adds kind `touch` the same way) with "Loading the notes" / "Laster notatene" in fftWaits*.ts, shown after 150 ms by
  FftWait.tsx (`fftWaitText`, 34). Name clash to keep apart in comments: `FftNotes.tsx` (status notes), legend.ts
  `notes` (the labels' band), MarkersTab's re-bin `note`.
- **Words.** `lib/ui/i18n/fftNotes.ts` + `fftNotesNb.ts`, `lib/ui/i18nRegister/fftNotes.ts` imported by the part (EN),
  NB through `i18nRegister/fft.ts`'s list (as fftCoh, fft.ts:31, 80), both in `translations.ts` (as 64-65, 193, 326).
  Only `fft.view.text`, `fft.view.arrow` and the wait words are on the first load.
- **Notes list.** In the Markers tab's lazy table (MarkersTable.tsx; U8c-2 adds its ↺ there too): a "Notes" section
  under the markers table (`fft-notes-list`, rows `fft-note-row` with `data-id`, `data-tab`, `data-shown`; buttons
  `fft-note-edit-<id>`, `fft-note-remove-<id>`, `fft-notes-remove-all`; the hidden-for-another-unit line
  `fft-notes-hidden` with its switch). Rows on other tabs are listed with their tab's name; Edit switches to the tab
  first. Render it as `NotesList` from the notes part (dynamic inside MarkersTable, so MarkersTable's chunk does not
  grow; pass the store and `t` as props, notes-U8b's lesson).
- **Phone and touch (V for the host):** PlotViewBar is portaled into More's place on phones (PlotStage.tsx:187), so the
  two tools appear in More with no FftPhone change; their 40 px size comes from the bar's styles (check). Touch (the
  plotter's ux.md §10): a tap with Text places; one finger with Arrow draws; one finger on a note moves it (Pointer);
  two fingers still pinch (`pair` is computed before the cursor grip, usePlotPointer.ts:145-147, so the note block
  guards with `!pair`, as the grip does);
  long press on a note opens the editor (G; U8c-2's long press on a label is the pattern).

## 5. U8d-3: styling

- Fields (V, PlotAnnotation): `color`, `bgColor`, `fontSize`, `fontWeight`, `textAlign` (textbox only), `bgOpacity`,
  `borderWidth`, `padding`. The plotter edits them in its Inspector, `annotationParts` (inspector/ItemParts.tsx:123-170).
  **Not importable unchanged** (V): it needs `InspectorProps`, imports TraceParts (LANES → SweepParts, sweepView), the
  plotter's `Field` and two plotter CSS modules, and its words are `plotter.inspector.*`, which the FFT page does not
  register. The FFT has no item Inspector.
- **Build:** `components/Fft/notes/NoteStyle.tsx`, a popover (role dialog, Escape, focus back; StripPopover.tsx is the
  FFT's pattern, its `h2` for axe) opened from the Notes list row (`fft-note-style-<id>`) and from a selected note
  (context menu is off over the plot, so a small "Style" button beside the editor or the row; G). Imports unchanged:
  `ColorSwatchPicker` (5.1 kB; words `plotter.swatch.choose|custom|hex` and the swatch names `plotter.swatch.<name>`,
  types.ts curated list: register them or pass `ariaLabel`; check that no raw `plotter.` key shows — the INL uses it
  through `components/Inl/SwatchPart.tsx`), `PlSelect` (already on the FFT's first load). Size: the FFT's own
  `setup/NumField.tsx` (it chose not to use SiNumberInput, NumField.tsx:4). Each change one entry (`fft.undo.noteStyle`
  "Style note" / "Formater notat", G). Defaults as the draw code (displayOverlay.ts): size 11.5/11, bold, left, opacity
  0.94, border 1.25, padding 8 (the plotter's Inspector shows 0.92 and 1.2: a small plotter mismatch, BL candidate).
- **Model:** the style fields join `FftNote` and `sanitizeNotes` with the INL's bounds (`readStyle`, font 6–48,
  border ≤ 8, padding ≤ 40, opacity 0–1, colours through `parseColour`, escape.ts, as svg.ts:116); figure.ts passes them.
- **Exports:** already styled in every writer (tikz.ts:555-563, matplotlib.ts:635-640); add a golden-free test that a
  red, bold, centred, 16 px note shows those in SVG, TikZ and matplotlib.

## 6. B-JS

Starts at U8c-2's end (it begins 251.3 of 251.5 kB and frees about 0.8 kB first; its own additions unknown here).
**On the first load (G, gzip):** `sanitizeNotes` + the `sanitizeDoc` line 0.30–0.40 kB; the `notes` reducer case
0.05; usePlotScene's selector 0.03; PlotViewBar's two buttons and icons + 2 words 0.15–0.25; key A 0.02;
usePlotPointer's note grip and two tool branches 0.10–0.15; the part's loader, `fftSlowParts` and its wait word
0.10–0.15; the layer's mount in PlotStage and the click skip 0.05. **Total ≈ 0.8–1.1 kB.** Lazy: notes.ts, noteMarks
(scene chunk), the editor, the list, the style popover, their words and the notes undo words.
**If short:** (1) check notes in the async restore (`restoreSession`, autosave.ts:118-139, already `await`s):
`sanitizeDoc` keeps only `raw.notes` presence and `restoreSession` awaits `import('./notesCheck')` when present
(−0.3 kB; keep the sync path for tests); (2) U8c-1's own idea: move the `label`/`labels` reducer (marks.ts) behind
the `notes`-style "carry the new record" action built in the scene chunk (≈ −0.3 kB, notes-U8c-1.md "For U8c-2");
(3) PlotViewBar's Zoom to tone/band buttons' handlers are small: no. Measure with the script list, not the total
(notes-U8b.md "B-JS").

## 7. Harness rows

New `scripts/harness/fft/ui-notes.mjs` (`runNotes`, add to `AREAS`, ui.mjs:39). Helpers to **export** (both are
module-private now, V): `dragWith` (ui-dragzoom.mjs:23) and `toucher` (ui-touch.mjs:57); reuse `geom`/`pageXOf`/
`undoTitle`/`steady` (ui-markers.mjs:24-53), `openArea`, `waitFor`, `exportFigure`, `stored` (ui-lib.mjs). Rows:
Text click places "Note" and opens `[data-testid=plotter-item-editor]` (data-kind `annotation`), typing + Enter is one
undo entry titled "Undo Add note"; an empty new note leaves no entry; Shift+Enter a second line; Arrow (key A) drag
draws tip→tail within 1 px; body, tip and tail drags each one entry, Escape cancels; Delete removes; double click edits;
the unit rule (dBV→dBFS hides it, `fft-notes-hidden` says 1, switching back shows it); reload keeps notes, the link has
none; a hostile session (100 notes, `__proto__`, NaN, 300 kB) via `stored()` loads with the problems named and no page
error; SVG/TikZ/matplotlib of `"""\ </svg> $x$` escaped (parse the SVG, read the `.tex` and `.py`); `?fftSlowParts=600`
shows "Loading the notes" after 150 ms and nothing under it; B-JS: the part's chunk not in the first load's scripts.
`onehome`: inventory keys for `fft-tool-text`, `fft-tool-arrow`, `fft-notes-list` (one home each). `a11y`: an `EXTRA`
state (ui-a11y.mjs:61) `notes-editor` (a note placed, editor open) and `note-style` (U8d-3). `phone`: both tools in
More at ≥ 40 px (the row at ui-phone.mjs:53). `touch`: a Text tap places, an Arrow one-finger drag draws, a note moved
by one finger, two fingers still pinch, Pointer never places.

## 8. Proposed briefs

- **U8d-1 (model, figure, exports; ~90k).** Files: `lib/fft/state/doc.ts`, `store.ts`, new `notes.ts`,
  `lib/fft/plot/figureParts.ts`, `figure.ts` (or new `figureNotes.ts`), new `noteMarks.ts`, `scene.ts` (re-export),
  `components/Fft/usePlotScene.ts` (selector only), tests, docs (modules-state.md, modules.md plot part, decisions.md
  D43's line). **Done when:** npm test passes with ≥ 20 new tests (§3's list), `notePlaces` within 0.5 px of the display
  list, the escaped exports, `npm run check` 0 FAIL, the plotter's check 257 PASS (no plotter file changed), B-JS
  measured and ≤ 251.5 kB.
- **U8d-2a (tools, router, editor; ~110k).** `usePlotPointer.ts`, `PlotViewBar.tsx`, `usePlotKeys.ts`, `usePlotView.ts`
  (double click), `usePlotMarkers.ts`, `pageMarks.ts`, `PlotStage.tsx`, `lazy.tsx` (+ `fftSlowParts`), `lib/fft/waits.ts`,
  `fftWaits*.ts`, new `components/Fft/notes/NotesLayer.tsx`, words; `ui-notes.mjs` (place/edit/move/delete/undo/wait).
  **Done when:** area `notes` passes; `zoom`, `cursors`, `markers`, `hover`, `touch` unchanged; the part not in the first
  load; B-JS ≤ 251.5.
- **U8d-2b (list, phone, touch, rows; ~80k).** `NotesList.tsx` in MarkersTable, the unit line, touch paths,
  `onehome`/`a11y`/`phone`/`touch` rows, ux.md (§8 A, §10 touch), module maps, howto.md. **Done when:** those areas
  pass, the whole `npm run ui` 0 FAIL, `npm run verify` passes.
- **U8d-3 (styling; ~70k).** `FftNote` style fields + checks, figure mapping, `NoteStyle.tsx`, words, rows (style each
  field, undo, reload, exports carry it, axe on the popover). **Done when:** each field round-trips session and every
  export format; B-JS unchanged (all lazy).

## 9. Questions only the owner can answer

1. If B-JS has no room after §6's moves, may the budget rise (by ~0.5 kB), or should another part leave the first load?
2. Spectrum notes hide on a unit or scale switch (D43); should they instead be shown at the converted level when the
   conversion is exact (dBV ↔ dBFS ↔ dBm differ by constants)? (Default here: hide and say so.)

## Coordinator's answers (2026-12-09, `-49`)

- **Unit switch:** spectrum notes hide on a unit or scale switch and the Notes list says so, as D43 already chose
  ("tied to their unit and scale"). Moving them to the converted level stays a backlog candidate.
- **B-JS:** no budget change now. U8d first makes room by the two moves above (the notes sanitizer into the async
  restore, U8c-1's callout reducer off the first load). Only if B-JS is still over after both does the coordinator ask
  the owner, with the measured figure (lesson 4: a budget changes by a recorded decision, never quietly).
