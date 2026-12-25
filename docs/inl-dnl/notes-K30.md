# K30: pairs against chance, drift against INL, an ADC code log's clock, the ½ crossing's uncertainty, logs a reference cannot serve

Backlog sweep, branch `inl-dnl-3`, 2026-12-23 and 24. K29 worked in the same tree for part of it.

| item | commit | state |
|---|---|---|
| BL814 a match judged against chance | 351ae6b0, corrected in 6927f90b | done |
| BL816 drift that the runs cannot tell from INL | 0f9102e0 | done |
| BL824 an ADC test's code log on its fitted clock | 71229617 | done |
| BL813 the ½ crossing's uncertainty | 9e1f04dd | study only: no correction holds, engine unchanged |
| a log its reference does not cover (the coordinator's, from K29's "Left") | 9072343f | done |

## 1. A pair's match against chance (BL814)

`pairs.ts` took half of the steps within ±5 readings as a match. At 5 to 20 readings a code any log gives that. The new
`pairChance.ts` asks how much likelier the edges are for two meters on one staircase than for logs that share nothing:

- each met edge's distance in readings (a narrow and a wide normal, σ 0.5 and 2) against edges anywhere in the gap;
- each edge that is not met, for three rates of missed edges (2, 10 and 30 %), the best one taken;
- each met edge's kind (up or down, small or large) against the kinds' own shares.

A match passes when ln of that ratio is over ln(trials / 0.05). By Markov's inequality a chance match passes in at most 5 %
of the logs whatever their steps, with `trials` the offsets that would have been preferred to this one. It must also meet 60 %
of the edges of the shorter overlap, have 90 % of the met edges of the right kind, and pass a floor on the kinds.
A match that fails falls back on the header clocks, and the note names both figures. Where the vote has several
offsets, the likeliest is taken when it is clearly likelier (`likelier`: ln 1000 + 3√met).

`node study-k30-pairs.mjs --pairs 1000 [--rev d7f44a49]` (in `scripts/harness/inl/`; `--rev` compiles the pair files of a
commit), 1 000 made pairs a family (`lib/inl/k30PairFixture.ts`):

| logs that share nothing | matched before | matched now |
|---|---|---|
| any | 48.2 % | 0.1 % |
| dwells 0 to 1 % apart | 99.9 % | 1.1 % |
| dwells a small multiple | 68.8 % | 0 % |
| the same dwell | 100 % | 0.1 % |
| random codes | 96.7 % | 0.6 % |
| no staircase | 94.5 % | 0 % |

| pairs on one staircase | right before | right now | wrong before | wrong now | not matched now |
|---|---|---|---|---|---|
| whole | 99.7 % | 99.5 % | 0.2 % | 0 % | 0.1 % |
| whole, noisy | 81.7 % | 71.2 % | 18.3 % | 14.0 % | 13.2 % |
| overlapping in part | 18.7 % | 33.7 % | 37.1 % | 19.3 % | 1.1 % |
| overlapping in part, noisy | 13.4 % | 18.1 % | 53.9 % | 29.4 % | 18.0 % |
| few edges | 100 % | 99.2 % | 0 % | 0 % | 0.8 % |
| long dwells | 97.9 % | 98.3 % | 2.1 % | 1.7 % | 0 % |
| uneven dwells | 92.2 % | 95.1 % | 6.3 % | 1.2 % | 3.0 % |
| one log longer than the other | 99.6 % | 99.6 % | 0.2 % | 0.2 % | 0 % |
| setting up before the sweep | 92.4 % | 88.0 % | 7.6 % | 8.5 % | 3.5 % |

"Noisy" is up to 20 % of the edges missed, 30 % late and 15 % added. What is missing from a row is whole runs off or a
triangle's mirror image. Nearly all wrong ones are even stairs a step off, which no evidence can tell; the notes say "ambiguous".

- The clock fits of A0/B0, A3/B3 and A8/B8 are the same in every field before and after, both ways round
  (`node study-k30-pairs.mjs --owner --dir … --a … --b …`).
