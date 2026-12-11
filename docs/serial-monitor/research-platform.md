# Serial monitor: platform research (S0a)

Step S0a of [milestones.md](milestones.md) (the platform questions; the rest of S0 is in the other research parts).
Every fact is labelled **Measured** (2026-12-09, the owner's workstation, Windows 11 Home 10.0.26300, Edge
158.0.4370.61 driven by playwright-core 1.65.0 or by raw CDP, Firefox 162.0 by WebDriver BiDi, Node 26.12.1),
**Web** (the URL, read 2026-12-09) or **General knowledge**. The probes (pages, workers, runners, logs) were in the
session's scratchpad and are not part of the repo; their method is described with each result.

## 0. Setup

- `npm install` in `E:\repos\yotasage-serial` ended with exit 0 (one npm notice about `tesseract.js`'s install script
  not covered by `allowScripts`, harmless); `public/` assets and `lib/generated/` (page-head, page-meta,
  third-party-licenses) were filled. **Measured.**
- Ports **3050 and 3051 were free** (`netstat -ano` showed nothing listening on either). **Measured.**
- The Pico 2 enumerates as a composite device `USB\VID_2E8A&PID_0009\F246B7E2897CA8E2` (the serial number is in the
  instance ID) with interface 0 `USB Serial Device (COM11)` and interface 2 **`Reset`** (the Pico SDK's vendor reset
  interface, used by picotool). **Measured** (`Win32_PnPEntity`).

## 1. Web Serial in Edge, Chrome and Firefox

### Availability

| | Chrome / Edge | Firefox |
|---|---|---|
| `navigator.serial` (page) | 89+ desktop | 151+ desktop ("supported on desktop platforms"); **gated behind a site-permission add-on** the browser generates, as for Web MIDI |
| `WorkerNavigator.serial` (dedicated worker) | 89+ | 151+ |
| `requestPort()` in a worker | no (`[Exposed=Window]`) | no |
| `SerialPort.connected`, `forget()` | 130+, 103+ | 151+ |

