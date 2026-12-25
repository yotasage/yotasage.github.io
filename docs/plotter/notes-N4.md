# Plotter N4: notes

## N4a: align on an edge or by cross-correlation, the difference, xcorr and H(f) (engine; 2026-12-07)

Engine only (no page change); N4b builds the page on the API below. ux.md §8, milestones-2.md N4.

### Conventions

- **Sign.** Both jobs answer `shift`: what to **add to the aligned trace's X offset** so it lies on the reference
  (`traceId` is the trace moved, `refTraceId` the reference). They read both traces' display X (`timesOf`, offsets
  included), so `xOffset` in the answer is the aligned trace's offset after the alignment: its current
  `transform.xOffset` (= `TraceConfig.xOffset`, draw.ts) + `shift`. The page applies it as the existing undoable,
  exported X-offset transform (O4a). A second alignment of an aligned pair answers ≈ 0.
- **Lag.** ρ(τ) is the Pearson correlation of the pairs (a(t), b(t + τ)): a peak at τ > 0 means b lags a by τ, and
  `shift = −τ`. The `xcorr()` formula's X is that τ.

### Align on an edge (`lib/plotter/alignEdge.ts`, job `alignEdge`)

Each trace's edges come from O2a's counter (`edgesSl`: auto levels from p5/p95 with a 10 % band, or a level with a
band, or Schmitt levels; the edge's time is the mid-level crossing interpolated between the two samples around it).
The rule picks the reference's edge and, by default (`match: 'same'`), the aligned trace's by the same rule: the n-th
edge (`nth`, from 0) of the direction in the range, or the first at or after `after` (the scan then starts at `after`,
so auto levels come from the rest of the range). `match: 'nearest'` takes the aligned trace's edge nearest to the
reference's (from at most `EDGE_TIMES_CAP` listed edges; past them: `reason: 'capped'`). Two edge scans, each half the
progress. Precision is the noise over the edge's slope (one edge, no averaging): 0.01–0.2 sample on the fixtures with
0.02 V noise on 3–6-sample edges. An edge rule needs edges that correspond; on a random signal (no unique first edge)
use the cross-correlation.

### Align by cross-correlation (`lib/plotter/xcorr.ts`, job `alignXcorr`)

- The reference's samples in the range (`key.range`: the view by default on the page; null: its record) set the grid:
  its own samples when its axis is uniform (an array axis counts as uniform when every time is within 10⁻³ of a step
  of the straight line), else a uniform grid of as many points over the range (linear interpolation, no filter).
- The aligned trace is read over the range widened by the maximum lag on each side (plus room for the filter), so
  every lag compares the whole reference window with real samples: no triangle bias towards small lags. It is
  resampled onto the grid by linear interpolation; when its rate is above the grid's (ratio > 1.001) it is first
  decimated by the smallest 7-smooth k ≥ the ratio with Send to FFT's anti-alias chain (`lib/waveforms/decimate.ts`,
  66 dB, zero phase; its own band then ends at 0.8 of its new Nyquist). Non-finite samples hold the one before.
- ρ for every lag 0 … 2L (L = max lag in grid steps, default half the range) by one zero-padded FFT of the packed
  pair (a − ā) + i(b − b̄), the cross spectrum conj(A)·B and one inverse FFT (`fftSliced.ts`, radix 2, sized so no lag
  wraps), then per-lag Pearson ρ from prefix sums of both (exact over the pairs that exist; a lag with fewer than a
  quarter of the window is NaN). The peak is refined by the parabola through it and its neighbours; `coefficient` is
  ρ at the peak's sample (1: the same shape; below about 0.5 doubtful); `atLimit` when the peak is the first or last
  lag (the true delay may be larger than `maxLag`).
- **Caps.** The reference window is at most `XCORR_MAX_SAMPLES` = 2^20 grid points (more: decimated by the smallest
  7-smooth factor that fits) and the max lag at most the window, so the FFT is at most 2^22 points (64 MB of float64
  workspace, about 0.5–1 s): a finer grid would not align better (a millionth of the range per step) but time and
  memory would grow without bound.
