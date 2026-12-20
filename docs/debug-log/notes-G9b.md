# Notes of step G9b: the page half of G9 (2026-12-19)

Step G9 of [plan.md](plan.md), part b (G9a built the engine half, [notes-G9a.md](notes-G9a.md)). Branch `debug-log`.
Module map: [modules.md](modules.md) "The page (G3, G9b)"; visitors' guide [howto.md](howto.md).

## What changed

- **Settings kept:** `BenchSettings.debug` (`lib/bench/view/settings.ts`, `setDebug`), read back through
  `readDebugSettings` (stored before G9: the defaults, an odd value its own default). `lib/bench/view/debugFields.ts`
  holds each number field (unit, range, get, set); its test checks both ends of every range against the reader.
- **The hook** (`components/Bench/debugLog.ts`): every `debugStart` carries `settings.debug` (at Start, after a
  reload, on a tick change); a change of `settings.debug` while on is sent once at once (`sent` ref), and the page's
  watched probes follow the mode (`captureWatch(ticks, debug.trace)`, no longer `DEFAULT_TRACE_MODE`). Mark now:
  `mark()` / `marking` (`asking` → `writing` → `written`, or `none`, `failed`).
- **The card** (`DebugLogSettings.tsx`, under Start/Stop so Start stays by the ticks): four mode radios with a line
  each; three caps in MB with "Holds about N at the current rate. <stored> of <cap> used." (before the first minute
  "shows after its first minute", off "shows while it is on", the guard's lower cap "Held at … for now"); Advanced
  (`<details>`, closed, a "Changed" tag when anything in it differs): 14 trigger ticks with the 5 thresholds (ms), the
  4 windows (the max-window note while episodes are on), the episodes' tick and 10 timings (opening and the sample
  periods in min, the rest in s, the rise factor ×). Fields apply on leaving or Enter, only in range (else an alert
  with the range and the value kept, `aria-invalid`), Escape puts the value back. Reset to defaults (shown when
  anything differs) puts mode, caps and Advanced back and moves the focus to the chosen mode. The card's state adds
  the retention line.
- **The chip:** "Debug log on · <stored> · n captures" (captures only while they run: SCPI ticked, mode not Off). Its
  panel: file, plain size and lines, the retention line, an open episode ("A fault going since 02:14: link-timeout
  M2 ×5 200", or its opening), the guard's lower caps (`quota.scaled`), Mark now (disabled with the reason when no
  captures run) and its state line, Open its settings, Stop.
- **Files:** debug rows say "Debug log: events" / "Debug log: SCPI trace"; the rows of the view's session add what
  they keep ("events: whole run · trace: last 9 d · 12 captures (3 dropped)", the trace row its own part). The events
  Download is G9a's one text; the trace's Download gives `.gz` and a quiet "Plain" the text. The search finds the
  new words.
- **Words:** 93 new keys in `lib/ui/i18n/benchDebug.ts`, English and Bokmål; `bench.dlog.dropped` no longer says 200 MB.
- **howto.md:** the modes, caps and the free-space guard, captures, Mark now, Advanced, episodes, the chip, the Files
  rows and the download's shape, the folder copy (Not copied / Plain / Compressed). That covers BL589's page words.

## Decisions

- The chip shows the stored size (what the caps count); the panel and the card keep the plain size and lines.
- The trace row's main Download is the `.gz` (a trace may be gigabytes as text); Plain stays one click away.
- "Written" for Mark now is read from the snapshot (one finished or dropped capture more than at the answer): exact
  enough here, an exact field is BL597 (worker files, G8b's).
- `holdsMs`, `perHour` and the caps come only from `retention`; the page computes no rate.

## Tests and checks

- Node 22: `lib/bench/view/debugFields.test.ts` (4) and `settings.test.ts` (debug field): 24 of 24.
- Browser, static export on 3071: `--g9` g9a–g9k (see the harness README; the download's events section and each
  capture equal to the OPFS files, the trace `.gz` unpacked equal to its parts, the folder copy's `.gz` files equal to
  the browser's own), `--g3` (g4 and g13 read the new row words; g13 takes the trace by Plain and waits for the rows'
  compress to settle before its click: one run in three missed the moving button), `--c9`, `--k4`: g9 13 of 13 (twice),
  g3 17 of 17 (three times), c9 20 of 20 (one earlier run stopped at a data file's download, a flake outside the debug
  rows), k4 11 of 11; no console errors. Screenshots looked at: the card on and off at 1280, Advanced and the card at
  390, the chip's panel at 1280 and 390.
- `npm run verify` on Node 22 stops at `npm test`: 2515 of 2523, 3 skipped, 5 fail, none in this step's code: plotter
  F52 (fails on main), two plotter timing budgets (sliced exports, analysis jobs), the serial monitor's captureMigrate
  and colorRules (fail alone on untouched files, as in G10). `npm run typecheck`, `npm run check:repo` (10) and
  `npm run build:export` (71 routes) pass when run on their own.

## For the coordinator

- BL597–BL599 added (Mark now's exact state, found sessions' retention words, trigger severities on the page); the
  index's next free is BL700, as BL567–BL599 are all given and BL600–BL699 are the serial monitor's: change it if
  another range was meant.
- No engine change was needed. G8b's BL585 (`episode-part-end`) and BL586 would want words in the chip's panel only
  if the coordinator wants per-part closes shown (today the panel reads `retention.episode` as it is).
