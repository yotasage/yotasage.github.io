# Lab bench: the owner's instruments and what was measured on them

What is on the owner's bench, how it is connected, and what was measured on the real instruments. Facts here are
measured unless marked otherwise; vendor documentation is in [research-rs.md](research-rs.md),
[research-others.md](research-others.md) and [research-browser.md](research-browser.md).

## Instruments

| Instrument | Kind | Connected | Notes |
| --- | --- | --- | --- |
| R&S HMC8012 ×2 | 5¾-digit DMM | LAN, Netgear GS108T switch (2026-12-11); USB VCP through a 4-port hub (2026-12-14) | Measured 2026-12-11 and 2026-12-14, see below |
| R&S HMC8042 ×2 | 2-channel power supply, 32 V / 5 A / 50 W per channel | USB VCP through the same hub (2026-12-14) | Measured 2026-12-14: [hmc8042.md](hmc8042.md) |
| R&S ZNB8 | VNA | not yet | |
| R&S SMB100A | RF signal generator | not yet | |
| R&S HMF2525 | function/arbitrary generator | not yet | The rear interface module decides LAN/USB/GPIB |
| Keysight N9322C | spectrum analyser | not yet | |
| Aim-TTi EX752M | power supply | — | No remote interface per its manual (research-others.md); confirm on the rear panel |
| Aim-TTi EL302RT | power supply | — | No remote interface found (only the EL302P has RS-232); confirm on the rear panel |
| PicoVNA 108 | USB VNA | not yet | Vendor software and DLL only (see research) |
| Tektronix RSA306B | USB 3 real-time spectrum analyser | not yet | Vendor API only (see research) |
| R&S RTB2004 | oscilloscope | not yet | Not in the owner's list for this tool; used with the plotter |

## The instrument network (2026-12-11)

- The meters and the laptop are on a Netgear GS108T switch with **no DHCP server**. Every device took a link-local
  address (169.254.0.0/16): the laptop's USB Ethernet adapter "Ethernet" is 169.254.48.29, the meters are below.
  Link-local addresses work without any setup, but an instrument may pick another one after a restart or a clash;
  find them again with discovery (below) or give the instruments fixed addresses (open question Q6 in
  [plan.md](plan.md)).
- The laptop is on the campus Wi-Fi at the same time. Probes bind to the Ethernet adapter's address so no
  broadcast reaches the campus network.

| Serial (`*IDN?`) | Address | Firmware (`SYST:VERS?`) |
| --- | --- | --- |
| 029645241 | 169.254.202.128 | 01.207 (`01.207-02.430-03.730`) |
| 029970603 | 169.254.16.32 | 01.207 (`01.207-02.430-03.730`) |

Tell the meters apart by the serial in `*IDN?`, never by mDNS name: both announce the same name
("Rohde&Schwarz HMC8012 - 000000000", hostname `R-HMC8012-00000.local.`, the serial field is zeros), so the second
gets "(2)" and the host name clashes.

## What the HMC8012 does on the LAN (measured)

**Discovery** (`probe/discover.mjs`): both answer a VXI-11 portmapper broadcast (UDP 111, GETPORT for program
0x0607AF → core port 1024) and mDNS queries for `_lxi._tcp` and `_http._tcp`. No `_scpi-raw._tcp` and no
`_vxi-11._tcp` service records were seen. A browser can do none of this (no UDP); it needs the helper.

**Open TCP ports** (nmap connect scan, top 300 + 5025): 80 (HTTP), 111 (rpcbind), 1024 (VXI-11 core), 1025 (not
identified, probably VXI-11 abort), 5025 (raw SCPI). No HiSLIP (4880) was seen.

**Raw SCPI on 5025** (`probe/scpi.mjs`, `probe/rate.mjs`):
- `*IDN?` → `HAMEG,HMC8012,<serial>,01.207` (the manufacturer field still says HAMEG; the LXI page says
  Rohde&Schwarz). Commands and replies end with LF.
- **About 41 ms per query**, median 41.6 ms, max about 65 ms over 50 polls, with or without `TCP_NODELAY`. That is
  at most about 22 queries per second on one connection; the delay is in the meter, not in Nagle.
- At the meter's "Slow" ADC rate a new reading arrives about **5 times per second**: 90 `FETC?` polls in 4 s
  gave 20 changes. Polling faster only repeats the last value; a logger must drop repeats or pace to the ADC rate.