Sources: **Web** MDN browser-compat-data (`api/Serial.json`, `api/WorkerNavigator.json`, `api/SerialPort.json` at
https://github.com/mdn/browser-compat-data), https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/151
("Use of the API will require that website users install a synthetically generated site permission add-on", bug
2029625), Chromium `serial.idl` / `serial_port.idl` (`Exposed(Window Serial, DedicatedWorker Serial)`, `requestPort`
`Exposed=Window`). Secure context only (`http://localhost` counts) and a `serial` Permissions-Policy feature (MDN).

**Measured:** Edge 158: `navigator.serial` in page and worker, `requestPort` absent in the worker, `getPorts` present.
Firefox 162 (headless, fresh profile, no add-on): `navigator.serial` present in page and worker, `getPorts()` resolves
`[]`, `requestPort` absent in the worker. The add-on prompt (on `requestPort`) was not exercised.

### `open()` options and limits

From Chromium `serial_options.idl` and `serial_port.cc` (**Web**, raw.githubusercontent.com/chromium/chromium/main/
`third_party/blink/renderer/modules/serial/`), matching MDN `SerialPort/open`:

| Option | Values, default | Rejected with |
|---|---|---|
| `baudRate` | required, `[EnforceRange] unsigned long`, > 0; no upper limit in Blink (the OS driver decides) | `TypeError` "must be greater than zero" |
| `dataBits` | 7 or 8, default 8 | `TypeError` |
| `stopBits` | 1 or 2, default 1 | `TypeError` |
| `parity` | `none` / `even` / `odd`, default `none` | enum `TypeError` |
| `flowControl` | `none` / `hardware` (RTS/CTS), default `none` | enum `TypeError` |
| `bufferSize` | default **255**, max **16 MiB** (`kMaxBufferSize = 16 * 1024 * 1024`) | `TypeError` for 0 or > 16 MiB |

`open()` rejects `InvalidStateError` if already open and `NetworkError` "Failed to open serial port" when the OS
refuses (port busy). `bufferSize` is the capacity of the Mojo data pipe each direction (`capacity_num_bytes =
buffer_size_`), so it is also the **largest read chunk**. **Measured:** opening the Pico took 25.9 ms.

### DTR and RTS at open

Chromium on Windows configures the port with `fDtrControl = DTR_CONTROL_ENABLE` and `fRtsControl =
RTS_CONTROL_ENABLE` (`RTS_CONTROL_HANDSHAKE` with hardware flow control) (**Web**,
`services/device/serial/serial_io_handler_win.cc`). So **both are on after `open()`**; a page that wants them off
calls `setSignals({ dataTerminalReady: false, requestToSend: false })` right after. The Pico SDK's stdio counts the
host as connected only while DTR is on (`PICO_STDIO_USB_CONNECTION_WITHOUT_DTR` default 0, `stdio_usb_connected()`
"actually checks DTR") (**Web**, pico-sdk `pico_stdio_usb/stdio_usb.c` and `include/pico/stdio_usb.h`).
**Measured:** the help text arrived as the first chunk 1.1 ms after `open()` resolved, consistent with DTR on during
open (test-files.md had 111 ms with PowerShell, which raises DTR after opening).

### Signals

`setSignals({ dataTerminalReady, requestToSend, break })` (at least one member, else `TypeError`); `getSignals()`
resolves `{ dataCarrierDetect, clearToSend, ringIndicator, dataSetReady }` (**Web**, `serial_port.cc`).
**Measured on the Pico 2:** `getSignals()` returned all four **false** and took 0.1 ms. A TinyUSB CDC device sends no
`SERIAL_STATE` notification, so input signals stay false (**General knowledge**). Polling `getSignals()` once a second
costs nothing measurable; show the input lines as "not reported" while all four stay false on a USB CDC device.

### Read chunks and timing

**Measured on the Pico 2** (2 min, worker read, `bufferSize` 255): 544 chunks, 1 to 255 bytes, median 25 bytes; each
127-byte status line came in about **4 chunks within 3 ms** (the firmware's `printf` pieces flushed as separate USB
packets). The line splitter must join chunks and stamp a line with the chunk that carried its first byte (D8).

### Errors and resuming

Every receive error errors the current `readable` (**Web**, `serial_port_underlying_source.cc`, `serial_port.cc`):

| OS error | DOMException | After it |
|---|---|---|
| break | `BreakError` | **recoverable**: `port.readable` is a new stream; get a new reader |
| framing | `FramingError` | recoverable |
| overrun, buffer overflow | `BufferOverrunError` | recoverable |
| parity | `ParityError` | recoverable |
| system error | `UnknownError` | recoverable (`read_fatal_` stays false) |
| disconnected, device lost | `NetworkError` "The device has been lost." | **fatal**: `port.readable` is `null` until the port is closed and opened again |

**Measured:** closing the browser while the worker read the Pico gave `NetworkError: The device has been lost.`
Closing needs `reader.cancel()` (or `releaseLock()`) first: `port.readable.cancel()` while a reader holds it throws
"Cannot cancel a locked stream" (**Measured**, a probe bug worth a test in S4).

### `connect` / `disconnect` events

Chromium dispatches a `SerialConnectionEvent` **on the `SerialPort`**, which bubbles to `navigator.serial`; the
dispatch path has an explicit branch for **dedicated workers** (`Serial::OnPortConnectedStateChanged`, `context->
IsWorkerGlobalScope()`), and adding a `connect`/`disconnect` listener on `navigator.serial` opens the service
connection (`Serial::AddedEventListener`) (**Web**, `serial.cc`). MDN: the event "bubbles up to the Serial instance",
"available in Dedicated Web Workers". Events fire only for ports the origin has permission for. Not measured (needs a
replug; the owner checks it by hand in S6).

### `getInfo()`

`{ usbVendorId, usbProductId }` for USB ports (each only when known) and `bluetoothServiceClassId` for Bluetooth
RFCOMM; **no serial number, no COM name, no location** (**Web**, `serial_port.cc` `getInfo`; MDN). **Measured:**
`{ usbVendorId: 11914, usbProductId: 9 }` (0x2E8A, 0x0009) in page and worker.

### `getPorts()` after a reload or restart

**Measured:** after one grant in a dedicated Edge profile, the browser was closed and started again with the same
profile: `getPorts()` returned the Pico in **both page and worker** with no chooser. Why (**Web**,
`chrome/browser/serial/serial_chooser_context.cc`): a grant is **persisted** when `CanStorePersistentEntry` holds,
which on Windows needs a non-empty `device_instance_id` (and the port's display name); for USB elsewhere vendor,
product and a non-empty **serial number**. Otherwise it is **ephemeral**: kept in memory, erased **when the device
disconnects** (`OnPortRemoved`) or the browser closes. On Windows an interface's instance ID is derived from its
parent's, which contains the USB serial number for devices that have one (**General knowledge**; the Pico's IDs
above show it). Devices without a USB serial number (many CH340/CP210x boards) get instance IDs that include the USB
port location, so their grant follows the socket (**General knowledge**).

### Using a port from a dedicated worker

- **A `SerialPort` cannot be posted or transferred**: **Measured** in Edge 158, `postMessage({ port })` throws
  `DataCloneError: SerialPort object could not be cloned` and `postMessage(port, [port])` throws `DataCloneError:
  Value at index 0 does not have a transferable type` (no `[Serializable]`/`[Transferable]` in the IDL, **Web**).
- **The worker sees the page's grants:** right after `requestPort()` on the page, the worker's `getPorts()` listed the
  Pico, opened it, read for 2 minutes and closed it (**Measured**). The worker's `SerialService` is bound to its
  ancestor frame (`DedicatedWorkerHost::BindSerialService`, **Web**), so permissions, the "connected to a serial port"
  state of the tab and the port's lifetime belong to the page.
- **How the page names the port to the worker:** `getInfo()` cannot tell two identical boards apart, and the order of
  `getPorts()` is the browser's map order (by random token), not the plug order. Recommended (S4): the worker keeps the
  set of `SerialPort` objects it has seen (Blink returns the same object for the same token, `Serial::GetOrCreatePort`
  caches by token); after the page's `requestPort()` resolves, the page posts `{ usbVendorId, usbProductId }` and the
  worker takes the port from `getPorts()` that is **new to its set** with those IDs. Only if none or several are new
  does it fall back to "the only granted port with those IDs", else asks the page to show the list.
- So the plan's design (page asks, worker reads) holds in Edge, Chrome and Firefox 151+; the page fallback
  (`lib/serial/client.ts`) is for browsers without `WorkerNavigator.serial`.

### The 1200-baud touch (never tried)

pico-sdk `src/rp2_common/pico_usb_reset/usb_reset.c` and `include/pico/usb_reset_config.h` (**Web**, master):
`PICO_ENABLE_USB_RESET_VIA_BAUD_RATE` defaults to **1** when the application does not use TinyUSB directly (the old
name `PICO_STDIO_USB_ENABLE_RESET_VIA_BAUD_RATE` still works), `PICO_USB_RESET_MAGIC_BAUD_RATE` defaults to **1200**,
and `tud_cdc_line_coding_cb` calls `rom_reset_usb_boot_extra(...)` when the host's line coding has that bit rate:
the board reboots into BOOTSEL at once. The callback runs on **SET_LINE_CODING**, which Chromium sends during
`open()` (`SetCommState`), so **opening at 1200 is enough**; no data or DTR toggle is needed. The vendor `Reset`
interface (interface 2 above, `PICO_ENABLE_USB_RESET_VIA_VENDOR_INTERFACE`) is picotool's way to do the same.
Consequence for the page (S5a): for vendor 0x2E8A a 1200 baud choice needs a confirmation that names the effect.

## 2. Reconnect matching (D16)

What Chromium does on a replug (**Web**, source; not measured, no unplugging in S0a):

1. The port disappears: `disconnect` on the `SerialPort` (bubbling to `navigator.serial`) in page and worker; an open
   reader fails with `NetworkError` and `readable` becomes `null`. An **ephemeral** grant is erased here.
2. The device comes back: the Windows enumerator gives it a **new random token**
   (`serial_device_enumerator_win.cc`: `base::UnguessableToken::Create()` per added port), so Blink makes a **new
   `SerialPort` object**; the old object stays disconnected forever. With a **persisted** grant (the Pico: it has a
   USB serial number) the new port passes `HasPortPermission`, a `connect` event fires with the new object, and
   `getPorts()` lists it. With an ephemeral grant nothing fires and the page must call `requestPort()` again, which
   needs a click.
3. The page sees only `usbVendorId`/`usbProductId` on the new object; the browser has already checked the serial
   number (or instance ID) for the permission, but does not show it.

Firefox: no documentation found on persistence or replug for its implementation; treat it like an ephemeral grant
until measured (S6).

**Recommended rule (Chosen for D16):** a lost port waits for a `connect` of a port whose `getInfo()` has the same
vendor and product IDs and that is not already open in the tool; if exactly one such port is granted and free, it is
opened again with the same settings; if two or more are, the page asks which; if the grant was ephemeral (nothing
comes back but a device with those IDs could be there), the waiting card shows a **Reconnect** button that calls
`requestPort({ filters: [{ usbVendorId, usbProductId }] })`. "Position in the list" is dropped: `getPorts()` order is
not stable. Reason: vendor and product are all the page can see, and the browser's own permission check (serial
number or instance ID) already keeps a different board of the same kind out unless the visitor granted it too.

