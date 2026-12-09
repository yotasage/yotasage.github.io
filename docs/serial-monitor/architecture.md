# Serial monitor: architecture

A target, not a record: S0 checks every item marked **S0** and changes this file where the browsers disagree.

## 1. Overview

```
PAGE (main thread)                                     WORKER (lib/serial/worker/)
+---------------------------------------------+        +------------------------------------------+
| components/Serial/: shell, ports, terminal  |  msgs  | sources: real ports (Web Serial),        |
| view, send bar, loggers, values strip       |<------>|   simulated devices (lib/serial/devices) |
|                                             |        | per source: decoder -> line splitter ->  |
| requestPort() (window only), folder picker, |        |   ANSI/\r -> line store (typed arrays)   |
| wake lock, leave warning                    |        | loggers: rule -> captures -> format ->   |
| lib/serial/client.ts (worker client, and    |        |   journal (OPFS) -> disk copy            |
| the same core on the page as a fallback)    |        | values for the strip, counters, waits    |
+---------------------------------------------+        +------------------------------------------+
```

- `requestPort()` exists on the page only; `getPorts()` and reading work in a dedicated worker (Web, MDN and the
  Web Serial IDL). The page asks for the port, the worker finds it again through `getPorts()` and reads it. **S0**:
  how the page names the port to the worker (index in `getPorts()` and `getInfo()`), and whether Firefox 151 behaves
  the same (a Firefox bug, now closed, said `connect`/`disconnect` did not fire in workers).
- Where no worker can read ports, the same core runs on the page (`lib/serial/client.ts` chooses), as the QR code
  reader does.
- The page receives **batches**, not lines: at most one message per animation frame per source, with the new lines'
  range in the store, counters and changed values. The page never holds a second copy of the text.

## 2. From bytes to lines (S2)

Per source, in order:

1. **Chunks** arrive with a time (D8): `t = performance.timeOrigin + performance.now()` when the read resolved.
2. **Decoder:** `TextDecoder` with `stream: true` (UTF-8, Latin-1; ASCII is Latin-1 with bytes over 0x7F marked).
   Bytes that are not valid text become marks (D3), never U+FFFD alone.
3. **Line splitter:** line ends by D15 (auto LF / CRLF / CR, a pause closes a partial line). Each line keeps the time
   of its first byte and of its end, its source, direction (received, sent, note) and flags (partial, gap after a
   reconnect, error such as a framing error).
4. **Terminal interpretation:** ANSI SGR (colours, bold, underline, inverse; 16, 256 and 24-bit colours) becomes
   style runs; `\r` overwrite, backspace, tab, erase-in-line act on the current line; other escape sequences are
   dropped from the text and counted (the raw logger keeps them). Nothing in a line ever becomes HTML.
5. **Line store:** text in large chunked `Uint16Array` or UTF-8 `Uint8Array` blocks (S2 picks by measurement) with
   per-line offsets, times (`Float64Array`), flags and style runs; a limit by lines or bytes (default 1 M lines or
   256 MB, whichever first; older lines leave the view, never the loggers). Search and filter scan the store in slices
   with progress, and keep their matches as line-number lists that grow as lines come in.

## 3. Loggers (S3)

```
line ──▶ rule (include/exclude, in order) ──▶ captures (named groups → typed values)
     ──▶ throttle (min interval, on change) ──▶ start/stop gate ──▶ format (raw | text | CSV | JSON lines)
     ──▶ journal (OPFS, appended per batch) ──▶ disk copy (every 10 s, at rotation, at stop)
```

- **Rule evaluation** is per line with precompiled `RegExp`s (the `d` flag only when the editor's preview needs match
  positions). A regex that takes too long on a line (catastrophic backtracking) is caught by a per-batch time check:
  the logger pauses with a message, the stream goes on. **S0**: whether a worker per regex is needed or a time
  check per batch is enough.
- **Raw** loggers take bytes before decoding, so a wrong baud rate or encoding is still recorded as it came.
- **Journal:** one OPFS file per logger file, written through a `FileSystemSyncAccessHandle` in the worker (writes in
  place, flushed per batch). **S0** measures flush cost and confirms it survives a killed tab.
