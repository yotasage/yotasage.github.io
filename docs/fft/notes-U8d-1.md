# U8d-1: notes on the plot, the model, the figure and the exports (D43)

milestones.md U8, step U8d-1 of [notes-U8d-research.md](notes-U8d-research.md) §8. **Done.** U8d-2a adds the Text and
Arrow tools, the press router and the editor; U8d-2b the Notes list, phone and touch; U8d-3 the styling.

## What was built

- **Room in B-JS first (§6's two moves).**
  - Move 2, U8c-1's callout reducer off the first load: the store has one generic doc action, `EditAction`
    `{ type: 'edit', edit(doc) → doc, label | (before, after) → label }` (store.ts, one reducer case; the label function
    words an edit without a page label). The callouts' `label`/`labels` logic and `labelsLabel` moved from marks.ts and
    history.ts to the new lib/fft/state/labelEdits.ts (`labelEdit(a)` → an `edit`), which the scene chunk re-exports;
    labelMarks.ts (the grip) imports it, and Show ▾ "Reset label places" (slots.tsx) and the Markers tab's ↺
    (MarkersTable.tsx) reach it through `loadScene()` (already loaded when a callout is moved). `describeEdit` no
    longer words callouts: every page dispatch carries its label, and `labelEdit` words the rest.
  - Move 1, the notes check in the async restore: `checkSession` keeps the unread `doc.notes` as `rawNotes`;
    `restoreSession` awaits `import('./notesCheck')` only when it is there and calls `withNotes` (a failed load drops
    them, named `notes`). Tests call the same `withNotes` synchronously on `parseSession`'s result (the sync twin).
- **Model** (doc.ts): `FftDoc.notes?: FftNote[]`, absent when none (defaultDoc and session v1 unchanged); `FftNote`
  {id `n<k>`, kind textbox | arrow, tab, x, y, x2?, y2? (an arrow's tail), text, unit? + scale? (spectrum), view?
  (window)} in data coordinates. Checks in notesCheck.ts `sanitizeNotes`: not an array `notes`; a bad or duplicate note
  `notes.<i>` (16, then `notes.…`); a cut or cleaned text `notes.<i>.text`; reading stops at 64 kept or 256 read and
  names the rest once (100 000 notes cost a loop of 64); fresh literals, so `__proto__` is never copied; coordinates finite
  and |v| ≤ 1e300; text ≤ 1000 characters, `\n` and `\t` kept, other controls removed.
- **Actions** (notes.ts, scene chunk, types-only imports): `noteAdd`, `noteEdit`, `noteMove` ({handle body | tip |
  tail, dx, dy} in data units, or {at} a drag's place), `noteDelete`, `notesDelete(ids?)`, each the store's `edit`
  (one entry, none for a no-op; the last note gone deletes the key). Words "Add note" / "Add arrow", "Edit note" /
  "Edit arrow", "Move note" / "Move arrow", "Delete note" / "Delete arrow", "Delete all notes" (Norwegian "Legg til
  notat", "Legg til pil", "Rediger notat", "Rediger pil", "Flytt notat", "Flytt pil", "Slett notat", "Slett pil",
  "Slett alle notater") in lib/ui/i18n/fftFigure.ts and fftFigureNb.ts: registered with the scene chunk, so off the
  first load (an entry exists only once the scene is loaded; history is not saved).
- **Unit rule** (coordinator's answer): a spectrum note keeps the unit and scale it was placed in (`noteWhere(plot)`
  gives a new note's) and is shown only in them (the scale only counts for dBFS, dBV and dBm); a window note only in
  its view; Time, Harmonics and Integrated noise always. Nothing is converted. `notesHidden(list, plot)` → {count,
  places} is the Notes list's line and switch (U8d-2b).
- **Figure** (figureNotes.ts `noteAnnotations`, called by figure.ts into `createBaseFigure`'s `annotations`): the
  view's shown notes whose anchor (and an arrow's tail) is in view, as PlotAnnotation with `subplot: 0`, `color: ''`
  (the theme's ink), `yAxis` right on Integrated noise. Notes outside the view are left out, as TikZ does, so every
  format agrees. `FftView.notes` is the document's list; usePlotScene passes it through its selector only.
- **Places** (noteMarks.ts, re-exported by scene.ts): `notePlaces(scene, shade, measure?)` {id, kind, box?, tip,
  tail?} with displayOverlay's geometry and the theme's font (`resolvePlotTheme(...).fontFamily`), `noteAt(places, x,
  y)` → {place, handle} (tip or tail within 12 px, an arrow's shaft within 8 px or its label box, a textbox's box ± 4;
  the topmost), `dragNote(scene, note, place, handle, p0, p)` → the new data coordinates (an end the drag leaves keeps
  its stored values exactly), `noteMeasure` (canvas, cached).
- **Exports**: nothing new to write; SVG, PDF, PNG, TikZ and matplotlib draw the annotations through the plotter's
  writers and escaping (checked with `"""\ </svg>` + a line `$x$`).

## Measurements

- B-JS (15 scripts, gzip -9, from the build's script list): 251.37 kB at the start; **251.27 after move 2** (the callout
  reducer off the first load); **251.42 after move 1 with U8d-1's first-load parts** (the `rawNotes` line, the async
  import, the `edit` case, the usePlotScene selector); 251.42 at the end (≤ 251.5).
- npm test 1129 tests, 1127 pass, 0 fail, 2 skipped (1102 pass before; 25 new: notes.test.ts 18, noteMarks.test.ts 7); `npm run verify` passes. FFT `npm run check` 487 PASS, 1 XFAIL (E2), 0 FAIL; plotter `npm run check` 257 PASS (no plotter file changed); FFT `npm run ui` 443 PASS, 0 FAIL (one run, at about 45 % CPU).

## For U8d-2a

- **B-JS has 0.08 kB left.** U8d-2a's tools, key A, the grip and the part's loader need room first. Candidates: move
  `sanitizeLabels`/`isLabelId`/`isLabelOffset` into the async check beside the notes (≈ 0.2 kB; `checkSession` keeps
  `raw.labels` as it keeps `rawNotes`, `withNotes` becomes the late check of both); keep the tools' branches in the
  scene chunk or the notes part; pass state as props (notes-U8b.md).
- Through `loadScene()` / the scene module: `notePlaces`, `noteAt`, `dragNote`, `noteAdd`, `noteEdit`, `noteMove`,
  `noteDelete`, `notesDelete`, `notesShown`, `notesHidden`, `noteWhere`. Place and type as one entry:
  `begin {label: fft.undo.noteAdd}` → `noteAdd(...)` → `noteEdit('n<k>', text)` … → `commit` (an empty new note:
  `cancel`). A drag: `begin {label: …Move}`, `noteMove(id, kind, {at: dragNote(scene, baseNote, place, handle, p0, p)})`
  on each move (computed from the note at the press, so repeated updates do not add up), `commit` or `cancel`.
- The new note's id is `nextNoteId` of the list (the gesture's present); read it from `history.present.notes` after
  the add to open the editor.
