# BL566, research and plan: a meter's SENSOR set-up in full (2026-12-18)

The owner's request (2026-12-17, backlog BL566) and answers (2026-12-18): show what a meter on SENSOR is set to,
on the cards, on the bench view's fronts and in the tool's own log files; the unit the meter shows (°C, °F, K) must
be the unit the tool shows (on 2026-12-18 the owner set a meter to °F: the tool's number changed, its unit did not);
recreate the meter's own SENSOR menu on the bench view's front; on the Screen look, the line where DC V shows the
null shows the PT type and RTD ("make it look good"); the Standard look as the coordinator thinks best. Branch
`bench-sensor` (worktree `C:\repos\yotasage-bench-ui`), from `main` at dcf63710.

The facts are measured in [hmc8012.md](hmc8012.md), section "SENSOR, temperature with a PT100 (2026-12-18)": read
that section, not this note, for any command.

## Where it goes today

- `lib/bench/drivers/hmc8012.ts`: `readState()` (line ~266) reads `FUNC?`, `CONF?`, `ADCR?`, `TRIG:MODE?` and, for
  `VOLT` only, range and null; `refresh()` (~692) polls `CONF?;ADCR?;TRIG:MODE?` and the null for `VOLT` only;
  `settingsKey` (~738) is `func|range|rate`, and a change of it is a fresh state (~752). `confFunc` maps `TEMP` to
  `SENS`. The reading is `FETC?`, submitted at ~377 with `pollSink`; L1's `setEvery` polls it once an interval.
  `MeterState.conf` keeps `CONF?` unquoted (`TEMP, PT100, RTD`).
- `lib/bench/sim/hmc8012.ts`: `SENS` answers `CONF?` with a fixed `"TEMP, PT100, RTD"`; no unit, no PT type, no
  connection, no statistics count.
- `lib/bench/view/format.ts`: the unit per function, `TEMP` and `SENS` fixed to `°C`.
- `lib/bench/log/hmcFormat.ts`: `meterColumn` gives `SENS` the column `TEMP` with no unit; `meterHeader` writes
  `#Function;TEMP` and no sensor line; a NaN reading is written with the flag `Invalid`. The plain CSV writer, the
  combined file (`combine.ts`) and the events file's `state` line (`conf=…`) name columns and units from the same
  sources.
- Page: `components/Bench/ScreenFront.tsx` writes the null line (`bench.panel.null`) under the reading for a meter
  whose `nullOn` is known (DC V only today); `components/Bench/InstrumentPanel.tsx` holds the card (Standard look:
  `StandardFront`, find it with grep); `lib/bench/view/fronts.ts` `softKeys` gives the bench view's soft keys, the same
  for every function; `components/Bench/FrontPanel.tsx` `softSub` writes a soft key's second line.

## Decisions (the coordinator's, for the owner to see)

- **D-S1 The sensor in the state.** `MeterState.sensor: { pt: string; wires: 2 | 4; unit: 'C' | 'F' | 'K' } | null`,
  set while the function is SENS: PT type and wires from `CONF?` (`RTD` 2, `FRTD` 4; an unknown word keeps the
  word), the unit from `UNIT:TEMP?`, asked in the same compound as the state poll (`CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?`)
  only while the last `CONF?` was `TEMP` (it is not checked on a meter in DC V: never send it to one). The null of
  SENS from `TEMP:NULL?` and `TEMP:NULL:VAL?` into the existing `nullOn`, `nullValue`.
- **D-S2 A new file on a change.** `settingsKey` takes the PT type, wires and unit, so changing any of them at the
  panel while logging starts a new file, as a function change does (the header must stay true for every row).
- **D-S3 The unit everywhere.** One function gives a meter's unit from its state: `°C`, `°F` or `K` for SENS (°C
  while unknown); every place that used format.ts's fixed `°C` (the reading, trends, Detailed's figures, the
  tolerance's absolute, the console's words if any) takes it.
- **D-S4 SENSOR? is an invalid reading.** In SENS, a `FETC?` equal to 0 °C in the unit (0, 32, 273.15 within
  0.01) is taken as invalid when the statistics count `CALC:AVER:COUN?` has not risen for at least 1 s (or three
  conversion periods, whichever is longer): ask the count only while the reading equals that value (at most one count
  query a poll, none while the value is anything else), so a valid meter costs nothing more. A count that falls
  resets the watch. An invalid reading is NaN in the reading (`Invalid` in the HMC file, blank in plain CSV as
  today), shown as **SENSOR?** on the display as the meter does, a gap in the trends; the events file gets one line
  when it starts and one when it ends (not one a reading), and a diagnostic warning, as other faults do.
- **D-S5 The log files.** HMC format, after `#Function;TEMP`: `#Sensor;PT100`, `#Connection;2W` (or `4W`),
  `#Unit;degC` (or `degF`, `K`), and the column `"TEMP[degC];Flag;Timestamp"` (ASCII like `Ohm`, so Excel and the
  plotter read it without an encoding question); `#Null` and `#Null Value[degC]` as DC V has them. Plain CSV and the
  combined file name the column with the same unit. The meter's own log writes kelvin with no sensor line: nothing to
  match there. The events file's `state` line adds `sensor=PT100 wires=2 unit=F`.
- **D-S6 The Screen look** (owner: where DC V shows the null): a line of two small marks in the screen's own font
  and colours, `PT100` and `RTD 2W` (`RTD 4W` for FRTD), left aligned where `Null: …` stands; the null follows at
  the right of the line only while it is on. The reading's unit `°C`/`°F`/`K` as the meter writes it. SENSOR? in the
  reading's place, in the reading's colour, as on the meter (`img/sensor-2026-12-18/sensor-unit-F.png`).
- **D-S7 The Standard look:** the same facts in its own style: under the reading one quiet line `PT100 · 2-wire ·
  °F` (Bokmål `2-leder`), and the null only while on; SENSOR? as the reading with a short reason on hover ("No valid
  reading: check the sensor and the 2W/4W setting").
- **D-S8 The bench view's SENSOR menu.** While the meter is on SENS, the main menu's first page is the meter's own:
  PT Type (second line `PT100`), Connection (`2W 4W`, the one set marked as the meter marks it), Unit (`°F`), Null
  (`0 °F` or `Off`), and PAGE in the fifth place (the meter leaves it empty; the tool needs PAGE to reach page 2 with
  ADC Rate and the link key). The four are control keys: they ask `requestControl` and are refused with the reason
  every control key gives today (control is phase B3). Help words for each, English and Bokmål.

## Steps

1. **BL566a, engine** (framework-free, unit tests only): D-S1 to D-S5 in the driver, the simulator (SENS with a
   settable unit, PT type, wires, null and a statistics count that stops in a SENSOR? state, and the leading-colon
   compound rule: a compound header without the colon from another branch is `-113` there too), format.ts, the log
   writers, the events line; tests for each, against the replies measured on 2026-12-18.
2. **BL566b, page**: D-S6 to D-S8 on the cards (both looks, every card size), the bench view's front, the words;
   browser harness checks on the simulated bench (a meter on SENS in °F, one in 4W with SENSOR?).
3. **Real check** (coordinator, with the owner's two temperature meters only, never the DC V meters): the page on
   the built export, one meter in °F and one in 4W, then the unit changed at the panel while logging (a new file),
   the files' headers read.

## Not in BL566

The owner's idea of 2026-12-18 to convert the stream's ohms in the tool with PT profiles and custom calibrations:
BL569.