- **Steps.** Everything yields after `sliceStep()` elements (FFT: 2 · sliceStep() butterflies, the bit reversal a
  quarter of that, since its swaps reach across the array). Each large array is allocated in a step of its own and
  its padding written in steps: the system maps a new array's pages at their first write, which the bit reversal did
  for thousands of pages in one step (14–17 ms measured before). The twiddle table of the last size is kept.

Accuracy (align.test.ts, 20 000 samples, delays fractional): xcorr 0.002–0.019 sample on a noisy irregular pulse
train (same rate, 2.5 × and 0.6 × the rate) and 0.004–0.006 on a band-limited random signal (same rate and 0.6 ×);
edges 0.01–0.13 sample on the pulse trains. Through the data core (harness): xcorr −0.015, edges −0.19 sample (2.5 ×
the rate), ≈ 0.005 left after applying it. 10 M samples (harness, 1 M-sample view, lags ±500 000, FFT 2^21): 1 386
steps, 430–500 ms, longest step 4.0–5.8 ms over three runs, error 0.006 sample; the edge alignment over the whole
10 M record: 4 209 steps, 620–700 ms, longest 2.6–3.3 ms.

### The difference trace (N4b; engine support)

A − B is an ordinary formula trace (`"A" - "B"` with the traces' labels, through the existing `formula` request and
`buildSignalCatalog`, whose trace entries are the transformed copies, X offsets included), kept in the reference's
dataset. New: `formula.gridOffset` evaluates on the target's times shifted by it. N4b passes the difference trace's own
X offset (set equal to the reference's when made), so the result lies on the reference's own samples (A read as it
is, B interpolated) and is drawn where it was computed; a clock re-alignment shifts both traces of that dataset
together. It does not update by itself: when a trace's X offset changes (an alignment, a typed offset, undo), N4b
evaluates again every formula trace whose expression reads it (`formulaNames(expression)` in math.ts lists the
names an expression reads), as `handleReevaluateDerivedTrace` does.

### Formula functions (math.ts; shared code with the alignment)

| Function | Result (its own X) |
|---|---|
| `xcorr(a, b[, maxLag])` | ρ(τ) against τ = −maxLag … maxLag (default half the record), X unit of the data; the same `nccSl` as the alignment (all lags with ≥ 2 pairs) |
| `tfmag(x, y[, nseg])` | \|H(f)\| in dB, H = Pxy / Pxx from input x to output y (`transfer.ts`, Welch: segments `nseg`, a power of two 16 … 16384, default the largest ≤ n / 8; half overlap; mean removed; periodic Hann; one FFT of x + i·y per segment) |
| `tfphase(x, y[, nseg])` | the phase of H in degrees, unwrapped along frequency from the first bin's value in (−180°, 180°] |
| `tfcoh(x, y[, nseg])` | the coherence \|Pxy\|² / (Pxx·Pyy) (added: the quality figure of H) |

The language has no complex values (an expression is a number or an array on the target's times), so H is two
functions (`tfmag`, `tfphase`) rather than one complex trace, and these four are **whole-formula functions**: their
result has its own X (lag or f = q / (nseg·dt), q = 1 … nseg/2), so nested use (`2 * xcorr(a, b)`) is refused with a
message. `evaluateFormula` returns `{ x, y }` (`x` null for an ordinary formula); `evaluateWaveformExpression` refuses
own-X results. Their inputs are aligned to the target's times by the catalog as every formula's are (linear, no
anti-alias filter); a non-uniform grid is resampled to a uniform one of as many points; xcorr over more than 2^20
samples decimates both. Formulas are one call (not sliced) as before. In the core, `store.axisDatasetId` keeps such a
result as a dataset of its own (`ownAxisDataset`: X named Lag in the data's unit, or Frequency in Hz for seconds, else
1/unit); without it the request fails, without `store` the reply is `{ x, y }`. The names are reserved for chips
(`formulaInsert.ts`). For N4b's chips: `xcorr(, )`, `tfmag(, )`, `tfphase(, )` (the chip list is in
`components/Plotter/FormulaChips.tsx`; the page must pass `axisDatasetId` for them).

H(f) check (align.test.ts): a first-order RC filter (exact discretization with a held input, τ = 4 samples) driven by
2^20 samples of white noise: worst 0.0023 dB and 0.020° from the exact response over the 6 553 bins up to 0.4 fs;
coherence 0.99995. A 10-sample delay unwraps to −900° at fs/4 (within 0.5°).

### API for N4b

- `analyse { kind: 'alignEdge', traceId, refTraceId, dataRev, range, params: { align: { edge: 'rising' | 'falling',
  threshold: auto | single { level, margin } | schmitt { high, low }, thresholdOther?, nth?, after?, match?: 'same' |
  'nearest' } } }` → `AlignEdgeResult { shift, refTime, edgeTime, refLevels, levels, refEdges, edges, reason:
  'noRefEdge' | 'noEdge' | 'capped' | null } & { xOffset }`.
- `analyse { kind: 'alignXcorr', traceId, refTraceId, dataRev, range (the view), params?: { xcorr: { maxLag: number |
  null } } }` → `AlignXcorrResult { shift, lag, coefficient, atLimit, samples, dt, maxLag, decimation: { ref, other },
  reason: 'tooShort' | 'unsorted' | 'flat' | 'noOverlap' | null } & { xOffset }`.
- Both: `null` for a digital trace; sliced with progress (`jobProgress`, ≥ 85 % before the end) and cancellable
  (`cancel`); cached by key with both traces' transforms.
- `formula { …, store: { channelId, name, unit, axisDatasetId? }, gridOffset? }`; `formulaNames(expression)`.

### Checks

- `lib/plotter/align.test.ts` (14 tests): the sliced FFT against a direct DFT; ρ against direct Pearson sums, self
  correlation 1 at lag 0; five fixture pairs through `analysisJob` (sign, xOffset, coefficient, progress); edge rules;
  range and max lag (`atLimit`); sliced = one-step bit for bit at steps 1, 7, 1000 (both alignments, the xcorr trace,
  H); H(f) of the RC filter and the unwrapped delay; formulas (lag axis, whole-formula rule, `formulaNames`); the
  request check of `align` / `xcorr`; a cancelled job takes no further step. `progress.test.ts` lists `alignEdge`,
  `alignXcorr` and `alignXcorr` in a window (0.58–0.66 at half the steps, final 1).
- Harness `check-align.mjs` (in `npm run check`): the pair end to end through the data core with the page's defaults
  (both methods, applied, asked again, the difference formula on the reference's grid with RMS 0.026 V against 0.028
  of the noise, the xcorr dataset with its Lag axis and its peak at 0), and the 10 M timings above.

## N4b: the page (2026-12-07)

ux.md §8 on the page, on N4a's API. Module map: modules-page-dialogs.md (N4b line), modules-engine.md (ownAxis.ts,
alignPage.ts), modules-harness.md (`ui-align.mjs`).

