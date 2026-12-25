# Notes from step D4 (R9 layouts)

## What was built

- **Seven new built-in layouts** (26 in all), each with a preset solver per variable and the hand calculation of its
  example in a comment:
  - Power & DC: `junction-temperature`, `T_j = T_a + P * R_th` (°C, W, K/W).
  - RF & Waves: `thermal-noise-floor`, `P_n = k_B * T * B` (P_n in dBm); `skin-depth`,
    `delta = 1 / sqrt(pi * f * mu0 * mu_r * sigma)`; `free-space-path-loss`, `FSPL = db(4 * pi * d * f / c)` (dB).
  - Decibels: `dbm-vrms`, `P_dBm = dbm(V_rms^2 / R)` (R = 50 Ω in the example).
  - Mechanics (new category): `torque`, `tau = F * r`; `mechanical-power`, `P = tau * omega`.
- The presets moved out of `lib/calc/layouts.ts` into the new `lib/calc/layoutPresets.ts` (layouts.ts would have passed
  40 kB); `layouts.ts` re-exports `BUILTIN_LAYOUTS`, so no importer changed.
- **Words**: names, descriptions and labels in English and Bokmål. `LayoutsView` now looks up a label of the layout's
  own first (`calc.varLabel.<layout id>.<symbol>`, e.g. `calc.varLabel.torque.tau` "Torque (τ)"), then the symbol's
  shared label, since `tau`, `T`, `P`, `R`, `r`, `d` and `omega` already had labels meaning something else.
- **Conductivity has SI prefixes** (`display.ts`, range µ…G): `58 MS/m` showed as `58000000 S/m` before.
- **Checks**: `scripts/harness/calc/check-layouts-2.mjs` (10 checks, in `npm run check`); `check-layouts.mjs`'s round trip
  compares an ω solved in rad/s with a speed typed in rpm after converting it.

## Decisions

- **Mechanics is a new category**: torque and shaft power are not electrical, and none of the five fitted.
- **ω in rpm or Hz works**: the engine holds `1000 rpm` as 16.667 Hz (cycles), so the solvers convert:
  `P = tau * (omega in rad/s)`, `tau = P / (omega in rad/s) in N*m`. P/τ has the unit 1/s, which the engine reads as Hz,
  so ω is solved as `2 * pi * (P / (2 * pi * tau))` (P/(2πτ) is the speed in rev/s, 2π times it is ω in rad/s); its LaTeX
  shows ω = P/τ. Torque is `F * r in N*m` so it shows as a torque, not as joules.
- **Noise power defaults to dBm** (the layouts support a log default unit); `(P_n in W)` in the T and B solvers takes a
  level in dBm or a power in W alike. The companion hints show it in W.
- **µr is a variable** (no unit, example 1), so iron or nickel work; σ rather than ρ (`1/(17.2 nOhm*m)` can be typed).
- **The brief's 65.9 µm for copper at 1 MHz is 66.0855 µm** with σ = 5.8e7 S/m and µ0 (worked out by hand in the check).
- Examples carry enough digits that every variable solves back to a round value (`-113.975187 dBm` gives 290 K and 1 MHz).

## Example inputs and results for D5

- Junction temperature: T_a 25 °C, P 2 W, R_th 10 K/W → T_j 45 °C; 300 K, 0.5 W, 40 °C/W → 46.85 °C.
- Thermal noise floor: 290 K, 1 MHz → −113.975 dBm (4.00388 fW); 290 K, 1 Hz → −173.975 dBm.
- Skin depth: 1 MHz, 58 MS/m, µr 1 → 66.0855 µm.
- Free-space path loss: 1 km, 2.4 GHz → 100.052 dB.
- dBm ↔ V_rms: 0 dBm in 50 Ω → 223.607 mV; 1 V in 50 Ω → 13.0103 dBm.
- Torque: 10 N on 0.5 m → 5 N·m. Mechanical power: 1 N·m at 1000 rpm → 104.72 W; 5 kW at 3000 rpm → 15.9155 N·m.
