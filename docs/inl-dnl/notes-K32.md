# K32: the third log's colour, a missing log's own settings, the stepped test's offer, a typed input's unit

Backlog sweep, branch `inl-dnl-3`, 2026-12-24, from the owner's answers of that day (backlog-answers.md). K31 worked in
the same tree at the same time.

| item | commit |
|---|---|
| a chosen log takes over the missing log's own Steps and Levels | a67ddde2 |
| a file with an input and a code column is offered the stepped test | d7090f3d |
| BL826 the third log's colour | de2e3393 |
| a histogram's typed input in another unit than volts; limits in volts converted | 92f94532 |

## 1. The third log's colour (BL826)

- `#8878F8`, a violet, as `THIRD_LOG` in `components/Inl/format.ts`; `logColour` (`logLook.ts`) gives it to the third log
  (and the eleventh, as the list repeats after eight).
- It is at least 11.6 ΔE00 from every other log's colour, every differential's and the Sweep's differential and common
  mode, in normal sight and with the three colour blindnesses. Contrast about 3.4:1 on the light canvas, 5.3:1 on the
  dark one and 6.1:1 on the high contrast one. No colour already in the list met those limits.
- `LOG_COLOURS` is unchanged, as older sessions hold a colour as its number there: number 2 stays green.
- `#8878F8` is one value for every theme, as every log colour is: they are data colours, not page styles, and the
  exports need them. No studio token exists for a log's colour.
- Six recorded chart hashes were taken again (`inputs-svg*.json`: the ADC log that stands third, and the Sweep with a
  third log). With the old colour put back all of them matched, so nothing else had moved.

## 2. A missing log's own settings (`SessionAsk`)

- The log chosen in a missing log's place takes over its own Steps and Levels settings, one tick per stage, on by default.
- A chosen log that has settings of its own for that stage keeps them unless its line is ticked. The line says so.
- Two missing logs with the same choice: the first one's settings win.
- A missing auxiliary, reference or code log's own settings go along in the same way.
- The question now also comes when a missing log had settings of its own and no links.
- One undo step takes back the links and the settings together. A log of the session that is opened later gets its own
  settings back.
- `takeOvers` and `ownChosen` in `lib/inl/export/sessionLinks.ts` decide it; the component only draws.

## 3. The stepped test's offer

The hint in the Test section has a button, "Test as ADC stepped". It is shown while the file has more than one column, no
code log is linked and the test is not stepped. Pressing it types the mode, so undo and the mode field's Default go back.

## 4. The unit of a histogram's typed input

- `AdcMore.unit` (`lib/inl/adc/more.ts`): 1 to 16 characters, absent for V. The session, the settings link and the kept
  settings carry it; older files read as before. `adcRequestOf` leaves it out of the request: the core computes in the
  numbers as typed and has no use for it.
- `histUnit` and `inputUnitOf` (`adcTiles.ts`) replace the fixed `HIST_UNIT`.
- Changing the unit keeps the numbers as typed (1.3 V becomes 1.3 mV); the field's tooltip says so. Converting would
  change what the visitor wrote, and cannot be done for a unit of one's own.
- A number typed with another unit of the same quantity is converted ("0.64 V" in a field in mV is 640 mV); a unit of
  another quantity is refused. This also holds for the stepped test's fields and the headline's limits (`parseIn`).
- Levels in V are still shown with a prefix (9.998 mV); every other unit is shown as it is, so 0.01 mV is not turned into µV.

### Limits in volts

A limit typed in V was compared with the input as if it were in the column's own unit (since K22, also for stepped tests).
Now `limitScale` gives the LSB in volts (`qV`), used for limits in V only:

- an input in mV, µV and so on: converted;
- an input in another quantity (mA, bar): not decided (`limit-unit`), said in the tile; no line on the chart;
- a column without a unit: its numbers are read as volts, said in the tile's tooltip. Nobody knows its quantity, and
  refusing would take away the limits of every file without units.

## Checks run

