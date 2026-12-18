# Step K4: long logs (BL248, BL249, BL463)

Done 2026-12-18 on `inl-dnl-3`. Timings were taken while step K8 ran browser checks in the same worktree (the
machine at about 64 % load with nothing of ours running); they vary by up to 2× between runs, so read them as
orders of magnitude.

## BL248: the linearity stage sliced (partly done)

`lib/inl/work.ts` gives a sliced job (`Work<T>`, a generator yielding its share done) and `drain`/`part`. Sliced
`…Job` forms, with the one-call forms draining them: `selectionMaskJob` (a yield every 2¹⁸ readings),
`levelRecordsJob`, `pairRecordsJob`, `linearityOfRecordsJob` (inside the passes over the records, after every run's
table, between the pooled pieces), `analyseLinearityJob`, `analysePairLinearityJob`, `buildLevelsJob`,
`stepTermsJob`, `analyseBitWeightsJob`, `analyseArchJob`/`analysePairArchJob` (a yield between their parts),
`analyseDriftJob` with `withTimesJob` (every 4 096 records of each pass of each candidate model). The core's tick
generators moved to `worker/coreTicks.ts` (core.ts 38.9 → 33.1 kB); the Allan series tick one by one.

| A8/B8, the core in Node 22 | before | after |
|---|---|---|
| linearity stage | 17.9–41.6 s in 11 steps | 12.8–16.7 s in ~26 200 steps |
| its longest step | 8.9–19.6 s (a log's drift model, one call) | 40–140 ms |
| longest slice of the analysis | 9.2–19.6 s (linearity) | 0.73–1.0 s (levels, still one call) |

The linearity steps over 50 ms that remain are main-thread GC pauses of the ~800 MB heap (process CPU above wall time
in the step: 30–130 ms, `--trace-gc` atomic pauses up to 41 ms) and one Allan series (up to 32 768 readings, about
20–30 ms). At 10M the linearity's longest step is 124–163 ms: one run's table of 4 096 codes is one piece.

**Not done (BL248 narrowed, left open):** levels is one call (0.7–2.6 s a log on A8/B8, 274 ms at 10M), steps has
pieces of 0.25–0.8 s on A8 (the settling pass and the end of the job; 567 ms at 10M), the pairs stage 0.14–0.5 s
pieces (clock vote and pairing). `levels.ts` and `steps.ts` were not in this step's files and `steps.ts` is at its
budget. So the bar "A8/B8's longest slice ≤ 50 ms" is met by the linearity stage's own pieces apart from GC, not by
the whole analysis.

**Identity:** the full result tree (every value, typed arrays by their bytes, `ms`, `timings` and `stats` left out) of
A8/B8 and A0/B0, with a pair, hashed node by node before and after: identical (921 250 and 1 965 nodes).

**Cancel during linearity:** new test in `core.test.ts`: cancelled at the first linearity tick, at most one report
after, no linearity result kept, the next request reruns only what was left. Progress keeps coming from the sliced
stage (its count is its share of the levels; the request's share still weights linearity by readings, which
underrates it on A8's 1 609 runs).

## BL249: 10M as text (done)

`npm run check -- --only core --text10m` writes the 10M fixture as HMC8012 text (4 files, 231.8 MB, 38.6 s to make)
and reads it: in the harness's thread (the page's fallback) 7.4 s, 31 MB/s, longest slice 72 ms (the stream's);
in the worker, files to result 18.5 s (read 10.1 s, analyse 8.2 s; B-10M is 20 s from the part), the page thread's
longest delay 72 ms (over B-TASK under the load above; B-1M in the worker also failed in that run, 5.1 s). Not
measured in Edge: the page's own read is the same core in `local.ts`.

## BL463: freeing a removed log (engine checked; page part to K10)

`close(ids)` with a removed log's parts already frees them, drops its remove edit (a later `group` naming them is
refused `unknown-part`) and keeps the other logs' results: a new case in the W3 test. The page part (send that
`close` when the remove's undo entry leaves the 100-entry history and drop the edit from its base; the memory held
by removed logs in the Data tab, from the parts no log holds) is in K10.

## Checks

`npm run typecheck`; the unit tests of core, client, linearity, drift, bitweights, selection, arch and pairs on
Node 22 (52 pass); `npm run check -- --only core --text10m` (owner A0/B0 checks pass; the timing budgets B-1M and
B-TASK in the worker fail under the parallel load); `npm run a3` A8/B8 (all checks pass, same numbers as notes-K3).
Not run: `npm run verify`, the full `npm test`, `npm run ui`.
