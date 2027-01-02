# BL856 to BL858: find, filters and colour rules can no longer stop the page or the lines (2027-01-01)

Built on `logging-engine` from `ffc10169`, after [BL854](../log-hub/notes-BL854.md) did the same for the capture builder. Some regular expressions take seconds, hours or for ever
on a certain line, and a browser cannot stop one that runs. The only way out is to run it in a worker and to end that worker.

## How it works now

- **The page runs only patterns that cannot run away** (`lib/logging/patternCost.ts`): text typed without the regular expression button, and regular expressions of single
  characters, classes, anchors, groups, choices, `?` and counted repeats (`{9}`, `{1,3}`). From one place in the line such a pattern can go at most as many ways as its choices
  give, each at most as long as the pattern; both are counted, and above 1024 steps in all the pattern counts as able to run away. So does everything with `*`, `+`, `{2,}`,
  lookaround or a backreference, and whatever the small reader does not know. All colour rules and filters of the examples, and the three suggested rules, can stay on the page.
- **Find (BL856).** The marks of any other pattern come from a worker of the page, the one that BL854 made, now with patterns in place of a capture. Only the rows that are
  painted go there.
- **Find and filters, the search (BL857).** The tool's worker makes a worker for this and hands it copies of the lines, a stretch at a time. The ports, the lines, the loggers
  and their files go on in the tool's worker, which never runs such a pattern.
- **Colour rules (BL858).** Rules with such a pattern are searched in the page's worker. It also keeps the times by which a slow rule is turned off, as before (D721).
- **When a line takes over a second** the worker is ended. A new one tries the same lines once more, naming each, and when that runs out too the pattern is off: some 2.2 s after
  the line. Find and the filter bar say "Turned off: this regular expression took 1068 ms on the line “xaaa…” and was stopped. It is not used until it is changed or turned on
  again", with **Turn on again**. What was typed stays. The other filters go on, and the lines that the filter hid show. A colour rule says so in the words it had (D727).
- **A visit keeps this, a reload does not:** after a reload every pattern is tried anew.

The code: `lib/logging/worker/guard.ts` (the limit, the end of a worker and the second try, now shared by all three and the capture builder), `patternMarks.ts` beside it,
`lib/serial/worker/patternSearch.ts` and `components/Serial/patternFind.ts`.

## Decisions

D732 (colour rules), D733 (the search's own worker, and why not the other two ways) and D734 (a browser where a worker can make no worker) in
[decisions-build-8.md](decisions-build-8.md).

## Measured, before and after

Edge, the static export of each build, on the owner's PC. First the line of the report: an x and 29 letters, sent by hand on the lab board, with the pattern `x(?<n>(\w+\s?)+)~`.

| | Before | After |
| --- | --- | --- |
| Find: the page's longest pause | 13 to 21 ms, but the lines stop until Restart | 12 to 23 ms, the lines go on |
| Filter: the same | 13 to 15 ms, the lines stop | 12 to 18 ms, the lines go on |
| Colour rule: the same | 2,346 and 2,825 ms | 12 to 23 ms |
| A running logger's file | stops with the lines (find, filter) | every line there |

BL854 measured 8.4 s for a find with the line in sight already; that line cannot come in sight that way here, as the tool's worker stops first.

Then what must not change, with patterns that behave. Two runs of each build in turn, the PC at 10 to 17 % but for one run:

| In 1 M lines while 15,000 a second come: first match; all | Before | After |
| --- | --- | --- |
| Text, many matches | 20 to 33; 162 to 239 ms | 20 to 37; 158 to 204 ms |
| Text, one line near the oldest | 39 to 76; 91 to 160 ms | 43 to 76; 100 to 160 ms |
| Regular expression, many matches | 26 to 34; 179 to 277 ms | 19 to 34; 94 to 127 ms |
| The same, the first one of a visit | 71 and 88; 258 and 272 ms | 103 and 118; 203 and 217 ms |
| Regular expression with lookbehind | 18 to 34; 128 to 189 ms | 19 to 35; 94 to 145 ms |
| Regular expression, one line near the oldest | 43 to 135; 93 to 401 ms | 54 to 90; 61 to 137 ms |

| | Before | After |
| --- | --- | --- |
| A new line on the slow lab board stands without its mark or colour, p50; longest | 0 ms | 11 to 16; 17 to 23 ms (one frame). Once 30 ms, with the PC at 100 % |
| At 15,000 lines/s: frames with rows that lack marks or colours | none | none, of 391 to 601 a run |
| Frame time there with a find, a rule and a filter, p95, five runs of each in turn | 50, 50, 34, 33, 33 ms | 62, 50, 34, 33, 33 ms |
| The same with a find only | 50, 34, 33, 17, 33 ms | 34, 17, 17, 17, 33 ms |
| A new line to the screen at full speed, no pattern, p95, in turn | 20.0, 20.8, 19.5 ms | 19.8, 20.2, 19.8 ms |
| To the page's worker in 10 s at 15,000 lines/s (150,000 lines) | | 750 to 980 requests with 28,500 to 37,200 lines: the rows painted |
| The same with a plain find, with filters only or without a pattern, where the page makes no such worker; and when no line comes | | none |
| First load (B-JS) | 116.3 kB | 116.8 kB |

**What a visitor can see:** the message and the lines that go on; a mark or colour one frame after its line on a slow port; and the first find of a visit by such a pattern some
30 ms later in the table's runs, as the workers start then (42 to 76 ms in the harness's row in three of four runs; 108 ms with the PC busy).