- **Disk copy** (D7): **S0** compares (a) `createWritable({ keepExistingData: true })`, seek to the end, write, close
  every 10 s (the browser copies the whole file to a swap file each time: cost grows with the file); (b) one part file
  per copy in the chosen folder, joined at stop; (c) one writable kept open and closed only at rotation, with the
  journal as the safety net. The choice states the worst case lost on a crash and the cost at 100 MB.
- **Recovery:** a manifest (`serial/manifest.json` in OPFS) lists running loggers; on load, journals marked running are
  offered back (D7).
- **Rotation** closes the file, starts the next name (D10) and keeps the journal of the closed file until it is
  copied; journals of finished, copied files are deleted after a day unless kept.

## 4. Ports (S4)

- **Open:** baud rate (any number; a list of common ones), data bits 7/8, stop bits 1/2, parity none/even/odd, flow
  control none/hardware, buffer size (S0 picks the default for 1 MB/s), DTR and RTS levels at open (on by default;
  the Pico SDK's USB stdio waits for DTR: General knowledge, S0 confirms).
- **Signals:** `setSignals` (DTR, RTS, break) and `getSignals` (CTS, DSR, DCD, RI) polled while open (S0: interval
  and cost; USB CDC devices often report none).
- **Errors:** a `BreakError`, `FramingError`, `ParityError` or `BufferOverrunError` ends the current reader; the
  layer marks the line, counts the error and takes a new reader. A lost device ends in "waiting for the device" (D16).
- **Writes** go through one queue per port (send bar, macros, repeats, later scripts), so two senders never
  interleave inside a line.
- **Names:** the browser does not give the COM name. A port is shown by its known device name (a small table of
  USB vendor and product IDs: Raspberry Pi Pico SDK, FTDI, CH340, CP210x, Arduino, ST-Link VCP, …) and the name the
  visitor gives it, kept per vendor, product and position.

## 5. Simulated devices (S1)

- `lib/serial/devices/contract.ts`: the contract of D5. `run(device, io)` drives a device in the worker with real
  timers; tests drive it with a virtual clock (`lib/serial/devices/clock.ts`) so a day of output runs in milliseconds
  in Node.
- The built-in devices ([examples.md](examples.md)) are seeded, so a test knows exactly which lines come and when.
- A device is a source like a port (D4): the worker wraps it in the same byte-stream interface, including the
  device's line end (the lab board uses CRLF as the Pico SDK does).
- **The fake Web Serial** (`scripts/harness/serial/fakeSerial.js`, added to the page by the harness's init script) is
  a `navigator.serial` whose ports are simulated devices with USB IDs, so the harness tests the real-port code path
  (open, signals, errors, unplug and replug) without hardware. It is never part of the site.
- **T5** runs Python devices in the Python playground's worker (`lib/python/workerClient.ts`) with a `device` module
  of the same functions.

## 6. The page (S5a–S5d)

- `components/Serial/SerialTool.tsx` holds the state (sources, loggers, rules, macros, view settings) and the undo
  history; panels and the terminal view read from it. The terminal view reads lines from the store through the
  client (pages of rows), never the whole store.
- **Waits** go through `lib/waits/registry.ts`: opening a port, a search over 1 M lines, copying a journal to disk,
  saving a log, opening a saved log.
- **Kept settings** (D19) through the site's patterns (`lib/ui/toolPrefs.ts`, `storageManager.ts`).

## 7. Reuse from `main` (S0 reads the module maps, not the code)

| What | Where | For |
|---|---|---|
| Studio tokens and shell CSS | `styles/PlotterTokens.module.css`, `styles/PlotterStudio.module.css`, `PlotterShell`, `PlotterToolbar`, `PlotterInspector` | D13 |
| Waits | `lib/waits/registry.ts`, `timeLeft.ts` | every wait shown |
| Colour picker, key map, command palette | `docs/plotter/modules-page*.md` | colour rules, keys |
| Worker client pattern | `lib/pdf/workerClient.ts`, `lib/qrread/scanClient.ts` | `lib/serial/client.ts` |
| Saving through the File System Access API | `lib/notepad/fileActions.ts`, `components/Notepad/useWorkspaceSync.ts` | D10 |
| xterm.js loader | `lib/python/xtermLoader.ts` | T3 |
| Pyodide worker | `lib/python/workerClient.ts`, `docs/python/architecture.md` | T5 |
| Plot engine and handoff | `docs/plotter/modules*.md`, `lib/waveforms/handoff.ts` | T1, T4 |
