# Instrument control, step K1: console, nicknames, Stop the stream, events details, the action gate (engine)

Step K1 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16. Engine only: no
page change, nothing sent to a real instrument, no real port opened. The API is in [modules.md](modules.md)
(`policy.ts`, `session.ts`, `identify.ts`, `links.ts`, `events.ts`, the simulated meter) and
[modules-worker.md](modules-worker.md) (the commands, `tools.ts`, `console.ts`, `names.ts`, `stream.ts`).

## What was built

- **The action gate (D80).** `scpi/policy.ts`: `ActionName` (`stream-stop`, `clock-set`, `stick-list`,
  `stick-read`), `ACTIONS` (every line each may send, as anchored patterns), `actionRefusal(name, line, policy)` and
  `Policy.actions` (none on any driver's policy yet); `STREAM_STOP_POLICY`. `ScpiSession.action(name, line, o)` is
  the only path an action line takes: refused without sending when the line matches none of the action's patterns
  exactly (no trimming, no case change, no compounds) or when the session's policy does not allow the action. The
  console (`consoleRefusal`) and the drivers' path (`refusal`) refuse every action line as before.
- **Worker commands, `PROTOCOL` 4 (D79).** `console { key, line }` → `done.console`, `nickname { key, name }`,
  `streamStop { port }`. They live in new files (`worker/console.ts`, `names.ts`, `stream.ts`) behind
  `worker/tools.ts` `BenchTools`, which `BenchCore.run` reaches by its `default:` line; later steps add a file and a
  `case` there. `core.ts` grew from 30 596 to 31 265 bytes (the host object, the `default:` line and the nicknames
  passed to `connect`/`present`, the views and `instruments.json`).
- **Console (D64).** One query through `queryOnly` with the driver's own `console` list (unchanged), 1 s timeout,
  ahead of the polls. Reply `{ sent, text, t, ms, timeout, errors }`; a timeout resolves with the error queue read
  after it. Each query sent: a `console` events line and a `console` diagnostic entry (a new `DiagKind`, not a
  warning). Busy `console` while it waits.
- **Nicknames (D65).** Trimmed, NFC, at most 24 characters (code points), no control characters, line or paragraph
  separators or `;`. Kept in `instruments.json` as `Remembered.name` for real instruments; a simulated instrument's
  name lasts for the visit. `InstrumentView.nickname`, `DebugInstrument.nickname`, `name=` on `connect` and
  `present` lines (between `port=` and `idn=`, only when set), a `nickname` line on a change. Never in data files.
- **Stop the stream (D67).** On a port with status `streaming` only: `PortScan.reopen` opens it again in the queue
  of scans; `ConnectOptions.before` (new, also on `LinkRouter.adopt`) runs on the new session before identity:
  `STREAM_STOP_POLICY`, `DATA:STREAM 0` through `action`, drain until 300 ms quiet (2 s at most), identify list back,
  then the usual identity and binding. A `stream-stop` line (source `session`). A meter that streams on keeps status
  `streaming` and the command rejects; nothing but the one line was sent. Busy `stream-stop`.
- **Simulator.** `SimHmc8012` sends one byte (`0`) 3 ms after `DATA:STREAM 0` on a streaming meter, as measured.
- **Words.** `lib/ui/i18n/benchB1b.ts` (EN and NB, registered in `i18nRegister/bench.ts` and `translations.ts`):
  `bench.busy.console`, `bench.busy.stream-stop`, `bench.diag.k.console`.

## Choices made (proposed, for the owner to confirm)

1. **The console waits while an instrument is paused for its front panel** (D41): refused with "let the tool read
   it again first". A query alone does not take the panel on the meter (hmc8012.md rule 5), but on the supply it is
   not measured, and the visitor paused it to use the panel.
2. **The console's timeout is 1 s** (the drivers use 0.3–0.5 s): long enough for any read-only query; the polls
   wait behind it only when an answer does not come.
3. **A refused console line writes nothing** (no events line, no diagnostic entry): nothing was sent.
4. **Console and nickname lines do not open an events file**: they are kept while none is open and written at the
   head of the next one (G1's rule), so a page that is only looked at leaves no file. "Stop the stream" opens one,
   as a connect does.
5. **Nickname characters:** `;` is refused because the events file's pairs are split by it; everything else that
   prints is allowed. `name=` is written only when a name is set (the tool shows only what it knows).
6. **`Policy.actions`:** an action must be allowed by the link's policy as well as match its pattern. No driver's
   policy allows any action yet; M4 adds `clock-set` (both models) and M5 `stick-list`/`stick-read` (the meter only,
   D77). The patterns of `clock-set` and the stick actions are fixed now so one file holds every line the tool can
   write; M4 and M5 may narrow them.
7. **"Stop the stream" works whether or not "Connect all" holds** for the port's source: it is the visitor's click
   on that port.
8. **D72 (kept events surviving a dead tab) is left out** for room: BL524.

## Tests

New files, each ending with a check of every line the simulators received:

- `lib/bench/scpi/action.test.ts` (3): each action's accepted and refused lines; no action line on a driver's or the
  console's list; `action` refuses another action and other lines without sending; the console and the driver path
  refuse every action line; the device received exactly `['DATA:STREAM 0']`; an action query waits in the queue.
- `lib/bench/worker/console.test.ts` (4): 24 D46 cases refused through the protocol with none sent; a query every
  second for 60 s while the meter logs, every reply in time and the rows equal to the meter's conversions (≥ 305,
  none lost or doubled), 60 `console` lines and entries, no warning; a query the meter does not answer gives
  `timeout` with `-113,"Undefined header"` and the link goes on.
- `lib/bench/worker/names.test.ts` (3): the checks and cleaning; names in the state, the `nickname` lines, `name=` on
  the `present` lines of the next run's file, never in data files; a new worker on the same storage shows them before
  connecting and writes them on `connect`; clearing and `forget`; a simulated instrument's name is not stored.
- `lib/bench/worker/stream.test.ts` (4): nothing sent to a streaming meter for 30 s and on refused commands; then
  `DATA:STREAM 0` first, `*IDN?` next, then exactly what any connect sends, bound and logged one row per
  conversion; a meter that streams on gets only the one line and stays `streaming`; a meter that starts streaming
  after a loss; exactly three `DATA:STREAM 0` in the file.
- `lib/bench/log/store.test.ts` writes the three new kinds once (its "every kind" check).

## Results

- Bench unit tests: 158 of 158 on Node 26.8.1 and on Node 22.24.0 (144 before).
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes) against
  `PROTOCOL` 4. The browser harness was not run (K3 does).

## For K3 (the page)

- Client: `console(key, line): Promise<ConsoleReply>` (rejects with the gate's reason in English; show it and keep
  the line for editing; Up/Down recall is page memory, D64), `nickname(key, name)` (rejects with the reason),
  `streamStop(port)` (`PortView.id`; offer it only on `status === 'streaming'`, behind a `Confirm` that says
  `DATA:STREAM 0` is sent; it rejects with a plain reason when the meter streams on).
- State: `InstrumentView.nickname` ('' none) on every view, absent ones too; `BusyView.what` `console` (`key` =
  instrument) and `stream-stop` (`key` = port id); `DiagKind` `console` (word in `benchB1b.ts`; the page's own lists
  of kinds, e.g. `components/Bench/Warnings.tsx`, need no change as it is not a warning).
- The reasons the worker gives are English (as every worker message); the page's own words for the console,
  nicknames and Stop the stream are K3's, in EN and NB, in a new words file.
- A nickname may be set on an absent (remembered) instrument too; the field's limit is 24 characters.
- G1's per-instrument Connect is `connect(key)`, unchanged; Connect on load (D66) is page-only.
