# Instrument control (`bench`): logging modes (step L1)

Part of the [module map](modules.md). The owner's answer of 2026-12-17 ([ui-combine-answers.md](ui-combine-answers.md),
last section; BL549): the plan is a mode, with "only when it changes" an option of every mode and the format its own
choice. Notes: [notes-L1.md](notes-L1.md).

- `log/plan.ts`: `LogRate` gained `{ kind: 'interval'; intervalS }` ("every x s": one instantaneous reading an
  interval). `INTERVAL_MIN_S` (0.5), `INTERVAL_MAX_S` (3600), `intervalOk(s)` (steps of 0.5 s), `rateSeconds(rate)`.
  `planRefusal` takes an interval in either format and `changes` with every mode (a mean stays plain CSV);
  `planOf`, `samePlan`, `planText` (`rate=every 10 s; format=hmc`, `… on change (a row at least every 60 s)` after any
  mode), `dataTail` (`_every10s.csv`, `_every0.5s.csv`; an HMC interval file keeps `.CSV`). Older plans are the same
  objects, so stored settings and levels load unchanged. `estimateBytesPerHour`: an interval writes `3600 / intervalS`
  rows an hour whatever `rowsPerSecond` (which only says a rate is known).
- `log/names.ts`: `DATA_NAME` also takes `_every<s>s`; `dataKind(name)` gives `everyS`.
- `log/instrumentLog.ts`: `everyMs`; `thin(t)` leaves out a reading less than half an interval after the one taken
  (`stats.thinned`); on change: `keepMs` (60 s; an interval's keep-alive is due `everyMs / 2` early; an interval of
  60 s or more writes every reading); a mean compares `meanValues()` (mean, min, max as written, not the count) and
  holds the row (`heldMean`), written by `writeHeld` at a stop, a power cycle, a new setting or a link's end;
  `closeRows()` (held row, then the interval gathered, written whatever it is). `meanFields` became `meanValues` +
  `meanCount`; `writeHeld` is the base's, `writeHeldReading(t)` each class's.
- `log/hmcFormat.ts`: a meter's `intervalS` > 0 writes `#Logging Interval[s];10.000` and `#Logged By;Instrument
  control, FETC? every 10 s, PC clock`; a supply's `paced` writes `MEAS every 10 s` (its interval is the plan's).
  `log/csvFormat.ts`: `# Rows: one reading as sent every 10 s (…)`, the on-change words after any mode,
  `# Logged by Instrument control (FETC? every 10 s; …)`, a supply's `# Polled every 10 s`.