- **An unknown or unsupported query gets no reply at all.** The meter only puts `-113,"Undefined header"` in its
  error queue. A driver must use a short timeout on queries it is unsure of and then read `SYST:ERR?`, or the
  session hangs until the timeout. Undefined on this firmware: `TRIG:SOUR?`, `SYST:COMM:LAN:DHCP?`,
  `SENS:VOLT:DC:NPLC?`, `VOLT:DC:NPLC?`, `SENS:NPLC?`, `SENS:VOLT:DC:RES?`, `SENS:RATE?`, `VOLT:DC:RATE?`,
  `SENS:VOLT:DC:RATE?`, `SENS:ADC:RATE?`, `CALC:STAT:COUN?`, `CALC:STAT:AVER?`. (The research names the right
  ones; see research-rs.md.)
- Answered: `CONF?` → `"VOLT,4.0000000E+01"`, `FUNC?` → `"VOLT"`, `SENS:VOLT:DC:RANG?` → `4.00000000E+01`,
  `FETC?` → `-5.77011919E+00`, `TRIG:MODE?` → `AUTO`, `CALC:FUNC?` → `NULL`, `DATA:LOG:STAT?` → `1`,
  `DATA:LOG?` → `1`, `DATA:LOG:MODE?` → `UNL`, `DATA:LOG:INT?` → `0.0E+00`, `HCOP:FORM?` → `BMP`.
- **Screenshot:** `HCOP:DATA?` returns an IEEE 488.2 definite block (`#6268854…`) holding a **320×280, 24-bit BMP**
  (268 854 bytes) in **about 1.8 s**. `HCOP:FORM PNG` is accepted (no error) and gives a **PNG of about 7.8 kB in
  1.0–1.07 s** (four grabs on two meters). The time is the meter making the picture, not the transfer, so a live
  screen view over LAN is **about one frame per second** at best, and every frame holds the session (D4) for a
  second, delaying readings. The picture shows the full screen: the reading, range, the status line (Slow, Trig'd,
  Local, Log, LAN), the statistics panel, soft keys and any open dialog. (`HCOP:FORM` was set back to `BMP` after
  the test.)
- **The error queue outlives the session.** Errors caused in one session are still there in the next; a driver
  should read `SYST:ERR?` until `0,"No error"` on connect (reading clears them; it changes nothing else).
- **A meter that is off or starting looks like a busy one.** Once, 029645241 accepted no session for about a
  minute: the owner had switched it off by accident with the front power button while plugging in a USB cable.
  From the laptop that looked the same as a session held by another program (connect waits, then times out). The
  tool must say plainly "the instrument does not answer: off, starting, or held by another program" and retry,
  never hang. After the restart its logging was off and the screen showed the storage dialog.
- **Polling can disturb the meter's own logging.** The user manual warns that "gaps in the logging may occur" under
  high SCPI load (research-rs.md §1.4). The probes polled at about 22 queries/s for a few seconds and took
  screenshots while both meters logged, so today's logs may have small gaps. The tool must poll gently (at the ADC
  rate, not faster) while an instrument logs on its own, and say so.
- **One remote session at a time, across protocols.** While a raw-socket session on 5025 is open:
  - a second TCP connection to 5025 is not refused but waits; it is accepted about 0.2 s after the first one closes
    and then answers normally;
  - VXI-11 `create_link` fails with error 3 ("device not accessible").

  So the bench tool (through the helper) must own the one session per instrument and share it between polling,
  screenshots and the visitor's commands with a command queue; while it holds the session no other program can talk
  to the meter, and a program that holds it blocks the tool. Closing the session promptly matters.
- **VXI-11 alone** (`probe/vxi11.mjs`): `create_link` to `inst0` gives `maxRecvSize` 1024, and `*IDN?` takes
  49 ms, about the same as the raw socket.
- **Web server on port 80:** an LXI identification page (`index.html`, `settings.html`, `security.html`: model,
  serial, MAC, address, firmware, LXI 1.4 Core 2011, "Device Address String" `TCPIP0::<ip>::5025::SOCKET`). No
  screen view and no remote control on it, and no CORS headers. An HTTPS page could not read it anyway (mixed content).

