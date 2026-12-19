# Notes from step D1 (engine: R3, R4, R5, R8)

## What was built

- **R3 resistor code** (`lib/calc/parse.ts`, `RKM_RE` in `parsePostfix`): an integer followed without a space by
  `k K M G T P u µ μ n p f` and digits is the letter as decimal point (`4k7` = 4700, `2u2` = 2.2e−6), dimensionless like
  `4.7k`; `R` with or without digits is ohms (`4R7`, `10R`, `0R1`, `0R005`). Units are looked up first, so `4K` is still
  4 kelvin and `5m` 5 metres.
- **R4 number bases**: literals in the tokenizer (`0xFF`, `0b1010`, `0o17`, any case, `_` allowed); targets `hex`, `bin`,
  `oct` in `lib/calc/bases.ts` as `UnitSpec`s with `base` set (not units: `5 hex` is an error). `vConvert` checks the value
  (`baseConversionError`) and pins the hint; `formatValueText`/`formatValueLatex` print `0xFF` / `\texttt{0xFF}` through
  `formatInBase`. `chooseSmartUnit` ignores a base hint, so history storage, TSV and `baseSI` keep the decimal value.
  `suggestValueConversions` adds `hex` and `bin` for plain dimensionless numbers (no unit hint); the filter drops them
  for non-integers. The chips work through the UI's existing path (`vConvert` + `formatValueText`); no component changed.
- **R5 conversions in brackets**: `(`…`)` and function arguments parse with `parseConvert`; a target ends at the `)` or
  `,` that closes its bracket (`targetEnd`), so `isTopLevelInConversion` (inch) and `isAsConversion` (attosecond) work the
  same inside brackets.
- **R8 units** (`lib/calc/units.ts`): `mph`; `bps` (prefixable, data rate: `kbps`, `Mbps`, `Gbps`); `dBc`, `dBi` as
  `LogKind`s with `isRelLog`; thermal resistance `DIM_THERMAL_RES` with canonical `K/W` and chips `K/W`, `°C/W`; `kWh` in
  the energy chips, `mph` in the velocity chips.
- `getCompanionHints` moved from `value.ts` to the new `lib/calc/hints.ts` (value.ts would have reached 40.4 kB).

## Decisions

- **No `m` resistor code**: `m` after a number is metres in this calculator, and `1m2` could be meant as 1 m²; `1m5`
  gives "Unknown identifier" instead of a silent 0.0015. `K` is accepted as kilo (`4K7`, as printed on schematics); only
  upper-case `R` marks ohms (`2r` stays 2·r). Only an integer before the letter (`1.5k7` is an error).
- **Negative numbers in a base** show a minus before the prefix: `−0xFF` (LaTeX `-\texttt{0xFF}`), not two's complement.
  Digits are upper case, prefixes lower case. Integers up to 2^53 − 1; IEEE noise around an integer is accepted
  (`0.1*3*10 in hex` = `0x3`). A base literal followed by a letter or digit it does not use is an error (`0b102`), so a
  unit after a literal needs a space (`0xFF Hz`).
- **A literal shows its decimal value** (`0xFF` → `255`, input LaTeX `\texttt{0xFF}`); the hex chip shows it back.
- **dBc/dBi**: relative + relative keeps the tag when equal or the other is `dB`, else plain `dB` (`3 dBi + 2 dBc` = 5 dB);
  relative − same relative is `dB` (`5 dBi − 2 dBi` = 3 dB); relative ± dB keeps the tag; absolute ± relative keeps the
  absolute tag; a relative level converts only to itself (`3 dBi in dB` is an error, as are dBi ↔ dBm/W); scaling
  (`2 * 3 dBi`) keeps the tag; `fromdb()` takes them. They get no chips.
- **°C/W** already worked (`25 degC/W`, a temperature step) and now displays as `25 K/W`; the `°C/W` chip shows it in °C/W.
- **`bps` symbols** stay as typed when forced (`in Mbps` → `1000 Mbps`); unforced values show as `Mbit/s`.

## For D2–D5

- **Sizes**: `units.ts` is 39.2 kB, `value.ts` 37.4 kB. D2's noise-density display needs room in `units.ts`: split first
  (e.g. move "Compatible Unit Suggestions" to `lib/calc/suggest.ts`; importers are `eval.ts` and `check-units.mjs`).
  D2's 50 Ω hints go in `lib/calc/hints.ts`. `check-eval.mjs` is at 39.4 kB: new checks go in `check-syntax.mjs` or a new file.
- D3 (display precision): `formatInBase` ignores digits on purpose (an integer in a base is exact).
- Example expressions for D5 (exact results as the engine shows them):
  - `4k7 Ohm || 4k7 Ohm` → `2.35 kΩ`; `4R7 + 10R` → `14.7 Ω`; `4n7 F` → `4.7 nF`; `2u2 H` → `2.2 µH`
  - `0xFF + 1 in hex` → `0x100`; `255 to bin` → `0b11111111`; `0b1010_1010` → `170`; `-255 in hex` → `−0xFF`;
    `0o17` → `15`
  - `(30 dBm in W) + (20 dBm in W) in dBm` → `30.4139 dBm`; `(1 inch in mm) * 2` → `50.8 mm`;
    `max(1 km in mi, 1 mi)` → `1.60934 km`
  - `100 km/h in mph` → `62.1371 mph`; `1 GB / 8 s in Mbps` → `1000 Mbps`; `20 dBm + 3 dBi` → `23 dBm`;
    `-30 dBc + 10 dBm` → `−20 dBm`; `10 K / 2 W` → `5 K/W`; `10.8 MJ in kWh` → `3 kWh`
- Checks: `scripts/harness/calc/check-syntax.mjs` (24 checks, in `npm run check`).
