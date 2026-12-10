# INL & DNL analyser: notes of step T2 (phase 9, the kit, the numbering and Figures of ranks 1–3)

Scope and "done when": [milestones-6.md](milestones-6.md) T2; module lines in
[modules-page-theory.md](modules-page-theory.md) "The theory's figures" and
[modules-harness-ui-2.md](modules-harness-ui-2.md) (ui-theoryfig.mjs).

## What was built

- `components/Inl/theoryFig/Kit.tsx` (the kit), `FigLines.tsx` (`anatomy`, `lines`, the interactive `sum`),
  `figViews.ts` (id → view), `styles/InlTheoryFig.module.css`, words in `lib/ui/i18n/inlTheoryFig.ts` (EN, NB;
  registered with the theory's words, so they load with the part `theory`).
- Theory.tsx: `{ fig }` blocks, numbers in reading order (only figures with a view are placed, so today Figures 1–3
  are anatomy, lines, sum; `dacAdc` takes number 1 when T4 draws it), `{fig:<id>}` links in topic 1's p2, p3, p4
  (EN and NB), the in-page handler opens a folded topic before it moves to a figure.
- Harness: area `theoryfig` (ui-theoryfig.mjs), reference from `writeFigRef` in check-theoryfig.mjs; ui.mjs takes
  `--only a,b` (and `--area a,b`).
- Seen in Light, Dark and HC at 1440 and 390 (dev server, element shots downscaled). Placement changes in
  lib/inl/theory/linesFig.ts: `lines` panel B's labels in ink with a line swatch each (a data colour as text fails
  4.5:1: vermilion and bluish green are 3–4:1 on Light), `sum`'s Y ticks at −1, 0, +1 (linear ticks gave 0 alone in
  76 units) and bars of half-width 8. Hashes of `lines`, `sum` and `sum-1.35` rewritten in figures.test.ts; the
  unit tests pass on Node 26.12.1 and 22.24.0 (two timing tests of the data core failed once on Node 22 while a
  `next build` ran beside it; nothing of T2).

## The kit's API for T3–T5

- A static figure: `const fig = useMemo(() => xFig(), []); return <StaticFig fig={fig} no={no} />;` then add the id to
  `FIG_VIEWS`, a block `{ fig: 'x' }` in Theory.tsx's BLOCKS and the id to `DRAWN_FIGS` (check-theoryfig.mjs) with a
  `figs.x` entry in `writeFigRef`.
- An interactive one: `useFigWords(fig)` → `{ w, v, loc, t }`; `<Fig fig no words controls={…}>` as `FigSum` does
  (label + range input with `aria-valuetext`, readouts in `<output aria-live="polite">` spans with `data-label` and
  `data-v`).
- Words: `inl.th.fig.<id>.cap`, `alt` (one panel) or `altA`/`altB`, and every key of `fig.keys`; `{name}` from
  `values` or the item's `vals`. Text items are drawn in ink (`tone: 'muted'` → ink-2) whatever their `c`: give a
  label its colour with a swatch item beside it, not with `c`.
- `Axes` draws a horizontal grid only on plots without `zeroAt`; pass `xGrid` to `Panel` for vertical lines (log X).
- `data-role` on every mark: the contrast check skips guide, zero, leader and band.

## Sizes and times

- B-JS **116.0 kB** gzip in 6 chunks (116.1 at W6): unchanged, the figures are in the part `theory`.
- The part `theory` (D72 baseline): **103.8 kB** gzip in 3 chunks (the theory with its figures and words, KaTeX),
  measured by area `theoryfig` from what the Theory tab's first opening fetches after the page is idle, shown in about
  200 ms; `THEORY_PART_BASE_KB` = 103.8 in ui-theoryfig.mjs, later steps at most 138.8.
- `npm run ui -- --only theory,theoryfig,a11y,bjs`: **118 PASS, 0 FAIL** (axe on the theory with its figures in the
  three themes: 0 serious or critical). Contrast lows: Light marks 3.42:1 (bluish green line), text 7.58:1; Dark marks
  4.8:1; HC 7.5:1.
- Harness setup: this worktree's `scripts/harness/plotter/node_modules` is a directory junction to the main repo's
  (git-ignored; playwright-core and axe-core), so ui.mjs runs here without installing anything.

## Left for later

- The first-render time of all figures (D72's 30 ms) is measured from T3 on, as the milestone says.
- `ramp`'s readout choice (notes-T1a.md) stays T3's.
- A print stylesheet for the figures is BL477.
