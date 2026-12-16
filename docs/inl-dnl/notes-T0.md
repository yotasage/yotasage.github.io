# INL & DNL analyser: notes of step T0 (phase 9, figures in the theory; research)

Step T0 of phase 9 (R27, owner 2026-12-10: "a page full of text and equations is not easy to understand for everyone,
but a mix of text and images / plots is easier to tackle"). Research and decisions only; the steps are in
[milestones-6.md](milestones-6.md). Read for this: the theory (`components/Inl/Theory.tsx`, `theoryTopics.ts`,
`lib/ui/i18n/inlTheory.ts`, `inlTheory2.ts`, `styles/InlTheory.module.css`), [modules-page-theory.md](modules-page-theory.md),
[claims.md](claims.md), the other tools' theory figures (`components/Resistor/TheoryFigures.tsx`,
`components/Smith/TheoryFigures.tsx`, `TheorySweepFigures.tsx`, `lib/emsim/figure/`), this tool's chart engine
([modules-charts.md](modules-charts.md), [design.md](design.md) "Tokens" and "Charts", `lib/plotter/scene/svg.ts`) and the
engine functions a figure can be computed with ([modules.md](modules.md), [modules-adc.md](modules-adc.md)).

## 1 What the theory has today

Seven topics in `<details>` (all open in the Theory tab), each a list of `BLOCKS` (a paragraph's word key with its
citations, or a KaTeX display equation): 30 paragraphs and 18 equations, no picture. The text column is at most 760 px
(14 px text); at 390 px the column is 366 px wide (12 px padding each side). The theory is the lazy part `theory`
(KaTeX, the bibliography, the words of `lib/ui/i18nRegister/inlTheory.ts`); nothing of it is in B-JS.

Where the text describes something one would draw (the reason for each figure below): the staircase, its steps and
its levels against a line (topic 1, p2–p6); visits of one code across runs and their mean (2, p1); noise that does
not average down (2, p2–p3; 5, p1–p2); error bars that do or do not cover the truth (2, p4); runs and their offset,
gain and bit-weight changes (3, p2–p4); bit weights adding up and the major carry (4, p1–p2); the Allan deviation
curve (5, p1–p2); the histogram tests and the ½ crossing (6, p1–p6); the bit-0 steps and the two LSB conventions
(7, p1–p5). Paragraphs that only report the owner's measured numbers (1 p7, 3 p3's degree choice, 4 p3, 5 p3,
6 p4, 7 p3–p4) need no figure of their own.

## 2 The figures

**20 figures**, numbered in the order they appear (Figure 1 … 20), at least one per topic, placed right after the
block named in "After". All are drawn from **synthetic or analytical data** on small converters (3- to 6-bit) with
fixed values or fixed seeds, the errors drawn **far larger than in a real converter** so they can be seen, and each
caption says so where it matters (never the owner's logs: the theory is the same for every visitor and must not
depend on a file). Every number written on a figure is computed by the figure's data module and checked against
lib/inl's own functions (D69). A 21st, the drift model, is left for later (BL475).

Words: caption (`inl.th.fig.<id>.cap`, after "Figure n." / "Figur n."), the text alternative (`.alt`: what is shown and
its point, read by screen readers), the labels drawn (`.<label>`). Two figures are interactive (D71): **sum** and
**ramp**.

