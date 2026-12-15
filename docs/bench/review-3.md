# Instrument control: review 3, the fixes after the first real run (2026-12-15)

A review by a fresh Claude session, asked for by the owner (D59), of the range `75962547..658c08b3` on `bench`: steps
X1 to X5 after [notes-R1.md](notes-R1.md). It read notes-R1 and notes-X1 to X5, D56–D59, the whole meter driver, the
diffs of the supply driver, the worker (`core.ts`, `state.ts`, `diagnostics.ts`, `debug.ts`), the Web Serial adapter,
the page's words and `bar.mjs`. No code was changed, nothing was pushed, no instrument was connected and port 3060
was left alone. Each finding is for the coordinator to check and decide.

**What was run** (Node 26.8.1, at `658c08b3`): the bench unit tests (`node scripts/run-unit-tests.mjs` with the 11
files of `git ls-files 'lib/bench/**/*.test.ts'`: 132 pass, 0 fail; notes-X5 says 139, the difference was not looked
into), `npm run typecheck` (clean), `npm run check:repo` (9 of 9), `compare/selftest.mjs` (passes). **Not run:** Node
22, `npm run verify`, the browser harness, `compare.mjs` on the owner's files. Findings 1, 2 and 5 were measured with
a probe: the driver, simulator and session of `658c08b3` copied outside the repo and driven as `hmc8012.test.ts`
drives them (SLOW, 200.47 ms conversions, the 95.24 ms display, 2 ms replies); the probe is not in the repo, and
each row below says how to repeat it.

Severity: **must** = before going live; **should** = fix or decide before the merge; **later** = backlog.

