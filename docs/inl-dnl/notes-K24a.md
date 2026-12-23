# K24a: a change per run in the drift model (BL292, engine only)

The joint drift model is level(code, t) = L(code) + o(t) + g(t)·(code − c0) with polynomials in time (L12a). BL292 asked
for other bases (piecewise linear with knots at the runs' starts, splines) and for a change of the bit weights per run.
All were built and compared on synthetic logs with a known truth and on the owner's logs.

- **Kept**: a change of the offset and of every bit weight per run (`runChange`: `'bits'` always, `'auto'` when
  cross-validation takes it), beside the polynomials. Off by default; no default result changes.
- **Left out**: piecewise-linear and spline o(t), g(t); a change of the offset alone; a change of the offset and one bit.
  Their code and the study of them are in commit `644d7b7f`.

Nothing is on the page yet ("For the page" below).

## The model

level(code, t) = L(code) + o(t) + g(t)·(code − c0) + x(code)·β_run

x(code) is the bit-weight fit's own row (`activeColumns`: the offset, the binary bits, the thermometer segments, from the
Linearity section's bit model). β sums to 0 over the runs, so L(code) is the levels averaged over the runs, each run
counted once, also at codes a partial run did not reach. Candidates are the 15 pairs of polynomial degrees, each without
and (with `auto`) with the changes; the smallest leave-one-visit-out error (PRESS) wins, fewer terms within 1 %, as before.

- **Powers of time the changes already hold.** With all runs in one direction at one pace, a line in time is an offset
  and a gain per run. The changes are fitted first and a power of time with under 1e-6 of its square left is dropped
  from o or g (`heldOffset`, `heldGain`), instead of the whole model being singular. The threshold is above 1e-8, what
  is left when runs of one pace start a reading apart.
- **Degrees shown are the ones asked for.** "g 2" with 1 held is a gain with a square term only.

## The bars: one variation, counted once

runModel.ts (K6c) estimates Σβ, the scatter of the runs' offsets and bit weights, from the levels of a table's runs, and
adds Σβ/R to the bars. In the drift-corrected table that is done on the corrected visits. With the changes fitted, those
visits no longer hold them, so K6c's Σβ of the corrected table falls to what is left (under 2 % of the pooled SD in the
unit test). The mean of R runs' changes is still not the DAC's own level, so the same Σβ/R comes back once, from the
fitted changes: `ModelTerm.runs` in linearityModel.ts, with R − 1 degrees of freedom.

- **Degrees of freedom**: where this part is the larger one, t at R − 1 holds for the whole bar; where it is the smaller
  one it joins by Welch–Satterthwaite. Mixing by Welch–Satterthwaite throughout halved the bars and covered too little.
- **Checks**: with three runs whose top bit moves, the bars at codes 15 and 16 are within 10 % of the pooled path's
  (unit test), and the bars' variances agree with numpy's own matrices.
- `linearityTable.ts` passes one more argument to every `denWith`; without `ModelTerm.runs` the arithmetic is unchanged.

## The study

Runs of 64 codes at the owner's pace, the noise of his meter, the whole engine from readings to bars. Truths: no drift; a
smooth quadratic o and g; new slopes of o and g at every run's start (kink); an offset and top-bit change per run (top);
the same with the other bits moving a little (bit); smooth and bit together (both). Layouts: `two` runs down, `partial`
(two down and 63 % of a third, as A0/B0), `updown` (four alternating), `six` down.

RMS error of the terminal INL against the DAC's own levels, in thousandths of an LSB, over 200 seeds:

