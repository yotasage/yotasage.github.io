# Instrument control: step X1, the meter's rows, its own logging, HOLD and the supply's CV/CC after R1

Four findings of the first real run ([notes-R1.md](notes-R1.md)) fixed in the engine and drivers: F1 (rows written
twice), F3 (a panel's "Log" is the meter's own logging, D58), F5 (a supply's mode shown as `?`) and F6 (HOLD at the
meter's panel not known). The page, the worker's messages and `compare.mjs` are untouched (later steps); the SCPI
policy is unchanged (every query sent was already allowed). Module map: [modules.md](modules.md). Facts added to
[hmc8012.md](hmc8012.md) ("New readings per second") and [hmc8042.md](hmc8042.md) ("Outputs").

## F1: why the hold rule wrote readings twice

**What R1's files show** (scripts in the session's scratchpad, run on `.local/real-run-1/`; nothing copied):

| | Meter A (tool / own log) | Meter B (tool / own log) |
| --- | --- | --- |
| Rows a second | 5.515 / 5.0 (stamped by count) | (gaps) / 5.0 |
| Rows equal to the one before | 12.9 % / 4.0 % | 14.2 % / 5.7 % |
| Longest run of one value | 15 (once, 2.6 s) / 5 | 6 / 7 |

- **`FETC?` follows the display, not the ADC.** The times `FETC?` changed (the tool's stamps of changed rows, 40 polls
  a second) fit a lattice of 95.19 to 95.28 ms on both meters (circular concentration 0.72 to 0.77 in every 60 s
  stretch, 0.01 to 0.08 at 97 or 100 ms): the display takes the latest conversion every 95.24 ms (10.5 a
  second, as FAST's 10.2 to 10.5 changes a second) and the remote value is what it shows. A reading is therefore seen
  0 to 95 ms after it was made, and changes come two or three ticks apart: the intervals of R1's changes cluster at
  160 to 220 ms and 260 to 300 ms (190.5 and 285.7 ms plus the poll gap), with 360 to 400 ms where a reading repeated.
- **The conversions came every 200.47 ms on the PC's clock** on both meters (the smallest arc holding 98 % of the
  change times modulo the period: 107 to 117 ms at 200.47 ms over 300 s stretches, every period from 199 to 201 ms
  tried). The meters' own logs stamp their rows 200 ms apart by count, so their "5.0 a second" is 4.988 in real time.
- **The old rule assumed a change is seen at once.** A change bounded its conversion between the previous poll's send
  and the reply's arrival (25 ms), and a held value counted once a poll went out a quarter of the slack after the
  latest time of the next conversion (about 44 ms). A change seen late by up to 95 ms broke those bounds: each such
  "relock" moved the period by half the miss over the conversions since the last change (up to 10 %), and a period
  held short with bounds locked early counted the held value 163 to 204 ms after the row before, before the late
  change came. The replay below reproduces it: 5.47 and 5.49 rows a second, 12.1 and 13.7 % repeats.

**What changed** (`lib/bench/drivers/hmc8012.ts`, D45 kept in spirit: one row per conversion, held values stamped at
their tick):

