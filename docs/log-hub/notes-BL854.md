# BL854: a pattern can no longer stop the page (2027-01-01)

Built on `logging-engine` from `3725f268`. A capture that was accepted in the capture builder could still hold the page for seconds, or for good, on a line that came
later, as the builder and the terminal's marks ran it on the page. Now the page never runs it: it runs in a worker, and the page shows what came out.

## How it works now

- The builder has a throwaway worker of its own. Once a second its sample lines go there, and the lines the terminal is about to draw go there for the marks. Back
  come the values, where they are, and what each step leaves.
- When a line takes longer than 1 s the worker is ended. A new one tries the same lines once more, this time naming each line before it runs it. If that runs out too,
  the capture is not run any more: its values and marks go, Apply is off, and the builder says "This regular expression took 1068 ms on the line “xaaa…” and was
  stopped: change it before it is used." That is some 2.3 s after the line. What was typed stays, and a change of it is tried anew. A pattern that runs away on the lines
  there are while it is typed is told of after one second, as before.
- Coming back to the builder from another tab tries the capture anew on the lines there are then, as before.

The code: `lib/logging/worker/lineTrial.ts` (what runs), `lineTrialClient.ts` (the page's side) and `components/Logging/useLineTrial.ts` (the builder's).

## Decisions (the Log hub's numbers)

- **D143.** The page gets the results, not the lines that passed. A line that takes the worker 0.9 s has passed, and the page would then run it three times. The worker
  runs the builder's own code, so the results are the same. The builder's worker is its own: the shared trial lets a newer question end an older one, and with lines
  coming all the time the logger editor and the builder would end each other's.
- **D144.** A line is named only in the second try. Naming each line costs a message a line, more than the answers do at 15,000 lines/s. The second try also means that a
  PC that slept, or a page that stood still, condemns no pattern.
- **D145.** While the terminal follows, a paint with new lines waits for its marks, at most 60 ms, so that no line of a fast stream is drawn without them. Else the rows
  are drawn at once and the marks come one frame later.
- **D146.** Steps and label=value pairs go the same way (below why). While an edit of them is tried, a few ms, the last answer stays on the screen.
- **D147.** In a browser without workers the sentence of D141 stays, and the capture runs on the page: only on the sample lines and the rows in sight, at most 12 ms at a
  time, each line timed. After the first line over 100 ms it is given up with the same message. That one line cannot be cut: with a bad enough one the page still stops.
- **D148.** To count a pattern's groups it was run on an empty text with an empty choice after it, so `(a*|b*){30}c` held the page while it was typed (22 in place of 30:
  0.65 s, twice that for each one more). The empty choice now comes first, and the pattern itself is not run.

## Can steps run away?

Yes. "A number, the n-th" compiles to a pattern that gives back the digits of every number on the line in every combination when there are fewer than n. In Node: 8 numbers of
six digits where the ninth is asked for, 76 ms; in the page, 10 numbers and the eleventh: 3.2 s. Each further number takes six times as long. Other steps are at worst
quadratic in the line: 0.2 to 1 s on a line of 16,384 letters, the longest there is. Doing the steps one by one, which the builder does to show what each leaves, took up to
8.7 s on such a line when case is ignored. So both are in the worker now. The patterns of the examples in the builder are the site's own; Use still tries one on the page's lines
once.

## Measured, before and after

Edge, the static export of each build, on the lab board: the pattern `x(?<n>(\w+\s?)+)~` and then one sent line of an x and 29 letters.

| | Before | After |
| --- | --- | --- |
| The page's longest pause, a pattern | 8,725 ms, again every second | 12 to 23 ms in six runs |
| The same, steps (the 11th of 10 numbers) | 3,168 ms, again every second | 12 to 16 ms |
| The same in the small second tool | 5,720 ms, again every second | 14 ms |
| A logger in the tool's worker meets the line | 18 ms | 19 to 24 ms |
| React's commits in 20 s at 15,000 lines/s, a pattern open; steps | 60; 61 | 61; 61 (the whole page, of which the builder is one a second in both) |
| Frames without their marks at 15,000 lines/s | 0 of 601 | 0 of 601 |
| Frame time there, p95; longest | 16.8; 17.3 ms | 16.8; 17.1 ms |
| A new line on the slow lab board stands without its mark | 0 ms | 16 ms, at most 17 (one frame) |
| A step's text changed until its value shows, p50 | 1.9 ms | 6.7 ms |
| To the worker in 20 s at 15,000 lines/s (300,000 lines) | | 820 requests with 36,000 lines: the rows painted and 200 a second |
| To the worker in 5 s with nothing new | | none |

