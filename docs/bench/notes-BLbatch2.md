# Instrument control: backlog batch 2 (BL530, BL538, BL555), 2026-12-17

On `bench-ui-c7`, simulated instruments only; `REAL_ACTIONS_ALLOWED` stays empty.

## BL530: the plans reach the worker without a Start

- Chosen: a new command `plans { levels }` (`PROTOCOL` 11) rather than `log { plan }` without starting. A plan
  per key cannot name an instrument the worker has never seen, which is the case the item is about; levels can.
  `levels` is the page's settings as they are (`planLevels`: the tool's plan, each model's and each instrument's
  that says one); the worker resolves key, then model, then tool when a log is made, as the page's `resolve` does.
- A `log { plan }` (a Start) still wins for its key until the next `plans`, which replaces it: both come from the
  same settings, so the newer settings hold. Keys and models in `plans` need not be known.
- The page sends them from `usePlanSync` (LogPlan.tsx) once the worker is ready and whenever the levels change
  (compared as JSON, so other settings send nothing). A change while a log writes is an events line at once
  ("applies=next start"), where before it came with the next Start.

## BL538: Cancel for the combined file

- `combine { action: 'cancel' }`; `combineFiles` now also asks `stopped` after each read of an input, not only
  every 15 ms slice: a combine of a few kB never reaches a slice, so a Cancel would otherwise come too late.
- Browser check z9 in check-m6a.mjs: the recorder holds the make and sends the Cancel right after it, and the
  worker's Blob reads are slowed by 400 ms over its DevTools session, so the Cancel always meets a running combine
  (without that, z9 failed in 3 of 5 runs: the Cancel came first, or after the end).
- Not done: keeping the picks and the rate across a reload. The picks are file ids of one session; the rate
  alone is not worth a settings version.

## BL555: the k4 walk

- The harness's `LIST` (check-k4.mjs) and `OPFS` (dom.mjs) walks leave out an entry or folder that is gone when
  read (`NotFoundError`); other errors still stop the run.
- The page cannot lose a file there: `joinLog` (lib/serial/logger/copy.ts) writes the joined file through a
  writable and removes the `.parts` folder only after `close()` succeeded; if a part cannot be read it writes
  the journal's own bytes instead. The harness only reads, so the error was its own read of a folder the join had
  just removed.

## Checks (Node 22.24.0)

- Bench unit tests 289 of 289; typecheck, check:repo, build:export pass.
- Browser against out/ on 3066: `--m6a` 12 of 12 three times; `--k4` 11 of 11 three times; `--m2` 11 of 11
  twice, once 10 of 11: t1's Start all size moved by more than 5 % between its two reads because the simulated
  supply's and meter 2's sizes come from their last reading (144 000 → 133 200 and 558 000 → 540 000 B an hour
  from the length of one value), not from any plan.
- `docs/bench/modules-worker.md` was at the 40 kB budget: its commands are now in `modules-worker-commands.md`.
