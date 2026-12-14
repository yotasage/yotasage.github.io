# Lab bench: the HMC8012's interface modes compared

The HMC8012 (and, by the same family design, the HMC8042) has one active remote interface at a time, chosen on the
front panel: **SETUP → INTERFACE**, then LAN, USB VCP or USB TMC (GPIB only on the factory-fitted HMC8012-G). This
page compares them for the lab bench tool: how to set each up, what the computer and browser need, speed, and
pitfalls. Measured on the owner's meters (firmware 01.207, Windows 11 laptop) on 2026-12-11 unless marked
"documented" (research-rs.md) or "expected". Raw numbers and details: [lab-setup.md](lab-setup.md).

## At a glance

| | LAN, raw socket | LAN, VXI-11 | USB VCP | USB TMC |
| --- | --- | --- | --- | --- |
| Meter setting | INTERFACE → Ethernet (DHCP or AutoIP, or a fixed address) | same as raw socket (both are on together) | INTERFACE → USB → VCP | INTERFACE → USB → TMC |
| What the computer sees | IP address, port 5025 | portmapper 111 → core port 1024 | "USB Serial Device (COMn)", CDC ACM class 02/02/01, vendor 0x0AAD, product 0x00FF, serial `VCP<serial>` | USBTMC/USB488 class FE/03/01, vendor 0x0AAD, product 0x00FF, serial `<serial>` |
| Driver on Windows 11 | none | none | **inbox `usbser`, nothing to install** | **none inbox (problem code 28)**: needs VISA (`ausbtmc.sys`) or WinUSB (for WebUSB) |
| Browser route | **only through the local helper** (no raw TCP in browsers) | only through the helper | **Web Serial**, no install (Chrome/Edge desktop, Chrome Android 148+) | **WebUSB** after a WinUSB driver swap (Chrome/Edge, Chrome Android) |
| Query round trip | **~41 ms** (median 41.6 ms, max ~65 ms) | ~49 ms (`*IDN?`, one sample) | **~2 ms**: native median 2.1 ms (max 14); **Web Serial in Edge median 2.4 ms** (max 37) | not measured (no driver, below) |
| Queries per second (one session) | ~22 | ~20 (expected) | **~350** native, **~318 in Edge** (200 `FETC?`) | not measured (no driver, below) |
| New readings | 5/s at SLOW (the ADC rate, not the link, limits them; 10/s MEDIUM, 200/s FAST documented) | same | same | same |
| Screenshot BMP 320×280 (269 kB) | 1.8 s | not measured | 1.86 s native, 1.76 s in Edge | not measured (no driver, below) |
| Screenshot PNG (~7.5 kB) | 1.0–1.07 s | not measured | 1.0–1.06 s | not measured (no driver, below) |
| Sessions at once | **one**, shared with VXI-11; a second waits until the first closes | one, refused (error 3) while a raw socket is open | one: a COM port opens in one program only | one: a claimed interface belongs to one program |
| Completion and status | `*OPC?` and `SYST:ERR?` by polling | VXI-11 has device clear and SRQ channels (not tried) | **polling only**: no status registers over VCP (documented) | USB488 status byte and SRQ over the interrupt endpoint (documented, to try) |
| Settings command, then a query | 150–600 ms (the meter applies the setting) | same | 150–600 ms | not measured |
| Three queries in one line (`A?;B?;C?`) | 44–58 ms (saves two round trips) | not measured | 7–21 ms | not measured |
| Opening a session | 200 ms to connect, every time | not measured | 4–5 ms to open the port | not measured |
| Reading a log file from the USB stick | ~30 kB/s (the meter's limit) | not measured | ~30 kB/s | not measured |
| Discovery | VXI-11 broadcast and mDNS `_lxi._tcp` (both answer; helper only) | same | the browser's port chooser (filter by vendor 0x0AAD) | the browser's device chooser |
| Several meters | one switch, any number of meters, one laptop | same | one cable and one COM port each | one cable each |
| Distance and isolation | network: any distance, galvanically isolated by Ethernet | same | USB cable (~5 m), shares ground with the computer | same |
| Phone | only through a helper on the laptop that listens on the LAN (plan.md Q5) | same | Android Chrome + OTG cable (expected, untested) | Android Chrome + OTG (expected, untested) |

**USB TMC was not measured.** On 2026-12-11 the owner's work laptop (NTNU-managed Windows 11) refused to bind the
WinUSB driver to the meter even with the owner's admin rights: choosing "WinUsb Device" in Device Manager needs
rights the account does not have. Every USB TMC route on Windows needs a driver (WinUSB for WebUSB, VISA's
`ausbtmc.sys`, libusb), so on such a PC USB TMC cannot be used at all. Ways to measure it later: a PC with full
admin rights, an Android phone with Chrome and an OTG cable (no driver needed; the page must be on https or the
phone told to trust the laptop's address), or IT binding WinUSB once.

### Why VCP needs nothing and TMC needs a driver

On Windows a program never reads a USB device directly: the kernel must first bind a driver to it, and a program
(or the browser) talks through that driver. Windows has inbox class drivers for some USB classes (CDC serial, HID,
mass storage, audio, …) that bind on their own, but **none for USBTMC (class 0xFE/3)**. So:

- **VCP** is USB CDC, which Windows' own `usbser` binds at once: any script (PowerShell `SerialPort`, Node, Python
  pyserial) and Web Serial can use the COM port without installing anything. The SCPI "driver" is then just our code.
- **TMC**: the USBTMC protocol itself is easy to write in a script (the probe page does it in about 60 lines), but the
  script still needs a generic pipe driver bound to the device to reach its endpoints: WinUSB (for WebUSB, Python
  pyusb or Node `usb`), libusbK/libusb0, UsbDk (a filter driver for libusb), or VISA's `ausbtmc.sys`. Binding any of
  them is a driver install, which needs admin rights. A device can ask for WinUSB by itself (Microsoft OS descriptors
  with the `WINUSB` compatible ID); the HMC8012 does not.
- Elsewhere: macOS needs no driver (libusb reaches the device as the user); Linux needs a udev rule once (root) and
  the kernel `usbtmc` driver unbound or used directly through `/dev/usbtmc0`; Android Chrome reaches it through
  WebUSB with no driver.

### The HMC8042 and several instruments on one hub (2026-12-14)

- The **HMC8042** in VCP mode is the same kind of device: CDC ACM, Windows' inbox `usbser`, vendor 0x0AAD,
  **product 0x0135**, serial `VCP<serial>`. Queries take a median 1.8–2.3 ms (375–480/s), screenshots 0.8–1.25 s
  (PNG) and 1.7–1.9 s (BMP), as the HMC8012 ([hmc8042.md](hmc8042.md)). LAN and TMC were not tried on it.
- **Four instruments on one USB 2.0 hub** (two HMC8012, two HMC8042, owner's PC NTNU09667) ran exactly as fast
  polled together as alone, also with both meters streaming every reading at 200/s and with four BMP screenshots
  (1 MB) at once (lab-setup.md, "Four instruments on one USB hub"). A hub is fine for a bench of these instruments.

## Which to use

- **For the tool without anything installed: USB VCP.** It works with Windows' own driver and the browser's Web
  Serial, and it is about 20 times faster per query than the LAN. It is phase B1's route (plan.md).
- **For several meters, long distances, other rooms, or a meter that should stay isolated from the computer's
  ground: LAN** through the helper. 41 ms per query is plenty for 5–10 readings/s per meter, and one laptop reaches
  every meter on the switch.
- **USB TMC** is impractical on managed work PCs (no driver can be bound without full admin rights, see above). Use it
  only if WebUSB is wanted for a specific reason (status byte and SRQ, or an instrument that has TMC but
  no VCP, such as the ZNB8, SMB100A or N9322C): on Windows it means a driver swap per instrument (plan.md Q8).
- For **fast readings (FAST)**, polling never sees more than about 10 new values per second on any link (the remote
  value follows the display), so VCP's speed buys low latency and room for other queries, not more readings. The
  undocumented `DATA:STREAM 1` sends every reading (about 200/s at FAST) over **any** link, LAN included (hmc8012.md). The meter's own logger (`DATA:LOG`, up to 50 000 samples, read back with
  `DATA:DATA?`) catches every reading on any link (documented, research-rs.md §1.4–1.5).

## Things that are the same on every link

- The SCPI commands, replies, terminator (LF) and IEEE 488.2 blocks are the same (every command of the campaign in
  [hmc8012.md](hmc8012.md) behaved the same on both); only the transport differs, so a
  driver is written once (plan.md D1).
- The screenshot takes about 1 s (PNG) or 1.8 s (BMP) on every link: the meter's time to make the picture, not the
  transfer. A live screen view is about one frame per second on any link, and each frame holds the only session.
- An unknown query gets no reply on any link (measured on both): use per-command timeouts and `SYST:ERR?`.
- SCPI load can leave gaps in the meter's own logging (documented): poll gently while it logs.
- `SYST:LOC` at the end of a session gives the front panel back.
- **A cut-off reply poisons the next command.** When a reply is not read to its end (a screenshot read that was
  abandoned, a closed page), the meter keeps sending or holding the rest; the next command then gets
  `-410,"Query INTERRUPTED"` in the error queue, and the next read may return the old bytes. Measured over VCP
  after the browser test stopped mid-screenshot. After any timeout or cancel a driver must drain the input until it
  is quiet, then read `SYST:ERR?` until `0,"No error"`, before the next command (TMC also has a device clear).
- **A reply's terminator may come in a later chunk** than the reply (a block's trailing LF came separately in Edge):
  the reader must skip a leading CR/LF, never assume a chunk is a whole reply.

## Pitfalls by link

- **LAN:** with no DHCP server the meter takes a link-local address (169.254.x.x) that may change after a restart;
  both meters announce the same mDNS name, so tell them apart by `*IDN?` serial. A meter that is off or restarting
  looks like one whose session another program holds (connect waits). Keep the session open only while needed.
- **USB VCP:** the COM port number can change between USB sockets and computers; the serial number (`VCP029645241`)
  in the USB descriptor identifies the meter to Windows, but Web Serial shows only vendor and product, so two
  identical instruments look alike in the page until it asks `*IDN?`. A COM port opens in one program at a time
  (a second open is refused), so the tool and another program cannot share an instrument. The baud rate setting is ignored by the CDC port. Unplugging ends the session at
  once; the serial monitor's reconnect logic (`lib/serial/port.ts`) handles that.
- **USB TMC:** needs a driver. WinUSB (WebUSB) and VISA cannot share the instrument: the driver swap must be undone
  to use VISA tools again. Switching the meter between VCP and TMC gives a different USB device to Windows (other
  class, other serial string), so the two modes keep separate drivers.
- **Switching modes:** the meter has one active interface, so switching to USB takes it off the LAN, and back.
