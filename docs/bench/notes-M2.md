# Instrument control, step M2: rate, format, size an hour and Stop after (page)

Step M2 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16, on M1's engine
([notes-M1.md](notes-M1.md), "For M2"). Page only: no worker file changed, nothing sent to an instrument. Where the
code lives: [modules-page.md](modules-page.md) (`LogPlan.tsx`, `StopAfter.tsx`, `lib/bench/view/logPlan.ts`).

## What was built

- **The plan is a view setting** (`plan` in `lib/bench/view/settings.ts`, default every reading in the HMC format),
  so it goes through the tool, model and instrument levels with `chainOf` as units and the look do, is stored with
  them, and an instrument's own is listed in "Instruments that differ" and taken back there.
  - **Settings**: "Logs of every instrument" and "Logs of every HMC8012 / HMC8042" (with "As the tool: …"), and a
    note that a mean is plain CSV and that the INL & DNL analyser needs every reading in the HMC format.
  - **A card's back and the bench view's details** (`PlanField`): "Log it as" at the instrument's level with "As …"
    back to the level above, its size an hour, "Applies at the next start: this log goes on as …" while a log with
    another plan runs (`!samePlan(plan, logPlan)`), and its own stop time.
- **Start sends the plan**: a card's or front's Start sends `startLog([key], { [key]: plan })`, Start all every
  instrument's plan (`plansOf`, the defaults too: the page's settings are the truth).
- **The size an hour beside every Start and Start all**, before starting ("≈ 540.0 kB an hour", "≈ 1.39 MB an hour
  in all"): the worker's `estimateBytesPerHour` for the plan it holds, scaled for a plan not sent yet by the ratio of
  `estimateBytesPerHour` of the two plans at the same rate of readings (a meter's ADC rate, a supply's one poll a
  second), so the reading's length still counts. Nothing is shown while it is not known, nor for a supply with every
  output off (it writes no rows).
- **Stop after / Stop at** (`StopField`): in the session bar for the run and on each card's back for one
  instrument. "Stop after" h:mm (0:01 to 168:00) or "Stop at" a time of day (the next time the clock shows it, the
  date said when not today), then Set. During a log it is set on the worker at once (`client.stopAfter`) and the time
  left ticks with the time of the clock and **Cancel** (`stopAfter(null)`). Before a start the page holds it and
  says "Stops 1:30 after Start all." with Cancel; Start all (or that instrument's Start) sets it right after
  `startLog` resolves. Refusals (not h:mm, past, over 7 days) are said in place in the visitor's words; the scheduled
  stop never asks the stop question (the worker stops as Stop does).
- **A reload says the stop time was dropped**: the times the worker holds are mirrored in sessionStorage
  (`bench.stopTimes`); on the first state after a load, those still ahead were dropped with the old page (the
  worker ends with it), and the session bar says "The page was reloaded before the stop time you set (…)" until OK.
- Words in `lib/ui/i18n/benchB2.ts` (EN and NB); styles in `styles/BenchTools.module.css`. The honest note's new
  sentence says averaged rates, plain CSV files and Stop after / Stop at are checked on simulated instruments only.
  howto.md has "Rate, format and size" and "Stop by itself".

## Choices made (proposed, for the owner to confirm)

1. **Rate and format are one list of eight** ("Every reading, HMC format", "Every reading, plain CSV", "Mean over
   1/2/5/10/30/60 s, plain CSV") rather than two lists: a mean in the HMC format cannot be picked, so nothing is ever
   switched behind the visitor's back.
2. **A stop time chosen before a start belongs to the next start** and is used once; it is held for the visit only
   (not across a reload). A "Stop at" chosen before a start whose time passes before Start: the log starts and the
   page says its stop time was not set (why), rather than refusing the start.
3. **Start all also applies every instrument's own stop time chosen before it**; one instrument's Start applies only
   its own (the run's waits for Start all).
4. **The size for a supply** uses one row a second (the supply's poll interval when it does not log) and nothing
   while every output is off.
5. **The stop field sits under the session row**, before the note and the advice. On a phone the field to set one
   folds with them behind the toggle, now "Stop time, note and advice" (so the first reading stays within 700 px,
   U5's r9); a stop time set or chosen is always in sight with its Cancel, outside the fold.
6. **The harness finds the note field by `#bench-session-more input[maxlength="500"]`** (check.mjs line 159), since the stop field's
   text input now comes first in the session bar; the whole run's limit is 20 minutes instead of 15 (M2 adds about
   2.5 minutes).

## Checks and results

- `npm run typecheck`, `npm run check:repo` (9 of 9) pass. Bench unit tests on Node 26: 189 of 189 (185 before; new
  `lib/bench/view/logPlan.test.ts` with 4 tests: the eight choices round trip and pass `planRefusal`; the plan
  through the levels, storage and "differ"; the size an hour for a plan not sent yet; h:mm, hh:mm, and the dropped
  stop times).
- `npm run build:export`, then `check.mjs` on the export served on 3061: **144 of 144** (136 before, plus t1–t8 of
  `check-m2.mjs`; `--m2` runs them alone in about 2.5 minutes). A 10 s mean as plain CSV wrote
  `HMC8012_SIM0001_1_avg10s.csv` with 7 rows on whole 10 s (counts 13 50 50 50 50 50 37), each mean within min..max;
  Stop after 0:01 stopped every log 60.2 s after the click with no question and a `scheduled-stop` line naming the
  meters and the supply; the size shown before the start was within 1.8 % (meter 2) and −7.5 % (supply 1) of how
  fast the rows grew; Cancel during a run (the run's and meter 2's own); after a reload the dropped stop time was said;
  390 px without overflow, dark contrast 7.07, Bokmål. `check.mjs --serial` passes 13 of 13.
- Along the way: U5's r9 (a phone's first reading within 700 px) failed once with the stop field unfolded on a phone,
  hence choice 5; one full run failed a3 (meter values unchanged at 6 digits over 1.5 s) once, before any M2 code
  acts, and passed on the two runs after; t1's comparisons allow 5 %, since the worker's size follows the length of
  the last reading (meter 2 read 540 000 and 558 000 B an hour a moment apart).

## For M3 and later

- BL520: a plan reaches the worker only with a Start, so an instrument new to the worker that connects during a
  Start all run joins with the default plan.
- BL521: an instrument's own time left is shown on its back and in the details only, not on the front panel's line
  (FrontPanel.tsx is at the 36 kB limit) or the phone's log strip.