| Layout, truth | pooled | polynomials | linear | spline | `auto` (kept) |
|---|---|---|---|---|---|
| two, none | 0.250 | 0.254 | 0.250 | 0.301 | 0.254 |
| two, smooth | 1.317 | 0.679 | 0.633 | 0.512 | 0.727 |
| two, kink | 0.912 | 0.871 | 1.326 | 1.409 | 0.879 |
| two, top | 1.356 | 111.7 | 884 | 16.0 | 1.358 |
| two, bit | 1.422 | 106.5 | 1185 | 16.3 | 1.423 |
| two, both | 1.986 | 106.5 | 1404 | 16.4 | 1.984 |
| partial, none | 0.244 | 0.245 | 0.245 | 0.245 | 0.245 |
| partial, smooth | 1.001 | 0.246 | 0.319 | 0.248 | 0.360 |
| partial, kink | 0.993 | 0.603 | 0.248 | 0.531 | 1.310 |
| partial, top | 1.306 | 1.687 | 2.806 | 1.891 | 1.160 |
| partial, bit | 1.355 | 1.777 | 2.844 | 1.937 | 1.182 |
| partial, both | 1.689 | 1.778 | 2.859 | 1.935 | 1.536 |
| updown, none | 0.191 | 0.193 | 0.256 | 0.230 | 0.193 |
| updown, smooth | 0.376 | 0.198 | 0.331 | 0.251 | 0.199 |
| updown, kink | 0.888 | 0.756 | 0.964 | 1.487 | 0.728 |
| updown, top | 2.563 | 6.644 | 69.4 | 45.8 | 0.967 |
| updown, bit | 2.596 | 6.713 | 69.5 | 45.9 | 1.006 |
| updown, both | 2.604 | 6.705 | 69.6 | 45.9 | 1.012 |
| six, none | 0.147 | 0.147 | 0.147 | 0.147 | 0.147 |
| six, smooth | 0.446 | 0.147 | 0.152 | 0.147 | 0.148 |
| six, kink | 0.524 | 0.333 | 0.147 | 0.223 | 0.777 |
| six, top | 0.745 | 0.895 | 1.22 (60 seeds) | not run | 0.745 |
| six, bit | 0.771 | 0.915 | 1.24 (60 seeds) | 1.09 (40) | 0.772 |
| six, both | 0.859 | 0.915 | 1.25 (60 seeds) | 1.09 (40) | 0.859 |

For `six` with a moving bit the left-out bases ran at 40 to 60 seeds only; at the same 60 seeds the polynomials gave 0.98
to 0.99 and `auto` 0.81 to 0.88.

Coverage of the 95 % bars in %, INL terminal / DNL, 200 seeds:

| Truth | Model | two | partial | updown | six |
|---|---|---|---|---|---|
| none | polynomials | 97.9 / 97.5 | 98.0 / 97.3 | 98.2 / 97.4 | 97.7 / 97.1 |
| none | `auto` | 97.9 / 97.5 | 98.0 / 97.3 | 98.2 / 97.4 | 97.7 / 97.1 |
| none | `bits` | 98.0 / 97.8 | 97.8 / 97.6 | 97.6 / 97.4 | 97.5 / 97.2 |
| smooth | polynomials | **67.5** / 96.4 | 99.2 / 97.4 | 98.3 / 97.4 | 98.0 / 97.1 |
| smooth | `auto` | **66.9** / 96.5 | 97.9 / 97.4 | 98.1 / 97.4 | 97.9 / 97.1 |
| smooth | `bits` | **45.9** / 98.0 | **66.7** / 97.8 | 96.2 / 97.7 | **61.6** / 97.4 |
| kink | polynomials | **57.5** / 95.4 | 93.9 / 95.8 | **86.6** / 96.0 | 99.7 / 97.3 |
| kink | `auto` | **58.2** / 95.5 | **87.4** / 96.7 | **53.5** / 97.8 | **79.2** / 98.5 |
| kink | `bits` | **57.1** / 97.9 | **77.8** / 98.5 | **52.6** / 98.0 | **79.2** / 98.5 |
| top | polynomials | **80.2** / 96.8 | 95.8 / 96.2 | **82.2** / 94.6 | 96.2 / 97.5 |
| top | `auto` | 90.8 / 95.1 | 94.7 / 94.1 | 95.4 / 94.5 | 96.6 / 93.5 |
| bit | polynomials | **84.9** / 93.8 | 96.2 / 96.3 | **82.8** / 95.9 | 96.8 / 96.5 |
| bit | `auto` | 90.7 / 94.2 | 94.3 / 96.3 | 95.3 / 96.9 | 96.6 / 96.3 |
| both | polynomials | **84.8** / 93.8 | 96.2 / 96.2 | **82.8** / 95.9 | 96.8 / 96.5 |
| both | `auto` | 87.5 / 93.9 | 93.8 / 96.1 | 95.3 / 97.1 | 94.8 / 96.4 |

For top, bit and both, `bits` is within 0.3 points of `auto`.

**Where it is outside 92 to 98 %, and why**

- **98.2 % (updown, none)**: the pooled path's own bars, unchanged.
- **Two runs with a moving bit (88 to 91 %)**: the scatter between runs has one degree of freedom, and one seed's draw
  covers or misses most codes together, so 200 seeds carry a standard error of about 2 points. The pooled path covers
  the same (90.4 to 90.7 %; 86.8 % for both).
