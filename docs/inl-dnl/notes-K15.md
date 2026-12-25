# Notes K15: units and limits (BL264, BL273), 2026-12-20

Step K15 of [backlog-sweep.md](backlog-sweep.md). Both items are done, in one code commit (b085d3a3): they share
the chart's guides, the Codes table and the stage settings. No plotter, FFT or Export tab file changed (the Export
tab's figure input, `components/Inl/export/figureInput.ts` and `inputs/results.ts`, only pass the unit on).

## Design choices (written before coding, kept as built)

### BL264: INL and DNL in LSB, V or % FS

- **One setting, a view setting of the stages.** `StageEdit.unit` (`'v'` or `'pctfs'`; absent is LSB, the default),
  beside `interval`, so it is kept as the other stage settings are: in the link (`#inl=`), the kept settings, the
  session file and the undo history (one entry per change, "Units: % FS"). Older links and files have none and read
  as LSB; a bad value is refused with its path, as a bad `interval`.
- **Its control: a select in the chart strip** after Show ▾, on the four results charts only (Transfer, INL, DNL,
  histogram): "LSB · V · % FS", as the FFT tool's unit select sits in its plot toolbar (one look for the studio
  tools). It is the page's `LazyPick` (the plotter's PlSelect, loaded with the part `pick`). One home: the Codes table
  follows it and says the unit in its heads; it has no control of its own. The comparison charts (Runs, Logs, Pair,
  Up/down, Noise and the other More ▾ charts) stay in LSB, as they compare lines with LSBs of their own; the select is
  not shown there.
