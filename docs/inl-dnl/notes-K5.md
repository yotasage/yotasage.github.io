# Step K5: linearity and the ideal line (BL270, BL245, BL299, BL400, BL258; engine halves)

Done 2026-12-18 on `inl-dnl-3`. Module lines: [modules-linearity.md](modules-linearity.md) (split out of modules.md,
which had reached 40 kB), and the protocol, core and session lines of [modules.md](modules.md) and
[modules-export.md](modules-export.md).

## What changed

- **BL270 (done).** `lib/inl/linearityNorm.ts` alternates the runs' fits (v ≈ a + b·pool, ≥ 3 shared codes) with the
  pool of z = (v − a)/b until no level moves more than 1e-13 × the largest |level| (at most 200 passes; a note if it
  does not settle). Each pass puts the pool back in the raw pool's frame (its line onto P0 taken into every fitted
  run's a, b), so the levels keep the raw pool's overall offset and gain and only the bend goes. Both combinations use
  it: the normalised one for its levels, the pooled one (the default) for the shape terms and the drift term of D23.
  The pooled levels, LSB, DNL and INL values do not move; their bars do. On the synth of L8c (a partial run 0.8 mV
  off, 0.3 % less gain) the normalised pool's bend falls from **0.077 LSB to 9·10⁻⁶ LSB** (test
  `linearityNorm.test.ts`, bar < 0.005; it fails on the code before K5). Passes: A0/B0 18–23 (the one-pass pool was
  off by up to 88 µV), A8/B8 3–5 (35–71 ms a log, a yield per pass). `ref.py` has the same method (`normalise`, per
  visit sums, not the engine's per-run sums).
- **BL245 (done).** N on P's codes carries N's ideal line through the level relation (`fullscale.ts idealOnCodes`; K the
  median of N's code − s·P's code, as for the differential), so it has offset, gain and % FS. The pooled-separately
  differential has per-run results: `PairLinearity.pooledRuns`, each P run against the N run holding most of its paired
  visits.
- **BL299 (engine).** N's own typed values: `PairLinearitySettings.nTyped`; in the core a log's own
  `LogSettings.typed` (protocol-checked; P side → `typed`, N side → `nTyped`, in the stage keys). `guessFullScale`
  takes 2ⁿ − 1 as divisor when 2ⁿ × LSB is not within 0.5 % of a round value but (2ⁿ − 1) × LSB is within 0.25 %
  (`reason.divisorFrom`; from 9 bits the two are within 0.5 % and 2ⁿ stays unless typed), and anchors a bipolar DAC
  (no end within 1 % FS of 0 V, levels on both sides) at its mid-scale code 2ⁿ⁻¹ (code 0 for negative codes) when that
  level is within 1 % FS of 0 V (`reason.anchor: 'mid'`). The owner's logs keep 2ⁿ and the end anchor.
- **BL400 (engine).** The core already honours `linearity.assume: false` (no line for the sides, N on P's codes or the
  differential; % FS from the measured span); now tested through the core (`coreK5.test.ts`).
- **BL258 (engine).** `PairLinearity.diffIdealSuggested`: the differential's line from the sides' (typed or assumed),
  computed whatever is typed for the differential, also beside a whole typed `diffIdeal`.
- **Sessions:** `fullscale.ts IdealDraftMore` (`none`, `n`), read by `export/session.ts` only when present; a file
  without them reads to the same draft (test).

## The owner's logs before and after (core, terminal line; max at code 32 unless named)

| log | combination | LSB (mV) | max \|DNL\| (LSB) ± 95 % | max \|INL\| (LSB) ± 95 % |
|---|---|---|---|---|
| A0 | pooled | 96.1762 = | −0.2071 = (±0.0662 → ±0.0657) | −0.1063 = (±0.0068 → ±0.0097) |
| B0 | pooled | 96.1895 = | −0.2043 = (±0.0582 → ±0.0580) | −0.1078 = (±0.0124 → ±0.0089) |
| A0 − B0 | pooled | 192.3657 = | −0.2057 = (±0.0623 → ±0.0619) | +0.1043 @31 = (±0.0155 → ±0.0094) |
| A0 | normalised | 96.1761 → 96.1750 | −0.2072 = (±0.0662 → ±0.0657) | −0.1047 @32 ±0.0086 → +0.1036 @31 ±0.0188 |
| B0 | normalised | 96.1913 → 96.1908 | −0.2043 = | −0.1090 ±0.0178 → −0.1095 ±0.0145 |
| A0 − B0 | normalised | 192.3675 → 192.3658 | −0.2058 = | +0.1057 ±0.0232 → +0.1065 ±0.0169 @31 |
| A3, B3, A3 − B3 | pooled | 96.2386, 96.2600, 192.4994 = | −0.1791, −0.1758, −0.1774 = | −0.0907, −0.0894, +0.0890 = |
| A3, B3, A3 − B3 | normalised | 96.2386, 96.2601, 192.4994 → 192.4993 | = | = |
| A8, B8, A8 − B8 | pooled | 96.3184, 96.3377, 192.6563 = | −0.1721, −0.1688, −0.1704 = | −0.0871, −0.0861, +0.0856 = |
| A8, B8, A8 − B8 | normalised | 96.3185 → 96.3184, 96.3376 → 96.3377, 192.6562 = | = | = |

Why: the default (pooled) values cannot move (its levels are the raw visits' means); its bars move because the shape
terms are measured after each run's own line, and that line is now fitted to a pool the partial run no longer bends:
A0's run 3 (codes 24–63) had pulled the one-pass pool by up to 88 µV, which hid part of the run-to-run difference in
the pool (A's INL bar grows) or put a false one into it (B's and the differential's shrink). The normalised values move
by at most 0.0011 mV in the LSB and 0.002 LSB in INL, inside their bars; A0's largest |INL| changes code because codes
31 and 32 are 0.001 LSB apart. A3 and A8 have thousands of full runs, so the bend was already below 0.1 µV.
N on P's codes now has ideal errors (A0 pooled: gain −0.9462 LSB, offset +0.0007 LSB at P's code 0, which is N's code
63 at 0 V).

## Goldens changed on purpose

All from the owner-like synth's error bars (it has a partial run), for the reason above, recorded on HEAD + K5 alone:
`lib/inl/plot/golden-charts.json` (`inl-owner-all`, `dnl-owner-carries`, `bits-error`, `compare-pair-over`,
`compare-pair-side`, `compare-pair-narrow`: bars up to 0.2 px, one axis range 1 px), `lib/inl/export/inputs-svg.json`
and `inputs-svg-e2b.json` (the INL, DNL, Runs and bit-weight figures of the session fixture),
`lib/inl/export/look-golden.json`, and `look.test.ts`'s `E4D_MOVED` gains `compare-pair-side` (its legend now touches
the right panel's bars, so E4d moves it to a free corner).

## Checks

- `npm run check -- --dir "…\MEAS"` (HEAD + K5 alone): ref.py against the engine within 1.3·10⁻¹¹–6.9·10⁻¹⁰ on
  every case without the Student t factors (check-linearity now prints that figure too), the 10 known t-factor
  differences of 3–4·10⁻⁹ (scipy 1.11.3) the only failures there. Coverage 95.2–98.0 % (bar 90–98). Goldens, check-py and
  check-tex: see the commit.
- `npm run typecheck` passes; the full unit tests on Node 22: every INL & DNL test passes but `levels.test.ts`'s 16-bit
  timing; the other failures are timing budgets and load-dependent tests of the plotter and the serial monitor, whose
  files K5 does not touch. `npm run check:repo` passes.
- Not run: `npm run a3` (the measurement above runs the same core on A3 and A8 with the default settings: the pooled
  values its cases check are identical), `npm run ui` (no page file changed).

## What K10 needs (page halves)

- **BL299:** N's own fields (bits, full scale, zero, divisor) in the Linearity section of a pair, sent as the N log's
  `logs[id].typed` (or `linearity.nTyped`), kept in the draft as `IdealDraftMore.n`; words for `reason.anchor: 'mid'`
  (`inl.fs.anchor.mid`: "code {c} at the middle of the codes, {v}, set at 0 V") and for `reason.divisorFrom: 'span'`
  ("2ⁿ − 1 fits the span better"), EN and NB. Until then a bipolar DAC's hint shows the raw key.
- **BL400:** a choice "No ideal line" (`IdealDraftMore.none` → `linearity.assume: false`), undoable, with the tiles and
  the Codes column leaving the ideal line out and % FS saying "of the measured span".
- **BL258:** a "Use the sides' line" button by the P − N fields that fills them from `diffIdealSuggested`, shown also
  when a P − N value is typed and differs.
- **BL245:** the Runs overlay of the pooled-separately differential from `pooledRuns`, and N on P's codes' ideal
  columns where the Codes table shows it.