### Where it lives and how it reads

- **Align to…** opens AlignDialog.tsx (lazy) from the canvas's right-click menu on a trace ("Align C4 to…", with
  "Reset alignment of C4" when it is aligned and "Add difference C3 − C4"), the Inspector's trace section (Data /
  Transform, under Deskew: "Align to…", "Reset alignment") and the palette ("Align a trace to another…", "Reset
  alignment of …", "Add difference …"). The dialog: **Move** (the trace) and **Onto** (the reference: the one chosen
  before, else a trace of another file), **Method** On an edge (Rising / Falling; automatic levels, each trace its own,
  or a level with a band, filled from the reference's automatic levels; the n-th edge in the range or the first after
  cursor A; "use the other trace's edge nearest to the reference's" = `match: 'nearest'`) or By cross-correlation
  (largest shift searched, empty = half the range), **Range** the view (default), between A and B, the whole trace. The
  choices are kept for the session.
- **Preview**: the core's `alignEdge` / `alignXcorr` job is asked as the fields change (a key no longer wanted is
  cancelled): "Moves C4 by −10.008 µs; ρ = 0.998" (5 significant digits), for an edge also where the two edges are.
  While it runs: the busy note with the share, time left and **Cancel** (the status line's × too); a cancelled job says
  so with Run again.
- **Doubtful or failed**: ρ below 0.5 or the peak at the largest shift searched shows a warning and Apply becomes
  **Apply anyway** (Enter does not apply then); a failure (`reason`: no edge on the reference or the trace, the nearest
  edge past the listed ones, too short, unsorted, flat, no overlap) says why in words and Apply is off.
- **Apply** sets the trace's X offset to the job's `xOffset` (one undo entry "Align C4 to C3"; kept in workspaces and
  exports as every X offset); the dialog then shows "Moved C4 by …" and its offset, with **Add difference C3 − C4**,
  **Reset alignment** and **Done** (no second job is asked for the applied pair).
- **Reset alignment** sets the offset back to its clock part (`clockOffsetOf`; 0 without clock time) in one undo entry.
  It shows whenever the offset differs from the clock part, so it also removes a typed deskew (the way out, ux.md §1.5).

### Alignment and clock time (O4a)

Both use the trace's one X offset. An alignment adds to the clock part: Apply sets clock part + shift found; "Align by
clock time" off or on afterwards adds or takes away only the clock part of each dated dataset (`withClockAlign`), so
the shift found stays relative to where the clock puts the file; Reset alignment returns to the clock part alone. The
clock chip is unchanged (it speaks of the clock part only).

### The difference trace and following an offset

"Add difference A − B" (A the reference, B the aligned trace; from the dialog after Apply, the right-click menu for
the trace under the pointer and the active one, the palette) adds the formula `A - B` by the traces' labels
(`differenceFormula`: quoted when needed, label "C3 − C4", "(2)" when taken) in A's dataset and lane, with A's X
offset as its own and as `gridOffset`, so it lies on A's samples where A is drawn. **Following**: useFormulaTraces.ts
keeps each trace's transform (X offset, gain, offset); when one changes (an alignment, a typed deskew, Reset, undo,
redo), `followTargets` (alignPage.ts, loaded with `await import` so the formula reader stays out of the first load)
lists the formula traces that read it by label, or whose own X offset changed, and those that read them, in an order
where a formula comes after the formulas it reads; they are evaluated again one after the other (no undo entry: the
values follow the document). Errors show on the Calculator's error line.

