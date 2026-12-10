# Notes from U4a: DTR, RTS and Pause on the port rows (R20)

Step U4a of [feedback-1.md](feedback-1.md) (the owner's R20, the controls; the Guide's words are U4b's). Decisions
D440–D449, backlog BL610.

## What was built

- **Engine (framework-free):** `lib/serial/worker/pause.ts` (`PauseGate`, `SKIP_MAX`): while paused every chunk of the
  source is dropped and counted; at Resume the rest of a line the pause cut is left out up to its CR or LF (and the
  other half of a CR LF or LF CR pair), unless the splitter's idle close (D15, 250 ms) passed since the last dropped
  byte, and at most 4096 bytes; then every byte is taken. `core.ts`: `Src.gate`, command `pause` (`pause(s, on, note)`:
  the open line ends at Pause, a NOTE line at Pause, a NOTE|GAP line at Resume with `{s}` and `{bytes}` filled in),
  the gate before the hot path in `chunk()` (dropped chunks still touch the source, so counters and lights move),
  `counters.paused` and `counters.dropped`. `protocol.ts`: `Command` `{ type: 'pause'; id; on; note? }`,
  `SourceEvent` `{ type: 'pause'; on; t; dropped }`, `SourceCounters.paused`, `.dropped`. `client.ts`:
  `pause(id, on, note?)`, the paused set kept and posted again to a restarted worker, dropped with `removeSource`.
- **Page:** `usePorts.ts`: `paused` (from the worker's `pause` events; a source no longer in the list is dropped from
  it) and `pause(id, on)` with the notes in the page's words. `PortsPanel.tsx`: an open port's or example's row has
  **DTR** and **RTS** toggles (`aria-pressed`, the state the worker reports, read by the panel's 100 ms light tick
  and set as React state only when it changes; titles say what each may do) and **Pause** / **Resume**; a paused row
  has `data-paused`, a ring for its state dot (`pp.pausedDot`, `data-state="paused"`) and "paused" in its line; a
  paused source that is waiting keeps Resume. `PortInspector.tsx`: Signals shows for examples too (DTR, RTS, Break;
  the inputs and "at open" stay ports only), a **Reading** row ("Reading", or "Paused since 08:16:29: 180 B dropped
  so far. Resume is on the port's row in Ports."), the head's dot paused. `SerialStatusLine.tsx`: `paused` prop, the
  port chip says "paused" (`data-testid=serial-status-state`). `useLoggers.ts`: `paused` dep; `sourceFor` gives
  state `paused`, so the logger rows and the editor say "File open, waiting for <port>" (the existing words of a
  running logger whose port is not open). `SerialTool.tsx` passes `ports.paused` to the status line and useLoggers.
- **Words:** `lib/ui/i18n/serialPorts.ts` / `serialPortsNb.ts` (`serial.port.pausedState`, `pause`, `resume`,
  `pauseTitle`, `resumeTitle`, `dtrTitle`, `rtsTitle`, `ctlGroup`, `pausedNote`, `resumedNote`, `reading`,
  `readingOn`, `readingPaused`). **Styles:** `styles/SerialPorts.module.css` (`.ctls`, `.sig`, `.pausedDot`,
  `.row[data-paused] .line`; 22 px controls, 40 px at ≤ 767 px).

## Decisions (rows for decisions-build-4.md)

| ID | Decision | Status | Reason |
|---|---|---|---|
| D440 | **Pause reads on and drops (R20):** the port (or example) stays open and is read as before; the worker core drops the source's chunks before the splitter and the loggers and counts them (`counters.dropped`), Resume takes them again. Chosen over (a) stopping the reads, where Chromium's stream fills to `bufferSize` (64 kB here), then the OS driver, then the device: a USB CDC device's writes block or time out (its firmware slows down), an adapter without flow control overruns (BufferOverrunError at Resume), and at Resume the bytes queued while paused come first unless the reader is cancelled; and over (b) closing and reopening, which restarts boards that reset on DTR (Chromium raises DTR at every open) and misses what comes while the port opens. Lines sent while paused are not shown (the UI says "dropped") | Chosen 2026-12-10 (U4a) | Device-independent: the device notices nothing. Measured: unit tests (a stand-in port's known stream, the fire hose) and the harness's fake port with `sentLog`: 0 lines and 0 records while paused, every status line sent after Resume in the terminal and a logger. Not tried on the Pico 2 (its one-click profile was not set, BL610) |
| D441 | **The Resume boundary:** the open line ends at Pause (what came of it stays, cut); at Resume the rest of a line the pause cut is left out up to and with its CR or LF and the other half of a CR LF or LF CR pair, unless 250 ms (the splitter's idle close, D15) passed since the last dropped byte, and at most 4096 bytes (`SKIP_MAX`), then the bytes are taken | Chosen 2026-12-10 (U4a) | Every line sent whole after Resume is taken and no line begun while paused is shown, so a logger never gets the tail of a line as a value; single-byte line ends in every encoding the splitter reads |
| D442 | **Loggers on a paused port** stay running in the worker with their file open and get nothing until Resume, then go on in the same file; the page says "File open, waiting for <port>" (the words of a running logger whose port is away, D153); text logs get the two notes as `# …` lines, CSV and JSON logs no row for them (as after a reconnect) | Chosen 2026-12-10 (U4a) | R20's "its loggers waiting"; one file for one run, the gap said where the format can say it |
| D443 | **Notes in the page's words:** Pause appends a NOTE line ("Paused: what the port sends is dropped until Resume."), Resume a NOTE+GAP line ("Resumed after 2.7 s; 180 bytes sent while paused were dropped.", with the terminal's hairline "No lines for 2.7 s"); the command carries the page's text with `{s}` and `{bytes}`, filled in by the worker | Chosen 2026-12-10 (U4a) | As D65's restart note, but in the visitor's language (D236) |
| D444 | **The row's controls:** an open port's or example's row has DTR and RTS toggles and Pause (Resume while paused, the accent look), always shown (not only on hover or focus), after its × in the Tab order, 22 px on a computer and 40 px targets in the phone's Ports sheet; the toggles show the state the worker reports (`counters.dtr`/`rts`, read by the panel's 100 ms light tick, a render only on a change) | Chosen 2026-12-10 (U4a) | R20: the owner could not find how to pause; hidden controls would not fix that. The Inspector reads the same counters four times a second, so both show a change within 0.3 s (measured 122–263 ms) |
| D445 | **One home, as design.md allows (D123's new wording):** the Inspector's Signals section is the home of DTR, RTS and Break; the row's DTR and RTS are a shortcut. Pause and Resume live on the port's row; Signals' Reading row and the status line's port chip show the paused state | Chosen 2026-12-10 (U4a) | R20; design.md "One home per control" |
| D446 | **Not undo entries:** Pause, Resume and the row's DTR and RTS act on the device or its stream, as the Inspector's signals always did | Chosen 2026-12-10 (U4a) | D20 (connects are not undone), D158 (a logger's Resume is an action) |
| D447 | **How long a pause lasts:** it belongs to the source in the worker, so it holds through a loss and reconnect and a settings reopen; it ends with Resume or when the source is closed (× removes it); a restarted worker is paused again by the client | Chosen 2026-12-10 (U4a) | A pause the visitor did not end must not end by itself |
| D448 | **Signals for examples:** the Inspector's Signals shows DTR, RTS and Break for a simulated example too (inputs and the "at open" choices stay ports only); the lab board example is silent while DTR is off | Chosen 2026-12-10 (U4a) | U4's done-when names the lab board example; the row's shortcut needs its home |
| D449 | **What a paused port counts:** RX bytes, chunks and the RX light go on (the device still sends), `counters.dropped` counts what was left out (the pause and the cut line), `counters.paused` is when it began (0 while reading) | Chosen 2026-12-10 (U4a) | Honest: the light says the device talks, the Reading row says it is dropped |

## Backlog

- **BL610** (serial monitor, U4a): try the row's DTR and Pause on the real Pico 2 (`pico.mjs` rows) once the owner's
  one-click profile is set: DTR off stops `stdio_usb` output, Pause drops and Resume takes the status lines.

## Checks

- **Unit:** `lib/serial/worker/pause.test.ts` (5 tests): the gate (drops and counts; Resume after a line end takes
  the next chunk whole; a cut line left out across chunks and a split CR LF; the idle close; `SKIP_MAX`; nothing
  dropped), the core on a stand-in port with a known stream (L1 and the cut "L2 he" before, 13 bytes dropped, the cut
  line's rest left out, A1–A3 after; the notes, the gap flag, the `pause` events; a text logger's file holds exactly
  `L1, L2 he, # Paused…, # Resumed…, A1, A2, A3`), the fire hose (0 lines while paused, unbroken runs before and
  after, a CSV logger's records = the matching lines).
- **Harness** (`scripts/harness/serial/ui-u4a.mjs`, entries in `ui.mjs`): area `connect` (`u4aConnect`, 5 rows: the
  row's DTR off silences the lab board program and the Inspector follows; RTS likewise; on again from the Inspector
  and the row follows; Pause shows on the row, the status line and the Inspector, nothing taken while paused; Resume
  takes every status line the fake port's `sentLog` gave after it, in the terminal and a logger; no undo entry),
  area `loggers` (`u4aLoggers`, 2 rows: the example's temperature logger waits with its file open, and its records
  after Resume equal the T1 lines), `keys` (`u4aKeys`, 1 row: Tab order, Enter and Space), `phone` (`u4aPhone`, 1
  row: 40 px targets in the Ports sheet, Pause holds the lines). Shots `u4a-row-controls.png`, `u4a-phone-paused.png`.

## Results

- `pause.test.ts` alone: 5 of 5 pass (1.5 s, no timer left). `npm test`: 1083 of 1087 pass, 3 skipped, 1 failed:
  logger.test.ts "the lab board's 24 h through four loggers" (62 990 of 86 421 lines, 5.6 s under the machine's load
  of the time); it passes alone (1.4 s) and nothing it uses changed (D45's share pause under CPU contention).
- `npm run ui` with areas connect, loggers, phone, keys and bjs: **118 of 118 rows pass** (9 of them U4a's). Row
  DTR off shown in the Inspector in 122–251 ms, RTS off in 94–174 ms, both on from the Inspector shown on the row in
  233–263 ms; while paused 0 lines and 0 records (the fake port sent 2 status lines, 180 B); after Resume 3 status
  lines sent, 0 missing, the logger +3/+4 records equal to the T1 lines; the example's logger "File open, waiting for
  Lab board with a temperature sensor" with the worker's logger still running.
- **B-JS 119.3 kB** (unchanged at one decimal, with U3a's work of the time in the same build).
- `npm run check`: 151 of 155 in the full run, the 4 FAIL timing budgets (B-RATE-LOG chunk to page p95 21.4 ms, 4×
  apply p95 11.1 ms, D110 a repeat's worst gap 2.4 ms, D113 a regex stop at 1000.8 ms) under the machine's load; run
  again alone: `--s4c` 10 of 10 and `check-worker.mjs --only log,log4` 12 of 12 (chunk to page p95 12.7 ms, 4× apply
  p95 6.3 ms).
- `npm run verify`: stopped at typecheck on U3a's work in progress (`components/Serial/LogsView.tsx(175)`:
  `openInTab` not on the logs API), the only type error; its other parts run one by one: `npm test` as above,
  `npm run check:repo` passes, `npm run build:export` passes (69 HTML routes).
- Not tried: the real Pico 2 (BL610).

## For U4b's Guide: "Pausing and signals" (as built)

- **Freeze** (toolbar, or Space in the terminal): holds the view still; lines keep arriving, are kept and logged, and
  show when Freeze is off. Scrolling up does the same for the view (a "N new lines" pill brings you back).
- **A logger's Stop** (Loggers list or the Logger tab): closes that logger's file; the port and the other loggers go
  on. A logger has no Pause button of its own: the page holds a logger by itself when its rule is too slow ("Paused:
  its rule took …") or after the engine restarted, and its **Resume** tries again; its file stays open meanwhile.
- **The port's Pause** (its row in Ports): the port stays open and is read as before, so the device notices nothing,
  but what it sends is dropped until **Resume**: not shown, not logged. Its loggers keep their files and say "File
  open, waiting for <port>". The terminal and text logs get a line at Pause and one at Resume with how long and how
  many bytes were dropped (a hairline marks the gap). A line the device was in the middle of at Resume is left out;
  every line it sends after that is shown and logged. The row's dot becomes a ring, the row and the status line say
  "paused", the Port tab's Signals says since when and how much was dropped. Not undone with Ctrl+Z.
- **Close** (× on the port's row): closes the port and takes it off the list with its lines; its loggers close their
  files and wait for the port ("Waiting for <port> to open"), starting a new file when it opens again.
- **DTR** (Data Terminal Ready; the row's toggle, or Port tab › Signals): tells the device a terminal is there. Many
  boards stop sending or reset when it changes: a USB board's firmware often prints only while it is on (the lab
  board example falls silent with DTR off), and boards with an auto-reset circuit (an Arduino Uno and the like)
  restart when it goes on. The browser turns DTR and RTS on at every open; "DTR on at open" in Signals changes that.
- **RTS** (Request To Send; the row's toggle, or Signals): most devices ignore it; some boards reset or start their
  boot loader when it changes (ESP32 boards use DTR and RTS together); with hardware flow control it says the page
  can take more.
- **Break** (Signals only): holds the line low for 250 ms; some devices treat it as a reset or an attention signal.

## For the coordinator to merge

- **decisions-build-4.md:** the rows D440–D449 above, after the U3 rows (or after D406 if U3's are not in yet).
- **BACKLOG.md / backlog file for the serial monitor:** BL610 as above; the next free serial-monitor id becomes
  BL611 (BL611 is unused).
- **plan.md, U4's row:** "U4a **Done** 2026-12-10: DTR, RTS and Pause or Resume on each open port's row (the toggles a
  shortcut to Inspector › Port › Signals, which now also shows for examples, with a Reading row); Pause reads on and
  drops in the worker (the device notices nothing; the cut line left out at Resume), the loggers wait with their
  files open; the paused state on the row, the status line and the Port tab; notes with the gap hairline; not undo
  entries; D440–D449, [notes-U4a.md](notes-U4a.md). U4b (the Guide) next."
- **modules.md**, worker section, after the protocol line: "- [pause.ts](../../lib/serial/worker/pause.ts) (3 kB):
  `PauseGate` (`pause`, `resume`, `take`, `since`, `dropped`, `busy`), `SKIP_MAX` (U4a, D440, D441); test
  `pause.test.ts`. U4a also: protocol `pause` command and event, `SourceCounters.paused`/`dropped`; core `pause()` and
  the gate before `chunk()`'s hot path; client `pause(id, on, note)` (paused again after a restart)."
- **modules-page.md**, a section after U2b's: "## DTR, RTS and Pause on the port rows (U4a)
  - `PortsPanel.tsx`: the row's DTR and RTS toggles (state from the light tick, `sig`) and Pause/Resume, the paused
    row (`data-paused`, `pp.pausedDot`). `PortInspector.tsx`: Signals for examples, the Reading row. `usePorts.ts`:
    `paused`, `pause`. `SerialStatusLine.tsx`: `paused`. `useLoggers.ts`: `paused` in `sourceFor` (D442).
  - Harness `ui-u4a.mjs` (`u4aConnect`, `u4aLoggers`, `u4aKeys`, `u4aPhone`)."
- **architecture.md** (the pipeline): after "chunks → S2's splitter" add "(a paused source's chunks are dropped before
  the splitter and the loggers, U4a's `PauseGate`, D440)".
- **design.md, "One home per control":** replace the DTR row with "| DTR, RTS, break while open | Inspector › Port tab
  › Signals (examples too) | the port row's DTR and RTS toggles, always shown while open (D445) |" and add "| Pause and
  Resume of a port's reading | the port's row in Ports | — (Signals' Reading row and the status line show the state) |".
- **ux.md:** replace "(in the port Inspector’s Signals section only, D123)" with "(their home is the port Inspector’s
  Signals section; the port's row has DTR and RTS toggles as a shortcut, D445)", and add after the Signals bullet:
  "- **Pause** (on the port's row; D440–D443): the port stays open and is read, but what it sends is dropped until
  Resume; its loggers keep their files and wait; a line at Pause and one at Resume (with the gap hairline) say how long
  and how many bytes; the row, the status line and the Port tab say "paused"; not an undo entry. Freeze holds only the
  view."
- **howto.md, "Connecting a real port":** after the Inspector bullet add "- Each open port's row has **DTR** and
  **RTS** (many boards stop sending or reset when DTR changes) and **Pause**: the port stays open, but what it sends
  is dropped until **Resume**, and its loggers wait with their files open. A line in the terminal marks the gap."
