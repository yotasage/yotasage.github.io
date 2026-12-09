# Serial monitor: milestones

Every step: one agent (or a research/code/check split), one commit on `serial-monitor`, a `notes-<step>.md`, the
module map (`modules.md`, started in S1) updated, the plan's status row set, `npm run verify` and the tool's harness
passing. "Done when" is the bar; do not chase more than it asks. Engine steps (S1–S4) are checked by unit tests and
the harness's engine checks alone: no dev server, no screenshots.

Order of phase 1: S0, S1, S2, S2b, S3a, S3b, S4a, S4b, S5a, S5b, S5c, **S5e**, S5d, S6. S5e was split out of S5c in S0 (2026-12-09)
and runs before S5d; it keeps its name so the research notes' references to S5d stay right.

## Phase 1

### S0 Research (done 2026-12-09)

Scope as planned: Web Serial in Edge, Chrome and Firefox 151+, throughput, timestamps, durability, long runs, the
terminal renderer, the survey of other monitors, code to reuse, the harness approach. Results in
[research.md](research.md) and its four parts; every decision that waited on S0 is Chosen in [decisions.md](decisions.md);
the steps below carry what it found.

### S1 Devices and the harness

- `lib/serial/devices/contract.ts` (D5, **asynchronous** waiting calls: `readLine`, `read` and `sleep` are awaited,
  so a Python device with JSPI or `await` fits later), `clock.ts` (real and virtual clocks), `run.ts` (drives a device
  as a byte stream with signals), the seven devices of [examples.md](examples.md), a seeded random source.
- `scripts/harness/serial/` with its own `package.json` holding **`playwright-core` only** (D34: S1 runs `npm install`
  there; `tsx`, `axe-core` or anything else needs the owner's OK first, until then the plotter harness's installed
  packages by absolute path); `.edge-profile/` and `node_modules/` git-ignored.
- `fakeSerial.js`: a `navigator.serial` with ports made from the devices, USB IDs, unplug and replug, injected errors
  (each recoverable kind and `NetworkError`), written to run in `window` **and in a dedicated worker**
  (`WorkerNavigator.prototype.serial`); `lib.mjs` with `installFakeSerial(context)` that adds it by init script to the
  page and by `context.route` to the worker's chunk (the response holding the worker's marker string, architecture
  §5).
