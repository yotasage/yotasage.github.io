# Notes from step D3 (R6 display precision)

## What was built

- **Engine** (`lib/calc/display.ts`): `NumberFormat` `{ notation, digits, decimals }` with notations `auto`, `eng`,
  `sci`, `fixed`; `DEFAULT_NUMBER_FORMAT` (Auto, 6 digits, 2 decimals), `FULL_PRECISION_FORMAT` (Auto, 15 digits),
  `normalizeNumberFormat` (unknown notation → Auto, digits clamped to 3–15, decimals to 0–12), and the module-level
  setting `setDisplayFormat` / `getDisplayFormat`. `formatRealNumber` / `formatRealLatex` take a `FormatSpec`: nothing
  means the setting, a number means Auto with that many digits (the engine's own fixed-precision texts: the AST printer's
  8 digits, the layouts' 10-digit Notebook payload), an object is used as given. `FormatOptions` (value.ts) and
  `SmartFormatOptions` gained `format`; `chooseSmartUnit` gained `unprefixed`. `formatValueCopyText` (value.ts) is the
  copy text; `TSV_DIGITS` (15) and `formatValueTsvText` (tsv.ts) the tables' cells.
- **Storage**: `smartcalc.v1.numberFormat` (`loadNumberFormat` / `saveNumberFormat`); each history item also stores its
  exact `value` (`CalcValue` as JSON, every bit of a double kept), checked on load by `isStoredCalcValue` (a broken one
  is dropped, the item kept). Items saved before D3 show their stored `resultText`.
- **Page**: `components/Calculator/DisplaySettings.tsx` beside the workflow tabs (Notation and Digits, "Decimals" in
  Fixed, both as lists), EN/NB words `calc.display.*`, styles `.stripControls`, `.displaySettings`, `.displayField`
  in `Calculator.module.css`. Fits at 320 px (`scrollWidth` 320 measured).
- **Checks**: `scripts/harness/calc/check-format.mjs` (9 checks, in `npm run check`).

## Decisions

- **A module-level setting, set by the page at the top of its render** (`setDisplayFormat(numberFormat)` before any view
  renders), rather than an option threaded through `evaluateInput`, `evaluateNotebook`, `evaluateVariableSet`,
  `solveLayout`, the hints and `ResultDisplay`: formatting is reached from about 25 call sites through four layers, and
  every one would need the option for no gain. Memoised results recompute because the page lists `numberFormat` in the
  `sharedVars`/`evaluatedVars` memo and in `evalEnv`, whose new identities remake the Notebook, layout and Hybrid/Quick
  results; the tape formats its stored values at render. The page resets the setting to the default on unmount, and the
  harness sets and resets it per check.
- **Engineering** changes only numbers outside [1, 1000): values with a prefixed unit already are engineering (the
  prefix is the exponent), so `4.7 kΩ` stays; dimensionless numbers, levels and base-unit fallbacks get exponents of 3
  (`50e−3`, `177.288e−3 dB`, `q` = `160.218e−21 C`); no `e0`.
- **Scientific** shows the unprefixed unit (`4.7e3 Ω`, `2.5e−3 kg`, `5e−6 m²`, `2e−3 m³`), since a prefix and an
  exponent would say the scale twice; it always has an exponent (`4.7e0`), except zero (`0`). A unit chosen with
  `in` and levels, temperatures and angles keep their unit.
- **Fixed** uses the auto-chosen unit with exactly that many decimals (`100.00 MHz`, zero `0.00`); a non-zero value
  that would round to zero, or one of 10^15 or more, gets a mantissa with that many decimals and an exponent
  (`1.60e−19 C`), so nothing non-zero shows as `0.00`.
- **Copies keep every digit** (R6): the result's Copy, the tape's Copy and a Notebook line's copy give the value at 15
  significant digits in Auto's unit (`159.154943091895 kHz`), whatever the display; before D3 they copied the 6-digit
  text, which lost data. Copy LaTeX copies the LaTeX as shown (it goes into a document). Symbolic results copy as shown.
- **The Excel tables** (Variables' Copy table and the Notebook's TSV) were 6 digits; they now use 15 (`TSV_DIGITS`) in
  Auto with the auto-chosen unit, whatever the display. The `tsv.ts` functions keep their 6-digit default (the existing
  harness checks call them so); the page passes `TSV_DIGITS`.
- **Variables' stored expressions** never used display text for values (`serializeValueForStorage` writes full
  precision and ignores the setting), so nothing changed there; the harness confirms it under four formats.
- A changed setting makes a new result object, so a conversion chip chosen on the current result resets to Auto.

## Notes for D5 (Examples, Guide)

- The Guide could mention the Display setting: `100 MHz + 10 Hz` shows `100 MHz` at 6 digits and `100.00001 MHz` at 9;
  `4.7 kOhm` in Scientific is `4.7e3 Ω`; `0.05` in Engineering is `50e−3`; `1/3` in Fixed with 2 decimals is `0.33`.
- Examples are computed live; they show in the visitor's current display format, so an example card's expected text
  should not be hard-coded in tests without setting the format first.
