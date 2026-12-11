# Serial monitor: survey of other serial monitors (S0c)

Written 2026-12-09 by the S0c research agent, from each tool's own docs (no installs). Every fact in the table is
**Web**: read on the pages listed under "Sources" on 2026-12-09. A tool missing from a row means its pages read do
not mention the feature, not that it lacks it. Coverage is uneven: Docklight's manual topic pages are served by a
script or return 404 (only its overview and home page could be read), Microsoft's VS Code Serial Monitor publishes no
feature list (its GitHub repo was archived on 2025-08-04 and holds only the API), the Arduino IDE 2 monitor page says
little, and serialterminal.com is a single page.

**Abbreviations:** CT CoolTerm 2.4 · TT Tera Term 5 · PU PuTTY · RT RealTerm · DL Docklight · HT HTerm 0.8.9 ·
YAT YAT 2.7 · SS Serial Studio · AR Arduino IDE 2 monitor and plotter · PIO PlatformIO device monitor · MC minicom ·
PC picocom · VSC VS Code Serial Monitor · STC serialterminal.com · GCL Google's serial-terminal (Web Serial PWA).

**Lands in:** a phase 1 step (S1–S6), a phase 2 step (T1–T5), **later** (the bonus list of R12 or the backlog), or
**no** (with the reason). "Platform" means Web Serial cannot do it (General knowledge of the Web Serial spec:
`dataBits` 7 or 8, `stopBits` 1 or 2, `parity` none/even/odd, `flowControl` none/hardware; S0a's research-platform.md
is the measured word on this).

## (a) Feature table

### Connection and port settings

| Feature | Have it | Lands in |
|---|---|---|
| Baud presets and any custom rate | CT, TT ("any number"), PU, RT, HT, PIO, MC, PC, GCL (Custom), VSC (`customBaudRates`), STC (preset list only) | S4 (settings), S5a (Inspector) |
| Data bits 7/8, parity none/even/odd, stop bits 1/2 | CT, TT, PU, RT, HT, PIO, MC, PC (5–8 bits), GCL | S4 |
| Mark/space parity, 1.5 stop bits, 5–6 data bits | TT, PU, PIO, PC | no: platform |
| Hardware flow control (RTS/CTS) | CT, TT, PU, RT, HT, PIO, PC, GCL | S4 |
| Software flow control (XON/XOFF), DSR/DTR flow | CT, TT, PU, PIO, PC | later: platform has none; the page could hold sending on XOFF itself (backlog) |
| DTR/RTS at open and as toggles | CT, TT (Disable/Enable/Handshake/Toggle), RT, HT, PIO (`--rts --dtr`, Ctrl+T R/D), PC (toggle, DTR pulse 1 s) | S4, S5b (signal buttons) |
| Send break | CT, PU, PIO (Ctrl+T B), MC, PC, GCL | S4, S5b |
| CTS/DSR/DCD/RI status lights | TT, HT, YAT (flow-control debugging) | S4, S5b |
| Line error counters (framing, parity, overrun) | HT | S4 (counted per port), S5a (port Inspector): see (b) |
| Auto-reconnect after the port goes away | CT (delay 0–10 000 ms), PIO (on by default, `--no-reconnect`) | S4 (D16) |
| Connect automatically on open | CT (auto-connect), GCL ("Automatically connect") | S4, S5a: see (b) |
| Port list rescan, notification on port add/remove | CT | S4 (`connect`/`disconnect` events), S5a |
| Change settings while connected | PU, PIO (Ctrl+T p/b/7/8…), MC (Ctrl+A P), PC (Ctrl+A C-b, C-u/C-d) | S4, S5a |
| Several ports at once | CT (windows), YAT (workspace of terminals), AR (one per sketch window), SS Pro | S4 (two ports), S5a (tabs, All, split) |
| TCP/UDP/socket, named pipe, Bluetooth, USB HID sources | CT, TT, RT, DL, YAT, SS, PIO (`rfc2217://`, `socket://`), MC (unix socket) | no for TCP/UDP/pipes (a page cannot open them); later for Bluetooth serial and WebSocket |
| Spy/monitor two lines, echo port, forward data between ports | RT (Spy, Echo port), CT (data forwarding) | later |

### Display

