# INL & DNL analyser: notes of step T5 (phase 9, Figures of ranks 15–20)

Scope and "done when": [milestones-6.md](milestones-6.md) T5; module lines in
[modules-page-theory.md](modules-page-theory.md) "The theory's figures", [modules-harness-ui-2.md](modules-harness-ui-2.md)
and [modules-harness.md](modules-harness.md); claims in [claims.md](claims.md) topics 1, 2, 3, 5 and 7.

## What was built

- Views: `FigDacAdc` (FigLines.tsx), `FigBlocks`, `FigNormalise` (FigPool.tsx), `FigResolution` (FigNoise.tsx), and the
  new [FigFullScale.tsx](../../components/Inl/theoryFig/FigFullScale.tsx) with `FigBit0`, `FigLsbDef`: the sixth lazy group
  (`figViews.ts` `FIG_GROUPS.fullscaleFig`). All `StaticFig`. `FIG_DRAWN` holds all twenty.
- Blocks in Theory.tsx: dacAdc after lines.p1, blocks after pooling.p3's equation, normalise after runs.p2, resolution
  after allan.p4, bit0 after fullscale.p2, lsbDef after fullscale.p5's equation; numbers 1–20 equal the registry's `no`.
- References (EN and NB): lines.p1 → dacAdc, pooling.p3 → blocks, runs.p2 → normalise, allan.p1 → allan, allan.p4 →
  resolution, fullscale.p1 → bit0, fullscale.p5 → lsbDef. Every paragraph of notes-T0.md §4 now refers to its figure.
- Words of the six in `lib/ui/i18n/inlTheoryFig2.ts` (now 28.9 kB; a part 3 is needed before it nears 40 kB).
  `figHeads.ts` has all twenty heads (pasted from `FIG_HEADS_PRINT=1`); figHeads.test.ts `FIGS` lists them.
- Harness: check-theoryfig.mjs `DRAWN_FIGS` all twenty and the reference of the six; ui-theoryfig.mjs wants at least
  six figure chunks.

## Placement changes (hashes of dacAdc, normalise, resolution, bit0, lsbDef rewritten, the same on Node 26 and 22)

- **Axis words against long tick words.** The rotated Y word sits at x = 13 and tick words end at x = 43, so a tick word
  of 5 characters (−0.25, 100.0, 0.333) touches it. Keep Y tick words at 4 characters or fewer: normalise now ±0.4 in
  steps of 0.2 (was ±0.5 in 0.25), bit0's Y range whole mV with the top on a multiple of 5 (ticks 95, 100, 105), lsbDef
  panel B's ticks at 2 decimals (0.33, 0.67; the brace's label still says 0.333). T6 could make Axes check this.
- **Words between grid lines** (High Contrast draws them bright): dacAdc's two-line labels moved to baselines 24 and 38
  in both panels (above the grid line at 6), panel B's output-code axis ticked every 2 codes (a grid line per code left
  no room for two lines) and its input axis ticked at whole LSB like panel A's code axis; bit0's legend row was on the
  102.5 grid line (fixed by the new range).
- resolution: the noise-free band (a faint accent fill, nearly invisible in Dark) is now also arrowed end to end
  through its middle, as ±σ is.

## Looked at

The six at 1440 and 390 in Light, Dark and HC, EN and NB (downscaled sheets of element shots from the dev server), then
all twenty at 1440 Light and 390 Dark: one look (fonts, sizes, caption style, palette); nothing else stood out.

## Sizes, times and checks

- The part `theory`: **110.6 kB** gzip (106.8 after T4: the six figures' words and heads; budget 138.8). The figures'
  six lazy chunks: **25.2 kB** in all (4.4, 3.8, 5.9, 5.9, 2.0, 3.1 kB; FigFullScale's group 3.1). B-JS **116.0 kB**
  unchanged.
- First render: the first screens draw dacAdc, anatomy, lines at 1440 (**4.0 ms**) and dacAdc at 390 (**1.5 ms**); every
  figure under 30 ms as it comes into view (allan and sine about 10 ms are the largest); all twenty summed 39.1 ms at
  1440 and 37.1 ms at 390, but they are never drawn at once (each loads as it nears the view).
- `npm run ui -- --only theory,theoryfig,a11y,bjs`: **147 PASS, 0 FAIL** (contrast lows unchanged: Light marks 3.42:1,
  Dark 4.8, HC 7.5; axe 0 serious or critical with every figure drawn). The first run failed three link checks: the
  last figure, lsbDef, cannot be scrolled to the top of a 900 px view (the theory ends below it); the checks now also
  accept the view at its end with the figure whole (`atEnd`).
- `npm test` 1412 pass, 0 fail on Node 26.12.1; the theory tests 33 of 33 on Node 22.24.0 and 26; typecheck and
  check:repo pass.

## Left for T6

- Look at all twenty in NB at 390 HC once more; the axis-word rule above for every figure (topBit's and carry's
  tick words are 4 characters; offsetGain 3).
- `inlTheoryFig2.ts` at 28.9 kB: put any larger rewording in a part 3.
