# Step C6a: Remove an instrument, the engine (lib/bench only)

The owner's decision is in [ui-combine-answers.md](ui-combine-answers.md), "C6". No page, no browser in this step.

## The API C6b calls (`BenchClient`, worker/client.ts)

- `hide(key, forgetPort = false)`: Remove. Ask the long-run question first when it logs: the worker disconnects it
  (`SYST:LOC`, closed, as `disconnect`), stops its log and drops it from `instruments`. `forgetPort` (the dialog's
  option) gives up the port's permission now when the port is there, else when the port is next identified. It means
  nothing for a simulated instrument. Refused for an unknown key, and while its files on the meter are being read.
- `show(key)`: a hidden one comes back as remembered (`absent`) and connects at the next Connect all or port event.
- `forgetHidden(key)`: "Forget completely": dropped from every list with its nickname; the permission goes now when
  the port is there, else when the port is next identified. `show` and `forgetHidden` refuse a key that is not hidden.
- `forget(key)` works as before; it also drops a hidden record.

## View state

`Snapshot.hidden: HiddenView[]`, by key, never in `instruments`: `key`, `model`, `serial`, `nickname` ('' when none),
`simulated`, `lastSeen` (Unix ms it was last identified), `present` (its port is there in this visit: a real one
identified on a port still listed, a simulated one while the simulated bench is on), `forgetPort` (the permission
goes when the port is next seen). `PROTOCOL` is 5.

## What the worker does and refuses, and why

- Kept in `instruments.json` with the remembered ones: `hidden`, and for a simulated one `simulated` (simulated ones
  are remembered only while hidden; `show` forgets the record). Only `true` counts, so a file from before C6 loads as before.
- A hidden instrument is never listed or connected. A port nobody is known on is opened and asked `*IDN?` as today.
  When the serial number is hidden, `LinkRouter` (`refuse`) sends `SYST:LOC` (500 ms; nothing for a `generic`
  instrument, whose list has no `SYST:LOC`) and closes it. Nothing is shown, logged or warned. The port object is
  then not opened again in this visit (scan.ts `hiddenOn`; a reload asks it once more), and it is not in
  `Snapshot.ports`. The visit's last-seen time is written to the record.
- A simulated port knows its instrument (`SimPort.known`), so a hidden simulated one is never opened at all.
- `hide` marks the record before it releases the link, so an identify under way on another port is refused too.
- No SCPI policy changed: `*IDN?` and `SYST:LOC` were already on every list that sends them.

## Left, and for the owner

- **Forget completely while the port is away** keeps a small unlisted record (`gone`, `forgetPort`). It is dropped
  when the port is next identified: the permission goes then, and the instrument does not come back as new. If the
  port is never plugged in again, the record stays (a few bytes).
- **A browser without `SerialPort.forget()`** (Chromium before 103): the option puts a line in `problems` saying the
  permission can be taken away in the browser's site settings. "Forget completely" drops the record anyway, so such
  a port would come back as a new instrument at the next Connect all. C6b may hide the option where
  `SerialPort.prototype.forget` is missing.
- Tests: `worker/hidden.test.ts` (7) and one in `transport/webserial.test.ts`. On Node 22.24.0 the bench unit tests
  (35 files) pass 241 of 241. Typecheck and check:repo pass.
