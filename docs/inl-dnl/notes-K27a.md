# Notes K27a: typed time correction, settling per step or band, removed readings (BL801, BL800, BL881, BL891, BL463), 2026-12-22

Step K27a of [backlog-sweep.md](backlog-sweep.md), beside K27b (the Export tab) in the same checkout. All five items are
done, one commit each: dbd47f82 (BL801), 27efc168 (BL800), 75fd8867 (BL881), 3157bc20 (BL891), b8071be2 (BL463, with the ui
checks), then 83a5524b (the first load back under its bar) and these notes. No plotter, FFT, studio, `lib/dsp` or `lib/waveforms` file changed.

## What the visitor gets

- **BL801.** With no ideal line, the Codes table's TSV and CSV name their INL and DNL columns "% FS of the measured
  span", and the Limits row's tooltip in the Results rail says it for a limit typed in % FS.
- **BL800.** Up/down for a pair pooled separately: the rising and the falling P runs, each less the N run paired with it
  in time (K5's `pooledRuns`), averaged by direction, with up − down, its bars and the kept offset.
- **BL881.** The opened log's Data section has "Time × factor" and "Time offset" (h:mm:ss or seconds), empty until
  typed. A factor outside 0.01–100 is refused. Each change is one undo entry; clearing the field takes it back. While
  one is on, the log's card, the Visits and Runs tables, the status line, the report's settings and the Visits CSV's
  Clock column say "times corrected × 1.002342, + 1:00:00". It is kept with the settings, the session file, the recent
  logs' session and the settings link. Nothing on the page says where a log came from.
- **BL891.** Steps › Settling has "Settling of": all visits, or with two dwells or more each band of visit lengths (the
  one with the most readings first), or One step: a visit's own start and end. The visit is the one picked in the Sweep
  or a table, else the first of the usual length; it can be typed or stepped with ‹ ›. It changes only this chart, so it
  is not an undo entry and is not kept.
- **BL463.** A removed log's readings are freed once no undo step can bring it back, also with a join, split or move of
  other logs within reach. What stays held is listed below.

## BL881: how the times are corrected

`lib/inl/timeCorrection.ts`: with t0 the log's first reading, t′ = t0 + (t − t0)·factor + offset. An untimed log has
t0 = 0. It is applied in **one place**, `InlCore.joined(log)` (`correctedView(joinLog(…))`). No stage reads a part's own
times after that, so nothing further on has to know. Every consumer, found by searching for `joinLog`, `tMs`, `tAbsMs`,
`startMs` and `intervalS`:

| Consumer | How it gets the corrected time |
|---|---|
| Range, left-out stretches, mask (`selection.ts`) | the view's `tMs`; what is typed is on the corrected clock and moves when the correction changes (`withTimes`) |
| Steps: visits' start and end, gaps, schedule, slope per second, visit edits (`atMs`) | the view's `tMs` and `intervalMs` |
| Levels: dwell, runs, classes, rates | the visits |
| Drift per hour, temperature drift, Allan τ, drift blocks | the visits' and readings' times of the view |
| Pair: clock vote and fit, pairing in time, `pooledRuns` | both views; a typed pair clock applies on top |
| Linked logs: reference, code log, auxiliary (temperature) | `joined` of the linked log, so with its own correction |
| ADC tests (sample rate, linked code log) | `joined`, both logs |
| Overview (Sweep) lanes and pan/zoom | the same views; `lanesKey` has the correction, and a kept pair sweep is made again when P's or N's view changes |
| Log card, Inspector's from/to, clock reference of N | `LogInfo.startMs`/`endMs`, corrected in `logsPayload`; `LogInfo.time` holds the correction and the first stamp |
| The interval shown, the clock chip's one-reading nudge | `shownIntervalS` |
| Visits, Runs, levels-over-time CSV, report, Python session script, Export tab figures | the results above; none reads stamps |
| The report's file table (each file's times) | **as stamped** on purpose; the settings line says so |

- **Same results without one:** a log with no correction keeps the same `LogView` object and the same stage keys; the
  messages have no `times` field. The goldens are untouched.