- `ref_k30.py` gives the same evidence on 14 maps, half of them with a stretch left out, within 7.7e-15.
- **The correction** (6927f90b): the first commit broke k24cRange's BL255 and k7's paired readings, found by K29. It judged the
  whole view, so edges outside the other log's chosen range counted as missed; now only the stretches both ranges cover count
  (`coverOf`). And it had no place for disturbances: while setting up, both logs step at times by chance near each other but
  the wrong way; two edges of different kinds that meet now count as two disturbances where that is likelier than one step.
  Neither test was changed. The rates of 351ae6b0 on the last two families were not measured.
- Setting up before the sweep costs 4 points of the right pairs against before; the unrelated logs are what is won.
- Limits: a pair that overlaps by under half of the edges still falls back (the older 50 % rule is kept), and very noisy
  logs under 10 readings a code are now more often left unmatched, with the reason.

## 2. When the runs cannot tell a drift from INL (BL816)

The drift model sees a drift only by the same code at different times. With two runs one way, what a bending drift does
within a run falls on the same codes in both, so it reads as INL and the bars do not know it.

`driftAlias.ts` works out, after the fit, what the visits leave open:

- the bends tried: a square of time in the offset and in the gain where the model lacks it, and a new slope of both from
  each run's start (up to 8 runs);
- their size: from 0 to the drift seen (half the range of the corrections, 0 within its noise). Sizes the visits
  contradict drop out by their likelihood; sizes the visits cannot see stay;
- the figure: the rms INL such a bend could hide, over the rms of the INL's 95 % bars. From 0.25 the result has
  `alias.note = 'inl.drift.alias'`, and the page gives the size in volts.

It counts what stays open, not what the visits do show of a bend: an earlier form counted both, and warned on a third of the
six-run logs whose bit weight moves, where the bars hold.

`node check-driftbasis.mjs --seeds 200 --first 700000 --models poly,auto --sweep` (6 minutes). The threshold was chosen on
60 other seeds (from 9000). `bad`: the bars miss over a quarter of the log's codes. Default model (no change per run), 200 logs a row:

| runs | drift | note | of them bad | silent and bad | bars hold, with the note / without |
|---|---|---|---|---|---|
| two one way | none | 0 | 0 | 1 | – / 98.0 % |
| | straight lines | 157 | 67 | 6 | 74.3 / 90.1 % |
| | curved | 190 | 101 | 2 | 65.1 / 81.5 % |
| | new slope each run | 190 | 104 | 6 | 61.9 / 53.7 % |
| two and a partial | none, straight | 0 | 0 | 0 | – / 98.5 % |
| | curved | 3 | 0 | 0 | 98.9 / 99.4 % |
| | new slope each run | 34 | 9 | 0 | 81.8 / 99.2 % |
| up, down, up, down | none, straight (400) | 1 | 0 | 4 | 93.5 / 98.3 % |
| | curved | 6 | 0 | 1 | 97.3 / 98.5 % |
| | new slope each run | 67 | 29 | 17 | 72.3 / 91.6 % |
| six one way | none, straight, curved (600) | 0 | 0 | 0 | – / 98.1 % |
| | new slope each run | 7 | 0 | 0 | 99.8 / 99.8 % |

- False notes, on logs whose runs can tell (three runs or more, no new slopes): 10 of 1 800, 0.6 %. Missed, on two runs
  under a drift: 14 of 286 bad logs, 5 %; on runs up and down with new slopes 17 of 46.
- With two runs under a straight drift the bars happen to hold in 90 of the 157: the runs cannot tell, but nothing was hidden.
- A bit weight that moves between runs is another fault: runs up and down hide it in 58 to 60 of 200 logs with no note
  here. The older note "Most of the largest spread remains" is the one for it.
- With "Change per run: Automatic" and a drift with new slopes, the model takes the bends for changes per run: the note comes
  in 186 of 200 (up, down) and 200 of 200 (six runs), 109 and 51 of them bad.
- `ref_k30.py` works the figure out from whole n × n covariances: 5 logs, within 1.7e-8.

## 3. The code log's clock in a stepped ADC test (BL824)

The test used the typed offset whatever "Clock" said. `worker/linkTicks.ts` `adcCodeClock` now fits it, by the steps of the
input against the changes of code (`linkClock.ts`, kind `adcCodes`), and `core.ts` `adc()` pairs with it. The report is in
`AdcPayload.codeClock`; Linked logs shows it as for a DAC, with K24b's words.

