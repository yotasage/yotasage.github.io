# Instrument control, B1b and B2: research notes and step plan (R0, 2026-12-16)

The plan the coordinator briefs step agents from for phases B1b and B2 ([plan.md](plan.md) "Phases", items 1–2),
built on branch `bench` in `C:\repos\yotasage-bench` overnight, **not merged into `main`** (the owner looks in the
morning). Written from plan.md (D1–D61, ground rules, phases, status), the module maps ([modules.md](modules.md),
[modules-worker.md](modules-worker.md), [modules-page.md](modules-page.md)), notes-G1, -E3, -V1, -X6, -R2, review-3,
[hmc8012.md](hmc8012.md), [hmc8042.md](hmc8042.md), [lab-setup.md](lab-setup.md) "Clocks", the serial monitor's
module map (fake Web Serial, `copy.ts`, `page/folder.ts`) and [../agent-workflow.md](../agent-workflow.md) "Briefs".
Base commit 2d6624fc. **Nothing is sent to a real instrument tonight**; every new command is checked on the
simulators only.

**Left out, as plan.md says:** L0 and L1 (the Log hub's engine move, D32) need the owner's go-ahead and the serial
monitor's worktree under the freeze of `docs/log-hub/engine-steps.md` §7. Not tonight.

## 1. Facts the steps rest on

### The 40 kB budget (40 960 bytes, `scripts/check-repo.mjs`)

| File | Bytes | Rule for these steps |
| --- | --- | --- |
| `lib/bench/worker/core.ts` | 40 037 | **Full.** Nothing is added; each new command is handled in a new `lib/bench/worker/<feature>.ts` and reached from `handle` by one line. Another agent is changing it now: the first step re-measures (K0). |
| `components/Bench/FrontPanel.tsx` | 36 909 | Nothing added. |
| `lib/bench/drivers/hmc8012.test.ts` | 35 574 | New tests in new files. |
| `styles/BenchDeck.module.css` | 34 876 | Nothing added; new styles in `styles/BenchTools.module.css` (new). |
| `lib/bench/drivers/hmc8012.ts` | 31 268 | The poller stays; clocks and stick files go in new driver-side files. |
| `styles/Bench.module.css` | 28 769 | Small additions only. |
| `lib/bench/worker/core.test.ts`, `gaps.test.ts` | 27 245, 25 494 | New tests in new files (`worker/<feature>.test.ts`, rig from `worker/testrig.ts`). |
| `lib/ui/i18n/bench.ts`, `benchDeck.ts` | 24 666, 21 003 | New words in new files per step (`lib/ui/i18n/benchB1b.ts`, `benchB2.ts`, …), registered in `lib/ui/i18nRegister/bench.ts`. |
| `components/Bench/InstrumentPanel.tsx`, `BenchTool.tsx` | 22 365, 20 390 | New sections are new components and hooks; these two only mount them. |
| `lib/bench/scpi/session.ts`, `protocol.ts`, `drivers/hmc8042.ts` | 21 678, 16 706, 19 940 | Room for one feature each. |
| Harness `scripts/harness/bench/ui/check-deck.mjs`, `check-x5.mjs` | 35 552, 34 223 | New checks in new `check-<step>.mjs` files. |

### What B1a's "Known gaps for B1b" (plan.md status line) are today

Step G1 (notes-G1.md) closed four of the five before B1a went live; plan.md's status line is stale and the
coordinator should correct it:

| Gap | State |
| --- | --- |
| Events between a stop and the next start not written | **Closed by G1:** kept in memory (≤ 20 000) and written under a `#` comment at the head of the next events file; at `shutdown` they get a file of their own. What is left: a tab that dies between runs loses them (G1 "What this does not cover"). |
| A later run's events file has no connect and state lines | **Closed by G1:** `present` and `state` lines per instrument at each file's head. |
| No session start time and no "can be logged" flag | **Closed by G1:** `Snapshot.logSince`, `runAll`, `InstrumentView.loggable`. |
| A hand-disconnected instrument returns only through "Connect all" | **Closed by G1:** `connect` with `key`. Check that every page view (card, front, bench view) offers it (K3). |
| A streaming meter is only reported | **Open.** D34 promises "Stop the stream" on the visitor's click (K1, K3). |

"The events file's details" (plan.md B1b) is read here as: the new lines B1b and B2 add (console, nickname, stream,
clock, scheduled stop, stick read) and the one gap left above (D72).

### Safety facts for the first writes and file queries

- **B1a was strictly read-only** (D8, D37); every driver line is on an exact-text allow-list (`scpi/policy.ts`
  `refusal`), and the console's gate (`consoleRefusal`, D46: one query, no `;`, no CR/LF, no argument, never `MEAS`,
  `READ`, `DATA`, `HCOP`, `LOG`) and `ScpiSession.queryOnly` already exist (E1); only the worker command and the
  page are missing.
