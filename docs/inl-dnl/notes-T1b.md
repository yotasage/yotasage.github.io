# INL & DNL analyser: notes of step T1b (phase 9, the data of ranks 11–20)

Scope and "done when": [milestones-6.md](milestones-6.md) T1b; the figures: [notes-T0.md](notes-T0.md) §2; module
lines in [modules.md](modules.md) "lib/inl/theory/", [modules-adc.md](modules-adc.md), [modules-charts.md](modules-charts.md).

## What was built

- `linesFig.ts`: `dacAdcFig`, `nonMonoFig`. `poolFig.ts`: `blocksFig`, `normaliseFig`, `topBitFig`. `adcFig.ts`:
  `sineFig`, `steppedFig` (with `normCdf`). `noiseFig.ts`: `resolutionFig`. New `fullscaleFig.ts`: `bit0Fig`,
  `lsbDefFig`. All memoised, no slider. `figures.ts`: `mod` per figure (`FigModule`); every module exports `<id>Fig`
  (tested), so T4/T5 can load a figure's module as a lazy chunk of its own.
- Tests (31 in lib/inl/theory, Node 26.12.1 and 22.24.0): `dacAdc` against adc/synth.ts `quantise`; `nonMono` against
  `linearityTruth` and `linearityTable` (DNL[5] = −1.40, `non-monotonic` at 5; the falling side `monotonic-inverting`,
  LSB −1); `blocks` against the steps stage's `visitMeasurer` SE; `normalise` against chart/compareData.ts `runInl`;
  `topBit` against `fitBitWeights` on each run (the change of every bit to 1e-9); `resolution` against arch.ts
  `resolution`; `sine` against `sineLevels`, `analyseHistogram` (sine) and `idealCounts`; `stepped` against
  `stepGroups` + `steppedLevels`; `bit0` against `guessFullScale` (Q₀ 97.8 mV, 6.26 → 6.25 V); `lsbDef` by definition.
  One hash per figure (`HASHES`, now 22 entries); a new guard: no label key is also an axis or title key.
- check-theoryfig.mjs: `sine` through `ref.py adc` (levels, sine, terminal DNL, ideal counts), 4.8e-16 worst.
- Seeds chosen: blocks 103 (ratios 1.0 and 1.6, the only seed of 1–400 with walk 0.9 µV), topBit 1 (top bit +0.85).

## Engine split (results unchanged; every engine test passes)

| New file | Moved from (which re-exports) | What |
|---|---|---|
| lib/inl/synthBase.ts | synth.ts | `rng`, `normal`, `dacLevels`, `linearityTruth` |
| lib/inl/allanCore.ts | arch.ts | `allanGrid`, `allanCurve`, `NOISE_FREE_FACTOR` |
| lib/inl/adc/density.ts | adc/histogram.ts, chart/adc.ts | `Z99`, `rampLevels`, `sineLevels`, `idealCounts` |
| lib/inl/adc/error.ts | adc/transitions.ts | `AdcError` |
| lib/inl/adc/synthCore.ts | adc/synth.ts (`export *`) | all but `adcFixtureParts` |

The figure modules import only these (and robust.ts, fullscale.ts, plotter/ticks.ts). `idealCounts` now takes
`Pick<AdcHistogram, 'input' | 'sine' | 'hIdeal' | 'total'>`.

## Import sizes (gzip, minified)

Each module bundled with next's webpack 5 and terser (a scratch script; nothing installed): "shaken" keeps only
what it uses; "engine reached whole" is each engine module it reaches, kept whole.

| Module | Before: shaken / engine reached whole | After: shaken / engine reached whole |
|---|---|---|
| linesFig | 6.2 / synth 5.1 | 7.2 (+2 figures) / synthBase 0.8 |
| poolFig | 6.8 / synth 5.1, robust 1.1 | 9.2 (+3) / synthBase 0.8, robust 1.1 |
| bitsFig | 4.9 / synth 5.1 | 4.9 / synthBase 0.8 |
| noiseFig | 5.6 / arch 3.5, hints 1.3, noise 1.0, synth 5.1 | 6.1 (+1) / allanCore 0.5, synthBase 0.8 |
| adcFig | 5.5 / histogram 2.0, transitions 1.5, gain 0.4, fullscale 1.7, adc/synth 1.1, synth 5.1 | 8.0 (+2) / density 0.8, error 0.1, synthCore 0.9, synthBase 0.8 |
| fullscaleFig | – | 5.8 / fullscale 1.7, synthBase 0.8 |

Engine reached by all figures: 18.7 kB before (standalone gzip each), 5.9 kB after. Each shaken bundle includes
frame.ts and plotter/ticks.ts (5.4 kB as a whole, shared). Webpack tree-shakes these alike; if the part `theory`
(122.2 kB at T3) grew because Turbopack keeps whole modules, T4 should see up to ~13 kB come back.

## For T4 and T5

- Call `<id>Fig()` from the module `FIG_BY_ID.get(id).mod`. Keys per figure are in `fig.keys` (axis words, titles
  `titleA`/`titleB`, labels); `run` (normalise) and nothing else uses item `vals` (`r`).
- Labels were placed by reckoning with EN lengths of at most (characters, size 10 unless said): dacAdc `vk` 15 and
  `vk2` 19, `trans` 22, `trans2` 28 (size 11); nonMono `dnlBack` 18, `notMono` 33, `mono` 31, `inverting` 32 (size
  11); blocks names 20, ratios 29; normalise `maxA`/`maxB` 31; topBit `jump` 28, `lineLeg` 18, `top` 33, `others` 31,
  `restLeg` 12, `fitLeg` 14; sine `flat` 20, `ends` 34, `ideal` 24; stepped `share` 17, `noise` 16, `tk` 15, `tTrue`
  13 (right of T[k] ~129 units are free); resolution `sigma` 9, `band` 13, `band2` 12, `span` 23,
  `eff` 35, `nf` 40; bit0 `q0` 40, `fs` 31, `even` 23, `others` 21; lsbDef `rule*` 27, `last*` 26, `qA`/`qB` 12, `gap`
  5. Longer NB words may need moving: look at the shots, then move the item (hash rewritten, said in the notes).
- Time: the ten figures' data on first use 14–18 ms (Node 26 and 22, in `npm test`); `sine` (10⁵ samples) and
  `topBit` are the largest shares.

## Left for later

- None of the ten has words yet (T4/T5 write `inl.th.fig.<id>.*` in EN and NB, from `fig.keys`).
