# Step L9b: the capture builder's logic, the logger's row and its preview in the shared engine (2026-12-31)

Built on `logging-engine` from `ffd06f1a`. With this step L9 is done: all of the page's logic of loggers and captures that needs no
tiles is in `lib/logging/page/` ([module map](../logging/modules.md)). A second tool can build a capture from a clicked value, explain
and apply it, show a logger's row, preview its file, and keep and read its loggers with the values they pick. The serial monitor
does what it did.

## What moved, and how each knot was cut

`captureBuild.ts`, `captureExamples.ts`, `explain.ts`, `loggerRow.ts`, `loggerValues.ts` and `loggerPreview.ts`, all from
`lib/serial/page/`. Three of them moved with changed imports only.

| Knot | Cut |
| --- | --- |
| `loggerValues.ts` refuses the name of a hidden watch (`tiles.ts`) | The refusal is handed in (D125). `lib/serial/page/modelRead.ts` has the serial monitor's two functions under their old names |
| `loggerValues.ts` takes `headerProblem` from `captureMigrate.ts` | It moved into `loggerValues.ts` with its list of taken names; `captureMigrate.ts` and the editor's row take it from there |
| `applyCapture` renames values in captures, loggers and tiles | The tiles change nothing before them, so it was cut as the plan was: the shared `applyInLists` does the two lists and says what it renamed; `lib/serial/page/captureApply.ts` then takes the tiles along (D126) |
| `loggerPreview.ts` makes a `LineStore` | It runs over `ArraySource` (D127) |

## Decisions (the Log hub's numbers)

- **D125.** The shared reader refuses no name of its own; a tool hands in what it keeps for itself (`Refuse`). A rule for all tools
  ("no name begins with a control character") would not be the same as today: only names that begin with the watches' own
  text are refused, and a logger called `\u0002x` (pasted, or from a link) is kept. In the comparison below, 3,058 such loggers passed the check, and
  such a rule would have dropped them from a visitor's list without a word.
- **D126.** The shared Apply gives the renames as a list (`[from, to]`, in order), so that a tool can take along whatever else shows
  the values. It gives back the two lists and nothing else a tool may have put beside them.
- **D127.** `ArraySource` is the preview's source, and no longer only for tests: a second small source would have been a copy, and
  `anySource.test.ts` already holds that a logger writes the same from it as from the line store. Its lines must be what a source
  gives, without raw line breaks (`source.ts`). The line store also turned control characters into marks; the preview no longer
  does. The serial monitor's lines come from its line store, so they have been through that already.
- **D128.** The shared halves have names of their own, as in D121: `checkEntryParts`, `readEntries`, `applyInLists`.
- **D129.** The word keys stay as they are (`serialCapture.…`), also where a shared file gives them. L10 decides what a second tool does.
- **D130.** `DestSection` ("Saves to" in the logger editor) is in a file of its own, `components/Serial/DestSection.tsx`, unchanged. It was
  loaded with the page, though only the editor shows it. The move of the logic had made the first load 1.1 kB larger with the
  same code in it: Next.js puts small parts of a page into one file until it holds enough, and the shared engine's two smallest
  files (`text.ts`, `lineFlags.ts`), which the preview and the editor now need without the line store, filled one file early, so
  the page got six files instead of five, and two small files compress worse than one. Without `DestSection` it is five again.

## Tests

