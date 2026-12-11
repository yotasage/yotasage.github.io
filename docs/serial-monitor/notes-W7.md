# Notes of step W7: the words and the whole harness after the third feedback

Step W7 of [feedback-3.md](feedback-3.md), 2026-12-11, alone on a quiet machine (every run under
`.local/harness.lock`, each wrapped in `timeout`). The state is in plan.md, "State after the third feedback".
Decisions D710–D712 in [decisions-build-8.md](decisions-build-8.md); no new backlog rows; BL646 done.

## Words

- **Guide** (`lib/ui/i18n/serialGuide.ts`, `serialGuideNb.ts`, 26.5 and 26.7 kB, so no split; D711): new paragraphs
  `ports.sim` (the examples' SCOM names, `{port}`), `captures.noport` (a capture belongs to no port), `captures.name`
  (a tile's own name, double-click or F2, `{{serial-ti-name|Name on the tile}}`), `captures.meter` (▣,
  `{{serial-values-meter|Show the values as meters}}`), `captures.names` (Name in the file, either name in a
  template), `logging.select` (several logs: Ctrl, Shift, Ctrl+A, the checkboxes, a phone's taps, one question);
  changed `captures.hover` (the tile's name first), `captures.csv` (`temp [°C]`), `captures.text` (`{port}` writes
  SCOM1), the flow figure's port `SCOM1` and its alt text. `GUIDE` in `components/Serial/SerialViews.tsx` lists them.
  W1's compact section and W6's × were already in the Guide and not written twice.
- **howto.md**: SCOM names in the first minute, several logs in Logging, "belongs to no port", a tile's own name, the
  meter view, square-bracket units, Name in the file and `{port}` in Captures, tiles and logs.
- **Status note** (`serialNote.ts`, `serialNoteNb.ts`, D712): "for tiles, large meters and logs"; What is checked
  names the meter view's, port names' and several logs' own checks.
- **Backlog**: BL646 moved to backlog/done.md; W1's BL635 renumbered BL665 (D710: `main` used BL635 for the logging
  engine in 6b8806a9). BACKLOG.md on this branch: serial-monitor next BL666, other.md 59 open rows, total 393.

## Runs

| Run | Result |
|---|---|
| `npm run verify` | passes: both typechecks; 2 046 unit tests (the whole site), 2 043 pass, 3 skipped, 0 fail; check:repo 9 checks; build:export 70 routes |
| Unit tests on Node 22.24.0 as CI | 2 046 tests, 2 043 pass, 3 skipped, 0 fail |
| `npm run check` | 172 rows: 169 PASS, 0 FAIL, 3 SKIP (information benches) in 381 s |
| `npm run ui`, every area | 430 rows in 21 areas: 430 PASS, 0 FAIL in 949 s (W6's × in earlier rows needed no fix) |
| `npm run perf` | 15 budgets: 14 PASS, **B-TYPE** find field p95 21.5 ms over 13 keys (budget 20; BL605's known edge) |
| `UI_ONLY=find,perf,guide,bjs npm run ui` (rerun, with the figure's `SCOM1`) | 46 rows: 45 PASS, 1 SKIP (measured, no budget); B-TYPE find field p95 18.8 ms, send bar 17.2 ms |
| `node perf.mjs --collect` after the rerun | 15 budgets, 0 FAIL or missing |

Budgets as after V6b: B-RATE in the page frames p95 16.8 ms, 0 lost (4×: 16.9); B-LATENCY at B-RATE p95 18.3 ms;
B-SCROLL ≤ 16.9 ms; B-FIND first match 84–88 ms, whole scan 105–117 ms; B-MEM 113.7 MB for 1 M lines; **B-JS 119.4 kB**
of 120 (V6b 118.2, W4 119.3; the status note's three words); B-START 192–202 ms, an example 98–99 ms.

## Looked at

The Guide's chapter at 1280 px in Light (V6a's shots): the flow figure's port read "SCOM1 · Lab / board" over two
lines, so it is `SCOM1` alone; the new paragraphs sit under The list of captures and Tiles.

## Left

Nothing new. The merge with `main` meets BACKLOG.md's counters on both sides: `main` has other.md 48, total 382,
next free BL503 and serial-monitor next BL636; merged: other.md 63, total 397, next free BL503, serial-monitor next BL666.
