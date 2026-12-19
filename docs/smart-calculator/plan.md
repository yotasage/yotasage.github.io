# Smart Calculator Plan

A fast, ad-free, client-side engineering calculator at `/calculator/main` designed to replace Google and Windows Calculator for unit-aware calculations, quick formula solving, and everyday electronics/RF/math work.

## Ground Rules

- Static export only (`output: 'export'`), zero server calls, zero external math/CAS dependencies (framework-free TypeScript in `lib/calc/`), zero CDN assets.
- Every source, CSS, and doc file must stay well under the 40 KiB repo guardrail (target < 25 KiB).
- Full Design System v2 support (`data-ds="v2"`, light & dark themes, EN & NB i18n parity, phone-width responsive layout).
- Strict TypeScript (`tsconfig.strict.json` includes `lib/calc/**/*` and `components/Calculator/**/*`).
- All persistence (history, notebook sheet, active tab, custom layouts) stays in `localStorage` on the user's device, with explicit **Clear memory** actions.

## User-Confirmed Features (v1)

1. **Three calculator workflow tabs** to try side-by-side (sharing the same unit engine & persistent history):
   - **Hybrid Bar + Tape:** Google-style live expression bar (instant preview as you type, Enter commits to persistent history tape, Up/Down recalls, Escape clears), supports `ans` and 1:1 row-aligned `ans1`..`ansN` (symbolic or failed rows hold their index as non-numeric), and variables (`R = 10 kOhm`, `C = 100 pF`, `R * C`). Assignments whose RHS uses `ans`/`ansN`/`prev` or the variable's own name (`R = ans * 2`, `R = R * 2`) store their full-precision round-trippable numeric result so the Variables table evaluates cleanly; other assignments (`tau = R*C`) remain live expressions.
   - **Variable List (Editable + Excel Copy):** Dedicated interactive variable table where variables can be added inline (accepting the parser's identifier characters including Greek letters and `_`, rejecting reserved keywords/functions/`j`/`i`/`ansN`/`lineN` shared with `parse.ts`, while keeping physical constants overridable), edited in place, deleted, or cleared, synced with `name = expr` assignments in the calculator. Includes one-click **Copy table (Excel)** built directly from `CalcValue` display parts (`lib/calc/tsv.ts`) as clean tab-separated values (`Name`, `Expression`, `Value`, `Unit`, `Base SI`) using ASCII `-`, plain `e` notation, accurate reciprocal/complex splits, and tab/newline sanitization.
   - **Notebook (Scratchpad):** Soulver/Numi-style per-line live editor where each line evaluates live next to its expression on desktop and directly beneath its line on phones (`<= 680 px`) with full wrapped error messages (no clipping or hover-only titles), keyboard line navigation + multi-line paste, `#`-only comments (so `10 // 2` is not silently truncated), variables, and line references (`line1`, `prev`). A **Lines / Plain text** switch (remembered in `localStorage`, key `smartcalc.v1.notebookMode`) offers the earlier editor too: one free text area with a result gutter whose rows line up with its lines (results and errors cut to one line, the full error in a tooltip), for typing and selecting across lines like in any text editor (owner, 2026-12-19: keep both).
   - **Quick Bar:** Minimal Google-like single bar (with Escape-to-clear) + large instant readout + applicable conversion chips (filtering out invalid log/temp targets such as `dBm`/`dBW` for `<= 0 W` or complex power) + compact recent history list.
   - **Display setting** beside the workflow tabs, for all three workflows and remembered on the device (`smartcalc.v1.numberFormat`): Notation Auto (default, SI prefixes as before), Engineering (exponents a multiple of 3), Scientific (mantissa × 10ⁿ in the unprefixed unit, `4.7e3 Ω`) or Fixed (that many decimals in the auto-chosen unit, never `0.00` for a non-zero value), with 3–15 significant digits (default 6) or 0–12 decimals; results, LaTeX, hints, the tape, Notebook lines, Variables and layout results follow it, while Copy, the Excel tables (15 digits) and stored values keep every digit (`100 MHz + 10 Hz` → `100 MHz` at 6 digits, `100.00001 MHz` at 9).
   - **Guide** workspace: short entries in sections, each with a Try button that puts its expression in the bar (Units, Prefixes & resistor code & roots, Number bases & brackets & more units, Complex numbers, RF helpers & relative levels, Calculus, Variables, Display & Notebook & Examples), the Notebook entry adding a sheet below the visitor's own and the Examples entry opening the Examples tab; EN and NB.
   - Results at phone width (320 px): the big result wraps only between a number and its unit (the Copy buttons go below the value when there is no room), a typeset formula wider than the card scrolls sideways in its own box with a shade at the edge that has more, and history rows put their actions below the result; the page never scrolls sideways.
2. **Unit-aware arithmetic, electronics/RF units, complex numbers & physical constants:**
   - Dimensional analysis over 7 SI base exponents `[M, L, T, I, Θ, N, J]` + angle (`rad`/`deg`) + angular frequency (`rad/s`, `deg/s`, `rad/min`, with SI prefixes `krad/s`, `Mrad/s`; converted to/from `Hz` and `rpm` by `2π`; a frequency times exactly `2π` is an angular frequency (`2*pi*f`, `2*pi*1 kHz` = 6.28319 krad/s) and an angular frequency divided by `2π` is a frequency in `Hz` (`w/(2*pi)`); other factors keep the kind (`w/2/pi` stays rad/s, so write `w/(2*pi)`); rad/s and Hz add as 1/s and the sum is angular) + data amounts & data rates (`bit`, `B`, `bit/s`..`Tbit/s`, `B/s`..`GB/s`; `bps`, `kbps`, `Mbps`, `Gbps` are bit/s) + logarithmic level tags (`dB`, `dBm`, `dBW`, `dBV`, `dBuV`; the relative levels `dBc` and `dBi` add to an absolute level like `dB` does, `20 dBm + 3 dBi` → `23 dBm`, keep their tag on their own, `3 dBi + 2 dBi` → `5 dBi`, and never convert to dBm or W) + thermal resistance shown as `K/W` (chips `K/W`, `°C/W`).
   - Electronics/RF & everyday units: `Hz, s, Ω/ohm, F, H, V, A, W, J, kWh, C, S, Wb, T, N, Pa, m, um/µm, mm, cm, km, mil, in, ft, mph, m^2, um^2, mm^2, lbf, ozf, kgf, rad, deg, rad/s, deg/s, °C/degC/°c, °F/degF/°f, K, %, dB, dBm, dBW, dBc, dBi, Np, bit, B, bit/s, bps, B/s` (`mph` among the velocity chips, `kWh` among the energy chips).
   - Resistor code (BS 1852 / IEC 60062 RKM), unspaced after an integer: `4k7`, `2u2`/`2µ2`, `4M7`, `1n5`, `3p3`, `1G2`, `6f8`, `4K7` are dimensionless like `4.7k` (`4k7 Ohm`, `4n7 F` take a unit); `4R7`, `10R`, `0R1` are ohms (`10R` even with a variable `R`; `10 R`, `10*R` use it); no `m` code, as `m` after a number is metres.
   - Number bases: literals `0xFF`, `0b1010`, `0o17` (prefix in any case, `_` separators); `255 in hex` / `to bin` / `as oct` / `-> hex` show `0xFF`, `0b11111111`, `0o377` (negatives as `−0xFF`, LaTeX `\texttt{0xFF}`), only for real dimensionless integers up to 2^53 − 1 (else a clear error); dimensionless integer results get `hex` and `bin` chips.
   - RF helpers: `gamma(Z, Z0)` (Γ = (Z − Z0)/(Z + Z0), Z0 = 50 Ω by default, a plain number is ohms), `vswr(Γ)`, `vswr2gamma(S)` (|Γ| of a VSWR), `rl(Γ)` and `ml(Γ)` (return and mismatch loss in dB); the names stay free for variables (`RL = 50 Ohm`), and `5 ml` is still millilitres.
   - Noise densities show as `nV/√Hz`, `pA/√Hz` with SI prefixes on V or A (`sqrt(4*k_B*300 K*1 kOhm)` → `4.07035 nV/√Hz`), typed as `nV/√Hz`, `nV/sqrt(Hz)` or `nV/rtHz`, with `pV`/`nV`/`µV` and `fA`/`pA`/`nA` per √Hz chips; `√2`, `√(x)` are square roots.
   - Conversions inside brackets and function arguments: `(30 dBm in W) + (20 dBm in W) in dBm` → `30.4139 dBm`, `(1 inch in mm) * 2`, `max(1 km in mi, 1 mi)`; the target ends at the bracket or comma, and `(10 in in mm)`, `(10 as)`, `(10 as in fs)` read inches and attoseconds as at the top level.
   - SI prefixes from atto to peta on prefixable units (`a f p n u/µ m c d k M/meg G T P`; `c` and `d` only on `m`, `L`, `g`, `s`, `bar`), and as bare SPICE multipliers after a number (`10k`, `4.7M`, `100p`, `10a`). `as` is attoseconds when no conversion target follows it (`10 as`, `10 as + 5 fs`, `10 as in fs`, `10 as as fs`) and the conversion keyword otherwise (`100 mW as dBm`). Time, capacitance, current, power, energy, charge, length and permittivity are shown down to atto (`0.5 fF` → `500 aF`); below 1 aX the base unit in scientific notation is shown (`q` → `1.60218e−19 C`).
   - Torque: a force times a length written as one unit (`N*m`, `in*lbf`, `lbf·ft`, `ozf·in`, `kgf·cm`; `in-lb`, `in lb`, `lb·in`, `ft-lb` read the pound as pound-force only when the pair is the whole unit) is shown in `N·m` with torque conversion chips and inch-pound/foot-pound hints; converting to `J` makes it an energy again. Force × length written with a spaced `*` (`5 N * m`, `2 N * 3 m`) is arithmetic and stays an energy in `J` (or uses a variable `m`).
   - Smart SI auto-prefixing (e.g. `1 / (100 MHz)` → `10 ns`, `10 kOhm * 100 pF` → `1 µs`, `25 um * 40 um` → `1000 µm²`, `10 MB / 1 s` → `80 Mbit/s`, masses outside the gram prefix range fall back to `kg`), clickable compatible-unit conversion chips (including angular frequency `rad/s`..`Mrad/s`/`Hz`..`MHz`/`rpm` and data rates `bit/s`..`Gbit/s`/`B/s`..`GB/s`), explicit conversion (`in mm^2`, `to ns`, `as dBm`, `-> MHz`), and companion hints (Frequency ↔ Period & Angular freq `ω`, Angular freq ↔ Frequency `f` & Period `T`, Rectangular ↔ Polar, a power's sine in 50 Ω as V rms, V pp and dBµV, a dBV/dBµV level's power into 50 Ω in dBm), each hint with a stable key (`HintKey`, `calc.hint.<key>`) so its label is shown in the visitor's language while the engine keeps its English `label`.
   - Quantity rounding & magnitude: `round()`, `floor()`, and `ceil()` operate on the displayed unit (smart or forced) and preserve that unit (e.g. `round(25.7 degC)` → `26 °C`, `floor(1.7 mm)` → `1 mm`, `ceil(1.2 kOhm)` → `2 kΩ`, `round(45.6 deg)` → `46°`); `abs()` of an affine temperature operates on its displayed scale (`abs(-10 degC)` → `10 °C`, `abs(-40 degF)` → `40 °F`).
   - Complex numbers & phasors: `j` (and `i`), direct impedance shorthand (`50 + j*30 Ohm`, `50 - j*20 kOhm`, `50 + j*0 Ohm`, `50 + j*1 fF`), `1 / (j * 2*pi * 1 MHz * 100 pF)`, polar input `10 ∠ 45 deg` / `10 angle 45 deg` / `polar(10, 45 deg)`, `re`, `im`, `abs`, `arg`, `conj`, with principal-branch values on the upper side of the negative real axis (`sqrt(-1) = j`, `ln(-1) = jπ`, `arg(-1) = 180°`).
   - Units and variables of the same name (owner, 2026-12-18): units are matched first and win. A unit written after a number or expression without an operator is that unit (`5 m` is metres, `x L` litres, `2 h` and `(2 + 3) h` hours, even with variables or constants `m`, `L`, `h`), and so is a compound unit written without spaces (`100 km/h`, `5 N*m`, `9.81 m/s^2`, `J/(mol*K)`, `in-lb`; the longest valid unit is taken). An operator straight after the number or with spaces around it is arithmetic, where a variable wins over a constant and a unit (`5 * m`, `5*m`, `5 N * m`, `5 kg * m`, `100 km / h`).
   - Built-in CODATA physical constants (`c`, `k_B`, `q`, `eps0`, `mu0`, `Z0`, `h`, `hbar`, `g0`, `N_A`, `R_gas`, `pi`, `e`) with exact SI units (overridable by user variable assignments).
3. **Basic calculus in v1** (step-by-step solver deferred to a later phase):
   - Symbolic differentiation: `diff(expr, x)`, `diff(expr, x, n)`, `d/dx(expr)` with algebraic simplification (preserving small non-zero literals and attached linear units) and KaTeX rendering.
   - Symbolic indefinite integration: `int(expr, x)` / `integrate(expr, x)` for polynomials, power rule, `1/x`, `exp`, `sin/cos/tan/sec^2`, `sinh/cosh`, `1/(a^2+x^2)` (`atan`), `1/(x^2-a^2)` / `1/(a^2-x^2)` (real `ln|...|` form), `1/sqrt(a^2-x^2)`, linear substitution `f(a*x+b)`, linearity, and standard integration-by-parts forms (`x*exp(a*x)`, `x*sin(a*x)`, `x*cos(a*x)`, `x^n*ln(x)`).
   - Definite integration: `int(expr, x, a, b)` / `integrate(expr, x, a, b)` using exact FTC when available (verified numerically) and scale-invariant globally adaptive Gauss-Kronrod G7-K15 quadrature (`lib/calc/numeric.ts`) with L1-relative tolerance/zero-snap and divergence detection.
4. **Bidirectional Equation Layouts + Shareable JSON:**
   - Curated built-in presets (`τ = RC`, `T = 1/f`, `ω = 2πf`, `λ = c/f`, `f_c = 1/(2πRC)`, `τ = L/R`, `f_0 = 1/(2π√LC)`, `X_C`, `X_L`, `V = IR`, `P = VI`, `P = V²/R`, Voltage divider, Parallel resistors, `dBm ↔ W`, `dB ↔ voltage ratio`, Rectangle area, Circle area, Volume), and from Round 2 (R9): junction temperature `T_j = T_a + P·R_th` (°C, W, K/W), thermal noise floor `P_n = k_B·T·B` (in dBm), skin depth `δ = 1/√(π f µ0 µr σ)`, free-space path loss `FSPL = 20·log₁₀(4πdf/c)` (dB), `dBm ↔ V_rms` in a load `R` (50 Ω), torque `τ = F·r` and mechanical power `P = τ·ω` (ω in rpm, Hz or rad/s) in a new Mechanics category: 26 presets in 6 categories, each with a preset solver per variable and its words in English and Bokmål (a variable label of a layout's own, `calc.varLabel.<id>.<symbol>`, wins over the symbol's shared one).
   - Pick any variable to solve for, enter remaining values with any compatible units (bare complex inputs inherit the field's default unit while keeping their imaginary part), inspect KaTeX rearranged formula, and "Send to Calculator" (which wraps non-literal fields that received a default unit as `(raw) unit` and emits a valid commented assignment for numerical solutions so the Notebook reproduces the solved value).
   - A value field may use the layout's other fields and the stored Variables (`2*R_1`, `R + 1 kOhm`), in any order; a unit after a number stays a unit there (`5 V` is volts even with a field `V`), and circular references or uses of the quantity being solved for are named in the error. The Variables table resolves its rows the same way (any order), through `lib/calc/scope.ts`.
   - Custom layout builder (preserving custom `latex` and `solvers` when editing an existing layout with an unchanged equation, dropping them only when the equation changes) + **Copy JSON to clipboard**, **Download `.json`**, and **Import JSON** (paste or file upload, single layout or bundle, strict validation).

## Shareable Layout JSON Schema (`SmartCalcLayoutV1`)

```json
{
  "schemaVersion": 1,
  "id": "rc-time-constant",
  "name": "RC Time Constant",
  "category": "rc-rlc",
  "description": "Time constant of a first-order RC circuit.",
  "equation": "tau = R * C",
  "latex": "\\tau = R \\cdot C",
  "variables": [
    { "symbol": "tau", "label": "Time constant (τ)", "defaultUnit": "s", "example": "1 us" },
    { "symbol": "R",   "label": "Resistance (R)",    "defaultUnit": "ohm", "example": "10 kOhm" },
    { "symbol": "C",   "label": "Capacitance (C)",   "defaultUnit": "F", "example": "100 pF" }
  ],
  "solvers": {
    "tau": { "expr": "R * C",   "latex": "\\tau = R \\cdot C" },
    "R":   { "expr": "tau / C", "latex": "R = \\frac{\\tau}{C}" },
    "C":   { "expr": "tau / R", "latex": "C = \\frac{\\tau}{R}" }
  }
}
```

- `solvers` is optional for custom layouts: when omitted, `lib/calc/invert.ts` rearranges `equation` symbolically (including `db`/`db20`/`db10`/`dbm` via `fromDb*` and linear attached units, falling back for affine/log attached units) or uses the scale-invariant Brent-Dekker numerical root finder (`lib/calc/numeric.ts`, searching `1e-20`–`7e20` in both signs while rejecting poles and complex residuals).
- Bundles use `{ "schemaVersion": 1, "layouts": [ ... ] }`. Both single objects and bundles are accepted by the importer.

## Module Map

| File | Responsibility |
| --- | --- |
| `lib/calc/units.ts` | 7-tuple SI dimensions, unit registry, prefix parsing, compound unit-expression parser (`√Hz`, `sqrt(Hz)`, `rtHz` as `Hz^0.5`) |
| `lib/calc/display.ts` | Canonical display unit per dimension (`CANON_ROWS`, noise densities `V/√Hz`, `A/√Hz`), smart SI prefixing (`chooseSmartUnit`, `unprefixed` for Scientific), number formatting in the display format (`NumberFormat`: Auto/Engineering/Scientific/Fixed, the module-level setting `setDisplayFormat` that the page sets, `FULL_PRECISION_FORMAT` for copies), compatible-unit suggestions (`suggestConversions`) |
| `lib/calc/rf.ts` | RF helpers: `gamma` (Γ, Z0 = 50 Ω default), `vswr`, `vswr2gamma`, `rl` and `ml` (dB) |
| `lib/calc/constants.ts` | CODATA physical & mathematical constants with dimensions and display metadata |
| `lib/calc/value.ts` | `CalcValue` (complex + dimension + log/angle/preferred unit), unit-safe ops (relative levels dB/dBc/dBi), conversions, math functions, text & KaTeX formatting |
| `lib/calc/hints.ts` | Companion hints under a result (`getCompanionHints`, `CompanionHint` with its `key`; `HintKey` and `HINT_LABELS`, the English labels; the page shows `calc.hint.<key>`): Polar, linear power/voltage, Period/ω, degrees/radians, torque, temperatures, G ↔ R, a power's sine in 50 Ω (V rms, V pp, dBµV) and a dBV/dBµV level's power into 50 Ω |
| `lib/calc/bases.ts` | Number bases: `hex`/`bin`/`oct` targets (`UnitSpec.base`), `BASE_CHIPS`, the integer check behind `vConvert`, `0xFF` text and `\texttt` LaTeX |
| `lib/calc/ast.ts` | AST node types, AST constructors, AST → TeX & AST → plain-text printers |
| `lib/calc/parse.ts` | Tokenizer & recursive-descent parser (implicit mul, units, `√` as sqrt, resistor code `4k7`/`4R7`, `0x`/`0b`/`0o` literals, `in`/`to`/`as`/`->` conversion also inside brackets and arguments, phasor `∠`, assignments, `diff`/`int`) |
| `lib/calc/calculus.ts` | Symbolic differentiation, scale-invariant algebraic simplification, symbolic integration (re-exports `integrateNumeric`) |
| `lib/calc/numeric.ts` | Scale-invariant adaptive Gauss-Kronrod G7-K15 quadrature and Brent-Dekker 1D real root finder |
| `lib/calc/eval.ts` | Single-expression & multi-line notebook evaluators (`#`-only comments), variable scopes, 1:1 `ansN` history refs, applicable conversion chip filtering, companion hints |
| `lib/calc/history.ts` | 1:1 history replay (`buildHistoryEnv`), full-precision round-trippable value serialization (`serializeValueForStorage`), and committed assignment resolver (`resolveCommittedVariableExpr`) |
| `lib/calc/tsv.ts` | Display-part splitting (`splitCalcValueParts` in the display format, `splitCalcValueTsvParts`), ASCII `-`/plain-`e` formatting, and Excel-ready Variables TSV export (`formatVariablesTsv`; the page's tables at `TSV_DIGITS` = 15 in Auto, whatever the display format) |
| `lib/calc/invert.ts` | Symbolic single-occurrence equation rearranger (`db`/`dbm`/units) & scale-invariant numerical root-finding fallback |
| `lib/calc/layouts.ts` | `SmartCalcLayoutV1` types, categories, JSON validator/serializer, edit metadata merger (`mergeEditedLayout`), bidirectional `solveLayout()`; re-exports `BUILTIN_LAYOUTS` |
| `lib/calc/layoutPresets.ts` | The 26 built-in presets (`BUILTIN_LAYOUTS`) with their preset solvers and the hand calculation of each R9 example |
| `lib/calc/scope.ts` | Named expressions that use each other in any order (Variables table, layout value fields): dependency order, circular-reference and failed-dependency messages |
| `lib/calc/examples.ts` | The Examples tab's 40 examples (`CALC_EXAMPLES`, `CALC_EXAMPLE_SECTIONS`): section, workflow (Hybrid, Notebook, Quick Bar), expression and variables or Notebook sheet; the single source, also checked by `lib/toolExamples/presets.test.ts` |
| `lib/calc/exampleReadout.ts` | `evaluateExample`: an example's variables, expression and result (or each Notebook line with its result) typeset by the engine, live, in the display format |
| `lib/calc/storage.ts` | Safe `localStorage` persistence for history (with each result's exact `CalcValue`, checked by `isStoredCalcValue`), notebook text, active workflow tab, the display format, and custom layouts |
| `pages/calculator/main.tsx` | Route entry (`PageHead`, `ToolHeader` with Calculator / Equation Layouts / Examples / Guide workspaces; the Examples tab mounts on its first opening; `handleSelectExample` loads an example into its workflow) |
| `components/Calculator/SafeKatex.tsx` | SSR-safe MathML KaTeX wrapper that tolerates user-edited LaTeX without throwing |
| `components/Calculator/DisplaySettings.tsx` | The display setting beside the workflow tabs: Notation and Digits (Decimals in Fixed) |
| `components/Calculator/ResultDisplay.tsx` | Shared result readout, KaTeX preview (scrolls sideways when wide), conversion chips, companion hints with their labels in the visitor's language, copy (text at full precision, LaTeX as shown) |
| `components/Calculator/VariablesPanel.tsx` | Editable variable table (add/edit/delete/clear, live re-evaluation, Excel-ready TSV clipboard copy) |
| `components/Calculator/HybridView.tsx` | Workflow tab 1: Hybrid expression bar + editable variable list + persistent history tape + Clear memory |
| `components/Calculator/NotebookView.tsx` | Workflow tab 2: Soulver/Numi-style multi-line scratchpad with live aligned result gutter, Lines / Plain text switch, Copy sheet, Clear |
| `components/Calculator/QuickBarView.tsx` | Workflow tab 3: Minimal Google-like single bar + recent history list + Clear memory |
| `components/Calculator/ExamplesView.tsx` | The Examples tab: cards in sections, each with a small read-only readout (variables, input → result in KaTeX, a few hints; a Notebook sheet line by line, scrolling inside the card) and "Open in …" |
| `components/Calculator/LayoutsView.tsx` | Bidirectional equation solver cards, category/search filter, JSON copy/download, send-to-calculator |
| `components/Calculator/LayoutEditorModal.tsx` | Create/edit custom layout dialog & JSON paste/upload importer with validation |
| `lib/calc/guide.ts` | The Guide's sections and try-it entries (`GUIDE_SECTIONS`; target bar, Notebook sheet `GUIDE_NOTEBOOK_SHEET` or the Examples tab), the Round 2 features included |
| `components/Calculator/GuideView.tsx` | The Guide: `GUIDE_SECTIONS` as cards of entries, each with Try (into the bar, a sheet into the Notebook, or Open Examples), and the constants table |
| `styles/Calculator.module.css` | Calculator page & 3 workflow views styles (Design System v2, dark/light, phone-responsive) |
| `styles/CalculatorLayouts.module.css` | Layouts workspace, modal, and guide styles |
| `styles/CalculatorExamples.module.css` | The Examples tab (cards with `content-visibility: auto`, readouts, phone width) |
| `lib/ui/i18n/calculator.ts` | EN + NB translations for Smart Calculator |
| `lib/ui/i18n/calculatorGuide.ts` | EN + NB words of the Guide's Round 2 entries and the companion hints' labels (`calc.hint.<key>`) |
| `lib/ui/i18n/calculatorExamples.ts` | EN + NB words of the Examples tab (`ex.calc.*`: sections, every example's title and description, actions) |
| `scripts/harness/calc/` | Independent engine & browser verification suite (`check-units.mjs`, `check-eval.mjs`, `check-syntax.mjs` (Round 2 syntax and units), `check-rf.mjs` (RF helpers, 50 Ω hints, noise densities), `check-format.mjs` (display precision and notations, full-precision copies, TSV and storage), `check-examples.mjs` (every example and Notebook line evaluates, the former samples and chips are examples, results against hand-worked values), `check-guide.mjs` (every Guide entry evaluates in order, its "→ result" words match the readout, Round 2 coverage, hint keys and their EN/NB words), `check-numeric.mjs`, `check-layouts.mjs`, `check-layouts-2.mjs` (the R9 layouts against hand-worked values, EN/NB words of every preset), `check-ui-logic.mjs`, `ui.mjs`) |

## Steps & Status

| Step | Scope | Status |
| --- | --- | --- |
| C0 | Branch `smart-calculator` + plan (`docs/smart-calculator/plan.md`) | Done |
| C1 | Engine: `units.ts`, `constants.ts`, `value.ts` + unit harness (`check-units.mjs`) | Done |
| C2 | Engine: `ast.ts`, `parse.ts`, `calculus.ts`, `eval.ts` + eval/calculus harness (`check-eval.mjs`) | Done |
| C3 | Engine: `invert.ts`, `layouts.ts`, `storage.ts` + layouts/JSON harness (`check-layouts.mjs`) | Done |
| C4 | Page: `/calculator/main`, 3 workflow tabs (`HybridView`, `NotebookView`, `QuickBarView`, `ResultDisplay`, `VariablesPanel`), i18n, Home card & icon | Done |
| C5 | Page: `LayoutsView`, `LayoutEditorModal` (JSON copy/download/import), `GuideView` | Done |
| C6 | Verification: `scripts/harness/calc/ui.mjs`, `npm run verify`, update `CLAUDE.md` | Done |

## Round 2 (owner, 2026-12-19)

The owner asked for all six of Gemini's feature ideas (`review-gemini.md`, "Ranked Feature Suggestions") and for the
examples to move out of the tools into the Examples tab. Built in steps D1–D6 on branch `calculator` in the worktree
`E:\repos\yotasage-calculator`, one agent at a time, each step committed there; `main` takes it in at D6 (another session works in the main checkout). The owner reviews on a dev server run from the worktree. Each step
leaves `docs/smart-calculator/notes-D<n>.md` (what it built, decisions it took, anything for later steps).

### Decisions

- **R1 Examples live only in the Examples tab.** The Notebook's sample buttons (RC & RF filter, Phasors & dBm,
  Calculus) and the Quick bar's example chips are removed; their content becomes examples in the Examples tab. The
  Hybrid view's insert chips (`j`, `∠`, `||` and the like) are input helpers, not samples, and stay.
- **R2 Examples show what the calculator does.** The Examples tab is the calculator's own gallery (not the shared
  `components/UI/ExamplesGallery.tsx`, which other tools use): each card shows its input typeset in LaTeX and the result
  it gives, in the Quick bar's style but smaller and read-only, computed live by the engine (so a card can never show a
  wrong result); a Notebook example shows its lines, each with its result. Clicking a card loads it into its workflow, as
  before. The examples cover every feature, the new ones included.
- **R3 Resistor code (BS 1852 / IEC 60062 RKM).** `4k7`, `2u2`, `4M7`, `1n5`, `3p3` are the multiplier written in place
  of the decimal point: dimensionless like `4.7k`, so `4k7 Ohm` and `4n7 F` take a unit. `4R7` and `10R` are ohms
  (`R` marks ohms). Like the bare multipliers (`10k`) these are read only unspaced after a number: `10R` is 10 Ω even with
  a variable `R` (the 2026-12-18 units-first rule), `10 R` and `10*R` use the variable.
- **R4 Number bases.** `0xFF`, `0b1010`, `0o17` literals (with `_` separators), `255 in hex` / `to bin` / `as oct` show
  an integer in that base, and dimensionless integer results get hex and bin conversion chips. Non-integers and values
  with a unit give a clear error.
- **R5 Conversions inside brackets.** `(30 dBm in W) + (20 dBm in W) in dBm` works: a conversion is allowed as the whole
  content of a bracket and of a function argument.
- **R6 Display precision.** A setting for significant digits (default 6, as now) and notation (Auto = today's SI
  prefixes, Engineering, Scientific, Fixed decimals), remembered on the device and used by every view; copies and the
  TSV export keep full precision.
- **R7 RF helpers.** `gamma(Z, Z0)` (Z0 defaults to 50 Ω), `vswr(Γ)`, `rl(Γ)` (return loss, dB), `ml(Γ)` (mismatch
  loss, dB) and a way from VSWR back to |Γ|; a power result (W or dBm) gets 50 Ω companion hints (V_rms, V_pp of a sine,
  dBµV), and noise densities show as `nV/√Hz`, `pA/√Hz` with SI prefixes.
- **R8 Units.** `mph`; `bps`, `kbps`, `Mbps`, `Gbps` for bit/s; `dBc` and `dBi` as relative levels that add to a dBm
  like `dB` does and keep their tag on their own; thermal resistance shown as `K/W`; `kWh` among the energy chips.
- **R9 Layouts.** New presets: junction temperature (`T_j = T_a + P * R_th`), thermal noise floor (`P_n = k_B * T * B`),
  skin depth, free-space path loss, dBm ↔ V_rms in 50 Ω, torque (`τ = F * r`) and mechanical power (`P = τ * ω`).

### Steps

| Step | Scope | Status |
| --- | --- | --- |
| D0 | Notebook Lines / Plain text switch; atto prefix | Done |
| D1 | Engine: R3 resistor code, R4 number bases, R5 conversions in brackets, R8 units; harness checks | Done ([notes-D1.md](notes-D1.md)) |
| D2 | Engine: R7 RF helpers, 50 Ω hints, noise density display; harness checks | Done ([notes-D2.md](notes-D2.md)) |
| D3 | R6 display precision: engine formatting option, the setting in the page, every view; harness checks | Done ([notes-D3.md](notes-D3.md)) |
| D4 | R9 layouts; harness checks | Done ([notes-D4.md](notes-D4.md)) |
| D5a | Page: R1–R2 Examples tab, sample buttons removed; EN/NB | Done ([notes-D5a.md](notes-D5a.md)) |
| D5b | Guide covers the new features, hint labels translated, results at 320 px | Done ([notes-D5b.md](notes-D5b.md)) |
| D6 | Verification: `npm run verify`, calc harness, UI smoke, phone width; `CLAUDE.md`; merge into `main` | Done (Node 22 unit tests, typecheck, check:repo, static export, calc harness and UI smoke pass; on Node 26 the serial monitor's logger tests fail with a zlib error unrelated to the calculator) |
