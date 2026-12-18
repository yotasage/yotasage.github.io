# Real run R4: overnight, 2026-12-17 (the owner's `Downloads\LOGS\Long\1`)

The first long run after BL547's fixes (e69aa1c1, bdfdcbfd), on the page from `main` (fbd7c972) with the opt-in debug
log on. Four HMC8012s on USB through two hubs: 029970603 and 029645241 on DC V 40 V (the 1 s staircase, their own logs
`A7.CSV` and `B7.CSV`), 029677825 (run 5's PT100 meter) and 029781787 (a fourth meter) on SENSOR, PT100, 2W. Files,
read where they are by exact name: `InstrumentControl_events_2026-12-17_015152.txt`, the four
`HMC8012_<serial>_<n>.CSV`, `InstrumentControl_debug_2026-12-17_015243.txt` (208 MB, not read yet), `A7.CSV`, `B7.CSV`,
`T6-2026-12-17-012250.csv` (the DUT board's own sensor, from 01:22:50).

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
07:5x, 09:08, 10:06, 10:21): see "The debug log" below.

## The debug log (`InstrumentControl_debug_2026-12-17_015243.txt`)

- **What it holds:** 01:52:43–01:59:35 and 10:56:00–13:05:17. It wrote 981 MB; the 200 MB cap dropped the 9 h
  between, oldest part first (kept: the first part). The SCPI trace (four meters at 5 `FETC?` a second) wrote about
  87 MB an hour, so with `scpi` on the cap holds about 2 h 15 min. Its closing summary covers the whole night (counted
  as it ran): worker over 250 ms late 11 times, over 1 s once (1 040 ms at 05:08:26); storage manifest flush
  548.5 ms at 02:09:44.504, log flush 469.6 ms at 02:09:45.057, storage flush 494.6 ms at 09:08:54.417; the page
  (hidden, behind other windows) up to 59.9 s late, which the worker's logging does not depend on.
- **The rows the comparison flags are the worker held up by a slow OPFS write.** In the kept 2 h 9 min every worker
  `late` over 100 ms is a slow write, flush or manifest flush in the same few ms: 11:37:01 (flush 398 ms, worker
  420 ms late), 11:57:41 (write 402 ms, 343), 12:18:16 (write 206 ms, 123), 12:26:33 (three flushes 217 + 171 + 196
  ms, 508), 12:45:50 (flush 258 ms, 219). Every `FETC?` reply over 60 ms comes at the same instant on all four meters
  (11:37:01.709 on each): the host, not the instruments. The comparison's off steps fall on them (A and B at 11:37:00,
  B at 12:45:49); over the whole night the same is likely for 02:09:44 (where 029781787's `FETC?` timed out) and
  09:08:54, from the summary's worst values.
- **The debug log itself sets some of them off:** four of the five slow writes came 6–10 s after the cap removed an
  old 10 MB part (11:36:54, 11:57:32, 12:18:10, 12:45:40; one every 6 min 53 s). Without the debug log the night's
  summary still has 02:09:44, 05:08:26 and 09:08:54, so OPFS stalls happen anyway; the cap's removals add to them.
- What could follow (not decided): writes and flushes off the polling thread (their own worker), so a stalled
  flush does not hold up the reads; the debug log's part removal at a quiet moment or in that other worker; a lighter
  `scpi` setting (or a larger cap) for overnight runs.

## The temperatures (owner, 2026-12-17)

`T6` is a sensor on the DUT's board, far from the DUT and heated by the board's regulators; 029677825's PT100 touches
the socket that holds the DUT; 029781787's PT100 floats in the room's air. Over 01:53–13:04 (`scripts/harness/bench/analysis/temps.py`, minute means):

| | Rows, every | Min–max | Mean | Resolution |
| --- | --- | --- | --- | --- |
| T6 board | 11 727, 2 s | 32.82–33.23 °C | 33.05 °C | 0.01 °C |
| 029677825 socket | 205 190, 0.2 s | 29.4–30.8 °C | 29.99 °C | **0.1 °C** |
| 029781787 room | 204 343, 0.2 s | 23.4–23.9 °C | 23.65 °C | **0.1 °C** |

Hourly: the socket stays near 29.5 °C until about 05:00, rises to 30.4 °C by 08:00 and stays, falling to 30.2 °C by
13:00; the board's T6 moves the same way but a third as much (32.88 → 33.17 °C); the room moves 0.2 °C at most and
not with them. Fitted on 15-minute means: socket ≈ 3.16 × T6 + c (residual 0.095 °C); with the room added the
residual is 0.082 °C. So T6 follows the socket's slow changes, damped to about a third and offset by about 3 °C, and
the room's air does not explain them. Minute-to-minute changes do not correlate (the meters give 0.1 °C steps over
`FETC?`, as on their screen). The HMC8012 writes its own SENSOR log in kelvin (`TD0`: `303.3`).

## The DUT's output against temperature (owner's question, 2026-12-17)