- **Two runs down with smooth drift (67 %)**: not new. The quadratic part of the gain drift is exactly a quadratic INL
  there, so no basis can tell them apart; the fit takes the model without it and its bars do not know. Pooled: 49 %.
- **Kinks**: a bend at a run's start is in none of the kept models. The engine's polynomials miss it too with two runs.
- **`bits` with smooth drift and runs all one way**: the changes take the linear part, which is the same thing, and
  average it as an offset and gain; the rest is not separable. `auto` picks the polynomials there. `bits` is for a
  visitor who knows that a weight moved.

**Needlessly rich models with no drift** (a model with any term, of 200): polynomials 44, 55, 40, 27 (two, partial,
updown, six); linear 42, 57, 41, 36; spline 45, 56, 43, 36; `auto` 47, 57, 41, 28, of which with the changes per run 4,
5, 1, 1. The errors and bars do not grow from it (first row of each layout).

### Why the bases are left out

- **Piecewise linear** wins only when the drift bends at the runs' starts and there are three or more runs one way (0.248
  against 0.603; 0.147 against 0.333). When a bit weight moves, which is what the owner's logs show, it is the worst of
  all: 45 to 1400 against 1 to 3. With runs up and down its gain part is a triangle in time, which is exactly a
  quadratic INL, so it bends the INL to follow.
- **Splines** win nowhere but two runs with smooth drift (0.512 against 0.679), where every model covers too little.
- **Both in one cross-validation with the polynomials** follow the linear basis into the same errors (updown, bit: 67).
- **Offset alone, or offset and one bit**: the full change has the same error within 0.01 for moving bits and is one
  choice instead of eight. On B0 alone the one-bit form predicts a little better (PRESS 56.1 against 59.3 µV).

### Repeating it

In `scripts/harness/inl`, about 10 minutes in all; `--layouts` splits it:

    node check-driftbasis.mjs --seeds 200

The study of the left-out bases: check out commit `644d7b7f` and run
`node check-driftbasis.mjs --seeds 200 --models pooled,poly,linear,spline,auto,poly+offset,poly+auto,poly+auto2`.
There `poly+auto2` is today's `auto`, and `auto` is polynomials and piecewise linear together.

## The owner's logs

| Log | Model | Largest INL | Largest DNL | Spread between runs, RMS | PRESS RMS |
|---|---|---|---|---|---|
| A0 | pooled | −0.1063 ± 0.0320 at 32 | −0.2071 ± 0.0657 | 266.7 µV | |
| A0 | polynomials (today) | +0.1044 ± 0.0612 at 31 | −0.2076 ± 0.0623 | 113.0 µV | 154.2 µV |
| A0 | `auto`: changes, no o or g | −0.1043 ± 0.0303 at 32 | −0.2072 ± 0.0615 | 16.8 µV | 25.7 µV |
| B0 | pooled | −0.1078 ± 0.0293 at 32 | −0.2043 ± 0.0580 | 629.7 µV | |
| B0 | polynomials (today) | −0.1072 ± 0.0641 at 32 | −0.2047 ± 0.0550 | 126.8 µV | 175.9 µV |
| B0 | `auto`: changes, g 2 | −0.1067 ± 0.0343 at 32 | −0.2043 ± 0.0681 | 38.4 µV | 59.3 µV |

- **What moved**: between runs 2 and 3 bit 5 rose by 0.86 mV on A0 (± 0.430 ± 0.006 mV about the mean) and the offset
  fell by 0.80 mV; on B0 0.97 mV and 0.84 mV. No other bit's change is above 0.016 mV either side of the mean.
- **What it gives**: the same INL and DNL within the bars, and INL bars half as wide as the polynomial model's. The
  polynomials bend by 1.4 to 1.7 mV to follow a jump, which is what widened them.
- **Bases left out**, PRESS RMS on A0 and B0: linear 161.3 and 186.6 µV, spline 156.0 and 180.7 µV: no better than the
  polynomials (154.2 and 175.9 µV).
- **A3/B3 (4072 runs) and A8/B8 (1609 runs)**: the change per run is refused with its note and every number is the
  default's. In the prototype, piecewise linear on A8 and B8 changed PRESS by 2 % and 0.2 % and no maximum by more than
  1e-5 LSB, for 7 to 8 s against 1.8 s.

## Time

