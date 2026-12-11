# Serial monitor: notes from S4c (engine additions, 2026-12-09)

## For the page

- `c.repeat(macroId, source, data, { every, count, echo })`, `c.stopRepeat(id)`; `c.repeats` lists the running ones;
  event `repeats` → `RepeatInfo` (`sent`, `skipped`, `end`: done stopped closed lost failed replaced restart).
- `SourceSpec.connectCommands: (string | Uint8Array)[]`; `connectCommands()` → `{ commands, bad, over }`.
- `trialRegex(pattern, flags, lines, { mode, timeoutMs })` (spawn.ts; `regexTrial().warm()` on editor open) →
  `ok` | `error` | `timeout { line, text, ms }` | `superseded` | `untried { reason }`.

## Measured (Edge, `node check-s4c.mjs`, 11 s)

Repeats 40 ms × 25 paced, 10 × 60, 100 × 12: worst gap error 0.1–0.6 ms (one run of ten: one send 4.4 ms late);
stopped on close and unplug, none after reopen or replug. Raw connect bytes exact after a replug. Trial: warm ≤ 15 ms
over 200 lines (cold 10–21); `(a+)+$` stopped at 1006 ms on line 150; serial worker gaps ≤ 20 ms meanwhile.
`npm test` 983 (980 pass, 3 skipped). Harness `npm run check` on HEAD plus only S4c's files: 145 rows, 144 PASS,
1 SKIP. In the shared tree it stops at tsc: S5a1's `lib/serial/settings.ts` pulls `page/colorRules.ts` →
`lib/ui/swatches.ts`, outside the harness compiles' rootDir `lib/serial` (lib.mjs `compileSerial`, check-worker's
`compileAll`; check-s4c compiles only `worker/` and `client.ts`).

## For the coordinator to merge

**modules.md** (lib/serial/worker/): `repeats.ts` (`Repeats`, `RepeatSchedule` moved here and re-exported by
page/macros.ts, `RepeatInfo`, `checkRepeat`; D110), `trial.ts` + `trial.worker.ts` (`trialRegExp`, `runTrial`,
`serveTrial`; D113), `trialClient.ts` (`RegexTrial`, `TrialResult`); spawn.ts `spawnTrialWorker`, `regexTrial`,
`trialRegex`. Tests repeats.test.ts, trial.test.ts; harness check-s4c.mjs (port 3053, `--only`), page/s4c-check.js,
`node check.mjs --s4c`.

**decisions-build.md**:

| D110 | **Repeats in the worker:** one per id (replaced), ≤ 64, 10 ms–24 h, D103's grid, next send after the last is written, late ones skipped; ends with its source (closed, lost, failed), never resumes | Chosen 2026-12-09 (S4c) | Background-tab timers sleep ≥ 1 s |
| D111 | **Repeat waits in two stages:** timers to 30 ms, then 15 ms before, then D51's fine wait | Chosen 2026-12-09 (S4c) | 28–38 ms timers woke 12.6 ms late on Windows; after: worst 0.6 ms |
| D112 | **Connect commands are bytes** (`string \| Uint8Array`) | Chosen 2026-12-09 (S4c) | `\xFF` byte-exact after a replug |
| D113 | **Regex trial worker:** one warm worker, each line numbered before it runs, 1 s from `begin`, then terminated with the line named and a fresh one started; a new trial supersedes; `untried` without workers | Chosen 2026-12-09 (S4c) | Warm ≤ 15 ms; runaway stopped at 1006 ms |
| D114 | **A repeat's send is a send:** SENT echo unless `echo: false`, to the loggers, paced | Chosen 2026-12-09 (S4c) | As the send bar |

**plan.md**: `S4c | Engine additions: repeats in the worker, raw connect commands, the regex trial worker | Done 2026-12-09`
