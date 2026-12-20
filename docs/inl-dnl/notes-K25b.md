# Step K25b: engine leftovers (BL248's rest, BL239), stopped early (2026-12-20)

Stopped at the coordinator's request (the owner leaves, the network goes). What passed is committed; the full
verification bar was **not** run to the end (see "Left").

## BL248: what was sliced (commits fb9e73fc, c1cc28d6, ffba6cbc, 5bed3f53, 0a217e91, edc379b6)

- **steps.ts split first** (no behaviour change): visits' statistics, dwell classes, schedule fit, `visitsOf`,
  `visitMeasurer`, `filled`, `Ctx` moved to `lib/inl/stepsVisits.ts` (steps.ts 36.9 → about 23 kB).
- **Levels:** `findLevelsJob` (levels.ts) with `clusterVisitsJob`, `segmentRunsJob`; the long visits' sort by
  `lib/inl/sortJob.ts` `sortByKeyJob` (stable, chunked merge sort, order exactly Array.sort's; test `sortJob.test.ts`).
  The core runs it through `coreTicks.ts` `levelTicks` (core.ts did not grow: 34.7 kB).
- **Steps:** `SLICE` 2¹⁶ → 2¹⁵; yields after domains, segments, swallowed window; settling spans per 4 096;
  `fitScheduleJob`; noisy marks per 4 096; `filledJob`, `buildDomains`, `jumpSpacingJob`, `swallowedWindowJob` sliced.
- **Pairs:** `PAIR_SLICE` 2¹⁶ → 2¹⁴; yields around the setup and the tail and in the clock fit; pairVote's ranking
  counts empty keys (`SCAN_SLICE`). pairs.test.ts BL514: the first pairing tick at ≥ 0.7 (was 0.75).
- **Linearity:** `linearityTableJob` (linearityTable.ts) wherever a table is made (per-run tables of 4 096 codes).

**Identity:** `scripts/harness/inl/check-slices.mjs` (npm run slices) hashes every result per log/pair and stage:
identical before and after every commit on A0/B0, A3/B3, A8/B8 and synth owner, nonmono, flags, 1M, 10M.

## Numbers (longest step per stage, ms, core with the 8 ms budget, Node 26, machine loaded by K25a)

| case | stage | before (b29a1cc8) | after (least of 3) |
|---|---|---|---|
| A8/B8 | steps | 112–672 | 32.6 |
| A8/B8 | levels | 465–697 | 21.1 |
| A8/B8 | pairs | 59–188 | 41.7 |
| A8/B8 | linearity | 68–809 (GC) | 95.3 (GC) |
| 10M | steps | 90–112 | 13.4 |
| 10M | levels | 35–47 | 7.6 |
| 10M | linearity | 41–75 | 46.7 |
| 1M | steps / levels | 16 / 14 | 10.5 / 7.9 |

"Before" are single runs of the same script on the commit before (all cases in one process); a clean per-case
`--src` run failed: the archive under the harness's `out/` is read as ESM (harness package.json `"type": "module"`);
put it outside the harness folder (e.g. repo `out/`) to redo it. A3/B3 after (one run): steps 218, levels 64, pairs
522, linearity 340 ms: a 2.5 GB heap, GC.

**GC (A8/B8, --trace-gc):** 17 incremental mark-compacts, atomic pauses 123, 49, 28, 19 ms (heap ~1.07 GB → 0.78 GB),
558 scavenges under 2 ms. They fall inside whatever step runs; in the page they are on the worker's thread, not the
page's. Not cheap to fix (fewer allocations of records/visit objects): left.

## BL239: stopped, left open (numbers)

Scratch measurement: each detected edge's strength re-scaled from the block's σ_d to the σ of the provisional visits
either side. Visits noisier than 3× their block: A0 44, B0 4, A3 11 592, B3 16 182, A8 2 314, B8 3 458, synth-owner
43+4, nonmono/flags/1M 0. Edges that would **fail** the noise test at the noisier side's σ: A0 4, B0 3, A3 11, B3 0,
A8 3, B8 0, synth-owner 12+5 (truth: all real). They are real resets (4.6–5.4 V) and the ~90 mV steps next to them,
and the fast trial run's 25–290 mV steps: the "noisy" provisional visits are transitions of 2–6 readings whose σ is the
step itself, and such short visits have too few differences for a σ_d of their own. So a per-visit scale loses true
edges on every owner log and gains none found; K3's reason holds (no log shows the fault). Trigger unchanged.

## Left

- Not run: `npm run check` to the end (started, stopped), `npm run a3` A8/B8, full Node 22 unit tests (the touched
  files' tests passed on Node 22: steps, levels, settling, settlingBands, visitEdits, pairs, pairVote, linearity,
  linearityPairK5, core, sortJob), `npm run ui -- --area shell,overview,tables,bjs`, `npm run bench`, `check:repo`.
  `npm run typecheck`: lib/inl clean in both configs (K25a's DriftBox.tsx had errors of its own at the time).
- Still over ~20 ms: A8 clock vote's first window (allocation, ~23 ms), pairs tail (~18 ms), linearity: `allanPlan`
  (one call, 27→30 %, ~70 ms at 10M), the drift model's end (~50–90 ms), run model fit pieces; GC pauses.

## For the coordinator to merge

- modules.md: steps.ts line: "K25b: split; visits in stepsVisits.ts; `withProgress`; domains, jump spacing, swallowed
  window, NaN fill sliced"; new line `stepsVisits.ts` (K25b): `Ctx`, `grow`, `filled`/`filledJob`, `visitStats`,
  `dwellClasses`, `fitSchedule`/`fitScheduleJob`, `lowerBound`, `visitsOf`, `visitMeasurer`, `SLICE` 2¹⁵;
  stepsNoise.ts: `jumpSpacingJob`, `swallowedWindowJob` (were one-call); levels.ts: `findLevelsJob`,
  `clusterVisitsJob`, `segmentRunsJob`; new `sortJob.ts` `sortByKeyJob` (+ test); coreTicks.ts `levelTicks`;
  linearityTable.ts `linearityTableJob` (modules-linearity.md); pairVote.ts `SCAN_SLICE` (modules-pairs.md).
- modules-harness.md: `check-slices.mjs` (npm run slices): per-stage longest step, `--top N`, result hashes,
  `--save`/`--against` with edges, `--repeat`, `--src`.
- Backlog: BL248 narrowed again (left: allanPlan, drift end, run model pieces, clock vote window allocation, GC);
  BL239 stays open with the numbers above.
