# INL & DNL analyser: milestones, part 6 (phase 9)

Part 6 of [milestones.md](milestones.md) (L0–L15 and R1; the rules for every step at its top hold here too),
[milestones-2.md](milestones-2.md) (phase 5), [milestones-3.md](milestones-3.md) (phase 6),
[milestones-4.md](milestones-4.md) (phase 7) and [milestones-5.md](milestones-5.md) (phase 8).

## Phase 9: figures in the theory

The owner asked on 2026-12-10 for figures and plots in the theory that show what each part of it talks about (R27,
[plan.md](plan.md)). The research is in [notes-T0.md](notes-T0.md): twenty figures, what each shows, its data and its
rank; the decisions D66–D72 there (merged into [decisions-3.md](decisions-3.md)). Branch `inl-dnl-3`.

Every step is sized under about 130k tokens; page steps get less than seems to fit. Engine steps (T1a, T1b) write
framework-free figure data checked by unit tests alone (no build, no browser). Page steps draw the figures in the
Theory tab in the rank order of notes-T0.md §2, so the most helpful are there first. Every page step keeps the whole
of `npm run ui` passing (areas `theory`, `theoryfig`, `a11y`, `bjs` at least), keeps B-JS unchanged (the figures live
in the part `theory`), adds its figures' words in EN and NB (`lib/ui/i18n/inlTheoryFig.ts`, `inlTheoryFig2.ts`, each
under 40 kB), adds its figures' ids to area `theoryfig`'s list, updates [modules-page-theory.md](modules-page-theory.md)
(or a new `modules-theory-figs.md` once that file nears 40 kB) and [claims.md](claims.md) for every caption, writes its
`notes-<step>.md` and sets its row in plan.md. Each page step takes one shot of its figures per theme (Light, Dark,
High Contrast) at 1440 and 390 px and looks at them before it is done. Order: **T1a → T2 → T3 → T1b → T4 → T5 → T6**.

### T0 Research and decisions (done 2026-12-10)
The theory's topics and paragraphs, a figure for each place the text describes something visual, the technique
(inline SVG by React, not the canvas display lists), numbering, interaction, checks and budget
([notes-T0.md](notes-T0.md)); D66–D72; BL475–BL479.