- `npm run check` (unit tests of the devices against fixed expected output under a virtual clock: the lab board's
  first 10 minutes byte for byte, the GPS checksums, the fire hose's sequence), a one-line summary table.

Done when: `npm run check` prints the table with every device PASS, and the fake serial opens, reads, writes, unplugs
and replugs a device in a plain Edge page **and in that page's dedicated worker**, run by the harness.

### S2 Engine: lines

- `lib/serial/decode.ts` (D3 marks), `lines.ts` (D15: auto line ends, partial lines, pause close, `\r` overwrite, a
  line's time from the chunk of its first byte), `ansi.ts` (SGR to style runs; clear codes as an optional separator,
  D32; other sequences counted and dropped), `store.ts` (chunked store with line and byte limits as settings, D31,
  the oldest kept line's time, D8 times, flags), `find.ts` (plain and regex find, filters, growing match lists,
  sliced with progress).
- Unit tests: every line-end mix and chunk boundary (a CRLF split across chunks, a UTF-8 character split across
  chunks, a line in 4 chunks within 3 ms as the Pico sends it), ANSI colours and resets, clear codes on and off,
  progress bars, 1 M lines in the store against the limits, find and filter against a brute-force scan.

Done when: the tests pass, the store meets B-MEM for 1 M lines in Node, and find meets B-FIND's 1 s in Node.

### S3 Engine: loggers and storage (split by the coordinator into S3a and S3b, 2026-12-09)

#### S3a Engine: loggers (done 2026-12-09, [notes-S3a.md](notes-S3a.md))

- `lib/serial/logger/rule.ts`, `capture.ts` (regex groups, the D8 device time, D26 values without a regex),
  `throttle.ts`, `gate.ts` (start and stop), `format.ts` (raw, text, CSV, JSON lines, D9 times, quoting, the D8
  clock pair at start and rotation), `rotate.ts` (D10 names; size, time, local midnight), `suggest.ts` (a rule
  proposed from a selected value, ux.md; comma, space or tab separated numbers and `name:value` pairs recognised,
  D26), `sink.ts` (the interface S3b's journal implements, an in-memory sink), `logger.ts` (the LoggerSet over S2's
  line batches and raw bytes, the per-batch time check).
- Unit tests under a virtual clock: the lab board's 24 h at 1 line/s through four loggers, every rule kind,
  throttling and on-change, each start and stop kind, rotation at size, time and midnight (and across both
  daylight-saving changes), CSV quoting and the formula guard, a stalling regex paused (and whether a per-batch time
  check is enough: D45); `suggest` on the lab board's and the Pico's lines and on Arduino plotter lines. Harness rows:
  one per part, the day's run and B-RATE-LOG's cost in Node.

Done when: the tests pass and the CSV of the temperature logger over the simulated day matches the device's own
record of what it sent, value for value and within 1 ms in time. **Met:** 86 421 lines, every temperature equal, the
worst time error 0 ms.

#### S3b Engine: storage

- `journal.ts` (OPFS sync handle implementing S3a's `LogSink`, written per batch, flushed at most every 100 ms),
  `copy.ts` (D7: a part file every 10 s, the join at stop and rotation with progress, "save what was kept"),
  `download.ts` (Firefox's path: a finished file as a download), `recover.ts` (the manifest, with each file's clock
  pair).
- Harness (engine): a journal written in Edge, the tab killed, the journal recovered intact to the last batch; the
  part copy and join in the real test folder `E:\repos\yotasage-serial\.local\serial-disk-test\` (git-ignored, picked
  by the Win32 messages of research-storage-view §1.2, emptied and removed after the check).

Done when: the recovery and real-folder checks pass (B-COPY).

### S4 Worker and ports (split by the coordinator into S4a and S4b, 2026-12-09)

#### S4a The port layer (done 2026-12-09, [notes-S4a.md](notes-S4a.md))

- `lib/serial/port.ts` (a `SerialLink` per port, in the worker or on the page: open with the `bufferSize` rule, DTR
  and RTS after open, signals polled 1 s with "not reported", recoverable errors counted with a new reader, loss to
  "waiting for the device", close by cancelling the reader first, the write queue with **send pacing** (D24, D51) and
  **commands on connect** (D25), **error and activity counters** (D29), the 1200-baud guard (D17)), `ports.ts`
  (`PortManager`: the port new to the context's set, reconnect by D16 (D52–D54), reopen on load (D27, D55)),
  `portRules.ts` and `pacing.ts` (the rules as pure functions), `profiles.ts` (D57), `usbNames.ts` (D58).
- Harness: one row per receive error and its counter, reconnect with one match, two matches and a lost grant,
  pacing against the device's receive times, commands on connect after a replug, reopen after a reload, two ports at
  once, close during a read, the 1200 guard (`node check.mjs --ports`).

Done when: those checks pass. **Done:** 25 rows PASS, pacing within 0.5 ms.

#### S4b The worker

- `lib/serial/worker/` (protocol, the worker, batching per frame, all timing of repeats and macros), `lib/serial/client.ts`
  (worker or page fallback, after `lib/plotter/worker/host.ts`): the port opened **in the worker** through S4a's
  `PortManager` (the page posts the IDs after `requestPort()`, architecture §1), each link's chunks into S2's lines and
  store and S3's loggers and journal, counters and states to the page per frame, values for the strip, the D45 worker
  watchdog.
- Harness (engine, through the fake serial in Edge's worker): B-RATE and B-RATE-LOG without the page's view (a
  counting sink), reconnect with loggers running.

Done when: those checks pass and B-RATE holds in the worker.

### S5a Page: shell, ports and terminal

Split by the coordinator on 2026-12-09 into **S5a1** (the route, the shell, the start screen with the example cards,
the terminal view, the status line, the words, `npm run ui` with areas `start` and `terminal`; done 2026-12-09,
[notes-S5a1.md](notes-S5a1.md)) and **S5a2** (the Ports panel and its Inspector section, the RX/TX lights, the
1200-baud confirmation, area `connect`, the screenshots at 390 px). The whole of S5a as planned:

`pages/serial-monitor/main.tsx`, `components/Serial/`: **the tool's own shell** (`SerialShell.tsx` and its layout hook
after `PlotterShell`/`useShellLayout`, `ToolbarMenu.tsx` imported; D13), the start screen, the Ports panel and its
Inspector section (settings, signals, error counts, "no XON/XOFF" note, the Firefox add-on note, **reopen on load**
option), **RX/TX activity lights** on each Ports row (D29), the **1200-baud confirmation** for vendor 0x2E8A (D17), the
terminal view by D14 (DOM rows, capped spacer, opaque row layer, every second frame while following fast) with
autoscroll, pause pill, freeze, timestamps, marks, gap lines, tabs per port, **font size** (Ctrl+= / Ctrl+−, D30), the
**scrollback limit** setting and the clear-code option (D31, D32), the status line with its waits;
`styles/Serial*.module.css`, EN words. Harness `npm run ui` (next build, `next start` on 3050) with areas `start`,
`connect`, `terminal`.

Done when: the lab board example streams in the terminal at 1440×900 in three themes, B-LATENCY and B-SCROLL pass,
the 1200-baud choice asks first on a fake 0x2E8A port, and screenshots at 1440, 1024 and 390 px are in the notes.

### S5b Page: sending and reading

The send bar (history, line ends, escapes, local echo, Ctrl+Enter), **send pacing** settings (D24), macros with F-keys,
repeat and the **"send on connect"** flag (D25), signals, "Type in terminal", find, filters, colour rules (with
`ColorSwatchPicker` and `CURATED_SWATCHES` moved out of the plotter's files to a shared place with a small CSS
module, the plotter importing them from there), bookmarks; their undo entries. Areas `send`, `find`, `rules`.

Done when: the command console example is driven from the harness through every send feature (pacing measured at the
device), and find and filter meet B-FIND on 1 M lines from the fire hose; the plotter's own harness area for colours
still passes.

### S5c Page: loggers and values

**The terminal's selection model over the store** (D14: drag, Shift+click, keyboard; Ctrl+C with or without times;
reaches lines not drawn), the Loggers panel, the logger editor with its live preview and CSV sample, "Log this value",
Record (with **"include the lines already shown"**, D28), the values strip and tile Inspector, the **"Values in these
lines"** offer (D26), keep awake (asked again when shown), the Web Lock and the leave warning (D11). Areas `loggers`,
`values`, `select`.

Done when: from a selected `31.25` on the lab board, two clicks start a temperature logger whose tile matches the
device's record; four loggers run on one port (browser only); a selection across 10 000 lines copies exactly those
lines; Arduino-style lines offer their values in one click.

### S5e Page: storage and logs (split from S5c in S0; runs before S5d)

The **folder picker** and permissions (D10: "Reconnect folder" after a browser restart, the system-folder refusal in
words, the part copy and join shown as waits), Logs (saved in the browser: save, download, delete), **Firefox's path**
(downloads at rotation and stop, the words of research-storage-view §1.4), recovery on load ("resumed" or "save what
was kept"), the session file (`.serial.json`), **save the terminal** (the whole store or the filtered view, D28).
Areas `logs`, `recover`, `folder` (the real test folder of S3, picked by Win32 messages).

Done when: a logger copies to the test folder and its joined file matches the journal byte for byte; a killed tab's
logs are offered back; after a browser restart in the same profile the page asks once and the copy resumes; Firefox
gets the finished file as a download; the session file round-trips.

### S5d Page: finish

Phone layout, Norwegian words, the home card and icon, the Open Graph image, `docs/serial-monitor/howto.md`, the
status note at the top of the page (what works, what is checked, what is not done yet), opening a saved log, the
browser-without-serial message, the storage manager entry (`serial.` keys) **and the size and clear action for the
logs kept in this browser** (OPFS and the folder handle, D19), **settings in a link** (D33), B-JS. Areas `phone`,
`nb`, `offline`, `link`.

Done when: `npm run verify` and `npm run ui` pass, B-JS ≤ 120 kB, and the page works at 390×844.

### S6 Checks

The whole harness, `npm run perf` (every budget, **B-RATE also at 4× CPU slow-down** by CDP), a soak run (B-SOAK),
**the background check** (Edge launched by path with `--remote-debugging-port` and driven only over the browser-level
CDP socket, not by Playwright's launch, because Playwright keeps pages visible: research-platform §5): an hour
minimised with a logger on a simulated source and one on the Pico, no line lost, stamps late at most a few seconds;
the real Pico 2 by [test-files.md](test-files.md) through the **dedicated Edge profile** where the owner clicks
Connect once (skipped with a note when absent); the disk test folder of S3; a review of the page against ux.md and
design.md; fixes to a small fix agent. Writes "State at the end of phase 1" in plan.md and asks the owner to try it,
including unplug and replug by hand (D16's events were not measured on a replug).

Done when: every budget is PASS or has a reason and a backlog item, and the hardware rows pass on the Pico 2.

## Phase 2 (planned in detail after the owner's test of phase 1)

- **T1 Live plot:** a dock under the terminal plotting captured values over time with the plotter's engine (zoom,
  pan, cursors, the plotter's rules), one trace per capture (including D26's values), a rolling window or everything
  kept.
- **T2 Automation:** triggers (a rule that beeps, notifies, sends a reply, starts or stops a logger, adds a
  bookmark; a logger started by a trigger may include the N lines before it, from the store), send a file (paced by
  bytes, lines or delay with D24's settings, with progress), scripts (send, wait for a pattern with a timeout, loop,
  variables, signals and delays) with a run log. All timing in the worker.
- **T3 Terminal mode:** a VT100 tab with xterm.js (already on the site, `lib/python/xtermLoader.ts`), for menus and
  full-screen device programs.
- **T4 Handoffs** (after `inl-dnl` is in `main`): Send to plotter, which first **adds a receiver to the plotter**
  (`listen…Handoff` as FFT's `listenFftHandoff`, through `lib/waveforms/handoff.ts`); Send to INL & DNL (time → code,
  auxiliary log).
- **T5 More devices:** Python devices (D22) with "Make your own" from each example, on the Python playground's worker
  **with JSPI or the async device API** (this route is not cross-origin isolated, so no `SharedArrayBuffer` stdin,
  D5); replay of a saved log as a device.

## Later (bonus, R12, not scheduled)

Hex and mixed view, hex send, binary framing (COBS, SLIP, length-prefixed), CRCs and file transfer protocols
(XMODEM and the like), decoders (NMEA fields, Modbus); **software flow control (XON/XOFF)**: Web Serial has none, the
page could hold its own sending on a received XOFF; Bluetooth serial ports and WebSocket sources; spy and echo ports;
sliders and knobs that send commands; Python stream transforms (after T5); Android (WebUSB polyfill, or Web Serial on
Android 17). The survey's "later" rows ([research-survey.md](research-survey.md)) are the full list. Not in
docs/BACKLOG.md until this branch is merged (its BL ids would collide with another branch).