- **With K3's PC clock (BL877):** two logs stamped by one PC keep that clock unfitted. Corrected stamps are no longer
  that PC's, so a corrected log loses `pcClock`, and the pair's clock is fitted from the edges as for two meters. Two
  uncorrected PC-clock logs are as before.
- **Anchor:** the rate counts from the log's first reading, so a factor alone leaves the log's start in place. After a
  join the first log's correction applies to the whole; after a split the new log has none.
- **Link:** corrections go by log name. A link that brings a log's range but no correction takes the receiver's own
  correction off that log, since the range is on the sender's stamps.
- **While the core is busy:** a regrouping's answer used to be dropped when anything else changed meanwhile, which would
  have left the card without its words. It is now used when the grouping and the corrections are still the ones asked for.

**Found, not changed:** correcting only one of two logs whose clocks agree makes the pair lose its match. On the example,
× 1.002342 on A alone gives "0 % of the edges coincide" and a differential INL of 30.6 LSB, with "the edges did not match:
header clocks" on the pair's clock chip. The clock fit looks for one offset within ±5 readings and measures the rate only
from what matched, so it cannot find a rate that moves the logs many readings apart (here about 120). It is the same for
two uncorrected logs whose clocks differ that much, which is what a typed correction now mends. See "New items".

**For the owner to know:** the settings memory keeps corrections by log id (the name), as it keeps the ADC settings. A
different log called A opened later starts with A's correction. The card says so.

## BL891: how it is built

The steps stage already made a profile per band and kept one; `StepsResult.settlingBands` now keeps them all, in the order
of `resolved.bands`, and only with two bands or more. One step is asked of the core (`settling` request, `visitSettling`),
which has the readings: `settlingProfile` of that visit alone, σ at least the log's quietest noise block. A question about
an older result is refused. One step has no median across visits and no fitted τ, and the section says so. With fixed trims
the engine measures all visits as one band, so there is one chart then.

**The Export tab's field (K27b's file, not built here):** `settlingInput` (export/inputs/settling.ts) draws
`steps.settling`. A field "Settling of" would take `band k` from `settlingBands[k]` with the trims `resolved.bands[k]`;
that needs nothing from the core. One step needs `x.core()` → `client.settling(log, la.steps.key, visit)` and so an
asynchronous figure source; the visit should be stored by its time, as visit numbers change with the settings.

## BL463: what is freed, and what must stay held

`freeable.ts` takes the removes that are in every state the history reaches. It groups each of those states with and
without the parts, using the core's own `groupHeld` on names and times alone, and frees the parts when every state gives
the same logs (id, name, files). `dropClosed` then takes the freed parts out of each state's edits. Held on purpose, with
a unit test for each:

- **Freeing would rename a log.** With overlapping files A1 and A2 the logs are "A" and "A (2)". With A1 gone the other
  would be called "A", and its names, limits and links would belong to another log.
- **A join would lose its first log.** The joined log takes its id from the first one; with that log's only file freed,
  the join names nothing.

These stay until the state leaves the history, or Close all. The check runs only once the history is full (100 steps) and
every state has a remove; it loads then.

## Checks

On the committed state (83a5524b, with K27b's commits to ff746558 in it):

| Check | Result |
|---|---|
| `npm run typecheck` (both configs), `npm run check:repo` | clean; 9 of 9 |
| All INL unit tests on Node 22 | 626 of 626 |
| ui: settings, tables, compare, results, memory, drift | no FAIL |
| ui: a11y, bjs, overview, remove, exports, report | no FAIL |
| B-JS | 113.4 kB (bar 113.5). It was 114.2 kB after BL463; `timeCorrection.ts` and the freeing were moved to the lazy parts |
| `npm run check` | 10 FAIL, all the known scipy t-factor differences (3 to 4e-9); B-SETTING 97.3 ms (107.9 ms in the run before) |

- **BL881 in unit tests** (k27aTime.test.ts, 7): stamps made wrong by a known factor and offset, then corrected, give the
  reference's visits, dwell, rates, drift, Allan axis and pair (exact stamps: times within 0.002 ms, rates and drift
  coefficients within 1e-6 of value and uncertainty; stamps rounded to whole ms, as a meter writes them: 1.1 ms and 1e-3); linked logs and the ADC test too.
