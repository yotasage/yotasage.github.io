# R1a: the status note

Part of R1 (release). The FFT page gets the short, honest status note CLAUDE.md asks for: "New." and one line saying
what the tool does, and "What is checked", which opens how it is checked and what is not done yet. The words are in
lib/ui/i18n/fftNote.ts (the line, first load) and fftNoteMore.ts (the opened part), each with its Norwegian.

## Where it sits (and why)

- A first version put it in a row of its own under the title bar, as the INL & DNL analyser and the serial monitor
  do. That row (22 px) took the plot under D39 at 1440×900 (53.3 % against 55 %, 58.6 % against 60 %), so the
  coordinator chose this design instead:
- **From 1360 px it is in the title bar's row**, first in the right group, filling what the group leaves
  (`contain: inline-size`, so the Analyzer · Theory tabs stay centred), ellipsised with its whole text as the title.
  It adds no row, so D39 is as before. **Below 1360 px** it lies in a slim row under the title bar (25 px; 41 px on
  a phone, where its toggle is a 40 px target), kept free by FftShell's `.noteRow`.
- **The opened part is a popover** in the toolbar menus' look, over the page, so nothing moves. Escape (focus back on
  the toggle) and a press outside close it. The toggle says "What is checked" in both states (`aria-expanded` gives
  the state), so "Less" is not needed on the first load.
- The line is measured with an example open (the dataset's name in the bar). Whole line EN 617 px, NB 582 px:

  | width | EN shown | NB shown |
  |---|---|---|
  | 1280 | 204 px in the bar (now its own row: all of it) | 175 px in the bar (now its own row: all of it) |
  | 1360 | 244 px | 215 px |
  | 1440 | 284 px | 255 px |
  | 1920 | 524 px | 495 px |

  At 1280 px NB showed under 200 px, so the threshold went from 1280 up to 1360 px.

## B-JS: what moved and why

The note's line, toggle and their words are on the first load (they are in the served HTML). The popover and its two
long texts (EN and NB) are a chunk loaded at the first press ("Loading…" after 150 ms). That still left B-JS at
251.7 kB against 251.475. To make room, **CursorReadout** (the cursors' numbers on the status line and in the dock's
Cursors tab, 14 kB of source) and **its words** (fftCursors.ts) left the first load. It is drawn only once a result
exists, so neither the first paint nor anything a visitor presses first needs it. It is a chunk of its own
(lazy.tsx `CursorReadout`) fetched at FftTool's mount (`preloadCursorReadout`), before any result exists. Its words
are registered by its chunk (lib/ui/i18nRegister/fftCursors.ts). `fft.cursor.canvas`, the plot's text alternative
that PlotStage uses on the first load, moved to fftPlot.ts. No logic changed. Its own "Reading the cursors…" wait is
as before. B-JS **251.7 → 248.8 kB** (2.7 kB of margin). Areas `cursors`, `hover` and `markers` pass.

## Checks

- New area `statusnote`: the served HTML holds the note; with JavaScript off it shows at 1440 px in the bar and at
  1024 px in its row. EN and NB at 1440 and 1024: the popover opens named and inside the window, and moves nothing.
  Escape, a press outside and the toggle close it.
- `onehome` (place "Status note", a HOMES row), `a11y` (state `status-note` in the matrix, the Tab stop in the title
  bar, Enter and Escape by keys), `layout` (state `status-note`; the line's ellipsis allowed with its reason), `phone`
  (one line, a 40 px toggle, the popover inside the screen), `start` (over the start screen, EN and NB).
- touch: the long press on a note now presses a point of the note under no callout (`grab`, as the move before it).
  On a phone the note's row makes the plot 41 px shorter. The moved note's centre then lay under a harmonic's callout,
  whose grip comes first by design.
- Counts: areas statusnote, onehome, a11y, layout, phone, start, cursors, hover, markers, shell, compare, strip,
  touch and notes 413 PASS, 0 FAIL. Whole `npm run ui` 734 PASS, 1 FAIL: a11y's `start-recent` scan at 390-dark
  timed out waiting for the recent file's thumbnail with four lanes running. It passed when a11y was rerun alone
  (74 PASS, 0 FAIL). FFT `npm run check` 792 PASS, 0 FAIL, 1 XFAIL (BL347); `npm test` 1838 pass; `npm run verify`
  passes. B-JS 248.8 kB.
