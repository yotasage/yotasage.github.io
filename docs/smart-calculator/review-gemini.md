# Smart Calculator Review

Review of `/calculator/main` (`lib/calc/*`, `pages/calculator/main.tsx`, `components/Calculator/*`, `styles/Calculator*.module.css`, `lib/ui/i18n/calculator.ts`), with close attention to the uncommitted torque, units-first parsing, and dependency-ordered `scope.ts` changes. All existing harness checks (`scripts/harness/calc`: 132 unit assertions, 33 eval checks, 7 layout checks) currently pass; probe-verified findings below were executed against `lib/calc/*.ts` via `node --import scripts/harness/calc/ts-loader.mjs`.

## Findings

### 1. Negative real literals take the wrong complex branch cut (`sqrt(-1) = −j`, `ln(-1) = −jπ`, `arg(-1) = −180°`)
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/value.ts:119-125` (`vNeg`), `lib/calc/value.ts:379` (`vConj`), `lib/complex.ts:19, 109`; inputs `sqrt(-1)`, `sqrt(-4)`, `ln(-1)`, `arg(-1) in deg`, `(-1)^0.5`, `(-8)^(1/3)`.
- **What happens:** Unary negation runs `{ ...a, re: -a.re, im: -a.im }`, turning `im: 0` into IEEE-754 `-0`. Both `csqrt` (`im < 0 || Object.is(im, -0)`) and `Math.atan2(-0, -x)` treat `-0` as the lower side of the branch cut, producing `sqrt(-1) = −j`, `sqrt(-4) = −j 2`, `ln(-1) = −j 3.14159`, `arg(-1) = −180°`, and `(-8)^(1/3) = 1 − j 1.73205`.
- **What should happen:** Principal values on the upper cut: `sqrt(-1) = j`, `sqrt(-4) = j 2`, `ln(-1) = j 3.14159`, `arg(-1) = 180°`, `(-8)^(1/3) = 1 + j 1.73205`.
- **Suggested fix:** Normalize zero in `vNeg` (`re: a.re === 0 ? 0 : -a.re, im: a.im === 0 ? 0 : -a.im`) and `vConj` (`im: a.im === 0 ? 0 : -a.im`).

### 2. Unspaced division by `1<unit>` is misparsed as multiplication (`10V/1A = 10 W`, `10V/1mA = 10 mW`, `10m/1s = 10 m·s`)
- **Severity:** Bug *(confirmed by probe; regression from recent `readUnitChain` change)*
- **Location / Input:** `lib/calc/parse.ts:283-302` (`readUnitChain`), `lib/calc/units.ts:434-437, 498-514` (`parseAtom`, `parseProd`); inputs `10V/1A`, `10V/1mA`, `10m/1s`, `10kOhm/1kOhm`, `10m*1m`.
- **What happens:** `readUnitChain` feeds `'V/1A'` to `parseUnitExpr`. Because `parseAtom` accepts `'1'` as a unit atom anywhere and `parseProd` implicitly multiplies adjacent unit atoms left-to-right, `'V/1A'` parses as `(V / 1) * A = W`. Thus `10V/1A` returns `10 W`, `10V/1mA` returns `10 mW`, `10m/1s` returns `10 m·s`, and `10kOhm/1kOhm` returns `10⁷ Ω²` (while `10V/2A = 5 Ω` works).
- **What should happen:** `10V/1A = 10 Ω`, `10V/1mA = 10 kΩ`, `10m/1s = 10 m/s`, `10kOhm/1kOhm = 10`.
- **Suggested fix:** In `readUnitChain`, only accept a `'num'` token when it is part of an exponent (immediately after `'^'`, `'^('`, `'^(-'`, or `'^(+'`), never after `'/'` or `'*'`. Independently, in `units.ts` `parseUnitExpr`, only allow `'1'` as a standalone numerator (`1/s`, `1/m`), never after `'/'` or `'*'` and never implicitly multiplied with a following unit.

### 3. Spaced torque joining (`attachTorque` / `ifVar`) breaks division precedence, turns `lb` mass into `lbf` force in `in * lb/ft`, and hides variables from AST walkers
- **Severity:** Bug *(confirmed by probe; recent torque / `ifVar` change)*
- **Location / Input:** `lib/calc/parse.ts:316-331, 476, 498`; `lib/calc/units.ts:475`; `lib/calc/ast.ts:38-80, 231-236, 297-302`; `lib/calc/invert.ts:48-51`; `lib/calc/calculus.ts:55-56, 292-295`.
  - Inputs: `10 / 5 N * m`, `10 N / 5 N * m`, `5 in * lb/ft`, `10 lb*in/in`, `diff(5 N * m, m)`, `solveEquationSymbolic('E = 5 N * m', 'm')`, `5 N * m` with `m = 5 kg`.
- **What happens:**
  1. `attachTorque` runs inside `parsePostfix` (higher precedence than `*` and `/`), so `10 / 5 N * m` parses as `10 / (5 N·m)` (`2 s²/(kg·m²)`). Even with variable `m = 2`, the `ifVar` fallback stays inside the denominator (`10 / (5 N * 2) = 1 s²/(kg·m)`), whereas `10 / 5 kg * m` gives `4 1/kg`.
  2. `attachTorque` only checks `peek(k + 1)` for `(` and `^`, not `/`, and `parseUnitExpr` promotes `lb` to `lbf` before seeing `/`. Thus `5 in * lb/ft` evaluates to `1.85343 N` (force) instead of `188.997 g` (mass, as `5 in * (lb/ft)` gives), and `10 lb*in/in` evaluates to `44.4822 N` instead of `4.53592 kg`.
  3. `containsVar`, `collectVars`, `countVarOccurrences`, `diffOnce`, `exprEqual`, and `exprToLatex`/`exprToText` ignore `expr.ifVar`: `diff(5 N * m, m)` returns `0`, `solveEquationSymbolic('E = 5 N * m', 'm')` returns `null`, and `5 N * m` with `m = 5 kg` displays input LaTeX `5 N·m = 25 kg²·m/s²`.
- **What should happen:** `10 / 5 N * m = (10 / 5 N) * m`; `5 in * lb/ft = 188.997 g`; `diff(5 N * m, m) = 5 N`; `solveEquationSymbolic('E = 5 N * m', 'm')` isolates `m = E / (5 N)`; and rendered LaTeX reflects the multiplication when `m` is a variable.
- **Suggested fix:** Remove spaced-`*` handling from `parsePostfix`'s `attachTorque` (keep `attachTorque` only for juxtaposed `5 N m` / `10 in lb`). Under the 2026-12-18 rule ("an operator with spaces around it is arithmetic"), spaced `5 N * m` should be parsed in `parseMul`—if torque promotion over spaced `*` is still desired when no variable exists, apply it only in `parseMul` when the left node is not a quotient and the next token is not `/`. In `units.ts`, only apply `FORCE_OF_MASS` (`lb → lbf`) when the torque product is the complete unit expression (not followed by `/`). If `ifVar` remains on `attach`, traverse `ifVar.expr` in `containsVar`, `collectVars`, `countVarOccurrences`, `diffOnce`, and render `ifVar.expr` when `vars` has `ifVar.name`.

### 4. Angular frequency `rad/s` vs `Hz` is off by `2π` and contradicts its own companion hint
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/units.ts:171, 223-224, 534, 697`, `lib/calc/value.ts:650-653`; inputs `10 rad/s`, `360 deg/s`, `1 Hz in rad/s`, `10 rad/s in Hz`.
- **What happens:** `rad` has `scale = 1` and `Hz` has `scale = 1` with the same `DIM_FREQ`. Typing `10 rad/s` displays **`10 Hz`** while the companion hint right beneath it says **`Angular freq (ω): 62.8319 rad/s`** (multiplying by `2π` a second time). Typing `360 deg/s` (= 1 rev/s = 1 Hz) displays **`6.28319 Hz`** and hint **`39.4784 rad/s`** (`(2π)²`). Typing `1 Hz in rad/s` prints **`1 rad/s`** alongside hint **`Angular freq (ω): 6.28319 rad/s`**.
- **What should happen:** `10 rad/s` displays as `10 rad/s` with frequency hint `1.59155 Hz`; `360 deg/s` is `6.28319 rad/s` (`1 Hz`); `1 Hz in rad/s` is `6.28319 rad/s` (or `rad/s` is explicitly flagged as angular frequency so `Hz ↔ rad/s` applies `2π`).
- **Suggested fix:** Add an `angularFreq?: boolean` flag (analogous to `torque`) set on `rad/s` and `deg/s` (and preserved on scalar scaling), display it in `rad/s` rather than `Hz`, convert `Hz ↔ rad/s` by `2π` in `vConvert`, and emit `Frequency (f) = ω / (2π)` instead of `ω = 2π·ω` in `getCompanionHints`.

### 5. Numerical solver (`solveEquationNumeric`) returns bogus roots (`−5e12`, poles, complex non-roots) and invalid "Send to Calculator" output
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/invert.ts:234-324`, `lib/calc/layouts.ts:687, 727`.
  - Series capacitors `C_eq = (C_1 * C_2) / (C_1 + C_2)` solving for `C_1` with `C_eq = 10 fF`, `C_2 = 20 fF` (true `20 fF`).
  - Parallel resistors `R_eq = (R1 * R2) / (R1 + R2)` solving for `R1` with `R_eq = 7 kOhm`, `R2 = 3 kOhm` (true `−5.25 kΩ`, pole at `−3 kΩ`).
  - `solveEquationNumeric('sqrt(x) + x + 1 = 0', 'x', {})` (no real root).
- **What happens:**
  1. Unscaled absolute tolerance `Math.abs(f) < 1e-13` (`invert.ts:271, 312`): for `10 fF` / `20 fF`, the very first probe `x = -5e12` has `|f| = 1e-14 < 1e-13`, so the solver immediately returns **`−5e12 F`**.
  2. Sign change across a pole (`invert.ts:272, 312`): the pole at `R1 = -3 kOhm` flips sign and overwrites the negative root bracket; bisection terminates on `|b - a| <= 1e-13` without checking `|f|` and returns **`−3 kΩ`** (where the denominator is zero).
  3. Complex residuals ignored (`invert.ts:240`): `sqrt(x) + x + 1 = 0` returns **`x = -1`** because `re(sqrt(-1)) = 0` makes `l.re - r.re = 0`.
  4. "Send to Calculator" for `method === 'numeric'` (`layouts.ts:727, 687`) emits `R1 = R_eq = (R1 * R2) / (R1 + R2)` (two `=` signs, syntax error in Notebook).
- **What should happen:** `C_1 = 20 fF`; `R1 = −5.25 kΩ` (or reject poles); throw `"Could not find a real numerical solution"` for `sqrt(x) + x + 1 = 0`; emit a valid Notebook assignment when sending a numeric layout result.
- **Suggested fix:** Return `null` from `residual` if `l.im` or `r.im` is non-zero; scale convergence checks relative to `mag = Math.max(Math.abs(l.re), Math.abs(r.re), 1e-300)` (`|f| <= 1e-11 * mag`), and after bracket refinement verify `|f(root)| <= 1e-6 * mag` so poles are rejected and the search continues; extend probe powers to `[-18, 18]`; for `method === 'numeric'`, emit `${solveFor} = ${formatValueText(value)} # solved numerically from ${layout.equation}`.

### 6. Definite quadrature snaps small electronics integrals to `0`, loses accuracy below `1e-10` SI, and returns bogus numbers on divergent integrals
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/calculus.ts:870-901` (`integrateNumeric`), `lib/calc/eval.ts:382-392`; inputs `int(100 nA, t, 0 s, 1 ns)`, `int(1 uA * exp(-t / 1 us), t, 0 s, 100 us)`, `int(1/x^2, x, -1, 2)`.
- **What happens:**
  1. Line 900 snaps `Math.abs(val) < 1e-15` to `0`, so `int(100 nA, t, 0 s, 1 ns)` returns **`0 C`** instead of `100 aC` (`1e-16 C`).
  2. Default `tol = 1e-10` is purely absolute in SI base units, so `int(1 uA * exp(-t / 1 us), t, 0 s, 100 us)` stops refining at depth 0 and returns **`1.00181 pC`** (0.18% error vs `1.00000 pC`).
  3. On `int(1/x^2, x, -1, 2)` (divergent at `0`), hitting `depth >= maxDepth` returns **`10290000`** with no error despite `totalErr` being huge.
- **What should happen:** Scale-invariant relative precision (`1e-10` relative) across atto- to giga-SI scales, no arbitrary `1e-15` zero-snap, and a `CalcError` when quadrature fails to converge.
- **Suggested fix:** Track the `L1` integral estimate `absSum` from the initial panel (`∑ w_j |f(x_j)| * half`), use `localTol = relTol * absSum` (e.g. `relTol = 1e-10`), snap to `0` only if `Math.abs(val) < 1e-14 * absSum`, and throw `CalcError` if `totalErr > 1e-4 * Math.max(absSum, Math.abs(val))` after hitting `maxDepth`.

### 7. `simplifyExpr` zeroes out literal constants smaller than `1e-12` in calculus and symbolic inversion
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/calculus.ts:16, 91`; inputs `solveEquationSymbolic("Q = 1.602e-19 * N", "N")`, `diff(1e-13 * x, x)`, `int(1e-13 * x, x)`.
- **What happens:** `case 'num': return Math.abs(expr.value) < EPS ? numNode(0) : expr;` (`EPS = 1e-12`) turns any small physical or electronics literal (`1.602e-19`, `100 fF`, `1e-13`) into `0`. `solveEquationSymbolic("Q = 1.602e-19 * N", "N")` outputs **`N = Q / 0`**; `diff(1e-13 * x, x)` outputs **`0`**.
- **What should happen:** Literal constants keep their exact non-zero values: `N = Q / 1.602e-19`, `diff(1e-13 * x, x) = 1e-13`.
- **Suggested fix:** Remove the `Math.abs(expr.value) < EPS` snap from `case 'num'` (keep only `expr.value === 0 ? numNode(0) : expr`) and use relative tolerance only when cancelling two terms in `simplifyAdd`/`simplifySub`.

### 8. `in` as inch vs conversion keyword breaks on `10 lbf in in N*m`, `(10 + 5) in in mm`, and `x in in mm`
- **Severity:** Bug *(confirmed by probe; recent torque / `in` changes)*
- **Location / Input:** `lib/calc/parse.ts:228-232, 322, 394, 480-482`; inputs `10 lbf in in N*m`, `10 lb in in N*m`, `(10 + 5) in in mm`, `x in in mm` (`x = 10`).
- **What happens:**
  1. In `10 lbf in in N*m`, `attachTorque` calls `isTopLevelInConversion(pos)`, which runs `parseUnitExpr('in N*m')`. Because `parseUnitExpr` implicitly multiplies unit tokens, `in·N·m` parses as a valid unit, so `attachTorque` aborts and `10 lbf` tries to convert to `in·N·m` (`Dimension mismatch`).
  2. In `(10 + 5) in in mm` and `x in in mm`, `canStartImplicitFactor` (`parse.ts:394`) calls `isTopLevelInConversion` without the `isInchThenConvert` check that `parsePostfix` has (`parse.ts:481`), so `in mm` parses as area `in·mm` (`Dimension mismatch`).
- **What should happen:** `10 lbf in in N*m = 1.12985 N·m`, `(10 + 5) in in mm = 381 mm`, `x in in mm = 254 mm`.
- **Suggested fix:** Move the `isInchThenConvert` check directly into `isTopLevelInConversion(idx)`: if `toks[idx + 1]?.kind === 'id' && toks[idx + 1].text.toLowerCase() === 'in'`, return `false` (the first `in` is always inch, the second is the conversion keyword).

### 9. `(expr) h`, `x h`, and `(0 + 1) kB` violate the 2026-12-18 units-first rule
- **Severity:** Bug *(confirmed by probe; recent units-first change)*
- **Location / Input:** `lib/calc/parse.ts:411` vs `lib/calc/parse.ts:491`, `lib/calc/constants.ts:75`; inputs `(2 + 3) h`, `x h`, `(0 + 1) kB`, `1 kB`, `2 kB * 300 K`.
- **What happens:** `parsePostfix` (after a bare number) matches units first without checking `lookupConstant`, so `5 h = 18000 s` (hours) and `1 kB = 1 kB` (kilobyte). `parseMul` (after any other expression) still checks `!lookupConstant(t.text)` at line 411, so `(2 + 3) h = 3.31304e-33 J·s` (5 × Planck's constant), `x h` uses Planck's constant (while `x L` uses litres), `(1) kB = 1 kB` (because `(1)` returns `numNode`), and `(0 + 1) kB = 1.38065e-23 J/K` (Boltzmann constant). Also `2 kB * 300 K` multiplies kilobytes by Kelvin and displays `4800000 K` (dropping `dataKind`).
- **What should happen:** Consistent units-first behavior after any expression without an operator (`(2 + 3) h = 18000 s`, `x h = x hours`), with `*` (`2 * h`, `2 * k_B`) selecting constants/variables.
- **Suggested fix:** Remove `!lookupConstant(t.text)` from `parse.ts:411` to match `parsePostfix`. Consider removing the `kB` alias for Boltzmann's constant in `constants.ts:75` (keep `k_B`, `k_b`) since `kB` is universally kilobyte.

### 10. `round()`, `floor()`, `ceil()`, and `abs()` operate on raw SI base values, corrupting prefixed units, degrees, and °C/°F
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/value.ts:372-373, 493-495`; inputs `round(25.7 degC)`, `floor(1.7 mm)`, `round(45.6 deg)`, `floor(100 pF)`, `abs(-10 degC)`.
- **What happens:** `round(25.7 degC)` rounds `298.85 K` to `299 K` and displays **`25.85 °C`**; `floor(1.7 mm)` floors `0.0017 m` to **`0 m`**; `round(45.6 deg)` rounds `0.796 rad` to `1 rad` = **`57.2958°`**; `abs(-10 degC)` takes `|263.15 K|` and returns **`−10 °C`**.
- **What should happen:** Either `floor`/`ceil`/`round` round in the value's unit (`round(25.7 degC) = 26 °C`, `floor(1.7 mm) = 1 mm`, `round(45.6 deg) = 46°`) or require dimensionless arguments (throwing a clear `CalcError`); `abs(-10 degC)` should return `10 °C` (or reject affine temperatures).
- **Suggested fix:** Apply `floor`/`ceil`/`round` in the unit of `a.unitHint` (or `toDisplayParts(a)`) and reconstruct via `fromNumberAndUnit`, or restrict them with `requireDimensionless`. For `vAbs`, handle `a.tempKind` explicitly (or reject absolute temperatures).

### 11. Data rates display as frequency in `Hz`, and `dataKind` leaks across `*`, `/`, `min`, `max`, `atan2`, `parallel`
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/units.ts:665-673`, `lib/calc/value.ts:214, 234, 450-453, 502, 542`; inputs `10 MB / 1 s`, `100 Mb/s`, `8 bit * 1000 Hz`, `1 B * 1 B`, `1 / 1 B`, `min(1 B, 10)`, `atan2(1 dBm, 1 dBm)`, `parallel(1 B, 1 B)`.
- **What happens:**
  1. `chooseSmartUnit` only handles `dataKind` when `dimIsZero(dim)`. For `DIM_FREQ`, `10 MB / 1 s` displays as **`80 MHz`**, `100 Mb/s` displays as **`100 MHz`**, and `8 bit * 1000 Hz` displays as **`8 kHz`**.
  2. `dataKind` is a boolean rather than an exponent, so `1 B * 1 B = 8 B` and `1 / 1 B = 0.125 bit`.
  3. `extrema` (`min`/`max`), `vAtan2`, and `vParallel` do not check `dataKind` (and `vAtan2` does not check `logKind`), allowing `min(1 B, 10) = 1 B`, `atan2(1 dBm, 1 dBm) = 0.785398 rad`, `parallel(1 B, 1 B) = 4`.
- **What should happen:** `10 MB / 1 s = 80 Mbit/s` (with `MB/s` conversion chip); `1 B * 1 B` and `1 / 1 B` should not pretend to be `B`/`bit`; `min`/`max`/`atan2`/`parallel` should reject mismatched `dataKind`/`logKind`.
- **Suggested fix:** Add a `dataExp` (8th dimension or signed integer) or format `dataKind && dimEqual(dim, DIM_FREQ)` as `bit/s` (`kbit/s`, `Mbit/s`, `Gbit/s`, `B/s`, `MB/s`); add `dataKind`/`logKind` checks in `extrema`, `vAtan2`, and `vParallel`.

### 12. Complex impedance shorthand mis-scales nested products and fails on `j*0` and `≤ 1e-14` SI magnitudes
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/eval.ts:126-138, 214-243`; inputs `50 + j * 1000 * 1 mOhm`, `50 + j*0 Ohm`, `50 + j*1 fF`, `50 + j * 10 kOhm / 1000`.
- **What happens:**
  1. `extractAttachedUnit` walks recursively into `*`, so `50 + j * 1000 * 1 mOhm` grabs `mOhm` and silently promotes `50` to `50 mΩ`, returning **`0.05 + j 1 Ω`** instead of `50 + j 1 Ω` (or an error).
  2. `isPurelyImag` uses `ZERO_EPS * Math.max(1, Math.abs(v.re))` (`eval.ts:127`), so `50 + j*1 fF` (`1e-15 <= 1e-14`) and `50 + j*0 Ohm` fail with `Dimension mismatch`.
- **What should happen:** `50 + j * 1000 * 1 mOhm` should not silently scale `50` by `1e-3`; `50 + j*1 fF` and `50 + j*0 Ohm` should work consistently with `50 + j*1 pF`.
- **Suggested fix:** Restrict `extractAttachedUnit` to direct `j * (num unit)` / `(num j) unit` forms (and check that `unit.dim` equals `r.dim`); remove `Math.max(1, ...)` from `isPurelyImag` (matching `value.ts:58`), and allow `r.im === 0 && r.re === 0` when `expr.right` explicitly contains `j`/`i` with an attached unit.

### 13. `solveEquationSymbolic` fails on custom `dB` equations and drops attached units
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/invert.ts:75-77, 174-178`; custom layout `G = db(V_out / V_in)` (`G` defaultUnit `dB`) solving for `V_out`; `solveEquationSymbolic('y = (x) mm', 'x')`.
- **What happens:** `isolateSingle` inverts `db(...)` to `10^(G / 20)`. Because `G / 20` keeps `logKind: 'dB'`, `vPow` throws `Exponent requires a dimensionless argument (got dB)`. For `attach`, line 75 silently drops the unit, rearranging `y = (x) mm` to `x = y` (off by 1000×).
- **What should happen:** `G = db(V_out / V_in)` solves for `V_out = V_in * fromDb(G)`; `y = (x) mm` solves for `x = y / (1 mm)` (or returns `null` for affine/log units).
- **Suggested fix:** Invert `db`/`db20` to `callNode('fromDb', [otherSide])` and `db10` to `callNode('fromDb10', [otherSide])` (and support `dbm`/`fromDbm`/`fromDb`/`fromDb10`); for `attach`, divide `otherSide` by `unitNode(targetSide.unit)` when linear (`!tempKind && !logKind`), else return `null`.

### 14. `ansN` history references drift after any symbolic entry, and committing `R = ans * 2` or `R = R * 2` breaks the variable
- **Severity:** Bug *(confirmed by reading)*
- **Location / Input:** `pages/calculator/main.tsx:142-171, 181-202`, `components/Calculator/HybridView.tsx:130-132`.
- **What happens:**
  1. `HybridView` labels every history row `ans${idx + 1}` (including symbolic `diff`/`int` rows), while `main.tsx:154-155` only pushes numeric evaluations into `historyValues`. After one symbolic entry, every later `ansN` button inserts an index off by 1 (referencing the wrong entry or throwing `"does not exist"`).
  2. Committing `R = ans * 2` or `R = R * 2` saves the raw RHS into `variables`. `evaluateVariableSet` runs without `ans` and without `R`'s prior value, immediately failing `R` with `No previous result available for "ans"` or `R uses itself` and removing `R` from `sharedVars`.
- **What should happen:** `ansN` always matches the row labeled `ansN`, and committing `R = ans * 2` or `R = R * 2` stores a valid value for `R`.
- **Suggested fix:** Make `historyValues` a `(CalcValue | undefined)[]` aligned 1:1 with `history` (pushing `undefined` for symbolic/failed items, as `lineValues` does in `eval.ts`). In `handleCommit`, when `rhsExpr` references `ans`/`ansN` or `result.assignedName` itself, store the formatted numeric result `result.text` instead of the unresolvable RHS.

### 15. Layout solver drops imaginary part on bare complex inputs, breaks "Send to Calculator" for non-literal bare inputs, and loses `latex`/`solvers` on edit
- **Severity:** Bug *(confirmed by probe for 1–2, reading for 3)*
- **Location / Input:** `lib/calc/layouts.ts:628-634, 684`; `components/Calculator/LayoutEditorModal.tsx:150-158`.
  - Ohm's law with `I = 10 mA`, `R = 50 + j*30` (bare complex) → `500 mV` (`im = 0`).
  - Ohm's law with `I = 10 mA`, `R = 4.7k` → solves `47 V`, but "Send to Calculator" produces `R = 4.7k` (dimensionless), so Notebook evaluates `V = 47 A`.
- **What happens:** `withDefaultUnit` calls `fromNumberAndUnit(val.re, defUnit)` (dropping `val.im`). `buildCalculatorExpr` only appends `defaultUnit` for plain numeric literals matching `/^[+-]?\d.../`, missing SPICE suffixes (`4.7k`) and expressions (`2 + 3`). `LayoutEditorModal` omits `editingLayout.latex` and `editingLayout.solvers` when saving edits.
- **What should happen:** `50 + j*30` in an Ohm field yields `50 + j 30 Ω` (`500 + j 300 mV`); "Send to Calculator" emits `R = (4.7k) ohm` (`47 V`); editing a layout's name/description preserves its `latex` and `solvers`.
- **Suggested fix:** Use `applyUnit(val, defUnit)` in `withDefaultUnit`. In `buildCalculatorExpr`, track which fields received `defaultUnit` (from `finish`) and wrap their raw string as `(${raw}) ${v.defaultUnit}` when non-literal. Preserve `editingLayout.latex` and `editingLayout.solvers` in `LayoutEditorModal` when `equation` is unchanged.

### 16. Excel TSV export outputs Unicode minus (`−`) and mis-splits reciprocal units (`1/s`, `1/mol`)
- **Severity:** Bug *(confirmed by reading + probe of `N_A`)*
- **Location / Input:** `pages/calculator/main.tsx:44-55`, `components/Calculator/VariablesPanel.tsx:97-116`; any negative variable, small exponent (`1e−6`), or `N_A` (`6.02214e23 1/mol`).
- **What happens:** `formatRealNumber` emits U+2212 `−` (`−5`, `1.5e−6`), which Excel treats as text rather than a number. And `splitValueAndUnit`'s `/^[+-]?\d/.test(tail)` matches `1/mol`, `1/s`, and `1/m`, leaving `Unit` blank and placing `6.02214e23 1/mol` into `Value`.
- **What should happen:** Excel pastes numeric cells cleanly with ASCII `-`, and reciprocal units split into `Value = 6.02214e23`, `Unit = 1/mol`.
- **Suggested fix:** Replace `−` with `-` in `handleCopyExcel`, and compute `numericPart` / `unitPart` from `chooseSmartUnit` (or guard the tail check with `!/\//.test(tail)` and match `^[+-−]?\d`).

### 17. `0 degF` displays as `1.06581e−14 °F`
- **Severity:** Bug *(confirmed by probe)*
- **Location / Input:** `lib/calc/value.ts:96, 566`, `lib/calc/units.ts:754`; input `0 degF`.
- **What happens:** Converting `0 °F → 255.3722222222222 K → °F` leaves floating-point noise `1.0658141036401503e-14`, displayed as `1.06581e−14 °F`.
- **What should happen:** `0 °F`.
- **Suggested fix:** Snap displayed °C/°F values with `Math.abs(val) < 1e-12` to `0` in `toDisplayParts` and `formatWithSmartUnit`.

### 18. Additional parser, unit, calculus, and scope edge cases
- **Severity:** Bug / Risk *(items a–g confirmed by probe; h–i confirmed by reading)*
  - **a. `10 MEG` (spaced) fails** (`lib/calc/parse.ts:502` checks `meg`/`Meg`, omitting `MEG` which is in `BARE_PREFIXES`). Fix: add `|| t.text === 'MEG'`.
  - **b. `25 °c` evaluates to `1.308e8 m/s`** (`lib/calc/parse.ts:151` only consumes uppercase `°C`/`°F`, leaving lowercase `c` as speed of light). Fix: accept `°c`/`°f` in tokenizer and `units.ts`.
  - **c. `2 * 1 Np in dB` throws `Cannot convert dimensionless to dB`** (`lib/calc/value.ts:212, 321`: `vMul` drops `unitHint = Np`). Fix: track `Np` via `logKind` or preserve `unitHint` under scalar scaling.
  - **d. `fromDb(6 + j*3)` / `fromDb10(...)` silently drop `im`, and `diff(x^3, x, 2 + j)` ignores `im` and dimension on order** (`lib/calc/eval.ts:328-343, 477`). Fix: call `requireReal` (and `requireDimensionless` for derivative order).
  - **e. `diff((x^2) m, x)` drops `m` (`2·x`), and `int(1 / (-4 + x^2), x)` returns complex `atan(x/sqrt(−4))/sqrt(−4)`** (`lib/calc/calculus.ts:292-295, 733`). Fix: preserve `attachNode(diffOnce(expr.expr, x), expr.unit)` in `diffOnce`, and guard `quad.constTerm` against negative numeric literals in `integrateReciprocal` (emitting the real `ln|(x-a)/(x+a)| / (2a)` form).
  - **f. Extreme masses (`m_e`, `m_p`, `5.97e24 kg`) format in grams (`9.10938e−28 g`, `5.97e27 g`) instead of `kg`** (`lib/calc/units.ts:549, 710-712` falls back to `pow === 0`, which is `g`). Fix: fall back to `kg` (`pow === 3`) for out-of-range `DIM_MASS`.
  - **g. Torque hints duplicate the output for `lbf·ft` and `lbf·in`** (`lib/calc/value.ts:664-665` only suppresses `'in·lbf'`/`'ft·lbf'`, not `'lbf·in'`/`'lbf·ft'`), and **`scope.ts` breaks on `Object.prototype` names (`toString`, `constructor`, `valueOf`)** (`lib/calc/scope.ts:98, 120, 140` uses plain `{}` with `if (entries[name])`). Fix: check both orders in `getCompanionHints`, and use `Object.create(null)` or `Object.hasOwn` in `scope.ts`.
  - **h. `ResultDisplay` leaves invalid conversion chips visually active** (`components/Calculator/ResultDisplay.tsx:86-99`): clicking `dBm` on `0 W` / `-5 W` or `dBV` on `0 V` / complex `V` catches the `vConvert` error and keeps showing the unconverted value while the chip stays highlighted `aria-pressed="true"`. Fix: filter non-positive/complex values out of log suggestions or clear `selectedUnit` on catch.
  - **i. `VariablesPanel` allows reserved names (`j`, `i`, `to`, `as`, `ans`)** (`components/Calculator/VariablesPanel.tsx:56`): defining `j = 5` silently breaks all complex expressions, and defining `to` creates an unreachable variable. Meanwhile Greek names (`ω`, `τ`) work in the bar but are rejected in the form. Fix: reject reserved names (`to`, `as`, `in`, `angle`, `ans`, `prev`, `j`, `i`, known functions) in `VariablesPanel` and align the identifier regex with `parse.ts`.

### 19. UI, i18n, and phone-width layout gaps
- **Severity:** Risk / Suggestion *(confirmed by reading)*
- **Locations:**
  - `styles/CalculatorLayouts.module.css:370`: `.guideGrid` uses `minmax(310px, 1fr)`, which overflows 320px–334px phone viewports once `.main` padding (`0.75rem` × 2) is subtracted. Fix: `minmax(min(310px, 100%), 1fr)`.
  - `components/Calculator/VariablesPanel.tsx:84, 88`: hardcoded English validation strings (`'Use letters, digits, and _...'`, `'Enter a value or expression.'`) bypass `useI18n()` in Norwegian mode.
  - `pages/calculator/main.tsx:322`: hardcoded English `PageHead` `description` even though `calc.metaDescription` is translated in `lib/ui/i18n/calculator.ts:4, 258` and unused.
  - `components/Calculator/NotebookView.tsx:131-166` + `styles/Calculator.module.css:608-697`: the textarea and result gutter can drift vertically if resized or horizontally scrolled; on phones (`<= 680px`), all results stack below the full textarea instead of per-line; `.notebookErr` clips at `max-width: 240px` with a hover-only `title` attribute (unreadable on mobile).
  - `components/Calculator/QuickBarView.tsx:61-78`: missing `Escape`-to-clear shortcut (present in `HybridView.tsx:110`); both views label the history-only clear button `"Clear memory"` while `calc.history.clearHistory` is already defined in `i18n/calculator.ts:35`.
  - `lib/calc/eval.ts:528-535`: Notebook `//` inline comments silently turn Python-style `10 // 2` into `10` (risk: `#` is already documented for comments; consider keeping `//` only at line start or after whitespace, or warning).

---

## Ranked Feature Suggestions (for an Electronics / RF Engineer)

1. **50 Ω RF system conversions & hints:** Companion `V_rms` / `V_pp` / `dBµV` (in 50 Ω) hints on `dBm`/`W` results, plus functions `vswr(Gamma)`, `gamma(Z, Z0)`, `rl(VSWR)` (return loss / mismatch loss), and canonical formatting for noise spectral density (`nV/√Hz`, `pA/√Hz`).
2. **Parenthesized unit conversions:** Allow `parseConvert` inside parentheses so mixed log/linear expressions like `(30 dBm in W) + (20 dBm in W) in dBm` work in one line.
3. **Configurable display precision & notation (Auto / Eng / Sci / Fixed):** Hardcoded 6 significant digits hides small deltas common in RF/ADC work (e.g. `100 MHz + 10 Hz` displays as `100 MHz`).
4. **RKM / BS 1852 component shorthand & missing everyday/RF units:** Support `4k7`, `10R`, `2u2`, `100n`; add `mph`, `bit/s`/`Mbps`/`Gbps`, `dBc`, `dBi`, canonical thermal resistance `K/W` (`°C/W`), and `kWh` in energy suggestions.
5. **More RF / power / mechanical presets in Equation Layouts:** Thermal resistance (`T_j = T_a + P * R_th`), thermal noise floor (`P_n = k_B * T * B`), skin depth (`δ = 1/√(π f µ σ)`), FSPL, `dBm ↔ V_rms` (50 Ω), and torque/mechanical power (`τ = F * r`, `P = τ * ω`).
6. **Hex / binary literals and base conversion chips:** `0x` / `0b` inputs and `hex` / `bin` chips for register masks, timer counts, and ADC codes.
