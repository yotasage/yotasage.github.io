# BL566b, page: a meter's SENSOR set-up on the cards and fronts (2026-12-18)

Step 2 of [notes-BL566-R0.md](notes-BL566-R0.md) (D-S3, D-S6 to D-S8), on BL566a's engine
([notes-BL566a.md](notes-BL566a.md)), branch `bench-sensor`. Simulated bench only; no instrument was touched.

## What changed

- **D-S3, the unit.** Every page caller of `unitOf(func)` now uses `meterUnit(meter)`: the cards' reading and trend
  formats (`InstrumentPanel.tsx`, so trends, Detailed's figures and the Compact card too), the bench view's fronts
  (`FrontPanel.tsx`) and tabs (`BenchDeck.tsx`), the null item (`items.ts`) and the tolerance's absolute unit
  (`LogPlan.tsx` `tolUnitOf`). The function SENS is named Temperature / Temperatur and `SENSOR` on the Screen look.
- **SENSOR?** `frontPaint.ts` writes `SENSOR?` in the reading's place when the live text is `SENSOR_TEXT` (no unit,
  never "over range"), sets the reason as the value's title (`LiveWriter.title`, new) and `data-invalid` on the
  face's root; the bench view's tab says `SENSOR?`. Trends already got NaN (a gap); the statistics skip NaN.
- **D-S6, the Screen look.** On SENS the line under the reading (`data-sensor`) has two marks at the left, `PT100`
  and `RTD 2W` (`RTD 4W`), in the screen's mono font and label colour in a thin frame of its line colour; at the right
  the null (`Null: 0.5 °F`) only while it is on, then the age. On a front the line is the screen's own size (0.92 of
  the front's 1.12 em line) so marks, null and age stay one row at 1366 px; narrower, the null and age wrap to the
  right of a second row.
- **D-S7, the Standard look.** One quiet line under the reading, `PT100 · 2-wire · °F` (`2-leder`/`4-leder`), with
  `· Null 0.5 °F` only while on; SENSOR? as the reading with "No valid reading: check the sensor and the 2W/4W
  setting." as its title (Bokmål too). The settings strip under it is unchanged.
