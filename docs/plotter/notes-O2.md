# Plotter step O2: notes

Step O2 (milestones-2.md "O2: Edge and period counter; the eye's unit interval") is built in three parts: **O2a** the
framework-free engine (this note), **O2b** the counter's page (Calculator tab, Statistics tab, cursors A–B, EN/NB),
**O2c** the eye page (measured UI, Align to an edge, half-period UI, mask in the opening, the MASK FAIL badge).

## O2a: the engine (2026-12-07)

Built: `lib/plotter/edges.ts` (the counter and the eye's UI helpers), `lib/plotter/eyeOpening.ts` (the measured eye
opening and the mask placed in it), the `edges` analysis job, the eye job's `opening`, `mask.place: 'opening'`, unit
tests `edges.test.ts` (6) and `eyeOpening.test.ts` (3), the counter and the opening mask in `sliced.test.ts` (bit for
bit at random steps; 10M job slices), and the harness area `check-edges.mjs` (7 checks).

### Edge definition (edges.ts)

Low level L, high level H (L ≤ H), mid level M.

- A sample is **at high** when y ≥ H and **at low** when y < L.
- The state starts **unknown**; the first sample at high or at low only arms it (no edge: the state before the record
  or a gap is not known).
- From low, the first sample at high counts a **rising** edge; from high, the first sample at low a **falling** edge.
- The edge's **time** is the last crossing of M in the edge's direction before that sample (up: y[i−1] < M ≤ y[i];
  down: y[i−1] ≥ M > y[i]), linearly interpolated between the two samples, so a noisy edge gives one time.
- A sample whose time or value is not finite, or whose time is outside [xMin, xMax], is a **gap**: the state becomes
  unknown, and no crossing or period spans it.
- A **period** is the time between two rising edges of one gap-free run; its high time runs from the first rising
  edge to the falling edge between them. Duty cycle = 100 · Σ high time / Σ period over those periods (mean high time
  over mean period). Period sd divides by n − 1. Frequency = 1 / mean period. Median by selection (`quantilesSl`).

Threshold modes (`EdgeThreshold`):

- `{ kind: 'single', level, margin }`: margin is the **total width** of the hysteresis band centred on `level`
  (L = level − margin/2, H = level + margin/2, M = level); margin 0 is a plain comparator.
- `{ kind: 'schmitt', high, low }`: swapped when high < low; M = (L + H)/2.
- `{ kind: 'auto' }`: p5 and p95 = the 5 % and 95 % quantiles (linear interpolation at p·(n − 1), by `quantilesSl`,
  no sort) of the finite samples in the range; M = (p5 + p95)/2, band 10 % of p95 − p5 centred on M.

The coordinator's independent count (2026-12-07) and this definition agree exactly on the owner's captures, so no
detail of the definition had to be decided differently.

### The owner's captures (check-edges.mjs, auto thresholds)

WFMSS16 (C3), WFMSS17 (C4) and C3 − C4: 10 M samples at 1.25 GSa/s, 8.000 ms, one time axis (equal sample by
sample). The harness's own count (full sort for the levels, a crossing list, then a Schmitt pass) gives the same
counts and period means (equal to the printed digits; within 0.1 ns is the check).

| Trace | Rising / falling | Period mean | Period sd | Duty | Levels L / M / H (V) |
|---|---|---|---|---|---|
| C3 | 400 / 399 | 19.999941 µs | 14.58 ns | 50.00 % | −3.3218 / −3.0293 / −2.7368 |
| C4 | 399 / 400 | 20.000033 µs | 15.17 ns | 50.05 % | −3.3262 / −3.0342 / −2.7422 |
| C3 − C4 | 400 / 399 | 19.999947 µs | 10.10 ns | 50.02 % | −0.5796 / 0.0049 / 0.5894 |

C4 lags C3 by 10.0078 µs (median, each C3 rising edge to the next C4 rising edge, 399 edges). C4's sd is 15.2 ns
against the coordinator's "about 14.6" (the check allows 10 %); its counts and mean agree exactly.

### Timing on 10M samples

- Harness, `edgesSl` stepped directly at the worker's step (2^15 samples): a generated 10M Float32 square wave (400
  periods, noise): auto 2082 steps, longest 1.42 ms, 284 ms in all (the copy for the quantiles and the selection
  are most of the steps); Schmitt 306 steps, longest 0.55 ms, 85 ms. The owner's C3: 3819 steps, longest 1.66 ms,
  264 ms.
