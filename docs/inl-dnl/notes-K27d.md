# Notes K27d: the regrouping's test, the pair's clock at a large rate difference, the DNL bars of two runs (BL804, BL887), 2026-12-23

Step K27d of [backlog-sweep.md](backlog-sweep.md), beside K27c in the same checkout. fe831ffa: the test K27a's fix
lacked. 82a58757: BL804. BL887 is research: the cause is found, no rule tried passes in every case, and the engine is
unchanged. No golden changed.

## 1. The regrouping's test (fe831ffa)

`lib/inl/k27dRegroup.test.ts` runs `useInlSession` on the real core with the answers to `group` held back: a log is
removed, another setting changes before the answer comes, and the log must still be taken out; an answer whose regrouping
was undone is dropped. With the fix's line in `useInlSession.ts` put back to what it was, the first test fails.

## 2. BL804: the pair's clock (`lib/inl/pairRate.ts`)

The vote looks for one offset, so it loses the pair when the rate moves the logs more than about ±5 readings apart.

**When it runs.** Only when the one-offset fit fails, or leaves doubt: another offset as good, few edges, over 1 reading
rms, mixed relation, or a rate beyond the tolerance. The owner's pairs never reach it. With "offset only" or a typed or PC
clock it never runs.

**How it searches.** Stretches of 32 edges of the reference, from the middle outwards, are voted over rates of ±2 %
against the other log; the best lines grow outwards, refitted. At each rate found, every offset the whole logs vote for is
judged, and the offsets that let turning points or resets meet (without these, a mirrored or partly overlapping map could go
unseen).

**How it avoids a wrong lock.** A map is judged by its misfits as well as its matches, and by whether marks meet marks. It
is taken only when no other map explains the logs about as well. Whole runs apart pair the same codes and do not count
against it; the header clocks choose among those. A plain ramp of equal steps is refused, with the reason on the chip.
When the search shows a large rate but not which steps meet, the one-offset fit is dropped too.

**What the checks give.**

| check | result |
|---|---|
| the example, A × 1.002342 | 207 of 213 edges, 2342.80 ± 0.59 ppm; INL 0.0652 and DNL −0.1223 LSB as without the factor (30.6 LSB before) |
| numpy (`ref_k27d.py`), four pairs from −15 000 to 19 000 ppm | same edges, rate and uncertainty; within 0.03 readings of the true clock |
| 9 600 random pairs: 4–64 codes, 1–100 runs, whole, partial or unrelated | the search never locked onto wrong steps, never matched unrelated logs |
| A0/B0, A3/B3, A8/B8 | as before: 28 973.002 s; 762.6 ms, −2.038 ppm; 19 038.6 ms, −1.663 ppm |

The random pairs came from a throwaway script; `k27dRate.test.ts` keeps 240 of the kind. Three wrong locks in an earlier
12 000-pair run (stopped part way) led to the marks' offsets. All three were perfectly even triangles whose mirror image
fits the whole log while the truth overlaps in part. One such case is a test now. **Still possible:** the same with header
clocks that are also far off. Then nothing in the logs tells the two apart; the fuller overlap is taken and the chip says
that fewer edges match as well elsewhere.

**Time.** 10–50 ms on logs like the owner's A0, 2–7 s at 6 400 edges with a busy machine, 17–21 s at 256 000 edges, all
in the worker with the stage's progress.

**In the results.** `pairUnmet` (resultSources.ts): the header clocks were used and no clock is typed, or under 90 % of
the paired visits follow one level relation. Max INL and max DNL then start with "edges do not match" in the rail, the
headline and the report, and the rail's note says what it means.

## 3. BL887: what the DNL bars of two runs miss

**The degrees of freedom of the floor.** With two runs a step's run-to-run variance rests on one difference (1 degree of
freedom, t = 12.7). D23 pools it per carry order, and raises an order whose estimate comes out small to a floor, the
second smallest order's estimate. That floor is also one order's estimate, with 1 degree of freedom, but it is given the
sum over the orders (up to 6, t ≈ 2.4). The bars are then too narrow just where the estimate was small by chance.

Share of steps whose 95 % interval holds the true DNL, 200 seeds, P / A − B matched. The steps of a seed share their
runs' changes, so the standard error, taken over seeds, is about 1 %.

