# Notes from step W1 (feedback-3.md R33–R36)

Decisions D650–D654 in [decisions-build-8.md](decisions-build-8.md); module map in
[modules-page-2.md](modules-page-2.md) "The third feedback (W1)"; backlog BL635 (renumbered BL665 in W7, D710).

## What was built

- **R33, selection and find colours (D650).** The selection is the page accent with the accent's own ink, painted over
  find (its Highlight has priority 1). Find is a marker yellow (Light) or deep amber (Dark), the current match orange
  (Light) or the bright warn (Dark), each with an ink of 4.5:1 or more; the current match's row keeps the soft wash.
  High Contrast is unchanged. Numbers, computed from the page's own colours by `ui-w1.mjs`:

  | Theme | Selection on terminal | Text over selection | Find on terminal | Text over find | Text over current |
  |---|---|---|---|---|---|
  | Light (`#ffffff`) | `#4f46e5` 6.29:1 | white 6.29:1 | `#fde047` 1.32:1 | 13.54:1 | `#f97316` 6.37:1 |
  | Dark (`#131316`) | `#818cf8` 6.22:1 | `#081221` 6.29:1 | `#a16207` 3.77:1 | 4.72:1 | `#fbbf24` 11.1:1 |

  The capture marks (`--pl-good-soft` with the green underline: Light `#e4f3ef`, Dark `#182e28` over the terminal) are
  apart from the other three by lightness (1.5:1) or hue (40°) in both themes. The Light find yellow is under 3:1
  against white, as every browser's find colour is; it is told apart by its saturation and the brief asked 3:1 of the
  selection only. Screenshots `.local/serial-shots/w1-select-{light,dark,hc}.png` (a selection of `samples/s` over a
  find match of `samples`) were looked at: the selection reads as one solid indigo block over the yellow or amber.
- **R34, tiles that fit (D651).** No widest size on a tile; the label keeps a 150 px cap; the value and unit parts keep
  the width (in `ch`) of the widest text they showed. The 25000000 tile is 288 px wide at 1440 and 390 px (its
  min/max/mean line makes it that wide), the value 105.6 px, steady over six reads 0.3 s apart.
- **R35, compact Captures section (D652).** One line per capture: its name and ×; the name opens the capture, its
  tooltip has the capture in words. No pin and no count (the pin and the readings are in the Captures view and the
  logger editor). The Captures view is unchanged. The Guide's words on the section and howto.md say so.
- **R36, units in square brackets (D653).** Inspector › Tile, the logger editor's columns and values, and the CSV
  header the engine writes (`time,temp [°C]`). The logger preview finds a column by `name [`. JSON keys have no
  units. A logger running while the page is updated keeps `temp (°C)` in its files until it is started again (the
  header is resolved once per logger; files are never appended to).
- **Found on the way (D654):** the capture delete question's title id was the same in the Monitor's section and the
  Captures view; it is now each instance's own.

## Grep: no `name (unit)` left

`grep -rnE "\((°C|%|hPa)\)|\(\$\{[^}]*unit[^}]*\}\)|\(\{unit\}\)" components/Serial lib/serial lib/ui/i18n/serial*.ts
docs/serial-monitor/howto.md scripts/harness/serial/*.mjs` finds only `ui-w1.mjs`'s own check that no `(°C)` is shown.
Also searched: the escaped form `\(°C\)` in harness regexes (one in `ui-u2b.mjs`, changed), header parsers that look
for `name (` (one in `loggerPreview.ts`, changed).

## Checks

- `npm test`: 2035 tests, 2032 pass, 3 skipped, 0 fail.
- `UI_ONLY=select,values,loggers,phone,terminal npm run ui`: 184 rows, 182 PASS, 2 FAIL. Both fails were looked at:
  `ui-u2b.mjs` expected `temp (°C)` (changed to brackets, rerun below); "the choices of the Tile Inspector fit their
  fields (finding 19)" fails on W2's port name `SCOM1 · Lab board with a temperature sensor` (277 > 254 px), which is
  W2's change running in the same worktree, not W1's.
- All 8 `ui-w1.mjs` rows pass; `ui-v2b.mjs`'s 10 rows pass against the Captures view's rows and the Monitor's compact
  row.
- `npm run verify`: passes (typecheck, 2035 tests with 0 fail, check:repo, static export of 70 routes).
- `UI_ONLY=loggers,bjs npm run ui` after the `ui-u2b.mjs` fix: 60 rows, 60 PASS. B-JS 119.2 kB (≤ 120; W2's and
  W3's changes in the same worktree are in that build too).
- `npm run check` (serial harness) stops before its rows: `tsc` refuses `lib/serial/simPorts.test.ts` (W2's new test
  in `lib/serial/`, which `compileSerial` compiles with `rootDir` `lib/serial`) because it pulls
  `page/link.ts` → `colorRules.ts` → `lib/ui/swatches.ts`. That is W2's file; W1 changes nothing `check.mjs` reads
  except the CSV header, whose engine tests are in `npm test` (passing), and no serial check expects `(°C)` (grep).

## Left

- BL635 (now BL665, D710): the value part's width never shrinks while the tile stays.
- The Guide's chapter and howto.md say the section is compact; W7 reviews the Guide as a whole.
