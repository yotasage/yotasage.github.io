# Instrument control: the first real run (R1, 2026-12-15)

The run of [real-run.md](real-run.md) under D37, with the owner at the instruments and Claude keeping the table. Read
only: queries, `INST:NSEL` (read 1, left at 1) and `SYST:LOC`. Nothing else was sent; no instrument setting changed.
The files (the tool's four logs and events file, the meters' own `A0011.CSV` and `B0014.CSV`) are on the owner's
laptop in `C:\Users\jonathse\Downloads\LOGS` and in the git-ignored `.local/real-run-1/` of this worktree, with the
run's minute-by-minute log `run-log.md`. They are not in the repo.

## Setup

- The owner's NTNU laptop, **Chrome 159.0.8154.59** (the owner prefers Chrome; Edge 159.0.4402.55 also installed).
  Page from `bench` at 78837335 through `next dev` on 3060. The four instruments on one USB hub.
- Meter **A 029970603** on the DAC's P output, **B 029645241** on N; both HMC8012 firmware 01.207, DC V, 40 V, SLOW,
  null on (A 0.393 mV, B 0.441 mV), trigger auto. Supplies **029979945** (CH1 15 V/60 mA, CH2 15 V/50 mA, both armed)
  and **029979958** (CH1 6 V/500 mA armed, CH2 0.7 V/0.5 mA not armed), firmware 01.303, master switched on by the
  owner before connecting. The DAC ran a staircase, 10 s per step (2 s at first).
- The meters' own logs started at their front panels with the tool connected (interval 0, unlimited).

## What was seen