- **Moved with their subject:** `captureExamples`, `explain`, `captureEdit` and `loggers` `.test.ts`, changed in their imports only.
- **Split:** `captureBuild.test.ts`. The two tests with tiles (Apply with a rename, the strip's offer) are in
  `lib/serial/page/captureApply.test.ts`; the six others moved, and the two of them that apply a capture call `applyInLists`.
- **Split:** `loggerRow.test.ts`. The two that compare the preview with the engine's own file stay, as `loggerPreview.test.ts`: the
  file is written from the line store, so they now also compare the two sources. The three others moved.
- **New (5):** `modelAlone.test.ts`: a second tool builds a capture from a clicked value, explains it, applies it, applies it again as a
  regex under another name, and previews the logger that picks it; and its first test now reads the loggers back whole.
  `loggerPreview.test.ts`: sent lines, notes, a cleared screen, empty lines and other alphabets, four kinds of file, up to 5,000 lines.
  Three small ones for faults that no test saw (below): `modelRead.test.ts` (a watch's name left out of the kept list, other names kept),
  `loggerValues.test.ts` (names a header must not have) and one in `captureBuild.test.ts` (Apply on a full list).
- `captureModel`, `captureMigrate` and `ownNames` `.test.ts` changed in their imports only; the other tests of old forms, links and
  sessions not at all.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,137, 3 skipped | 3,142, 3 skipped, 0 failed (Node 22: 4 skipped); `verify` passed twice |
| `bench-loggers.mjs` | four loggers at 109 × B-RATE, ten values at 32.5 × | every budget kept: 96 × and 31.8 × (53 × and 15.6 × while the PC was busy). `logger.ts` did not change |
| `npm run check` | 183 rows, 180 PASS, 3 SKIP | 183 rows, 179 PASS, 1 FAIL, 3 SKIP |
| `npm run ui`, the final code | 437 rows, 1 FAIL | 436 rows, 4 FAIL (one area stopped early) |
| First load (B-JS) | 116.7 kB | 116.0 kB (D130) |
| Preview of 200 and 2,000 lines | 0.40 and 3.5 ms | 0.19 and 1.8 ms |

- **The old and the new code side by side**, on made-up input, without one difference. Apply 40,000 times (10,526 new captures, 8,536
  renames, 1,855 with tiles that follow, 14,287 refused). The kept loggers 40,000 lists, 79,637 loggers checked one by one, 10,000
  whole setups and sessions. The preview 6,000 times: 0 to 5,000 lines, every flag, times that jump and go back, all kinds of file. The
  lines were read back from a line store, as the page's are; for lines with raw control characters the two differ (D127).
- **Faults:** 17 put in one at a time along the cuts. 13 failed a test at once; the four others got the three small tests above.

**The rows that failed.** ComfyUI and other programs used the PC all night: the processor was at 20 to 50 %, with stretches of half a
minute to several minutes at 100 %. The areas with a failure were run again against a build of the code before this step, in turn:

| Row | Again |
| --- | --- |
| `ports / pacing` (`check`), 3.0 ms off | Alone: 1 of 3 failed. It uses only files that did not change |
| `terminal / B-LATENCY at B-RATE`, p95 23.7 ms of 20, and `values / … with four tiles`, 22.9 ms | The old build failed both in 2 of 3 rounds, the new one in 1 of 3 (there also the row at 1 line a second, 30.7 ms, with the processor at 100 %) |
| `send / pacing at the device`, 43 ms off | The old build failed in 1 of 3 rounds, the new one in 1 of 3 |
| `select / area ran to the end`: "Copy" in the menu could not be pressed | Passed 3 of 3 with both. That item is greyed out without a selection, so the right-click probably missed the selected rows (as in BL845). Not proven |

A first run of `ui`, before D130, had five others, which all passed in the second: the slow scan (BL843), a thumb drag (one frame of 66 ms), B-LATENCY,
and two that do not wait for what they read, the preview's count and a `?` typed to the device (BL848). The `loggers` area stopped twice in
three reruns as Edge gave no screenshot within 30 s. That was seen in no run before; with the PC quieter, both builds passed 4 of 4.

**Found on the way, not changed:** a logger of label=value pairs without given names makes the engine throw when a column it should write is not on
the first line (BL847). It did so before too.

## For L5 and L10

- **L5** (editor and panel): `LoggerEditor.tsx` takes `checkLoggerValues` from `lib/serial/page/modelRead.ts`; the shared editor needs the
  tool's `Refuse` from its host, or `checkEntryParts` when there is none. `LoggerRow.tsx` and `LoggerCaptures.tsx` take nothing more
  from `lib/serial/` for their logic.
- **L10** (builder): `CaptureBuilder.tsx` calls the serial `applyCapture` with three lists and saves them as one undo entry. The host
  should have an `apply(capture)` of its own; a tool without tiles puts `applyInLists` there. "Used by" (`usedBy` in
  `modelParts.ts`) is still the serial monitor's and names tiles (D124).
- **L10, words:** four shared files give keys of `lib/ui/i18n/serialCapture.ts`: `steps.ts` (`err`, `step`, `sep`, `mod`), `page/explain.ts` (`x`,
  `q`), `page/captureExamples.ts` (`ex`) and `page/captureBuild.ts` (`b.err`).
- `model.ts` (the strip's offer, "Log this value", a logger saved with new captures, pins) is still whole with the serial monitor, and
  mixes tiles into most of its functions. The hub needs its own small part for "Log this value".

## Not checked

`perf`, `soak`, `background`, the real board, Instrument control's page (of what it imports nothing changed).

## After the step (coordinator, 2026-12-31)

BL847 was worse than first noted: the error also took the batch's lines from every logger after the faulty one. It is fixed
(a named column that the first values lack stays empty), with a test of its own (`lateColumns.test.ts`).

**The release checks on `468e6318`,** those that failed on a busy PC run again on a quiet one:

- Unit tests 3,144 (3 skipped, 0 failed; Node 22: 4 skipped). First load 116.0 kB. Every page of the site: 589 of 590, and the one (the
  Scratchpad's typing) passed three of three later. Speed tests 27 of 27, twice. Instrument control: the known BL840, and all over serial.
- `npm run ui`: 437 rows, 434 PASS, 3 FAIL, all B-LATENCY with a p95 of 20.3 to 20.5 ms of 20 (BL776). Not run again.
- `npm run check`: the first run failed two time limits (B-FIND, the journal's flush), which passed in the second. The second failed
  B-RATE-LOG 4× in two rows: a stall of 2.8 s and a refused write (BL849). Neither came back.
- **B-RATE-LOG 4× against the published build** (`85c3466b`), eight runs each in mixed order, no failure in either. The longest backlog of a run: 31
  to 118 ms before (median 74), 33 to 222 after (median 60); p95 14.2 to 16.5 and 14.1 to 17.4. No difference shown; the longest ones hold one slow write.
