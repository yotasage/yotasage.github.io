# Notes from V4: the logger's Values and row

Step V4 of [feedback-2.md](feedback-2.md) ("What a logger writes", R29, R32, D504, D505). Decisions D600–D609 in
[decisions-build-7.md](decisions-build-7.md); module lines in [modules-page-2.md](modules-page-2.md) ("The logger's
Values and row (V4)") and [modules.md](modules.md) ("The logger's row (V4)"); backlog BL630–BL633 in
[../backlog/other.md](../backlog/other.md).

## What changed

- **Values and row** (D600): the logger editor's Format section (format, time) now comes first, then Values and row:
  the values it picks (V2a's ticks with their capture links, pins and Rename), **New capture…**, what one row holds and
  when it is written. Raw logs have no such section (as before).
- **New capture…** (D601) replaces the typed capture rows that V2a kept as "Add a capture to the list". It opens the
  builder for a new capture in Inspector › Capture and marks the draft as waiting (`Draft.waitFor`, the list's capture
  ids then); the first capture the list gains while the draft is open has its values ticked in the draft, applied with
  the logger's Apply. The builder itself is unchanged (it is V3b's file): the tie is the list, not a callback (BL633).
  A logger kept with captures of its own (D551) keeps its Captures section, without "Keep the last value".
- **CSV and JSON rows** (D603, D604): chips in order, each with its header: a value's own header field
  (`LoggerEntry.headers`, D547; V1b's engine already kept headers apart from column ids, so the spec was not
  extended), a field's fixed header (time, device_time, source, line). "+ Add a column…" (the fields and the picked
  values not in the row), × (never the last), ◂ ▸ and Alt+← Alt+→ on a focused chip; ← → move the focus, Delete
  removes. A logger has no columns of its own until a chip changes, so an old one nobody edits writes the same bytes.
- **Text rows** (D606): "Each row is" the time and the whole line (default) or a template; the template's "+" puts
  `{name}` at the field's selection; unknown names and unclosed braces are flagged, and the engine's refusal keeps
  Start and Apply off.
- **When a row is written** (D602): any of its values (default), the same with the others' latest values (D362's
  "Keep the last value"), all of them (`when: 'all'`), at most every N s with the latest values (`every` +
  `keepLast`, with a seconds field). Older specs' `every` without `keepLast` and `all` with `every` are shown as their
  own choices while the spec has them. The separate "Keep the last value" checkbox and the Format section's "At most
  one line every (s)" are gone; "Only when a value changes" stays under the select.
- **The preview** (D605): the file's lines before its first row (clock pair line, CSV header) and its newest 8 rows,
  as the engine writes them for the draft's planned spec, for every format and the template; loggerPreview.ts now
  loads mods.ts, so modifiers, units and renamed pairs show as the worker writes them.

## Verification

- Unit tests: `lib/serial/page/loggerRow.test.ts` (5): names put in at the caret; chips and the spec's columns and
  headers both ways (the written-out default row plans the same file as the default); "when" and the spec both ways,
  older specs included; the preview's header and newest rows equal a separate engine run for CSV with moved chips and
  a header of its own, JSON, a template with a × 1000 modifier and the whole line; two values from different lines at
  most every 5 s. Whole `npm test`: 1446 of 1449 pass (3 skipped).
- `npm run verify`: typecheck and the unit tests passed; check:repo failed once on a comment in
  LoggerRow.tsx that read `from "+"` (the licence scan took it for a package), reworded, and `npm run check:repo` then
  passed (9 of 9). A later verify stopped in typecheck on `lib/ui/i18n/serialGuideNb.ts`, another step's unfinished
  Guide words, not this step's files, so `build:export` was not reached; the harness's `next build` of the same code
  passed.
- `npm run check` (scripts/harness/serial): 169 rows, 166 PASS, 0 FAIL, 3 SKIP.
- `UI_ONLY=loggers,values,session,link,phone,bjs npm run ui`: 161 rows, 160 PASS, 1 FAIL: the V4 template row compared
  the file with the board's values read before it ran (a harness fault, fixed); `UI_ONLY=loggers` again: 56 of 56,
  every V4 row among them (CSV `time,temp`; Alt+← and ◂ ▸ and a header → `T1,time`; Apply and Ctrl+Z; the template
  `{time}  T1 = {temp} °C` with 5 of 5 lines as written; New capture… ticks `vbat`; the GPS rows 5.01, 5.00, 4.99 s
  apart with both values), and `session`'s old logger row (time, temp; "with that line's values" every 3 s; nothing
  to apply; its rows ≥ 3 s apart).
- Rows changed for V4: ui-loggers.mjs (the clock logger's "at most one line every 3 s" through the select; the
  preview and runaway rows pick list captures), ui-u2b.mjs (captures in the list, ticks, the chips, "keep" in place
  of the checkbox, the 390 px row with four chips).
- B-JS: 118.4 kB of 118.5 (the editor and its row load lazily).

## Open points

- BL630 drag a chip; BL631 a field column's own header (needs a per-logger header map in the engine); BL632 V1b's
  check sentences are English only in the editor; BL633 the "New capture…" tie picks the first capture the list gains,
  wherever it was added.
- The harness's "two values from different lines" uses the GPS receiver (D608): the weather station prints all its
  values on one line.
