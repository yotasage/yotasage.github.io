# Instrument control: step X6, the findings of review 3, D60 and D61

Step X6 fixes the findings of [review-3.md](review-3.md) and carries out two decisions the owner made during it:
**D60** (HOLD is never guessed) and **D61** (the tool shows only what it knows), both in [plan.md](plan.md). The
coordinator's first D60 (keep the frozen-reading detector, only mark a suspected HOLD) was replaced by the owner's
"We will never guess HOLD" while the step ran; nothing of that first version is left.

## The findings

| # | What was done | Test |
| --- | --- | --- |
| 1 | **Fixed by D60:** the frozen-reading detector (`watchHold`, `FROZEN_MS`, `FROZEN_READINGS`, `QUIET_WINDOW`, `QUIET_SHARE`, the `equal` ring, the held-back buffer, the `hold` gap, `stats.frozen`) is gone from `lib/bench/drivers/hmc8012.ts`. Every reading is passed on as it is kept. | `hmc8012.test.ts` "D60 (X6), review 3 findings 1 and 2": noise for 20 s, then still for 300 s: 1 599 rows for 1 597 conversions, a row every conversion (longest time between rows 200 ms); the review's probe (1): a reading that changes every 4, 10 and 2 s: 1 596 rows for 1 597 conversions each (the review: 75 and 30 rows). |
| 2 | **Fixed by D60** (no verdict is kept any more). New settings also reset the missed-answer flag. | The same test, probe (2): range changed after 20 s of noise, a reading that changes every 20 s: 1 596 rows for 1 596 conversions (the review: 16). |
| 3 | **Fixed by D60:** nothing guesses HOLD, so nothing states a guess. `MeterState.held` stays, always false until a query for HOLD is found (run 2 tries the candidates of notes-X1.md F6); the page's HOLD light, "Held on the instrument" and the `hold`/`holdEnd` diagnostic kinds stay wired to it, unused, for a HOLD the meter reports itself (my call: they cost nothing and the next step needs them; they show only if a driver ever sets `held`). The note (`bench.note.real`, EN and NB) and howto.md say the tool does not know HOLD and writes the held reading as shown, one row per reading. | `hmc8012.test.ts` "D60 (X6): HOLD at the panel is never guessed": 17.5 s of HOLD on the simulator, 251 rows for 250 conversions, no gap but the stop, `held` false. |
| 4 | **Fixed:** a missed answer no longer restarts the tracker (`failed` sets `missed` instead of `lastText = null`); the next reply counts the conversions since the last answered poll by their bounds and keeps the hidden ones with the value before (D45: the count stays, the values are lost), counted in `stats.carried`. The file and `compare.mjs` then agree: no hole, rows = conversions. The trace is the `fault` line (`code=timeout; fatal=no`) in the events file and the `missed` diagnostic entry, as before. | `hmc8012.test.ts` "review 3 finding 4": two missed answers in a minute, each a `FETC?` and the `DATA:LOG:STAT?` that asks why (about 2 s, ten conversions): 300 rows for 300 conversions, 16 carried; with the old reset 284 rows for 300 (checked by putting the reset back). Also twice a 350 ms busy meter: 300 for 300. |
| 5 | Left for later: one doubled first reading in about 250 starts (0.4 % of starts, never a missed one). Skipping the re-centring until the first change narrows the bounds touches the tracker's every path; with run 2 next and the held-value rule up for the owner's reconsideration (D61), it waits. Backlog line below. | – |
| 6 | **Fixed by D60:** no row is held back, so a Stop or a Start mid-run finds its rows on the right side, and the live view's last reading time moves with every row. | The HOLD test: 2.5 s after the press the rows of those 2.5 s are already written (12 ± 2). |
| 7 | **Fixed:** `bar.mjs` leaves a gap out only when the events file (`--events`, new; `--key HMC8012:<serial>` picks the meter's lines, the session's always count) has, within 2 s of it, a pause at the panel (`panel-pause`/`panel-resume`), a lost link (`disconnect`, `connect`, `gap`/`resume reason=fault`) or a stop (`reason=stop`, the session's `start`/`stop`). Any other gap, and every gap when `--events` is not given, counts its rows as missing, fails the rows with "a gap of … s at … with no pause, lost link or stop", and is listed as "GAP WITH NO REASON". The share of the run left out is printed. A suspected HOLD no longer exists, so no gap has that reason. README and real-run.md give the new call. | `selftest.mjs`: the 4 min gap passes for a pause, a lost link (disconnect, fault gap) and a stop; fails for a `hold` gap, a missed answer with busy, another meter's pause, a note, no events file and a 1.6 s hole; the command line with and without `--events`. |
| 8 | **Fixed:** `bench.note.real` (EN and NB) says run 1 wrote about 10 % too many rows at SLOW, that the fix is checked on simulated meters and on that run's timing, and that the next run on the instruments is the real check. | `check:repo` (EN/NB parity). |
| 9 | Left for later: `core.ts` is at 40 037 bytes of the 40 960 budget, and the scan's frozen-to-lost change needs a move out of it first. Fixed in X7 (notes-X7.md). | – |
| 10 | Left for later, for the same reason (`settle` in `core.ts`). Fixed in X7 (notes-X7.md). | – |
| 11 | (a) **Fixed:** a trip that clears is a `settings` entry, not a new `trip` warning (`diagnostics.ts`). (b) **Fixed by D61** (no mode is inferred any more; an interim margin fix was dropped with it). (c) Left as it is (the review calls it fine). | `gaps.test.ts`: OVP cleared gives `settings`. `hmc8042.test.ts`: the D61 tests below. |

Backlog for later (filed 2026-12-16: finding 5 is BL521 in docs/backlog/bench.md): finding 5 (skip re-centring until the first
change narrows the bounds), findings 9 and 10 (after a move out of `core.ts`).

## D61 in the code

- (a) `SupplyChannel.modeInferred` and the readback inference are gone: `modeOf(channel, live)` gives CV or CC only as
  the condition register reports it, `?` (no mode shown) when it reports neither. The state read no longer asks
  `MEAS:VOLT?`/`MEAS:CURR?` for it. The mode event has no `inferred`; the events file has no `modeInferred=`/`inferred=`.
  The page's `InferredMark`, the ≈ badge, their CSS and the words `bench.mode.inferred*` are gone; the card's mode item
  shows "–" for `?`.
- (b) The `busy` event, `stats.busy`, the `busy` events line kind and the `busy` diagnostic kind are gone. A timeout is
  a missed answer (`fault`, non-fatal, counting towards the three in a row like any other); when the meter's own
  logging started or stopped within `BUSY_WINDOW_MS` the fault has a `note` ("came 1.2 s after the meter's own logging
  started", or "came as …" when the question that asked why saw the change), written as `note=` in the events file's
  `fault` line and added to the diagnostic entry ("No answer in time. It came 1.2 s after …"). Words
  `bench.warn.kind.busy`, `bench.warn.busyHelp`, `bench.diag.k.busy` gone.
- (c) The display's status line says "Reading" (`data-link="read"`), "Paused" or "No link"; never "Local" or "Remote".
  The words that said an instrument stays in Local (the Pause/Resume help, the soft keys' help, the limits note, EN
  and NB) say only what the tool does.
- (d) A supply's display shows "Log?" (`data-unread`, the label colour with a dotted underline) with "The supply's
  own log is not read: the tool cannot tell whether it is on." on hover and read out with it (EN and NB). It is not a
  tab stop: a front has exactly one (check-deck d2), so keyboard focus does not show it.
- The held-value rule (D45, X1) is unchanged, as D61 says.

## Checks (shortened by the owner for the night: --deck only; the full browser check and Node 22 tomorrow)

- Bench unit tests: 141 pass on Node 26.8.1 (and on Node 22.24.0 before the last page-only changes) (`scripts/run-unit-tests.mjs` with every
  `lib/bench/**/*.test.ts`, found with `find`). **The count:** review 3 ran the 11 files of
  `git ls-files 'lib/bench/**/*.test.ts'`, a pathspec that misses `lib/bench/links.test.ts` (directly under
  `lib/bench/`, 7 tests): 132 + 7 = 139, as notes-X5 said. X6 replaced the two F6 tests with four and the two F5
  supply tests with two: 141.
- `npm run typecheck`, `npm run check:repo` (9 of 9) and `compare/selftest.mjs` pass.
- Browser check on the static export on 3061: before D61, the full check passed 122 of 122. After D61 a full run gave
  117 of 122: l3 (the Screen look's dim state keyed on `data-link='local'`), l6 and d2 (the supply's "Log?" was a tab
  stop) and x1 (the words check matched the key names `bench.deck.*.local`) were fixed after it; **y10** (the debug
  CSV's state rows) failed in that run for a reason not yet looked into: for tomorrow's full run. `--deck` after the
  fixes: **55 of 55**. x1, x2, x4, x5, x9 (check-x4.mjs), d5 (check-deck.mjs), l3 (check-looks.mjs), r6 and
  r12 (check-u5.mjs) and check-x5's made-up kinds follow D61's words and signs.
- For tomorrow: the full browser check (y10 first), Node 22 on the final code, findings 5, 9 and 10.

## The full checks on the final code (2026-12-16, 243e9200, the code live on the site)

- Bench unit tests on Node 22.24.0: **141 of 141**.
- `npm run verify` on Node 26.8.1: typecheck passes; `npm test` 2 187 of 2 191 (3 skipped), the one failure the
  plotter's 10M-sample slicing budget (`lib/plotter/worker/sliced.test.ts`: slice 17.6 ms against 10 ms, while the Node
  22 tests ran at the same time), which passes when run alone; `check:repo` 9 of 9 and the static export (71 routes)
  pass when run after it.
- Browser check on that export on 3061 (a plain static server), headless Edge: the full check **122 of 122**, then
  `--deck` three times, **55 of 55** each. **y10 passed all four times** (JSON and CSV of the same report time, 927
  key,value rows and 18 entries of 8 fields, as many as the JSON). The code gives both files from the one report taken
  when the dialog opens, so their names and entries cannot differ; X6's one failure was not reproduced and its cause
  is not known (that run's output was not kept). If it comes back, keep the run's output.