### Topic 1: INL and DNL, the LSB and the lines

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 1 | `dacAdc` | p1 | Two panels. DAC: code k (0–7) on x, the level V[k] as dots on y. ADC: the input on x, the output code as a staircase, the transition levels T[k] as ticks at the risers, T[3] labelled "T[3]: 2 → 3". Analytical, small errors. | The two words the whole page uses (level, transition level) and that they are the same idea seen from either side. |
| 2 | `anatomy` | eq. after p3 | A 3-bit DAC's levels as held steps with dots, the end-point line dashed through the first and last dot. One step (3 → 4) braced against the ideal step of 1 LSB: "step = 1.35 LSB, DNL[4] = +0.35"; code 4's vertical distance to the line arrowed: "INL[4] = +0.55 LSB". Fixed levels V = k + e, e = [0, 0.10, 0.35, 0.20, 0.55, 0.40, 0.25, 0] LSB (end points on the line, so Q_T = 1 exactly). | The two definitions as pictures: DNL is about a step, INL about a level and a line. The most asked-for picture of the topic. |
| 3 | `lines` | Figure 2 | The same levels. Panel A: the levels and both lines (end-point dashed, best fit solid). Panel B: INL against each line per code (two marker lines), each max \|INL\| labelled ("end-point 0.55 LSB", "best fit 0.3 LSB"). Computed (least squares). | p2's "three lines" and why a datasheet's end-point INL is larger than a best-fit INL of the same part. |
| 4 | `sum` | eq. after p4 | **Interactive.** DNL bars (top) and INL per code (bottom) on one code axis, ±1 LSB guides; arrows show INL[k] = INL[k−1] + DNL[k]. A slider "Move the level of code 4" (−1.6 … +1.0 LSB, step 0.05, default 0): DNL[4] and DNL[5] move by ±δ, INL[4] by δ, nothing else; readouts max \|DNL\|, max \|INL\|, RMS DNL and "monotonic" / "not monotonic at code 4" (below δ = −1.35 the step goes the wrong way, joining p6). | One level's error shows as a +/− pair of DNL and one INL bump; the running sum and the max and RMS figures become obvious by hand. |
| 5 | `offsetGain` | p5 | Ideal line (from bits and full scale) dashed, the measured end-point line solid; offset error arrowed at code 0; a dotted line parallel to the ideal through the measured code 0, gain error arrowed at the last code between it and the measured line. Analytical: offset +0.6 LSB, span +8 %. Values labelled in LSB and % FS. | The datasheet picture of offset and gain, and why both need the ideal line while INL and DNL do not. |
| 6 | `nonMono` | p6 | Panel A: 8 levels with code 5 below code 4 (DNL[5] = −1.4), the backward step in the "bad" colour, "DNL < −1 LSB: not monotonic". Panel B: a falling staircase, "monotonic, inverting (the N side of a pair)". Analytical. | What a non-monotonic step looks like, and that a falling transfer is not an error. |

### Topic 2: Every visit counts, and the error bars

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 7 | `visits` | p1 | Panel A: the readings of a 4-code staircase over time (runs: 1 up, 2 down, 3 up and partial; run bars on top as the Sweep chart draws them), each visit's first readings (settling) hollow and left out; the visits of code 2 in the accent. Panel B: code 2's visit means with their error bars and the pooled level (all settled readings) as a line with its band. Synthetic, seeded (synth.ts `rng`, `normal`): 12 readings a visit, 3 settling, white noise, a small offset per run. | R3 in one picture: a code is visited many times, apart in time, and all of it is used. Topic 3 p1 ("a run") refers to it too. |
| 8 | `blocks` | eq. after p3 | Two rows of 240 readings: white noise, and white plus slow noise; blocks of b = 16 readings with their means as short bars; each row's ratio "block means scatter 1.0× / 1.6× what white noise gives". Seeded. | Why σ/√n is too small with slow noise and what "batch means" means, without the equation. |
| 9 | `runTerm` | p4 | Five codes; per code three run means (one colour per run, tiny bars), the true level (×), and the pooled level with two bars side by side: without the run-to-run term (narrow, misses the ×) and with it (covers it). Seeded synthetic runs with a known truth. | The step from "bars too small" to the coverage numbers of p4. |

### Topic 3: Runs and drift

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 10 | `normalise` | p2 | Two runs of 8 codes, run 2 with +0.3 LSB offset and +4 % gain. Panel A "Pooled": each run's level − the pooled level per code (two sloped lines). Panel B "Normalised per run": the same after each run is fitted onto the pooled levels (both near 0, the shape left). Computed as chart/compareData's `runInl` does. | The two ways of combining runs, and what normalising takes away. |
| 11 | `topBit` | p4 | A 6-bit DAC, run 2 with the top bit's weight changed by 0.85 LSB. Panel A: run 2 − run 1 per code, a jump at code 32, with the best straight line (what normalising per run removes) dashed. Panel B: what is left after that line, and the bit-weight fit of the difference over it (top bit +0.85). | p4's point: drift that is not offset and gain, and how bit weights show it. |

