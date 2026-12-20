# Step K20: the theory (BL421, BL477, BL482, BL480, BL481, BL408; BL475 left for K20b)

Done 2026-12-20 on `inl-dnl-3` by one agent beside K18b: 845c9afd (BL421, BL477, BL482), then BL480 and these notes. No plotter, studio or K18b file changed.

## What the visitor gets

- **BL421.** Each figure of the Results rail has a paragraph of its own at the end of its topic in the theory, under
  "The figures in the Results panel" / "Tallene i Resultater-panelet": a title, its formula (KaTeX, 23 of the 30) and
  what it is and how to read it, in English and Norwegian. The rail's "i" now opens the Theory tab at that paragraph
  (`#inl-theory-<topic>-<part>`, its title focused, held in place while figures above it arrive), and its tooltip
  names the figure ("What “Max |DNL|” is and how it is worked out"); the label's dotted link still opens the topic.
  The picked code and the pair's common mode, which had no "i", have one now. A reload on such a hash opens there;
  Back, Escape and the tabs return as before. 30 paragraphs: lines (LSB, line at code 0, offset, gain, max |DNL|,
  max |INL|, RMS DNL, monotonic, limits, missing codes, the picked code, common mode), pooling (readings, levels), runs
  (runs used), allan (effective resolution), adc (input, max |DNL|, max |INL|, missing, sine amplitude and offset,
  ends, input range and steps, LSB, RMS DNL, β₉₉, samples, gain error, the picked code), fullscale (offset and gain
  against the assumed line). The words restate what the page computes (the engine's own definitions, read in
  `lib/inl/linearityTable.ts`, `limits.ts`, `arch.ts`, `adc/gain.ts`, `adc/density.ts`); they cite nothing new.
- **BL477 + BL482.** Printing the Theory tab gives the theory alone on paper: the title bar, the analyser, the
  contents, Back and Print are left out, the view stops scrolling and runs over pages, topics, equations, paragraphs
  and figures are not split. A print from the browser's menu (`beforeprint`) opens every topic, asks for every figure
  and switches to the light look, which `afterprint` gives back. A new **Print** button under the contents (and Ctrl+P
  on the tab) first draws all twenty figures, saying "Drawing the figures for print: n of 20" after 150 ms, then
  prints. (A menu print only gets the figures whose chunk has loaded in time: the browser does not wait.)
- **BL480.** `lib/inl/theory/figCheck.ts` checks every figure by machine: a Y tick word that reaches the rotated axis
  word (`tickWordProblems`), and a word whose box a drawn grid line crosses (`gridProblems`). It found three real
  ones, now fixed: runTerm's "−0.25" tick (Y ticks every 0.2 now), the Allan figure's legend on the log grid's lines at
  1 and 2 (moved up 2.5 units), and the ramp figure's counts at 10⁶ samples ("25 000" ticks into the axis word, a word
  on a grid line: the counts' plot starts 10 units further right and its bars' baseline is its zero line, no grid).
  check-theoryfig also walks every slider position of `ramp` and `sum`.
- **BL481.** New theory words are in `lib/ui/i18n/inlTheoryParts.ts` (18 kB); inlTheoryFig2.ts is unchanged at
  28.9 kB.

Goldens changed on purpose: the figure hashes of `runTerm`, `allan`, `ramp` and `ramp-1e6` in
`lib/inl/theory/figures.test.ts` (BL480 above); no other.

## Checks

- `node check-theoryfig.mjs`: all pass, with the BL480 synthetic case (a "−0.25" tick and a word on a grid line are
  found) and every ramp and sum slider position clean. Unit tests: `lib/inl/theory/figCheck.test.ts` (new) and the
  theory's tests pass.