### Formula functions with their own X

The Calculator's chips have a row "Over their own X" with `xcorr(, )`, `tfmag(, )`, `tfphase(, )`, `tfcoh(, )`, each
with a tooltip (EN and NB) that says what it gives and that it is the whole formula. Such a formula is evaluated on its
first signal's dataset and samples (`ownAxisFirstName`; that trace's X offset as `gridOffset`) and kept as a dataset of
its own (`store.axisDatasetId`; the trace remembers the base in `TraceConfig.formulaOn`); its unit defaults to dB for
`tfmag` and ° for `tfphase`. **Its own lane**: the plot has one X axis (layout.ts), so a lane with another X is not
possible without per-lane X axes; the result opens in the first free lane among the results of its kind (tfmag then
tfphase stack as Bode lanes), the traces over another X are hidden, X becomes log for `tf…` and linear for `xcorr`,
and the view is fitted, all one undo entry ("Add …"). The way back (ux.md §1.5): the note over the plot "tfmag(vin,
vout) is drawn over the frequency, so the traces over time are hidden." with **Show the time traces** (one undo
entry: the hidden traces shown, the own-X traces hidden, the X scale before) and ×, the same in the palette, undo, and
the traces' eye toggles and the Inspector's lane as for any trace. Editing such a formula keeps its kind (an ordinary
formula cannot become one with its own X in place, and back).

### The owner's captures

(Corrected in N4c below: C4 is C3 inverted, so this half period is not a skew.) WFMSS16 (C3) and WFMSS17 (C4), C4
aligned to C3 on the first rising edge in the view: −9.9775 µs. O2a's 10.0078 µs is
the median over 399 edge pairs; one edge carries the edges' jitter (each trace's period sd is about 15 ns): edges 1–15
give −9.977 … −10.044 µs, median −10.0063 µs. The check is the first edge within 0.05 µs and the median of edges 1–15
within 0.01 µs of −10.008 µs. (The cross-correlation of these periodic captures has a peak every 20 µs, so it suits a
window and a largest shift below half a period, or non-periodic signals.)

### Checks

- `npm test`: alignPage.test.ts (3 tests: `followTargets` order and closure, `differenceFormula` labels and values,
  the own-X helpers).