**Front-panel state seen during the tests:** both meters were logging to their own memory (`DATA:LOG:STAT?` = 1,
unlimited, interval 0) and in DC volts, 40 V range, "Slow". The probes sent queries only, plus `HCOP:FORM PNG`/`BMP`
on each meter for the screenshot test. Logging went on until 029645241 was switched off by accident (about 14:45,
meter time); the file it was writing (B0007.CSV) was left empty. The
remote session put "LAN" in the status line; the meters stayed in local control (no `SYST:REM`).

## Probe scripts

Zero-dependency Node scripts in [scripts/harness/bench/probe/](../../scripts/harness/bench/probe/README.md), used
for the measurements above. They only read (queries), except that `scpi.mjs` sends whatever it is given.

## USB (2026-12-11)

- The owner set 029645241's interface to USB on the front panel (SETUP → INTERFACE). The HMC8012 has **one active
  remote interface**: after the change it no longer answers ping or SCPI on the LAN. The USB mode is VCP or USB-TMC,
  chosen in the same menu (research-rs.md §1.1).
- **USB-TMC mode** (the cable had been unplugged at first): the meter enumerates as `USB\VID_0AAD&PID_00FF\029645241`
  (vendor 0x0AAD Rohde & Schwarz, product 0x00FF, revision 0x1304, device description "HMC8012", the USB serial
  number is the instrument serial). Its interface is class **0xFE / subclass 0x03 / protocol 0x01** (USBTMC with
  USB488), as WebUSB can claim. Windows shows it with **problem code 28, no driver**: this laptop has no VISA, and
  Windows has no inbox USBTMC driver. So neither VISA tools nor WebUSB can use it until a driver is bound (WinUSB for
  WebUSB, plan.md Q8; a VISA install for VISA tools).
- **VCP mode** (SETUP → INTERFACE → USB → VCP): the meter enumerates as `USB\VID_0AAD&PID_00FF\VCP029645241`
  (same vendor and product IDs, revision 0x0100, the serial prefixed with `VCP`), class **0x02 / 0x02 / 0x01 (USB
  CDC ACM)**. Windows 11 binds its **inbox `usbser` driver** at once: "USB Serial Device (COM9)", no R&S driver
  needed. That is what Web Serial uses.
- **SCPI over VCP** (PowerShell `System.IO.Ports.SerialPort`, 115200 8N1, LF; the baud rate is not used by a CDC
  port): `*IDN?` in 7 ms, other queries in **1–5 ms**. 50 `FETC?` in 141 ms: **about 350 queries/s, median 2.1 ms**,
  max 14 ms (about 20 times faster than over LAN). New readings still come at the ADC rate (SLOW).
- **Web Serial in Edge** (probe page `browser/index.html`, Chromium 159): the port is offered with
  `usbVendorId` 0x0AAD and `usbProductId` 0x00FF; 200 `FETC?` in 630 ms, **318 queries/s, median 2.4 ms**, max
  37 ms; 4.8 new readings/s (SLOW); BMP screenshot 268 854 bytes in 1.76 s. The test then stopped on the page's own
  bug (a block's LF in a later chunk) with `HCOP:FORM PNG` set; the meter kept the unread PNG, and the next commands
  gave `-410,"Query INTERRUPTED"` twice. Fixed by sending `HCOP:FORM BMP` again and reading the error queue empty
  (interfaces.md, "Things that are the same").
- **Screenshots over VCP:** BMP 268 854 bytes in 1.86 s (as over LAN), PNG about 7.3 kB in 1.0–1.06 s (three
  grabs). The screenshot time is the meter, not the link. The block has one trailing LF. `HCOP:FORM` set back to BMP;
  `SYST:ERR?` clean; `SYST:LOC` at the end.
- **USB TMC with WebUSB: not possible on this laptop.** The owner tried to bind WinUSB in Device Manager (Update
  driver → Let me pick → Universal Serial Bus devices → WinUsb Device) and the NTNU-managed laptop refused: the
  account's admin rights do not cover it. The meter stayed in TMC mode with no driver (problem code 28) until the owner
  switched it to LAN and later back to VCP for the command campaign. See interfaces.md for other ways to test it.

## Clocks (2026-12-11)

- `SYST:DATE?` → `2026,12,11`, `SYST:TIME?` → `15,19,2` (local time, whole seconds, no leading zeros). Set with
  `SYST:TIME h,m,s` (and `SYST:DATE y,m,d`). The meter's clock stamps its own log files.
- Measured with `probe/clock.mjs` (polls `SYST:TIME?` and times the tick-over of the seconds against the PC's
  Windows-synced clock, about ±0.02 s): before, 029645241 was 1.64 s and 029970603 11.25 s behind the PC.
- Set both at once (`clock.mjs set`): `SYST:TIME` sent to both 30 ms before a whole PC second, neither logging.
  After: **+0.009 s and +0.017 s** against the PC, **0.008 s apart**. Setting the time restarts the meter's
  sub-second count, so a clock can be set to within a few tens of milliseconds even though it shows whole seconds.
- The clocks drift (029970603 had drifted 11 s since it was last set; the rate is unknown). Re-measure with
  `clock.mjs measure` before a run where the timestamps of two meters are compared. Never set a clock while the
  meter logs: the log's timestamps would jump.

## Command campaign (2026-12-11)

Every documented command and some undocumented ones were run on both meters at once, 029970603 over LAN and
029645241 over USB VCP, with the owner's leave (neither logging, nothing critical connected). Results:
[hmc8012.md](hmc8012.md). Afterwards both meters were checked against their saved settings and screens and put
back: DC V 40 V manual range, SLOW, AUTO trigger, null on with the owner's offsets (0.3930 mV on 029970603, 0.4410 mV
on 029645241), log file names on the stick (`A0006.CSV`, `B0005.CSV`), beeper on, screenshot format BMP, local
control. The USB sticks were only read (A0–A2, B0–B2 unchanged); the test logs went to internal memory and were
deleted.

