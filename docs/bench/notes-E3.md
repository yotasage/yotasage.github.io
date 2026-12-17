# Notes from E3 (the bench worker), B1a

What was built, what was decided and why, what only fakes have shown. The API is in
[modules-worker.md](modules-worker.md).

## What ran

- 15 new unit tests (`lib/bench/worker/core.test.ts` 12, `lib/bench/transport/webserial.test.ts` 3); the 94 bench
  tests pass on Node 26 and on Node 22.24.0. Typecheck clean on both configs.
- `npm run build:export` passed once, **but no page imports the worker yet, so it does not show that
  `bench.worker.ts` bundles** in the static export: P1's page does (`spawn.ts` has the same
  `new Worker(new URL('./bench.worker.ts', import.meta.url), { type: 'module' })` form as the serial monitor).
  That build ran before `state.ts` was split out of `core.ts` (a move of code only).
- Not run: `npm run verify`, `check:repo`, a browser, real OPFS, a real instrument.
- Nothing under `lib/serial/`, `lib/waveforms/`, `lib/inl/` or in E1's and E2's files was changed.

## Decisions

1. **Reconnect without `PortManager` and without `SerialLink`'s resume.** One life of a port is one `SerialLink`,
   one transport, one session, one driver. On `lost` the adapter ends the transport (`feed.lost`) and closes the
   link in a microtask, after `SerialLink` has set its own retry timers, so those are cleared and it never
   reopens by itself. The core then looks again: at once on a `connect` or `disconnect` event of
   `navigator.serial`, and by timer after 0.3, 1, 2 and then every 5 s (60 looks, then it waits for an event or
   "Connect all"). A look lists the granted ports, opens every free one in parallel, asks `*IDN?` through
   `LinkRouter.adopt` and binds by serial. `ports.ts`'s `ask` never arises, the visitor is never asked, and a port
   that comes back is identified before anything else (D39, D47). Why not `PortManager`: its resume reopens a port
   for the link that had it, which is the binding by port that D47 forbids, and going round it needed more code
   than doing without.
2. **Only vendor `0x0AAD` ports are listed.** The serial monitor's boards are granted to the same origin; they must
   never be opened or get a `*IDN?`. `REQUEST_FILTERS` is the same filter for the page's `requestPort`.
3. **Auto-reconnect is armed by "Connect all"** (per source: Web Serial, simulated) and disarmed by disconnect-all,
   `stopAll` and `shutdown`. A single instrument the visitor disconnected has its port `released` and is not
   opened again until "Connect all". After a reload nothing is sent until `connect` (connect-on-load is B1b:
   call `connect()` after `start()`).
4. **Tries are bounded.** A port that does not open or does not answer is tried 5 times (`PORT_TRIES`), then only
   on "Connect all" or after a real USB loss. This also bounds an instrument that answers `*IDN?` but then stops
   answering its polls (`notAnswering`: the link is closed and tried again).
5. **A streaming meter** (identify sees it from its bytes): reported as port status `streaming` with a message, a
   line in the events file, nothing sent, the port closed again, not tried again by itself.
6. **Power cycle rule.** `log.powerCycled(t)` is called when an instrument whose link was *lost* (not closed by us)
   comes back and its first state says so: a meter at the power-on state of hmc8012.md (DC V, auto range on, null
   off and 0, SLOW, AUTO) that was not in that state before; a supply whose master was on and is off. A meter that
   already was in the power-on state cannot be told from a pulled cable: its file goes on (safe for the readers,
   notes-E2). A visitor who unplugs the meter, sets exactly the power-on state at the panel and plugs it in again
   is taken for a power cycle: a new file, nothing lost.
7. **Frozen (D48)** comes from two places: the session's own 2 s race on close (E1), which reaches the core as
   `onUnbound(…, frozen)`, and the adapter's race on the close after a loss (`SerialPortHandle.frozen`). Either
   marks the port `frozen` for the worker's life; `open()` on it rejects. A stop gives each instrument 1.5 s for
   its restore and `SYST:LOC` and then the session's 2 s for the close, all instruments in parallel, so a frozen
   one does not add to the others' time (the test allows 4.5 s for everything with one supply freezing at the stop).