- `ui-align.mjs`, areas `align` (13 checks) and `alignnb` (4): the pair (ref 20 000 samples at 1 ns, late 50 000 at
  0.4 ns delayed 41.77 ns, 0.02 V noise) as two CSV files: edge −0.188, xcorr −0.015 samples (ρ 0.9989), "Moves late
  by −41.785 ns; ρ = 0.999"; Apply, the difference RMS 0.0263 V (< 0.035); +20 ns typed: 0.307 V, undo: 0.0263 V;
  Reset and undo; undo of the Apply and redo. tfmag of the RC filter: −4.085 dB at 50 kHz (−0.0011 dB from exact),
  −13.615 dB at 200 kHz (+0.0002); log X, time traces hidden, the note; Show the time traces. Two 10 M WAVs: busy
  ("Correlating …", a share), Cancel, Run again (shift 0). 390 px from the palette. The owner's captures above.
- `npm test` 692 pass; `npm run typecheck`, `npm run check:repo` pass; harness `npm run check` 254 PASS (8 SKIP); full
  `npm run ui` 565 PASS, 0 FAIL (580 checks, 1 051 s).
- `npm run perf`: B-JS 264.6 kB gzip (262.0 before; the dialog, the note, the words and alignPage.ts are lazy; the
  first load has useAlign.ts, useFormulaTraces.ts, ownAxis.ts and the two wait words). B-PHONE was OVER (p95 16.2–18.8
  ms) while another agent's checks ran on the machine; an interleaved A/B against fed9619 (agent-workflow.md, by
  stashing this step): A 18.5, B 18.5, A 18.4, B 18.3 ms, so the step costs nothing there. The align controls keep
  their identity while the view moves (only the clock fields are read).

### Left

- Lanes with an X axis of their own (an H(f) lane under the time lanes) need per-lane X domains in layout.ts, the
  scenes and the exports; until then an own-X result hides the time traces (with the way back above).
- The right-click menu's items are not driven by the harness (the Inspector and the palette are); `xcorr(…)` as a
  formula on the page is covered by the engine checks only (check-align.mjs).

## N4c: every edge pair, the slope pairing and one capture (2026-12-07)

Engine (`alignEdge.ts`) and a little page (AlignDialog.tsx); module maps: modules-engine.md (N4a line),
modules-page-dialogs.md (N4b line), modules-harness.md (`ui-align.mjs`).

- **Every edge in the range** (`all`, the dialog's default for the edge method; "The n-th edge" and "The first edge
  after cursor A" stay as choices). The first edges of the range (the n-th rule with n = 0, or `match: 'nearest'`)
  give a first shift s0; each edge of the moved trace, moved by s0, is paired with the nearest reference edge when
  they are within half the reference's median period (the moved trace's when the reference has one edge) and each is
  the other's nearest, so a missing edge on either side drops its pair only. The shift is the **median** of the pair
  differences (the mean of the two middle ones for an even count); `spread` = 1.4826 · MAD, `stdErr` = 1.2533 · spread
  / √n. A first shift beyond 0.55 of the period is refused (`reason: 'ambiguous'`, "Choose the n-th edge to say which"):
  an edge one period away would fit as well. Preview: "Moves C4 by … (median of 399 edge pairs, spread 13 ns)", then
  the median's standard error and both duty cycles. Sliced (pairing, the period and the two medians by
  `orderStatisticsSl`), bit for bit at steps 1, 7, 1000; progress 0.45 / 0.9 / 1 for the two scans and the rest.
- **Slope pairing** (`pairing`: same, opposite, auto). Opposite pairs the reference's rising edges with the moved
  trace's falling ones (or the reverse with Falling): inverted and differential signals. **The test** (`inverted`):
  for each listed reference edge, is the moved trace's nearest edge of the other direction? Inverted when it is for at
  least 75 % of them (at least 64 edges of each direction are listed for it even when the rule needs one). Edge times
  only, no resampling; a same-polarity copy delayed by about half a period of a 50 % square wave is the same picture
  and reads as inverted, rightly so. The dialog sends `auto` until the visitor picks a pairing for that trace pair; the
  radio shows the one used, with "chosen: the traces look inverted". Same-slope pairing on inverted traces gives the
  warning `halfPeriod` ("… moves it by about half a period. Choose the opposite slope.") and Apply anyway.
