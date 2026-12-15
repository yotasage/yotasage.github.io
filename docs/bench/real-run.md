# Instrument control: the real run (run sheet)

> **Run 1 was on 2026-12-15:** results in [notes-R1.md](notes-R1.md). Its check bar is now D56 (rows and levels), not
> equal values: the meter's own log holds other readings than `FETC?` returns.

For the owner and the coordinator. The run D37 allows: the four instruments (two HMC8012, two HMC8042) with the device
under test connected, read only. What comes out: the bench's files, the meters' own logs of the same minutes, the
comparison ([scripts/harness/bench/compare/](../../scripts/harness/bench/compare/README.md)) and the table at the end.
Unknowns this run settles are in [notes-E3.md](notes-E3.md) ("watch on the real run") and [notes-P1.md](notes-P1.md).

## What the tool sends, and never sends (D37)

- **Sends:** queries (`*IDN?`, the state reads, `FETC?` on the meters, `MEAS:VOLT?`/`MEAS:CURR?` and the status
  queries on the supplies, `SYST:ERR?`), `INST:NSEL` on the supplies (channel selection, put back as it was on
  disconnect) and `SYST:LOC` (front panel back). Any command puts a meter in remote; that is expected.
- **Never:** `*RST`, `*CLS`, `DATA:DEL`, `DATA:STREAM`, `DATA:LOG:*` (the tool cannot start or stop the meter's own
  logging), `HCOP`, any setting, any output on or off, any voltage or current. The drivers' allow-lists refuse them
  (`lib/bench/scpi/policy.ts`; the unit tests check every line the simulated instruments ever got).
- To a meter left streaming nothing is sent at all.

## Before