| `temp2`, one thing changed | the engine's bars | with the true run-to-run variance |
|---|---|---|
| as it is | 93.4 / 91.1 | 95.0 / 95.7 |
| second run whole | 92.1 / 89.6 | 94.2 / 95.6 |
| no temperature | 93.5 / 91.1 | 95.1 / 95.7 |
| one temperature phase in every run | 93.5 / 91.1 | 94.9 / 95.7 |
| no offset change between runs | 93.4 / 90.8 | 94.8 / 95.4 |
| no 1/f noise | 93.3 / 91.2 | 95.0 / 95.7 |
| no change between runs | 96.1 / 97.3 | — |

| suspected cause | verdict | evidence |
|---|---|---|
| second run partial | out | whole is no better |
| temperature, its phase per run | out | nothing moves without it (it is 8 µV against bit changes of 50–600 µV) |
| something the bars leave out | out | with the true variance they hold 95 % |
| correlation between neighbouring steps | not a cause of the miss | it is in the simulated logs, and the true variance alone, step by step, gives 95 %. It makes the share swing from seed to seed: the engine gives 95.6 / 93.7 on 200 other seeds (from 500000) |
| too few degrees of freedom | **in** | steps on the floor are held in 80.4 / 78.4 %, on their order's own estimate in 97.1 / 94.1 %, on their own in 98.5 / 97.0 %. The floor has 24 % of the steps and 72 / 57 % of the misses; giving it its runs' degrees of freedom takes the shares to 96.9 / 94.2 |

A second, smaller part is Welch–Satterthwaite: an estimate near zero joined to a well-known noise gets many degrees of
freedom. Without any floor the shares are 92.8 / 89.2, although t(1) on such an estimate should hold 95 %.

**The rules tried** (none has a fitted number; same seeds, P / A − B):

- `floor1`: the floor with its own order's degrees of freedom.
- `exact`: no floor; the interval integrated over what the estimate leaves open (a generalised interval) in place of
  Welch–Satterthwaite.
- `shared`: as `exact`, with one change per run shared by the steps that switch the same bits and a residual per step.

| case | engine | floor1 | exact | shared |
|---|---|---|---|---|
| drift, 2 runs | 93.4 / **91.1** | 96.9 / 94.2 | 95.9 / 93.2 | 95.6 / 93.6 |
| drift, 3 runs | 95.9 / 95.7 | 97.9 / **98.3** | 95.2 / 94.9 | 95.7 / 95.8 |
| drift, 4 runs | 96.8 / 94.7 | 98.0 / 97.1 | 96.0 / 93.3 | 96.2 / 93.8 |
| drift, 6 runs | 97.1 / 97.2 | **98.1** / 97.7 | 96.3 / 95.2 | 96.3 / 95.2 |
| segmented, 3 runs | 96.3 / 96.3 | **98.1 / 98.1** | 95.9 / 95.2 | 96.0 / 95.3 |
| code step 2, 3 runs | 95.5 / 96.0 | 97.1 / **98.4** | 95.6 / 95.6 | 96.1 / 96.4 |
| no drift, 2 runs | 96.3 / 97.4 | 96.3 / 97.4 | 98.0 / **98.8** | 97.8 / **98.5** |
| no drift, 3 runs | 97.1 / 97.4 | 97.1 / 97.4 | 97.2 / 97.7 | 97.0 / 97.6 |
| offset, gain alone, 2 runs | 97.4 / 97.7 | 97.4 / 97.7 | **98.6 / 98.8** | **98.2 / 98.4** |
| offset, gain alone, 3 runs | 97.5 / 97.6 | 97.5 / 97.6 | 97.9 / 97.9 | 97.3 / 97.6 |

Bold is outside 92–98 %. Each rule brings `temp2` inside and moves another case out, so by the step's rule **the engine
stays as it is**. Every excess is on the safe side and at most 0.8 %. `shared` comes nearest: it is out only with two runs
that hardly changed. Even the true variance gives 98.2 % for A − B in the offset-and-gain case, so there the within-visit
part is a little wide already.

On other seeds (from 500000; P / A − B):