## 3. Timestamps (D8)

- **Measured, Edge 158, not cross-origin isolated** (`crossOriginIsolated === false`): `performance.now()` advances
  in steps of exactly **0.100 ms** in the page and in a dedicated worker (about 2 million calls in 300 ms; every
  non-zero step 0.1 ms, a few 0.2/0.3 ms gaps). Chromium coarsens to 100 µs without isolation and 5 µs with it
  (**General knowledge**, W3C hr-time "coarsen time").
- **Measured, Firefox 162:** steps of **1 ms** (min and median). Firefox reduces timer precision to 1 ms without
  cross-origin isolation (**General knowledge**).
- Not being cross-origin isolated (this route sends no COOP/COEP headers, and GitHub Pages cannot add them) means the
  coarse clocks above and no `SharedArrayBuffer`; the worker posts copies or transfers `ArrayBuffer`s. Both meet the
  owner's "about 1 ms" (Q2).
- `performance.timeOrigin + performance.now()` against `Date.now()`: they differed by 0.3 to 1.0 ms at start in page
  and worker (**Measured**), and the gap grew to 25 ms over 19 minutes (§5): the monotonic clock drifts from the wall clock by about 22 ppm here.
- **Measured on the Pico 2** (Edge worker read, 2 min, 130 status lines, the stamp of the chunk carrying `Internal,`):
  interval mean **1000.50 ms**, standard deviation **0.69 ms**, 5–95 % range 1000.2–1000.7 ms, min 996.5, max 1006.7
  ms; against a fitted line (period 1000.505 ms, the firmware's own) the residual is 0.67 ms rms, one outlier +6.0 ms.
  So a line's stamp is within about 1 ms of its arrival **while the tab is shown**, with rare few-ms delays (hidden: §5, up to 3.7 s late); the page can state "about 1 ms
  (0.1 ms clock in Edge and Chrome, 1 ms in Firefox)".

## 4. Throughput

- **Measured** (Edge 158 headless, dedicated worker; a fake `ReadableStream` of 127-byte CRLF lines → `TextDecoder`
  → `indexOf('\n')` split → one `performance.now()` stamp per chunk into a `Float64Array`):

| Chunk | Paced at | Achieved | Worker busy | Longest gap |
|---|---|---|---|---|
| 64 B | as fast as read | 19.8 MB/s, 152 k lines/s | (saturated) | 22 ms |
| 255 B | as fast as read | 63.7 MB/s, 490 k lines/s | (saturated) | 26 ms |
| 4096 B | as fast as read | 525 MB/s | (saturated) | 6 ms |
| 64 B | 1 MB/s | 1.0 MB/s, 15.6 k chunks/s | 1.1 % | 6.5 ms |
| 255 B | 1 MB/s | 1.0 MB/s, 3.9 k chunks/s | 0.5 % | 12.8 ms |
| 4096 B | 1 MB/s | 1.0 MB/s | 0.2 % | 12.3 ms |

  ("Worker busy" is the time spent splitting; flat out, the stream machinery is the bound.) **Yes: a
  worker reads, splits and stamps 1 MB/s with a margin of about 20× at the worst chunk size**; the store, matching and
  logging of S2/S3 have that margin to spend (performance.md budgets).
- **General knowledge:** the RP2350's USB is full speed (12 Mbit/s); a bulk endpoint moves at most 19 packets of 64 B
  per 1 ms frame, about 1.2 MB/s, and less when the bus is shared, so 1 MB/s from a USB CDC device is near the bus
  limit and USB CDC is flow-controlled by the host's reads (no loss when the page is slow; the device's own buffer
  fills). A UART bridge (FTDI, CP210x) at a high baud has a small FIFO and can overrun (`BufferOverrunError`).
  Chromium's read path adds the pipe of `bufferSize` bytes: at the default 255 a 1 MB/s stream is about 4000 reads/s.
  The pipe must hold what arrives while the worker is not scheduled, which in a hidden tab was up to 3.7 s (§5), so
  recommended **`bufferSize` = max(64 KiB, 4 s of data at the baud rate)**, capped at 16 MiB: 64 KiB at 115200,
  4 MiB at 10 Mbaud (1 MB/s). (USB CDC devices lose nothing either way; a UART bridge would overrun its FIFO.) The
  Pico 2 firmware's own rate is not the limit tested here.