- **A scale, never a sign.** V = value × |LSB| of its line, % FS = 100 · value · |LSB| / FS (IEEE 1241 eq. 39, the
  core's `inlPctFs`, the table's `fullScaleV`), the DNL the same way; bars scale with the values, so the 95 %
  intervals and every check are unchanged. Volts on the charts and in the Codes table carry the prefix that makes one
  LSB 1 to 1000 (`voltPrefix`: "INL (mV)" for the owner's 97.7 mV LSB); CSV and TSV write plain volts. Shown values keep
  0.0001 LSB of resolution (`unitDecimals`: 2 decimals in mV of a 190 mV LSB). In the Codes table each INL column uses
  its own line's LSB (end-point, best fit, ideal); the DNL and the bars the chosen line's. The headline's volt forms
  (`voltForm`) now take |LSB| too, so an inverting output's max |INL| in V keeps its sign.
- **What follows the unit:** values, bars, the ±0.5 / ±1 LSB guides (drawn where 0.5 and 1 LSB fall, still named in
  LSB), the limit lines, the polynomial overlays, the predicted DNL ticks, the transfer's residual strip, the axis
  words, the hover readout and its badges, the code markers' labels; the Codes table, its TSV and the Codes CSV; the
  report's two charts and its code table; the chart's own PNG/SVG/PDF, the Export tab's figures, and the Python and
  TikZ writers (through the `PyFigure` spec of the same series) and the figure CSV.
- **Headline tiles keep their own units** (they already say "LSB" or "V" and have their unit menu), so a tile never
  changes under the visitor when the charts' unit does.

### BL273: limits from a datasheet

- **The common case stays one field each:** "INL limit ±" and "DNL limit ±", each with its unit beside it (LSB,
  % FS, V; LSB the default), so "±0.05 % FS" is typed as printed. A unit change keeps the number (it is the unit of
  what was typed, as D44 keeps a tile's limit in its own unit).
- **The richer forms behind one disclosure,** "Per code range, curve, check" (closed by default, open while any richer
  setting is used):
  - per limit a **form**: One number (default), **Per code range** (rows "from–to limit", e.g. "64–4031 1"; the first
    row holding a code wins; codes outside every row take the one number if typed, else are not checked) or **Curve**
    (rows "code limit", straight between the points, the one number or no check outside them). Rows are typed or
    pasted in a text box, one per line (a decimal point or comma, "±", ":", "–", ".." and a CSV line all read; "#"
    lines skipped; at most 64 rows, the link's size), with a line under it saying what was read ("3 rows read, codes
    0–48. Line 3 not read."); the visitor's own text stays while it reads as the rows kept;
  - **the check**: "its whole 95 % interval is inside" (default, L8c's rule) or "its value alone is inside".
- **Model:** `Limits` keeps `inl` / `dnl` (the one number, in its form's unit) and gains optional `inlForm` /
  `dnlForm` (`unit`, `rows`, `curve`) and `check: 'value'`; a plain limit is stored exactly as before. `checkLimits`
  takes each code's limit from `limitAt`, in LSB through the line's |LSB| and the full scale, so the rail's Limits row,
  the headline's INL/DNL Pass/Fail and its words ("Limit ± 0.05 % FS at every code", "Limit per code range (LSB),
  ± 1 LSB elsewhere"), the Codes table's column and the CSV follow. The Limits row now counts as checked only the codes
  a limit applies to (with rows, those they cover; a DNL limit alone leaves out the first code, which has no step).
- **Chart lines:** one number is a ± line as before (in the chart's unit, named "±48.83 mV" when it has no name of
  the visitor's; the page's legend says "Limit" as before); rows are a ± path over the codes they cover (steps one
  code wide for ranges, straight pieces for a curve, a gap where no limit applies). The path and its drawing are in
  `lib/inl/limitPath.ts`, which comes with the part `more` and is asked for only when a limit has rows (B-JS). The
  histogram draws a limit only when it is one number; the comparison charts draw the one number in LSB as before and
  no path. Python and TikZ draw the same path (a broken line in the spec).

## What the visitor gets

- A Units select in the chart strip (Transfer, INL, DNL, histogram): the charts, their readout and badges, the Codes
  table and every export in LSB, V (mV here) or % FS; Undo goes back; the choice is in the link and over a reload.
- In the Inspector's Linearity section: each limit with its unit; under "Per code range, curve, check" the form, its
  rows and the check, in English and Norwegian.
- The rail's "Limits (INL ± 0.05 % FS)" / "Limits (INL per code range (% FS))", the headline's INL and DNL verdicts
  and the Codes table's column agree with each other for every form.

## Checks (numbers)

- `npm run ui -- --area results,headline,tables,exports,bjs --dir "…\MEAS"`: **301 PASS, 0 FAIL** (K15's own 38 among
  them; the owner's A0/B0 included). `--area headhome`: 29 PASS, K15's check among them, then the run stops on
  **a failure that is not K15's**: `ui-headhome.mjs:139` (`choose`, preset "Custom (last units)") times out finding
  `inl-head-cz-unit` through its parent after the first unit pick (`pickChoice(sel.locator('xpath=..'), …)`, K13b's
  move to PlSelect; K13b's notes do not list a headhome run). K15 changes nothing in Customize… (HeadlineEdit.tsx only
  in its Limit… editor); the same stop in two runs. For the coordinator: a harness fix (a BL item).
- `--area k15` alone: 41 PASS. Screenshots (out/): `k15-inl-volts-{light,dark,light-phone}.png`,
  `k15-dnl-pctfs-{light,dark}.png`, `k15-codes-pctfs.png`, `k15-limits-ranges-light.png`, `k15-limits-chart-light.png`,
  `k15-limits-{dark,light-phone}.png`; looked at: the mV and % FS axes, the steps of a per-range limit, the editor at
  300 px and 390 px.
- **B-JS 112.99 kB** (≤ 113; 111.6 at K13c). To get there: the path and its drawing out of the first load
  (limitPath.ts with the part `more`), the editor's words in their own file (`inlUnits2.ts`, registered by
  LimitFields.tsx), no new part, no new CSS class.
- `npm run check -- --dir "…\MEAS"`: K15's 8 checks pass: V and % FS of every line (the chart's series, the Codes
  table's columns, the core's `inlPctFs`) equal numpy's (`ref_k15.py`) within 1e-12, and the pass/fail per code of 8
  limit forms (LSB, % FS, V, ranges with and without the number, a curve, a curve in V with the value alone, the
  value alone) equals numpy's exactly, on the synth P (ideal line typed), the synth P − N, the owner's A0 and A − B.
  The run's other failures: the 10 known t-factor differences (3.0–3.9e-9) and one load timing (`B-SETTING` 109.4 ms;
  `--only core` alone: 94.9 ms, all pass). check-py **170** cases (164 + K15's two goldens at three presets) and
  check-tex **152** documents (146 + 6), all pass. Chart goldens: two new cases (`inl-owner-volts-ranges`,
  `dnl-owner-pctfs-curve`), the 29 others' hashes unchanged.
- Unit tests: `lib/inl/limits.test.ts` (8: factors, units of limits, the value alone, ranges, curves, the path, the
  rows' parser, the chart drawing the path), `lib/inl/export/sessionK15.test.ts` (2: the link round trip, refusals
  with their paths), `pyspec.test.ts` counts 31 goldens. Node 22, the whole suite: 2 362 tests, 2 357 pass, 2 fail, 3
  skipped: the two load-sensitive plotter timings (`exportRun.test.ts` passes alone; `sliced.test.ts`' 10M eye job
  16.4 ms against 10 ms alone too, with another agent's work on the machine; no plotter file changed).
- `npm run typecheck` (both configs) and `npm run check:repo` (9 checks) pass.

## Left

- The comparison charts (Runs, Logs, Pair, Up/down) in V or % FS, and a per-range limit drawn on them (they compare
  lines with LSBs of their own; a unit per panel would be needed).
- A legend name for a per-range limit on screen ("Limit" today, as the one-number limit's): the page's trace names
  win over the chart's own; the exports without names say "INL limit per code range (% FS)"-style names only in the
  goldens.
- The headline's Customize… harness failure above (not K15's).

## For the coordinator to merge

- **modules.md** (lib): `units.ts` (K15, BL264: `ValueUnit`, `VALUE_UNITS`, `unitText`, `unitFactor` (V = |LSB|,
  % FS = 100·|LSB|/FS), `unitDecimals`, `voltPrefix`); `limits.ts` (K15, BL273: `LimitUnit`, `LimitRow`, `LimitForm`,
  `Limits.inlForm`/`dnlForm`/`check`, `formOf`, `limitHasRows`, `limitSet`, `anyLimit`, `toLsb`, `limitAt` (ranges,
  curve), `limitLsbAt`, `limitNumbers`, `LimitPath`, `LimitGuides`; `checkLimits` on each code's limit, the value alone
  with `check: 'value'`, `checked` the codes a limit applies to); `limitPath.ts` (`limitPath`, `limitGuides`, the
  path's `draw`; with the part `more`); `limitRows.ts` (`parseLimitRows`, `limitRowsText`, `rowsSpan`,
  `LIMIT_ROWS_MAX` 64). Tests `limits.test.ts`.
- **modules-charts.md**: `chart/results.ts` K15: `resultsSeries(table, interval, unit)` with `ResultsSeries.unit`,
  `k`, `unitLabel` (`seriesUnit`), guides and limits drawn at `k` times their LSB value (`carryLabelPlace(…, k)`),
  `Guides.inlPath`/`dnlPath`, `limitPathOf`, `limitName`, the axis words in the series' unit;
  `export/pyspec/results.ts` the same (the path as a broken line); `export/tables.ts` `codeRows(…, unit)`,
  `codesText(…, unit, check)`, `codesHead`.
- **modules-page-results.md**: ResultCharts.tsx (the Units select `inl-chart-unit` in `inl-chart-unit-wrap`, data
  `unit`; the limits' path asked for with the part `more` when rows are typed), `limitWords.ts` (`limitUnitText`,
  `limitNumberText`, `limitText`, `limitsText`, `chartLimits`), `LimitFields.tsx` (the Inspector's limits editor:
  `inl-set-limit-{inl,dnl}`, `-unit`, `inl-limits-more`, `inl-set-limit-check`, `inl-set-limit-{inl,dnl}-form`,
  `-rows`, `-rows-read`; `withForm`, `richer`), `NumField`'s `after`, DockCodes' `unit`, `stageEdit.ts` `unit`,
  `unitOf`; session.ts reads `unit` and the limits' forms (`limitForm`).
- **modules-harness*.md**: `check-k15.mjs` + `ref_k15.py` (`npm run check -- --only k15`); `ui-k15.mjs` (`k15Results`,
  `k15Tables`, `k15Exports`, `k15Limits`, `k15HeadHome`, `k15Bjs`; `--area k15` alone); goldens
  `inl-owner-volts-ranges`, `dnl-owner-pctfs-curve`.
- **Words**: `lib/ui/i18n/inlUnits.ts`/`inlUnitsNb.ts` (first load: `inl.unit.label`, `inl.lim.perRange`, `asCurve`,
  `formElse`, `tile2`, `titleValue`), `inlUnits2.ts`/`inlUnits2Nb.ts` (the editor's, registered by
  `lib/ui/i18nRegister/inlUnits2.ts`); `inl.head.limitEach` is now "Limit {v} at every code" (the unit in `v`).
- **Backlog**: BL264 and BL273 done (move to done-inl.md). New items to consider: the comparison charts in V / % FS with
  a per-range limit (from "Left"), and the headhome harness's Customize… unit picks.
- **backlog-sweep.md**: K15 done, B-JS 112.99 kB.