With other programs at 100 % of the PC the longest single frame in 10 s with a filter was 133 to 183 ms in three of eight runs after, and at most 33 ms in six before; the p95 was
the same. With a find, a rule and a filter one early run had a pause of 2 s, which did not come back in 18 more. With the PC quiet again the filter's longest frame was 17 to 18 ms
after and 17 to 50 ms before. Not explained further.

## Found on the way

- A step back in a find over lines that were not searched yet went to the oldest match of the block of 4,096 lines rather than the nearest (`Search.nearest`). Fixed.
- `core.test.ts` counted batches where it meant values, and failed once on a busy PC. It waits for the values now.

## Checks

| Check | Result |
| --- | --- |
| `npm run verify` | passed: 3,189 unit tests (23 more than before), 0 failed, 3 skipped. On Node 22: 0 failed, 4 skipped |
| `npm run test:timing` | 27 tests, 0 failed |
| `npm run check` | 189 rows (185 before): 186 PASS, 0 FAIL, 3 SKIP (measurements without a budget) |
| `npm run ui`, the PC at 91 to 100 % | 478 rows (8 new): 476 PASS, 2 FAIL (below) |
| `UI_ONLY=perf`, the PC at 4 % | 21 rows (1 new): 20 PASS, 0 FAIL, 1 SKIP (a measurement without a budget) |
| The new rows on the build before | the three with the runaway line fail: with find and filter nothing is said and no line comes, and the colour rule holds the page for 2,346 ms |

**The two rows that failed** are the terminal's time to the screen at full speed, alone (p95 23.9 ms of 20) and with four tiles (27.0 ms). No pattern is open in either. In turn, with the PC quieter:
alone 19.8, 20.2 and 19.8 ms after, 20.0, 20.8 and 19.5 before (BL776); with four tiles 19.4 and 17.7 after, 20.6 and 19.2 before.

**Seen failing in earlier runs, with the PC busy, and not in the last:** the first match of the oldest line by a regular expression, 124 and 186 ms (before long stretches went to two
workers), a filter's first rows, 359 ms (a pattern that stays in the tool's worker, as before), and in `npm test` four files that this change does not touch (`lib/bench`'s compression
and Web Serial, `lib/waveforms`' HDF5). The typing in the find field at full speed had 24 to 28 ms of 20 in two runs, 25 ms in the build before, and passed in the last.

## Not checked

`npm run soak`, `background` and `pico`; Firefox and Safari, so whether they let a worker make a worker (D734 is for the case that they do not, and only unit
tests run it); a screen reader; what `cannotRunAway` lets through was tested with patterns made to be hard for it, not proved.

## Checked again by the coordinator (2027-01-01)

- `cannotRunAway` was tried with 20,000 random patterns it accepts (slowest 1.5 ms on a line of 300 letters) and with hand-made hostile ones: none ran away. Empty groups count as steps since then.
- Areas `find` and `rules` six times, while other programs took the processor from 29 to 100 %: every row about a pattern that runs away passed each time, with a longest pause of 12 to 33 ms. The pause of 2 s
  seen once before did not come back. Two runs had no failure; the others failed time limits only (the first match on screen 102 to 257 ms, limit 100, for plain text as well as for patterns), one count read
  before the search was done, and once the find bar that did not open in 30 s on a page slowed 20 times.
- That last one was tried 120 times, half on this build and half on the published site: in each half the bar took more than 20 s once (longest otherwise 26.0 and 21.9 s), and had opened when looked at again. No key press is lost;
  a page slowed 20 times on a PC that is already full is that slow, before the change too.
- Areas `terminal`, `wrap`, `logs`, `values`: 152 of 153, the one being B-LATENCY with four tiles at 100 % load, where the fire hose alone was as slow.

## Two unit tests put right before the release (2027-01-02)

- `find.test.ts`, "queries: the deltas of ^0+1\d…", failed five times of eight on a quiet PC, and never on a busy one: PatternSearch without a worker works in turns of 6 ms of real time, so a fast PC was done in
  fewer than the four updates the test asks for. `Queries` now takes the clock of its PatternSearch, for tests; the test gives one that ends every turn after one stretch: 21 updates each time, in 12 runs, quiet and loaded, Node 26
  and 22. The lists themselves were right in every run.
- `webserial.test.ts:153` no longer wants an answer within 50 ms of real time.
- The whole suite then: four runs on a quiet PC without a failure. With every core taken, three older tests miss limits of their own (BL865).

## The release checks (2027-01-02, on `0f2d1a9b` and the two longer lines below)

- `npm run verify`: 3,189 tests, 3,186 passed, 0 failed, 3 skipped (Node 22: 4 skipped). First load 116.8 kB of 120. `check:pages`: 590 of 590. Instrument control: only r9 (BL840), and all over serial; c2, l8 and rm6 of the
  evening before passed.
- Speed tests: 26 of 27 (the plotter's pointer move over 2,000 runs), then 27 of 27 twice. `npm run check`: six time limits missed while another project's tests had the processor at 99 %; again on a quiet PC: 189 rows, 186 PASS, 0 FAIL, 3 SKIP.
- `npm run ui`: 478 rows, 476 PASS, 2 FAIL. Both failures were checks whose slow line was not slow enough on a quiet PC (BL864 and its like in area `parts`). With longer lines the areas `values` and `parts` ran three times, 102 rows each:
  once B-LATENCY with four tiles was 20.2 ms (limit 20; the fire hose alone 20.7), and nothing else failed.
- Never tried: the real Pico board, `soak`, `background`, Firefox, Safari.