- **One capture** (`sameTimeAxis`, the job's `sameAxis`): the same stored axis (start and step within 10⁻⁶ and 10⁻⁹ of
  a step, the same length; or the same stored times) before any X offset. The dialog then says "C3 and C4 share one
  time axis (one capture): the scope aligned them, and the shift below is the remaining skew, which includes the
  source, the probes and the scope."
  **BL237 (2026-12-23):** two captures at one scope setting have the same axis too (the benchmark's
  t3-capture-a/b.csv), and nothing a dataset keeps tells two files of one capture from two files of two (a file's
  name and size are the same for both; no reader keeps a capture time for every format). So the job also answers
  `oneCapture` (`sameAxis` and both traces in one dataset), and only then the dialog says "one capture". For two
  datasets with the same axis it says "… have the same time axis but are two datasets, and the files do not say
  whether one capture made them. If one did, … the remaining skew …. If two did, it also holds the time between
  their triggers." That is also what the owner's C3 and C4 get, which are two files of one capture.

### The owner's captures, again

WFMSS16 (C3) and WFMSS17 (C4) are channels 3 and 4 of one RTB2004 acquisition (the same axis: 10 M samples at
1.25 GSa/s), the differential output of a DAC the owner designed, so **C4 is C3 inverted**: its rising edges fall about
half a period after C3's rising edges because of the inversion, not because of a 10 µs skew. N4b's −10.008 µs (and
O2a's "C4 lags by 10.0078 µs") is the same-slope pairing of an inverted pair and would move C4 by half a period; it is
kept in the harness only as the warned case. The dialog now pre-selects the opposite slope and says it is one capture.
The **remaining skew** over the view (the whole 8 ms capture), skew = C4's edge − C3's edge = −shift:

| Pairing | Pairs | Median skew | Spread (1.4826 · MAD) | Standard error of the median |
|---|---|---|---|---|
| C4 falling − C3 rising | 400 | +17.17 ns | 13.47 ns | 0.84 ns |
| C4 rising − C3 falling | 399 | +6.26 ns | 13.20 ns | 0.83 ns |

Duty cycle C3 49.998 %, C4 50.049 %, period 20.00003 µs. The two skews differ by 10.9 ns; the duty cycles account for
about 9.4 ns of it (C4's high time is 0.047 % of a period longer than C3's low time), so the edges' mid-points are about
11.7 ns apart (C4 later), under 0.1 % of the period. The first edge pair alone says −4.06 ns (each edge jitters by
about 13 ns). This skew is the sum of the DAC's own output skew, the probes and cables, and the scope's
channel-to-channel skew; the data cannot separate them (no claim about the scope's specified skew is made here).

### Checks

- `npm test`: alignAll.test.ts (6 tests): square waves from explicit edge times with jitter sd 0.7 sample and 1 000
  periods of 200 samples: same slope delayed 37.3 samples, the median −37.317 (built pairs' median −37.334, so within
  0.02 of the built pairs and 0.1 of the true delay), spread 0.92, standard error 0.036, while single edges miss by up
  to 2.6 samples; a missing pulse on either trace gives 999 pairs and the same shift; a delay of 0.7 period is
  `ambiguous` and the n-th edge answers −140; an inverted copy skewed 3.2 samples pairs opposite on auto (−3.149 rising,
  −3.229 falling, within 0.1; the n-th edge rule on auto too), the same slope gives −103.2 (half a period + the skew);
  a plain copy stays same; one capture through the job (`sameAxis`, false for another start or step); the request
  check keeps `all` and `pairing`; sliced = one step bit for bit. 703 pass; `npm run typecheck`, `npm run check:repo`
  pass; harness `npm run check` 261 PASS (8 SKIP).
- `ui-align.mjs` (`UI_ONLY=align,alignnb`, port 3046): 17 PASS, 0 FAIL. The owner's check now asserts the opposite
  slope pre-selected, the one-capture note, both skews under 0.2 % of the period with 395–400 pairs, the first edge
  alone within 0.05 µs of the median, and the same slope at −10.008 µs ± 0.01 µs (−10.00780 µs, 399 pairs) with the
  `halfPeriod` warning. The pair fixture's edge preview is now the median over all its pairs (−0.025 sample, was
  −0.188 for one edge).
