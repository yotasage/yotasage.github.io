# Notes from V5a: the examples catalogue and the simulated devices' captures as steps (library)

Step V5a of [feedback-2.md](feedback-2.md) ("Examples (R26)"). Library data and unit tests only: the page uses none of
it yet (V5b puts the examples in the builder and switches lib/serial/page/exampleSeed.ts to the step captures).

## The examples (lib/serial/page/captureExamples.ts)

`CAPTURE_EXAMPLES`: the eleven examples of feedback-2.md's table, in its order. Each is `{ id, sample, capture, values }`:
`capture` is a capture of the list without its id (`ExampleCapture`: `Omit<StepsListCapture, 'id'>`, or
`Omit<PairsListCapture, 'id'>` for the pairs example), `values` the values it gives on `sample` (`{ name, text, num }`:
the text a CSV writes and the number a tile shows, after the read and the modifiers; NaN for a text value). Words:
`exampleTitleKey(id)` = `serialCapture.ex.<id>`, `exampleIdeaKey(id)` = `serialCapture.ex.<id>.idea` in
lib/ui/i18n/serialCapture.ts and serialCaptureNb.ts (registered with the builder, D332's way). The file imports types
only.

| id | Sample | Steps | Value |
|---|---|---|---|
| `unit` | `T1 31.25 C` | between `T1 ` and ` C`, a number; °C | t1 = 31.25 |
| `labelValue` | `Vbat: 3.71 V` | the word after `Vbat:`, a number; V | vbat = 3.71 |
| `pairs` | `temp=21.4,hum=48.2,press=1013.2` | pairs temp °C, hum %, press hPa | 21.4, 48.2, 1013.2 |
| `csv` | `1024,3.30,OK` | field 2 by `,`, a number; V | supply = `3.30` (3.3) |
| `nmea` | `$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47` | contains `$GPGGA`, field 3 by `,`, a number | lat = 4807.038 |
| `hex` | `REG 0x1A3F` | after `REG `, hex | reg = `0x1A3F` (6719) |
| `digits` | `ID 004521` | after `ID `, exactly 6 digits | id = `004521` (4521) |
| `state` | `relay ON` | the word after `relay`; words ON → 1, OFF → 0 | relay = 1 |
| `clock` | `uptime 4:56:40` | after `uptime `, a time h:mm:ss; s | uptime = `4:56:40` (17800) |
| `scaled` | `adc=2048` | number 1; × 3.3 ÷ 4096; V | adc_v = 1.65 |
| `brackets` | `[warn] low battery` | between `[` and `]`; upper case | level = `WARN` |

Use in V5b: `{ id: newCaptureId(list), ...example.capture }`, with each value name passed through `uniqueValueName`
against the visitor's list (the examples' own names are unique among themselves, so all eleven fit in one list).

## The devices' captures (lib/serial/devices/index.ts)