- Through the data core (`sliced.test.ts`, with the trace's transformed copy made in steps): `edges` auto longest
  slice 3.25 ms, 56 slices, 206 ms; single 3.26 ms, 25 slices, 89 ms.

### API for O2b

- Job: `analyse` with `key.kind: 'edges'`, `key.range: [xMin | null, xMax | null] | null` (null: whole trace; the
  view or A–B as the range), `key.params.edges: { threshold: EdgeThreshold, cap?: number }` (`checkRequest` refuses
  non-finite levels, a negative margin and a cap over `EDGE_TIMES_CAP`). Any analog trace, formula traces included:
  the job reads the trace's own times and samples (`timesOf`, `samplesOf`), with its transforms.
- Result `EdgeResult`: `levels { low, mid, high, p5, p95 }` (`null`: no finite sample or a level not finite),
  `samples`, `rising`, `falling`, `periods`, `period { mean, median, min, max, sd } | null`, `frequency | null`,
  `dutyCyclePct | null`, `risingTimes` / `fallingTimes` (Float64Array, the first `cap` = 100 000 by default),
  `timesCapped` (true when a count exceeds `cap`; the counts and statistics always use every edge), `cap`,
  `firstTime` (the trace's first sample time, the eye fold's origin). Posted by structured clone, not transferred
  (the job cache keeps the result).
- The Statistics tab's estimates are the `auto` mode over the tab's range; the cursor measurements the same with
  `range: [A, B]`.
- `countEdges(x, y, opts)` is the same in one call (tests, small inputs).

### API for O2c (the eye)

- `eyeUiFromEdges(edges, { half?, phase?, uiSpan? })` → `{ uiPeriod, triggerOffset, uiSpan } | null`: UI = the
  median rising-edge period (`half`: half of it); the trigger offset puts the first counted rising edge at `phase` UI
  of the fold (default 0.5, half: 0) = "Use measured period" + "Align to an edge".
- **Half-period UI**: the existing fold (`eyeDiagramSl`) already folds at any `uiPeriod`, but it cuts windows of
  `uiSpan` UI one after another, so with UI = period/2 the two halves overlay only for an **odd** span (span 2 = one
  whole period per window, every window alike). `eyeUiFromEdges({ half: true })` returns span 1 (an even span is
  rounded down to odd). Nothing else was missing.
- `eyeUiFit(lists, ui, triggerOffset, firstTime)` → `{ edges, coherence, spreadRms, spreadPP, meanPhase, matches }`:
  the edges' phases mod UI (circular statistics); `matches` when spreadRms ≤ `UI_FIT_RMS` (5 %) of the UI. Pass
  `[risingTimes]` for a full-period UI and `[risingTimes, fallingTimes]` for a half-period UI. `!matches` is the
  page's "UI does not match" note.
- Eye job result: `{ metrics, mask, opening }`; `opening: EyeOpeningResult { opening: EyeOpening | null, reason,
  threshold, amplitude }`, `EyeOpening { x0, x1, width, centerX, top, bottom, height, centerY }` in the fold's
  coordinates (phase from the fold's start, values). Reasons (`EyeOpeningReason`): `noData` (fewer than two
  segments), `oneLevel` (a quarter of the phase bins or fewer hold samples on both sides of the threshold: likely a
  whole period per UI, offer the half-period UI), `closed` (no gap of 10 % of the amplitude over 4 bins in a row),
  `atEdge` (the only opening touches an end of the span: offer Align to an edge).
- **Mask placement**: `EyeMaskConfig.place?: 'centre' | 'opening'` (kept by `checkFigure`). Absent/`centre` is the
  old placement, unchanged (no harness expectation moved). `opening`: the hexagon centred in the opening, half width
  `marginX` × its width and half height `marginY` × its height (each clamped 0.05–0.45); with no opening the mask
  result is `{ polygon: [], violationCount: 0, passed: false, opening: null, reason }` (draw nothing, show the
  reason's note, no FAIL badge). The worker (`eyeMaskSl`) and the scene (`evaluateEyeMask` over segments, through
  `eyeOpeningOfSegments`) give the same result, bit for bit. O2c turns `place: 'opening'` on (for new eyes, or
  always) and must set it in the figure, since the scene draws the mask from `figure.eye`.

### Left for O2b and O2c

- O2b: the Calculator tab's form (mode, levels, range: view / whole / A–B), the result card with the edge list to
  copy (say when capped), the Statistics tab's auto estimates and the cursor measurements, EN/NB strings.
- O2c: open the eye with `eyeUiFromEdges` (the counter's job first, auto), the buttons, the half-period choice when
  the duty is near 50 % (span 1), `eyeUiFit` for the note, `place: 'opening'` and the reason notes, and the MASK FAIL
  badge kept clear of the legend; the eye of WFMSS16 opened with defaults shows one clean period (milestones-2.md O2
  "Done when").