1. Are the meters free (no other program on their ports, no log of the owner's running that must not be touched)?
   Ask the owner; the run starts only when the owner says so.
2. Device under test connected as it is meant to be measured. Write down each meter's function, range, ADC rate, null
   and trigger mode, and each supply's set values, armed channels, master state and **selected channel**.
3. A USB stick in each meter with room on it (the meters' own logs go there, `/USB_FRONT/<name>.CSV`; the owner's
   earlier ones were `A0006.CSV`, `B0005.CSV`). Nothing on the sticks is deleted by anyone during the run.
4. The four instruments on USB (VCP). Edge. The page: the coordinator's server, `http://localhost:3060/instruments/main`
   (without `#sim`). Close every other tab of the tool.
5. The PC's clock and the meters' clocks need not agree: the comparison finds the offset from the values (within
   30 s; `--window` for more).

## The clicks

1. **Add instrument**, pick a port, four times (the list shows only vendor 0AAD). After each choice: does the panel
   appear by itself, or only after **Connect all**? (Table: getPorts in the worker.)
2. Each panel must show: model, serial, firmware; "Connected"; meters: a value that moves, the function, range, rate
   and null of step 2 above; supplies: the set values, armed, master, "off" for a channel that is off; "Readings a
   second" near the ADC rate (meters) or about 1 (supplies); "Not logging".
3. **Remote (D41's measurement).** Look at each meter's status line: "Remote" and the soft key "Unlock Keys" mean the
   keys are locked. Write down what it shows (a) right after connect, (b) after "Give the front panel back" (must be
   local), (c) a minute after "Take it back", when only the state read and `FETC?` polling have been sent. If (a) and
   (c) show "Remote", queries alone lock the keys and the button is needed as built. The same look at the supplies.
4. **Start the meters' own logging at their front panels** (the tool never does): the same way the owner logged
   A0/B0, to the stick, interval 0 (every reading), unlimited. "Log" appears in the meter's status line.
   [hmc8012.md](hmc8012.md) has the remote commands only, not the key presses. If the keys are locked, use "Give the
   front panel back" on that meter first and "Take it back" after. Write down each meter's file name.
5. **Start all.** Every panel: "Logging", a file name, "Rows a second" near the ADC rate (5 at SLOW, 10 at MED),
   Held and Missed sensible, the latency. The session bar counts the time. A supply with no live output writes no
   file and says so.
6. **Leave it for 10 minutes or more**, the window in front. Touch nothing.
7. **In the last minutes** (each makes a line in the events file; note the time of each):
   - a front-panel button on one meter after "Give the front panel back", then "Take it back";
   - pull one meter's USB cable, wait for "Lost", put it back: it must return by itself and log on in the same file;
   - if the owner agrees: one supply's master off and on **at its front panel** (the tool sends nothing);
   - type a note into the note field.
8. **Stop all.** Every file "finished". **Download** every file, the events file too.
9. **Stop the meters' own logging** at their front panels; wait for "Logging saved to"; only then take the sticks out.
10. "Disconnect all". Are the keys back on every instrument (no "Remote")? Is each supply's selected channel what it
    was in step 2? Any entry in an error queue (the panel shows it)?
11. If anything hangs: the page's note says what a crashed tab leaves ("Unlock Keys" on the meter). Never power-cycle
    an instrument with the device under test at risk without the owner.

## After

Put the downloads and a copy of the meters' two logs in one folder **outside the repo** (the owner chooses; the path
goes into the notes, the files do not go into git). Then, for each meter:

```
node scripts/harness/bench/compare/compare.mjs "<folder>\HMC8012_<serial>_<n>.CSV" "<folder>\<meter's own log>.CSV"
node scripts/harness/bench/compare/compare.mjs --pair "<folder>\HMC8012_<serial A>_<n>.CSV" "<folder>\HMC8012_<serial B>_<n>.CSV"
```

D56's bar (the DAC running a staircase, as in R1): over at least 10 minutes outside the bench file's gaps, the same
rows a second as the meter's own log (counts within 2 + 2 per gap, the share of rows equal to the one before at most
1.5 points above the meter's) and every step's level within 0.1 mV of the meter's log's once a constant offset is
taken out; `--pair`, A + B within 2 mV at every step, a code's sum repeating within 1 mV and drifting at most 0.3 mV.
Verdicts: `PASS`; `PASS-OFFSET` when the meter's own log is offset from the bench's by more than 0.1 mV at every step
(R1's meter A: 39.177 mV; the display decides which file is right); `FAIL`; `NO-STEPS` when no staircase is found.
The clocks are aligned from the steps' edges (the meter's own log stamps its rows 2 360 ppm slow), so no window needs
setting. Paste the output with `--list 0` into the run's notes (it then lists none of the owner's rows). A bench file
that was split (a pulled cable goes on in the same file; a power cycle or a changed setting starts `_<n+1>`) is
compared file by file. The pulled cable and the front-panel pause are gaps in the bench file: their rows are left out
of the count and listed with their times. R1's results under this bar are in [notes-X3.md](notes-X3.md): rows FAIL
on both meters (5.52 rows a second against 4.99, the doubling X1 fixes), levels PASS for B and PASS-OFFSET for A,
A + B PASS.

## To write down

| What | Seen |
| --- | --- |
| Edge version; the page's commit | |
| Did a new panel appear right after granting a port (worker `getPorts()`), or only after Connect all? | |
| The HMC8042 over Web Serial in Edge: opened, identified, polled (both supplies)? | |
| Meter status line after connect / after giving back / after taking back (D41) | |
| "Rows a second" per meter against its ADC rate; Held; Missed | |
| Latency: last and max per instrument | |
| Any error-queue entry (which instrument, the text) | |
| Pulled cable: seconds until "Lost", seconds until back, same file? "Connection lost" count | |
| Did `SYST:LOC` give the keys back (each instrument) | |
| Each supply's selected channel before and after | |
| Supply master switched at the panel: the events file's `master` line and time | |
| compare.mjs per meter: verdict, rows (bench, meter, equal share), level offset and max, clock offset and drift | |
| compare.mjs `--pair`: verdict, A + B, repeat max, drift; row times median, p95, max | |
| The events file: clock pair lines, connect, state, the note, the pause, the loss | |
| Anything the page said that was wrong or unclear | |

Then: results into a `notes-<step>.md`, `bench.note.real` in `lib/ui/i18n/bench.ts` (EN and NB) replaced by what was
measured, and the open points of [notes-G1.md](notes-G1.md).