- An ADC's codes stop at the ends of its range, so its turns come later than the input's, and even steps then fit best one step
  off. A fit is refused as "repeats" when another offset matches at least 90 % as many steps, unless the typed offset is within a
  quarter of the distance between them.
- On the page: a code log 18 000.3 s behind is placed at +18000.300 s by 30 steps, and the LSB is the made 10 mV.
- Limit: with steps of half an LSB or less and noise, the codes change 258 times for 68 input steps and no fit is made (reason
  `nothing`, typed offset used).

## 4. The ½ crossing's uncertainty (BL813): no correction made

`node study-k30-half.mjs --seeds 200` (2 minutes; `--per 10,20,40,200`, `--cases`, `--boot N`). A 5-bit ADC at 0.1 LSB steps, 31
levels, 200 seeds, noise with median 0 (n: normal σ in LSB; s: skewed). Mean z² and the share within 1.96 u; right is 1 and 95 %.
The bootstrap is of 40 seeds with 50 redraws, not run at 200 readings.

| noise, readings a step | engine | window of the true centre and width | χ² per level | bootstrap |
|---|---|---|---|---|
| n0.2, 10 | 1.57, 89.0 % | 1.22, 92.0 % | 1.41, 90.5 % | 1.37, 90.7 % |
| n0.2, 40 | 1.17, 93.0 % | 1.07, 94.2 % | 1.00, 94.7 % | 1.22, 92.0 % |
| n0.4, 10 | 1.29, 91.7 % | 1.12, 93.3 % | 1.16, 93.2 % | 1.23, 92.3 % |
| n0.4, 200 | 1.09, 94.0 % | 1.00, 94.9 % | 0.95, 95.5 % | – |
| n1, 10 | 1.14, 93.6 % | 1.05, 94.3 % | 1.07, 94.4 % | 1.12, 93.5 % |
| s0.3, 10 | 1.52, 89.3 % | 1.20, 92.7 % | 1.39, 90.6 % | 1.33, 90.8 % |
| s0.3, 40 | 1.26, 92.2 % | 1.06, 94.1 % | 1.08, 93.9 % | 1.34, 90.6 % |
| s0.3, 200 | 1.34, 91.3 % | 1.22, 92.2 % | 0.74, 96.8 % | – |
| s0.6, 10 | 1.32, 91.5 % | 1.11, 94.2 % | 1.22, 92.7 % | 1.03, 94.8 % |
| s0.6, 200 | 1.50, 89.4 % | 1.47, 89.6 % | 0.77, 96.9 % | – |

What the fit leaves out:

- **The window.** Its centre and width come from the same readings. With the true ones the spread of T is what u says (0.97 to
  1.03 of u²). This is most of it up to 40 readings.
- **The curve's shape.** Under skewed noise a logistic curve with a quadratic exponent misses the true ½ crossing by 0.46 to 0.69 u
  at 200 readings, up to 0.3 u at 40.
- Not the fitted shares: the true ones in their place change nothing.

Tried, each with T unchanged: χ²/df per level and pooled over the test, the difference from a cubic exponent, and the
bootstrap that finds the window anew. χ² leaves 90.5 % at 10 readings and gives 97 % at 200 (pooled 99 %), as it takes misfit
for noise. The cubic does nothing for normal noise and gives 99.7 % for s0.6 at 200. The bootstrap holds for s0.6 only. So
none is made, and `crossing.ts` says how far u can be trusted. What would hold is a window that does not come from the
readings it judges, which changes the values.

The study's own fit agrees with `crossing.ts` within 6.3e-10 (T and u).

## 5. A log its reference cannot serve

One such log stopped the whole analysis, with a message that did not name it, and the figures from before stayed on the page.
`core.ts` now leaves it out alone: `AnalysePayload.leftOut` has the log, the reference, why (`uncovered`, `short`, `zero`), how many
readings and from when to when. It gets no results at all rather than its volts, which would stand beside V/V. Pairs with it
get none either. `LeftOut.tsx` says it on the Results rail and under Linked logs, and the pair's box in Logs and its section in the
Inspector say why it is empty. The reason is kept as a result, so a clock that cannot be fitted is not fitted at every change.

