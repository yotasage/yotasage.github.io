# Step L0: seams in the logging engine (2026-12-30)

Built on `logging-engine` from `4c196c51`. No file moved, nothing a visitor sees changed, and what is stored is the same byte
for byte. In `lib/serial/logger/` only `preset.ts` and `testkit.ts` (and tests) still import from the rest of `lib/serial/`.

## What was cut

- `lineFlags.ts`, `text.ts`, `source.ts` (`LineSource`, and `LineValues` for the throttle), `root.ts` (`LogRoot`,
  `SERIAL_ROOT`), `testbase.ts` (`BASE`, `euZone`, `csvRows`). `store.ts` re-exports the flags and `find.ts` `escapeRegExp`
  for their other users. `NUMBER` and `JSON_NUMBER` had no users outside the engine, so `capture.ts` does not re-export them.
- **D104.** `Journal` takes a `lockPrefix` and `heldSessions` a prefix, not a whole `LogRoot`: Instrument control has its own folder
  but takes its locks under `serial-journal:`, the default. `openRoot(root)` in `files.ts` opens a root's folder.
- `folder.ts` and `keptStore.ts` read `SERIAL_ROOT`. `keptLogs.ts` had no literal to replace. The `serial-logs` that stays in
  `keptStore.ts` is the storage manager's id for its entry, not the picker's.
- `fakefs.ts` makes its lines itself; a new test in `journal.test.ts` compares them with the fire hose's.

## The fixtures

`oldDataFixture.ts` (19 kB; the four manifests take 7 kB) was made by `scripts/harness/serial/make-old-data.mjs`, which
compiles the two old commits from the history. A second run gave the same bytes. Never regenerate it from newer code.

- **Serial monitor, `1e2d669b`:** the real loggers, journal and folder copy. CSV open with a torn last row, text closed and
  kept in the browser, JSON closed with one part copied and its folder gone (unsaved), raw joined in the folder (saved), a spare.
- **Instrument control, `8ae9f6a0`:** the real `BenchStore`. One file open with two members and a torn plain rest, one closed
  with two members and a rest, one wholly in three members, one compressed after its close. Files no manifest lists: a third
  member and a plain file of a batch the crash cut, and a spare.
- **Expected values** come from the old code run on the same fixture: `scanLogs` (also with the newest manifest slot cut),
  `settle` in its three ways, and `prune` half a day and two days later, with the names of the files that stay and a hash of
  all their bytes, manifests included.
- **Seen to fail:** a wrong member name in `prune`, `done` not set, the whole size kept instead of the kept length, the
  journal ignoring its prefix, another default prefix, and lines one character short each turned tests red.

## Results against the baseline

| | Before | After |
| --- | --- | --- |
| `npm run verify` | 3,095 tests, 3 skipped, 0 failed | 3,104 tests, 3 skipped, 0 failed |
| `npm run check` (serial) | 176 rows, 173 PASS, 3 SKIP | 178 rows, 175 PASS, 3 SKIP; new: `logger / old data`, `logger / root` |
| B-RATE-LOG in Node | 1,638 k lines/s | 1,653 k lines/s |
| B-JS | 119.4 kB | 116.5 kB |

B-JS fell because `capture.ts` is no longer in the page's first load (its text is not in those chunks), most likely since
`format.ts` stopped importing it. The same two sessions made by this step's code gave the fixture's bytes exactly, so
loggers, journal, folder copy and `cut` write what released code wrote.

## What L1 should know

- `bench-loggers.mjs` took `BASE` from `testkit.js`, and the first `check` run failed on it. Its import line is changed, the
  one harness line L0 touched. Typecheck does not see the harness's `require` lines: grep them for every moved name.
- `bundleSerial` in `lib.mjs` leaves out `fakefs.js` and `testkit.js` by name; add `testbase.js` (now bundled, never loaded).
- The comment at the top of `lib/bench/log/store.ts` still calls the lock prefix fixed in `journal.ts`; it is now the default there.
- `scanLogs` does not see a file that is wholly in members, `settle` with `discard` leaves the members and the plain
  rest for `prune`, and the sizes are the plain rest's only. That is today's behaviour, and the fixture holds it: a step
  that changes it must say so.
- The new test in `journal.test.ts` needs the fire hose, so it stays in `lib/serial/` with that file. `root.test.ts` can move.

## The page's browser checks, and a doubt about speed

`npm run ui` (the coordinator, 2026-12-30): 436 rows, 433 PASS, 3 FAIL, all of time: B-LATENCY at B-RATE (p95 24.7 ms of 20), the
paced send (9.0 ms off, 2 allowed) and the progress of a slow search. They were compared with a build of `4c196c51`:

| Comparison | Before L0 | With L0 |
| --- | --- | --- |
| Three areas in turn, 5 runs each | hose p95 19.5–25.4 ms | 20.1–27.2 ms, pauses of 84 and 108 ms in two runs |
| Mirrored order, 10 runs each | median p95 20.95 ms | 20.75 ms (p = 0.8), a pause of 109 ms in one run |
| Hose alone, random order, 50 each, quiet PC | median p95 19.9, longest pause 33 ms | 20.4 (p = 0.08), 31 ms |
| The same, 16 busy threads of 32, 40 each | median p95 40.3, longest pause 137 ms | 41.1, 105 ms |

The long pauses are the worker's batches coming late (the page kept its frames). They came with the PC's load, and the worst run
of all was the build before L0 (138 of 360 frames). So nothing found says L0 is slower; a p95 0.3 to 0.5 ms higher cannot be
ruled out. The paced send and the slow search were not measured this closely: with L0 the send failed once more in 5
repeats and the search once more in 15, and neither in as many before it, on a busy PC.

## Not checked

`perf`, `soak` and the real board were not run. The page check opened `/serial-monitor/main` and
`/instruments/main` from the export: 17 passed, 1 skipped. No old browser profile with real logs was tried.