## 5. Long runs (D11)

### Sources

- Hidden-page timers in Chrome/Edge: wake-ups aligned to **1 s** once hidden; **intensive throttling** (once per
  **minute**) after the page has been hidden **5 min**, the timer chain count is ≥ 5 and it has been silent 30 s;
  exempt only while audible or using WebRTC (**Web**, https://developer.chrome.com/blog/timer-throttling-in-chrome-88).
  Nothing about serial.
- **Freezing** (Chromium `components/performance_manager/freezing/freezing_policy.cc`, **Web**): a page is never frozen
  while `CannotFreezeReason::kConnectedToSerialPort` (an open port, counted per tab including ports opened by its
  workers, `content/browser/serial/serial_service.cc` `IncrementSerialActiveFrameCount`), `kHoldingWebLock`,
  `kHoldingBlockingIndexedDBLock`, USB/Bluetooth/HID connections or audio capture.
- **Discarding** (Memory Saver; Chromium `discard_eligibility_policy.cc`, **Web**): protected are visible and recently
  visible tabs, audible, picture-in-picture, notification permission granted, capture, **Bluetooth and WebUSB**
  connections, PDFs, web apps. **An open serial port is not on the list**, nor a Web Lock.
- **Edge sleeping tabs** (**Web**, learn.microsoft.com/en-us/deployedge/microsoft-edge-policies/sleepingtabstimeout
  and sleepingtabsenabled): on by default, background tabs sleep after **900 s (15 min)**; with energy saver on, the
  shorter of that and 5 min (maximum savings) or 30 min (15 min under 6 GB RAM); heuristics spare tabs that "display
  notifications, play sound, and stream video"; device connections are not mentioned; "during moderate memory
  pressure, the system may freeze (sleep) tabs before discarding them". `SleepingTabsBlockedForUrls` exempts sites
  (a policy, so registry on Windows).
- **Screen Wake Lock** is released when the document becomes hidden and cannot be requested while hidden
  (**Web**, https://w3c.github.io/screen-wake-lock/).
- **`beforeunload`** shows the browser's generic text only, and only after sticky user activation (**Web**,
  MDN `Window/beforeunload_event`). D11's "3 loggers are running" can be the page's own words only in its UI, not in
  the dialog.

### Measurement

**Measured** (2026-12-09 11:22–11:41, Edge 158 started directly with `--remote-debugging-port`, profile with the
Pico grant, defaults otherwise: sleeping tabs on; three windows, 60 s visible, **17 min minimized** via CDP
`Browser.setWindowBounds` `windowState: "minimized"`, 45 s restored). Each page ran a 200 ms `setTimeout` chain,
a 1 s `setInterval` logger and rAF; each page's dedicated worker logged every second:

| Page | Page timers hidden | Frozen? | Worker / reading while hidden |
|---|---|---|---|
| A: fake 10 kB/s stream in the worker, nothing held | 1 s, then **once a minute from 5 min** | **yes, at 900 s** (`freeze` event; worker stopped too), `resume` on restore | ran until frozen, then nothing for 2 min |
| B: same + a held **Web Lock** + Screen Wake Lock | same | **no** | ran the whole 17 min; wake lock **released the moment it was hidden** |
| C: worker reading the **Pico 2** (port open) | same | **no** | every status line arrived (about 1 per second for 17 min, none lost) |

- An **open serial port keeps the tab from freezing and sleeping** (as Chromium's freezing policy, `kConnectedToSerialPort`,
  says; a held Web Lock did the same), and the worker keeps reading. Page **timers** are throttled to once a minute after 5
  minutes hidden, so nothing that must run on time may live on a page timer; the page's work while hidden is only
  receiving batches.
- **Stamps are late while hidden.** Visible, all 105 Pico intervals were 1000.2–1000.7 ms. Hidden, the median stayed
  1000.5 ms but 201 of 1016 intervals were off by more than 5 ms (1st percentile 0.3 ms, 99th 1976 ms, max 3734 ms):
  the hidden renderer's worker thread is sometimes not scheduled for up to about 3.7 s (its 1 s `setInterval` showed
  12 gaps of 1.5–3.5 s), then reads the waiting bytes at once. Data is not lost, only stamped late.
