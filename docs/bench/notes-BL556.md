# Notes: BL556 (2026-12-17, `bench-ui-c7`)

Receive errors on a Web Serial port (Break, Framing, Parity, Buffer overrun, Unknown) now leave a trace.

- Path: `SerialLink`'s `error` event → `SerialPortHandle.rxErrors` (set by the scan on every port it lists) →
  `RxErrors` in `worker/rxerrors.ts`, owned by `PortScan` so `core.ts` (at the 40 kB budget) gains two lines only.
- Each written line is a diagnostic entry `rxError`, an events line `rx-error` and, while the debug log's `links`
  is on, a `links` line `rx-error`. An error while the port holds no instrument (opening, identifying) gets the
  events line only, source `session`.
- `rxError` is a warning, not only when it repeats: one error means bytes were lost or garbled, and a kind is a
  warning or not everywhere else (Warnings, the filters), so a per-entry rule would have been new machinery.
- Folding, per source, port and error name: the first at once, the rest of the next 10 s counted and written as
  one `folded=yes; count=<n>` line when the 10 s end, then the next 10 s fold. A burst gives two lines, a steady
  stream one per 10 s. `DiagNote.count` adds `n` to `counts`, so the count is every error while the ring holds one
  entry per line (a noisy cable cannot push the hour's history out). What is counted and not written is written at
  the shutdown before the logs stop.
- Time: the bench clock at the event, not `SerialLink`'s `t`, so the 10 s timers and the line agree in tests.
- `PROTOCOL` 13 → 14 (`DiagKind` grew, and with it `DiagInstrument.counts`).

## Checks

311 bench unit tests pass on Node 22 (4 new), typecheck, check:repo and build:export pass. `--serial` passed 22 of
22 on the first run, w13's new check included ("Receive errors 3" on the card, three `rx-error` lines read from
the session's `pending-events.txt` in OPFS while the worker holds it open).