## USB stick logging test (2026-12-11, owner's leave; the owner has backups)

`probe/logtest.ps1` on both meters: three 400-reading logs to the stick (no load, polling, polling and screenshots)
showed no gaps (hmc8012.md). After the test files were deleted with `DATA:DEL`, **every file command on both meters
answered `-257,"File name error"`** and `DATA:LIST? EXT` reported "No Logging Files found", also for the owner's
A0–A2 / B0–B2 (hmc8012.md, rule 0). Stick B, read on the PC afterwards (read only): B0.CSV 3 361 187 B, B1.CSV 8 296 197 B, B2.CSV 3 019 094 B (as
before), `record-2026-12-11-072357.csv` (not from the meter), and the test log BT5.CSV (60 rows, written while the
meter refused to read files); BT6/BT7 deleted as intended. So the meter's file access is stuck, not the files.
A second check of stick B by the owner's other session: SHA-256 of B0–B2 unchanged since about 15:10, both FAT copies
agree, nothing cross-linked, no lost clusters; B2.CSV is that session's recovery of the B0007.CSV log lost in the
accidental power-off (written back by it on the PC at 15:03, in the meter's format). **BT6 and BT7 left no trace on the
stick, not even deleted directory entries**, although the meter had logged them to `EXT`, listed them and read them
back in full before `DATA:DEL`: the meter may keep stick writes in memory until some later point. Stick A, read on the PC (read only, Windows: FAT32,
Healthy): A0.CSV 3 392 533 B / 141 046 rows, A1.CSV 8 300 038 B / 345 883 rows, A2.CSV 3 044 416 B / 126 866 rows
(start 07:42:23), each with the meter's header and a whole last row, as the meter reported in the morning;
`WFMSS01_VIS.CSV` (not from the meter); and the test log BT5.CSV (60 rows), no BT6/BT7. **Both sticks are intact.**
With the sticks back in their meters, stick commands worked again at once; after a front-panel power cycle the
internal memory's `-257` was gone too. The power cycle reset the meters to auto range and null off (hmc8012.md, "The
state after a power cycle"); at the owner's request all of the morning's settings were then
set again over SCPI and read back: 25 of 25 match the 15:27 snapshot on both meters (40 V manual range, null offsets
0.3930 / 0.4410 mV, SLOW, AUTO trigger, log files `A0006.CSV` / `B0005.CSV` on the stick, beeper on, BMP). The meters' other settings were restored (null offsets,
range, rate, log file names `A0006.CSV` / `B0005.CSV`).

## Reproducing the stuck file access (2026-12-11 16:20, owner's request)