| check | result |
|---|---|
| typecheck (both configurations), check:repo | pass |
| INL unit tests on Node 22, all, with the four items in | 801 pass, 2 fail: a mistake in a K32 test, corrected, and the time limit of the step count test at 16 bits, which passes run apart |
| the same, last run, over K31's unfinished DNL bars | 804 pass, 5 fail: that time limit again, and four chart hash tests (`inputs`, the looks, the goldens) that all passed in the run before those edits |
| `k32.test.ts` and the step count test, last | 16 pass |
| `check-adc.mjs` with `check-adc-k21.mjs` (numpy) | pass, no failure; the owner's logs not part of that run |
| `check-py.mjs` (Python figures and the ADC scripts) | all passed |
| `npm run ui`: adc, memory, settings, results, report, exports, a11y, bjs, with the owner's A0 and B0 | 644 pass, 1 fail |
| B-JS | 112.6 kB, as before |

The one browser failure is K31's to take: `ui-report.mjs:222` expects the script's `ANALYSER_LINKS` without
`"run_change": True`, which K31's new default for "Change per run" adds. The build held K31's edits as they stood.

The made test for the unit is `lib/inl/adc/k32.test.ts`: a sine and a ramp typed in V, in mV and in µV give the DNL, the INL
and their uncertainties to the last bit, and the gain and offset errors in LSB within 1e-11. In the browser the script in mV is
run with Python and its numbers compared with the tiles.

Pictures looked at (`scripts/harness/inl/out/k32-*.png`): the Logs chart in light, dark and high contrast, the question, the offer and
the unit field on a desktop in light and on a phone in dark and Norwegian.

Not run: the rest of `npm run check`, `npm run bench` (B-SETTING), the browser areas not named above.

## Left

- An INL or DNL limit can be typed in V but not in the input's own unit: on an input in A it must be in LSB or % FS.
- The levels of a unit other than V get no prefix of their own (0.0000037 mV).
- `parseIn` reads a bare prefix as before: "640 m" in a field in mV is 0.64.

## For the coordinator to merge

Module map, `modules.md`:
- `lib/inl/adc/more.ts`: also `unit`, `goodUnit`, `UNIT_MAX` (K32: a histogram's typed input's unit; the core never sees it).
- `lib/inl/adc/limits.ts`: `limitScale` also gives `qV`; `checkAdcLimits`, `adcLimitLines`, `adcChartData` and `adcRows`
  take the input's unit (default V); reason `limit-unit`.
- `lib/inl/export/sessionLinks.ts`: `takeOvers`, `ownChosen` (K32: a missing log's own settings).
- Tests `lib/inl/adc/k32.test.ts`, `lib/inl/chart/logColours.test.ts`.

Module map, `modules-page.md`:
- `format.ts`: `THIRD_LOG`. `adcTiles.ts`: `histUnit` in place of `HIST_UNIT`. `InspectorAdcMore.tsx`: `UnitField`.
  `InspectorAdc.tsx`: the button `inl-adc-use-columns`. `SessionAsk.tsx`: ticks `inl-ask-own`.

Module map, `modules-harness.md`:
- `ui-k32.mjs` (`--area k32`, or in results, memory, report, adc, settings, exports): parts `colours`, `own`
  (`ui-k32-session.mjs`), `offer` and `unit` (`ui-k32-adc.mjs`).

howto.md:
- Opening a session on other logs: "The log you choose also takes over the missing log's own Steps and Levels settings.
  Untick a line to leave that part out."
- ADC tests: "A file with an input and a code column: press Test as ADC stepped in the Inspector's Test section."
- ADC histogram: "The known input can be in volts, amperes or a unit of your own. Choose the unit first, then type the
  numbers. A limit in volts is converted when the input is in mV or µV; for another quantity, type the limit in LSB or % FS."

Backlog: close BL826. Add: an INL or DNL limit typed in an ADC input's own unit (A, mA), as the headline's limits can be.

## For the owner

- The third log is now violet instead of green. Sessions where you chose a colour keep it.
- A limit in volts on an ADC input logged in mV was judged wrongly before today. If you have used one, look at it again.