A and B are the DAC's two outputs, the sawtooth of 64 codes of 1 s (notes-R3.md). `scripts/harness/bench/analysis/dut.py`
finds every step (its level the median of its inner conversions), numbers the codes by their place in a cycle, and
fits each of the 627 (A) and 625 (B) whole cycles with level = offset + LSB × code; `windows.py` compares a cold and a
warm stretch. Medians over the night: A LSB −96.1523 mV, offset −5.324 mV, full scale −6.06792 V; B LSB +96.1776 mV,
offset −6 064.242 mV, full scale +6.06913 V; A + B −6 068.77 mV. A cycle's points scatter (LSB ±30 ppm, INL 270 µV rms
a code: 5 conversions a step, settling inside the step), so 15-minute medians are compared.

- **No change with the socket's temperature.** Cold stretch 02:00–05:30 (socket 29.54 °C, room 23.55 °C) against warm
  08:30–10:30 (30.42 °C, 23.71 °C), changes with 1 σ:

  | | Warm − cold | Per °C of the socket |
  | --- | --- | --- |
  | A offset | −9.5 ± 7.4 µV | −11 ± 8 µV/°C |
  | B offset | −6.5 ± 15.3 µV | −7 ± 17 µV/°C |
  | A LSB | −0.2 ± 3.4 ppm | −0.2 ± 3.8 ppm/°C |
  | B LSB | −0.1 ± 3.3 ppm | −0.2 ± 3.7 ppm/°C |
  | A + B | −16 ± 11 µV | −18 ± 13 µV/°C |
  | A full scale | +20 ± 59 µV | +22 ± 66 µV/°C |
  | B full scale | −3 ± 58 µV | −4 ± 66 µV/°C |

  All within 1.5 σ of none: over this 0.9 °C, any temperature coefficient is below about 30 µV/°C in offset and 8
  ppm/°C in gain (2 σ). The INL's shape, warmest quarter of cycles against the coldest (29.51 against 30.50 °C):
  35–40 µV rms over the codes, about what the cycles' scatter gives (about 31 µV), largest 171 µV (A) and 107 µV (B),
  under 0.002 LSB. The room moved 0.2 °C, so the meters' own drift does not enter.
- **One event that is not temperature:** about 10:40–11:20 both outputs' LSB rose about 31 ppm (A +32.5, B +30.5)
  and came back, with A + B −0.19 mV, B's offset −0.17 mV and A's full scale 0.19 mV larger; socket 30.32 °C and room
  23.74 °C then, steady. Both outputs at once and by the same ppm points at what they share (the DAC's reference or
  supply), not at the two meters. What happened at the bench then is for the owner to say.
- Limits: a socket change of 0.9 °C is small; the socket's PT100 reads 0.1 °C steps and moves ±0.3 °C within
  minutes after 08:00; the DUT's die is not measured. A larger, slower temperature step would give a tighter bound.

## Run 5's hangs against this night (BL547)

- In run 5's 23:34–00:09:53 session (its events file is not among the files) **only** the PT100 meter 029677825 had
  gaps; the two DC V meters only a shared 13 s at 00:05:46 (the hub pull, which also ended the PT100 meter's 229.7 s
  cut at 00:05:59). Its hangs lie on a grid of 82.2 s: 23:34:44, 23:36:06, 23:37:29, 23:41:35 (3 × 82.2), 23:42:58;
  23:52:34, 23:55:18 (2 ×), 23:56:40, 00:00:47 (3 ×), 00:02:09; 00:06:16, 00:07:38. A period of the meter itself.
- Each reconnect in the 00:10:35 session found two `-410 "Query INTERRUPTED"`: the meter made replies that were not
  read before the next command came, so during a hang the commands reached it but its answers did not come back.
- The meter's own (stick) log: **on** at the 00:10:35 connect, **off** at the reconnect after the first hang
  (00:11:08), nobody at the panel; three more hangs (00:13:36, 00:14:04, 00:14:16, not on the grid); `TD0` started at
  00:14:24, and from then on no hang (the 00:21 session, 15 min, no gap over 0.4 s). This night both PT100 meters'
  own logs were off: no hang in 11 h.
- Against a stick write as the cause: `TD0` (21 B rows, 10 a second, 16 KiB every 78.0 s) ran through the 00:21
  session without a hang, and the DC V meters' stick logs ran all night without any slow reply on their period
  (16 KiB about every 134.5 s). For it: the grid, the log that stopped at a hang, and no hang with the log off.
- **To try at the lab:** read the PT100 meter's files ("Files on the meter") for the log that ran before `TD0`
  (its rows' gaps every 82 s, where it ends); then an hour of the PT100 meter alone with its own log on, the debug
  log's `scpi` on for that meter, looking for slow or missing replies on a period near 80 s.

## SENSOR's settings (BL566)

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

- 4W against `TEMP:TRAN:TYPE?`; the PT TYPE menu (at the lab).
- The lab test of run 5's hangs above.
- Whether to move OPFS writes off the polling thread, and the debug log's cap and part removal (owner's call).