| Log | Default | `auto` |
|---|---|---|
| A0, B0 | 6 to 18 ms | 9 ms |
| A3, B3 | 3.9 to 4.5 s | 4.2 to 4.6 s (refused) |
| A8, B8 | 1.6 to 1.9 s | 1.8 to 1.9 s (refused) |
| 8 bit × 4 runs (synthetic) | 50 ms | 0.22 s |
| 10 bit × 4 | 79 ms | 0.56 s |
| 12 bit × 2 | 126 ms | 0.54 s |
| 12 bit × 4 | 183 ms | 3.4 s |
| 14 bit × 2 | 614 ms | 2.5 s |

One run each on this machine with Node 22, the longest slice between two yields 112 ms (105 to 112 ms at 12 bit × 4 and
14 bit × 2). Progress is weighed by each candidate's columns squared and never goes back. Above visits × columns² = 1e8
(`MAX_RUN_WORK`: 12 bit × 6, 14 bit × 4) or 200 columns the change is refused with a note.

## Checks

- `lib/inl/driftRuns.test.ts`, 6 tests: known changes come back and the INL with them; the default and `auto` without a
  change give the same numbers to the last bit; the scatter is counted once; the variance matrices by hand; held powers;
  the refusals. `protocol.test.ts` accepts the three values and refuses others.
- `ref_k24a.py` (own dense design with dummy columns, `lstsq`, called by check-drift.mjs through check-k24a.mjs): the
  chosen model, coefficients, covariance, levels, τ, changes, their u and Σβ, and the bars' added variance agree within
  5.1e-10 on three synthetic logs and 3.0e-11 on A0, B0 and A0 − B0. Tolerance 1e-9, with two exceptions. Σβ is held to
  1e-9 of its largest element. PRESS is held to 1e-9, or to 10·ε·cond²/(1 − h) where that is larger, h the largest
  leverage: a model that one visit fixes almost alone. Those differ by up to 1.2e-3 and have a PRESS far too large to be
  chosen; the polynomials alone have the same ones, so this is not new.

On the committed state (`84424281`; step K23's uncommitted page files were in the tree too):

- `npm run typecheck` and `npm run check:repo` pass; the INL unit tests on Node 22: 693 of 693.
- `npm run check` with the owner's logs: 11 fail, all known: ten t factors against scipy (3.1 to 3.9e-9) and B-SETTING at
  121.5 ms against 100. Every golden is unchanged.
- `npm run a3` on A3/B3 and on A8/B8: all pass.
- `npm run ui -- --area drift,bjs`: every check passes.

## Limits

- Two runs one way cannot tell a quadratic gain drift from a quadratic INL, with any of the models.
- A drift that bends at a run's start is not modelled. With `auto` the changes can be taken for it, and the bars are
  then too narrow (updown, kink: 53 % against 87 % for the polynomials).
- The change is constant within a run. A bit that moves in the middle of a run is not found.

## For the page

**Setting** `drift.runChange`, in the Drift model section below the two degrees; shown in the same cases as they are.

| Value | Label | Meaning |
|---|---|---|
| absent or `'none'` (default) | None | today's model |
| `'auto'` | Automatic | taken when it predicts the visits better |
| `'bits'` | Always | always taken |

- Label: "Change per run". Hint: "Lets the offset and every bit weight differ from run to run. Use it when a bit's weight
  has moved between runs; drift over time cannot follow that."
- **Storage**: `DriftEdit.runChange?: 'auto' | 'bits'` in components/Inl/stageEdit.ts, beside `offsetDegree`; absent is
  none, so older sessions and links read as today. `settingsOf` sets `settings.drift.runChange` only when present (an
  absent field keeps the cache keys). `readStages` in lib/inl/export/session.ts reads it and refuses other values; the
  worker's protocol already takes it. One undo entry per change, as the degrees.

**Result fields** (all absent without a change per run): `DriftResult.runTerm` with

- `runs`: run indices, ascending. `binary`, `thermometerMsbs`: the bit model used.
- `beta[r][c]`, `u[r][c]`: run r's change in V of column c (0 the offset, then the bits from the lowest, then the
  thermometer segments) and its standard uncertainty from the fit; each column sums to 0 over the runs.
- `sigma`: their sample covariance, q × q row-major. `heldOffset`, `heldGain`: powers of time left out.
- `models[].runChange`: that candidate held the changes. `models[].params` then counts what was fitted.
- `coef` and `cov` gain the changes of every run but the last after the o and g coefficients. **Anything that takes the
  length of `coef` for the two degrees must use `offsetDegree` and `gainDegree` instead.** Nothing on the page reads
  them today that I found; check the exports again when it is built.

**Words**

