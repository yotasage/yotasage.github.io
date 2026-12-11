# Serial monitor: notes from S1 (devices and the harness, 2026-12-09)

What S2–S4 need to know. The module map is [modules.md](modules.md).

## The contract as built

- D5 plus two calls: `signals()` (the host's DTR, RTS and break as last set; the lab board checks DTR before each
  status line) and `unplug(seconds)` (the flaky sensor's fault; `run.ts` reports `unplug`/`replug` events and drops
  input meanwhile; under `run`'s default the program carries on after the pause). T5's Python `device` module needs
  the same two.
- A device waits for one thing at a time (`readLine`, `read` or `sleep`); a second wait rejects. Signal handlers are
  synchronous and may print. A stopped device's waits reject with `DeviceStopped`, which the program must let pass.
- `run` starts the program synchronously, so handlers registered before its first `await` see a `setSignals` made
  right after `run()` returns. Simulated sources should start with signals off and raise DTR and RTS as Chromium's
  `open()` does (the fake does); the lab board then prints its help text at once.
- Output chunks are one per `print`/`write` (the fire hose writes 150 lines per 10 ms chunk). Real ports split lines
  across chunks (research-platform §1); S2's line splitter is tested on the fake with a small `bufferSize` and on
  `simulate` output re-chunked by the test.

## For S2 (lines)

- `simulate(program, …)` gives every chunk with its device time: a ready source of timed bytes for the splitter,
  timestamps and `\r` handling. The booting gadget has ANSI colours, a `\r` bar and a prompt without a line end; the
  lab board CRLF; the weather station, console, flaky sensor and fire hose LF.
- Known answers to reuse: the lab board's first 10 minutes (seed 1, DTR on from 0) are 54 692 bytes, SHA-256
  `3f9c6bd0…edbf` (labBoard.test.ts); the fire hose's line `n` is `fireHoseLine(n)`.

## For S3 (loggers)

- `DEVICES[i].loggers`, `tiles`, `colourRules`, `macros`, `viewExclude` and `deviceTime` are plain data with the
  types in index.ts; S3 and S5 may refine them. The index test checks that each CSV rule's named groups cover its
  columns and that the lab, weather and GPS rules match the devices' real output, and that `deviceTime` reads `h`,
  `m`, `s` from the lab board's stair line.

## For S4 (worker and ports)

- In a Playwright context call `installFakeSerial(context)` from `scripts/harness/serial/lib.mjs` before the page
  loads. **The worker chunk must hold the string `__SERIAL_WORKER__`** (any literal kept by the minifier, e.g. a
  `const` used in a message), or pass `marker`. The route fetches every `/_next/static/**/*.js` to look for it.
- The fake shares grants, plug state and "open in which realm" between page and worker over a `BroadcastChannel`;
  the page is the hub, so a worker's `getPorts()` and `open()` take one round trip. A device runs in the realm that
  opened its port, under the real clock, from time 0 at each open (a reopen restarts it; the seed is the slot's seed
  plus the plug generation).
- Replug makes a new `SerialPort` (as Blink does for a new token); a grant survives it unless the port config says
  `persistent: false` (an ephemeral grant, D16). The old object stays lost: `open()` rejects `NetworkError`.
- After `NetworkError` (unplug or injected) `readable` and `writable` are `null` and `close()` works even with the old
  reader still locked; after a recoverable error the next `readable` is a new stream, and data that came meanwhile
  is kept. `close()` with a locked live stream throws `TypeError` (as measured in S0): cancel the reader first.
- Controls for S4's checks: `__fakeSerial.unplug(slot, seconds?)` (with seconds it replugs itself), `replug`,
  `inject(slot, kind)` (`BreakError`, `FramingError`, `ParityError`, `BufferOverrunError`, `UnknownError`,
  `NetworkError`), `choose(slot | null)` for the next chooser, `state()`; port config `overrunBytes` raises
  `BufferOverrunError` when that many bytes wait unread (default 64 MiB), `inputSignals` sets `getSignals()`.
- Two identical boards for D16's "ask when two match": pass `ports: [{ device: 'lab-board' }, { device: 'lab-board' }]`.
- Not exercised in the browser yet: the flaky sensor's own unplug (45–75 s; covered by the unit test), Firefox.
- Measured in S1 (Edge, headless): the fake carried the fire hose at 1.005 MB/s into the page with every sequence
  number in order; the whole `npm run check` takes about 10 s.
