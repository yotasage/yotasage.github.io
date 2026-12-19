# BL566a, engine: a meter's SENSOR set-up and SENSOR? (2026-12-18)

Step 1 of [notes-BL566-R0.md](notes-BL566-R0.md) (D-S1 to D-S5), framework-free code and unit tests only, on branch
`bench-sensor`. No page change, no browser, no instrument.

## What changed

- `lib/bench/drivers/hmc8012sensor.ts` (new; `hmc8012.ts` is near the 40 KiB budget, so the new logic lives here):
  `SensorSetup` `{ pt, wires: 2 | 4, unit: 'C' | 'F' | 'K' }`, `sensorOf(conf, unit)`, `tempUnit(reply)`, `isTempConf`,
  `sensorKey`, `sameSensor`, `zeroIn`, `tempAscii` (`degC`, `degF`, `K`), `stateLine(lastConf)`, `readSensor` (one compound
  question), `askCount`, `SensorWatch`, `SENSOR_TEXT` (`'SENSOR?'`), `SENSOR_ALLOW` / `SENSOR_CONSOLE` (the policy lists).
- `drivers/hmc8012.ts`: `MeterState.sensor` (non-null only on SENS). `readState` on SENS adds
  `UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?`; the state poll is `CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?` only while the last
  `CONF?` was `TEMP`, then `TEMP:NULL?;:TEMP:NULL:VAL?`; when `CONF?` turns to `TEMP` in a poll, the same refresh asks
  `UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?` at once. `nullOn`/`nullValue` hold SENS's null. `settingsKey` adds
  `|PT100|2|F` on SENS (DC V keys unchanged); `changed` gets `sensor`. New event `{ kind: 'sensor', invalid, text, count }`.
- SENSOR? (D-S4): after each poll reply on SENS, a 0 °C in the unit (±0.01) asks `CALC:AVER:COUN?` (one out at most, at
  most one per ADC period, a plain `session.query` outside the tracker's timing); nothing for any other value or function.
  Invalid when the count stood still for `max(1 s, 3 periods)`; a rise ends it, a fall restarts the watch, a non-zero
  reading ends it at once, a new `settingsKey` ends it (event with `text: ''`). While invalid, readings whose value is
  0 °C get `text: 'SENSOR?'` and value NaN (HMC file `;Invalid;`, plain CSV blank); the tracker keeps the raw text, so
  held values, display lag and row counts are as before (tests: rows equal conversions). Works with `setEvery` (L1).
- Sim (`sim/hmc8012.ts`): `pt`, `wires`, `unit`, `tempNullOn`, `tempNullValue`, the attached `sensorPt`/`sensorWires`,
  `statCount`, `sensorBad`; `CONF?` from them; `UNIT:TEMP?`/`C|F|K` (others `-101`), `TEMP:TRAN:TYPE?`/set,
  `TEMP:TRAN:RTD|FRTD:TYPE?`/set (PT100/500/1000, others `-101`), `TEMP:NULL?`, `TEMP:NULL:VAL?`, `CALC:AVER:COUN?`;
  `FETC?` on SENS in 0.1 °C steps in the unit as float32 (`2.32000008E+01`, `7.30400009E+01`, `2.95950012E+02`);
  SENSOR? reads 0 °C in the unit and the count stops; a SENSOR setting or function change clears the count. The
  compound rule: a header without a leading colon is relative to the previous header's branch (`-113` if unknown).
- Logs (D-S5): HMC header `#Sensor;PT100`, `#Connection;2W`, `#Unit;degF` after `#Function;TEMP`, column
  `"TEMP[degF];Flag;Timestamp"`, `#Null`/`#Null Value[degF]`; plain CSV `# Function: TEMP; sensor: PT100; connection: 2W;
  unit: degF; …` and `Time,TEMP [degF]`; DC V files byte for byte as before (pin tests pass). Events: `state`/`settings`
  lines add `; sensor=PT100; wires=2; unit=F` after `conf=` (the file's `; `-separated pairs, not spaces); new kind
  `sensor`: `invalid=yes; reading=3.20000000E+01; count=71` and `invalid=no; reading=…`.
- Diagnostics: SENSOR? start is a `fault` (a warning), its end a `settings` note; no new `DiagKind` (that needs page
  words and a protocol bump: BL566b may add `sensor`/`sensorEnd`).
- `view/format.ts`: `meterUnit(state)` (`°C`/`°F`/`K` on SENS, °C while unknown; else `unitOf`).
- Readers: combine.ts reads `TEMP[degC]` and old `TEMP` alike (quantity and unit key the column); the plotter's
  `lib/waveforms/hmcLog.ts` maps `degC`/`degF` to `°C`/`°F` as it maps `Ohm`.

## Decisions within the contract

- A 0 °C reading before the count has stood still for the hold is written as a real 0 (about 1 s of rows at the start
  of a SENSOR? stretch; with L1, the first one or two interval readings): the contract's "invalid when …", no guess.
- An unknown connection word counts as 2-wire; an unknown unit reply as °C. `UNIT:TEMP?` may reach a meter in the one
  state poll after it left SENS at the panel (the last `CONF?` was SENSOR's); a 3-part reply is accepted then.

## For BL566b

- Simulated bench: `SimBenchOptions.sensor` / `SimTest` `'sensor'` (meter 1 SENS °F, meter 2 SENS 4W on a 2-wire PT100,
  SENSOR?). The page needs `'#sim-sensor': 'sensor'` in `SIM_HASH` (`components/Bench/BenchTool.tsx:45`). The harness's
  `ui/fake/devices.mjs` can call `simSensor(meter, 'F' | 'invalid')` from `bench/sim/hmc8012`.
- Page callers still on `unitOf(func)` (switch to `meterUnit(meter)`): `BenchDeck.tsx:99` (and `:108`, NaN shown as
  over range: show `SENSOR?` when `text === SENSOR_TEXT`), `FrontPanel.tsx:140`, `InstrumentPanel.tsx:78` and `:209`,
  `items.ts:109`, `LogPlan.tsx:34` (`tolUnitOf`), `ScreenFront.tsx:61`; `live.ts:70` re-exports `unitOf`.
- `worker/core.ts` (39 947 bytes), `drivers/hmc8012.ts` (39 834) and `docs/bench/modules.md` (40 360) are near the budget of 40 960: split before adding to them.

## Tests

New: `drivers/hmc8012sensor.test.ts` (12), `log/sensorLog.test.ts` (3); `store.test.ts` writes the `sensor` kind.
Full run on Node 22: 2 454 tests, 2 446 pass, 3 skipped, 5 fail, all timing budgets under load (plotter ticks F52,
export slices, analysis jobs, spectrogram; INL levels' 16-bit run 2.0 s); every bench test passes.
