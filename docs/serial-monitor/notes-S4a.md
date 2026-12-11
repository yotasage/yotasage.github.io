# Serial monitor: notes from S4a (the port layer, 2026-12-09)

What S4b and S5a need. Files: [modules.md](modules.md) ("the port layer"); rules D16, D17, D24, D25, D27, D29, D51–D59.

## Using it (S4b, in the worker)

- Once: `const ports = new PortManager(navigator.serial); await ports.prime();` (marks the ports granted now, so the
  next request's port is the new one, architecture §1).
- After the page's `requestPort()` resolves it posts `getInfo()`; the worker calls `ports.pick(ids)`: `one` → open
  it; `ask` → the page lists the ports (the IDs cannot tell them apart: "Port 1", "Port 2"); `none` → say so.
- `const link = await ports.open(port, { settings, dtr, rts, pacing, connectCommands: connectBytes(profile),
  connectDelay, onChunk: (bytes, t) => splitter.push(bytes, t), onEvent }, confirmTouch)`. `t` is the D8 stamp. It
  rejects with `TouchGuardError` (Raspberry Pi vendor at 1200 baud without the page's confirmation, D17),
  `PortBusyError` (open in this tool) or what `open()` rejected with (`NetworkError` "Failed to open": busy elsewhere).
- Events: `state` (closed, opening, open, **waiting** `{ reconnect }`, **ask** `{ choices }`, failed); `error`
  (a recoverable receive error with its time: mark the line, D29); `lost`; `gap` `{ from, to }` (mark the gap in the
  store and every logger of the port); `signals` (null = "not reported").
- Per frame, post `link.counters` (breaks, framing, parity, overruns, unknown, rxBytes, rxChunks, txBytes, lastRx,
  lastTx for the activity lights, losses, reconnects), `link.out` (DTR, RTS, break) and `link.queued`.
- Sending: `link.send(bytes, pacing?)` queues (the send bar, macros, repeats, scripts); it resolves when written and
  rejects when the port closes or is lost. `clearQueue()` drops what waits. `setSignals({ dtr, rts, brk })`,
  `sendBreak(ms)`.
- Reconnect (D16, D52–D54) runs by itself on `connect`. In `ask`, the page's answer is `link.choose(i)`. When
  `waiting.reconnect` is true the page shows **Reconnect**: `requestPort({ filters: requestFilter(link.ids) })` on the
  page, then `link.rescan()` in the worker. Loggers carry on; the `gap` event is the mark.
- Reopen after a reload (D27, D55): the page reads `readProfiles(localStorage['serial.ports'])` and posts
  `toReopen(list)`; the worker calls `ports.reopen(list.map(p => ({ ids: p.ids, sameAs: sameAsKey(p), options })))`:
  per entry `open` (a link), `ask` (identical boards), `none` (not there) or `failed`.
- `link.close()` cancels the reader first (D59); `ports.dispose()` closes all.

## For S5a (the page)

- Keep the profile list: `upsertProfile(list, { ...profileFor(list, ids), settings, ..., openCount })` on every
  change, `writeProfiles` into `serial.ports` (D57). `openCount` is the number of ports of that kind open now (two
  identical boards share a profile).
- Names: `portLabel(ids, profile.name, simulatedDevice?.name)` (D58); never look up the simulated devices' 0x1209 IDs.
- The 1200 guard's confirmation names the effect (D17) and is passed as `confirmTouch` once; a reopen never has it.
- The Reconnect button needs a click (`requestPort` is the page's), so the worker asks the page to show it.

## Measured (Edge 158 headless, the fake serial in a dedicated worker, `node check.mjs --ports`, about 13 s)

| Row | Result |
|---|---|
| Pacing (D24, D51): 42 gaps from 0.5 to 25 ms, device receive times against the schedule | mean error 0.02–0.05 ms, worst 0.4–0.5 ms (budget 2 ms) |
| Five recoverable errors | each counted once, an `error` event, reading on the same port |
| `NetworkError` while plugged in | the same port again after 253 ms, a gap |
| Reconnect, one free match / two / grant lost | reopened with the same settings, gap 402 ms / `ask` with 2 choices, `choose` / `waiting.reconnect` after 0.8 s, Reconnect and `rescan` reopened |
| Two ports at once | fire hose 1.51 MB in 1.5 s at a 1.2 MB buffer (3 Mbaud) and the lab board, separate text and counters |
| Close during a 1 MB/s read | 0.2 ms, port free, reopened |
| Reload (D27) | two ports reopened with their settings, two identical boards ask, a missing device reported |

## Left for later steps

- S4b: the worker protocol and wiring, `gap` and `error` marks into the store and loggers, B-RATE through a link.
- Not checked on hardware: `connect` after a real replug, `port.connected`, a Pico's grant across a replug (S6).
- In Node, timers tick at about 15 ms on Windows; `waitUntil` is only measured in the browser.