| case | engine | true variance | floor1 | exact | shared |
|---|---|---|---|---|---|
| drift, 2 runs | 95.6 / 93.7 | 95.8 / 95.6 | 97.6 / 97.0 | 97.2 / 96.1 | 97.1 / 96.1 |
| drift, 3 runs | 97.0 / 96.1 | 96.2 / 95.8 | **98.5** / 98.0 | 97.3 / 96.1 | 97.7 / 96.2 |
| code step 2, 3 runs | 97.4 / 95.7 | 94.2 / 94.8 | **98.3 / 98.2** | 97.0 / 94.8 | 97.3 / 95.3 |
| no drift, 2 runs | 95.9 / 96.8 | 93.1 / 95.7 | 95.9 / 96.8 | 98.0 / **98.3** | 97.4 / **98.2** |
| offset, gain alone, 2 runs | 96.9 / 97.3 | 97.6 / **98.1** | 96.9 / 97.3 | **98.5 / 98.7** | 97.9 / **98.5** |

The same cases go over with each rule, so that is no chance of the first seeds. The engine's own `temp2` is inside the
bar here: over both sets it is 94.5 / 92.4 %, low but by less than the first seeds said.

The two drift-path cases were not run with the new rules.

To repeat (each case 2–10 minutes; `.build` is what `npm run check` leaves):

```
cd scripts/harness/inl
node dnl-bars.mjs --seeds 200 --terms engine,true,floor1,nofloor,exact,shared --detail
node dnl-bars.mjs --seeds 200 --terms engine,true --cases full,no-temp,same-phase,no-flicker,no-offset,no-shifts
node dnl-bars.mjs --seeds 200 --terms engine,floor1,exact,shared --case none --runs 2     # also temp, seg, step2, gain; --runs 3, 4, 6
node dnl-bars.mjs --seeds 200 --first 500000 --terms engine,floor1,exact,shared
npm run check -- --coverage 200 --cov-cases temp2 [--cov-first 500000]
```

## 4. Checks

On 82a58757 and 42f2905c (the latter adds only the harness script and an option):

- Typecheck (both configs) clean; check:repo 9 of 9; INL unit tests on Node 22: 653 pass, 0 fail.
- `npm run check` with the owner's A0/B0: only the ten known t-factor differences against scipy (3.1 to 3.9e-9).
  `npm run a3` for A3/B3 and A8/B8: pass.
- `npm run ui`, areas compare (with K27d's checks), results, settings, headline, a11y, bjs: 0 failures. B-JS 113.3 kB (bar
  113.5). Area headhome passed on the same code just before the commit.
- Changed on purpose: K27a's check in ui-k27a.mjs that one corrected clock makes fewer steps coincide; the clock now follows
  the rate, so it checks that the INL stays.


## 5. For the coordinator to merge

**Module map**

- modules.md (lib/inl): pairRate.ts (K27d, BL804): `rateSearchJob(a, b, iv, dh, minShare, cost)` → `{found, unsureMs,
  note}`, `MAX_RATE`; called by pairs.ts `fitClockJob`. pairRepeat.ts exports `classOf`, pairVote.ts `lowerBound`.
  headline/view.ts: `data.unmet` of a row goes before the code.
- modules-page.md: resultSources.ts `pairUnmet`, `ResultSource.unmet`; ResultTiles.tsx and ResultsRail.tsx show it.
- modules-harness*.md: check-k27d.mjs and ref_k27d.py (`npm run check`); ui-k27d.mjs `k27dClock` (compare, or `--area
  k27d`); dnl-bars.mjs (BL887, run by hand); check-coverage.mjs `first` (`--cov-first N`). Unit tests k27dRegroup, k27dRate.

**Words** (inlHeadView.ts, EN and NB): `inl.sum.unmet`, `inl.sum.unmetNote`.

**howto.md** (K27c's file in this step): the clock is fitted at rates up to 2 % apart; "edges do not match" in the results.

**Backlog**: BL804 to done. BL887: narrow to the decision below; the cause is known.

**New items (no ids)**

- The DNL bars with few runs: take `shared` (section 3)? It brings `temp2` to 95.6 / 93.6 % and puts two-run cases without
  a real change at 98.2–98.5 %, over the 98 % bar on the safe side. It needs the interval in linearityTable.ts, the numpy
  reference, and the drift path checked.
- The one-offset clock fit can still match by chance on unrelated logs or on partial ones with short dwells (its rule
  asks for half of the edges within ±5 readings, which is half a step at 10 readings a code). Older than this step.
