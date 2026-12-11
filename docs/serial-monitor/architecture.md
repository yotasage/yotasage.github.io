# Serial monitor: architecture

A target, not a record. S0 checked every item it marked (2026-12-09, [research.md](research.md)); the answers are
written in below with their source.

## 1. Overview

```
PAGE (main thread)                                     WORKER (lib/serial/worker/)
+---------------------------------------------+        +------------------------------------------+
| components/Serial/: shell, ports, terminal  |  msgs  | sources: real ports (Web Serial),        |
| view, send bar, loggers, values strip       |<------>|   simulated devices (lib/serial/devices) |
|                                             |        | per source: decoder -> line splitter ->  |
| requestPort() (window only), folder picker, |        |   ANSI/\r -> line store (typed arrays)   |
| wake lock, Web Lock, leave warning          |        | loggers: rule -> captures -> format ->   |
| lib/serial/client.ts (worker client, and    |        |   journal (OPFS) -> disk copy (parts)    |
| the same core on the page as a fallback)    |        | values, counters, timing, write queue    |
+---------------------------------------------+        +------------------------------------------+
```

- **The port is opened in the worker.** `requestPort()` exists on the page only; `getPorts()`, `open()` and reading
  work in a dedicated worker in Edge 158 and Firefox 151+ (Measured, research-platform §1). A `SerialPort` cannot be
  posted or transferred (Measured: `DataCloneError`), but the worker sees the page's grants. So after the page's
  `requestPort()` resolves, it posts `{ usbVendorId, usbProductId }`; the worker keeps the set of `SerialPort`
  objects it has seen (Blink returns the same object for the same port) and opens the one from `getPorts()` that is
  **new to its set** with those IDs. Only if none or several are new does it fall back to "the only granted port with
  those IDs", else the page shows the list. The tab's "connected to a serial port" state belongs to the page, also for
  a port the worker opened.
- `connect` and `disconnect` reach the worker (on the `SerialPort`, bubbling to `navigator.serial`; Web, Chromium
  `serial.cc`). Not measured on a replug yet: S6 asks the owner to unplug and replug by hand.
- Where no worker can read ports, the same core runs on the page (`lib/serial/client.ts` chooses, after
  `lib/plotter/worker/host.ts` and `spawn.ts`: a ready timeout of 10 s, the page core loaded with `await import` only
  on fallback).
- The page receives **batches**, not lines: at most one message per animation frame per source, with the new lines'
  range in the store, counters and changed values. The page never holds a second copy of the text. Nothing that
  must run on time lives on a page timer: a hidden page's timers run once a minute after 5 min (Measured, D11).
- The route is not cross-origin isolated (GitHub Pages sends no COOP/COEP): no `SharedArrayBuffer`; the worker posts
  copies or transfers `ArrayBuffer`s; `performance.now()` steps 0.1 ms in Edge, 1 ms in Firefox (Measured).

## 2. From bytes to lines (S2)

Per source, in order:

1. **Chunks** arrive with a time (D8): `t = performance.timeOrigin + performance.now()` when the read resolved. A
   chunk is 1 to `bufferSize` bytes; the Pico's 127-byte line came in about 4 chunks within 3 ms (Measured).
2. **Decoder:** `TextDecoder` with `stream: true` (UTF-8, Latin-1; ASCII is Latin-1 with bytes over 0x7F marked).
   Bytes that are not valid text become marks (D3), never U+FFFD alone.
3. **Line splitter:** line ends by D15 (auto LF / CRLF / CR, a pause closes a partial line). Each line keeps the time
   of its first byte and of its end, its source, direction (received, sent, note) and flags (partial, gap after a
   reconnect, error such as a framing error). A paused source's chunks are dropped before the splitter and the loggers (U4a's `PauseGate`, D440).
4. **Terminal interpretation:** ANSI SGR (colours, bold, underline, inverse; 16, 256 and 24-bit colours) becomes
   style runs; `\r` overwrite, backspace, tab, erase-in-line act on the current line; clear codes (FF, `ESC[2J`)
   may become a "screen cleared" separator (D32, off by default); other escape sequences are dropped from the text
   and counted (the raw logger keeps them). Nothing in a line ever becomes HTML.
5. **Line store:** text in large chunked `Uint16Array` or UTF-8 `Uint8Array` blocks (S2 picks by measurement) with
   per-line offsets, times (`Float64Array`), flags and style runs; a limit by lines or bytes (default 1 M lines or
   256 MB, whichever first, a visible setting, D31; older lines leave the view, never the loggers). Search and filter
   scan the store in slices with progress, and keep their matches as line-number lists that grow as lines come in.
   A worker splits and stamps 1 MB/s with about 20× margin (Measured, research-platform §4); the store, matching and
   logging spend that margin.

## 3. Loggers (S3)

