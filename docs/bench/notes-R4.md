# Real run R4: overnight, 2026-12-17 (the owner's `Downloads\LOGS\Long\1`)

The first long run after BL547's fixes (e69aa1c1, bdfdcbfd), on the page from `main` (fbd7c972) with the opt-in debug
log on. Four HMC8012s on USB through two hubs: 029970603 and 029645241 on DC V 40 V (the 1 s staircase, their own logs
`A7.CSV` and `B7.CSV`), 029677825 (run 5's PT100 meter) and 029781787 (a fourth meter) on SENSOR, PT100, 2W. Files,
read where they are by exact name: `InstrumentControl_events_2026-12-17_015152.txt`, the four
`HMC8012_<serial>_<n>.CSV`, `InstrumentControl_debug_2026-12-17_015243.txt` (208 MB, not read yet), `A7.CSV`, `B7.CSV`,
`T6-2026-12-17-012250.csv` (a temperature logged elsewhere, from 01:22:50; not looked at yet).

## What the events file says (01:51:52 to 13:05:10, 11 h 13 min)

- **The PT100 meter 029677825 never stopped answering** (run 5's hangs, about every 82 s in its 23:34 session, did not
  come back): 205 190 rows, no fault.
- 029781787: one `FETC?` timeout at 02:09:44.985, not fatal.
- One page hold-up of 1.1 s at 05:08:26 (`late` on all four).
- At 13:02:48 the meters' own logs were stopped at the panel: the known missed `FETC?` as logging stops (D61); then
  029645241 stopped answering at 13:03:53 and was bound again 0.8 s later (BL547's fast tries).
- Clocks at connect: 029781787 +12 637.283 s, 029645241 +11.265 s, 029677825 +23 656.254 s, 029970603 −3.798 s
  against the PC; 029645241 +14.221 s at its reconnect at 13:03:56.

## The data files

| File | Rows | Rows a second | Gaps over 0.5 s |
| --- | --- | --- | --- |
| `HMC8012_029645241_3.CSV` (DC V) | 201 187 | 4.988 | one, 1.88 s at 13:03:52 (its reconnect) |
| `HMC8012_029970603_3.CSV` (DC V) | 201 196 | 4.988 | none |
| `HMC8012_029677825_2.CSV` (PT100) | 205 190 | 5.087 | none |
| `HMC8012_029781787_2.CSV` (PT100) | 204 343 | 5.066 | none |

The meters on SENSOR convert a little faster than on DC V (5.07–5.09 against 4.99 a second).

`compare.mjs` against the meters' own logs (`--events`, `--trim-ms 250 --min-rows 2`), over 11 h 8 min:

| | A 029970603 vs `A7` | B 029645241 vs `B7` |
| --- | --- | --- |
| Clocks (bench − meter at the log's start, drift) | +5.757 s, 2 341 ppm | −9.303 s, 2 343 ppm |
| Rows, tool / meter's log over the same span | 200 488 / 200 486 (PASS) | 200 487 / 200 486 |
| Levels: steps more than 0.1 mV off the offset (0.000 mV) | 2 of 40 179 (max +0.273) | 7 of 40 176 |
| Rows paired: equal; one last digit apart; different | 195 828; 4 624; 25 | 195 499; 4 946; 27 |
| Missed; extra or doubled | 9; 11 | 14; 15 |

As good as R3 (notes-R3.md) and without its unexplained gaps. The few rows off cluster at a few moments (02:09:4x,
when 029781787 missed its answer on the same hubs; 05:08:2x, the page's hold-up; 02:38:5x, 03:09:3x, 04:51:3x,
07:5x, 09:08, 10:06, 10:21): **next, read the debug log around them** (in parts, by time; never whole).

## SENSOR's settings (BL554)

`CONF?` gives `"TEMP, PT100, RTD"`; four queries give what the panel's SENSOR menu shows (`img/hmc8012-sensor.png`:
PT TYPE PT100, CONNECTION 2W, UNIT °C, NULL 0 °C), measured on 029781787 with
`scripts/harness/bench/probe/hmc8012-temp.ps1` (results in `probe/results/2026-12-17-temp-8012-vcp-029781787.txt`):
`TEMP:TRAN:RTD:TYPE?` `PT100`, `TEMP:TRAN:TYPE?` `RTD` (with 2W; `FRTD` for 4W is the common SCPI form, **not yet
checked**: switch CONNECTION to 4W and ask again), `UNIT:TEMP?` `C`, `TEMP:NULL?` `0`, `TEMP:NULL:VAL?` `0.0E+00`.
`TEMP:TRAN:FRTD:TYPE?` also answers `PT100`. Not known (`-113`): `TEMP:TRAN:RTD:RES?`, `TEMP:RTD:TYPE?`, `TEMP:TYPE?`,
`TEMP:SENS?`, `TEMP:PT?`, `TEMP:CONN?`, `TEMP:WIRE?`, `TEMP:MODE?`, `TEMP:UNIT?`, `SENS:TEMP:UNIT?`, `UNIT?` (which
also left a `-410 "Query INTERRUPTED"`), `TEMP:RANG?`, `TEMP:RANG:AUTO?`. Still to see: the PT TYPE menu's choices
(a screenshot with `probe/shot.ps1` while the owner has it open).

## Left

- The debug log around the moments above; `T6` against the PT100 meters.
- 4W against `TEMP:TRAN:TYPE?`; the PT TYPE menu.
- Why run 5's PT100 meter hung and this night's did not (run 5: three meters and a supply, the page on `next dev`
  being edited; this night: four meters, the page from `main`).