- **Clock drift:** `performance.timeOrigin + performance.now()` moved from 0.1–0.8 ms to **25 ms ahead of
  `Date.now()`** over 18.8 min (about 22 ppm, the same in all three pages), about **1.9 s a day**.
- Not covered: a run of hours (the stages end at sleeping tabs; what is left is a **discard** under memory pressure or
  Memory Saver, which an open serial port does not prevent, §Sources), battery saver, and Chrome (same Chromium code).

### Harness note

**Measured:** under Playwright, pages stay `visible` at 60 rAF/s even in a minimized window, also with
`ignoreDefaultArgs` dropping its anti-throttling switches. Edge started directly with `--remote-debugging-port` and
driven only by the browser-level CDP socket behaves like a visitor's Edge; S6's background check must launch it so.

## 6. Harness approach

- **Fake `navigator.serial`: Measured working** in Edge 158 with `context.addInitScript`: a script that defines
  `Navigator.prototype.serial` (configurable getter) replaces the real one on a plain page served from the scratchpad;
  `getPorts()`, `open()` and reading the fake stream worked.
- **But init scripts do not run in dedicated workers** (**Measured**: `self.__initScriptRan` false in the worker).
  Since the tool reads in a worker, the harness must also put the fake into the worker. **Measured working:**
  `context.route('**/probe-worker.js', …)` with `route.fetch()` and `route.fulfill({ body: fake + original })` ran
  the prefix inside the worker. With Next's hashed worker chunks, the route matches `/_next/static/**/*.js` and
  prefixes only the response that contains the worker's marker string (S1 writes `fakeSerial.js` so it works in both
  `window` and `WorkerGlobalScope`, defining `WorkerNavigator.prototype.serial` there).
