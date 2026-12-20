# Step K20b: the drift model's figure (BL475)

Done 2026-12-20 on `inl-dnl-3` by one agent beside the docs merge: fd7a1d23 (code, tests, harness), then these notes.
No plotter, studio or other agent's file changed.

## What the visitor gets

- **Figure 11** in the Theory tab, topic 3 (Runs and drift), right after runs.p3's equation
  V(k, t) = L[k] + o(t) + g(t)(k − k₀); runs.p3 now ends with a link to it ("… at the middle of the measurement
  (Figure 11)."). The theory has 21 figures; topBit and every figure after it is numbered one higher (topBit 12 … lsbDef
  21), all through `figNumbers`, so no word changed but howto.md's "twenty" and "Figure 16" (now 17).
- The figure: a made-up 4-bit DAC (16 codes of 1 mV, small bit errors) measured in four runs (up, down, up, down; 160 s
  a visit, 25 readings of 60 µV noise, a run-to-run term of 6 µV per visit) over 2.9 hours while its offset drifts
  (o = 120 µV/h − 30 µV/h²) and its gain drifts (g = 8 µV per code per hour). The analyser's own engine fits it:
  `linearityOfRecords` (pooled), then `analyseDrift` with its default settings (degrees chosen by PRESS: 2 and 1, as the
  log was made). Panel A "Offset o(t)": o(t) in µV with its 95 % band (1.96 u, as the Drift model chart), and all 64
  visits less their code's L and the gain term, coloured by run. Panel B "Gain g(t)": g(t) in µV per code with its band,
  and the visits of the 4 lowest and 4 highest codes less L and the offset, divided by k − k₀. Run bars along the top of
  both (named "Run n up/down" in A), the middle of the span (1.47 h) dashed in both with "L taken here" in A. The caption
  gives the degrees, the top code's gain shift (up to 89 µV) and the run-to-run spread per code (RMS) falling from
  52.5 µV pooled to 13.6 µV, close to the visits' own noise (13.4 µV). Light, Dark and High Contrast; panels stacked on a
  phone; prints in the light look (page 9 of out/theory-print.pdf, 18 pages now).
- The numbers restate what the engine computes on the made-up log; nothing new is cited.

## Checks