| # | Finding | Severity | Where | A concrete failure |
| --- | --- | --- | --- | --- |
| 1 | **The HOLD detector never learns that an input has gone quiet, so it stops the logging for good.** "Moving" is judged from the last 50 rows passed on (`equal` ring, filled only in `pass`). Rows of a run taken as HOLD are dropped without entering the ring, so the ring keeps saying "moving" and every later run of 3 s or more is HOLD again. | must | `lib/bench/drivers/hmc8012.ts:577` (`watch`), `:579` and `:588` (dropped rows), `:614–618` (the ring) | Probe: 20 s of noise, then a reading that changes every 4 s for 300 s: **75 rows for 1 497 conversions**, 75 `hold` gaps, 1 421 readings dropped; every 10 s: 30 rows, 1 466 dropped. Every 2 s: 1 496 of 1 497 (fine). A DAC that stops stepping into a quiet level, a source on a coarse range or a slow drift would log one row per change with the page saying "Held on the instrument". The test at `hmc8012.test.ts:486` shows only the first such gap, not that it never ends. A fix that keeps the idea: count the dropped rows into the ring as equal ones (after one false HOLD of about 3 s the input counts as quiet and rows go on), and write the rows of that first run rather than dropping them when the run ends by a change of a few counts. |
| 2 | **A new function or range keeps the old "moving" verdict.** `take` resets `watch`, `lastText` and `lastRow` on a new `settingsKey`, not the ring (`equal`, `equalSeen`, `equalCount`), and the next reading sets `watch` from it. | must | `hmc8012.ts:711–718` | Probe: noise on 40 V for 20 s, then the range changed and a reading that changes every 20 s: **16 rows for 1 496 conversions** in 300 s, 15 `hold` gaps. The same for a change to a slow function (temperature, a quiet resistance). Reset the ring with the settings. |
| 3 | **The page states a guess as a fact, and the note leaves out its cost.** HOLD is inferred from 3 s without change; the state says "Held on the instrument" and the note says "HOLD pressed on a meter is recognised after about 3 s". Neither says that a reading that stands still for 3 s after a moving stretch is taken as HOLD and **not written**. HOLD is also not a warning, so rows dropped this way leave no mark. | must | `lib/ui/i18n/benchWarn.ts:7–8, 47–48`; `lib/ui/i18n/bench.ts:21, 230`; `lib/bench/worker/diagnostics.ts:22, 67` | With finding 1, a visitor's quiet input stops being logged and the only sign is an amber "Held". Say what is known ("The reading has not changed for 3 s: taken as HOLD, no rows are written"), put the limit in `bench.note.real` and howto.md in both languages, and make an inferred HOLD count in the warning mark (or show the dropped-row count, `stats.frozen`, where the visitor looks). |
| 4 | **A missed answer loses its conversions without a gap.** `failed` sets `lastText = null`; the next reply starts the tracker again, so the conversions made during the timeout (300 ms) and the `DATA:LOG:STAT?` that `explain` waits for (up to 1.5 s) are not counted (D45: "the count stays, its value is lost" is kept for late replies, not here). No `gap` event says so. | should | `hmc8012.ts:366–376`, `:395–413`, `:422–432` | One `FETC?` not answered at SLOW: 1 or 2 rows fewer than the meter's log, up to 8 when the meter is slow to answer `DATA:LOG:STAT?`. `bar.mjs` allows ±2 rows and sees no gap (a gap is over 1 s), so two missed answers in the rerun fail D56's rows for a reason the driver knows. Either keep the count across the timeout (rows with the value before) or emit a gap that the events file and `compare.mjs` can read. |
| 5 | **Bounds wider than a period are re-centred, and the hold rule then fires before it is certain.** After a start, a missed answer or new settings the bounds are 308 ms wide; re-centring to one period moves `hi` about 55 ms earlier than the latest time the next conversion can come, so a held row can be counted while the next (different) reading is not yet on show. | later | `hmc8012.ts:425–426`, `:442–447` | Probe: 950 starts over every phase of the conversions and the display, every reading new, 3 s each: **4 starts wrote the first reading twice** (0.4 %, e.g. conversion phase 4 ms, display phase 60 ms), none missed. Also once per missed answer and per settings change at the same odds, and on an input that was still for long (bounds reach a period after about 7 s until the period is learnt). Small against R1's 10 %, but "one row per reading" is not exact at a start: skip the re-centring until the first change has narrowed the bounds, or say so. |
| 6 | **Rows held back for the HOLD watch miss a Stop and precede a Start.** On a moving input the equal rows of a run wait in the driver (up to 14 rows, 2.8 s) and reach the worker at the next change; the worker decides `i.logging` then. | should | `hmc8012.ts:580`, `lib/bench/worker/core.ts:575–585` | Stop logging during a run of equal readings: its rows (up to 2.8 s) are not in the file although made before the stop. Start logging during one: rows stamped before the start are written into the new file. The live view's last reading time also stands still for up to 3 s. Flush the buffer when logging starts or stops, or decide by the row's own time. |
| 7 | **`compare.mjs` excuses every gap, whatever made it.** Rows inside a hole of the bench file (over 1 s and 5 periods) are not counted and each hole adds ±2 allowed rows; the reason is not asked. | should | `scripts/harness/bench/compare/bar.mjs:54–60`, `:279`, `:314` | A false HOLD (finding 1) or any other bug that drops rows for over a second passes "rows PASS" on the rerun. Read the events file's `gap`/`resume`, `lost` and panel lines and fail (or name loudly) a hole with no such line, and print the share of the run left out; a `hold` gap during a run where the owner pressed nothing should fail. |
| 8 | **The note claims the fix as seen.** "At SLOW it writes one row per reading (fixed after that run)" rests on the simulator and a replay; D59's rerun has not been made, and notes-X3 itself expects the replay's +0.2 to +0.36 % to fail the ±2 rows of the bar. | should | `lib/ui/i18n/bench.ts:21, 230` | If the note goes live before the rerun it says more than is checked. Until then: "in simulation; not yet checked again on the instruments". After the rerun, say what it showed. EN and NB say the same today. |
| 9 | **Frozen is decided once and for the worker's life.** `gone` takes a port list that hangs for 1 s, or rejects, as "still there"; the scan never drops a `frozen` port, and `connectOne` refuses a frozen instrument. | later | `core.ts:691–698`, `:389`, `:284` | A hub pull during which `getPorts()` is slow: "USB stuck … switch the instrument off and on, then reload the page" though replugging would do, which is R1's F4 again in a narrower case. Let the scan turn a frozen instrument whose port has left the list into `lost`/`unplugged`. |
| 10 | **`settle` runs after an await and reads the instrument as it is then.** `i.leaving` and `i.faulted` are read, and `i.reason`, `i.raw`, `i.losses` written, up to 1 s after the unbind; only the status is guarded by `i.session === null`. | later | `core.ts:686–687`, `:700–725` | The same instrument bound again on a new port object within that second: it shows Connected with reason `unplugged`, the old raw text and one loss, and its end is classified with the new life's flags. Capture the flags before the await and guard the writes as the status is. |
| 11 | **Small ones.** (a) A trip that clears counts as a new warning (`diagnostics.ts:22, 113`). (b) `modeOf` infers CC for any current when the limit is 0.2 mA or less, as the margin reaches zero (`lib/bench/drivers/hmc8042.ts:498`); its last `else if` cannot be reached with a known limit. (c) The worker's `connect`/`back` choice uses `diag.has`, so an instrument's first entry after a worker restart is `connect` though it is remembered: fine, but the page's "since connect" is "since this page load". | later | as named | (b): a channel set to 0.1 mA with no load reads "CC≈". |