- `npm run ui -- --area theory,theoryfig,a11y,bjs` (2026-12-20, beside K18b): areas a11y and bjs pass, **B-JS 110.2 kB**
  (≤ 111; 109.7 after K16: the rail's new word and `tilePart`); the part `theory` 116.8 kB gzip (≤ 138.8). The first
  run's three failures were the checks' own (the parts are 30, not 32; ADC "i"s share paragraphs; a fold's toggle
  still queued at `beforeprint`, now also opened in the page); theory and theoryfig then passed, but for one contents
  entry's focus under load (area theory alone then passed, 29 checks). typecheck passes; check:repo fails only on
  K18b's raw colour in InlExportTab.module.css (known).
- Looked at: out/theory-print.pdf (17 A4 pages, downscaled: light look, figures drawn, no title bar or contents) and
  the shots in Light and Dark at 1000 px.
- ui-theory.mjs: every "i" opens its figure's paragraph (title focused, hash, one entry pushed, each way back),
  `#inl-theory-adc-beta` on a reload, the 30 paragraphs in EN and NB with their formulas drawn and no KaTeX error.
- ui-k20.mjs (area theoryfig): beforeprint/afterprint, Print and Ctrl+P (window.print stubbed), print media, the PDF
  `out/theory-print.pdf`, shots `k20-parts-light.png`, `k20-parts-dark.png`, `k20-print-button-nb.png` (1000 px).

## BL408: the sources (for the owner)

None of the web sources is in `references.bib`, so nothing new is cited; add them to cite them. Read directly on
2026-12-20:

- **S7** (read): I. Tsemenko, "DMM integral non-linearity performance testing (INL)," *xDevs.com*, created Jul. 18,
  2018, modified Oct. 10, 2024. [Online]. Available: https://xdevs.com/guide/inlperf/ (canonical
  https://xdevs.com/article/inlperf/). It does describe stepped sweeps with a soak time per step, the median of a few
  readings, INL against a best-fit polynomial, in ppm (of a 10 V or 1 V span).
- **S8** (read): MathWorks, "DAC DC Measurement," *Mixed-Signal Blockset* documentation, R2026b (block introduced in
  R2020a). [Online]. Available: https://www.mathworks.com/help/msblks/ref/dacdcmeasurement.html. It measures offset
  error, gain error, INL and DNL by the end-point and the best-fit method. **It does not say that the best-fit INL is
  never larger than the end-point INL** (research.md's "may be cited for"); it says only that best fit gives "a lower
  value of linearity error". So that claim stays uncited, and the theory's words do not make it (BL421's max |INL|
  paragraph says "usually smaller").
- **S10** (not found): the Analog Devices wiki page on the AD5791 and a 3458A script; the guessed URL
  https://wiki.analog.com/resources/eval/user-guides/ad5791 gives 404. The owner's exact URL is needed.
- **S11** (not found): S. Arar, "ADC Linearity Testing: the Sinusoidal Histogram Method," *All About Circuits*,
  2023-10-20; the URL guessed from the title gives 404. The exact URL is needed to check the sine density.
- **For the Allan bounds (K7):** W. J. Riley, *Handbook of Frequency Stability Analysis*, NIST Special Publication
  1065. Boulder, CO, USA: National Institute of Standards and Technology, Jul. 2008, doi:10.6028/NIST.SP.1065 (Table 5,
  the EDF formulas); and W. J. Riley and C. A. Greenhall, "Power law noise identification using the lag 1
  autocorrelation," in *Proc. 18th European Frequency and Time Forum (EFTF 2004)*, Guildford, UK, Apr. 2004 (the
  venue as best known here: check it against the paper before adding it).
- IEEE 1241-2023 §6.2 and IEEE 1658: the owner's to obtain (backlog-sweep.md, question 3).

BL408 stays open for these.

## Left: BL475 (for a step K20b)