- **Clocks** (lab-setup.md "Clocks", `probe/set-clocks.ps1`, `probe/clock.mjs`): `SYST:DATE?` → `2026,12,11`,
  `SYST:TIME?` → `15,19,2` (local time, whole seconds) on both models (the HMC8042's manual omits them; they work);
  set with `SYST:DATE y,m,d` then `SYST:TIME h,m,s` sent just before a whole PC second, which restarts the
  sub-second count: all four set to within ±4 ms on 2026-12-14. The offset is measured from the tick-over of
  `SYST:TIME?` polled every few ms (±4 ms at 4.5 ms a query over VCP). Drift 14–76 ppm (the two meters about 9 s a
  day apart). **"Never set a clock while the meter logs: the log's timestamps would jump."** set-clocks.ps1 checked
  `DATA:LOG:STAT?` (meter) and `LOG?` (supply) first and ended with `SYST:LOC`. Never done through Web Serial in a
  browser; whether a write over VCP puts the meter in Remote is not measured (hmc8012.md rule 5: queries alone do not).
- **Meter stick logs** (hmc8012.md "Logging and files", rules 0–2, "Timing"): `DATA:LIST? EXT` answers in 0.1–0.35 s;
  `DATA:LIST? INT` sometimes after more than 4 s; `DATA:LIST?` without an argument never answered (it hangs the
  queue until its timeout). `DATA:POIN? "<name>",EXT` 9–48 ms. **`DATA:DATA?` is plain text with no length and no
  final terminator**: read until the line is quiet (0.4 s internal, 3 s stick). Stick files come at **30 kB/s**
  whatever the link (3 MB in about 100 s); internal 400 rows (18 kB) 1.22 s. **Rule 0: never `DATA:DEL`** (the third
  delete makes file access stuck until the stick is replugged or a power cycle). The meter may hold stick writes in
  memory for a while. Reading a file **while the meter logs** is not measured on the HMC8012; on the HMC8042 it does
  not work (`DATA:POIN?` got no reply during a stick log). Polling `FETC?` does not disturb the meter's own log
  (measured); a long `DATA:DATA?` was never sent during a log. Rule 1: a command sent while a reply is on its way cuts
  it short (`-410`).
- **Supply stick logs**: D36 says **never `LOG?` or `DATA:*` on a supply**, from hmc8042.md **rule 12**: with no
  stick, `LOG ON` ran a log to internal memory anyway; `LOG?` then took 0.3–0.9 s, `DATA:POIN?`, `DATA:LIST? EXT`,
  `DATA:DATA?` got no reply, and then the supply's USB stopped taking data: Windows refused the port until a power
  cycle. The rule for a driver there: check for a stick before logging, **send no file query while a log runs**, stop
  the log after any unanswered query. A supply's `DATA:DATA?` is a definite block (`#5…`), 100 kB/s after 0.8 s,
  readable only after `LOG OFF`. So reading a supply's stick needs `LOG?` (to know no log runs), which D36 and D61 (d)
  forbid: **it waits for the owner** (Q-B2-1). The owner moves sticks between instruments (a supply's stick held the
  meters' B0–B3): a meter can read any stick it holds.
- **`DATA:STREAM 0`** stops a meter left streaming (hmc8012.md "Streaming"; one more byte follows; drain before the
  next query). D34: "the page offers 'Stop the stream' instead of sending it unasked"; D37 forbade `DATA:STREAM` in
  the real run, so it has never been sent by the tool.

### Reused as it is (D32: no serial monitor file changes)

- `lib/serial/logger/copy.ts` `DiskCopy(journal, folder, { interval 10 s, onProgress, onError, onJoined })`: parts
  every 10 s for journal entries with `dest === 'folder'`, joined at close; `pickTarget`; `download.ts`
  `canPickFolder` (Firefox has no folder picker).
- `lib/serial/page/folder.ts` has a fixed IndexedDB name (`yotasage_serial_v1`) and picker id: the bench writes its
  own ~100 lines (`components/Bench/folder.ts`) after that model.
- `scripts/harness/serial/fakeSerial.js` (window and dedicated worker, the window as hub over a BroadcastChannel,
  control `__fakeSerial`: `unplug`, `replug`, `grant`, `forget`, `choose`, `state`, `received`) needs
  `globalThis.__serialDevices` with `DEVICES`, `deviceById`, `run`, `realClock` and `__fakeSerialConfig`;
  `lib.mjs` `fakeSerialScript(bundle, config)` and its bundler import only Node built-ins, so the bench's CDP harness
  can use them **without playwright-core** (not installed in this worktree; installing needs the owner, CLAUDE.md).

## 2. Proposed decisions (D62–D80), each "proposed, for the owner to confirm"

| # | Decision |
| --- | --- |
| D62 | **The browser harness on the fake Web Serial (D28)** is a second entry of the bench's CDP harness (`scripts/harness/bench/ui/check-serial.mjs`, run with `--serial`): `fakeSerial.js` and `fakeSerialScript` used unchanged; the window gets it by `Page.addScriptToEvaluateOnNewDocument`, the worker by CDP `Fetch` interception of the `_next/static` chunk holding `__BENCH_WORKER__` (prefixed, as `installFakeSerial` does with `route`). The devices bundle is the compiled `lib/bench/sim/*` and `lib/bench/clock.ts` plus a small adapter in the harness (`fake/devices.mjs`: a `DeviceProgram` that feeds each received line to `SimHmc8012`/`SimHmc8042.command` and writes the reply; `emit` for the stream) under USB ids 0x0AAD:0x00FF (meter) and 0x0AAD:0x0135 (supply). Nothing is installed. |
| D63 | **The harness's folder** is an OPFS directory handed to the page by a test hook that replaces `showDirectoryPicker` (installed before the page's scripts); the check reads the copied files back from OPFS. No Win32 dialog automation. |
| D64 | **The console (D46)** is a section on a card's back and in the bench view's details: one query per line through `queryOnly` and the driver's `policy.console` (unchanged lists); a refused line shows the reason and is not sent; Up/Down recall the last 50 lines (page memory); a reply is shown in full up to 4 kB. Each query sent and its reply (or timeout and error-queue entries) is a `console` line in the events file and a `console` diagnostic entry (not a warning). It works while logging (a query goes ahead of the polls and delays them by a few ms). |
| D65 | **Nicknames**: per instrument key, up to 24 characters, set on the card's back or the details; kept by the worker in `instruments.json` (so the events file knows them) across visits; shown on cards, fronts, tabs, the diagnostics view and Copy debug, with model and serial beside them; in the events file as `name=` on `connect`/`present` lines and a `nickname` line when changed. **Never in data file names (D50) or data headers** (the HMC8042's `#Device Name` is the instrument's own setting, which the tool does not read). Empty field = no nickname; the change is undone by clearing it. |
| D66 | **"Connect all" on load (D14)** is a tool setting in the settings panel, **off by default**; when on, the page calls `connect()` once after `start()` has finished recovery. The Instruments bar then says "Connected on load (setting)" with a link to the setting. Connecting stays read-only. |
| D67 | **"Stop the stream" (D34)**: a port whose status is `streaming` offers it in its line; a `Confirm` says what is sent; the worker opens that port, sends `DATA:STREAM 0` as the only line (through the action gate, D80), drains until 300 ms quiet (2 s at most), then identifies it as usual. Never sent unasked. A `stream-stop` line in the events file. First use on a real meter waits for the owner (D37). |
| D68 | **The live copy to a folder (D43)**: one folder for the tool, picked on a click (`showDirectoryPicker`, id `bench-logs`), kept in IndexedDB `yotasage_bench_v1` and posted to the worker while permission is granted. Every data and events file created while a folder is set gets `dest: 'folder'`; `DiskCopy` copies every 10 s and joins at close into the D50 name (`pickTarget` adds a suffix on a clash). OPFS stays the source for Download and recovery; a lost permission shows a "Reconnect folder" bar and the copy catches up; recovered files can be saved to the folder. Default: no folder. Hidden where `canPickFolder` is false. |
| D69 | **"Stop after" (D25)**: a run-level "Stop after h:mm" or "Stop at hh:mm" (the next such time, shown with its date), set before or during a run, and the same per instrument on its back. The worker holds the deadline on its own clock (a throttled page cannot delay it) and stops exactly as Stop does, without the stop question, writing a `scheduled-stop` line. The session bar shows the time left and **Cancel**. Refused: a time in the past or over 7 days ahead. The deadline ends with the run; after a reload it is gone and the page says so. |
| D70 | **Rate (D22)** per instrument: every reading (default) or the mean over 1, 2, 5, 10, 30 or 60 s with min, max and count; set at the tool, model or instrument level as the view settings are (`chainOf`); sent with each start (`log` gains `plan: { [key]: { rate, format } }`); a change during a log applies at the next start and says so. Intervals are aligned to whole seconds of the PC clock and stamped at their start; an interval with no reading writes no row (a gap is a gap). **The size per hour is shown beside Start before starting** (`bytesPerHour` from the rate and the row size). |
| D71 | **Format (D21)**: an averaged log is **plain CSV** (the HMC format has one value column): comma-separated, a header line of names with units, local ISO time with offset and ms, then per meter `mean,min,max,count`, per supply `U1 mean,U1 min,U1 max,I1 …,U2 …,I2 …,count` (an off channel blank, D52/D61). "Every reading" may also be chosen as plain CSV; HMC stays the default. Names `HMC8012_<serial>_<n>_avg10s.csv` / `_<n>.csv` on the same `<n>` counter, so they never clash with the HMC files. A unit test reads each through `lib/waveforms/loaders.ts` `parseDelimitedText` (the plotter's path). |
| D72 | **Events kept between runs survive a dead tab**: kept lines are also written to `pending-events.txt` in the session folder (sync handle, flushed with the store), removed once written to an events file; recovery turns a left one into an events file. *(Only if K1 has room; otherwise backlog.)* |
| D73 | **The combined file (D20)** is made on request from finished (released) files of this session or recovered ones, in the worker: the visitor picks the files and a common rate (default 1 s; 0.2, 0.5, 1, 2, 5, 10, 60 s). Each cell is that instrument's latest reading at or before the tick, **blank when that reading is older than the larger of the rate and 1.5 of its own reading period, or across a gap, stop or new file** (only what it knows, D61); a column per meter, four per supply (U1, I1, U2, I2); header with model, serial, nickname and unit; plain CSV as D71; named `Combined_<yyyy-mm-dd>_<hhmmss>.csv`; progress in rows with time left; downloadable and copied to the folder. Not from files still being written. |
| D74 | **Clocks, measured**: each instrument's offset (instrument − PC) from the tick-over of `SYST:TIME?` asked ahead of the polls every few ms for at most 2.5 s, with `SYST:DATE?`, ± half the round trip; once after each connect and on "Check clocks". Queries only (already on both allow-lists). Shown per instrument ("6.1 s behind this computer, ± 4 ms, measured 2 min ago") and written as a `clock` line (`offset_s`, `unc_ms`). |
| D75 | **Clocks, set ("Set clocks from this computer")**: a dialog lists each connected instrument with its offset and a tick box. A meter whose own log runs is refused (its `DATA:LOG:STAT?` asked again right before, D58); **a supply's box is unticked by default** with "The tool cannot tell whether this supply logs on its own (its Log is not read): tick it only if it does not" (D36, D61 d). For each ticked one: `SYST:DATE` of the target second, then `SYST:TIME h,m,s` timed to be sent about 2 ms before that whole PC second, `*OPC?`, `SYST:ERR?` until empty, `SYST:LOC`; then measured again and shown before and after; a `clock-set` line. **Waits for the owner before any use on the real instruments** (no write has been sent from the browser; Remote after a VCP write is unmeasured). |
| D76 | **Meter stick files ("Files on the meter")**: on the meter's back or details. **List** with `DATA:LIST? EXT` (internal memory on a second button, `DATA:LIST? INT`, timeout 6 s), each file's rows from `DATA:POIN?` and its estimated size and read time at 30 kB/s. **Read to this computer**: polling of that meter pauses (a gap, as the front-panel button), `DATA:DATA? "<name>",EXT|INT` is read until quiet (3 s stick, 0.4 s internal) with bytes, rate and time left, then polling resumes. Refused: while the tool logs that meter ("stop logging it first": its rows would stop for minutes), while the meter's own log runs (asked again right before), and for any name the meter did not list. Never `DATA:DEL`, never `DATA:LIST?` without argument. Cancel keeps nothing more but waits until the line is quiet before anything else is sent (rule 1). Saved byte for byte under the meter's own name (`-2` on a clash) as a `stick` file, offered for Download, the folder and the INL & DNL analyser. **Waits for the owner** before use on the real meters. |
| D77 | **Supply stick files are not read** (D36, rule 12) until the owner decides Q-B2-1. howto.md says to read a supply's stick on the computer, or put it in a meter. |
| D78 | **Every wait of B2 is a `BusyView`** with done/total where countable: `clocks` (instruments), `stick` (bytes of the estimate), `combine` (rows), `copy` (bytes, from `DiskCopy.onProgress`). |
| D79 | **`PROTOCOL` 4**: commands `console`, `nickname`, `streamStop`, `folder`, `stopAfter`, `clocks`, `stick`, `combine`; `log` gains `plan`; new fields are additive. Each command's handler is a new worker file. |
| D80 | **The action gate**: writes and file queries are never on a driver's allow-list. `scpi/policy.ts` gains named actions (`stream-stop`, `clock-set`, `stick-list`, `stick-read`), each with exact patterns (`^SYST:TIME \d{1,2},\d{1,2},\d{1,2}$`, `^DATA:DATA\? "[A-Z0-9_]{1,12}\.(CSV|TXT)",(EXT|INT)$`, …), sent only by `ScpiSession.action(name, line, …)` that checks the pattern; the console can never reach them. Tests assert the full list of lines each simulator received for every action. |
| D81 | **The lock on the real instruments** (X9, review 4 finding 1; proposed, for the owner to confirm): until the owner's first real run of each, the worker refuses Set clocks (measuring stays), the meter's files (list and read) and Stop the stream on every instrument or port that is not simulated, before anything is sent, with "Not tried on the real instruments yet"; the page shows those controls off with one sentence (`bench.untried`). One list, `REAL_ACTIONS_ALLOWED` in `lib/bench/scpi/policy.ts`, empty now: allowing an action is adding its name (`stick-list` and `stick-read` together). The harness's fake Web Serial counts as real. Also (finding 3): Stop the stream only for a port whose USB id is the HMC8012's `0aad:00ff`. |

## 3. Steps

One step agent at a time; each commits on `bench` after its step (CLAUDE.md tags, explicit paths, no push) and
leaves `docs/bench/notes-<id>.md`. Ports: 3060 is the owner's dev server; the harness serves the static export on
3061.

| Id | Scope | Kind | Size | Needs |
| --- | --- | --- | --- | --- |
| K0 | Room in `core.ts` (only if the change in flight leaves it over ~37 kB) | engine | 60k | – |
| K1 | Console, nicknames, "Stop the stream", events details, action gate | engine | 130k | K0 |
| K2 | Live copy to a folder (worker side) | engine | 110k | K0 |
| K3 | Page: console, nicknames, Stop the stream, Connect on load, per-instrument Connect everywhere | page | 150k | K1 |
| K4 | Page: folder picker, Reconnect bar, copy progress | page | 120k | K2, K3 |
| K5 | Harness on the fake Web Serial; OG image | harness | 150k | K3, K4 |
| M1 | Stop after; rate and averaging; plain CSV; size per hour | engine | 140k | K1 |
| M2 | Page: Stop after, rate and format settings, size per hour | page | 140k | M1 |
| M3 | Combined file | engine | 110k | M1 |
| M4 | Clocks: measure and set; simulated clocks | engine | 120k | K1 (gate) |
| M5 | Meter stick files: list and read back; simulated stick | engine | 140k | K1 (gate) |
| M6a | Page: combined file, clocks and Set clocks | page | 150k | M3, M4 |
| M6b | Page: files on the meter | page | 120k | M5, M6a |
| M7 | Final checks (Node 22, `verify`, full harness both modes), docs, plan status | check | 100k | all |
| M8 | Review by a fresh session (as review-3), no code | review | 120k | M7 |

Order: K0 → K1 → K2 → K3 → K4 → K5 → M1 → M2 → M3 → M4 → M5 → M6a → M6b → M7 → M8. The two that need the owner
before real use (M4's setting, M5) are last of the engines; if the night runs short, stop after M3/M2 and leave
M4–M6b for the next night.

### Every step's bar (common)

- Engine: the bench unit tests all pass (`node scripts/run-unit-tests.mjs` with every `lib/bench/**/*.test.ts`),
  `npm run typecheck`, `npm run check:repo` (sizes, EN/NB parity, licences, static-export bans), every file under
  40 960 bytes and no file over 36 kB grown. Simulators support every line the step sends.
- Page: the above, plus `npm run build:export`, the static export served on 3061, `node
  scripts/harness/bench/ui/check.mjs` (full) and `--deck` all pass, new checks with an id prefix not yet in the
  README's table, phone width (390 px) without overflow, EN and NB for every text, light and dark; each new wait
  shown after 150 ms with progress and time left where countable; nothing a tool picks is a forced mode.
- Every step updates the module maps it touches (modules.md, modules-worker.md, modules-page.md) and howto.md for
  what a visitor sees; the honest note (`BenchNote`, `bench.note.*`, EN and NB) says what is checked only in
  simulation. Report under 300 words; stop every process started.

### K0 — room in core.ts (engine)

- **Scope:** if `core.ts` is still over ~37 kB after the change now in flight, move the port scan (`gone`, the
  look/retry loop) or the file commands (`download`, `remove`, listing) into `worker/scan.ts` / `worker/files.ts`
  unchanged, and add the one-line dispatch seam the next steps use (`handle` → `extra[type]?.(core, command)`).
  Review 3's findings 9 and 10 may be fixed here if the move makes them small (frozen to lost when the port leaves;
  flags captured before the await in `settle`), each with a test in `gaps.test.ts`'s style.
- **Read:** modules-worker.md, notes-X6.md findings 9–10, review-3.md rows 9–10, `core.ts` by outline (`grep -n`).
- **Bar:** behaviour unchanged (all 141+ bench tests), core.ts under 34 kB. **Out:** any feature.

### K1 — console, nicknames, Stop the stream, events details, the gate (engine)

- **Scope:** D80's gate (`scpi/policy.ts` actions, `ScpiSession.action`); worker commands `console { key, line }`
  → `{ text, t, ms, errors }` (D64), `nickname { key, name }` (D65, in `state.ts`'s remembered list), `streamStop
  { port }` (D67); events kinds `console`, `nickname`, `stream-stop`, `name=` on `connect`/`present`; diagnostic
  kind `console`; `InstrumentView.nickname`; `PROTOCOL` 4 (D79); D72 if it fits.
- **Read:** modules.md (`policy.ts`, `session.ts`, `identify.ts`, `events.ts`), modules-worker.md, notes-G1.md,
  hmc8012.md "Streaming", D34, D46, D47.
- **Change:** `lib/bench/scpi/policy.ts`, `session.ts`, `worker/protocol.ts`, `worker/client.ts`, `worker/state.ts`,
  new `worker/console.ts`, `worker/stream.ts`, `lib/bench/log/events.ts`, `worker/diagnostics.ts`.
- **Tests (new files):** the console refuses every D46 case without sending, answers through the queue while
  logging with no row lost (the meter's rows = conversions over 60 s with a query every second), a timeout gives
  the error-queue entries; a nickname survives a new worker (remembered list) and appears in `present`; a streaming
  simulated meter: nothing sent until `streamStop`, then exactly `DATA:STREAM 0`, drained, identified and logged;
  the gate refuses any other line; events file round trip of each new kind.
- **Out:** the page; L0/L1.

### K2 — live copy to a folder (engine)

- **Scope:** worker command `folder { handle | null }` (D68); `BenchStore.create` gives `dest: 'folder'` while one
  is set; a `DiskCopy` started and stopped with it; copy progress and errors into `BusyView` (`copy`) and
  `problems`; recovered files saved to the folder (`saveKept`).
- **Read:** `lib/serial/logger/copy.ts` (header and `DiskCopy`), `journal.ts` (`setDest`, `listen`) by outline,
  modules.md `store.ts`, notes-E2.md "Storage", D43, D49.
- **Change:** `lib/bench/log/store.ts`, new `worker/folder.ts`, `protocol.ts`, `client.ts`.
- **Tests:** on `fakefs` `MemDir`: a 25-minute simulated run copies parts every 10 s and joins at stop into the D50
  names byte-equal to the OPFS files; a folder that refuses (`NotAllowedError`) then comes back catches up; files
  created before the folder was set stay OPFS-only; Download unchanged (D49).
- **Out:** the picker and IndexedDB (K4).

### K3 — page: console, nicknames, Stop the stream, Connect on load (page)

- **Scope:** `components/Bench/Console.tsx` on the card's back and the deck's details (D64; history, Up/Down,
  refusal reasons, replies selectable, every target 44 px on a phone); nickname field (D65) and the nickname
  shown where model and serial are; "Stop the stream" on a streaming port's line with `Confirm` (D67); the
  `connectOnLoad` setting (D66) in `settings.ts` and `SettingsPanel.tsx`; a per-instrument Connect wherever an
  instrument is disconnected (cards, fronts, tabs).
- **Read:** modules-page.md (`BenchTool`, `InstrumentPanel`, `BenchDeck`, `SettingsPanel`, `Confirm`), modules.md
  `settings.ts`, notes-U2.md (settings levels), harness README.
- **Change:** new `Console.tsx`, `Nickname.tsx`, `styles/BenchTools.module.css`, `lib/ui/i18n/benchB1b.ts`;
  small mounts in `InstrumentPanel.tsx`, `BenchDeck.tsx` (details only), `BenchTool.tsx`, `SettingsPanel.tsx`,
  `lib/bench/view/settings.ts` (+ test).
- **Harness (new `check-k3.mjs`, on `#sim`):** a console query answers on a meter and a supply; `MEAS:VOLT?` and a
  `;` line are refused and nothing reaches the worker (message hook); a nickname shows on card, front and tab and
  survives a reload; Connect on load on → reload connects without a click, off → it does not; Stop the stream on a
  simulated streaming meter (the sim bench gains a start-streaming switch for tests) ends with the meter connected.
- **Out:** the folder (K4).

### K4 — page: folder (page)

- **Scope:** `components/Bench/folder.ts` (D68; after `lib/serial/page/folder.ts`), "Save logs to a folder" in the
  files section with the folder's name, Change and Stop copying (undo), "Reconnect folder" bar on lost permission,
  copy progress line, recovered files' "Save to the folder"; nothing shown where `canPickFolder` is false.
- **Read:** `lib/serial/page/folder.ts`, serial modules-page.md "S5e1, storage" (the pattern only), modules-page.md
  `FilesList`.
- **Harness (`check-k4.mjs`):** D63's hook; a 2-minute run on `#sim` copies to the OPFS "folder"; after the stop the
  joined files equal the downloads; a revoked permission shows the bar and a reconnect catches up.
- **Out:** rotation (D43 says none in B1).

### K5 — harness on the fake Web Serial, OG image (harness)

- **Scope:** D62: `scripts/harness/bench/ui/check-serial.mjs` and `fake/` (bundle, adapter, CDP injection in page
  and worker); checks on the real Web Serial path: Add instrument (`requestPort` with `__fakeSerial.choose`) and
  Connect all bind four instruments by serial; unplug a meter → lost, replug → back in the same file with a gap
  (D26); unplug both meters and replug in swapped order → each file keeps its meter (D47); a port held elsewhere
  → `failed`; a streaming meter → "Stop the stream" → logs; Connect on load with granted ports; the console over
  Web Serial; a 10-minute log whose rows match the simulators' conversions (D45). **OG image (D54):**
  `check.mjs --og` writes `public/og/instruments.png` (1200 × 630) from `#sim` in the bench view with the note
  folded, and `pages/instruments/main.tsx` points PageHead at it (check:repo checks the file exists).
- **Read:** serial modules.md (harness part: `lib.mjs`, `fakeSerial.js`), notes-B1a-R0.md §4 and §8 item 11,
  notes-E3.md "For the browser harness", `lib/bench/transport/webserial.ts` (`REQUEST_FILTERS`), cdp.mjs.
- **Bar:** `--serial` passes twice in a row; the existing full and `--deck` runs still pass; README updated.
- **Out:** installing playwright-core (needs the owner).

### M1 — stop after, rate, plain CSV, size per hour (engine)

- **Scope:** `stopAfter { keys?, at | null }` (D69) with a timer on the core's clock, `Snapshot.stopAt` and
  `InstrumentView.stopAt`, `scheduled-stop` events; `LogRate` gains `{ kind: 'mean', intervalS }` (D70) in
  `MeterLog`/`SupplyLog`; a `csvFormat.ts` beside `hmcFormat.ts` (D71) for averaged and plain-CSV logs;
  `log { plan }`; a pure `estimateBytesPerHour(model, rate, format, rowsPerSecond)` for the page.
- **Read:** modules.md `instrumentLog.ts`, `hmcFormat.ts`, `names.ts`; notes-E2.md; D20–D25, D40, D50, D52.
- **Tests:** a stop at a set time on `FakeClock` ends every log within one poll and closes the events file as
  Stop all does; cancel leaves it running; mean over 10 s on a simulated meter equals the mean of the rows the
  every-reading log wrote over the same 10 s (min, max, count too); an interval with no reading writes no row;
  supply averaging blanks an off channel; plain CSV read back by `parseDelimitedText`; the HMC default unchanged
  (the existing reader tests pass); the estimate within 2 % of the written size after 10 minutes.
- **Out:** the page (M2); the combined file (M3).

### M2 — page: stop after, rate and format, size per hour (page)

- **Scope:** in `SessionBar` (or a new `StopAfter.tsx`): set, show time left, Cancel; per instrument on its back;
  log settings at tool/model/instrument level in `settings.ts` (+ "Instruments that differ" lists them) and in the
  card's back; the size per hour beside every Start and Start all, before starting; the scheduled stop never asks
  the stop question.
- **Harness (`check-m2.mjs`):** stop after 1 min on `#sim` stops all logs at 60 ± 2 s without a question; Cancel;
  a 10 s mean log's file has `mean,min,max,count` and about 6 rows a minute; the size shown before starting is
  within 10 % of the size after a minute × 60 (supply and meter); 390 px.

### M3 — the combined file (engine)

- **Scope:** pure `lib/bench/log/combine.ts` (streams the chosen files line by line; D73) and worker command
  `combine { files, rateMs }` with progress (rows) and the result as a stored file.
- **Tests:** two meters and a supply from a simulated run, combined at 1 s: each column equals the latest row at
  or before the tick; blanks across a stop, a power cycle (new file) and a lost link; a supply with master off
  blank; read by `parseDelimitedText`; 24 h of two meters at SLOW (≈ 870 000 rows each) combined in under 30 s in
  Node with progress every ≤ 1 s.
- **Out:** combining files still being written; mean per tick (later).

### M4 — clocks (engine)

- **Scope:** `SimHmc8012`/`SimHmc8042` gain a clock (offset and drift in ppm, `SYST:DATE/TIME` set and query, the
  sub-second count restarted on set, a log-busy refusal hook); `lib/bench/drivers/clock.ts` (D74 measurement on a
  session, D75 setting through the gate); worker command `clocks { measure | set, keys, supplies }`; offsets in
  `InstrumentView.clock { offsetS, uncMs, t }`; `clock`, `clock-set` events.
- **Tests:** a simulated offset of −6.116 s is measured within ±10 ms (sim latency of `measuredLatency`); a set
  leaves every simulator within ±10 ms and sends exactly `SYST:DATE`, `SYST:TIME`, `*OPC?`, `SYST:ERR?`,
  `SYST:LOC`; a meter whose own log runs is refused and receives no write; a supply is never set unless
  `supplies` names it; across midnight the date is the target second's; the meter's rows during a measure are
  still one per conversion.

### M5 — meter stick files (engine)

- **Scope:** `SimHmc8012` gains a stick and internal memory (`files`, `DATA:LIST?`, `DATA:POIN?`, `DATA:DATA?` as
  plain text at 30 kB/s with no terminator, no answer to `DATA:LIST?` without argument, a log-busy flag);
  `ScpiSession.readUntilQuiet(line, { quietMs, maxMs, onBytes, signal })` (the reply as bytes; no LF cut);
  `lib/bench/drivers/hmc8012files.ts` (list, rows, read; D76) through the gate; worker command `stick { key, list
  | read | cancel, name, where }` with the polling paused and a gap; `StoredFile.kind` `stick`.
- **Tests:** list and read a 300 kB simulated file in about 10 s of sim time, byte-equal, progress monotone with a
  time left; refused while the tool logs that meter and while its own log runs (nothing sent); a name not listed
  is refused; cancel sends nothing until quiet; the saved file is read by `parseHmcLog`; `DATA:DEL` can never be
  sent (gate test).
- **Out:** supplies (D77).

### M6a / M6b — pages for M3, M4, M5 (page)

- **M6a:** in `FilesList`, choose files and a rate → "Make a combined file" with progress and Cancel; a "Clocks"
  line per instrument (offset, ±, age, Check clocks); "Set clocks from this computer" dialog per D75 (a native
  `<dialog>` as `DiagnosticsDialog`, the supply tick unticked, refusals with reasons, before/after). Harness
  `check-m6.mjs` on `#sim`: offsets shown for four instruments; set clocks leaves the simulators within ±50 ms and
  the supplies untouched unless ticked; a meter logging on its own refuses (the sim bench gains a switch).
- **M6b:** "Files on the meter" on the meter's back and details: list, rows, estimated size and time, Read with
  progress, time left and Cancel, refusals, the result in the files list with Download, the folder and "Open in the
  INL & DNL analyser". Harness: a simulated 100 kB stick file read and downloaded byte-equal.
- Both say in the honest note that these were checked on simulated instruments only.

### M7 — final checks and docs (check)

- Node 22 (`"<nvm>/installs/v22.24.0/node.exe" scripts/run-unit-tests.mjs`), `npm run verify`, the harness full,
  `--deck` and `--serial` on the static export; plan.md: D62–D80 as proposed, the status row for B1b/B2 (built on
  `bench`, not merged, what waits for the owner), the corrected known-gaps line; howto.md; the backlog
  (`docs/backlog/bench.md`, next free id BL513) for what is left.

### M8 — review (review)

A fresh session reviews the range K0..M7 as review-3 did (findings with severity, place and a concrete failure),
with weight on the gate (D80), the paused polling during a stick read, and the files' readers. No code.

## 4. Open questions for the owner (morning)

- **Q-B2-1 Supply stick logs.** Reading them needs `LOG?` first (D36 forbids it; rule 12 froze a supply's USB when
  file queries met a running log). Allow `LOG?` once before a read, and file queries only when it answers 0 and a
  stick answers `DATA:LIST? EXT`? Or keep reading supply sticks on the computer (D77)?
- **Q-B2-2 Set clocks on the instruments:** may the tool send its first writes (`SYST:DATE`, `SYST:TIME`, then
  `SYST:LOC`) to the four instruments, after a short real check (offsets before and after, the meter in Local
  afterwards)? And may a supply be set when the visitor ticks that it does not log, as D75 proposes?
- **Q-B2-3 Stick read-back on a meter:** may the tool send `DATA:LIST? EXT`, `DATA:POIN?` and `DATA:DATA?` to a meter
  that is not logging on its own, with its polling paused for the read (minutes for a large file)? A first real
  read of a small file to measure Web Serial's rate and whether the keys lock.
- **Q-B2-4 "Stop the stream"** (D67) on a real meter: first use on a meter the owner starts streaming on purpose?
- **Q-B2-5 Averaged logs** in plain CSV only (D71), or also an HMC-shaped mean-only file for the INL & DNL analyser?
- **Q-B2-6 The combined file's cells** (D73): the latest reading at each tick (proposed), or the mean over the tick?
- **Q-B1b-1 Connect on load** off by default (D66)?
- **L0/L1** (D32): when, and in which worktree?
