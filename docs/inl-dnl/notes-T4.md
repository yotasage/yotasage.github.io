# INL & DNL analyser: notes of step T4 (phase 9, lazy figures and Figures of ranks 9–14)

Scope and "done when": [milestones-6.md](milestones-6.md) T4; module lines in
[modules-page-theory.md](modules-page-theory.md) "The theory's figures", [modules.md](modules.md) (figHeads.ts) and
[modules-harness-ui-2.md](modules-harness-ui-2.md) (ui-theoryfig.mjs); claims in [claims.md](claims.md) topics 1–4, 6.

## Figures load as they near the view

- `components/Inl/theoryFig/LazyFig.tsx` draws every `{ fig }` block: the `<figure id="inl-fig-<id>">` (the same element
  from placeholder to figure, so a link's focus stays), an IntersectionObserver on `[data-theory-body]` a screen ahead
  (`rootMargin: 100% 0px`), and `requestFig(id)` (also called by Theory.tsx's link handler) that loads the figure's
  group: `figViews.ts` `FIG_GROUPS`, one `import()` per `FigModule` (FigLines, FigPool, FigBits, FigNoise, FigAdc; T5
  adds `fullscaleFig: () => import('./FigFullScale')`). A figure is drawn only when it is wanted and its view is there,
  so a group's far figures still wait. `FIG_DRAWN` replaces `FIG_VIEWS` for numbering.
- The placeholder takes the figure's final size: per panel its title and an empty SVG of the view box, a slider's
  controls as first drawn (inert), and the caption at once. What it needs is `lib/inl/theory/figHeads.ts`
  (`FIG_HEADS`), checked by figHeads.test.ts against the figures' data and words in EN and NB. **T5: after writing a
  figure's words, run `FIG_HEADS_PRINT=1 node scripts/run-unit-tests.mjs lib/inl/theory/figHeads.test.ts` and paste
  the printed entries** (the test fails until every figure with a `cap` has its head); add the figure to the test's
  `FIGS`.
- "Drawing figure …" fades in over the placeholder after 150 ms (CSS, `.ghostWait`); a failed chunk says so
  (`inl.th.fig.failed`) and the next request retries. Theory.tsx `holdPlace` keeps a link's target in place for 1.5 s
  while the column changes size (stopped by the visitor's wheel, touch, key or pointer).
- `Fig` (Kit.tsx) is now a fragment (panels, controls, `Caption`); `TimedFig` is gone (LazyFig times the view).

## The six figures

`nonMono` (FigLines, after lines.p6), `runTerm` (FigPool, after pooling.p4), `topBit` (FigPool, after runs.p4),
`weights` (FigBits, after bits.p1's equation), `sine` and `stepped` (FigAdc, after adc.p3's equation and adc.p6), all
`StaticFig`; `{fig:<id>}` in those paragraphs (EN and NB). Words in the new `lib/ui/i18n/inlTheoryFig2.ts` (registered
with the theory's words and in translations.ts; T5 adds its figures there). Numbers 1–14 in reading order (nonMono 5, runTerm 7, topBit 8, weights 9, sine 13, stepped 14).

Placement changes (hashes of `weights`, `sine`, `stepped`, `nonMono` rewritten in figures.test.ts, the same on Node
26.12.1 and 22.24.0): `weights`' bit patterns lower, its axis word a muted text item under them (Axes put it on the
patterns) and its legend at size 10 between the grid lines at 4 and 6; `sine`'s "Clipped: flat" the legend's third
row with a ring swatch (it lay on the end transition's guide), panel B's words 10 units lower; `stepped`'s legend and
`nonMono`'s words between grid lines (High Contrast draws the grid bright, and it struck through them). Seen at 1440
and 390 in Light, Dark and HC, EN and NB.

## Sizes and times

- The part `theory`: **110.3 kB** gzip before T4 (T1b's engine split had cut T3's 122.2), **106.8 kB**
  after, with six more figures' words and the placeholders (budget 138.8). The figures' five lazy chunks: **19.1 kB** in
  all (4.0, 5.9, 4.6, 2.0, 2.6 kB), each fetched only when one of its figures nears the view. B-JS **116.0 kB** unchanged.
- First render: the Theory tab's first screens draw anatomy, lines and sum at 1440 (**4.4 ms**) and anatomy, lines at
  390 (**4.3 ms**); each figure under 30 ms as it comes into view (sine 10.6–12.4, allan 9.8–11.1 ms).
- `npm run ui -- --only theory,theoryfig,a11y,bjs`: **147 PASS, 0 FAIL** (axe 0 serious or critical in the three
  themes, with every figure drawn first). Area `theoryfig` adds: the first screens, placeholders' captions, links
  to undrawn `stepped` and `topBit` (folded topic) landing unmoved (8.3 → 8.3 px), every figure at its placeholder's
  height after scrolling, and a slow chunk (700 ms) showing "Drawing figure …". Contrast lows unchanged (Light marks 3.42:1, Dark 4.8, HC 7.5).
- `npm test` 1412 pass on Node 26.12.1; the theory tests 33 of 33 on Node 22.24.0 and 26; typecheck and check:repo pass.

## Left for later

- The ramp's forced slow move ("Counting …" at a 20× slower CPU) failed twice when only ramp's neighbours were drawn:
  Edge's main thread read the span's opacity as 0 until after the count (the animation got its start time late), so
  the check could not see the wait. With every figure drawn first, as in T3, it passes (2959 ms). The UX itself is T3's;
  if it ever shows on a real slow device, FigRamp could wait a second frame before counting.
- A print stylesheet for the figures stays BL477 (printing draws only the figures that were near the view: BL477
  should request all of them on `beforeprint`).