### T1a Figure frame and the data of ranks 1–10 (engine; about 120k tokens; D69)
New `lib/inl/theory/`: `frame.ts` (linear and log scales from data to the 340 × 220 view box with a given plot rect,
ticks by `lib/plotter/ticks.ts`, path strings for polylines, held steps and bars, numbers per locale with the fewest
decimals; powers of ten by `exp10`), `figures.ts` (the registry `THEORY_FIGS`: id, topic, rank, the block it follows,
interactive or not, its panels; numbering in reading order `figNumbers(blocks)`), and the data of `anatomy`, `lines`,
`sum` (a function of the slider's δ), `offsetGain` (`linesFig.ts`), `visits`, `runTerm` (`poolFig.ts`),
`carry`, `weights` (`bitsFig.ts`), `allan` (`noiseFig.ts`) and `ramp` (a function of the samples, cached per position;
`adcFig.ts`) as notes-T0.md §2 gives them: each returns its panels' items in view-box units, the numbers its labels
show (`values`) and the words' keys, never React. Imports only lib/inl's small pure functions (synth.ts `rng`,
`normal`, `dacLevels`, `linearityTruth`; arch.ts `allanCurve`, `allanGrid`; adc/synth.ts; adc/histogram.ts
`codeHistogram`, `rampLevels`, `Z99`). Tests `lib/inl/theory/*.test.ts`.
**Done when** `npm test` passes on Node 26 and on Node 22 (`scripts/run-unit-tests.mjs` with the nvm Node 22, CLAUDE.md)
with tests that compare every figure's data and every `values` number with the full engine on the same input
(`linearityTable` for the lines, INL, DNL, max and RMS figures and, with a typed ideal, offset and gain; `sum` on a
grid of δ including the non-monotonic end; `poolLevel` and the levels stage's visit SE for `visits` and `runTerm`, the
narrow bar missing and the wide bar covering the truth on the drawn codes; `carrySteps` for `carry`; `fitBitWeights`
recovering `weights` exactly; `allanCurve` for `allan`; `analyseHistogram` for the ramp's DNL at every samples
position and β₉₉ from `Z99`), every item inside the view box, and one hash per figure of its data rounded to 1e-9;
`npm run check` adds `check-theoryfig.mjs` comparing `allan` and `ramp` with ref.py's numpy (`arch`, `adc`) where
ref.py takes that input as it is; `npm run typecheck` and `npm run check:repo` pass; modules.md lists the new files.

### T2 The kit, the numbering and Figures of ranks 1–3 (page; about 110k tokens; D67, D68, D70, D71)
`components/Inl/theoryFig/Kit.tsx` (`Fig` with `figure`, `id="inl-fig-<id>"`, `data-fig`, the panels' wrapping row and
the caption "Figure n." / "Figur n."; `Panel` (SVG, `role="img"`, `aria-label`, plot area on `--pl-canvas`); `Axes`,
`Stairs`, `Bars`, `Brace`, `Arrow`, `Label` (numbers with `data-v`); `usePaletteVars` (`DEFAULT_PALETTES[theme]` as
`--fig-c*` by `useDsTheme`)), `components/Inl/theoryFig/FigLines.tsx` with `anatomy`, `lines` and the interactive
`sum` (a labelled range input, `aria-valuetext`, the readouts in `<output aria-live="polite">`), and an index mapping
ids to components; `styles/InlTheoryFig.module.css` (`--pl-*` only); Theory.tsx: the block `{ fig }`, the numbers,
`{fig:<id>}` placeholders in the words turned into links, the in-page handler opening a folded topic before it moves to
a figure; the placeholders added to topic 1's paragraphs in `inlTheory.ts` (EN and NB). New harness area `theoryfig`
(`scripts/harness/inl/ui-theoryfig.mjs`, with its reference JSON written from the engine in Node through `check`'s
compiled build) and the theory part's size measured as the baseline.
**Done when** area `theoryfig` passes for `anatomy`, `lines` and `sum` as notes-T0.md §5 lists (count and order,
captions, accessible names, text ≥ 10 px, no overflow at 390×844, links move the view and focus the figure, from a
folded topic too, `data-v` numbers equal the reference, the slider by keyboard down to "not monotonic", contrast
≥ 4.5:1 for text and ≥ 3:1 for marks in Light, Dark and HC, colours change on a theme switch without a reload, EN and
NB, no console error, no outside request); areas `theory` (18 equations, citations), `a11y` (axe on the theory with its
figures, three themes) and `bjs` pass; B-JS unchanged; the part `theory`'s gzip size is recorded in notes-T2.md.

### T3 Figures of ranks 4–8 (page; about 110k tokens)
`visits` (FigPool.tsx), `ramp` with its samples slider (FigAdc.tsx; the β₉₉ and max |DNL| readouts; a slider move
under 150 ms, else shown as a wait), `carry` (FigBits.tsx), `allan` (FigNoise.tsx) and `offsetGain` (FigLines.tsx),
their placeholders in topics 1, 2, 3 (p1 → Figure 7), 4, 5 and 6, their words in EN and NB.
**Done when** area `theoryfig` passes with these five added (the ramp slider's every position by keyboard, its
readouts against the reference), `theory`, `a11y` and `bjs` pass, B-JS unchanged, the part `theory` within the budget
(D72), and the first render of all figures so far under 30 ms (measured in the area, printed).

### T1b The data of ranks 11–20 (engine; about 100k tokens; D69)
The data of `sine`, `stepped` (`adcFig.ts`), `topBit`, `normalise`, `blocks` (`poolFig.ts`), `nonMono` (`linesFig.ts`),
`lsbDef` and `bit0` (`fullscaleFig.ts`), `dacAdc` (`linesFig.ts`) and `resolution` (`noiseFig.ts`), with their
tests; split a module before it reaches 40 kB.
**Done when** `npm test` passes on Node 26 and 22 with tests against the engine (`idealCounts` and `sineLevels` for
`sine`, `steppedLevels` for `stepped`'s T[k], `fitBitWeights` recovering the top bit's change for `topBit`, `runInl`
for `normalise`, `linearityTruth` and `linearityTable` for `nonMono` (the backward step, the inverting side), the levels stage's batch-means SE for `blocks`, `guessFullScale`'s Q₀ and full scale for `bit0`,
arch.ts `resolution`'s formula for `resolution`), every item inside the view box, the hashes; `check-theoryfig.mjs`
adds `sine` against ref.py `adc`; typecheck and `check:repo` pass; modules.md updated.

### T4 Figures of ranks 9–14 (page; about 110k tokens)
`weights` (FigBits.tsx), `runTerm` (FigPool.tsx), `sine`, `stepped` (FigAdc.tsx), `topBit` (FigPool.tsx), `nonMono`
(FigLines.tsx); their placeholders and words.
**Done when** area `theoryfig` passes with these six added, `theory`, `a11y` and `bjs` pass, B-JS unchanged, the part
`theory` within the budget.

### T5 Figures of ranks 15–20 (page; about 100k tokens)
`normalise`, `blocks` (FigPool.tsx), `lsbDef`, `bit0` (FigFullScale.tsx), `dacAdc` (FigLines.tsx), `resolution`
(FigNoise.tsx); their placeholders and words; every paragraph of notes-T0.md §4 now refers to its figure.
**Done when** area `theoryfig` passes with all twenty figures, numbered 1–20 in reading order, every placeholder in
EN and NB resolving; `theory`, `a11y` and `bjs` pass; B-JS unchanged; the part `theory` within the budget; the first
render of all figures under 30 ms.

### T6 Checks and docs (about 80k tokens)
The whole of `npm run ui` and `npm run check`, `npm run verify`, and `npm test` on Node 22; a review of all twenty
figures' shots in the three themes at 1440 and 390 and in NB, fixing what reads badly (labels that collide, a caption
that says more than the figure); claims.md complete for every caption and label; the module maps
([modules.md](modules.md) for `lib/inl/theory/`, [modules-page-theory.md](modules-page-theory.md) or its split for
`components/Inl/theoryFig/`, [modules-harness-ui.md](modules-harness-ui.md) for area `theoryfig`); [howto.md](howto.md)
says the theory has figures and that two can be moved; the status note's "What works" names the figures if it lists
the theory; [performance.md](performance.md) gains the part `theory`'s budget; plan.md's "State at the end of phase 9".
**Done when** every check above passes, the docs are updated and committed, and the phase's rows in plan.md are done.
