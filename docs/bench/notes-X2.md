# Instrument control: step X2, a pulled hub, the diagnostic history and "Copy debug" (after R1)

Three things from the first real run ([notes-R1.md](notes-R1.md)) done in the worker: F4 (a pulled hub said "USB
frozen: power-cycle the supply" twice, and nothing was frozen), the event history the diagnostics view needs (W1, W4)
and the debug report behind "Copy debug" (W2). The page is not touched (step X5). Module map:
[modules-worker.md](modules-worker.md) (protocol, commands, types), [modules.md](modules.md) (events, drivers, sim).

## F4: why a pulled hub was "frozen", and what decides it now

- **Frozen came from a close that did not return in 2 s** (D48: the session's race, and the Web Serial adapter's
  own). On R1's hub pull the meters' writes and closes hung as on a frozen HMC8042, so both races fired, the port was
  marked frozen for the worker's life and the panel said `bench.status.frozen` ("…power-cycle the supply…") plus the
  core's own message ("USB frozen: power-cycle the instrument…") in brackets. The meters came back only because
  Chrome gives a replugged device a new port object.
- **Now only a port that is still there is frozen.** When a link ends with a hung close, or after the tool closed it
  for not answering, or by a loss, the core asks whether the port went away: the browser's `disconnect` event
  (`PortHandle.left`, set by `SerialPortHandle.gone()`), or the port no longer in the source's list (a list that
  hangs for 1 s counts as still there). The rule is `linkEnd(leaving, faulted, lost, frozen, gone)` in `state.ts`:
  frozen and not gone → `frozen` (`stuck`); visitor → `disconnected`; gone → `lost` (`unplugged`); stopped answering
  → `notAnswering` (`noAnswer`); else `lost` (`linkLost`). The port stays `bound` (never opened) while this is looked
  up. The adapter itself no longer marks a port frozen once it has left (or `port.connected` is false), and a port
  listed again is no longer `left`.
- **A port that goes away later** (the read failed first, or a supply was already "Not answering", as R1's supplies
  were) is caught when the scan drops it from the list: the instrument becomes `lost` with reason `unplugged` and a
  `portGone` entry.