The drift model's figure (topic 3 after `runs.p3`'s equation): o(t) and g(t) with their bands over hours, the visits
around them, L at the middle of the span. Not started. It needs: a data module (`lib/inl/theory/driftFig.ts`, from
the drift engine on a synthetic log, `figCanon` hash), a view in a Fig*.tsx with its group in `figViews.ts`
(`FIG_DRAWN`, `FIG_GROUPS`), its entry in `figures.ts` (21 figures: the registry test, `figNumbers`, check-theoryfig's
`DRAWN_FIGS` and the reference file, area theoryfig's counts) and `figHeads.ts`, a `{ fig: 'drift' }` block in
Theory.tsx, and its words in a new `inlTheoryFig3.ts` (EN, NB), added to `writeFigRef`'s word files and
`THEORY_FIG_FILES`.

## For the coordinator to merge

Module maps (`modules-page-theory.md`):
- theoryTopics.ts (K20, BL421): `THEORY_PARTS` (per topic, the Results figures' paragraphs), `TheoryPart`, `partId`,
  `partHref`, `tilePart(k, assumed)` (offset and gain against an assumed line → `fullscale-assumed`; `cm`, `missing`,
  `pick` → lines), `adcTilePart(k)` (max-dnl → dnl, max-inl → inl, amplitude and offset → sine, steps → range).
- ResultsRail.tsx `Row` (K20): prop `part`; the "i" (`inl-rail-info`, `data-topic`, `data-part`) links to
  `partHref(part)`, labelled `inl.rail.infoFig` {name}; the label's TermLink keeps the topic.
- useTheoryTab.ts (K20): `theoryTarget(hash)` → `{ topic, part }`, `theoryHash` from it; `TheoryAt.part`; `show(topic,
  from, part)`; the hash written is `#inl-theory-<topic>-<part>` while a part shows (module `shownPart`).
- TheoryTab.tsx: passes `part` to Theory.tsx, `data-part` on the view.
- New [theoryParts.tsx](../../components/Inl/theoryParts.tsx) (K20, BL421): `TheoryParts({ topic })` at the end of
  each topic's body: `section` `inl-theory-parts` (`h4` `inl.th.parts`), per part `section#inl-theory-<topic>-<part>`
  (`data-part`, `h5` tabIndex −1, the formula `inl-theory-part-eq`, the words `p[data-key=pt.<topic>.<part>]`); the
  formulas in its `EQ`.
- Theory.tsx (K20): prop `part` (scrolls to the paragraph, focuses its `h5`, `holdPlace`); BL477/BL482: `PLACED`,
  `drawnFigs`, `lightForPrint`, `printAll` (opens every topic, `requestFig` of each, waits for all drawn or a failure or
  30 s, the count `inl-theory-print-wait` from 150 ms with "about n s left" past 1 s, then `window.print()`), the
  button `inl-theory-print` in the contents `nav`; `beforeprint` (flushSync: every topic open, every figure requested;
  the light look) and `afterprint` (the look back); Ctrl/⌘+P on the tab → `printAll`.
- styles/InlTheory.module.css (K20): `.parts`, `.part`, `.print`, `.printWait`, and `@media print` (gated by
  `html:has([data-theory-body])`: everything but the view and its ancestors `display: none`, the ancestors static and
  unclipped, `.view` static; `.contents`, `.back`, `.print` hidden; `break-inside: avoid` on equations, paragraphs and
  figures).
- Words: `inl.th.parts`, `inl.th.print`, `printTitle`, `printWait`, `printWaitLeft`, `inl.th.pt.<topic>.<part>.t|.p` in
  the new [lib/ui/i18n/inlTheoryParts.ts](../../lib/ui/i18n/inlTheoryParts.ts) (EN and NB), registered by
  lib/ui/i18nRegister/inlTheory.ts and listed in lib/ui/translations.ts; `inl.rail.infoFig` in inlRail(Nb).ts.
- lib/inl/theory/figCheck.ts (K20, BL480): `tickWordProblems(id, plot)`, `gridProblems(id, plot, item, where)`,
  `Y_WORD_X`, `Y_TICK_GAP`, `Y_WORD_ROOM`, both run by `figProblems`; test `figCheck.test.ts`. poolFig.ts runTerm's Y
  ticks every 0.2; noiseFig.ts allan's legend `ly` −36.5; adcFig.ts ramp panel B on `rb` (x + 10) with `zeroAt`.
- `modules-harness-ui*.md`: [ui-k20.mjs](../../scripts/harness/inl/ui-k20.mjs) `k20Print` (area theoryfig, called by
  ui.mjs after `areaTheoryFig`); ui-theory.mjs: `state().focusPart`, `setLang`, `eachLink` with `data-part` (returns
  `parts`), the parts' hash and words check; check-theoryfig.mjs: the BL480 synthetic case and the slider walks.

Backlog: BL421, BL477, BL482, BL480 and BL481 to done (K20); BL475 → K20b; BL408 stays open with the findings above.
backlog-sweep.md: K20 done but BL475 (K20b) and BL408's owner parts.
