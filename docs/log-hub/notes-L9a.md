# Step L9a: the page's loggers and captures in the shared engine (2026-12-30)

Built on `logging-engine` from `dc9b93da`. The lists a page keeps (its captures, its loggers), their checks and the plan
that turns them into the worker's loggers are in `lib/logging/page/` ([module map](../logging/modules.md)). A second tool can
use them with keys of its own and without tiles. The serial monitor keeps, reads and plans exactly what it did.

## What moved, and where the cut with the tiles went

`loggers.ts`, `loggerCheck.ts`, `captureList.ts`, `captureCheck.ts`, `capturePlan.ts` and `captureEdit.ts`, all from
`lib/serial/page/`. Looked up first, who needs tiles in them:

| Part | What it does with tiles | Used by |
| --- | --- | --- |
| `ModelParts` | the third list, `tiles` | the builder, the migration, the rename |
| `watchName`, `watchId`, `tileSourceOf`, `usedBy`, `narrowerLoggers` | the hidden watches, "Used by", the tile's note | the plan, the builder, the tile's Inspector |
| `planCaptures` | after the loggers, a hidden watch per port and capture that tiles use | `model.ts` |
| `renameValue` | after the captures and loggers, the tiles that show the value | `model.ts`, the builder's Apply |

In both functions the tiles come last and change nothing before them. So each was cut in two there: the first half is shared,
and the serial monitor's function of the same name calls it and then does the tiles. The rest is two small files that stay:

- `lib/serial/page/modelParts.ts`: the two storage keys, `ModelParts` and the watches' and tiles' small functions.
- `lib/serial/page/modelPlan.ts`: `planCaptures`, `renameValue` and `waitingFor`, which need the checks or the plan.

## Decisions (the Log hub's numbers)

- **D120.** The folder is `lib/logging/page/`, the name step L6 has for the logs' page logic.
- **D121.** The shared halves have names of their own (`planEntries`, `renameInLists`), so that nobody takes the one without tiles
  for the one with them.
- **D122.** The shared model knows no key. `capturesCodec(key, compile)` is given one; `model.ts` uses it now, where it had
  the same three parts written out and the function had no user.
- **D123.** The shared model says only whether a logger waits for its port (`isWaiting`). What the port is called (SCOM1 for a
  simulated one) is the tool's.
- **D124.** "Used by" (`usedBy`) stays whole with the serial monitor. A tool without tiles needs only a filter over its loggers;
  L10 decides when the builder moves.

## Tests

- New: `page/modelAlone.test.ts` (3): a second tool with its own keys and no tiles makes captures and loggers, keeps them, reads
  them back, plans them and writes their files; renames a value; moves a logger.
- Split: `captureModel.test.ts`, as its subject was. Its four tests of the list itself (values, checks, limits, names) are in
  `lib/logging/page/captureCheck.test.ts`, word for word but for one line about a watch's name, which is a test of its own where
  the tiles are. A new one there holds the two storage keys to their names. The others changed in their imports only. `loggers`, `loggerPorts` and `captureEdit` `.test.ts` stay until what
  they import has moved.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,132, 3 skipped | 3,137, 3 skipped, 0 failed (Node 22: 4 skipped) |
| `bench-loggers.mjs` | | every budget kept: four loggers at 109 × B-RATE, ten values at 32.5 × |
| `npm run check` | 182 rows, 179 PASS, 3 SKIP | 183 rows, 180 PASS, 0 FAIL, 3 SKIP (the new row, `file ids`, is L8a's) |
| `npm run ui` | 437 rows, 2 FAIL | the same 437, 1 FAIL (below) |
| First load (B-JS) | 116.7 kB | 116.7 kB; four of its five files have the same content |

- **The old and the new code side by side:** 20,000 made-up sets of captures, loggers and tiles through both. The plan, the rename,
  a tile's source, "Used by", the note about lines and the name of a waited-for port gave the same text every time (22,221
  watches, 21,881 loggers left out, 4,888 renames done and 15,112 refused).
- **Failed in `ui`:** `wrap / 390: B-LATENCY at B-RATE with wrap on`, p95 20.1 ms of 20. It is the budget of BL776 on a narrower view;
  in earlier runs it was 17.4 to 19.5, and 22.5 once. The files that draw the terminal are among those that did not change. The
  area three times more: 18.3, 18.2 and 18.4 ms.
- **In the last of those three, two other rows failed** (`a selection over the wrapped rows` and the bookmark set on it). The check
  looks up a line, then presses on it while the view follows new lines: the line that came a second later was the one selected.
  The fault is in the check, and is BL845.
- **`verify`** passed twice. Two runs before, while other work kept the PC busy, stopped at one unit test of Instrument control each
  (`BL552 a simulated night`, with a timer that ran too seldom, and `Web Serial ports`, a time stamp). Neither uses a moved file; alone
  they passed three and five times.
- **Faults:** 15 put in one at a time along the cut. 13 failed a test at once. One showed that no test held the key
  `serial.captures`, which one does now. The last makes a watch again for each tile of the same capture, with the same result.
- All the site's JavaScript together is 2.8 kB larger, of 25.2 MB before compression.

## For L9b

- `loggerValues.ts` (the kept form with the picked values) takes two things from files that stay: `headerProblem` from
  `captureMigrate.ts`, which should move with it, and `isWatchName` from `tiles.ts`, to refuse a watch's name. The refusal could
  be a rule for all tools (no name begins with a control character) or be handed in. Until it moves, a second tool can
  read its loggers back only without the values they pick; `modelAlone.test.ts` says so and should then read them whole.
- `captureBuild.ts` `applyCapture` changes captures, loggers and tiles in one go, through the serial `renameValue`. It could take the
  rename as an argument, or be cut as the plan was.
- `loggerPreview.ts` makes a `LineStore` of its own, so it needs a small line source in `lib/logging/`; `ArraySource` is one,
  for tests today.
- `explain.ts` takes the regex tool's parser from `lib/regex/`, which the import rule allows.
- `loggers.test.ts` and `captureEdit.test.ts` can move with `loggerPreview.ts` (`SENT` is in `lineFlags.ts`).

## Not checked

`perf`, `soak`, `background`, the real board, Instrument control's page (nothing it imports changed).

## Checked again by the coordinator (2026-12-30)

Types and `check:repo` pass. The unit tests on Node 22: 3,137, of which 3 failed, all of Instrument control and with limits on real time, while
another program kept the processor at about 70 %. Their files are the same as before the engine move, and alone they passed three of three (BL846).