- **Getting past the port chooser for the real Pico**, options:

| Option | What it needs | Result |
|---|---|---|
| CDP `DeviceAccess.enable` + `deviceRequestPrompted`/`selectPrompt` | nothing | **Measured: no event for Web Serial** (headless and headed); the domain is experimental (its prompts are Web Bluetooth's, **General knowledge**) |
| Playwright API | nothing | no serial chooser support (playwright-core 1.65 has no handler) |
| Policy `SerialAllowUsbDevicesForUrls` `[{"devices":[{"vendor_id":11914,"product_id":9}],"urls":["http://localhost:3050"]}]` (Edge ≥ 97) | **a registry value** under `HKLM`/`HKCU\SOFTWARE\Policies\Microsoft\Edge` (Windows reads policy only from the registry/Group Policy; JSON policy files exist on Linux, `/etc/opt/chrome/policies/managed/`); it applies to every Edge profile of the user | grants without a chooser; **needs the owner's decision** (a system change; not done) |
| Policy `SerialAllowAllPortsForUrls` | the same, broader | not recommended |
| **The owner clicks once in a dedicated harness profile** | one click on "Connect" in the chooser; a `--user-data-dir` kept for the harness | **Measured working**: the grant persisted across a browser restart in page and worker (the Pico has a USB serial number) |

  **Recommended:** the dedicated profile with one click by the owner (S6 asks once; the profile directory lives in
  `scripts/harness/serial/.edge-profile/`, git-ignored). When `getPorts()` in that profile has no 0x2E8A:0x0009 port,
  the hardware rows are skipped with a note, as test-files.md already says. The policy is the fallback if the owner
  prefers no click; it is one registry value he would set himself.
- In S0a the one grant came from the owner's click on Connect (a later test chooser was cancelled by hand; none was
  shown after that). A harness must never leave a chooser open.