The drift model of p3 (o(t), g(t), the visits around them, L at the middle) is BL475.

### Topic 4: Bit weights and major carries

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 12 | `weights` | eq. after p1 | A 3-bit DAC: per code a stacked bar of the weights of its bits that are on (one colour per bit, w₀ = 1.08, w₁ = 1.94, w₂ = 4.10 LSB), the bit pattern under each code, the ideal staircase as a dashed outline. Analytical. | Superposition made visible: each level is a sum of a few weights. |
| 13 | `carry` | eq. after p2 | A 4-bit DAC (dacLevels with bit errors, the top bit 0.45 LSB short): DNL bars per code, the major carry 7 → 8 in the accent labelled "0111 → 1000", the quarter carries 3 → 4 and 11 → 12 labelled lighter. | Why the largest DNL is at mid-scale, in one glance. |

### Topic 5: Averaging time and the Allan deviation

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 14 | `allan` | eq. after p2 | Panel A, log–log: σ(τ) of white noise (falls along the dotted 1/√τ guide) and of white plus slow noise (falls, levels out, rises), its minimum ringed "longer averaging no longer helps". Panel B: the batch-means ratio against m, 1 for white noise, rising above 1 for slow noise, the line at 1. Seeded series of 4096 readings, curves by arch.ts `allanCurve` on `allanGrid`. | The curve the analyser's Averaging chart draws, explained on a known case. |
| 15 | `resolution` | p4 | A bell curve of one reading's noise with ±σ and the 6.6 σ band, against the span; "effective log₂(span/σ) = 17.7 bits, noise-free log₂(span/6.6σ) = 14.9 bits" for span 6.25 V and σ 30 µV. Analytical. | What the two resolution tiles count. |

### Topic 6: ADC tests: histograms and steps

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 16 | `ramp` | eq. after p2 | **Interactive.** A 5-bit ADC (adc/synth.ts `adcLevels`, seeded, code 11 missing, one wide code). Panel A: code against input, the staircase with its uneven widths. Panel B: the ramp histogram, the ideal count H_ideal dashed, the two end bins grey "left out", the missing code's ▲, the wide code "wider code, more counts: DNL > 0". Slider "Samples" over 10³, 3·10³ … 10⁶ (default 10⁴): the histogram's noise shrinks; readouts measured max \|DNL\| against the true one and β₉₉ for this n (p5's formula turned around). | The code density test, and p5's "more samples, finer DNL", by hand. |
| 17 | `sine` | eq. after p3 | A 6-bit ADC, a sine slightly overdriving it (sineCodes, 10⁵ samples). Panel A: one period with the code levels faint behind it. Panel B: the bathtub histogram with the ideal arcsine counts (chart/adc.ts `idealCounts`) and the tall clipped end codes. | Why a sine's histogram is not flat and what overdrive means. |
| 18 | `stepped` | p6 | One transition of a 4-bit ADC with input noise σ = 0.25 LSB, a stepped input of 0.05 LSB steps (steppedAdc, seeded): the share of readings at code ≥ k against the input, the ideal noise curve, the ½ line and T[k] where they cross. | The ½ crossing that p6 says in words. |

### Topic 7: The assumed full scale

| No. | Id | After | What it shows; data; labels | Why it helps |
|---|---|---|---|---|
| 19 | `bit0` | p2 | A 6-bit DAC of 6.25 V full scale (dacLevels with bit errors): every step in mV against code, the bit-0 steps (even → odd) in the accent, the others faded; their median as a line "Q₀ = 97.8 mV"; "2⁶ · Q₀ = 6.26 V → 6.25 V (within 0.5 %)". Computed; the values are fullscale.ts `guessFullScale`'s. | Why only the bit-0 steps are used and how the full scale follows. |
| 20 | `lsbDef` | eq. after p5 | A 2-bit converter twice: IEEE 1241 (FSR in 4 parts, Q = FSR/2^N, the last level 1 LSB below FSR) and TI (levels at both ends of the range, Q = FSR/(2^N − 1)). Analytical. | A common confusion settled by one picture. |

### Rank (most helpful first) and build order

1 `anatomy` · 2 `lines` · 3 `sum` · 4 `visits` · 5 `ramp` · 6 `carry` · 7 `allan` · 8 `offsetGain` · 9 `weights` ·
10 `runTerm` · 11 `sine` · 12 `stepped` · 13 `topBit` · 14 `nonMono` · 15 `normalise` · 16 `lsbDef` · 17 `blocks` ·
18 `dacAdc` · 19 `bit0` · 20 `resolution`.

The page steps build them in this order (T2: 1–3, T3: 4–8, T4: 9–14, T5: 15–20), so if the phase stops early the
most helpful exist. The rank weighs how central the idea is to the analyser's results (INL, DNL, pooling, the ADC
test), how hard it is from text alone, and how often the page's hints and tiles link to that topic (`lines`,
`allan` and `bits` most, theoryTopics.ts).

