# Notes from step D2 (engine: R7 RF helpers, 50 Ω hints, noise densities)

## What was built

- **Split first**: the display half of `units.ts` (canonical units `CANON_ROWS`, `chooseSmartUnit`, `formatRealNumber`/
  `formatRealLatex`, `formatWithSmartUnit`, `formatDimBaseSI`, `suggestConversions`) moved to the new
  `lib/calc/display.ts`; `units.ts` (now about 25 kB) keeps the registry and the unit parser and exports `cleanExp` and
  `formatSupText` for it. No re-export from `units.ts`: `display.ts` imports `units.ts`, and a re-export would make an
  import cycle in which `display.ts` runs before `dimKey` exists. Importers (`ast`, `eval`, `history`, `tsv`, `value`,
  `check-units.mjs`) import from `display.ts` directly.
- **RF functions** in the new `lib/calc/rf.ts`, called from `evalFunctionCall` in `eval.ts`, listed in `KNOWN_FUNCTIONS`
  (`parse.ts`), printed in LaTeX by `ast.ts`: `gamma(Z, Z0)` → `\Gamma(…)`, `vswr` → `\operatorname{VSWR}`, `rl` →
  `\operatorname{RL}`, `ml` → `\operatorname{ML}`, `vswr2gamma(S)` → `\left|\Gamma\right|(\operatorname{VSWR} = S)`.
- **50 Ω hints** in `hints.ts` (English labels, like every other hint label; the page shows `hint.label` as it is):
  a power in W, dBm or dBW gets `V rms in 50 Ω`, `V pp in 50 Ω` (2√2·V rms) and `Level in 50 Ω` (dBµV); a dBV or dBµV
  level gets `Power in 50 Ω` (dBm).
- **Noise densities**: `DIM_NOISE_V` (V/√Hz) and `DIM_NOISE_I` (A/√Hz) in `units.ts`; canonical rows in `display.ts`
  (`V/√Hz` prefixed p…(none), `A/√Hz` prefixed a…(none)), LaTeX `\text{n}\text{V}/\sqrt{\text{Hz}}`, chips
  `pV/√Hz nV/√Hz µV/√Hz` and `fA/√Hz pA/√Hz nA/√Hz`. The unit parser reads `√Hz`, `√(Hz)`, `sqrt(Hz)` and `rtHz` as
  `Hz^0.5` and shows an exponent ½ as `√` (`µV/√Hz`). The expression tokenizer reads `√` as sqrt (`√2`, `√x`, `√(…)`),
  and a unit chain after a number takes `sqrt(unit)` (`10 nV/sqrt(Hz)` is one unit, like `100 km/h`).

## Decisions

- **A plain number given to `gamma` is ohms** (Z or Z0), as the calculator's impedance shorthand `50 + j*30` is a plain
  complex number until a unit follows. Anything else must be in Ω (`gamma(10 V)` is an error). Z0 may be complex; the
  formula is the voltage reflection coefficient (Z − Z0)/(Z + Z0), not the power-wave form with Z0*.
- **`vswr` at |Γ| = 1 is an error** ("infinite… total reflection") and |Γ| > 1 too, rather than ∞: an ∞ value would not
  survive history storage or the chips. `ml` needs |Γ| < 1. `rl` takes any |Γ| > 0 (a negative return loss is real for
  an active reflection); `rl(0)` is an error (infinite). Γ may be complex or a percentage (`vswr(20 %)` = 1.5).
- **`vswr2gamma`** for VSWR → |Γ|: it reads as what it does, follows MATLAB RF Toolbox's `z2gamma`/`gamma2z` naming, and
  cannot be mistaken for a unit or a variable. `rl` and `ml` return relative `dB` levels, so `rl(0.2) - 3 dB` works.
- **The RF names are not reserved** (`UNRESERVED_FUNCTIONS` in `parse.ts`): a name followed by `(` is always the call,
  so reserving them would only break variables such as `RL = 50 Ohm` (a load resistance, maybe already stored by the
  owner), `gamma` (propagation constant) and `ML`. The older functions stay reserved as before. `5 ml` stays
  millilitres (a unit after a number); `ml(0.2)` is mismatch loss. `Γ` itself is not an identifier character (not added).
- **No 50 Ω hint on a plain voltage**: every V result (a divider, Ohm's law) would get an RF line it rarely means; a dBV
  or dBµV level is an RF level, so only those get `Power in 50 Ω`. No 50 Ω hints for a zero, negative or complex power.
- **W/Hz left as is**: it has the dimension of energy and shows in J; telling a PSD from an energy needs a tag the value
  does not carry. `V²/Hz` and `dBm/Hz` are not added either.
- `rtHz` is read only inside a unit (`nV/rtHz`); a bare `rtHz` is not a unit.

## Example expressions for D5 (exact results as the engine shows them)

- `gamma(75 Ohm)` → `0.2`; `gamma(50 + j*50 Ohm)` → `0.2 + j 0.4` (Polar `0.447214 ∠ 63.4349°`)
- `vswr(gamma(75 Ohm))` → `1.5`; `vswr(0.2)` → `1.5`; `vswr2gamma(2)` → `0.333333`; `vswr2gamma(1.5)` → `0.2`
- `rl(0.2)` → `13.9794 dB`; `rl(gamma(100 Ohm))` → `9.54243 dB`; `ml(0.2)` → `0.177288 dB`;
  `ml(vswr2gamma(2))` → `0.511525 dB`
- `0 dBm` → hints `1 mW`, `223.607 mV` rms, `632.456 mV` pp, `106.99 dBµV`; `10 dBm` → `707.107 mV` rms, `2 V` pp,
  `116.99 dBµV`; `1 W` → `30 dBm`, `7.07107 V`, `20 V`, `136.99 dBµV`; `60 dBuV` → `1 mV`, `−46.9897 dBm` in 50 Ω
- `sqrt(4*k_B*300 K*1 kOhm)` → `4.07035 nV/√Hz` (thermal noise of 1 kΩ); `sqrt(2*q*1 mA)` → `17.9007 pA/√Hz` (shot noise)
- `4 nV/rtHz * sqrt(10 kHz)` → `400 nV`; `2 pA/√Hz * 10 kOhm` → `20 nV/√Hz`; `10 nV/√Hz in µV/√Hz` → `0.01 µV/√Hz`

## Checks

`scripts/harness/calc/check-rf.mjs` (16 checks, in `npm run check`): every function against hand-worked values, errors,
LaTeX, names (`5 ml`, `RL` as a variable beside `rl()`), the old dB functions, the 50 Ω hints, noise densities (all
spellings, display, chips, conversions, storage round trip, `√` as arithmetic).