`probe/repro-del.ps1` on both meters: after one internal and two stick deletes everything worked; the third stick
delete (BT8.CSV) made the stick stuck on both meters. A front-panel power cycle, with the sticks left in, made stick
access work again (A0 141 046, A2 126 866, B0 140 074, B2 125 846 rows; BT6–BT8 gone, BT5 left from before). The
morning's settings were set again afterwards and verified (25 of 25 on both meters).

## Four instruments on one USB hub (2026-12-14)

On the owner's PC **NTNU09667** (Windows 11 Education, Intel USB 3.10 xHCI), all four instruments were on one
"Generic USB hub" (vendor 0x2148, product 0x7022, a USB 2.0 hub on root port HS03), each in USB VCP mode with
Windows' inbox `usbser` driver:

| COM | Hub port | Instrument | Serial | USB product | Firmware |
| --- | --- | --- | --- | --- | --- |
| COM9 | 4 | HMC8012 | 029645241 (stick B on 2026-12-11) | 0x00FF | 01.207 |
| COM12 | 2 | HMC8012 | 029970603 (stick A) | 0x00FF | 01.207 |
| COM10 | 1 | HMC8042 | 029979945 | 0x0135 | 01.303 |
| COM11 | 3 | HMC8042 | 029979958 | 0x0135 | 01.303 |

COM numbers are per computer and per USB socket: on the laptop of 2026-12-11 029645241 was COM9 too, and COM11 is
the owner's Pico 2 in the serial monitor's docs (docs/serial-monitor/test-files.md) on another machine. The tool
identifies an instrument by `*IDN?`, never by its COM name. Measured by `probe/hub.ps1` (results
`2026-12-14-hub.txt`):

- **The hub costs nothing.** Polling each instrument alone and all four at once gave the same: HMC8012 `FETC?`
  346–356/s (median 2.1 ms, p99 24–26 ms, max 36–39 ms), HMC8042 `MEAS:VOLT?` 418–430/s (median 2.0–2.1 ms, p99
  9–11 ms, max 85–102 ms), no missed reply.
- **Both meters streaming every reading** (`DATA:STREAM 1` at FAST): 1 000–1 040 values in 5 s each (200–208/s),
  also while both supplies were polled at full rate, which kept their 413–418/s. The only malformed value was the
  one cut off by `DATA:STREAM 0` (its rest came after, in the drained tail).
- **Screenshots at once:** four PNGs at once took 0.89–1.0 s each, four BMPs (4 × 269 kB) 1.68–1.82 s each, the
  same as one alone. The instruments' time to draw the picture, not the bus, sets it.
- **One program per port:** a second open of an open COM port is refused by Windows ("access denied"). The bench
  tool, the serial monitor or a vendor program cannot share an instrument; whichever opens it first holds it.
- **Web Serial cannot tell two identical instruments apart:** `getInfo()` gives only the vendor and product
  (docs/serial-monitor/research-platform.md), so the two HMC8012s (0x0AAD/0x00FF) and the two HMC8042s
  (0x0AAD/0x0135) look alike. The tool asks `*IDN?` after opening a port and keys everything on the serial. Their
  USB serial numbers (`VCP<serial>`) mean the browser keeps the grants across reloads (same document).

**Clocks on 2026-12-14 20:00** (tick-over of `SYST:TIME?`, ±4 ms): 029645241 **+15.716 s**, 029970603 **−6.116 s**,
HMC8042 029979945 −7.642 s, 029979958 −8.995 s, all against the PC's Windows-synced clock. The two meters had been
set to within 0.02 s of the laptop on 2026-12-11 15:19; if nobody set them since, that is +57 and −22 ppm over 3.2
days (the owner may know whether they were set or power-cycled since). Re-measure before comparing two instruments'
timestamps. The HMC8042s' `SYST:TIME?`/`SYST:DATE?` work although their manual does not list them.

**Clocks set on 2026-12-14 20:43:47** (owner's request, `probe/set-clocks.ps1`: none was logging; `SYST:DATE`, then
`SYST:TIME` sent to all four 2 ms before a whole PC second): after, 029645241 +0.000 s, 029979945 −0.003 s,
029979958 +0.003 s, 029970603 +0.004 s. **Drift rates** from the offsets at 20:00 and 20:43 (±4 ms each, so about
±2 ppm): 029645241 **+76 ppm** (+6.6 s a day; it had gained 15.7 s since 2026-12-11, about +57 ppm, so it was
probably not set in between), 029970603 **−25 ppm**, HMC8042 029979945 −33 ppm, 029979958 −14 ppm (−44 ppm over
8 minutes between the pair runs, ±17 ppm). The two meters drift apart by about 100 ppm, 9 s a day: timestamps of two
instruments drift seconds apart within a day of setting the clocks. The INL & DNL clock fit gave −2.04 ppm between
the owner's A3/B3 logs; why that differs so much from these rates is open (temperature, or how those logs were made).

