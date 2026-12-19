# D5a: the Examples tab, sample buttons removed (2026-12-19)

## What it built

- **R1**: the Notebook's sample buttons (RC & RF filter, Phasors & dBm, Calculus) and the Quick Bar's eight example chips
  are gone (with their words `calc.notebook.sample*` and the `.quickExamples` style). The Hybrid view's insert chips,
  the Notebook's Lines / Plain text switch, Copy sheet and Clear stay. `DEFAULT_NOTEBOOK_TEXT` is still the first-visit
  sheet.
- **R2**: `components/Calculator/ExamplesView.tsx` (styles `styles/CalculatorExamples.module.css`) replaces the shared
  `ExamplesGallery` in the `examples` panel (the shared one is unchanged). 40 cards in seven sections (Units &
  conversions 9, Electronics 6, RF & decibels 8, Complex numbers & phasors 4, Calculus 3, Number bases & resistor code 4,
  Notebook sheets 6). Each card has a title, a short description, a read-only readout and "Open in Hybrid / Notebook /
  Quick Bar →". The readout shows the variables' assignments (Hybrid examples), the input typeset and "= result"
  typeset, and for a few examples (`showHints`) up to four companion hints; a Notebook example shows every line typeset
  with its result, comments muted, inside a box of at most 16.5rem that scrolls (focusable, `role="region"`).
- **Content** (`lib/calc/examples.ts`, still the single source): the six old examples (the series-RL one now with
  units: 50 Ω, 1 MHz, 10 µH; the two Notebook ones no longer load variables into the Variables table), the three old
  Notebook samples (`NOTEBOOK_PHASOR_TEXT`, `NOTEBOOK_CALCULUS_TEXT`, and `DEFAULT_NOTEBOOK_TEXT`), all eight Quick Bar
  chips as Quick Bar examples, and the Round 2 features: atto (`100 nA * 1 ns` = 100 aC), conversion in brackets, mph,
  kWh, Mbps, torque, rpm → rad/s, junction temperature in K/W, nV/√Hz noise, dBm sums, dBi/dBc, `gamma`/`vswr`/`rl`/
  `ml`/`vswr2gamma`, kTB in dBm, Γ of a complex load, hex and bin, resistor code `4k7`/`4R7`, and a new op-amp noise
  sheet.
- `lib/calc/exampleReadout.ts` (`evaluateExample`) works each example out with the engine (`evaluateVariableSet`,
  `evaluateInput`, `evaluateNotebook`); nothing is hard-coded, and the results follow the display setting.
- Words: `lib/ui/i18n/calculatorExamples.ts` (EN and Bokmål), registered with the calculator's words; the old
  `ex.calc.*` keys left `toolExamples1.ts`. Every key is now `ex.calc.<id>.title|desc`, the tag key is the section's
  name (`ex.calc.sec.<section>`), so `lib/toolExamples/presets.test.ts` needed no change.

## Decisions

- **No work on page load**: the page mounts `ExamplesView` only once the Examples tab is first opened, and it stays
  mounted (hidden) after. The readouts are memoised per display format; KaTeX per `SafeKatex`.
- **`content-visibility: auto` on the cards**: in the dev server, laying out all 40 cards of MathML took ~100 ms on top
  of ~46 ms of React rendering; with it, only cards in view are laid out. Measured (dev server, Edge, from the click to
  two frames later): 113–115 ms at 1280 px, 75–96 ms at 320 px; a second opening 31 ms. The engine's work for all 40
  examples is ~5 ms warm (~15 ms cold) and their 163 KaTeX renders ~6 ms (Node).
- A card opens its example on a click anywhere (not while text in it is selected), and through its button for the
  keyboard. Opening scrolls the page to the top. A Notebook example replaces the sheet, as the old samples did.
- The hint labels are still the engine's English ones; translating them is D5b.

## Checks

- `scripts/harness/calc/check-examples.mjs` (12 checks, in `npm run check`): the catalogue (40 examples, sections,
  workflows, EN/NB words), the former samples and chips present, every example and all 44 Notebook result lines
  evaluate without an error, the readout follows a Scientific display setting, and results against hand-worked values
  (RC, kinetic energy, mph, aC, kWh, Mbps, torque, rpm, wavelength, dBm sum, dBi/dBc, VSWR, RL, ML, kTB, series RL,
  complex parallel and Γ, ∫sin², hex/bin, 4k7, link budget, buck losses, op-amp noise).
- Browser (dev server 3061, Edge): no rendering before the tab, 40 cards without errors, Hybrid/Notebook/Quick Bar
  examples load into their workflow (button, card click and keyboard Enter), no sample buttons or chips left, no
  sideways scroll at 320 px, no page errors.
