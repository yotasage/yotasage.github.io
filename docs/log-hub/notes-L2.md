# Step L2: the logger and the text lines in `lib/logging/` (2026-12-30)

Built on `logging-engine` from `6040c980`. 13 modules and 2 tests moved with `git mv`; only their import paths, one
comment and the re-export below changed. Compiled, every moved module is the same as before but for those (compared file
by file). No stored name or byte changed. What is where: [docs/logging/modules.md](../logging/modules.md).

## Decisions

- **D107.** `logger.ts` no longer re-exports `fromPreset`; its users import `lib/serial/logger/preset.ts`. The presets
  belong to the serial monitor's simulated devices, and the rule in `check:repo` would refuse the line.
- **D108.** `tsconfig.strict.json` lists `lib/logging/`. Since L1 its tests, and any module no strict file imported, had
  slipped out of the strict check, which `lib/serial/` has. Nothing had to be corrected.
- **D109.** `anySource.test.ts` feeds the line store and a plain array side by side: six loggers over 15 hours and midnight,
  then four with `history` while old lines are dropped. The array throws on a line outside its range. Seen to fail in
  both tests: with the engine reading the store's own `endTime`, and with device times one second off.

## Results

| | Before | After |
| --- | --- | --- |
| `npm run verify` | 3,104 tests, 3 skipped, 0 failed | 3,106, 3 skipped, 0 failed (Node 22 too) |
| `npm run check` (serial) | 178 rows, 175 PASS, 3 SKIP | 179 rows, 176 PASS, 3 SKIP; new: `logger / source` |
| B-JS | 116.5 kB | 116.5 kB, without `capture.ts` and `mods.ts` |
| B-RATE-LOG in Node, in turn | 988, 1,546, 1,512 k lines/s | 1,405, 1,518, 1,610 |
| `npm run ui` (serial) | 434 rows, 432 PASS, 2 FAIL | 432 rows, 427 PASS, 5 FAIL (below) |

**The five rows that failed once,** in three areas; two areas stopped early, so some of their rows are missing:

- `select / area ran to the end`: a line to click on was not found within its wait (`menuCopy`, filtered view).
- `folder / after a browser restart …`: the first part came after 6.2 s; the check waits 6.
- `recover`, three rows: the killed tab's two logs were not offered within 15 s, so the rows after it failed too.

Afterwards the areas `select`, `loggers`, `values`, `logs`, `folder` and `recover` ran in that order three times on the same
code: 190 of 190 rows each time; `select` and `recover` alone three times: 28 of 28. A busy
moment of the PC fits the first two; their cause was not found. **For `recover` the coordinator found it (BL841):** the page
looks for logs once, about 0.4 s after it opens (`useLogs.ts` `scan`), and passes over a session whose lock is still held, so the
logs of a killed tab whose worker ends late are not offered on that load. Killing a tab and opening the page again 60 times
gave it twice; both times the log was whole on the disk and the one lock query named the dead session. The code is that of step S5e2,
and L0 to L2 changed only its import paths; the build before L0 was not looped. Fixed the same day, after L2 ([../backlog/done-3.md](../backlog/done-3.md)).

Instrument control and the debug log import nothing that moved (grep), so the bench's page check was not run.

## What L3 should know

- `lib/serial/logger/` now holds `preset.ts`, `testkit.ts` and tests only. `ArraySource` in `anySource.test.ts` is the source
  `host.test.ts` needs; move it to a helper in `lib/logging/` then.
- `mods.ts` must be imported by whoever runs captures (`core.ts` does): the host should take that import with it.
- On the page `loggerPreview.ts` loads `mods.ts` too, not only `captureBuild.ts`; both come on first use.

## Not checked

`perf`, `soak`, `background`, the real board, and an old browser profile with real logs.
