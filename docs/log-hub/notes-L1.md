# Step L1: the storage half in `lib/logging/` (2026-12-30)

Built on `logging-engine` from `49191a8f`. 22 files moved with `git mv`, every one unchanged (git sees each as a 100 %
rename), and the paths of all their users rewritten by a script. No behaviour, stored name or stored byte changed. What
is where: [docs/logging/modules.md](../logging/modules.md).

## Decisions

- **D105.** The rule in `check:repo` (`scripts/check-logging-imports.mjs`) covers tests and type imports too, and any quoted
  relative path, so `new URL('…')` as well. A test that needs a tool's parts stays with the tool. The rule tries itself on
  fourteen sample lines at every run. Seen to fail: with a type import added to `throttle.ts`, and with the rule broken.
- **D106.** Module ids in the serial harness are paths under `lib/`: `serial/store`, `logging/journal`. `compileSerial`,
  `check-worker.mjs` and `check-s4c.mjs` compile with `lib/` as the root, so L2 only has to change ids. `oldDataFixture.js`
  is left out of the browser bundle with the other test helpers.

`make-old-data.mjs` changed only where it writes; the paths it reads belong to the old commits. The comment in
`lib/bench/log/store.ts` that called the lock prefix fixed now calls it the default, as notes-L0 asked.

## Results

| | Before | After |
| --- | --- | --- |
| `npm run verify` | 3,104 tests, 3 skipped, 0 failed | the same |
| `npm run check` (serial) | 178 rows, 175 PASS, 3 SKIP | the same rows and results |
| B-JS | 116.5 kB | 116.5 kB; the journal is not in those chunks |
| `npm run ui` (serial) | 436 rows, 433 PASS | 434 rows, 432 PASS, 2 FAIL (below) |
| Instrument control's `check.mjs` | not run in L0 | second run: 248 PASS, 2 FAIL; the first stopped early (below) |

- **B-LATENCY at B-RATE:** p95 20.9 ms of 20, one of the rows of time that notes-L0 describes.
- **`folder / area ran to the end`:** the harness lists the test folder and then reads each file's size, and Edge's swap
  file (`.crswap`) was gone in between (`disk()` in `ui-folder.mjs`). The area's last three rows did not run. The area alone, once more:
  10 rows, 10 PASS.
- **Instrument control's first run** stopped after 169 PASS and 2 FAIL (r9, y10): the menu of a card did not open within 3 s
  after `rm5` (`check-c6.mjs`). The cause was not found. The second run went through, with r9 and l8 failing.
- **l8** (the cost of each look): 3.26 and 3.45 % of a core, 3 allowed. It passed in the first run.
- **r9** (a phone's first reading within 700 px): 705 px. The code before L1 gives 705 px too, in two runs of two.
- **y10** (the debug report's downloads): the report lacked its `session` part, so the check's click that ticks that box
  again was most likely lost. It passed in the second run, in two `--deck` runs with L1 and in two before it; notes-R2 has an earlier single failure.
- **B-RATE-LOG in Node** was 967 k lines/s, against 1,653 in L0. The PC was busier: measured in turn, the code
  before L1 gave 1,037, 1,032 and 499, and L1 1,072, 455 and 936.
- **The debug log's analysis fixture:** `scripts/harness/bench/analysis/check.mjs`, which loads it, passed.

## What L2 should know

- The move script's method: resolve every quoted relative path against the file's old place and rewrite those that
  lead to a moved file. Comments with a full path follow by a second pattern; ids in `require('…')` and `L('…')` by hand.
- `format.test.ts`, `journal.test.ts` and `drift.test.ts` test code of `lib/logging/` from `lib/serial/logger/`.
- `testkit.ts` and `preset.ts` still import from both sides, so `lib/serial/logger/` does not go away in L2.

## Not checked

`perf`, `soak`, `background` and the real board; `check.mjs --serial` of Instrument control (its fake Web Serial comes from the
same `lib.mjs`, which the serial checks used); an old browser profile with real logs.