- **Words.** `InstrumentView.message` is '' for `lost`, `notAnswering` and `frozen`, so the panels show the status
  word alone (nothing doubled, no browser text). The reason is `InstrumentView.reason`; the raw text (Chrome's "An
  unknown system error has occurred.", the session's "did not take "FETC?"…", the driver's fault) is
  `InstrumentView.raw` and in the diagnostic entries. `bench.status.frozen` no longer names a supply: "USB stuck: its
  port does not close. Switch the instrument off and on, then reload the page" (NB alike). New words for X5:
  `bench.reason.unplugged`, `linkLost`, `noAnswer`, `stuck` (EN and NB). The frozen port's own message says
  "switch the instrument off and on". The events file's `disconnect` line has `port=gone` when the port went away.
- **Still so:** after a pull whose writes hang, the panel stays "Connected" until the 2 s race (the session ends only
  then), as before X2; it then says "Lost", not "frozen". A truly frozen port still needs a power cycle and a reload.

## The diagnostic history (W1, W4)

- `worker/diagnostics.ts`: per instrument (key) a ring of the newest **2 000** entries from its first connect in
  the worker's life, logging or not. Why 2 000: R1's 25 quiet minutes made fewer than ten per instrument; one in
  trouble makes about three per 5 s retry cycle (fault, missed or error-queue entry, lost, back), so 2 000 hold the
  last hour of a bad hour and days of a good one; at about 200 bytes an entry four instruments keep at most about
  1.6 MB, and a full fetch is one message of that size.
- An entry: `seq` (one counter over all instruments), `t` (Unix ms, the PC's clock), `key`, `kind`, `warning`,
  `message` (short, the site's words, English like the events file), `raw`, `command` (the SCPI line when one was
  asked: drivers' fault events now carry `command`, and the events file's `fault` lines say `command=`).
- Kinds and where they come from: `connect` / `back` (bound; `raw` the `*IDN?` reply), `state` (a whole read),
  `settings` (a meter's changed settings including its own logging, a supply's set values, master, armed, mode,
  selection, combined questions off), `missed` (a non-fatal timeout), `fault` (everything else a driver reports as
  a fault, fatal or not), `busy`, `hold` / `holdEnd`, `errorQueue` (one per entry, also those read with a state),
  `trip`, `panel` / `panelEnd`, `lost`, `notAnswering`, `frozen`, `portGone`, `disconnect` (by the visitor). A
  meter state event that changes only `held` makes no entry (its gap does), as in the events file.
- Warnings (the mark): `missed`, `fault`, `errorQueue`, `trip`, `lost`, `notAnswering`, `frozen`. `busy` (the meter
  starting or stopping its own log), HOLD and the panel are not warnings.
- Counts per kind, `total` and `warnings` never reset (not by Start all, not by a lost link). `dropped`: entries no
  longer kept. Acknowledge: `ackDiagnostics { key?, upTo }` sets the instrument's mark to `upTo` (capped at its
  newest `seq`; it never moves back); `unseen` = warnings after the mark. A warning that fell out of the ring unseen
  counts until the next acknowledge.
- **Not every missed answer has an entry:** the page's "Missed" counter is the session's timeouts, which also counts
  the session's own `SYST:ERR?` after a timeout and the meter's `DATA:LOG:STAT?` check; entries come from the
  drivers' events (each timeout a driver sees is a `missed`, `busy` or `fault`).

## The debug report (W2)

`debug { entries? }` answers `done.debug: DebugReport`, made by `debugReport(input)` in `worker/debug.ts`, a pure
function of the snapshot, the per-instrument extras (`instrumentExtra`: driver `stats` copied whole, the session's
status and counters, paused) and the diagnostics. Per instrument: identity, port label and USB ids, status, reason,
message, raw, since / lastSeen / losses, the last state read (its `t`), the last reading or channel values with
their Unix ms and age, counters (readings, per second, polls, held, missed, faults, relocks, skipped), latency last
and max, the driver's rates (`pollHz`, learnt `periodMs`, `busy`, `frozen`), the link's counters, the logging (file
name, rows, bytes, rows a second, bytes an hour) and the newest `entries` (200) diagnostic entries with the counts.
Session: id, boot, logging, `logSince`, `runAll`, armed, busy, problems, the file list (names, sizes, rows, states:
no contents). The worker's clock pair `{ wall, stamp, offsetMs }`. It goes through JSON once, so NaN is null and it
copies as it is. `diagnostics` and `debug` (and the acknowledge) work in any boot state, also when the storage
failed.

## Protocol (`PROTOCOL` 3)

```ts
| { type: 'diagnostics'; req; key?: string; since?: number; limit?: number }   // → done.diagnostics: DiagnosticsReply
| { type: 'ackDiagnostics'; req; key?: string; upTo: number }                  // → done
| { type: 'debug'; req; entries?: number }                                      // → done.debug: DebugReport
// BenchClient: diagnostics(o?), ackDiagnostics(upTo, key?), debug(entries?)
// InstrumentView: + reason: LinkReason | null; raw: string; diag: DiagSummary { total, warnings, unseen, last, acked }
```

Types in `worker/protocol.ts`: `LinkReason`, `DiagKind`, `DiagEntry`, `DiagSummary`, `DiagInstrument`,
`DiagnosticsReply`, `DebugInstrument`, `DebugReport`.

## Other changes

- `core.ts` stays under the 40 kB budget (40 037 bytes): the remembered list's file reading and writing and the
  download and delete lookups moved to `state.ts` (`readRemembered`, `writeRemembered`, `fileBlob`, `removeFile`),
  unchanged.
- Simulator: `SimTransport.pull()` (lost with Chrome's text, a close that never returns) and `mute()`; a `SimPort`
  that was away opens again although its hung transport never closed (as a replugged device is a new port).

## Tests

- `gaps.test.ts` (here, not in a new file: one more test file takes the runner's command line past Windows' limit,
  notes-U4.md): the ring, the event mapping and `linkEnd`'s table; a hub pull with the meters' writes and closes
  hanging, supply 1's read failing and supply 2 already not answering: all four `lost` / `unplugged` with '' as the
  message, no frozen port, `port=gone` on the meters' disconnect lines, all four back by themselves in the same files,
  and the counts per kind; the history from connect (a missed `FETC?` with its command and raw text, panel pause and
  resume, counts that survive Start all, stop, Start all, acknowledge and a new warning, `since`, an unknown key);
  the debug report (fields, plain JSON, no file text, pure, answers before `hello`).
- `core.test.ts` D48: a truly frozen supply is still `frozen` (`stuck`), its port still present, one `frozen` entry.
- `webserial.test.ts`: a port that left is not frozen though its close never returns, and opens again when listed.
- All 134 bench tests pass on Node 26.8.1 and Node 22.24.0; `npm run typecheck` and `npm run check:repo` pass. Not
  run: `npm run verify` and the browser harness.

## For the page step X5

- Show the status word (`bench.status.*`) and, under it or in the details, `bench.reason.<reason>`; never `raw` as
  the main line. `message` is '' in these states and may be left as it is shown today.
- The warning mark per instrument (Cards and Bench, W5): `inst.diag.unseen > 0`; "seen" posts
  `ackDiagnostics(inst.diag.last, key)` (or all with no key).
- The diagnostics view (W1): `client.diagnostics({ key?, since })` with `since` = the newest `seq` already shown,
  merged on the page; filters by `kind` and `warning`; `command` and `raw` in the detail. Entry messages are English;
  translate by `kind` if wanted.
- "Copy debug" (W2): `client.debug()` and `JSON.stringify(report, null, 2)`; a CSV of `instruments[].diagnostics.entries`.
