# INL & DNL analyser: notes of step T3 (phase 9, Figures of ranks 4–8)

Scope and "done when": [milestones-6.md](milestones-6.md) T3; module lines in
[modules-page-theory.md](modules-page-theory.md) "The theory's figures" and
[modules-harness-ui-2.md](modules-harness-ui-2.md) (ui-theoryfig.mjs); claims in [claims.md](claims.md) topics 1, 2,
4, 5, 6.

## What was built

- Views: `FigOffsetGain` (FigLines.tsx), `FigVisits` (FigPool.tsx), `FigCarry` (FigBits.tsx), `FigAllan` (FigNoise.tsx,
  both panels with `xGrid`), the interactive `FigRamp` (FigAdc.tsx), registered in `figViews.ts`. Reading order now:
  anatomy, lines, sum, offsetGain (Figure 4 until T4 places `dacAdc`), visits, carry, allan, ramp.
- Placeholders: lines.p5 → offsetGain, pooling.p1 and runs.p1 → visits, bits.p2 → carry, allan.p2 → allan, adc.p2 and
  adc.p5 → ramp (EN and NB). Words in `inlTheoryFig.ts` (21 kB now; T4 or T5 starts `inlTheoryFig2.ts`).
- `ramp`'s slider (D71): 7 positions over `RAMP_SAMPLES`, readouts measured max |DNL| at its code, the true one, the
  largest |measured − true| DNL over all codes and β₉₉ (notes-T1a's open choice: all of them, the error against β₉₉
  is the lesson). A position not yet computed (`rampReady`, new in adcFig.ts) is computed one frame after the move;
  "Counting n samples …" fades in after 150 ms over the stale readout (CSS opacity, runs while the thread counts),
  `aria-busy` on the output meanwhile. Measured moves: at most 40 ms (1440) and 72 ms (390) cold, about 1 ms cached;
  with the CPU 20× slower the wait is shown (the harness forces it once).
- `TimedFig` (Kit.tsx) wraps every `{ fig }` block: User Timing `inl-fig:<id>` = the first render of the figure's
  subtree with its data. Data-free `<text>` items no longer carry an empty `data-label`.

## Placement changes (hashes rewritten in figures.test.ts)

Seen at 1440 and 390 in Light, Dark and HC, EN and NB (element shots, dev server). `offsetGain`: the offset's words
moved above the zero line into the empty area under the lines. `visits`: Y range to 4.8 and the legend in one row
under the run names (in the middle it covered readings, worst in NB). `allan`: legends with a swatch of each line (a
data colour as text fails 4.5:1), panel A's legend in the empty lower left, the minimum's two lines centred above its
ring (13 units apart: 12 overlapped); panel B's "1: white noise" in the legend (it lay on the curves). `ramp`: "Ideal
count" top right with a dashed swatch, the wide code's words in two rows (`wide`, new key `wide2`) right of its leader.
New hashes: offsetGain, visits, allan, ramp, ramp-1e6 (the same on Node 26.12.1 and 22.24.0).

## Harness (area theoryfig)

Added: `ramp` at all 7 positions in the reference; its slider by keyboard (Home, each step, Home, End) against it; every
move timed in the page; the forced slow move; no two SVG words of a panel overlapping (client rects, all figures);
the first render of all figures summed and printed per figure. `npm run ui -- --only theory,theoryfig,a11y,bjs`: **134 PASS, 0 FAIL** (the run before the last fixes, with the
coordinator's `next dev` recompiling beside it, had the 390 first-render sum at 30.6 ms; the clean rerun: 1440
**24.2 ms**, 390 **22.8 ms**; per figure at 1440: anatomy 2.2, lines 1.2, sum 1.1, offsetGain 0.6, visits 3.3, carry
0.8, allan 12.0, ramp 3.0). B-JS **116.0 kB** unchanged. Contrast lows as in T2 (Light marks 3.42:1, readouts 4.5:1;
Dark 4.8; HC 7.5). axe on the theory 0 serious or critical in the three themes. `npm test` 1399 pass on Node
26.12.1, the figure tests 20 of 20 on 22.24.0; check-theoryfig.mjs (ref.py numpy) passes.

## Left for later

- T4–T5 add 12 figures: the first-render sum is already about four fifths of 30 ms, `allan` (4096 readings, two
  Allan curves) the largest share. If T4 crosses 30 ms, draw figures beyond the first screen when they near the view
  (IntersectionObserver) or compute the heavier data at idle after the tab shows, and measure per figure.
- The part `theory` grew by the engine modules the new data imports (arch.ts, adc/histogram.ts, adc/synth.ts,
  robust.ts): **122.2 kB** gzip (T2 103.8, budget 138.8). T4–T5 mostly reuse them, but should check the room left before importing new ones.
- A print stylesheet for the figures stays BL477.