- `core.test.ts` L12a expected the request error for this case and now expects `leftOut`: changed on purpose.
- The other logs and pairs are the same in every field as without the log (`k30Reference.test.ts`).

## Checks

On the committed state (9072343f), Node 22 where it applies, all under the harness lock:

| check | result |
|---|---|
| typecheck, `npm run check:repo` | clean, 9 of 9 |
| unit tests: lib/inl, components/Inl, lib/ui, all of them | 815 of 815 |
| `npm run check -- --dir` the owner's folder | 11 known failures only: ten t-factor differences of 3.05e-9 to 3.85e-9, and B-SETTING 108 ms against 100 |
| `npm run a3`, A3/B3 and A8/B8 | pass |
| ui: compare, drift, adc, results, bjs, with the owner's folder | 458 checks, all pass; B-JS 112.6 kB of 113.5 |
| ui: inventory, k19a | 30 checks, all pass |
| ui: settings, report | 113 checks, all pass |

Not run: the other ui areas (exports, memory, a11y among them), and the bench.

Pictures looked at: the drift note, the ADC clock's section, a log left out on a desktop and a phone, every log left out.

## Left

- Pairs that overlap by under half of the edges keep the header clocks. Noisy logs under 10 readings a code are left unmatched
  more often than before (13 to 18 % of the made ones), with the reason.
- A stepped ADC code log that dithers gets no fit (section 3). Its codes' spread within each input step could place it.
- Runs up and down hide a bit weight that moves between runs, with no note (section 2).
- "Change per run: Automatic" takes a drift that bends at the runs' starts for changes per run (section 2).
- The headline strip is empty when every log is left out, as it is whenever nothing is analysed.

## For the coordinator to merge

**Module map**

- modules.md: `pairChance.ts` (`coverOf`, `matchEvidenceJob`: a match's likelihood against chance), `driftAlias.ts` (`ALIAS_WARN`: the
  INL a drift the runs cannot see could hide), `k30PairFixture.ts` (made pairs and unrelated logs, for tests and the study); in
  `linkClock.ts` the kind `adcCodes`; `reference.ts` `ReferenceGap`.
- worker: `linkTicks.ts` `adcCodeClock`; `protocol.ts` `AnalysePayload.leftOut` (`LeftOutLog`), `AdcPayload.codeClock`. `client.ts` and
  `serve.ts` build the analyse payload field by field: a new field must be added in both.
- modules-page.md: `LeftOut.tsx` (`leftOutText`, `leftOutPair`; test ids `inl-left-out`, `inl-left-out-pair`, `inl-insp-pair-none`; `inl-pair`
  has the state `left-out`); `InspectorDrift.tsx` `inl-drift-alias`.
- modules-harness: `check-k30.mjs` and `ref_k30.py` (in `npm run check`), `study-k30-pairs.mjs`, `study-k30-half.mjs`, `check-driftbasis.mjs`
  (`line`, `--sweep`), `ui-k30.mjs`: parts drift and reference (area drift), adcClock (area adc), all by `--area k30`.
- Tests: `k30Chance`, `k30Alias`, `worker/k30AdcClock`, `worker/k30Reference`, one in `worker/client.test.ts`.

**Files changed in K29's former area**: `InspectorDrift.tsx`, `InspectorLinks.tsx`, `InspectorParts.ts`, `InspectorStages.tsx`, `LogCards.tsx`,
`ResultsRail.tsx`, `adcRuns.ts`, `LeftOut.tsx` (new), and the words `inl.drift.alias` (inlLater2) and `inl.out.*` (inlLater3), in both languages.

**Backlog**: BL814, BL816 and BL824 to done, and K29's item on a reference that does not cover a log. BL813 narrows to: "The ½
crossing's 95 % interval holds the level in 89 to 94 %, as its window is placed by the same readings; a window chosen apart from them
would change the levels (notes-K30.md, section 4)". New items, without ids: the first four of "Left".

**howto.md**: a log its reference does not cover is left out alone; the note on two runs one way under a drift.

## For the owner

- BL813: may the levels of a stepped ADC test move a little (well within their bars) for bars that hold? Kept as they are now.
- A log that its reference does not cover shows no results until another choice is made for it. Showing it in volts, marked as without its
  reference, is the other way. Kept without results, so that V and V/V never stand side by side by accident.
