# Step K7: noise, Allan, polynomial (BL285, BL286, BL287, BL271, BL272; engine halves)

Done 2026-12-19 on `inl-dnl-3` (d934cbdf). Module lines: [modules.md](modules.md) (arch.ts, noise.ts),
[modules-pairs.md](modules-pairs.md) (pairAllan.ts), [modules-harness.md](modules-harness.md) (check-k7.mjs). The rows
are narrowed to their page parts (backlog/inl-dnl.md, done-inl.md).

## What the engine computes now

- **BL286** `AllanCurve.ci` on every curve (logs and the differential): `alpha` per m (noise type α of S(f) ∝ f^α by
  the lag-1 autocorrelation of the m-averages, Riley and Greenhall 2004; m with under 32 averages take the last
  identified α), `edf` (NIST SP 1065 Table 5, N = terms + 2m), `lo`/`hi` (95 %, χ² quantiles by `chi2.ts`), `beyond`
  (readings past the steps stage's clipping, two rounds of median ± 5·1.4826·MAD on the series), `clipped`. The clip is
  an option (`allanOf(view, spec, { clip: true })`), off by default, so every curve is L13a's to the bit. With the clip
  on, a left-out reading is a gap: Allan terms and batches touching it are skipped.
- **BL285** `ArchResult.diffAllan` for a pair (coreTicks `pairLinearityTicks`, a tick per series): P − N of the paired
  readings (made again by pairs.ts' rule; count + clipped equal the pairs stage's), the longest stretch where both
  sides' indices go up by one, cut to 32 768. `allan` stays null for a pair, so hints and charts are unchanged.
- **BL287** `PolyResult.chosen` (`polyChoice.ts`): weights 1/inlU² (u = 0 left out), degrees 1–5, order by backward
  F-test (F(1, ν) 95 % = t975(ν)²) or AICc, `endpoints` makes it (x² − 1)·q(x). Owner A0/B0/A − B: order 3 with either
  rule; reduced χ² 180–220 (the mid-scale carry is no polynomial: the bars are far smaller than the departure).
- **BL271** `upDown(lin, dir, { keepOffset })` (`updown.ts`): per direction mean/SD/SE, up − down with Welch u, df,
  k; `offset` between directions (V, u, k). With `keepOffset` each run keeps (o_r − ō)/LSB, o_r its offset at the
  pooled centre. Without it the means equal `updownData`'s.
- **BL272** `NoisePoints.ratio`/`codeRatio` (the batch-means ratio, 1 for white noise; A0 median 1.28 over 64 codes,
  B0 1.27, up to 4.57) and `pairNoise(pair)` (`diff`, `cm` against the differential's level, `cmValue`, fits). A0 − B0:
  differential 135.0 µV + 55.0 ppm, common mode 205.6 µV + 5.8 ppm of the differential's level.

## Checks

- `lib/inl/k7.test.ts` (7 tests; fail before: the modules did not exist): χ² quantiles to 1e-10; white noise slope
  −0.5 ± 0.02, α 0, Monte Carlo edf within 20 % of SP 1065's at m 1, 6, 23, 91 of 1024 readings, bounds cover 92–98 % (400
  seeds); random walk α −2, differenced white α 2; clipping (3 outliers found, clipped curve within 5 % of the clean);
  a cubic bend found as order 3 in ≥ 48/60 (F-test) and ≥ 42/60 (AICc) draws, never lower, the end constraint exact;
  a 0.6 LSB offset between directions found only with `keepOffset`, inside its bar; the pair's readings and noise.
- `npm run check -- --only k7` (check-k7.mjs, ref_k7.py; numpy 1.26.0, scipy 1.11.3): 36 χ² quantiles, 28 Allan
  curves (synth white + outliers, random walk, A0/B0 series, A0 − B0 paired series; clip off and on), 16 polynomial
  choices, 2 up/down cases: closed forms 6.3·10⁻¹⁰, quantiles 7·10⁻¹² (bars 1e-9, 1e-6). Noise types identical.
- Full `npm run check` (A0/B0): the 10 known t-factor differences (scipy 1.11.3), B-SETTING 128.9 ms under load, and
  the chart golden `bits-error`, whose hash moved with the coordinator's 99b248a2 (chart/arch.ts bars) while K9 edits
  `golden-charts.json`: not from K7 (no bit-weight or chart code changed). Everything else passes.
- `npm run a3`: A3/B3 and A8/B8 pass with notes-A8.md's numbers. A8/B8 linearity stage 11.3 s, its longest step 95 ms
  (≤ 140; K6c 99.5). A3's longest step is 751 ms with K7 and 597 ms with HEAD's coreTicks (load varied: 42 s against
  30 s in all); A3's visits are 5 readings, under the Allan series' 16, so K7 adds no work there (BL248's stages).
- Typecheck, and the unit tests k7, arch, noise, chart/arch, k11, worker/core, pairs on Node 22 (54 pass).

## What the page step needs (BL285, BL286, BL287, BL271, BL272)

- **Settings** (protocol `InlSettingsV1` and the linearity key): `allanClip: boolean` (default false) passed as
  `allanOf(…, { clip })` in coreTicks `linearityTicks` and `pairAllanOf(…, { clip })` in `pairLinearityTicks`;
  `polyChoice` settings `{ select: 'ftest' | 'aic', endpoints: boolean }` (now defaults inside `polyInl`).
- **Averaging chart** (chart/allanMore.ts, chart/arch.ts): a band or bars from `ci.lo`/`ci.hi`; the readout gives
  α as a word and the edf; a note with `ci.beyond`. For a pair, read `arch.diffAllan` where `arch.allan` is null;
  `curve.run` is P's run, `curve.visit` the paired visit's index, `n` of `stretch` the readings used.
- **INL chart / Inspector**: `poly.chosen` (coef in powers of x = (code − centre)/half, `degree`, `reducedChi2`,
  `explained`, `degrees[]` with `chi2`, `f`, `fCrit`, `aicc`).
- **Up/down chart** (compareData.ts `updownData`): bars `diffK·diffU` on up − down from `upDown`; a "Keep the offset
  between directions" switch; the offset with its bar in the note.
- **Noise tab** (pair): `pairNoise(pair)` points and fits for P − N and (P + N)/2 against the differential's level;
  a log's and the pair's `codeRatio` as the 1/f part per code.
- **Words** (English / Norwegian): "95 % bounds" / "95 % grenser"; "Noise type" / "Støytype"; α 0 "white" / "hvit",
  −1 "flicker (1/f)" / "flimmer (1/f)", −2 "random walk" / "tilfeldig vandring", 1 "flicker phase" / "flimmerfase",
  2 "white phase" / "hvit fase"; "{n} readings beyond the clipping" / "{n} målinger utenfor klippingen"; "Leave out
  readings beyond the clipping" / "Utelat målinger utenfor klippingen"; "Weighted polynomial, order {d} (F-test)" /
  "Vektet polynom, orden {d} (F-test)"; "AICc" / "AICc"; "Zero at the end codes" / "Null i endekodene"; "Reduced χ²"
  / "Redusert χ²"; "Keep the offset between directions" / "Behold forskyvningen mellom retningene"; "Offset between
  directions {v} ± {u}" / "Forskyvning mellom retningene {v} ± {u}"; "Common mode" / "Fellesmodus"; "Batch-means
  ratio (1 = white noise)" / "Forhold for gruppegjennomsnitt (1 = hvit støy)".

## Sources not in references.bib

NIST SP 1065 (W. J. Riley, *Handbook of Frequency Stability Analysis*, 2008; Table 5, the EDF formulas) and W. J. Riley
and C. A. Greenhall, "Power law noise identification using the lag 1 autocorrelation" (PTTI 2004). Add them before the
theory or the page cites them.