| Feature | Have it | Lands in |
|---|---|---|
| Plain text view with ANSI colours | CT (limited, alpha), PU, RT, YAT (set of ANSI escapes), PIO (host terminal), MC | S2 (`ansi.ts`), S5a |
| Full VT100/xterm emulation | TT (VT100/VT200/300, TEK4010), PU, RT, MC | T3 |
| Hex, decimal, binary views; mixed ASCII+hex | CT, RT (8/16/32-bit, float, endianness), HT (ASCII/hex/dec/bin), YAT, PIO (`hexlify`), MC (`-H`) | later (R12, D3); phase 1 shows marks for control bytes |
| Visible control characters | YAT (CR, LF, BS, BEL), PC (`--imap spchex, crhex, lfhex, 8bithex`), PIO (`printable`) | S2 (D3 marks) |
| Line-end handling and mapping (CR, LF, CRLF; add CR/LF) | CT, PU (implicit CR/LF), RT (LFNL, CRLF), MC (Ctrl+A A, Ctrl+A U), PC (`crlf igncr lfcrlf…`), GCL ("Convert EOL") | S2 (D15 auto, chip) |
| Wrap long lines | CT, PU, MC (`-w`, Ctrl+A W) | S5a (toolbar Wrap) |
| Scrollback limit as a setting | CT (receive buffer size), PU (2000 lines), MC (history buffer) | S2 (store limits), S5a: make it visible (see (b)) |
| Scrollback search | MC (s/S, N next), YAT (find incl. regex) | S2, S5b |
| Filter or suppress lines by pattern | YAT | S2, S5b |
| Keyword colouring | CT (keyword formatting), YAT (themes) | S5b (colour rules) |
| Font, size, colours, themes | CT, PU, RT, YAT | S5a (themes); font size: see (b) |
| Clear screen; honour FF and `ESC[2J` | CT (both), PU (Clear Scrollback, Reset Terminal), MC (Ctrl+A C), GCL, STC | S5a (Clear); the codes: see (b) |
| Autoscroll toggle | AR (webapp's `autoscroll`) | S5a (pause pill, Freeze) |
| Encodings (UTF-8, Latin-1, DBCS) | TT (UTF-8, UTF-16 logs), YAT (SBCS/DBCS/MBCS), PIO (`--encoding`), MC (charset tables) | S2 (UTF-8, ASCII, Latin-1) |
| RX/TX activity lights, byte counters | CT (RX/TX LEDs), HT (error counters) | S5a (bytes/s in the Ports panel); activity blink: see (b) |
| Full screen, mini window | PU, RT (MiniTerminal) | S5a (the shell's fullscreen) |

### Timestamps

| Feature | Have it | Lands in |
|---|---|---|
| Per-line time with ms | CT (date/time, time+ms), RT (on newline or sync match), PIO (`time` filter, ms), MC (`timestamp=simple`), HT 1.0 (per byte) | S2 (D8), S5a |
| Delta / elapsed since connect or since the previous line | TT (elapsed since log start or connection), MC (`delta`, `persecond`, `extended`) | S5a (D9 terminal choices) |
| Formats: local, UTC, Unix, Matlab, SQL, custom | TT (local, UTC), RT (Unix, Matlab, custom), CT (SQL or locale) | S3 (D9 per logger) |
| Device time from the line | none of them | S3 (D8, named group): a lead over every tool surveyed |

### Sending

| Feature | Have it | Lands in |
|---|---|---|
| Send bar with chosen line end | CT (Line Mode), YAT, RT, AR, STC ("send with \r / \n"), PIO (`--eol`), GCL ("Flush on enter") | S5b |
| History | CT, YAT | S5b (per port, Ctrl+R) |
| Escapes and hex in the text (`\r\n`, `\xHH`, `0x4F`, `\h(4F 4B)`) | CT, RT (python-style), YAT (C-style, `\!(Delay(100))`…), PC (Ctrl+A C-w hex bytes) | S5b (`\r \n \t \\ \xHH`); YAT's inline commands: later |
| Key-by-key typing into the terminal | PU, TT, MC, PC, PIO, STC ("Send Char") | S5b ("Type in terminal") |
| Local echo | PU (auto or forced), PIO (Ctrl+T E), MC (Ctrl+A E), PC (`--echo`), GCL, STC | S5b |
| Character, line and packet delays when sending | CT (up to 10 s), TT (per char or line), RT (char, line, after send), YAT (`Delay`, `LineDelay`, `LineInterval`) | see (b): S5b |
| Send a file (text or raw), paced, with progress | CT, TT (bulk or sequential, delays, pause), RT, HT, YAT, MC (Ctrl+A S, paste file Ctrl+A Y), PIO (Ctrl+T Ctrl+U) | T2 |
| XMODEM/YMODEM/ZMODEM/Kermit transfers | CT, TT, MC, PC (external sz/rz), SS Pro | later (binary) |
| Wait for remote echo before the next character | CT | T2 (scripts) |
| Append a CRC (≈50 kinds incl. Modbus) | YAT, RT | later (binary framing) |
| Multi-line send, drag and drop text | CT (drag and drop), YAT (multi-line) | S5b (paste into the send bar keeps lines; see (b)) |

### Macros and buttons

| Feature | Have it | Lands in |
|---|---|---|
| Named buttons / predefined commands | YAT (unlimited, pages, import/export), DL (send sequences), SS Pro (buttons, sliders, knobs) | S5b |
| F-key macros | MC (F1–F12, ^~ 1 s delay), YAT (hotkeys) | S5b (F1–F12) |
| Repeat a macro every N ms | CT (`<repeat>`), HT ("Send / repeat"), YAT (`LineRepeat`), RT (repeat) | S5b |
| Signals and delays inside a macro (`dtr=1; wait=500`) | CT (`<delay> <dtr> <rts> <break>`), HT | later (T2's scripts cover it) |
| A macro run on connect / init string | CT (auto-run on open), PC (`--initstring`), MC (modem init) | see (b): S5b |
| Sliders, knobs, toggles that send formatted commands | SS Pro (JavaScript templates) | later |

### Logging

| Feature | Have it | Lands in |
|---|---|---|
| Capture to a file, pause/resume/stop | CT, TT, PU, RT, HT, DL, YAT, PIO (`log2file`), MC (Ctrl+A L), PC (`--logfile`) | S3, S5c |
| Raw, text, hex, binary capture formats | CT (Raw, Hex, Plain), TT (text, binary, UTF-8/16), RT (hex), DL (text, HTML with in/out styled) | S3 (raw, text, CSV, JSON lines); hex: later; HTML: no (CSV and text serve) |
| Timestamps in the log | CT, TT, RT | S3 (D9) |
| Append or overwrite; automatic names | CT, TT, PU (`&Y &M &D &T` names, ask/overwrite/append), RT | S3 (D10 names; new file per start) |
| Include the screen buffer already shown | TT ("Include screen buffer") | see (b): S5c |
| Comment into the log | TT ("Comment to Log") | S5b (bookmarks with notes go into text logs) |
| Stop after N bytes or seconds | RT | S3 (start and stop gates) |
| Rotation / restart, post-process at close | RT (capture restart, batch on close) | S3 (size, time, midnight) |
| Several logs of one port with their own rules | none (one capture per window everywhere) | S3, S5c: the plan's lead (R3) |
| Download what is on screen | GCL ("Download output"), PU (Copy All to Clipboard) | see (b): S5c |
| Snapshot of the traffic around a detected error | DL | T2 (a trigger that starts a logger; a "with N lines before" option, see (b)) |
| Logs to SQLite, MDF4, InfluxDB, PDF reports | SS Pro | no (CSV and JSON lines open everywhere) |

### Capture and values

| Feature | Have it | Lands in |
|---|---|---|
| Numbers found in lines without a rule (CSV, space, tab, `name:value`) | CT (chart reads numbers even with units), SS (Quick Plot: comma, semicolon, tab, space, `name:value`), AR plotter (comma/tab/space, `label:` prefix) | see (b): S3 + S5c |
| Values by a parser (project file, JS or Lua frame parser) | SS (MAVLink, NMEA, UBX, JSON, COBS, SLIP templates) | S3 (regex groups); parser scripts: later |
| Dashboards of gauges, LEDs, maps, data grids | SS | S5c (tiles); more widget kinds: later |
| Copy captured data as TSV/CSV | CT (chart data as TSV), SS (CSV export) | S5c (CSV logs, copy) |

### Automation and scripting

| Feature | Have it | Lands in |
|---|---|---|
| Script language | TT (TTL), DL (VBScript-based), MC (runscript, sh, expect), CT (Python remote socket, AppleScript), RT (ActiveX, command line), SS (JS/Lua parsers), PIO (Python filters `filter_*.py` with `rx()`/`tx()`) | T2 (send, wait for, loop, variables); Python transforms: later (after T5) |
| Remote control from other programs (socket, HTTP, API, MCP, DLL) | CT (TCP 51413, HTTP 8080), DL (DLL API), SS (TCP 7777, gRPC, MCP), RT (COM) | no: no server, nothing leaves the page |
| Headless / command line | YAT, RT, PU (`-serial -sercfg`), PIO, MC, PC, HT (`hterm my.cfg`) | no; the nearest is settings in a link (see (b)) |
| Stream transforms (exception decoder, strip control codes) | PIO (`esp32_exception_decoder`, `nocontrol`, `default`) | later (exception decoding needs the firmware's ELF) |

### Triggers

| Feature | Have it | Lands in |
|---|---|---|
| Auto-answer to a received sequence (device simulator) | DL (receive sequences), YAT (trigger a response), RT (OnDataTrigger) | T2 |
| Action on a pattern (snapshot, stop, alert) | DL (snapshot), RT (WaitForDataTrigger), YAT | T2 |
| Sound or notice on new data, port added or removed | CT | T2 |

### Binary and hex

| Feature | Have it | Lands in |
|---|---|---|
| Hex send, hex view | CT, RT, HT, YAT, PIO, MC, PC | later (R12, D3) |
| Frame sync by pattern or length, masks | RT (AND/XOR masks), SS (COBS, SLIP) | later |
| Modbus, CAN, MQTT and other protocols | SS Pro, YAT (Modbus CRC) | later (decoders) / no (needs a network) |

### Plotting

| Feature | Have it | Lands in |
|---|---|---|
| Live plot of numbers from lines | CT (chart mode, X by sequence, column or time), AR plotter (labels, legend tick boxes, interpolate), SS (plots, FFT, multi-channel) | T1 |
| Legend that hides series | AR | T1 |
| FFT, waterfall, 3D | SS (FFT free; waterfall, 3D Pro) | T4 (Send to plotter, then its Send to FFT) |

### Profiles and sessions

| Feature | Have it | Lands in |
|---|---|---|
| Saved settings / sessions | CT (`.cooltermsettings`, default settings), TT (ini files), PU (saved sessions, Default Settings), HT (`.cfg`), MC (`minirc.NAME`), SS (project file), YAT (workspace) | S4 (profiles), S5c (session file) |
| Restore the previous session on start | CT | S5c (kept settings, recovery); reopening ports: see (b) |
| Settings carried in a link / URL | AR plotter webapp (query parameters) | see (b): S5d |

### Other

| Feature | Have it | Lands in |
|---|---|---|
| Event log (connect, errors) | PU | S5a (gap lines, status line) |
| Works offline, no analytics | GCL (PWA, cached offline, no analytics) | S5d (the site's static pages; "offline" area) |
| Keyboard only | YAT (fully keyboard operable), PIO, MC, PC | S5a–S5d (plotter ux.md keys, `?` map) |
| 1200-baud reset / reboot actions | (Pico SDK, D17) | S4 |

## (b) What the plan missed

Features that several good monitors have and the plan does not name, each with a proposed home. None needs a new
dependency.

1. **Send pacing** (CT, TT, RT, YAT): a per-profile character delay and line delay for the send bar and macros, for
   devices without flow control that drop bytes. **S5b** (the send queue of S4 honours it; T2's file send reuses it).
2. **Commands on connect** (CT auto-run macro, PC `--initstring`, MC init string): a macro flagged "send on connect",
   also after a reconnect. **S5b** (flag), run by **S4** after open.
3. **Values without a regex** (SS Quick Plot, AR plotter, CT chart): lines of comma/space/tab separated numbers or
   `name:value` pairs (the Arduino plotter format) are offered as captures with one click, named by their labels.
   **S3** (`suggest.ts` detects the formats) and **S5c** (a "Values in these lines" offer); **T1** plots them. Many
   Arduino sketches print exactly this.
4. **Connect on open** (CT, GCL): a profile option to reopen, after a reload, the ports this browser already allows
   (`getPorts()`), so a crashed or reloaded tab comes back connected and its loggers resume. **S4**, **S5a**.
5. **Save the terminal** (GCL "Download output", TT "Include screen buffer", PU "Copy All"): save the whole store, or
   the filtered view, as text with timestamps; and Record's option "include the lines already shown". **S5c**.
6. **Line errors and activity** (HT counters, CT RX/TX LEDs): framing, parity, overrun and break-received counts per
   port in its Inspector, and RX/TX activity blinks on the Ports row. **S4** counts, **S5a** shows.
7. **Terminal font size** (CT, PU, RT): Ctrl+= / Ctrl+− and a size setting in the View menu, kept. **S5a**.
8. **Scrollback limit as a visible setting** (CT, PU, MC): the store's line and byte limits shown and editable, with
   the oldest-line time on the status line when lines were dropped. **S2** (limits), **S5a** (setting).
9. **Clear codes** (CT: FF and `ESC[2J`): an option to show them as a "screen cleared" separator (never deleting the
   store), so a device that redraws its status page stays readable. **S2** (`ansi.ts`), off by default.
10. **Settings in a link** (AR plotter's query parameters): a link that opens an example or a profile and logger set
    (no data). **S5d**, with D22's rule that anything from a link is shown before it runs.
11. **Software flow control (XON/XOFF)**: Web Serial has none (General knowledge, S0a checks); the page can hold its
    own sending on a received XOFF. **Later** (backlog), with a note in the port Inspector until then.
12. **Snapshot around an event** (DL): a logger started by a trigger may include the N lines before it (from the
    store). **T2**.

## (c) What the best ones do well, and what this tool should match

CoolTerm is the closest to the plan in spirit: every connection setting in one place, reconnect with a delay, line
and character pacing, macros with signals, and a chart that finds numbers in lines without asking for a format;
this tool should match its "it just works on a flaky USB port" behaviour. Serial Studio shows the value of going from
raw text to a dashboard in one step (Quick Plot): the plan's "Log this value" should feel as immediate, and the
Arduino `name:value` format should need no regex at all. Docklight and YAT show that predefined commands deserve
care (named, ordered, imported, exported, with delays and repeat) and that auto-answers turn a monitor into a device
simulator. PlatformIO, minicom and picocom win on keyboard speed: every port setting is one chord away while
connected, which the command palette and the `?` key map should equal. Tera Term's timestamp choices (local, UTC,
since start, since connect) and its "comment to log" are small touches that make logs readable later. Google's
serial-terminal is the baseline the browser offers: connect, settings, local echo, download output, auto-connect,
offline. None of the surveyed tools runs several independent loggers on one port, captures a device time, or
survives a crashed window with its log intact: those are this tool's reasons to exist and should be visible in the
first minute.

## Sources (read 2026-12-09)

- CoolTerm: https://freeware.the-meiers.org/ , https://freeware.the-meiers.org/CoolTermHelp/ ,
  https://freeware.the-meiers.org/CoolTerm_ReadMe.txt.html
- Tera Term: https://teratermproject.github.io/manual/5/en/ and its pages `menu/setup-additional-serialport.html`,
  `menu/file-log.html`, `menu/file.html`, `menu/file-sendfile.html`, `macro/index.html`
- PuTTY: https://the.earth.li/~sgtatham/putty/latest/htmldoc/Chapter3.html , `Chapter4.html`
- RealTerm: https://realterm.sourceforge.io/
- Docklight: https://docklight.de/ , https://docklight.de/manual/docklightoverview.html ,
  `manual/docklightscripting-overview.html` (feature topic pages returned 404)
- HTerm: https://www.der-hammer.info/pages/terminal.html
- YAT: https://sourceforge.net/projects/y-a-terminal/
- Serial Studio: https://github.com/Serial-Studio/Serial-Studio (README)
- Arduino IDE 2: docs-content sources `ide-v2-serial-monitor.md` and `ide-v2-serial-plotter.md` on
  https://github.com/arduino/docs-content (the docs.arduino.cc pages render client-side and came back empty), and
  https://github.com/arduino/arduino-serial-plotter-webapp (README)
- PlatformIO: https://docs.platformio.org/en/latest/core/userguide/device/cmd_monitor.html
- minicom: https://man7.org/linux/man-pages/man1/minicom.1.html
- picocom: https://github.com/npat-efault/picocom/blob/master/picocom.1.md
- VS Code Serial Monitor: https://marketplace.visualstudio.com/items?itemName=ms-vscode.vscode-serial-monitor ,
  https://github.com/microsoft/vscode-serial-monitor
- serialterminal.com: https://www.serialterminal.com/
- Google serial-terminal: https://github.com/GoogleChromeLabs/serial-terminal ,
  https://googlechromelabs.github.io/serial-terminal/
