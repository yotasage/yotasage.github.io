# Notes from step L8c (noise, direction and limits)

## The Runs overlay fixed

L8b drew each run's INL on the run's own line (`resultsSeries(run.table)`): a partial run (A's run 3, codes 24–63)
got its own end-point line over its subset of codes and sat 0.03–0.04 LSB off the pooled INL, while the run
differences are at most 0.92 mV (0.0095 LSB). The source was the chart, not the engine.

**Rule** (`runInl` in `lib/inl/chart/compare.ts`, D9 "normalised per run", said in the chart's caption): the run's
levels v are fitted onto the pooled levels P shown by least squares on the codes they share, v ≈ a + b·P (with fewer
than 3 shared codes the mean offset alone), z = (v − a)/b, and INL_run(c) = INL_pooled(c) + (z_c − P_c)/LSB. A full
run keeps its own shape; a partial run compares. The difference view and the map keep the raw run − pooled, so a
change of offset or gain still shows there.

- Unit tests: a partial run 0.8 mV low with 0.3 % less gain lies on the pooled INL within 1e-4 LSB (`runInl`); in
  the core with the normalised combination the overlay is within 0.06 LSB, the bend the core's one-pass normalisation
  leaves in the pool (BL270), where the run's own end-point line was 0.28 LSB off at code 12.
- Owner's A: the overlay's largest |run INL − pooled INL| is 0.00432 LSB at code 31; the map's largest |run − pooled|
  0.00649 LSB (ratio 0.666: the map keeps the offset and gain the overlay removes, just under the brief's 1/1.5, so the
  check is × 0.25 to × 1.5); half the core's largest run difference 0.00476 LSB (ratio 0.91, within × 1.5). A's
  pooled INL unchanged: −0.1063 LSB at 32, DNL −0.2071 at 31→32.

## Built

- `lib/inl/noise.ts`: `noisePoints` (per visit σ; per code the readings-weighted median of its visits' σ, so the fast
  run's short visits caught in the settling do not move it: the example's A had a = 4.9 mV, b < 0 with a pooled RMS),
  `noiseFit` (σ = a + b·|V| by least squares on the per-code σ), `checkLimits` (the whole 95 % interval inside).
- `lib/inl/chart/noise.ts` (the Noise chart; visits far above the per-code σ pinned to the top as triangles),
  `compare.ts`: kinds `noise`, `updown`, `updownData`, limit lines (`limitOf`, `LIMIT_DASH` in results.ts on the INL,
  DNL and histogram charts and the INL comparison charts).
- Page: `components/Inl/compareMore.ts`, CompareBox and ResultCharts (tabs Noise and Up/down), the limits in the
  Inspector's Linearity section (`StageEdit.limits`, undoable, display only), the Limits column and TSV column in
  Codes, a limits tile; words in `lib/ui/i18n/inlNoise.ts` (registered in `lib/ui/i18nRegister/inl.ts`).
- `?inlFixture=flags` opens the core's `flags` fixture (one run up, one down) for the harness.

## Harness

`npm run ui` area `noise` (`ui-noise.mjs`): example and owner — Noise per log and for the pair, hover reads σ;
owner A σ = −7.0 µV + 81.0 ppm·|V| (± 0.8 ppm, R² 0.99), B 0.13 µV + 77.0 ppm (test-files.md: about 80 ppm); the
example 79.1 and 80.9 ppm. Up/down: every counted run goes down (example 3, owner 2), the pair's note says P against
N is not a direction; the synth with one run up and one down draws up, down and up − down (0.0003 LSB at most: the
synth has no hysteresis). DNL limit ±0.15 LSB: A fails at code 32 alone (tile, 63 of 64 pass in the Codes TSV), the
DNL chart's range holds ±0.15, undo removes it. 390×844: no sideways overflow.

## What L9 needs

- Exports: the Noise chart is `compareList` with `kind: 'noise'` and `noise`; the limits are `Guides.inlLimit` /
  `dnlLimit`; the per-code pass/fail is `checkLimits(table, limits)` (the Codes TSV already writes it).
- Leftovers: BL270 (iterate the core's normalised fit), BL271 (up − down bars, keep the offset between directions),
  BL272 (noise of the differential and common mode, 1/f per code), BL273 (limits per range, % FS or a curve).
