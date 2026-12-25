# Step K26b: the Export tab's items found during the sweep (BL897, BL896, BL892)

Done 2026-12-21 on `inl-dnl-3`, beside step K26a (page) in the same checkout. All three items are done. No plotter,
FFT, DSP or studio file changed. Commits: 9823fb9a (BL897 and BL896 together, see "How it is built": K19c's fold-in of
theory.ts into figureInput.ts sits under both), 9719bb43 (BL892) and this file.

## What the visitor gets

- **BL897, the pair's Drift model with P and N as one figure.** Add figure ▾ has "Drift model with P and N" under Drift
  for the pair only (needs its drift model; Norwegian "Driftmodell med P og N"). One figure: the pair's drift model over
  P's and N's as (a), (b), (c), each titled with its letter and its log's name ("(a) A − B", "(b) A", "(c) B"), each in
  its log's colour and on its own log's clock (no shared x: the Figure tab offers the letters, not "One code axis"),
  each with its o(t) over g(t). Every format: PDF, SVG, PNG, JPG, Python (six axes, each g sharing its o's x), TikZ (six
  axes, three titles) and CSV. Its page: a preset's width, its height 2.6 times (1 + 0.8 per chart after the first); the
  Default draws it at its own 760 × 840 units. The Drift model chart's button with Show ▾ "P and N beside" on now adds
  this figure (before K26b: the pair's chart alone). Not in the session script (composed kinds never are).
- **BL896, the theory's figures as Python and TikZ, with the look, with no log open.** Each of the 21 is written as a
  matplotlib script and a TikZ picture of the shapes the Export tab draws (every line, area, circle and word at its
  place in figure units, each panel clipped to its box), at the drawn files' page, text size, font (STIX, or cmr10 on
  the thesis preset) and DPI; Copy ▾ Python and TikZ and the code views have them. No CSV: the figures are drawings,
  not a data set (the CSV view and Copy ▾ data say so). The look now applies its palette (on the data colours; Greyscale
  and Black also on the accent and the faults), grid (none, major or both: the y and x ticks' lines; auto the Theory
  tab's own), frame (box, axes: left and bottom, none) and ticks (in) to them; the legend and notes still do not (the
  Figure tab's note says so). With no log open the Export tab offers them: Add figure ▾ shows the group Theory and says
  "Open logs in the Analyser for the charts of your measurements; the theory's figures need none", and the empty list
  offers Add figure with "Add the chart shown" disabled.
- **BL892, K7p's results where they were missing.**
  - The Inspector's Linearity section ends with **Weighted polynomial**: for the selected log and, with a pair shown,
    its differential, "A − B: order 3 by the F-test, reduced χ² 205 over 62 codes" (", zero at the end codes" when set)
    and a table of every order tried: χ², degrees of freedom, F against the order below with its 95 % point, AICc, the
    chosen order marked "(chosen)" (bold, `aria-current`). AICc as the rule (Show ▾ on the INL chart) marks the smallest
    AICc's order. Column heads carry the formulas as tooltips.
  - The Export tab's figures have K7p's Show ▾ choices as options, off by default, each a check box in the Figure tab
    (one undo entry): INL "Weighted polynomial", Averaging "95 % bounds", Up/down "Bars on up − down" and "Keep the offset
    between directions", Noise "Differential and common mode" (the pair only) and "Batch-means ratio in the note".
    "Add the chart shown" and the chart button copy the Analyser's choices. The figure scripts draw them: the weighted
    polynomial under its own trace `wpoly`, dash-dot as on screen (it was drawn as a second `poly:3` before), the
    Averaging bounds as a fill under the curve (trace `ci`), Up/down's bars as the band on up − down and the pair's noise
    as P − N and the common mode; TikZ the same (one spec).
  - The session script (Data and documents › one matplotlib script) and the longer report draw the charts with the
    Analyser's Show ▾ choices of K7p; the report's first page draws the weighted polynomial on the INL when it is on.

## How it is built

- **Stacks** (lib/inl/export/stack.ts): `STACKS['model-pn'] = ['model', 'p', 'n']`, `stackSharesX(kind)` (false for
  `model-pn`), `StackPart.name` and `partTitle(s, part)` ("(b) A"; the name alone without letters), `stackTitled`;
  `stackSpec` titles a part's first panel with it. stackDraw.ts draws the title where the letter was and, apart, leaves
  a title's room under the part above (`STACK_GAP.apart + LETTER_ROOM − 4`). Test support stackCases.ts:
  `STACK3_SIZE` (760 × 840), `driftPnParts()`/`driftPnStack(letters)` (the golden `driftfit-model` in three colours and
  scales, P on a clock 1.2 times longer), three cases `stack-driftpn@ieee-single`, `-pub@thesis-a4`, `-bare@ieee-double`.
- **python.ts**: when the panels are not all on one x axis (a stack apart), a panel with `xFrom` shares that panel's axis
  (`ax.sharex`, the upper one's tick labels off), and after drawing a y tick label that meets an x tick label of its own
  axes is hidden (the drawn frame's `parted`); figures with one shared axis or a grid are unchanged.
- **figureInput.ts**: `stackSize(n)` (OWN_SIZE.stack plus 200 units per chart after the second), `driftPn(fig, env, src,
  size)` (the pair's, P's and N's `driftView('model')` → `driftInput`, `empty` without all three, `shownPair` for P and
  N), K19c's fold-in: `figureMake(fig, env, lanes?, lookFields?)` answers a theory figure through theory.ts
  `theoryMake(fig, t, look)`, `ownSetup` (`theoryPage`) and `ownSize` (`theoryFigSize`) too; theory.ts lost
  `makeFigure`, `figureSetup`, `figureSize`; Preview.tsx, thumbs.ts, saving.ts call figureInput.ts' three (the look
  passed). `FigureMake` (plain) `shapes`. BL892: `ARCH_OPTIONS` (option key → `ArchEdit` flag), `archOptions(kind,
  arch)`; the INL's `wpoly`, Averaging's `ci` (archView's `AllanMore.ci`), Up/down's and Noise's `DriftOptions` from the
  figure's options.
- **The theory's look and code**: theoryDraw.ts `TheoryLook` (`palette`, `grid`, `frame`, `ticks`), `lookColours(look)`,
  `theoryInk(th, look)`, `TheoryListOptions.look`, `axesItems(…, look)`. New lib/inl/export/theoryCode.ts:
  `shapesPython(list, lay, o)`, `shapesTikz(list, lay, o)` (`ShapesOptions` `stem`, `title`, `clear`), `shapesOf(list)`
  (shapes and texts counted as written), `subpaths(path)`, `theoryTex(s)` (Greek, arrows, relations, sub- and
  superscript digits as math for pdflatex; the TikZ in big points: `x=<U>bp`, fonts in TeX points). Test support
  theoryCases.ts: `THEORY_MODS`, `theoryWordsOf`, `theoryDataOf`, `theoryCase(id, preset, look, loc, clear, title)`,
  `theoryCases()` (the 21 at IEEE one column, then Okabe–Ito/major/axes/ticks in on Figure 11 at IEEE two columns with a
  title, Greyscale/no grid/no frame on Figure 15 on the thesis page, Black/both/box on Figure 4 in Norwegian, Tol bright
  on Figure 3 on a clear background).
- **Files** (files.ts): `FileFigure.shapes`; a shapes figure's Python and TikZ jobs build the list at the page's size
  and line width (figures.ts `figureList`, no fonts needed) and write it with theoryCode.ts (`<stem>_matplotlib.py`,
  `<stem>.tex`); no CSV job. saving.ts passes `shapes`, `codeText` and `copyOut` take it (and `copyOut` now also lets a
  plain figure with a `code` input copy its Python, TikZ and data, as K18b meant). catalog.ts: `FormatFamily` `shapes`,
  the theory's kinds `formats: 'shapes'`; Outputs.tsx: Copy ▾ data off for `shapes`.
- **The Export tab** (ExportView.tsx): `entries` is `[THEORY_ENTRY]` before the session is ready;
  `inl-xt-add-nodata` with `inl.xt.noDataTheory`; `addShown` makes `model-pn` when the Analyser shows
  `[data-testid=inl-drift-pn]` and copies `archOptions` into the figure's options (`ShownCopy.options`). FigurePanel.tsx:
  `stackSharesX` hides "One code axis", the K7p options as `inl-xt-f-opt-<key>` check boxes (`pairNoise` on the pair).
- **The Inspector** (new components/Inl/InspectorPoly.tsx, `PolyFacts({ x, lin, paired })`, rendered at the end of
  InspectorStages.tsx' `LinearitySection`; styles/InlPoly.module.css): finds the log's analysis by its linearity result
  and the pair by `shownPair`; `inl-insp-polys`, `inl-insp-poly` (`data-source`, `-degree`, `-rule`, `-reduced`, `-n`),
  rows `inl-insp-poly-row` (`data-degree`, `-p`, `-chi2`, `-dof`, `-f`, `-fcrit`, `-aicc`, `aria-current`); `chiText`,
  `fText`, `aiccText`. Its words are in inlReport.ts (registered by the component, Norwegian with the analyser's), so no
  new word file or registration was needed.
- **pyspec**: more.ts `allanSpec` draws `PyFill` `ci` when `data.bounds` (fields `curve:0.ciLo|ciHi` through
  `allanField`); results.ts draws a poly overlay under `q.id` (dash `[9, 3, 2, 3]`) when it has one. inputs/results.ts:
  the plain chart keeps `wpoly` (the report's first page). reportInput.ts passes `st.arch.wpoly`; reportMore.ts and
  sessionPy.ts give each figure `archOptions`.

## Checks (numbers)

| Check | Result |
|---|---|
| `npm run typecheck` (both configs) | clean |
| Unit tests (Node 26 and Node 22 v22.24.0): stackPn (3), theoryCode (4), k7pSpec (2), stack, theoryDraw, catalog, python, files, look, pyspec, pyspecB, inputs, inputsE2b, figLink, forms, doc, report, pySession, tikz, k7p | all pass: 100 of 100 on Node 22 over these 20 files |
| check-py | 181 cases, all pass: 3 drift-model stacks (six axes, named parts, own clocks, each g sharing its o), 8 K7p cases (`k26b-inl-wpoly`, `-allan-ci`, `-updown-bars`, `-noise-pair` at IEEE one column and the thesis page: the trace in the spec and drawn under its id, named, wpoly dash-dot), 25 theory scripts run (1 321 shapes and 622 words as drawn, the page in inches, only the list's colours, no missing glyph) |
| check-tex | 163 documents (155 + 8 K7p cases) and the 25 theory pictures compile; MediaBox within 0.006 pt; 231 words read back from the theory PDFs by pdftotext |
| `npm run ui -- --area drift,theoryfig,exporttab,exportfiles` | 260 PASS, 2 FAIL, both harness checks fixed after (the theory Undo check undid the Files tab's format choices; exporttab's no-logs check expected no Add figure) and passing in the next run |
| `npm run ui -- --area results,exports,report,drift,theoryfig,exporttab,bjs` | in parts after the fixes: drift and theoryfig 301 PASS (one FAIL, the Inspector screenshot's clip, fixed); results 168 PASS (two FAIL and a stop in my export checks' readers, fixed); exports, report, exporttab, bjs 224 PASS, 0 FAIL; `--area k26b` alone at the end 35 PASS, 0 FAIL |
| B-JS | 113.2 kB (bar 113.5; 112.9 before K26a and K26b) |
| `npm run check:repo` | 9 of 9 |

The K26b checks (ui-k26b.mjs) with their numbers on the owner's A0/B0: the pair's and log A's polynomial both order 3
by the F-test (reduced χ² 205 and 184 over 62 codes; the pair's equal to the INL chart's "Weighted polynomial, order
3 (F-test), reduced χ² 205"), every AICc, F and DoF equal to polyChoice.ts' formulas on the row's χ² (relative 1e-9),
AICc in Show ▾ marking order 3 (336.9, the smallest of 390.0, 389.7, 336.9, 339.1, 339.5); the INL, Averaging and Noise
figures from the chart buttons with the options on, their saved scripts run (the legend has "Weighted polynomial, order
3 (F-test), reduced χ² 205" and "95 % bounds"); the longer report HTML (887 kB) has both. The drift-model figure on the
example: 608 × 672 pt, SVG titles "(a) A − B", "(b) A", "(c) B" in #009e73, #0072b2, #d55e00 (the Analyser's swatches),
its script six axes, its PDF the preview's page, PNG 1520 × 1680 at 180 dpi. Figure 11 with no log: Okabe–Ito, major
grid, axes frame and ticks in drawn again, Undo × 4 back to the Theory tab's look (the same signature), Redo × 4; its
script at the preview's 560 × 198.4 pt with 119 shapes and 25 words in the palette's colours.

The theory tab's own first-render budget (area theoryfig, D72, 30 ms) failed once at 32.5 and 34.1 ms while K26a's run
was building beside it and passed in the two runs after: load, not K26b's (the Theory tab's code is unchanged).
Screenshots (scripts/harness/inl/out/, looked at): `k26b-drift-pn.png` (the three drift models, each named, its own
colour; the legend in its automatic corner overlaps the last part's o(t) at the right, as the Default look's legend
does on a full chart), `k26b-theory-own.png` and `k26b-theory-look.png` (Figure 11 before and after Okabe–Ito, major
grid, axes frame, ticks in), `k26b-insp-poly.png`; and the saved figures in out/k26b (`stack-driftpn*` SVG and PDF,
rasterised).

## Left

- The drift-model stack's legend: the Default look's automatic corner can cover the last part's curve (one legend for
  the three parts: o(t), g(t), their bands, the runs and t_ref are one trace each, coloured as the pair's). A look with
  the legend outside, below or none avoids it.
- The theory's figures in Python and TikZ are drawn shapes, not plots of data (no axes objects, no CSV). The look's
  legend and notes still do not apply to them, and nor does the palette's dash/marker cycle (Greyscale and Black change
  the colours only; the figures' own dashes carry their meaning).
- BL892's options are kept per figure; the Analyser's Show ▾ choices are copied only by "Add the chart shown" and the
  chart button (no forced link between the two afterwards).
- During BL897's check run a `check-bjs.mjs --modules` was started once without the harness lock (it builds `.next`);
  no other agent held the lock at that moment and no run of K26a failed from it, but the module list was not read.

## For the coordinator to merge

**modules-export.md**

- stack.ts (K26b, BL897): `STACKS['model-pn']`, `stackSharesX`, `StackPart.name`, `partTitle`, `stackTitled`; stackDraw.ts
  draws `partTitle` and leaves its room apart; stackCases.ts `STACK3_SIZE`, `driftPnParts`, `driftPnStack`, the three
  `stack-driftpn*` cases. Test `stackPn.test.ts`.
- New [theoryCode.ts](../../lib/inl/export/theoryCode.ts) (K26b, BL896): `shapesPython`, `shapesTikz`, `ShapesOptions`,
  `shapesOf`, `subpaths`, `theoryTex`. theoryDraw.ts: `TheoryLook`, `lookColours`, `theoryInk(th, look)`,
  `TheoryListOptions.look`. Test support [theoryCases.ts](../../lib/inl/export/theoryCases.ts) (`THEORY_MODS`,
  `theoryWordsOf`, `theoryDataOf`, `theoryCase`, `theoryCases`). Test `theoryCode.test.ts` (`INL_THEORY_CODE_OUT`).
- python.ts (K26b): partial x sharing (`ax.sharex`) and the hidden y tick label at a stack's corners when not all panels
  share one axis.
- pyspec/more.ts (K26b, BL892): `allanSpec` fill `ci`, `allanField` `ciLo`, `ciHi`; pyspec/results.ts: a poly overlay's
  `id` as its trace, dash-dot. Test `pyspec/k7pSpec.test.ts`.

**modules-export-tab-2.md** (a K26b line)

- catalog.ts `model-pn` (group drift, `pairOnly`, `composed`, option `letters`), `FormatFamily` `shapes` (the theory's
  kinds), options `wpoly` (inl), `ci` (allan), `udBars`, `keepOffset` (updown), `pairNoise`, `ratio` (noise), all
  on/off, off by default; figureInput.ts `stackSize`, `driftPn`, `ARCH_OPTIONS`, `archOptions`, `figureMake(…,
  lookFields)` with the theory's answers folded in (`ownSetup`, `ownSize` too; theory.ts keeps `theoryLoad`,
  `theoryReady`, `theoryFigData`, `theoryWords`, `theoryMake(fig, t, look)`), `FigureMake.shapes`; files.ts
  `FileFigure.shapes` (Python and TikZ of the drawn list); saving.ts `shapes`, `codeText`, `copyOut`; Outputs.tsx Copy ▾
  data off for `shapes`; ExportView.tsx `[THEORY_ENTRY]` with no session, `inl-xt-add-nodata`, `addShown` → `model-pn`
  and `archOptions`, `ShownCopy.options`; FigurePanel.tsx `stackSharesX`, `inl-xt-f-opt-<key>`; sessionPy.ts and
  reportMore.ts `archOptions`; inputs/results.ts the plain chart's `wpoly`; reportInput.ts `wpoly` from `st.arch`.

**modules-page-results.md** (Inspector)

- New [InspectorPoly.tsx](../../components/Inl/InspectorPoly.tsx) (K26b, BL892): `PolyFacts` in `LinearitySection`
  (InspectorStages.tsx), test ids above; styles/InlPoly.module.css.

**modules-page-theory.md**: the Export tab's theory figures take the look's palette, grid, frame and ticks
(theoryDraw.ts `TheoryLook`) and are written as Python and TikZ by theoryCode.ts; a change to Kit.tsx's look should be
mirrored in `rolePaint`/`axesItems` and is then in the scripts too.

**modules-harness*.md**

- check-py.mjs: the drift-model stacks (`k.look.golden === 'model-pn'`: six axes, titles, own clocks; cmr10 titles
  through `cmuText`), `stackPage(…, parts)`, the K7p cases (`k.k26b`), `theoryChecks()` (the 25 theory scripts).
- check-tex.mjs: `stackPage(…, parts)`, the K7p cases, `theoryTex()` (compile, MediaBox, pdftotext words).
- New ui-k26b.mjs: `k26bDrift` (area drift), `k26bTheory` (theoryfig), `k26bPoly` (results), `k26bPolyExports`
  (exports, report); `--area k26b` runs them alone. ui-k25a.mjs: the chart button with P and N beside gives `model-pn`.
  ui-exporttab.mjs: no logs offer Add figure (the theory). ui-exporttab-i.mjs: Copy ▾ Python and TikZ on for a theory
  figure.

**Words** (English and Norwegian): inlExportTab.ts `inl.xt.kind.model-pn`, `inl.xt.noDataTheory`, `inl.xt.f.opt.wpoly|ci|
udBars|keepOffset|pairNoise|ratio`, `inl.xt.th.note` reworded; inlReport.ts `inl.poly.*` (title, hint, head, ends,
ruleF, ruleAic, none, caption, order, chosenOrder, dof, fCrit, fTip, fCritTip, aiccTip).

**Backlog**: BL897, BL896 and BL892 done (done-inl.md). Possible new items: the drift-model stack's legend kept off the
data (or per part); the palette's dashes and markers on the theory's figures.
