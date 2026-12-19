# D5b: the Guide covers Round 2, hint labels translated, results at 320 px (2026-12-19)

## What it built

- **Guide**: the entries moved from `GuideView.tsx` into `lib/calc/guide.ts` (`GUIDE_SECTIONS`, framework-free, so the
  harness checks them). Four new sections: Prefixes, resistor code & roots (`3 aF`, `10 as + 5 fs`, `4k7 Ohm`, `4R7`,
  `10R` with the spaced/unspaced rule, `√2 * 230 V`, `sqrt(4*k_B*300 K*1 kOhm)`, `10 nV/rtHz * sqrt(1 MHz)`); Number
  bases, brackets & more units (`0xFF + 0b1010`, `255 in hex`, `42 to bin`, a conversion in brackets, `mph`, `Mbps`);
  RF helpers & relative levels (`0 dBm` and its 50 Ω hints, `dBi`, `gamma`, `vswr`, `vswr2gamma`, `rl`, `ml`); Display,
  Notebook & Examples (`100 MHz + 10 Hz` with the display setting, the Lines / Plain text switch with an RC sheet,
  and "Open Examples"). 47 entries. Words in `lib/ui/i18n/calculatorGuide.ts` (EN and Bokmål; `calculator.ts` is at
  33 kB, so it got no more).
- A Guide entry has a `target`: the bar (as before, through `handleSendToCalculator`), `notebook` (`handleTryNotebook`
  in `pages/calculator/main.tsx` adds the sheet below the visitor's own, never replacing it) or `examples`
  (`handleOpenExamples` opens the tab).
- **Hint labels**: `CompanionHint` has a `key` (`HintKey`, 24 keys; `HINT_LABELS` holds the English labels, still in
  `label` for the harness and anything outside the page). `ResultDisplay` and the Examples cards show
  `t('calc.hint.<key>')`; the Equation Layouts' readout goes through `ResultDisplay`, so it follows too.
- **320 px**: `.resultValueWrap` has `flex: 1 1 15rem`, so the Copy buttons go below the value instead of squeezing it;
  `.resultPrimary`, `.hintVal` and `.tapeRes` use `word-break: normal; overflow-wrap: break-word` (wrap at spaces, only
  a token wider than the line, such as a 53-bit binary, breaks); `.resultMathPreview` scrolls sideways (it did before,
  but was squeezed) with a thin scrollbar and a scroll shade at the edge that has more (`background-attachment:
  local`/`scroll` gradients on `--ds-well`); `.tapeMain` has `flex: 1 1 11rem`, so a tape row's actions go below.

## Checks

- `scripts/harness/calc/check-guide.mjs` (7 checks, in `npm run check`): sections and words in EN and NB, every Round 2
  feature has an entry, every bar entry evaluates in order as the Hybrid would (assignments stored, `ans` the last
  value), the Notebook sheet's lines, every "→ result" in the EN and NB words equals the readout at the default display
  format, results against hand-worked values (aF, as, 4k7, √, kTB density, hex/bin, dBm sum, mph, Mbps, Γ, VSWR, RL, ML,
  `10R` vs `10 R` with a variable R), and every hint key with its EN label and NB words, seen for some value.
- Browser (dev server 3061, Edge, 320 px): `1 / (2 * pi * 10 kOhm * 100 pF)` and `0 dBm` in Hybrid and Quick Bar (also
  in Fixed 2) give no number split over two lines, `scrollWidth` 320; a long formula scrolls in its box (493 px in
  226 px) without page scroll; hint labels Norwegian with `site.lang = nb` (Lineær effekt, V rms i 50 Ω, Periode (T),
  Vinkelfrekvens (ω), on the Examples cards too); the Guide's nine sections in both languages; the Notebook entry adds
  its sheet (no errors), Open Examples opens the tab; no page errors.

## For later

- The Guide's older entries "Evaluates using stored R and C" and `ans * 2` need the entries above them committed first
  (as before); a Try only fills the bar.
