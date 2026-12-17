# BL553: a row only when the reading changes

Built 2026-12-17 on `bench-ui-c7` (the owner's wish of that day).

## What was built

- `LogPlan.changes` (lib/bench/log/plan.ts), off by default; older settings and plans load unchanged. Refused with a mean.
- `MeterLog` / `SupplyLog`: a row when the text as sent differs from the last row (meter: value and flag; supply:
  U1, I1, U2, I2, an off channel too), else held; a row at least every `KEEP_ROW_MS` (60 s, one place). Always written:
  the first after a start, a new file, a link's end (`linkEnded`, called by the core at `onUnbound` and at a bind),
  and on a supply the first after every output was off. The held reading is written as the closing row at a stop,
  a settings change, a power cycle, all outputs off and a link's end, so a file ends at the last reading taken.
- Headers: HMC `#Logged By;…, a row only when the reading changes and at least every 60 s`; CSV `# Rows: every
  reading as sent that differs …`. Files of every reading are byte for byte as before (hmcPin passes).
- Combine: `dataHead` reads the seconds back into `keepMs`; a row stands 1.5 reading periods + `keepMs`.
- Page: two list entries in Log it as; "at most ≈ …" beside Start, Start all and on the back; a one-line note.

## Choices

- Two entries in the one plan list, not a checkbox: the plan is one setting through the levels (tool, model,
  instrument, "As …"), and a mean with it cannot be picked at all.
- Not with a mean: it has one row per interval already, and its min/max/count change with every interval's noise.
- The combine learns it from the data file's header, not the events file: the smallest sound way, and a file
  downloaded alone still says how it was written. `#Logged By` is the tool's own line; no reader parses it.
- The closing row at stop and link end: the combine blanks after a file's last row, so without it a steady value
  would vanish up to 60 s before the stop.

## For the owner

1. A lost link reads as the last value for up to about 60 s in a combined file (then blank); the events file has
   the exact time. BL532 (read the events file in the combine) would close that; noted there.
2. A meter's last digit usually moves with noise, so on a meter it saves little; a supply saves almost all (the
   browser run: 3 rows in 75 s). A tolerance is BL557.
3. The INL & DNL analyser still needs every reading; the note under Log it as says so.

## Checks (Node 22.24.0)

- Bench unit tests 299 of 299 (293 + 6 new); typecheck and check:repo pass; static export 71 routes.
- Browser on the export: `--m2` 13 of 13 (new t10: supply 1 on change, 3 rows in 75.2 s, gaps 60.0 / 14.0 s),
  `--m6a` 12 of 12.