- Unit tests: new `lib/inl/theory/driftFig.test.ts` (2 tests: the figure's curves, bands and coefficients are
  `analyseDrift`'s on the same visits; `driftAt` equals the engine's curve and is 0 at tRef; the visits scatter about o(t)
  by the visits' noise; panel B holds the outer codes only; o and g within 4 u of the truth (both 0 at tRef), every L
  within 4 u of the DAC's level plus the drift at tRef, the spread falling over 3× to under 1.5× the noise, no notes).
  figures.test.ts at 21 figures (drift: rank 21, number 11, module `driftFig`) with its hash
  `1f9b6e21…070edb`, the same on Node 22 and 26; figHeads.test.ts and words.test.ts with part 3 of the words. The theory's
  tests: 12 of 12 on Node 22. Full suite on Node 22: 2313 tests, 2307 pass, 3 skipped, 3 fail; the 3 failures are timing tests under the
  load of other agents (levels.test.ts' 16-bit count 2.36 s, plotter exportRun and sliced 10M-sample slices); rerun
  alone, levels and exportRun pass, plotter sliced.test.ts still misses its 10 ms under load. None touches K20b's files.
- `npm run typecheck`: both configs clean. `npm run check:repo`: all pass but the known raw colour in
  InlExportTab.module.css.
- `node check-theoryfig.mjs`: all checks pass; drift's data 19 ms on first use; the figure check (figCheck.ts) clean;
  new: the figure's fit through `ref.py drift` (numpy, dummy columns for the codes) at the chosen degrees, worst
  relative difference 3.9e-11 over coefficients, covariance, L(code), τ and PRESS (floored at 1e-6 of each part's
  largest value, as check-drift.mjs: the o–g covariance is 0 by the span's symmetry, 1e-28 on both sides).
- `npm run ui -- --area theory,theoryfig,bjs`: 101 PASS, 0 FAIL. **B-JS 110.2 kB** (unchanged; the figure is in its own
  lazy chunk). The part `theory` 117.9 kB gzip (was 116.8: the words of part 3; ≤ 138.8). The figures' 8 lazy chunks
  49.1 kB, drift's 18.2 kB (the drift engine and the pooled path). Every figure numbered 1…21 in EN and NB at 1440 and
  390; drift's first render 14.8 ms at 1440 and 22.9 ms at 390 (D72: under 30 ms; the engine's cold JIT is most of it);
  contrast: Light's worst mark is drift's run-4 bar at 3.36:1 (≥ 3); print: 21 of 21 drawn by beforeprint, Print and
  Ctrl+P; the PDF has 18 A4 pages.
- Looked at: the figure at 1000 px in Light, Dark and High Contrast, at 390 px in Norwegian (Light) and English (Dark),
  and page 9 of out/theory-print.pdf. Its first render on a fresh page reached 28 ms once (≤ 30): if area theoryfig
  ever fails on it under load, fix the degrees in driftFig.ts to (2, 1) (about 2 ms instead of 7) and say so in the
  caption's words.

## For the coordinator to merge

Module maps (`modules-page-theory.md`, "The theory's figures"):
- Theory.tsx (K20b, BL475): `{ fig: 'drift' }` after runs.p3's equation (topic 3).
- New [theoryFig/FigDrift.tsx](../../components/Inl/theoryFig/FigDrift.tsx) (K20b): `FigDrift` (static, `driftFig()`),
  the lazy group `driftFig` of its own.
- figViews.ts (K20b): `drift` in `FIG_DRAWN`; `FIG_GROUPS.driftFig` → FigDrift; seven groups, 21 figures drawn.
- Words: [lib/ui/i18n/inlTheoryFig3.ts](../../lib/ui/i18n/inlTheoryFig3.ts) (K20b; EN and NB: `inl.th.fig.drift.cap`,
  `altA`, `altB`, `titleA`, `titleB`, `time`, `oAxis`, `gAxis`, `runUp`, `runDown`, `tRef`), registered by
  lib/ui/i18nRegister/inlTheory.ts and listed in lib/ui/translations.ts; runs.p3 in inlTheory.ts ends with `{fig:drift}`.

Module map of the engine (`modules.md`, lib/inl/theory/):
- New [driftFig.ts](../../lib/inl/theory/driftFig.ts) (K20b, BL475): `DRIFT_SPEC` (the made-up log and its true drift),
  `driftInput()` (64 `DriftRecord`s, `RunMeta`s, run spans), `driftResult()` (`linearityOfRecords` then `analyseDrift`,
  runs 'all', default settings; memoised), `driftAt(d, tMs)` (o and g from a result's coefficients), `driftFig()` (panels
  `a` o(t) and `b` g(t) in µV with `zeroAt`, 95 % bands, visits by run, run bars, the tRef guide and "L taken here";
  series `tH o oBand g gBand visitH visitO visitG L coef`). Test `driftFig.test.ts`.
- figures.ts (K20b): `FigModule` adds `driftFig`; `F(…, mod)` takes a module other than its topic's; `drift` (rank 21,
  number 11, after `runs.p3+eq`, 2 panels, page and data `K20b`); 21 figures. figHeads.ts: `drift`.

Harness map (`modules-harness*.md`): check-theoryfig.mjs (K20b): `THEORY_FIG_FILES` adds theory/driftFig.ts and
inlTheoryFig3.ts, `DRAWN_FIGS` adds `drift` (21), `writeFigRef` reads part 3 of the words and writes `figs.drift`, and
`checkTheoryFig` checks drift's data and runs its fit through `ref.py drift` (≤ 1e-9). ui-theoryfig.mjs: the reference
is rewritten when inlTheoryFig3.ts is newer. ui-k20.mjs: the print checks ask for all `DRAWN_FIGS` (21) drawn.

claims.md (topic 3): Figure 11 (drift) restates the drift model's computation (lib/inl/drift.ts) on a made-up log; its
numbers are the engine's; no source.

Backlog: BL475 → done (K20b, fd7a1d23). backlog-sweep.md: K20b done.
