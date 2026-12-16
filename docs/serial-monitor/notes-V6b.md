# Notes from V6b: the whole check after the second feedback

Step V6b of [feedback-2.md](feedback-2.md) (V6's done-when: `npm run verify`, the harness's check, ui and perf pass),
2026-12-11, on a quiet machine (one agent, every run under `.local/harness.lock`, each wrapped in `timeout`). The state
is in plan.md, "State after the second feedback". Decisions D640–D641 are in decisions-build-7.md.

## Runs

| Run | Result |
|---|---|
| `npm run verify` (before the fixes) | passes: both typechecks; `npm test` 1 454 tests, 1 451 pass, 3 skipped, 0 fail; check:repo 9 checks; build:export 70 routes |
| `npm run check` | 169 rows: 166 PASS, 0 FAIL, 3 SKIP (the steps' bench rows for information: the lab board any case 119 ns a line, GPS field 3 18 ns, modifiers 292 ns against 105 ns) in 397 s |
| `npm run ui`, every area | 385 rows: 384 PASS, **1 FAIL** in 948 s: files' "the Data tab lists the serial. keys with their meaning" (`serial.captures`, new in V2a, had no meaning); fixed below |
| `npm run perf` | 15 budgets, 0 FAIL or missing, in 867 s (table below) |
| `UI_ONLY=files npm run ui` after the key fix | 11 rows: 11 PASS |
| `UI_ONLY=values,loggers,phone,files,session,guide,bjs npm run ui` after all fixes | 177 rows: 177 PASS, 0 FAIL in 374 s |
| Unit tests on Node 22.24.0 as CI (`scripts/run-unit-tests.mjs`) after all fixes | 1 454 tests, 1 451 pass, 3 skipped, 0 fail |
| `npm run verify` after all fixes | passes (1 451 pass, 3 skipped; check:repo; 70 routes) |

No row failed once and passed on a rerun: there are no new flaky rows. The known ones (BL600, BL602, BL603, BL605,
BL615) did not show in these runs; B-LATENCY and B-TYPE passed this time.

### Budgets (perf)

| Budget | Measured |
|---|---|
| B-RATE | in the page 70 s followed, 0 lines lost, frames p95 16.8 ms, backlog 16.6 ms; worker 900 000 lines read back equal |
| B-RATE 4× | 0 lost, frames p95 16.9 ms (≤ 33), backlog 16.5 ms |
| B-RATE-LOG | four loggers, every journal complete (raw, text, CSV, JSON), also at 4×; 1 278 k lines/s through the loggers in Node |
| B-LATENCY | 1 line/s max 6.5 ms; at B-RATE p95 18.5 ms (max 23.0), in the page 70 s p95 18.6 ms; with four tiles p95 18.0 ms |
| B-TIME | shown: 40 of 45 stamps below 1 ms, 0.2 ms p99 added; hidden: S6b's hour (not run again) |
| B-SCROLL | wheel p95 16.9 ms, thumb drag 16.8 ms, wrap 16.8 ms; with Inspector › Capture's marks 16.8 ms |
| B-FIND | first match 55.1 ms, the whole scan 88.5 ms; filter rows at 61 ms; Node benches 0–22 ms |
| B-TYPE | send bar p95 16.4 ms, find field p95 18.5 ms (p95 ≤ 20) |
| B-PREVIEW | 0.8 ms p50, 1.2 ms max a keystroke over 200 lines |
| B-MEM | 1 M lines 113.9 MB above the empty page (page 26.9, worker 87.0); worker alone 97.9 MB |
| B-JOURNAL, B-COPY | flush p95 0.6 ms; a disk part 62–65 ms; the join 589 ms per 100 MB, SHA-256 equal |
| B-SOAK | S6b's 2 h runs (not run again: hours) |
| B-JS | 118.2 kB of 120 (first load), 251.3 kB with the shared chunks |
| B-START | interactive 215.6 ms; an example streams 100.8 ms after its click |

## Fixes (commit 1e4a4f3b)

- **The storage manager names `serial.captures`** ("Captures: the values found in the lines, for tiles and loggers",
  in Norwegian too): `SERIAL_KEYS` in lib/serial/page/keptStore.ts and two words in lib/ui/i18n/serialFilesStore.ts.
  Area files' Data tab row failed without it.
- **A capture in words ends each step's sentence with a full stop** (components/Serial/captureText.ts, D640): in the
  wide Captures view and in Inspector › Tile, "The text between “T1 ” and “ C” Read it as a number" ran together.
- **Link buttons that wrap read from the start; "Used by" keeps each comma with its link** (styles/SerialLoggers.module.css
  `.link`, components/Serial/CaptureRows.tsx and styles/SerialCapList.module.css `.useItem`, D641): the Captures
  section's long tile name was centred over two lines and the next line began with ", logger temperature"; the logger
  editor's capture in words beside a value was centred.

## The owner's look (screenshots)

Taken from the full ui run (1440 px) and a script of V6b's own at 1000 × 720 (`.local/v6b-shots.mjs`, shots in
`.local/v6b-shots/`, not part of the harness):

1. **The lab board as an example opens it**: the Captures section with the capture in words, temp 25.19 °C, its pin
   and Used by (tile T1, logger temperature); at 1000 px the left column is an overlay opened from the toolbar.
   At 720 px high the three sections share the column, so Used by scrolls within Captures.
2. **+ Tile on the weather station, set to the lab board's temp**: the tile shows "–" and "Waits for Lab board with a
   temperature sensor"; Inspector › Tile names where it comes from, its Port and Value, Edit the capture.
3. **Capture this value on the lab board's T1**: Inspector › Capture with "3 of 4", the sample's value marked, the steps
   "The text between … and …" (T1 , C) and "Read it as a number", each with what it leaves. At 1000 px the Inspector
   overlays the terminal (D511), so the marked values in the terminal are partly under it; the step's kind select is
   narrow there ("The text betwee…"), its list shows the whole words. Left as it is.
4. **The Captures view**: the list, twelve sample lines each with its value or "no value", the chosen one marked, the
   steps wide.
5. **The logger editor's Values and row**: temp ticked with its capture in words, "Each row is a template" with
   `{time}  T1 = {temp} °C` and the "+" beside it, the template's help, "When a row is written".
6. **The Guide's chapter** (V6a's shot at 1280 px): F2 worked out on the line, the step kinds, making a capture, the
   two homes; reads well.

## Open points

Nothing new for the backlog. BL618 (where the builder stays) is the owner's choice after trying both.