- **BL881 against numpy** (ref_k27a.py corrects the raw stamps by itself; × 1.002342 and × 0.5, each with an offset):
  visit times equal, 125 of 125 visits' rates within 3e-11 of the largest rate, the drift coefficients within 5.3e-10,
  the drift at the middle 1.1467 mV/h against a true 1.1468.
- **BL881 on the page:** A's own-clock span 51 921 998 → 52 043 599 ms (× 1.002341994, whole ms), B's unchanged; two
  Undos give the first Visits CSV to the digit; both logs corrected alike give the uncorrected pair INL to the digit.
- **BL891:** the owner's A0 shows its two bands (42 and 104 visits), each with its own chart.
- **BL463:** 300 random histories in the core; on the page a log's 50 950 readings go with a split still in reach, and 100
  Undos bring the split back without an error.

Not checked by running: the two in-between commits (BL881, BL891) were made from the finished files by leaving out the
later items' lines; only the last state was compiled and tested. The change for a busy core has no check of its own.

## Small changes in K27b's area

`lib/inl/export/session.ts` (`times` read, written, in the link), `lib/inl/export/tables.ts` (`LogTables.time`,
`clockWords`), `components/Inl/export/inputs/compare.ts` (BL800, committed in 27efc168).

## For the coordinator to merge

**Module map**

- modules.md (lib/inl): timeCorrection.ts (K27a, BL881): `TimeCorrection`, `correctedView`, `correctTime`/`stampedTime`,
  `withTimes`/`withTime` (moves ranges, exclusions, visit edits and clock references along), `typedTimes`, `sameTimes`,
  `shownIntervalS`. freeable.ts (K27a, BL463; loaded by `await import`): `freeableParts(states, parts)`,
  `dropClosed(edit, closed, parts)`,
  `free(states, held, client)`; removed.ts keeps `withoutRemoved` only. settlingBands.ts: + `visitSettling`;
  `StepsResult.settlingBands`.
- modules.md (worker): core.ts `joined`, `groupKey`, `settling`; `times` on `open` and `group`; `LogInfo.time`; the
  `settling` request and `SettlingPayload`; client.ts `settling(log, key, visit)`.
- modules-page.md: TimeFields.tsx (K27a; `inl-time-fields`, `inl-set-timeFactor`, `inl-set-timeOffset`);
  InspectorSettling.tsx (K27a; the settling part of InspectorSteps.tsx, `inl-settling-of`, `inl-settling` with
  `data-shown`); useInlSession.ts `InlEditState.times`, `InlSession.core()`; format.ts `timeText`.
- modules-export.md: session.ts `readTimes`, `timesFromLink`, `withTimes` passed on for useSessionFile.ts, `LinkSettings.times`; tables.ts `LogTables.time`.
- modules-harness*.md: ref_k27a.py and check-k27a.mjs (`npm run check`, or alone after a build); ui-k27a.mjs:
  `k27aTables` (tables), `k27aCompare` (compare), `k27aTime`, `k27aSettling`, `k27aFree` (settings), all by
  `--area k27a`. Unit tests k27a, k27aTime, k27aSettling, k27aFree. ui.mjs is close to the 40 kB budget: split it
  before the next area.

**Words** (English and Norwegian, inlLater3.ts): `inl.time.*`, `inl.undo.time`, `inl.undo.timeOff`, `inl.steps.of*`,
`inl.steps.visit*`; `inl.steps.bandsNote` shortened.

**Backlog**: BL801, BL800 and BL881 to done. BL891 to done, or narrowed to the Export tab's "Settling of" field. BL463 to
done (what stays held is by design).

**New items (no ids)**

- The pair's clock fit finds a large rate difference (over about ±5 readings across the log), by a search over rates or by
  matching piecewise; until then such a pair needs a typed time correction.
- The Export tab's Add figure offers Runs, Up/down and the Runs CSV for a pair pooled separately (`facts.ts` sets
  `runs: s.lin ? … : 0`).
- The Export tab's settling figure with a band or one step (above).