| What | Seen |
| --- | --- |
| Browser; the page's commit | Chrome 159.0.8154.59; 78837335 (next dev) |
| New panel right after granting a port? | Yes, every time, live at once; "Connect all" never needed: the worker's `getPorts()` sees a new port at once |
| HMC8042 over Web Serial | Both opened, identified and polled; the compound poll line works |
| Status line after connect / give back / take back (D41) | **The instruments stay in Local the whole time**: queries (state reads, `FETC?`, `MEAS?`) do not lock the keys over USB VCP. The page said "Remote" throughout: wrong. The supplies' displays never show Local or Remote |
| Rows a second | Meters ~5.5 (meters' own logs 5.0); supplies ~1 |
| Held, Missed, Faults (end of the 25 quiet minutes) | B 1814, 0, 0; A 2198, 0, 0; supplies 0 missed |
| Latency, last and max | meters ~2 ms (spikes 10–20), max 145.7 (B) and 352.0 ms (A); supplies ~3.5 ms (spikes 16), max 187.5 and 204.0 ms |
| Error-queue entries | One: A's `-410,"Query INTERRUPTED"` with its first timeout |
| Faults | A only, before Start all: `FETC?` not answered within 300 ms at 18:41:59.860 and 18:47:11.918 (the events file starts at the first connect). Probably the owner's presses on A's panel while starting and stopping its own logging; not remembered. The page showed only counts |
| Pulled cable (B) | "Lost" in about 1 s, back in under 1 s after replugging with no click, the same file went on; Connection lost 1 |
| Hub cable pulled (all four) | Meters: "USB frozen: power-cycle the supply, then reload the page" (wrong word and wrong diagnosis); supplies: "Not answering: …" and "Lost: … (An unknown system error has occurred.)". All four back within 2 s of replugging, one by one, with no click |
| `SYST:LOC` (give back) | Polling paused ("The front panel is yours…", "Logging paused"), back in under 1 s; the meter showed no change (it was Local) |
| Selected channel before / after | 1 and 1 on both supplies (not shown on their fronts) |
| Supply master at the panel | Skipped: it would have cut the running DAC |
| Events file | Clock pairs at start, hourly and stop; connect and state of all four; the faults; panel-pause/resume with a state re-read (B's `logging=on`); lost, gap, disconnect, connect; the note; file start and close lines |
| Supply 029979945's mode | `cond=0` on both channels, so the page shows mode `?`; 029979958 gives `cond=1` (CV). To find out |

## The comparison (compare.mjs): FAIL, and why

*Corrected by [notes-X3.md](notes-X3.md):* the meters' own logs hold the same conversions as `FETC?`, offset by a
constant (B 0.083 mV, A 39.177 mV); their row stamps run 2 360 ppm slow against the PC, which the constant alignment
below missed, hence the 94 equal rows. The bar is D56's all the same.

`compare.mjs` failed for both meters with "not aligned", also with `--window 900`. Looked at by hand:

- **The tool's own files are right.** Per second, tool A + tool B = −6.064 V at every step (P + N constant), and three
  frozen readings (HOLD on both meters) equal the displays to their last digit:
  B −3.266168/−3.2662, −1.451055/−1.4511, −1.064651/−1.0647; A −2.699445/−2.6994, −4.611334/−4.6113,
  −4.998290/−4.9983 (tool/display).
- **The meter's own log holds other readings than `FETC?` returns.** B aligned at −2.14 s: only 94 of 10 289 rows
  equal to 6 decimals (chance), median |difference| 0.21 mV, which is the reading noise (successive differences
  0.46–0.50 mV rms in all four files). The log's rows lie on an exact 200 ms grid (5.0 a second); the readings over
  USB change about 5.5 times a second. D34's bar (the same values) can never be met by polling; earlier checks
  (notes-B1a-R0 §m) compared row timing only. **Replaced by D56.**
- **A's own stick log reads 39.2 mV high** at every level (0.0391 where the display and the tool read 0.0000; steps of
  about 97 mV in both). B's own log agrees with B's display. 39.2 mV is close to 100 × A's null (0.393 mV); B's log has
  no 44 mV, so this is a guess to test some day with null off. It does not touch INL or DNL (an offset), but the
  owner's A logs are 39 mV off in absolute value.
- **The tool writes about 9 % too many rows:** 5.52 rows a second against the meter's 5.0; consecutive equal values
  1 691 of 13 143 (A) and 1 466 of 10 297 (B) against 543 and 760 in the meters' logs; row spacing p5 97 ms, median
  187 ms. The hold rule (D45) writes some readings twice.

## Findings to fix (before going live, D59)

- **F1** The doubled rows (the hold rule): rows a second must match the meter's own log.
- **F2** "Remote" claimed while the instruments are Local (D57).
- **F3** The panel's "Log" means the tool's logging; it must mean the instrument's own, re-read while connected (D58).
- **F4** Hub unplug on a meter: "USB frozen: power-cycle the supply" (`bench.status.frozen` says supply, and it was not
  frozen: it came back on replugging). The supplies' "An unknown system error" line is the browser's text; say it in
  the site's words.
- **F5** Supply 029979945 answers `cond=0` with a live output in CV; find out why and show no false `?`.
- **F6** HOLD on a meter freezes the display and `FETC?`: the tool does not know, the Bench view's HOLD is not lit and
  a logging tool writes the frozen value as live readings. Find how to read HOLD (or recognise it) and mark it.
- **F7** `compare.mjs` checks D56's bar (rows a second, step levels, A + B) instead of equal values.

## The owner's wishes from the run (before going live, D59)

- **W1** A diagnostics view with a place of its own on the page (and a button in each instrument's details): every
  missed answer and fault in detail (time, kind, message, the question asked), one instrument or all, with filters,
  and a list of the connected instruments to switch between with one click. It needs an event history kept from
  connect.
- **W2** "Copy debug": the state of everything at that moment to the clipboard, to paste to an AI; a debug dialog
  choosing what is included, with JSON and CSV download and copy.
- **W3** = F3. **W4** Warnings that can be acknowledged, so the mark goes away and a new one means something.
- **W5** The warning marks in the Bench view too, not only in Cards. **W6** A way to an instrument's details from the
  Bench view.
- **W7** The supply's total power, as its own status line shows it, in the tool's screen look or elsewhere.
- Kept as it is (owner): "No link" in the screen look's status line when the link is down.
