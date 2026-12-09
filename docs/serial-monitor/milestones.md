# Serial monitor: milestones

Every step: one agent (or a research/code/check split), one commit on `serial-monitor`, a `notes-<step>.md`, the
module map (`modules.md`, started in S1) updated, the plan's status row set, `npm run verify` and the tool's harness
passing. "Done when" is the bar; do not chase more than it asks. Engine steps (S1–S4) are checked by unit tests and
the harness's engine checks alone: no dev server, no screenshots.

## Phase 1

### S0 Research

Scope: no site code. Runs `npm install` in the worktree. Writes `research.md` (split before 40 kB), updates
[architecture.md](architecture.md) and [decisions.md](decisions.md) (every **Proposed** item gets a Chosen answer with
its reason), completes [test-files.md](test-files.md) if needed.

- **Web Serial in Edge, Chrome and Firefox 151+** (spec, MDN, Chrome's article; small probe pages in the scratchpad,
  run against the fake device and, read-only, the Pico 2): `open()` options and their limits (baud rates, data bits,
  `bufferSize`), DTR/RTS at open, `setSignals`/`getSignals` on a USB CDC device, read chunk sizes and timing, the
  error kinds and how reading resumes, `connect`/`disconnect` events (page and worker), `getInfo()`, what identifies a
  port after replug, reading from a dedicated worker (how the page hands the port over), the 1200-baud touch (read
  the Pico SDK source or docs, do not try it).