**After the review (step X6, [notes-X6.md](notes-X6.md)):** 1, 2, 3 and 6 fixed by D60 (HOLD is never guessed: the
detector is gone, every reading is written); 4 fixed (a missed answer keeps the count); 7 fixed (`--events`: only a
pause, a lost link or a stop leaves a gap out); 8 fixed (the note); 11a fixed, 11b fixed by D61 (no mode is
inferred), 11c left as is; 5, 9 and 10 left for later.

## Found sound

- **Nothing new is sent.** `lib/bench/scpi/` is unchanged in the range, and so are both drivers' allow-lists and the
  meter's console list. The new traffic is `DATA:LOG:STAT?` every 2 s and after a timeout (allowed before, never on
  the console), and on a supply `MEAS:VOLT?`/`MEAS:CURR?` in the state read of an armed channel whose register says
  neither CV nor CC (allowed before; the poll asks them every cycle). Writes are still only `INST:NSEL 1|2` and
  `SYST:LOC`. The test "ten minutes of polling … nothing outside the allow-list" passes.
- **The hold rule at SLOW, once locked.** A change bounds its conversion by the previous poll's send less the lag and
  the reply's arrival; a held value counts only when a poll was *sent* the lag after the latest time of the next
  conversion; `tSent` is stamped when the line is written (`session.ts:344`), so both bounds err on the safe side
  whatever the reply's delay. With bounds narrower than a period I found no way to write a reading twice or drop one,
  and the 10 minute simulator cases agree (0 / 0 / 0). The exceptions are findings 4 and 5. MED's limit is as
  notes-X1 says, and the note names it.
- **Lost and frozen.** `linkEnd`'s table reads right (frozen only while the port is still there; the
  visitor's close wins over gone; faulted without a broken link is "not answering"), the adapter no longer marks a
  port that left, and the pulled-hub test covers R1's case with hanging closes. The status word, reason and raw text
  are kept apart, and the raw text is only in the details.
- **The page's other claims.** No "Remote" is left in the words, the components or howto.md; Log is lit from the
  meter's own `DATA:LOG:STAT?`; acknowledge posts the `seq` the visitor saw, so a warning that arrives meanwhile stays
  new, and a mark never moves back. `check:repo`'s EN/NB parity passes, and the note and HOLD words say the same in
  both languages.
- **Constraints.** No network call in the new page or worker parts; the debug report holds names, sizes and row
  counts of files and no contents (serial numbers, port names, the user agent and raw link texts are in it, which is
  its purpose); the static-export bans and the 40 KiB budget pass (`core.ts` is at 40 037 bytes, so the next change
  to it needs a move first).
- **`bar.mjs`'s thresholds** match D56 and R1's own numbers (0.1 mV against a largest step deviation of 0.060 mV,
  1.5 points on the equal share against 9 points of doubled rows, 2 mV / 1 mV / 0.3 mV for A + B against 1.5, 0.55
  and 0.008 mV), and the self-test shows each one failing when it should. Finding 7 is the one hole.

## To repeat the probe

In a test beside `hmc8012.test.ts`, with its `rig` (`latency: 2`, `split: 0`, `periodMs: { SLOW: 200.47 }`): (1)
`input` = `noisy` for 20 s, then `1.25 + 1e-6 * Math.floor((t - T0) / 4000)`; run 300 s and compare
`readings.length` with `sim.convT.length`. (2) `noisy` for 20 s, `sim.set({ range: 400 })`, then a value that
changes every 20 s. (5) for `phaseMs` 0 to 196 by 4 and `displayPhaseMs` 0 to 90 by 5 (pass it through the rig):
advance 1 s, start, run 3 s on `noisy`, stop, and count rows equal to the row before.