```
line ──▶ rule (include/exclude, in order) ──▶ captures (U2a: any of several regexes or values captures; named groups → typed values; a name two share is one column; a column with no value on the line empty, or its last value with Keep the last value)
     ──▶ throttle (min interval, on change) ──▶ start/stop gate ──▶ format (raw | text | CSV | JSON lines)
     ──▶ journal (OPFS, written per batch, flushed ≤ every 100 ms) ──▶ disk copy (a part every 10 s, joined at stop)
```

- **Rule evaluation** is per line with precompiled `RegExp`s (the `d` flag only when the editor's preview needs match
  positions). A regex that takes too long on a line (catastrophic backtracking) is caught by a per-batch time check:
  the logger pauses with a message, the stream goes on. S3 measures whether the per-batch check is enough (S0 did not
  test it).
- **Raw** loggers take bytes before decoding, so a wrong baud rate or encoding is still recorded as it came.
- **Values without a regex** (D26): `suggest.ts` recognises comma, space or tab separated numbers and `name:value`
  pairs and proposes captures for them.
- **Journal:** one OPFS file per logger file, written through a `FileSystemSyncAccessHandle` in the worker: every
  batch written at once, `flush()` at most every 100 ms (about 0.3 ms each; an idle file's first flush can take
  10 ms, so it never blocks reading). Every line `write()` returned survived a killed renderer, with or without flush;
  the flush guards only against an OS crash or power loss (Measured, research-storage-view §1.1).
- **Clock pair:** every log records `Date.now()` and the monotonic stamp at start and at each rotation (D8).
- **Disk copy** (D7, Chosen in S0): every 10 s the journal's new lines go to a **new part file** in
  `<logger>-<YYYY-MM-DD>-<HHmmss>.parts/` (`000001.<ext>`, line-aligned, `createWritable()`, write, `close()`). At stop
  and rotation the parts are joined into the D10 name (one `createWritable()`, `write(part.getFile())` per part,
  `close()`; a wait with progress) and removed. Measured on a real folder (E:): 65 ms median, 74 ms longest per part
  whatever the log's size; the join 0.74 s per 100 MB. The copy runs in the browser process; the worker only awaits
  it. A crashed tab leaves the disk at most one interval behind; "save what was kept" joins the parts and adds the
  rest from the journal. `createSyncAccessHandle()` and `move()` from OPFS do not work on a picked folder (Measured).
- **Folder permission** (D10): the handle in IndexedDB; on load `queryPermission()`; `prompt` (after each Edge
  restart, Measured) shows "Reconnect folder", whose click calls `requestPermission()`; the journal holds every line
  meanwhile. Folders under AppData and other system folders are refused by the browser ("Can't open this folder";
  Cancel rejects with `AbortError`).
- **Firefox** has no folder or save pickers (Measured, Firefox 162; Mozilla's position is negative): the same OPFS
  journal, and each finished file is offered as a **download** (`<a download>`, `lib/notepad/fileActions.ts`'s
  `triggerDownload`) at rotation, at stop or from Logs. "Saves to" offers "this browser" and "this browser +
  downloads".
- **Recovery:** a manifest (`serial/manifest.json` in OPFS) lists running loggers; on load, journals marked running are
  offered back (D7).
- **Rotation** closes the file, joins its parts, starts the next name (D10) and keeps the journal of the closed file
  until it is copied; journals of finished, copied files are deleted after a day unless kept.

## 4. Ports (S4)

- **Open:** baud rate (any number above 0; a list of common ones), data bits 7/8, stop bits 1/2, parity
  none/even/odd, flow control none/hardware. **`bufferSize` = max(64 KiB, 4 s of data at the baud rate), at most
  16 MiB** (the pipe must hold what arrives while a hidden tab's worker is not scheduled, up to 3.7 s measured; it is
  also the largest read chunk). DTR and RTS are **on after `open()`** in Chromium on Windows (Web, source); a profile
  that wants them off calls `setSignals` at once. The Pico SDK's USB stdio needs DTR (Web, pico-sdk); its help text
  came 1.1 ms after `open()` (Measured).
- **Signals:** `setSignals` (DTR, RTS, break) and `getSignals` (CTS, DSR, DCD, RI) polled once a second while open
  (0.1 ms each, Measured); all four false on a USB CDC device shows as "not reported" (D29).
- **Errors:** `BreakError`, `FramingError`, `ParityError`, `BufferOverrunError` and `UnknownError` end the current
  reader but are recoverable: `port.readable` is a new stream, the layer marks the line, counts the error (D29) and
  takes a new reader. `NetworkError` ("The device has been lost") is fatal: `readable` stays `null` until closed and
  opened again, and the port goes to "waiting for the device" (D16).
- **Close:** `reader.cancel()` (or `releaseLock()`) first, then `port.close()`; cancelling a locked stream throws
  (Measured).
- **Reconnect** by D16 (vendor and product; ask when two match; Reconnect button for an ephemeral grant). **Reopen
  on load** (D27): `getPorts()` after a reload reopens the ports this browser still allows.
- **Writes** go through one queue per port (send bar, macros, repeats, commands on connect D25, later scripts), with
  the profile's character and line delays (D24), so two senders never interleave inside a line. No XON/XOFF (Web
  Serial has none; later).
