# L1: logging modes, the engine (2026-12-17)

On `bench-ui-c7`; simulated instruments only. The owner's answer: ui-combine-answers.md, last section (BL549).

## The model

`LogPlan { rate, format, changes? }` kept its shape: `rate` is the mode, `every` | `interval { intervalS }` (new,
0.5–3600 s in steps of 0.5) | `mean { intervalS }` (1–60 s, plain CSV only); `changes` now goes with every mode;
`format` `hmc` | `csv` (an interval writes either). Old plans and stored settings are the same objects: no migration
(tests for every-hmc, every-csv, both -chg, mean N at each level). `PROTOCOL` 15.

## Traffic a minute (the simulators, lines received; `log/interval.test.ts`, `worker/plans.test.ts`)

| | every reading | every 10 s |
|---|---|---|
| HMC8012 (SLOW) | 2 457 (40 FETC? a s, state, own-log check) | 42: 6 FETC?, 6 DATA:LOG:STAT?, 6 state reads of 5 lines |
| HMC8042 | 132 (2 lines a poll, set values every 5th) | 18 (3 lines a poll) |

## Choices

- The driver is paced only while the instrument logs with an interval plan (`plans.pace`): then its card's value
  comes every x s too (never slower than the rows); otherwise as before. A meter's interval reads `FETC?` once (no
  conversion tracking), stamped on arrival as a change always was; the state and the meter's own-log flag are read
  just before the reading when due, so a new setting starts its new file before the reading after it.
- 0.5 s allowed: the supply polls at most twice a second anyway; the sim and both drivers handle it.
- A plain CSV interval file is `_every10s.csv`; an HMC one keeps `.CSV` and says the interval in `#Logging
  Interval[s]` and `#Logged By;… FETC? every 10 s`, which the combine reads (a meter's own stick log is untouched).
- On change: an interval's keep-alive row is due half an interval early (jitter); an interval of 60 s or more writes
  every reading. A mean on change compares mean, min and max (not the count) and holds the row to close with.
- A reading under half an interval after the last taken is thinned (a safety net).
- The select offers today's list; interval plans have values and words already.

## For L2 (the page)

- A mode select: "Every reading" (`every`), "Every x s" (`interval`), "Mean over x s" (`mean`). Below it: the
  seconds (interval: a number 0.5–3600, `intervalOk`; mean: `MEAN_INTERVALS`), the format (HMC or plain CSV; for a
  mean plain CSV only, shown fixed), and a checkbox "Only when it changes" for every mode (`changes`).
- One plan per level stays (tool, model, instrument; "As …" inherits the whole plan).
- Words: `bench.plan.v.interval-hmc|csv`, `bench.plan.v.chg` exist; the note under the select should say that "every
  x s" asks the instrument less often (less traffic; the card updates as often while logging) and that the INL & DNL
  analyser needs every reading. Size: `sizeOf` and `upperBound` already handle every mode.
- Then BL549 moves to done.

## Checks (Node 22.24.0)

Bench unit tests 320 of 320; typecheck, check:repo, build:export (71 routes); browser `--m2` 13 of 13, `--m6a` 12 of 12.