- `log/combine.ts`: `dataHead` takes the reading period of an interval file from those lines (`intervalPeriod`,
  `periodText` `read every 10 s`; a meter's own stick log keeps its ADC rate), so a row stands 1.5 intervals, plus
  `keepMs` on change; the keep-alive regex takes the new `# Rows:` words.
- `drivers/hmc8012.ts` `setEvery(ms)` / `every`: one `FETC?` an interval, no conversion tracking, stamped on arrival;
  the state (`CONF?;ADCR?;TRIG:MODE?` and the DCV queries, `SYST:ERR?`) and `DATA:LOG:STAT?` read just before the
  reading when due within half an interval (`before`). `drivers/hmc8042.ts` `setEvery(ms)` / `every`: one poll an
  interval; the slow read (set values, trips) as often in time as at `pollHz`, at most once a poll.
- `worker/plans.ts` `pace(key)`, called by `core.ts` (`setLogging`, bind) and after a plan applies.
- Page: `view/logPlan.ts` `planValue`/`planFromValue` cover every plan (`interval-10-hmc`, `interval-0.5-csv-chg`,
  `mean-10-chg`); `PLAN_VALUES` (the list offered) is unchanged until L2. `components/Bench/LogPlan.tsx` `planWord`;
  words `bench.plan.v.interval-hmc`, `-csv`, `bench.plan.v.chg` (`lib/ui/i18n/benchB2.ts`).
- Tests: `log/interval.test.ts` (7), `worker/plans.test.ts` (L1 through the levels).

## Step L2: the page ([notes-L2.md](notes-L2.md))

- `view/planMode.ts`: `PlanMode` (`every` | `interval` | `mean`), `withMode` (keeps "only when it changes", the
  seconds between timed modes, a mean's nearest of `MEAN_INTERVALS`; leaving a mean goes back to HMC), `withSeconds`,
  `withFormat` (a mean stays CSV), `withChanges`, `formatChoice`, `modeSeconds`, `parseSeconds` ("2,5" too), `modeWord`,
  `planSummary` ("One reading every 10 s, HMC format, only when it changes"). Tests `view/planMode.test.ts` (4).
- `components/Bench/LogPlan.tsx` `PlanControl` (all three levels: the inspector's `PlanField`, Settings' tool and model
  rows): the mode select (`data-field="mode"`, "As <level>: …" first below the tool; its items say the seconds), then
  while the level has its own plan: the mode's line (`data-said="mode"`), `SecondsField` (interval: text, refused in
  place, `data-said="seconds-bad"`) or a select (mean), the format radios (`data-field="format"`; a mean's
  `data-said="format-fixed"`), the "Only when it changes" box (`data-field="changes"`) with its line
  (`data-said="changes"`). Root `data-plan` (empty when inherited). Each change applies to the plan in the settings
  at that moment. `planWord` = `planSummary`. Styles `styles/BenchPlan.module.css`; words `lib/ui/i18n/benchPlan.ts`.
- `InstrumentPanel.tsx`: while it logs an interval plan, `data-said="paced"` "Updates every 5 s while it logs" (and the
  log word's title).
- `view/logPlan.ts` `PLAN_VALUES` is no longer offered by the page (kept for its tests); `planValue` names plans in
  `data-plan`.

## BL557: the tolerance of "only when it changes" ([notes-BL557.md](notes-BL557.md))

- `log/plan.ts`: `LogPlan.tolerance?: Tolerance` (`{ abs, relPct, absV?, absA? }`; `abs` a meter's, in the
  reading's unit, `absV`/`absA` a supply's voltage and current, each falling back to `abs` when absent, as plans
  stored before had it; `relPct` in % for both), kept by `planOf` (`tolCopy`) only with `changes` and when any part
  is above 0; `toleranceOf(p)` (null: the exact compare), `TolQuantity`, `absFor(t, q)`, `tolFor(t, q)` (one
  quantity's `{ abs, relPct }`, null when both are 0),
  `withinTolerance` (numpy's isclose: same while |new − last| <= abs + relPct / 100 × |last|), `sameValue(next, last,
  tol)` (text equal, or two numbers within; a blank, an off channel or an over range only as text), `TOL_ABS_MAX`,
  `TOL_REL_MAX`, `tolAbsOk`, `tolRelOk`; `planRefusal`, `samePlan`, `planText(p, supply)` take it;
  `toleranceWords(t, supply)` ('' when the kind's own parts are 0) and `TOLERANCE_RE` (a meter's `(tolerance 0.001
  in the reading's unit + 0.1 % of the last row)`, groups 1 and 4; a supply's `(tolerance 0.01 V and 0.005 A + 0.1 %
  of the last row)`, groups 2–4) for the headers, the events file and the combine.
- `log/instrumentLog.ts`: `tol` (the plan's), `tolM`, `tolV`, `tolA` (`tolFor`); the meter compares with `tolM`
  (exact when either value is no number), the supply U1 and U2 with `tolV`, I1 and I2 with `tolA`, a mean
  `sameMean` field by field (`meanTol(k)`, overridden by `SupplyLog`; `isSupply` picks the words); the held
  reading's own text (`heldText`,
  `heldTexts`) is the closing row. `tolWords` goes into `#Logged By` (`hmcFormat.ts` `tol`) and the CSV `# Rows:`
  line (`csvFormat.ts` `rateLine`'s `tol`).
- `log/combine.ts`: `DataHead.tol` (`0.001 in the column's unit + 0.1 %`, a supply's `0.01 V and 0.005 A + 0.1 %`),
  said in the combined header's period words.
- `view/logPlan.ts`: `planValue` adds `-tol<abs>_<rel>` after `-chg`, then `_v<V>` and `_a<A>` where given;
  `planFromValue` reads both (older values too).
- `view/planMode.ts`: `TolKind` (`meter`, `supply`, `any`), `withTolerance`, `withSupplyTolerance(p, 'V' | 'A', n)`
  (writes both parts, so neither follows `abs` after), `tolOf`, `parseTolAbs`, `parseTolRel` ("0,001", "1e-3", "0.1 %"; empty is
  0), `tolNumber`, `tolWords(tol, unit, t, kind)`; `withChg`/`withChanges` carry the tolerance; `planSummary(p, t,
  unit, kind)` "…, only when it changes by more than 0.001 V + 0.1 %", a supply's "0.01 V / 0.005 A + 0.1 %", the
  tool's with a supply's parts "0.5 for a meter, 0.01 V / 0.005 A for a supply + 0.1 %" (`bench.plan.v.tol`).
- `components/Bench/LogPlan.tsx`: `TolField` (`data-field="tol-abs"`, `"tol-absV"`, `"tol-absA"`, `"tol-rel"`,
  refused in place with `data-said="tol-<part>-bad"`), in a `data-field="tolerance"` fieldset under the box while it
  is on, with `data-said="tolerance"` (the isclose line); `PlanControl`'s `tolKind` (a meter: Absolute; a supply:
  Voltage and Current; the tool's level, the default: Meter, Supply, voltage and Supply, current with
  `data-said="tolerance-which"`) and `tolUnit` (the meter's unit, else "in the reading's unit"); Settings' model rows
  pass `tolKindOfModel(model)`; `planWord(p, t, unit, kind)`, `tolUnitOf`, `tolKindOf`. Words in
  `lib/ui/i18n/benchPlan.ts` (`bench.plan.tol*`). Tests `log/tolerance.test.ts` (8), `log/toleranceSupply.test.ts` (9).
- `worker/protocol.ts`: PROTOCOL 17 (16 brought `tolerance`; 17 its `absV`/`absA`).
- `worker/plans.ts`: the events file's `plan` line says a supply's (driver `hmc8042`) tolerance in V and A.