`LoggerPreset.captures?: readonly Omit<StepsListCapture, 'id'>[]`: beside each preset with a `rule`, the rule's values
as captures made of steps, one per named group in `columns`' order, with the unit the device's tiles give the value
(exampleSeed's rule, D281, so CSV headers stay `temp (°C)`):

- Lab board `temperature`: between `T1 ` and ` C`, a number (compiles to the rule itself, `T1 (?<temp>…) C`).
- Weather station and flaky sensor `weather` (one shared preset): the word after `temp=`, `hum=`, `press=`, a number.
- GPS `position`: starts with `$GPGGA,`, then field 3 (lat, a number), 4 (ns, text), 5 (lon, a number), 6 (ew, text),
  7 (fix, 1 digit), 8 (sats, a whole number).

What stays regex: the lab board's `deviceTime` (`… since start`): a device time from steps is refused (D529). The
GPS's `include` (`^\$GPGGA`) is the same as the captures' first step.

## Tests

- lib/serial/page/captureExamples.test.ts (4): eleven examples with English and Norwegian words; each passes
  `checkListCapture` unchanged and all eleven pass `checkCaptureList` together; each sample gives its stated text and
  number through `runSteps` + `modValue` (the column's read and modifiers), through the compiled regex's group, and
  through the engine capture `pickCaptures` makes (with mods.ts loaded); lines that are not the example give nothing.
- lib/serial/devices/stepCaptures.test.ts (4): every preset with a rule has step captures that pass `checkSteps` and
  `checkCaptureList`, named as the logger's value columns, with the tiles' units; on the device's own lines (seeded)
  each step capture gives the rule's text and number line by line, through the compiled capture and `runSteps`: the lab
  board 600 s with commands (help, stair, freq, an unknown one, dc) and its `T1 not ready` lines, the weather station
  and the flaky sensor 800 s each (with `sensor ready`), the GPS 70 s before and after its fix.
- Node 26: the two files 8 of 8. Node 22 (`v22.24.0`), the whole suite: 1434 tests, 1431 pass, 0 fail, 3 skipped.
- `npm run verify` in the worktree: typecheck, `npm test` (1431 pass, 0 fail; a first run's one failure was the
  plotter's timing row specFrame.test.ts, which passed run again) and check:repo (9 of 9) passed; build:export stopped
  on V2a's page work in progress (type errors in its files, none in V5a's). HEAD with V5a's files alone, in an
  isolated copy: typecheck and build:export pass (70 routes).

## For V5b

- The step captures are independent per value, the rule needs the whole line: on a hand-made `temp=,hum=1,press=2`
  the step `hum` gives 1 where the rule gives nothing. The devices never write such lines (tested on their own
  output), but a GPS sentence without a fix is a case to look at: the rule matches it with empty position columns, the
  step captures give ns and ew (empty), fix and sats. A logger picking every value therefore writes a row on both; check the bytes
  ("each device's tiles and logs as before") with the planned specs, as captureMigrate.test.ts does for the regex.
- The examples' words are first drafts beside V1a's step words; the builder shows the sample with visible spaces.

## For the coordinator to merge

Decisions (decisions-build-6.md):

| # | Decision | When | Why |
|---|---|---|---|
| D620 | **The examples catalogue** is data in lib/serial/page/captureExamples.ts (`CAPTURE_EXAMPLES`, types only imported, loaded with the builder): each example a capture of the list without its id, its sample line and the values it gives on it (text and number); words `serialCapture.ex.<id>` and `.idea` in the builder's word file; value names unique among the examples | Chosen 2026-12-11 (V5a) | V5b adds an example with `newCaptureId` and `uniqueValueName`; the sample's stated values are what a test checks, so the list cannot drift from the engine |
| D621 | **The examples' steps** follow feedback-2.md's table; where it leaves a choice: NMEA reads field 3 (latitude) after contains `$GPGGA`; N digits is 6 (`004521`, the text keeps the zeros); the state has no read step (words to numbers makes it a number); the clock's unit is s; the scaled reading is number 1 × 3.3 ÷ 4096 = 1.65 V | Chosen 2026-12-11 (V5a) | each example shows the steps its row names and nothing more |
| D622 | **The brackets example's sample is `[warn] low battery`**, not the table's `[WARN] low battery`, so the upper-case modifier visibly changes the value (`[WARN]` gives WARN too, tested) | Chosen 2026-12-11 (V5a) | a modifier that changes nothing on its own sample teaches nothing |
| D623 | **The devices' step captures** are `LoggerPreset.captures` (one per named group of `rule`, in `columns`' order, with the tiles' units), beside `rule`, not a list on the device: the preset already holds the rule and its columns, the weather station and the flaky sensor share one preset, and ids are given by the list they join. Lab: between `T1 ` and ` C`, a number; weather: the word after `temp=`/`hum=`/`press=`, a number; GPS: starts with `$GPGGA,`, fields 3–8 (number, text, number, text, 1 digit, whole number). The lab board's device-time rule stays a regex (D529) | Chosen 2026-12-11 (V5a) | the smallest addition; exampleSeed.ts is unchanged until V5b switches it |
| D624 | **Same values as the rule** is checked line by line on each device's own seeded output (lab 600 s with commands and `T1 not ready`, weather and flaky 800 s, GPS 70 s across its fix): text and number of every value through the compiled capture and through runSteps, '' and NaN where the rule gives nothing | Chosen 2026-12-11 (V5a) | the owner's "each device's tiles and logs as before" rests on it; hand-made lines that break the device's format may differ (the steps take each value on its own) |

Module lines (modules.md):

- `lib/serial/page/captureExamples.ts`: the builder's eleven examples (R26, D620–D622): `CAPTURE_EXAMPLES`
  (`{ id, sample, capture, values }`), `ExampleId`, `ExampleCapture`, `ExampleValue`, `CaptureExample`,
  `exampleTitleKey(id)`, `exampleIdeaKey(id)`; types only imported; loaded with the builder. Test:
  `captureExamples.test.ts`.
- `lib/serial/devices/index.ts`: `LoggerPreset.captures` (V5a, D623): the rule's values as step captures without ids.
  Test: `lib/serial/devices/stepCaptures.test.ts` (same values as the rule on the devices' own lines, D624).
- `lib/ui/i18n/serialCapture.ts` / `serialCaptureNb.ts`: `serialCapture.ex.<id>` and `serialCapture.ex.<id>.idea`.