## 3 Technique

Compared:

- **The analyser's canvas display lists** (chart/*.ts on plot/frame.ts, drawn by `lib/plotter/scene/canvas.ts`): the
  same look as the charts, but canvas text is not in the DOM (no screen reader, no selection, a repaint per language
  and theme, `useDsTheme` in every draw effect), each canvas needs a ResizeObserver and DPR handling, prints as a
  bitmap, and the builders are made for picks, hovers and legends, not for braces, arrows and bit patterns. Their SVG
  writer (`displayListSvg`) writes fixed colours (`parseColour` refuses `var()`), so a theme switch means a rebuild.
- **The plotter's / EM simulation's figure models** (`lib/emsim/figure/`): mm on paper for export; too heavy here.
- **Inline SVG drawn by React**, as the Smith chart's and the resistor lookup's theories do: text in the DOM in EN or
  NB, colours from CSS custom properties (a theme switch restyles without any JavaScript), vectors in print and at any
  zoom, `role="img"` with a text alternative, no layout code at run time, small.

**Chosen: inline SVG React components** (D67), from framework-free figure data in `lib/inl/theory/` (D69), with the
analyser's chart rules where they apply (design.md "Charts"): tick values by `lib/plotter/ticks.ts`, Inter for labels
and JetBrains Mono with tabular figures for ticks and numbers, the zero line emphasised, ±0.5/±1 LSB guides dashed
as the INL and DNL charts draw them, the plot area on `--pl-canvas` with `--pl-canvas-grid` grid lines, data colours
the analyser's log order of the per-theme Okabe–Ito sets (`DEFAULT_PALETTES` of `lib/ui/swatches.ts`: light, dark,
hc), the accent for "look here" and `--pl-bad` for a fault. Structure colours are `--pl-*` classes in a new
`styles/InlTheoryFig.module.css` (the token check holds: no raw colours in CSS); data colours are set as custom
properties `--fig-c0…` in the `style` of each figure from `DEFAULT_PALETTES[theme]` (`useDsTheme`), as
`components/Inl/format.ts` says data colours are drawn inline.

**Phone, layout, print.** Each panel is its own SVG with a fixed `viewBox` of 340 × 220 units and text of 11 units,
shown at `width: 100%` and at most 400 px, so text is never under 10 px at 390 px nor over about 13 px; a figure's
panels sit in a wrapping row (side by side when the column has room for two, stacked below that) above one
`<figcaption>`. No ResizeObserver and nothing measured at run time. SVG prints as vectors; a print stylesheet for the
theory is BL477.