- **1200 baud** with vendor 0x2E8A is refused unless the page's confirmation came with it (D17).
- **Names:** the browser does not give the COM name or the serial number. A port is shown by its known device name (a
  small table of USB vendor and product IDs: Raspberry Pi Pico SDK, FTDI, CH340, CP210x, Arduino, ST-Link VCP, …)
  and the name the visitor gives it, kept per vendor and product.

## 5. Simulated devices (S1)

- `lib/serial/devices/contract.ts`: the contract of D5, with asynchronous waiting calls. `run(device, io)` drives a
  device in the worker with real timers; tests drive it with a virtual clock (`lib/serial/devices/clock.ts`) so a day
  of output runs in milliseconds in Node.
- The built-in devices ([examples.md](examples.md)) are seeded, so a test knows exactly which lines come and when.
- A device is a source like a port (D4): the worker wraps it in the same byte-stream interface, including the
  device's line end (the lab board uses CRLF as the Pico SDK does).
- **The fake Web Serial** (`scripts/harness/serial/fakeSerial.js`) is a `navigator.serial` whose ports are simulated
  devices with USB IDs, so the harness tests the real-port code path (open, signals, errors, unplug and replug)
  without hardware. It runs in `window` and in `WorkerGlobalScope` (defining `WorkerNavigator.prototype.serial`
  there). The page gets it by Playwright's init script; **the worker gets it by `context.route`** on
  `/_next/static/**/*.js`, prefixing only the response that holds the worker's marker string, because init scripts
  do not run in dedicated workers (Measured, research-platform §6). It is never part of the site.
- **T5** runs Python devices in the Python playground's worker (`lib/python/workerClient.ts`) with a `device` module
  of the same functions. This route is outside `coi-sw.js`'s `/python/` scope, so there is no `SharedArrayBuffer`
  stdin: waiting calls use JSPI or `await` (D5).

## 6. The page (S5a–S5e)

- `components/Serial/SerialTool.tsx` holds the state (sources, loggers, rules, macros, view settings) and the undo
  history; panels and the terminal view read from it. The terminal view (D14: DOM rows, its own selection over the
  store) reads lines from the store through the client (pages of rows), never the whole store.
- **Waits** go through one `WaitRegistry` (`lib/serial/waits.ts`, after `lib/waits/registry.ts`): opening a port, a
  search over 1 M lines, joining parts, saving a log, opening a saved log.
- **Kept settings** (D19) through the site's patterns (`lib/ui/toolPrefs.ts`, `storageManager.ts` for `serial.`
  keys, plus the page's own size and clear action for OPFS journals and the folder handle).
- **Long runs** (D11): the wake lock asked again on `visibilitychange` to visible; a Web Lock held while any logger
  runs; `beforeunload` while any logger runs.

## 7. Reuse from `main` (research-reuse.md has the full table)

| What | Where | For |
|---|---|---|
| Studio tokens | `styles/PlotterTokens.module.css` (imported as it is) | D13 |
| Shell pattern | `components/Plotter/PlotterShell.tsx`, `useShellLayout.ts` (copied as `SerialShell.tsx`, not imported); `ToolbarMenu.tsx` imported | S5a |
| Colour picker | `components/Plotter/ColorSwatchPicker.tsx` and `CURATED_SWATCHES`, moved to a shared place with a small CSS module (they pull in `Plotter.module.css`, 28 kB) | S5b |
| Waits | `lib/waits/registry.ts`, `timeLeft.ts`; `StatusWait.tsx` copied small | every wait shown |
| Key map, command palette, undo | `lib/ui/commandPalette.tsx`; `usePlotKeys.ts`'s handler copied; `lib/plotter/history.ts`'s five generic functions copied | S5a–S5c |
| Worker client pattern | `lib/plotter/worker/host.ts`, `spawn.ts` | `lib/serial/client.ts` |
| Downloads | `lib/notepad/fileActions.ts` (`triggerDownload`); no folder picker exists on the site yet | S3, S5e |
| Site wiring | `lib/ui/toolCatalog.ts`, `components/Home/ToolIcon.tsx`, `lib/ui/storageManager.ts`, `public/og/` | S5d |
| xterm.js loader | `lib/python/xtermLoader.ts` | T3 |
| Pyodide worker | `lib/python/workerClient.ts` (JSPI or async only on this route) | T5 |
| Plot engine and handoff | `docs/plotter/modules*.md`, `lib/waveforms/handoff.ts`; the plotter needs a receiver | T1, T4 |