- **Throughput:** can a page read 1 MB/s from a USB CDC port (the Pico 2's limit is the firmware's; measure with the
  fake device's streams in the browser, and what the USB path adds is General knowledge unless measurable).
- **Timestamps (D8):** resolution of `performance.now()` in page and worker (cross-origin isolation is not on for this
  route: say what that means), spread of chunk arrival against the device's 1 s line (the Pico, 2 min).
- **Durability (D7):** OPFS `FileSystemSyncAccessHandle` in a worker (flush cost per batch; what survives killing
  the renderer process); the disk copy methods of architecture §3 measured at 1, 10 and 100 MB; persistent folder
  permissions in Edge, Chrome and Firefox (does Firefox 151 have `showDirectoryPicker`? If not: what the page offers
  there: downloads at rotation, and saying so).
- **Long runs (D11):** does reading continue in a hidden or minimised tab for an hour (timer throttling, tab freezing,
  Memory Saver; whether an open serial port exempts the tab); Screen Wake Lock behaviour; `beforeunload`.
- **The terminal renderer (D14):** a canvas and a DOM-rows prototype in the scratchpad at 15 000 lines/s with ANSI
  styles; frames, memory, text selection and copy, accessibility (screen readers): recommend one.
- **Survey of other monitors** (CoolTerm, Tera Term, PuTTY, RealTerm, Docklight, HTerm, YAT, Serial Studio, the
  Arduino IDE 2 monitor and plotter, PlatformIO's monitor, minicom/picocom, VS Code's Serial Monitor, the web's
  serialterminal.com and Google's serial terminal; their docs, not installs): a feature table with where each lands
  (phase 1, phase 2, later, no), and anything the plan missed. Web lookups may run on a Haiku sub-agent.
- **Code to reuse** (module maps, not code): the studio shell and tokens, `ColorSwatchPicker`, the key map and
  command palette, waits, `toolPrefs`, `storageManager`, `toolCatalog`, `ToolIcon`, OG images, the worker client
  pattern, the Notepad's file saving, `lib/python/xtermLoader.ts` and the Python worker client (for T3, T5).
- **Harness approach:** the fake `navigator.serial` added by Playwright's init script in Edge; how a real-port check
  gets past the chooser (a Chromium policy such as `SerialAllowUsbDevicesForUrls` in a test profile, a CDP prompt
  handler, or the owner clicking once), without installing anything (ask first, CLAUDE.md).
- Ports 3050 and 3051 free.

Done when: every Proposed decision has a Chosen answer with a measurement or a source, research.md lists the
features table, and the plan's later steps need no change or are changed in this step.

### S1 Devices and the harness

- `lib/serial/devices/contract.ts` (D5), `clock.ts` (real and virtual clocks), `run.ts` (drives a device as a byte
  stream with signals), the seven devices of [examples.md](examples.md), a seeded random source.
- `scripts/harness/serial/` with its own `package.json`: `fakeSerial.js` (a `navigator.serial` with ports made from
  the devices, USB IDs, unplug and replug, injected errors), `npm run check` (unit tests of the devices against
  fixed expected output under a virtual clock: the lab board's first 10 minutes byte for byte, the GPS checksums, the
  fire hose's sequence), a one-line summary table.

Done when: `npm run check` prints the table with every device PASS, and the fake serial opens, reads, writes, unplugs
and replugs a device in a plain Edge page run by the harness.

### S2 Engine: lines

- `lib/serial/decode.ts` (D3 marks), `lines.ts` (D15: auto line ends, partial lines, pause close, `\r` overwrite),
  `ansi.ts` (SGR to style runs; other sequences counted and dropped), `store.ts` (chunked store with limits, D8
  times, flags), `find.ts` (plain and regex find, filters, growing match lists, sliced with progress).
- Unit tests: every line-end mix and chunk boundary (a CRLF split across chunks, a UTF-8 character split across
  chunks), ANSI colours and resets, progress bars, 1 M lines in the store against the limits, find and filter
  against a brute-force scan.

Done when: the tests pass, the store meets B-MEM for 1 M lines in Node, and find meets B-FIND's 1 s in Node.

### S3 Engine: loggers and storage

- `lib/serial/logger/rule.ts`, `capture.ts`, `throttle.ts`, `gate.ts` (start and stop), `format.ts` (raw, text, CSV,
  JSON lines, D9 times, quoting), `rotate.ts` (D10 names), `journal.ts` (OPFS, by S0's method), `copy.ts` (the disk
  copy by S0's method), `recover.ts` (the manifest), `suggest.ts` (a rule proposed from a selected value, ux.md).
- Unit tests under a virtual clock: the lab board's 24 h at 1 line/s through four loggers in milliseconds, every
  rule kind, throttling and on-change, each start and stop kind, rotation at size, time and midnight (and across a
  daylight-saving change), CSV quoting, a stalling regex paused; `suggest` on the lab board's and the Pico's lines.
- Harness (engine): a journal written in Edge, the tab killed, the journal recovered intact to the last batch.

Done when: the tests pass, the recovery check passes, and the CSV of the temperature logger over the simulated day
matches the device's own record of what it sent, value for value and within 1 ms in time.

### S4 Worker and ports

- `lib/serial/worker/` (protocol, the worker, batching per frame), `lib/serial/client.ts` (worker or page fallback),
  `lib/serial/port.ts` (open, settings, signals, error recovery, write queue, reconnect by S0's matching, the 1200-baud
  guard), `profiles.ts`, `usbNames.ts` (device names by USB IDs), values for the strip.
- Harness (engine, through the fake serial in Edge): B-RATE and B-RATE-LOG without the page's view (a counting
  sink), reconnect with loggers running, every error kind, two ports at once.

Done when: those checks pass and B-RATE holds in the worker.

### S5a Page: shell, ports and terminal

`pages/serial-monitor/main.tsx`, `components/Serial/` (the shell of design.md, the start screen, the Ports panel and
its Inspector section, the terminal view by S0's renderer with autoscroll, pause pill, freeze, timestamps, marks,
gap lines, tabs per port), `styles/Serial*.module.css`, EN words. Harness `npm run ui` (next build, `next start` on
3050) with areas `start`, `connect`, `terminal`.

Done when: the lab board example streams in the terminal at 1440×900 in three themes, B-LATENCY and B-SCROLL pass,
and screenshots at 1440, 1024 and 390 px are in the notes.

### S5b Page: sending and reading

The send bar (history, line ends, escapes, local echo, Ctrl+Enter), macros with F-keys and repeat, signals, "Type in
terminal", find, filters, colour rules, bookmarks; their undo entries. Areas `send`, `find`, `rules`.

Done when: the command console example is driven from the harness through every send feature, and find and filter
meet B-FIND on 1 M lines from the fire hose.

### S5c Page: loggers and values

The Loggers panel, the logger editor with its live preview and CSV sample, "Log this value", Record, the values
strip and tile Inspector, the folder picker and permissions, Logs (saved in the browser: save, download, delete),
recovery on load, keep awake and the leave warning, the session file. Areas `loggers`, `values`, `recover`.

Done when: from a selected `31.25` on the lab board, two clicks start a temperature logger whose CSV and tile match
the device's record; four loggers run on one port; a killed tab's logs are offered back.

### S5d Page: finish

Phone layout, Norwegian words, the home card and icon, the Open Graph image, `docs/serial-monitor/howto.md`, the
status note at the top of the page (what works, what is checked, what is not done yet), opening a saved log, the
browser-without-serial message, the storage manager entry, B-JS. Areas `phone`, `nb`, `offline`.

Done when: `npm run verify` and `npm run ui` pass, B-JS ≤ 120 kB, and the page works at 390×844.

### S6 Checks

The whole harness, `npm run perf` (every budget), a soak run (B-SOAK), the real Pico 2 by [test-files.md](test-files.md)
(skipped with a note when absent), a review of the page against ux.md and design.md; fixes to a small fix agent.
Writes "State at the end of phase 1" in plan.md and asks the owner to try it, including unplug and replug by hand.

Done when: every budget is PASS or has a reason and a backlog item, and the hardware rows pass on the Pico 2.

## Phase 2 (planned in detail after the owner's test of phase 1)

- **T1 Live plot:** a dock under the terminal plotting captured values over time with the plotter's engine (zoom,
  pan, cursors, the plotter's rules), one trace per capture, a rolling window or everything kept.
- **T2 Automation:** triggers (a rule that beeps, notifies, sends a reply, starts or stops a logger, adds a
  bookmark), send a file (paced by bytes, lines or delay, with progress), scripts (send, wait for a pattern with a
  timeout, loop, variables) with a run log.
- **T3 Terminal mode:** a VT100 tab with xterm.js (already on the site), for menus and full-screen device programs.
- **T4 Handoffs** (after `inl-dnl` is in `main`): Send to plotter; Send to INL & DNL (time → code, auxiliary log).
- **T5 More devices:** Python devices (D22) with "Make your own" from each example; replay of a saved log as a device.