**Accessibility.** `<figure id="inl-fig-<id>" data-fig>` with `<figcaption>` "Figure n. …"; each SVG `role="img"` and
`aria-label` its `.alt` words (what is shown and its point, not every number); the SVG's own text is hidden from
screen readers by the role. Sliders are `<input type="range">` with a visible label and `aria-valuetext`, outside the
SVG; readouts in an `<output aria-live="polite">`.

**Speed and size.** The data of all 20 figures is computed once, when the theory part first renders (memoised per
figure; a slider position caches its result), well under 30 ms in all on the workstation, the ramp slider's 10⁶
samples included (well under the 150 ms after which a wait must be shown). A theme or language switch recomputes
nothing. The figures are in the part `theory`, never in B-JS; the part's growth is measured (D72).

## 4 Numbering and references (D70)

`BLOCKS` gains a third block, `{ fig: '<id>' }`. The figure number is its order of appearance through the topics (one
counter over `THEORY_TOPICS`), so moving a figure renumbers everything. A paragraph refers to a figure by a
placeholder `{fig:<id>}` in its words (EN and NB), replaced at render by a link "Figure n" / "Figur n" to
`#inl-fig-<id>`; placeholders that name no figure fail a unit test, and EN and NB carry the same placeholders. Ids
start `inl-fig-`, never `inl-theory-`, so useTheoryTab.ts' listener (`a[href^="#inl-theory"]`) leaves them to
Theory.tsx's own in-page link handler, which scrolls the view, focuses the figure and, if the figure's topic is
folded, opens it first. Paragraphs that get a reference: 1 p1, p2, p3, p4, p5, p6; 2 p1, p3, p4; 3 p1 (Figure 7),
p2, p4; 4 p1, p2; 5 p1, p4; 6 p2, p3, p5 (Figure 16's slider), p6; 7 p1, p5.

## 5 Checks (D72)

- **Unit tests** (`lib/inl/theory/*.test.ts`, run by `npm test`): every figure's data against lib/inl's own
  functions on the same input: `linearityTruth` and `linearityTable` (anatomy, lines, sum on a grid of slider values,
  offsetGain with a typed ideal, nonMono), `poolLevel`/the levels stage's visit SE (visits, blocks, runTerm), `runInl`
  (normalise), `fitBitWeights`/`tableBitWeights` (weights, topBit), `carrySteps` (carry), `allanCurve` (allan),
  `rampLevels`, `analyseHistogram`, `Z99` (ramp, β₉₉), `idealCounts`, `sineLevels` (sine), `steppedLevels` (stepped),
  `guessFullScale` (bit0), arch.ts `resolution`'s formula (resolution); every label's number equals the data's; a
  hash of each figure's data rounded to 1e-9 is the same on Node 22 and 26 (powers of ten by `exp10`, as ticks.ts);
  the registry's ids, numbers and placeholders agree in EN and NB.
- **Independent computation** (`npm run check`): the `allan`, `ramp`/`sine` and `lines` data through `ref.py`'s
  numpy code (`arch`, `adc`, linearity) where ref.py takes that input as it is.
- **Browser, area `theoryfig`** (`scripts/harness/inl/ui-theoryfig.mjs`, made in T2 with the figure ids of each step
  added later): at 1440×900 and 390×844, EN and NB, every expected figure there once, numbered 1…n in document order,
  with a caption and an accessible name; no SVG text under 10 px rendered; no figure wider than the column and no
  sideways scroll at 390; every "Figure n" link names an existing figure of that number and moves the view to it
  (also from a folded topic); the numbers drawn (`data-v` on their labels) equal a reference JSON the harness writes
  from the engine in Node; the sliders by keyboard change the readouts and `aria-valuetext` (the "not monotonic"
  readout at the low end of `sum`); in Light, Dark and High Contrast every SVG text ≥ 4.5:1 and every data stroke
  ≥ 3:1 against the plot area, and the data colours change with the theme without a reload; no console error and no
  request outside the site. Area `a11y` runs axe on the theory with its figures in the three themes; area `theory`
  keeps passing (its 18 equations and citations unchanged).
- **Size**: B-JS unchanged (area `bjs`); the part `theory` grows by at most 35 kB gzip over T2's measured baseline
  (D72), measured by area `theoryfig` from the chunks the Theory tab's opening fetches.
- **Looked at**: each page step takes one shot of its figures per theme at 1440 and 390 and looks at them.

## 6 Later

- **Export (phase 10, mention only).** The figures are SVG in the DOM from framework-free data, so the Export tab
  could offer them later (serialised with the colours resolved, or redrawn from `lib/inl/theory/` at a print size);
  nothing in phase 9 depends on it (BL478).
- **The FFT tool's theory** has no figures yet (`components/Fft/TheoryWorkspace.tsx`); the kit
  (`components/Inl/theoryFig/Kit.tsx`, `lib/inl/theory/frame.ts`) is written so it could move into a shared studio
  kit later (BL479, with BL464), after the FFT coordinator agrees.

## Decisions

| ID | Decision | Status | Reason |
|---|---|---|---|
| D66 | **Twenty figures in the theory** (R27): the figures of §2, numbered 1–20 in reading order, at least one per topic, each after the block that first needs it, built in the rank order of §2 (T2: ranks 1–3, T3: 4–8, T4: 9–14, T5: 15–20); all from synthetic or analytical data on small converters with fixed values or seeds, errors drawn larger than real ones and the captions saying so where it matters; never the visitor's or the owner's data; the drift model's figure is BL475 | Chosen 2026-12-10 (T0) | Every paragraph that describes something one would draw gets a picture; small converters keep every code readable at 390 px; the theory stays the same for everyone and needs no file |
| D67 | **Inline SVG drawn by React** for the figures, not the canvas display lists: components in `components/Inl/theoryFig/` on a small kit (`Kit.tsx`: `Fig`, `Panel`, `Axes`, `Stairs`, `Bars`, `Brace`, `Arrow`, `Label`, `usePaletteVars`), the analyser's chart rules where they apply (ticks by `lib/plotter/ticks.ts`, Inter labels, JetBrains Mono tabular numbers, emphasised zero line, dashed ±0.5/±1 LSB guides, plot area on `--pl-canvas`); structure colours as `--pl-*` classes in `styles/InlTheoryFig.module.css`, data colours from `DEFAULT_PALETTES[theme]` as inline `--fig-c*` properties by `useDsTheme`, in the analyser's log order | Chosen 2026-12-10 (T0) | Text in the DOM in EN and NB, a theme switch without JavaScript, vectors in print, real text alternatives, no resize code; braces, arrows and bit patterns are easy; the Smith chart and resistor lookup do the same; the display lists' SVG writer fixes colours and the canvas hides text from screen readers |
| D68 | **Layout and access**: each panel an SVG of `viewBox` 340 × 220 with 11-unit text at `width: 100%`, at most 400 px (text 10–13 px at every width from 390 px); a figure's panels in a wrapping row (side by side when two fit, stacked below), one `<figcaption>` "Figure n. …" under them; `<figure id="inl-fig-<id>" data-fig>`, each SVG `role="img"` with `aria-label` from `inl.th.fig.<id>.alt`; words in `lib/ui/i18n/inlTheoryFig.ts` and `inlTheoryFig2.ts` (EN and NB, registered with the theory's words) | Chosen 2026-12-10 (T0) | Fixed view boxes need no measuring at run time and keep text readable on a phone; one caption per figure keeps the numbering simple |
| D69 | **Figure data in `lib/inl/theory/`**, framework-free: `frame.ts` (scales, ticks, path strings, number formats per locale) and per-topic modules (`linesFig.ts`, `poolFig.ts`, `bitsFig.ts`, `noiseFig.ts`, `adcFig.ts`, `fullscaleFig.ts`) with `figures.ts` (the registry: id, topic, rank, the block it follows, interactive or not); computed when the theory first renders, memoised, with lib/inl's small pure functions (synth.ts `rng`, `normal`, `dacLevels`, `linearityTruth`; arch.ts `allanCurve`, `allanGrid`; adc/synth.ts and adc/histogram.ts), and checked by unit tests against the full engine (linearityTable, poolLevel, runInl, fitBitWeights, carrySteps, analyseHistogram, idealCounts, steppedLevels, guessFullScale) and by hashes the same on Node 22 and 26 | Chosen 2026-12-10 (T0) | Every number on a figure is the analyser's own; the full engine stays out of the theory part while the tests still compare against it; the data module can later feed the Export tab (BL478) |
| D70 | **Numbers and references**: a block `{ fig: id }` in Theory.tsx's `BLOCKS`; numbers counted in reading order; `{fig:<id>}` placeholders in the paragraphs' words (EN and NB the same) become "Figure n" / "Figur n" links to `#inl-fig-<id>`, handled by Theory.tsx's in-page link handler (scrolls the view, focuses the figure, opens a folded topic first); ids never start `inl-theory-` | Chosen 2026-12-10 (T0) | Numbers never go stale when a figure moves; useTheoryTab.ts stays untouched |
| D71 | **Two interactive figures only**: `sum` (move code 4's level, −1.6 … +1.0 LSB) and `ramp` (samples 10³ … 10⁶); a labelled range input with `aria-valuetext` and a polite live readout; the state is the figure's own (not in the link, the session or undo), and the default position draws what print and the harness see; every other figure static | Chosen 2026-12-10 (T0) | These two teach what a static picture cannot (a level's error moving DNL in a pair and INL once; the histogram's noise against the samples, p5's formula); more interaction waits for the owner (BL476) |
| D72 | **Checks and budget**: unit tests of every figure's data against the engine; ref.py's numpy for `allan`, the histogram and the lines; a browser area `theoryfig` (count, numbering, names, text ≥ 10 px, no overflow at 390, links, drawn numbers equal to the engine's, sliders by keyboard, contrast ≥ 4.5:1 text and ≥ 3:1 marks in Light, Dark and HC, theme switch, EN and NB); axe on the figures in area `a11y`; B-JS unchanged; the part `theory` at most 35 kB gzip larger than T2's baseline; the data of all figures in under 30 ms on first render | Chosen 2026-12-10 (T0) | The owner does not review figures; their numbers, legibility and contrast must be checked by machine as the charts are |

## Questions (the default is taken; none stops the work)

1. Errors drawn larger than real on small synthetic converters, not the owner's DAC: default yes, said in the captions
   (figures on the visitor's own log are BL476).
2. Two interactive figures (`sum`, `ramp`), the rest static: default yes.
3. Twenty figures, built in rank order: default all twenty; the phase can stop after any page step with the most
   helpful ones done.
4. Figures follow the site's theme (Light, Dark, High Contrast) rather than always white like paper: default follow
   the theme.
5. Should the FFT tool's theory take the same figure kit later (BL479)? Default: later, with the FFT coordinator.

## Backlog (for the coordinator to move to docs/backlog/)

- **BL475** The drift model's figure (topic 3 p3): o(t) and g(t) with their bands over hours, the visits around
  them, L taken at the middle of the span.
- **BL476** More interaction in the theory after the owner has used `sum` and `ramp` (the sine's overdrive, the noise
  mix of the Allan figure), and figures redrawn on the visitor's own log ("show this on my data").
- **BL477** Printing the theory: a print stylesheet for the Theory tab (the view is a scrolling layer today), the
  figures in the light look on paper.
- **BL478** The theory's figures in the Export tab (phase 10), as SVG with the colours resolved or redrawn from
  `lib/inl/theory/` at a print size.
- **BL479** A shared studio theory-figure kit for the FFT tool and the plotter (with BL464), after the FFT
  coordinator agrees.

## For the coordinator to merge

- plan.md "Phases and status": phase 9 rows T0 (done), T1a, T2, T3, T1b, T4, T5, T6 from
  [milestones-6.md](milestones-6.md); the R27 row already points there.
- decisions-2.md: D66–D72 above.
- docs/backlog/inl-dnl-2.md (or the current file) and BACKLOG.md's next free id: BL475–BL479.