**What was changed and put back:** each HMC8042's whole state was read first (`results/2026-12-14-backup/`, and a
backup in each test's own record), every test ended with master off and every setting written back, and the state
read again: every setting matched the backup after each test (the first dry run hit a restore bug, found by that
check and put right at once with `probe/hmc8042-restore.ps1`). The master outputs were off before and after. The
meters only had their ADC rate set to FAST and back to SLOW for the stream test; their 25 settings matched before
and after. Left behind: the test logs on the HMC8042s' sticks (hmc8042.md, "Logging and files"), the logging menu
open on 029979958's screen (MENU OFF closes it) and the supplies' front-panel statistics.

## The owner's settings (to put back after any test)

Both meters, as the owner uses them (snapshot 2026-12-11 15:27, set again and verified after every test since):
DC V, **40 V manual range**, **null on** with the meter's own offset (**029970603: 3.930E-04 V**, **029645241:
4.410E-04 V**; the offsets were measured by the owner and do not survive a power cycle), ADC SLOW, trigger AUTO
(count 1, interval 0, level 0, CONT), `CALC:FUNC NULL`, statistics off, auto zero off, beeper on, screenshot BMP,
logging off with the next log set to the stick, CSV, unlimited, count 1, time 1, interval 0, log file
**`A0006.CSV`** (029970603) / **`B0005.CSV`** (029645241), `*ESE`/`*SRE` 0. Set and check all 25 with
`scripts/harness/bench/probe/owner-settings.ps1` (no `CONF`, no file commands; since 2026-12-16 it sends only what differs and never sets the null, which is taken at the panel with the input shorted: hmc8012.md rule 6).

## State at the end of 2026-12-14

- **Late 2026-12-14:** the clocks of all four set from the PC at 20:43:47 (above). The streaming checks froze
  029979958's USB interface (no stick, hmc8042.md rule 12); the owner power-cycled both supplies, 029979958 came
  back with an older saved state (rule 13) and was put back from its backup and checked; 029979945 matched its backup.
  Both supplies: master off, the owner's set values and armed channels. A stick log of 029979945 with its outputs
  off recorded about 12.5 V on both channels' terminals (rule 14): asked the owner whether the DUT feeds them.

- All four instruments on USB VCP through the hub on NTNU09667 (table above), not logging, local control, master
  outputs off, every setting as found. A stick in each HMC8042: 029979958's holds the files of
  HMC8012 029645241's stick B (B0–B3, BT5, …), so it is stick B or a copy; whether the meters have sticks was not
  checked. The 560 Ω tests (supply 029979958 CH1, meter 029970603) ended at about 20:38; the owner then
  connected the DUT again, and from then on the instruments are not to be changed (owner, 2026-12-14). The meters still have the owner's settings (null 4.410E-04 V on
  029645241, 3.930E-04 V on 029970603, 40 V range, SLOW), with the next log files `B0008.CSV` (029645241) and
  `A0005.CSV` (029970603).

## State at the end of 2026-12-11

- **029970603**: LAN, 169.254.16.32 (link-local; find it again with `probe/discover.mjs`), stick A in the front
  port (A0–A2, `WFMSS01_VIS.CSV`, and the test leftover BT5.CSV).
- **029645241**: interface **USB VCP** (switched by the owner for the tests; it was on LAN, 169.254.202.128, in the
  morning), COM9 on the owner's laptop, stick B (B0–B2, `record-2026-12-11-072357.csv`, BT5.CSV).
- Both: firmware 01.207, the owner's settings above, clocks set from the laptop at 15:19 (within 0.02 s), not
  logging, local control.
- The owner's laptop: NTNU-managed Windows 11, no admin rights for drivers, one USB-A port, Edge; Node 26 and
  Windows PowerShell 5.1 run every probe with nothing installed (no Python serial package, no VISA).

