# Instrument control, step G1: the gaps before the real run (B1a)

What V1 and P1 left open is closed here, and the comparison for the real run is written. The API is in
[modules-worker.md](modules-worker.md), [modules-page.md](modules-page.md) and [modules.md](modules.md) (`events.ts`).
The run: [real-run.md](real-run.md).

## Decisions

1. **One events file per run; events between runs are kept in memory and written at the head of the next file.**
   The store's journal does not open a closed file again (a released file is the visitor's to download and delete),
   so one file per visit that is "released on stop and reopened by append" was not possible without changing
   `lib/serial/logger/`. Opening a new file for the first event after a stop was the other choice: nothing in memory,
   but a file "being written" in the list that nothing but leaving the page or another run would close, and one more
   file per run. So: `EventLog.line` keeps a line while no file is open (formatted at once, with its own time; at
   most 20 000, past that the oldest go and the next file starts with an `error` line saying how many). `start()`
   writes the two head lines, the clock pair, a `#` comment with the count, the kept lines, the `start` line and then
   the head: per instrument that is not absent or disconnected a `present` line (status, whether it logs, serial,
   model, firmware, port, `*IDN?`) and, when its state was read on the present link, a `state` line in full; sorted by
   key. Every line of a file is in time order. On leaving (`shutdown`), kept events get a file of their own.
   **What this does not cover:** a tab that dies between two runs loses the events kept since the last stop (the data
   files and the closed events files are safe). The same visit's `connect`, `note` and `simulate` commands still open
   a file at once, as before.
2. **Two events files in the same second** get `-2`, `-3` before `.txt`.
3. **The run** is the time some instrument is logging: `Snapshot.logSince` is set when the first log starts and
   cleared when the last stops (by Stop, Disconnect, Forget or removing the simulated bench); the events file closes
   with it in every one of these cases (before G1 only a Stop closed it).
4. **"Start all" makes a run others join** (`Snapshot.runAll`): an instrument bound while it goes, with a driver, not
   logging and not stopped by hand in this run, starts logging at once, with an `auto-start` line. "Stopped by hand"
   is a per-instrument Stop during the run; it holds through a loss and through Disconnect and Connect, and ends with
   the instrument's own Start or with the run. One started by hand (no "Start all") makes no run. The page says so
   under the buttons while such a run goes. No forced mode: the instrument's own Stop and Start work as before.
5. **`loggable`** per instrument (a driver, and `starting`, `connected`, `paused`, `lost` or `notAnswering`) is what
   "Start all" takes and what the page enables Start with; a start by key of another one is now refused ("is not
   connected: connect it first") where it was accepted and did nothing.
6. **`connect` with a key** opens that instrument's port and ports nobody is known on (it may have moved; binding is
   by serial as always), never the port of another instrument disconnected by hand. It arms looking for lost
   instruments, as "Connect all" does. An instrument that does not answer rejects in plain words.
7. **Rows a second and readings a second** are two numbers (`rowsPerSecond`, `perSecond`); a panel shows the first
   under "Rows a second" while it logs and the second under "Readings a second" when it does not.
8. **A streaming meter:** still nothing is sent and there is no button. The port line now says so and what to do at
   the meter (its power button, or the program that started the stream); the worker's English message with the
   sample is no longer shown beside it.
9. **`PROTOCOL` is 2** (new fields and the `key` of `connect`).

## Found on the way and fixed

- **A fault of an earlier link closed the new one.** A driver notices its lost link at its next poll (up to a second
  later for a supply). When the instrument was bound again before that, the old driver's fatal fault closed the new
  session, whose driver then did the same to the next: "not answering" for good. The core now closes a link only for
  a fault of that link's own driver. Seen in `gaps.test.ts` (G1.4: a supply lost right after a meter was connected
  again); the test asserts one loss and a supply that logs on.

## Results

- Unit tests: 99 bench tests pass (94 before; `lib/bench/worker/gaps.test.ts` has the 5 new ones, each through the
  protocol), on Node 26.8.1 and on Node 22.24.0. `core.test.ts`'s rig moved to `worker/testrig.ts`.
- Browser check: 44 of 44 (35 before; m1–m3, n1–n5, s1 are new) on the second run; on the first, m3 failed through
  the check's own arithmetic (it compared the time shown with a time taken 6 s earlier), which was corrected. Run against the static export of this code
  served on 127.0.0.1:3061. A second `next dev` cannot be started in a folder where one runs (Next 16 refuses), and
  the coordinator's ran on 3060; the README says how.
- `npm run verify` passed once with that dev server running (typecheck, all unit tests, check:repo, static export).
- Comparison: `scripts/harness/bench/compare/selftest.mjs` passes on both Node versions (its README lists the cases).

## Open

- Events between two runs are in memory until the next file or until the page is left (decision 1).
- A run that ends because its last instrument was stopped by hand is over: one that connects later does not log.
- Two port sources whose ports have the same id would mix up `portById` in the core (the tests' second simulated
  bench did; the page has one simulated bench and Web Serial ports with ids of another form). Not changed.
- `core.ts` is 38 kB of the 40 kB budget: the next addition moves the scanning or the file commands out first.
- The comparison has only seen files made by its selftest and by the bench's own writer in shape, never a file a
  real meter wrote next to a bench file: its first real use is the real run. Flags (`Overrange`) are not compared,
  only the value column.
- The front-panel key presses that start the meter's own logging are not written down anywhere in `docs/bench/`
  (hmc8012.md has the remote commands); the run sheet says "as for A0/B0".
- "Readings a second" of a supply reads 0.6 to 1.3 for one reading a second (two samples 1 to 2 s apart).
- Still unchecked: everything in notes-V1.md's "Still unchecked", and the real run.