- Fact row "Change per run": "bit 5 by 0.86 mV, offset by 0.80 mV" (the largest span over the runs of any column above
  about 3 u), or "none needed" when `auto` left it out.
- In the list of best models: "o 0, g 2, per run: 59.3 µV".
- Chart note: "Offset degree 0, gain degree 2, with a change per run".
- "The rest is mostly a bit weight that moved" (`inl.drift.remains`): with the setting off, add "Try Change per run."
- With held powers: "A steady drift looks the same as a change per run here, so it is counted in the changes."
- Refusals, notes of the engine in English: "The change per run is left out of the drift model: it needs two runs or
  more." / "… it needs codes that are whole numbers from 0 within the bit model." / "… N runs of M visits are too large a
  fit[, and so many runs average the change out]."

**The Drift model chart, its Python and its TikZ**

- `curve` keeps its shape (64 points of o and g with their u), so nothing breaks. It shows only what the changes do not
  hold: on A0 with `auto` both panels are flat at 0, which needs a word ("No drift over time beside the changes per run").
- What the chart then needs is a third panel under o and g, shown only with `runTerm`: per column (offset, bit 0 …) one
  bar or point per run at `beta` with k·`u`, in µV or mV, in the runs' colours of the bit-weight chart. The runs' u here
  is the fit's; k from t at the fit's residual degrees of freedom (`records` − codes − fitted coefficients).
- Python: the existing `driftModelSpec` and `driftModelField` for o and g, and the bars-per-category code of `bitsSpec`
  and `bitsField` (pyspec/more.ts) with the panel's `beta`, `u` and labels as fields. TikZ comes from the same display
  list, so the panel needs its items only.
- The report (`reportInput.ts`) and session script name the degrees; both need "with a change per run" when present.

## For the owner

1. **Should "Automatic" become the default?** I left it off. For it: when a bit weight moves, as on A0 and B0, today's
   polynomial model is worse than not correcting at all (two runs down: errors around 0.11 LSB, against 0.0014), and its
   bars cover 80 to 85 % with two or four runs; `auto` avoids both, and costs nothing measurable when there is no drift.
   Against it: when the drift bends at the runs' starts it is worse than the polynomials with three or six runs (0.0013
   against 0.0006 LSB; 0.0008 against 0.0003) and its bars cover 53 to 87 %. My suggestion is yes, because it is the case
   the owner's own logs show and the errors avoided are a hundred times larger. It touches only the drift-corrected
   table, not the pooled numbers.

## For the coordinator to merge

Module map, `modules.md` at drift.ts:

- "K24a (BL292; notes-K24a.md): `runChange` (`none`, `auto`, `bits`) adds a change of the offset and every bit weight per
  run ([driftRuns.ts](../../lib/inl/driftRuns.ts): `runTerms`, `termRow`, `runTermResult`, `runTermModel`,
  `MAX_RUN_WORK`), cross-validated with the degrees; powers of time it holds are left out (`independent`); result
  `runTerm`. Engine only."

`modules-linearity.md` at linearityModel.ts:

- "K24a: `ModelTerm.runs` (Σβ/R on R − 1 degrees of freedom, joined once) and `denWith(…, runs)`: the larger part's
  degrees of freedom hold."

`modules-harness.md`:

- "[check-k24a.mjs](../../scripts/harness/inl/check-k24a.mjs) (called by check-drift.mjs) with `ref_k24a.py`: the drift
  model with a change per run against numpy."
- "[check-driftbasis.mjs](../../scripts/harness/inl/check-driftbasis.mjs): the study of the drift models on synthetic
  logs (`--seeds`, `--layouts`, `--truths`, `--models`) and on the owner's (`--owner`); not part of `npm run check`."

Backlog:

- BL292: the engine part is done and the other bases are decided against with numbers; narrow it to "the page part of the
  change per run: the setting, the facts, the chart's panel, Python, TikZ, report (notes-K24a.md, For the page)".
- `backlog-sweep.md`, row BL292: K24a done, the page part open.
- New: "INL & DNL: bars of the drift-corrected INL are too narrow with two runs one way under a quadratic drift (67 %
  coverage) or a drift that bends at the runs' starts; say on the page when the runs cannot separate drift from INL."
- New: "INL & DNL: a change per run for logs above the size cap (12 bit × 6 runs) by eliminating the runs one by one
  instead of one dense matrix. Only if such a log turns up."
- New: "INL & DNL: a bit weight that moves in the middle of a run (a step at a found time)."