A logger with such a capture runs in the tool's own worker, whose guards are as they were (D45). The visitor sees: no new lines, and in the status line "The serial engine does
not answer" with Restart. Restart brings the lines back and holds the logger: "Held after the engine restarted (2.0 s without an answer)".

## The other places where a visitor's pattern runs

As they were on 2027-01-01 before the next change; find, filters and colour rules are solved since: [notes-BL856.md](../serial-monitor/notes-BL856.md).

| Place | What happens on such a line |
| --- | --- |
| Logger editor's preview | It ran only on lines it was tried on, but for one thing, now fixed: the marked lines were cut at 240 characters first, and a cut line is another line, on which the same pattern may run away. Still: it runs an accepted pattern several times over, 1.8 s of pause at worst measured (BL859). Without workers it runs unlimited on the page, and says so |
| Find, the matches marked in the rows (Monitor and Logs tab) | On the page, with no limit: 8.4 s with the line in sight, again at later paints (BL856). When the line comes while find is open, the worker stalls first and the line never reaches the page |
| Find and filters, the search | In the tool's worker: the page goes on (14 to 26 ms), the lines stop until Restart, and after it the filter is still on (BL857) |
| Colour rules | On the page: one search of 2.5 to 2.7 s, then the rule is off and the status line says so (D727). One longer line holds the page for good (BL858) |
| Captures view | It is the builder: fixed with it. The values in the lists and tiles come from the worker |
| Opened sessions and links | Their patterns are tried in the trial's worker, never run on the page |
| Macros | Run no pattern |

## Checks

| Check | Result |
| --- | --- |
| `npm run verify` | passed: 3,156 unit tests (11 new, `lineTrial.test.ts`), 0 failed, 3 skipped; on Node 22 4 skipped |
| First load (B-JS) | 116.4 kB (116.2 before) |
| `npm run ui` | 466 rows (6 new): 464 PASS, 2 FAIL, twice, with one row in common (below) |
| `UI_ONLY=perf` | 20 rows (1 new): 19 PASS, 0 FAIL, 1 SKIP (a row without a budget) |
| `node check.mjs --s4c` | 10 of 10 |
| The new rows on the build before | the pattern and the steps fail in the serial monitor, the pattern in the small tool; the logger's row passes there too |

**The rows that failed** are all at their time limits, with no builder open. The first full run, the wrapped row's runs and half of the terminal's were made before two last small
changes (a waiting paint let go when its port is closed, no try while the builder is hidden); everything else is the build as committed.

- *The terminal's latency at full speed* (BL776; p95 of 20 ms allowed): 20.6 and 23.0 ms in the two full runs. Alone, the builds in turn: 19.8, 19.3, 19.3 and 19.3 ms after, 20.1, 19.5, 20.5 and
  20.7 ms before.
- *The same at 390 px with wrap* (first full run, 20.5 ms). Alone, seven runs of each: 20.7, 21.2, 17.2, 20.2, 19.2, 18.4 and 17.7 ms after, 19.9, 17.5, 18.6, 18.1, 20.2, 18.2 and 17.9 ms before. 0.6 ms more on
  average, less than the runs differ among themselves; without a builder the terminal does two comparisons more a frame. Not explained further.
- *The first match of a find in 1 M lines* (second full run, 110 ms of 100): alone 86 and 90 ms after, 87 and 88 ms before.

`ui-v3a.mjs` and the small tool's steps now wait for the first answer: they read the builder in the same moment it opened, when the worker had not answered yet. Until then the
builder leaves the value's place empty rather than say "No value".

## Not checked

`npm run soak`, `background`, `pico`, `npm run test:timing`; Firefox and Safari; a screen reader; the sheets with `stylediff.mjs` (one rule is new: the message may break a
long word). The examples' patterns on lines made to be hard for them, but for one. A browser without workers where a logger has such a pattern: the tool's engine then runs on the page.