8. **Start and stop (D25)** is a flag per instrument: not logging = the readings do not reach the log. Polling
   goes on while connected, so the page has live values before a start. "Start all" takes every instrument with a
   driver that is not disconnected or frozen, also a lost one (it logs when it is back); an instrument that
   connects later does not start by itself.
9. **The front-panel pause (D41)** survives a loss: an instrument that comes back while paused has its state read
   and is paused again (`SYST:LOC`), not polled.
10. **The events file is opened by the first connect, simulate, log start or note**, not at boot, so a page that
    is only looked at leaves no file. The store's session folder is made at boot all the same (the journal does).
11. **Remembered instruments (D14)** are in `instruments.json` in the bench root (key, model, serial, firmware,
    driver, USB ids, last seen), written through `createWritable` like `names.json`. Simulated ones are not
    remembered. "Clear logs" in a storage manager would clear the list too.
12. **Throttling.** One timer: at most one `state` or `live` message per 100 ms. A snapshot (which carries the
    live numbers too) when the structure changed, else the live numbers. `done` replies come on top, each after
    the snapshot it led to. The test with two meters at 50 readings a second each asserts 9 to 10 messages a
    second over 30 s, never two within 100 ms, and final row counts equal to the files'.
13. **Latency** is measured by a wrapper round every transport (`Metered`): send to the first byte after it. No
    change to E1 was needed.
14. **Signal polling (D53):** `SIGNAL_POLL_MS` is 5000 and never under 1000. `SerialLink` also reads the signals
    once right after every open.
15. **Simulated bench:** serials `SIM0001` to `SIM0004`, so file names, headers and events say what it is; port
    labels start with `simulated`; a note line in the events file when it is added and removed. The meters show a
    16-step staircase and its mirror, 2 s a step. The first supply has its master on, the second off (D52: no file).
16. **Download** hands over a Blob that is a slice of the stored file: structured clone shares it, nothing is copied.

## Only fakes have shown this: watch on the real run

- **Web Serial on the HMC8042 in Edge** was never tried (notes-B1a-R0 §2): open, the first `*IDN?`, the compound
  poll line, `getSignals()` at open and every 5 s.
- **`port.close()` on a frozen supply**: whether it returns, and whether the 2 s race and the "frozen" state show.
- **`navigator.serial.getPorts()` in a dedicated worker** right after the page's `requestPort`: whether the new port
  is there at once. If not, `connect()` finds nothing; the retry timer does not help then (nothing is lost).
  A `connect` event may or may not fire for a newly granted port.
- **`connect`/`disconnect` events in the worker**, and whether a replugged instrument is the same `SerialPort` object.
- **OPFS sync access handles** and `createWritable` for `names.json` and `instruments.json` in the worker.
- **`heldSessions()`** with the page's own Web Lock present (only `serial-journal:` names are read).
- **Real time:** the core's one 100 ms message timer and the store's 1 s flush next to 50 polls a second per meter.
- **`self` `error` and `unhandledrejection`** reaching the page as `fatal`; a worker that fails to load as `onerror`.

## For the browser harness (B1b)

- The worker chunk's marker string is `__BENCH_WORKER__` (`scope.__benchWorker`).
- `webserial.test.ts` runs `SerialLink` under Node on a small stand-in port: listing by vendor, opening sends
  nothing, stamps on the `stamp()` scale, a loss is not resumed by `SerialLink`, a new life is identified again,
  the `disconnect` event, a close that hangs. Not testable there: real USB timing, a second tab holding the port.

## Open

- **Written but not covered by a test:** a paused instrument that is lost and comes back (decision 9), the supply's
  power-cycle rule, an instrument without a driver, a duplicate link to the same instrument, a port whose `open()`
  never returns (5 s), the 60-look limit.

- `core.ts` is 34 kB (the budget is 40): the file operations or the scanning can move out when it grows.
- A second tab of the tool would open the same ports; nothing stops it yet (the page's Web Lock could).
- An instrument that changes its serial or model between lives is a new instrument (a new key).
- `forget` of a connected instrument is refused; the page should offer it for `absent` and `disconnected` only.
- Phases shorter than 100 ms (a fast boot) never reach the page; the rule "under 150 ms shows nothing" covers it.
- The generic driver (an unknown `*IDN?`) is listed as `connected` with nothing polled and cannot be logged.