## 7. The Pico 2, read-only

Read from an Edge dedicated worker at 115200 8N1 (never 1200), DTR and RTS on by Chromium's open, nothing sent, port
closed by the probe (and once by closing the browser). Results are in §1 (chunks, signals, help text) and §3 (timing).
The help text started with `\r\nCommands (type one and press Enter):\r\n`, as test-files.md says.

## 8. Effects on the plan

- **D16** gets the rule of §2 (vendor + product, ask when ambiguous, Reconnect button for ephemeral grants; no list
  position).
- **D11**: see §5's conclusion: reading continues in a hidden or minimised tab for as long as the port is open (no freeze, no
  sleeping tab, measured 17 min); a discard under memory pressure is the remaining risk, covered by the loggers' OPFS
  journal (D7); the wake lock must be asked again on `visibilitychange` to visible (as D11 says); the tool never relies
  on page timers while hidden (S4/S5: the worker owns timing; repeats and macros run in the worker).
- **D8**: the page states the precision as "about 1 ms while the tab is shown; while it is hidden, times can be late
  by up to a few seconds" and offers the device's time where the line carries one. Because the monotonic stamp drifts
  from the wall clock (about 2 s a day), each log records a `Date.now()`/stamp pair at start and every rotation (S3)
  so a reader can correct it, and the shown time is `timeOrigin + now()` as decided.
- **S1** (`fakeSerial.js`): must work in a worker scope and be added to the worker chunk by `route`, not only by
  `addInitScript`.
- **S4**: no hand-over of the `SerialPort`; the worker picks the port that is new to its set (§1). Close = cancel the
  reader, then `close()`. `bufferSize` max(64 KiB, 4 s of data), capped at 16 MiB. `getSignals()` poll 1 s, "not reported" when all false.
- **S5a**: a 1200-baud warning for vendor 0x2E8A; the Firefox add-on step is the browser's, the page only says it.
- **S6**: background check with Edge launched without Playwright; real-port rows use the dedicated profile.
