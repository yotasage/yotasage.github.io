# Notes of step U8d-2b: the Notes list, touch and phone (D43)

Step U8d-2b of the notes plan ([notes-U8d-research.md](notes-U8d-research.md) §8): the Markers tab's Notes list, the
notes by touch, the tools on a phone, and the harness rows that U8d-2a left. U8d-1 built the model, U8d-2a the tools,
the press router, the editor and the lazy notes part; U8d-3 adds the styling.

## What was built

- **The Notes list** ([components/Fft/notes/NotesList.tsx](../../components/Fft/notes/NotesList.tsx)), under the
  Markers tab's table, a chunk of its own: MarkersTable.tsx loads it with a small loader of its own (a local copy of
  the 150 ms "Loading…" wait: an import of ./lazy would share a first-load module with the table's chunk) and fetches
  it when its own chunk arrives (at idle, as the table is). MarkersTable reads the notes and the plot's choices and
  hands them in with the store, `t` and its FftPanels styles object; the list imports only lib/fft/state/notes.ts
  (pure) and the figure's words. **Lesson** (notes-U8b's, once more): the list's own import of
  styles/FftPanels.module.css, whose class map is in the first load, split a first-load chunk in two (the same 18
  modules in two chunks of 9, B-JS 251.3 → 250.4 kB by gzip -9 once the styles came as a prop).
  - Notes are grouped by their view, this view first, the others under their names ("Time domain", "Window"…); each
    row names the note ("Note 3", "Arrow 2") and where it shows ("on the plot", or "Spectrum · dBV · Tone level").
  - The text is a field: Enter or leaving it keeps it (one entry "Edit note"/"Edit arrow"), Shift+Enter is a new line,
    Escape puts it back with no entry. A text box is not emptied there (Delete removes it); an arrow's label may be.
  - Show (on a row the plot does not show now) switches the plot to the note's view and its unit and scale, or its
    window view; × deletes the note (one entry); Delete all is one entry "Delete all notes".
  - The line `fft-notes-hidden` counts this view's notes kept for another unit, scale or view ("1 note on this tab is
    kept for another unit or view, and is hidden.") with a "Show dBV · Tone level" button per place (`notesHidden`).
  - Words `fft.notes.*` in lib/ui/i18n/fftFigure.ts and fftFigureNb.ts; the list imports the English register too, so
    it never waits for the scene chunk's.
- **Touch** (ux.md §7): the router already gave a held one-finger press on a note to the notes' grip, so a Text tap
  places a note (the editor opens on the release), an Arrow finger draws one and a finger moves a note. New:
  - a long press on a note opens its editor: plotTouch.ts asks `press.hold(x, y)` (usePlotPointer) before the cursor's
    rule; the grip's `hold` drops the drag with no entry and opens the editor, and the ring shows. It works on views
    without cursors too (the cursors' check now comes after it).
  - a second finger cancels the first finger's `label` drag (a callout's or a note's, or the note it had just placed)
    before the pinch starts: until now the grip's gesture stayed open and its end never came.
- **Phone**: the two tools sit in More's view bar at 40 px (the bar's own styles); More does not scroll sideways.
  At 1024 px the plot's choices take a second toolbar row, as they did before the tools (about 1,180 px of controls;
  U1c-2b's rule is one row from 1280 px); the view bar and Export stay one row. 1365 px is one row.

## Checks

- `notes` +7 (`list`): groups and order, the hidden line and its switch, rename with Undo and Redo, Escape, Tab to a
  row's Delete and Enter, Show, Delete all and its Undo. The B-JS row also wants the list's chunk off the served
  document's own scripts (the table, and with it the list, is fetched at idle whatever `?fftSlowParts` says).
- `touch` +6 (`notesByTouch`): Pointer never places, Text tap, a finger moves a note, a long press edits, an Arrow
  finger draws, a pinch with the first finger on a note (the stored notes unchanged, no entry). The note is placed
  where no callout is near: a callout's press comes first, and the 175 px callouts cover much of a phone's plot.
- `phone` +1 (the tools in More), `onehome` +3 (`HOMES`: `fft-tool-text`, `fft-tool-arrow` in the Toolbar,
  `fft-notes-list` in Dock: Markers; `controlsInPage` lists the list as a home, and the walks wait up to 5 s for it),
  `a11y`: `EXTRA` states `notes-editor` and `notes-list` scanned by axe at every size and theme (the keyboard walk
  leaves the list itself out: it is a home, not a control), `dock` +2 (1365 px in the one-row row; at 1024 px the view
  bar one row).

## Numbers

- `npm run verify` passes; root `npm test` 1127 pass, 0 fail (the first run had one failure in the plotter's random
  property test lib/plotter/worker/sliced.test.ts, case 962 "fit gaussian (constant)", not touched here; it passed on
  the rerun).
- FFT `npm run check` 487 PASS, 1 XFAIL. The whole `npm run ui` 492 PASS, 0 FAIL (was 469). Area `a11y` alone once
  failed `axe customize` at 1440 Light NB ("no fft-strip-customize", the lazy strip late; CPU at 3 %) and passed on
  the rerun with the new states clean (10 scans each).
- `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE`: all PASS; B-JS 250.9 kB (was 250.75), B-PAN p95 1.2 ms,
  B-HOVER 1.4 ms, B-PHONE 4.9 ms.
- axe NOTE (minor, not new code): `empty-table-header` on the Markers table's last column (the remove buttons' column
  has an empty `<th>`), seen now that the `notes-list` state scans the Markers tab.

## For U8d-3

- The list's row has room for the style button (`fft-note-style-<id>`) beside Show and ×; the a11y `EXTRA` state
  `note-style` joins `notes-editor` and `notes-list`.
- A note under a callout's box or leader is grabbed only where it is clear of it (the press order is the research's:
  cursor line → callout → note). If the owner finds that awkward, letting a selected note win would be the change.
