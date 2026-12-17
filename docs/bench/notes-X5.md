# Instrument control: step X5, the diagnostics view and Copy debug (W1, W2)

The page's part of R1's wishes W1 and W2 ([notes-R1.md](notes-R1.md)), on the worker side built in step X2
([notes-X2.md](notes-X2.md): `diagnostics`, `ackDiagnostics`, `debug`, protocol 3). No engine or worker code
changed. One `lib/` file is new (`lib/bench/view/diag.ts`, framework-free, with its tests in `format.test.ts`), and
the words are in `lib/ui/i18n/benchDiag.ts`.

## What was built

- **Diagnostics (W1).** A native modal `<dialog>` (`DiagnosticsDialog.tsx`): the browser keeps the focus inside,
  makes the page behind inert and turns Escape into a close; it is labelled by its title and described by its
  sub-line, and the focus goes back to the button that opened it. Opened from three places: **Diagnostics** in the
  Instruments bar (with the count of new warnings of all instruments on it, and in its accessible name), and **Show
  the history** under an instrument's warnings, on its card's back and in the Bench view's details (opening on that
  instrument). Inside:
  - the instruments, all in sight at once: "All instruments" and every instrument on the page that is not merely
    remembered (plus any the history knows that has left), each with a state dot and short state word and its new
    warnings; one click switches. Under 760 px they are a strip that scrolls sideways on its own.
  - the kind chips with their counts (All, Warnings, then each kind that has entries; the counts are the worker's,
    since connect, so they include entries the ring no longer keeps) and Find (message, raw text, question, the
    instrument and the kind's words, in either language).
  - "Showing x of y entries kept", the count no longer kept, **Acknowledge** (the instrument shown) and
    **Acknowledge all**.
  - the entries, newest first, in a table: time with ms (a button that opens the entry in full below the table:
    date, time with ms and the UTC offset, kind, message, the question asked, the raw text, all selectable), the
    instrument, the kind (a warning with a triangle, a new one with "new"), the message, the question, the raw text.
    Under 760 px each row is a card of four lines.
  - a line saying how its missed answers differ from the details' Missed counter (X4's open question).
- **Copy debug (W2).** A second modal dialog (`DebugDialog.tsx`), from the Instruments bar and from inside
  Diagnostics (on top of it; Escape closes one at a time). It asks the worker for `debug(2000)` when it opens and
  adds the page's own `PageInfo` (route, the page's commit and date, user agent, language, time zone, screen,
  window, theme, the view settings, what is open). Five tick boxes (instruments' state and readings; counters and
  latency; diagnostic entries, with the newest-per-instrument count, 200 by default; session and files, names and
  sizes only; page settings and environment), remembered in this browser; the size; **Copy to clipboard** (JSON,
  the primary button, focused once the report is there: one click), **Download JSON**, **Download CSV** (the state
  as `key,value` rows of dotted paths, an empty line, then one row per entry: seq, ISO time, instrument, kind,
  warning, message, command, raw), **Take it again**. "Copied" shows for 2 s; a refused clipboard shows the JSON in
  a text field, focused and all selected. Downloads are offered from inside the dialog (the page behind is inert).
- **The note.** `bench.note.real` now says, in both languages, what the run of 15 December 2026 showed (two HMC8012
  and two HMC8042 read over USB in Chrome, readings equal to the meters' displays to the last digit), that at SLOW it
  writes one row per reading (fixed after that run), that at MED about 1.5 % of rows can repeat the reading before,
  that HOLD is recognised after about 3 s, and that it does not control any instrument yet. `bench.note.harness` no
  longer warns of rough edges with real instruments only.

## Decisions

- **Fetched on news, never polled.** Every diagnostic entry makes the worker publish a new snapshot (`touch()`), and
  its `diag.last` says the newest `seq`. The view fetches `{ since }` its newest `seq` only when a snapshot's
  `diag.last` is higher, at most every 250 ms, so an idle open view costs nothing beyond the snapshots the page
  renders anyway. Measured: 1.06 % of a core over 10 s with 8 000 entries in the view and four instruments logging
  (y7; d12 and l8 have the same 3 % budget; d12 measured 0.88–0.94 % in the same run without the view).
- **Windowed rows of a fixed height** (34 px; 104 px cards under 760 px, the same in the CSS and `ROW_H`/`CARD_H`):
  a cell is one line with an ellipsis and its full text on hover; the row's time opens the entry in full. 8 000
  entries open in 179 ms with 22 rows drawn, scroll to the oldest in 110 ms and filter in 272 ms (y6). The ring holds 2 000 per
  instrument, and the page keeps no more (`DIAG_KEEP`).
- **Native `<dialog>`** rather than a hand-made focus trap: `showModal` gives the trap, the inert page, Escape and
  the top layer (a second dialog stacks on the first). The two dialogs are siblings in `BenchTool`, not nested in
  JSX, so a `close` of one never reaches the other's handler; each checks `e.target === e.currentTarget`.
- **Entry messages stay the worker's English** (as the events file); the kind's word is in the visitor's language.
  The worker's `panel` and `panelEnd` messages still say "Front panel given back / taken back" where the page now
  says "Pause reading / Resume reading" (X4): a worker words step should change them (`diagnostics.ts`, line 65).
- **The checks make up warnings, the round trip is real.** The simulated bench cannot miss an answer from the page,
  so `check-x5.mjs` adds made-up entries to the state's `diag` and to the `diagnostics` replies (numbered from
  2 000 000 so they never meet the worker's numbers; it records each request's `since` and `limit`); the paused
  and resumed reading in y2 are real worker entries, and Acknowledge posts real `ackDiagnostics`.

## Checks

- Browser, static export on 3061 (`npm run build:export`, a plain static server), headless Edge: **122 passed, 0
  failed, 0 skipped** (107 before), one full run on the export built after the last code change; `--deck` alone
  passed 55 of 55 before it. New: y1–y14 and y5b in `check-x5.mjs` (called by `check-deck.mjs` after x10, so `--deck`
  runs them too); `check.mjs` hands the downloads to `deckChecks`; `check-x4.mjs` exports `CONTRAST`.
- `npm run typecheck` and `npm run check:repo` (9 of 9, EN/NB parity among them) pass; the bench unit tests pass on
  Node 26.8.1 and Node 22.24.0 (139 each, 5 new in `lib/bench/view/format.test.ts`). `npm run verify` was not run
  whole.

## Left for later

- The worker's panel messages in the new words (above).
- Copy debug takes the worker's report once per opening (and on **Take it again**); it is not live.
- A way for the browser check to drive the simulator (miss, hold, pull) through the worker (X4's note), which would
  make y5's warnings real.