- **D-S8, the SENSOR menu.** `softKeys(…, sensor)` (fronts.ts): on SENS page 1 is PT Type (`PT100`), Connection (`2W
  4W`, the set one in the reading's yellow and bold as the meter marks it), Unit (`°F`), Null (`0.5 °F` or `Off`) and
  PAGE in the fifth place. Page 2 is ADC Rate, two empty places, the link key and PAGE: **Auto Zero and Input Imp. are
  left out on SENS** (Input Imp. is DC V's input; the meter's own SENSOR menu has neither). The four are control keys
  (`{ kind: 'meter.sensor', what }` in control.ts), refused with "Not sent (read-only)." as every control key; help
  words `bench.deck.s.sens.*` in English and Bokmål. `allKeyIds` lists them, and settings.test.ts covers both menus.
- **Diagnostics.** No new kind and no protocol change: the engine's two SENSOR? sentences are constants
  (`SENSOR_START_NOTE`, `SENSOR_END_NOTE` in `hmc8012sensor.ts`), and the diagnostics view shows them in the page's
  language (`sensorNoteKey` in the new `lib/bench/view/sensorView.ts`, words `bench.diag.m.sensor*`).
- **`#sim-sensor`** in `SIM_HASH`: meter 1 SENS °F 2W, meter 2 SENS 4W on a 2-wire sensor (SENSOR?).
- New framework-free `lib/bench/view/sensorView.ts` (marks, null, Standard line, soft-key lines, diagnostics key),
  tested in `format.test.ts` (no new test file: the runner's command line on Windows, notes-U4.md).

## Checks

- `scripts/harness/bench/ui/check-sensor.mjs`, `check.mjs --sensor` on the static export (served on 3067):
  **13 passed, 0 failed** (sn1–sn12 and a4): °F on both looks, Detailed's figures, Compact, fronts and tabs; the
  marks and their place; SENSOR? (not over range) with its title; the SENSOR menu, the refusals, PAGE; a null that is
  on (by hook.mjs's `__patch`, the simulated meters have it off); the HMC files (`#Sensor;PT100`, `#Connection;2W`,
  `#Unit;degF`, `"TEMP[degF];Flag;Timestamp"`, meter 2's `;Invalid;` rows); the diagnostics' sentence; no sideways
  overflow at 390 × 844 and 1366 × 768; Bokmål.
- Existing checks on the same export, `--looks --c7 --c7f --deck`: 81 passed, 2 failed, both CPU budgets of four
  logging instruments (l8 Standard 4.19 %, Screen 3.56 %; d12 one per row 3.81 %, against 3 %), with the laptop at
  about 70 %. A second `--looks --deck` passed d12 (1.79–1.86 %). l8 (BL561) measured against a build of the base
  commit `dca8ac3d`, `--looks` alone, alternately twice: base Standard 3.78 % and 3.39 % (failed), this step 2.80 % and
  2.95 % (passed); Screen 1.73 %, 1.60 % against 1.96 %, 2.56 %. No cost of the step shows above the noise (a paint
  adds one string compare and two cached attribute checks).
- `npm run typecheck`, `npm run check:repo`, `npm run build:export` pass; Node 22 bench unit tests 331 of 331
  (view, drivers, worker, log); the full run 2 443 of 2 455 pass, 3 skipped, 9 fail under load: the known timing
  budgets (INL levels, plotter F52, export slices, analysis jobs) and five serial-monitor tests that pass when run
  alone (25 of 25); none touches a file of this step.
- Screenshots looked at (1366 × 768 and 390 × 844, in `.local/`): cards in both looks, the front with its menu and a
  null on, the phone's front and Standard card. Kept: [img/sensor-BL566b/](img/sensor-BL566b/) `cards-screen.png`,
  `cards-standard.png`, `front-sensor-menu.png`.

## For the owner and later

- A temperature reads with seven significant digits (`73.58000 °F`, from the meter's float32 `7.35800018E+01`), as
  every reading without a known range does; the meter shows `73.6 °F`. A shorter format for SENS (one or two
  decimals by ADC rate) is a backlog candidate, not done here.
- The Screen look keeps `Range: –` on SENS (the meter shows no range there); a candidate to hide.
- The harness's Edge was left running after `check.mjs` ended in every run on this workstation (taskkill by the
  launcher's pid misses the headless process); the step stopped those by their profile path after each run.
- Real check (step 3): the owner's two temperature meters only, on the built export.

## The coordinator's fix after the step (2026-12-18)

- A temperature is written as the HMC8012's own screen writes it: `°C` with one decimal, `°F` and `K` with two
  (`23.2 °C`, `73.04 °F`, `295.95 K`; the meter's `FETC?` has the same steps), never with a prefix
  (`ReadingFormat`'s `TEMP_DECIMALS` in `lib/bench/view/format.ts`; it was seven significant digits, `73.58000 °F`).
- A meter on SENSOR shows no range: the Screen look's top line leaves the place empty, as the meter does, and the
  Standard look's settings strip has three cells (`data-norange`).
- Checks on the export: `--sensor` 13 of 13, `--c7` 15 of 15, `--looks` 10 of 11 (l8, the CPU budget of BL561, 3.2 %
  and 4.0 % with the laptop busy); format.test.ts 18 of 18 (a new test; the two older °C expectations follow the
  meter's steps); typecheck and check:repo pass.

## The owner's second look (2026-12-18)

- **The null stays where every function has it** (SENSOR has one too): the Screen look's line under the reading is
  the DC V line again (`Null: off` / `Null: 0.5 °F`, `data-null`), and the PT type and connection marks stand on the
  line above the reading, where DC V has its range (`data-sensor` on the marks). sn1 and sn12 check the new places.
- **Changes at the panel show within 1.5 s on SENSOR** (`SENSOR_REFRESH_MS` in `drivers/hmc8012sensor.ts`, it was
  10 s for every function). Not on the other functions: a DC V refresh is five queries in a row, and every 1.5 s at
  FAST they cost the poller rows (D34 and D45 in hmc8012.test.ts: 4 and 5 missed in 10 minutes); they keep
  `REFRESH_MS` (10 s).
- **SENSOR? guards** (measured: hmc8012.md "SENSOR"): no count question and no SENSOR? while the trigger is not AUTO;
  a count that rose while the reading was 0 °C means a real 0, so a later stop is HOLD, not SENSOR?. The simulator's
  count stops under HOLD and without AUTO, as the meter's does. Three new tests in hmc8012sensor.test.ts.
- Checks: driver tests 39 of 39 (hmc8012 and hmc8012sensor), typecheck, build:export; `--sensor` 13 of 13.