1. **The lag.** At SLOW and MED a conversion can be on show up to `SHOW_LAG_MS` = 105 ms (a display tick and 10 ms for
   its unsteadiness) after it was made. A change bounds its conversion between the previous poll's send less the lag
   (and this poll's send less a period and the lag) and the reply's arrival; a held value counts only once a poll was
   sent the lag after the latest time the next conversion can have come. Late is harmless, early writes a reading
   twice. FAST keeps a lag of 10 ms (its "conversions" are the display's ticks).
2. **The period is learnt, not pulled.** Relocks no longer move the period. The bounds widen by the period's
   uncertainty (0.5 % at SLOW and MED, 1.5 % at FAST) and the period is measured from the bounds' movement over at
   least 100 conversions, the count being the readings kept since the anchor (exact, as the bounds move by one
   conversion per kept reading). It learns 200.47 ms at SLOW within the first minutes (200.470 to 200.472 in the
   tests), and the uncertainty then shrinks to what the span allows (at least 2·10⁻⁴).
3. **A late reply.** When a reply came late (R1: up to 146 and 352 ms), the window can hold two conversions; one whose
   successor was certainly on show when this poll went out is skipped, and the conversion that went unseen is kept
   with the value before it (D45's rule: the count stays, its value is lost).
4. **No change for long.** Bounds wider than a period are re-centred to one period (the old rule did the same), so a
   still input has a row per period with a fixed delay, not a growing one.

**Measurements.**

- Replay of R1's change times (each change shown 3 to 25 ms before the tool's stamp, 40 polls a second, R1-like reply
  times) through the old and the new driver, compiled from the repo into the scratchpad:

  | File | Readings made (200.47 ms) | Old driver | New driver | Equal to the row before (new / meter's log) |
  | --- | --- | --- | --- | --- |
  | A, 2 383 s | 4.988 /s | 5.466 /s (+9.6 %) | **5.006 /s (+0.35 %)** | 4.0 % / 4.0 % |
  | B, 1 865 s in 3 pieces | 4.988 /s | 5.485 /s (+10.0 %) | **4.998 /s (+0.19 %)** | 5.3 % / 5.7 % |

  The small excess left includes A's 2.6 s run at 19:21 (shorter than `FROZEN_MS`, so kept as held rows).
- Simulator (`SimHmc8012` now shows a conversion at the display's next 95.24 ms tick, as the meters do), ten minutes
  each, every row checked against every reading made (`diff` in the test: missed, extra, swapped):

  | Case | Readings | Rows | Missed / extra / swapped |
  | --- | --- | --- | --- |
  | SLOW, R1's timing (200.47 ms, 9.4 % equal including plateaus, R1's reply times), ticks exact | 2 993 | 2 993 | 0 / 0 / 0 |
  | the same, ticks ±4 ms | 2 994 | 2 994 | 0 / 0 / 0 |
  | SLOW, every reading new; flat 2.5 s steps; a third of the readings repeats | 3 000 each | 3 000 each | 0 / 0 / 0 |
  | SLOW, one reply in 200 late by 40 to 200 ms (ten times R1), 5 minutes | 1 500 | 1 500 | 0 / 0 / 1 |
  | MED, every reading new | 6 001 | 6 000 (one not yet on show) | 0 / 0 / 0 |
  | **MED, R1's timing (100.235 ms assumed)** | 5 987 | 5 986 | **92 / 92 / 12** |
  | FAST 96 and 98 ms, noisy, repeats, staircase | 6 251, 6 123 | same | 0 / 0 / 0 (96 ms staircase: 2 missed at the start) |

**The limit at MED.** At MED the window a change is seen in (a display tick and a poll gap, over 115 ms) is longer than
the period (100 ms), so a change seen just after its conversion also fits the conversion before: when that one gave
the same value as the one before it and no poll could yet prove so, the two cases are the same to the driver. Telling
them apart needs the conversion's place against the display's tick to about ±2.4 ms (the period less the tick, 4.76
ms, halved); the poll gap is 20 ms and the ticks themselves wander about ±4 ms (R1: arrival spread 35 ms against 27 ms
within 5 s stretches). Tried in the step and dropped: tracking the display's tick lattice (the hold rule and the
change windows from it: 35 against 40 misplaced, not worth the risk of trusting a lattice), keeping both candidates'
bounds (never narrows again at MED: every later change is ambiguous too) and a flag that delays the next held value
(no doubles, but 1.9 % of rows lost). What the driver does: it takes the earlier conversion (right whenever the value
changes, 90 % of readings), so the **count stays right within 0.5 %** and about one in six of the equal readings is
written a row late (the repeat lost, the next reading kept twice: 1.5 % of rows on R1-like input, 0 % on an input
whose readings all differ). The owner logs at SLOW, where none of this happens. For every reading at MED or FAST the
meter's own log or `DATA:STREAM` (hmc8012.md) is the way.

## F3: the meter's own logging (D58)

- **Read every `LOG_STATE_MS` = 2 s while polling** (`DATA:LOG:STAT?`, a query of the allow-list, its own timeout 1.5 s
  as it took 0.8 s right after a stop). Why 2 s: the owner starts and stops the meter's log by hand, and the page's
  Log and the events file should follow about as fast as he looks from the meter to the screen; one 2 to 3 ms query
  every 2 s is 0.1 % of the link and moves the poll cadence by at most one query (under the 25 ms gap). A change is a
  state event with `changed=['logging']`, so the events file gets `settings changed=logging; …` and the same file goes
  on (the settings key is unchanged). A failed read is not a fault: the next one asks again, and the polls say
  whether the meter answers. Nothing is read while paused (`pause()` gives the panel back).
- **A timeout around a logging change is not a fault (decided).** The meter is known to miss a query while it starts
  or stops writing to its stick (R1: `FETC?` unanswered at 18:41:59 and 18:47:11, one with -410). After a `FETC?`
  timeout the driver now asks `DATA:LOG:STAT?` (priority, 1.5 s) before it decides: if the meter's logging changed
  within `BUSY_WINDOW_MS` = 5 s of the answer, the timeout is a `busy` event (`busy command=FETC?; cause=logging
  started; message=…` in the events file) that counts in `stats.busy`, not in `stats.faults`, and not towards the three
  timeouts in a row that end polling; otherwise it is a fault as before. A refresh query that times out in that window
  is `busy` too. The session's own timeout count (the page's "Missed") still counts it: the answer was missed.
  Polling waits for that one query, so the poll cadence pauses at most 1.5 s.

## F5: the supply's CV and CC

- **What is known** (hmc8042.md): `STAT:QUES:INST:ISUM<n>:COND?` gives 1 in CV and 2 in CC (the other way round from
  the manual), measured on 029979958 only; on an off channel 0, 1 or 2 with no meaning. In R1, 029979945 answered 0 on
  both live channels every poll (15 V set, 53.8 and 16.8 mA against 60 and 50 mA: CV) while 029979958 answered 1.
- **Decided:** `modeOf` takes the register when it says CV or CC. When a live channel's register says neither, the
  mode is told from the readback against the set limit and marked `modeInferred`: CC when the current is within two
  counts of the 0.1 mA readback (0.2 mA) or 1 % of the limit, whichever is larger, CV otherwise (R1's channels: CV).
  `?` stays only for a live channel with no readback to tell it by. The state read asks `MEAS:VOLT?` and `MEAS:CURR?`
  of an armed channel whose register says neither (two more queries, only then); the poll has them already. The
  events file says `ch1.mode=CV; ch1.modeInferred=yes` in a state line and `inferred=yes` in a mode line.
- **For the next run with the instruments (queries only, on both supplies, each channel selected as the poll does):**
  `STAT:QUES:INST:ISUM1:COND?` and `ISUM2:COND?` again (still 0 on 029979945?); `STAT:QUES:INST:ISUM<n>:ENAB?`,
  `:PTR?`, `:NTR?`, `:EVEN?` (029979958 answered `ENAB?` 13851 after `STAT:PRES` during the earlier measurements; if
  029979945's enable or transition registers are 0, the firmware may report only enabled bits, and `STAT:PRES` would
  be the fix: a status-system command, so the owner decides); `STAT:QUES:COND?` and `STAT:QUES:INST:COND?` (the
  summaries); and the same on 029979945 with a channel in CC (limit below the load current) to see whether bit 1 ever
  comes. Send them with the probe scripts (`scripts/harness/bench/probe/`), not the tool: an unknown query gets no
  reply and leaves -113 in the queue.

## F6: HOLD at the meter's panel

> **Superseded by D60 (owner, after review 3; notes-X6.md):** HOLD is never guessed. The frozen-reading detector
> described below (`watchHold`, `FROZEN_MS`, the `hold` gap) was removed in X6; every reading is written, and
> `MeterState.held` stays false until a query for HOLD is found (run 2 tries the candidates listed here).

- **No query is known to tell HOLD.** hmc8012.md has none; R1's HOLD presses came after its events file was closed, so
  even whether `TRIG:MODE?` changes under HOLD is not known. **For the next run (queries only, with the probe scripts,
  HOLD on and off, each compared):** `CONF?`, `TRIG:MODE?`, `CALC:FUNC?`, `CALC:STAT?`, `*STB?`, `*ESR?`,
  `STAT:OPER:COND?`, `STAT:QUES:COND?`, and the guesses `DISP:HOLD?`, `CALC:HOLD?`, `SENS:HOLD?`, `HOLD?` (each
  unknown one costs a timeout and a -113); also whether the meter's own log goes on with live readings during HOLD
  (R1's own logs have no long runs, so HOLD was probably not pressed while they ran).
- **Until one is known the driver recognises a frozen reading** (`watchHold`): the same reply text for `FROZEN_MS` =
  3 s and at least `FROZEN_READINGS` = 15 conversions, on an input that was moving (at most `QUIET_SHARE` = 25 % of
  the `QUIET_WINDOW` = 50 conversions before the run equal to the one before them; R1: 4 to 6 %). R1's longest natural
  run was 5 to 7 readings (1.0 to 1.4 s at SLOW) in 26 000 rows of the meters' own logs and 23 000 of the tool's; 3 s
  is twice that, and at MED and FAST it is 30 readings. Over range and replies that are no number never count.
- **What happens then:** on a moving input the held rows of a run wait until the run ends (passed on at the next
  change, at most 3 s late; a still input passes them at once). A run that reaches the rule is HOLD: its waiting rows
  are dropped (`stats.frozen`), a gap opens with reason `hold` at the first of them (events file `gap reason=hold`),
  `MeterState.held` becomes true (a state event whose only change is `held` writes no settings line), and no rows are
  kept. The first changed reply closes it (`resume reason=hold`) and rows go on; stopping or pausing ends it too.
- **The limit:** a reading that stands still for 3 s cannot be told from HOLD without a query. A still input from the
  start (or after a quiet stretch) is never called HOLD; a moving input that goes still for 3 s is (tested, so that
  the behaviour is known). Natural runs up to 14 readings on a moving input are kept (tested).

## Tests

- `lib/bench/drivers/hmc8012.test.ts` (21 tests): the D34 tests on the display model; R1's timing at SLOW with exact
  and ±4 ms ticks (no reading missed, written twice or swapped; the period learnt within 0.05 ms; the plateaus not
  taken for HOLD); R1's timing at MED (the count within 0.5 %, misplaced rows bounded); ten times R1's late replies;
  HOLD (the gap opens within two periods of the press, the state says held after 3 s, rows again at the first change, frozen readings counted to two);
  no HOLD on a still input or on natural runs; the logging check every 2 s (not while paused); `busy` around a logging
  start and stop, a fault otherwise. `hmc8042.test.ts`: `modeOf` against R1's numbers and the margins, and a supply
  whose register gives neither (CV and CC inferred, the register's own mode when it reports again, never `?`).
  `store.test.ts`: the `busy`, `gap`/`resume reason=hold` and inferred-mode lines; `log.test.ts` and `core.test.ts`:
  two timing bounds widened for the display's lag (a change is stamped up to a display tick later; the page's 100 ms
  between messages).
- All 129 bench tests pass on Node 26.8.1 and on Node 22.24.0 (`scripts/run-unit-tests.mjs` with every
  `lib/bench/**/*.test.ts`); `npm run typecheck` is clean; `npm run check:repo` passes. Not run: `npm run verify`
  (the full test suite and the static export) and the bench's browser harness.

## Left for the page (not in this step)

- Light HOLD from `MeterState.held` and say "Held on the instrument" (EN) / "Holdt på instrumentet" (NB); new words
  for the page step. Show `stats.busy` and `stats.frozen` next to the faults (W1), a mark for an inferred mode
  (`modeInferred`), and the meter's own logging from `MeterState.logging` (F3's display part). F2, F4 and F7 remain.
