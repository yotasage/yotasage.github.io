# Lab bench: research on the other instruments

Vendor documents read on 2026-12-11 for the instruments that have no R&S sibling in [research-browser.md](research-browser.md):
Keysight N9322C, Aim-TTi EX752M and EL302RT, PicoVNA 108, Tektronix RSA306B, and (briefly) the R&S RTB2004.
Nothing was run on an instrument; this is reading only. Page numbers are the printed page numbers of each guide.
**Unconfirmed** marks anything not seen in a vendor document. The browser routes (Web Serial, WebUSB, local helper) are
argued in [research-browser.md](research-browser.md); this file only says which route each instrument can use.

## Summary

| Instrument | Remote interface | Protocol | Browser direct? | Needs the native helper? |
| --- | --- | --- | --- | --- |
| Keysight N9322C | USB and LAN | SCPI; USB is USBTMC, LAN is reached through VISA (raw socket port **not documented**) | WebUSB only with a WinUSB driver swap; no raw TCP in a page | Yes, for LAN (try TCP 5025, unconfirmed) |
| Aim-TTi EX752M | **None** | Front panel only | No | No (nothing to talk to) |
| Aim-TTi EL302RT | **None** (the datasheet lists the RS-232 model EL302P as a separate "related model") | Front panel only | No | No |
| PicoVNA 108 | USB, but only through Pico's software or DLL | PicoVNA 5: SCPI on TCP 5025 on the PC; older: 32-bit COM DLL | No (proprietary USB protocol, host does the maths) | Yes, and the PicoVNA software must run |
| Tektronix RSA306B | USB 3.0 | RSA API (DLL), or SignalVu-PC SCPI through TekVISA | No (not practical, see section 5) | Yes, a bridge on the PC |
| R&S RTB2004 | LAN, USB device port (mode TMC, VCP or MTP) | SCPI; raw socket 5025, VXI-11 1024, USBTMC, USB VCP | Yes in VCP mode (Web Serial) or TMC mode (WebUSB, driver swap) | Only for LAN |

## 1. Keysight N9322C basic spectrum analyser

**Document read:** "Agilent N9322C Spectrum Analyzer Programmer's Guide", part number N9322-90023, First Edition,
October 2012, valid for firmware A.04.20 or later (cover page, p.ii). Copy:
[xdevs.com mirror](https://xdevs.com/doc/HP_Agilent_Keysight/N9322C%20Spectrum%20Analyzer%20-%20Programmer%27s%20Guide%20N9322-90023%20%5B222%5D.pdf).
Keysight's own page for document 9018-04273 is the N9342C/43C/44C guide, not this one, so do not cite it for the N9322C.
No newer Keysight edition was found (unconfirmed that none exists).

### Connection

- The guide says the analyser has a USB and a LAN port (Ch.1 "Remotely Operating the Analyzer", p.2).
- **USB:** needs no extra driver beyond the Agilent IO Libraries Suite; Windows shows it as "USB Test and Measurement
  Device" (p.3-5). That is the USBTMC class. The guide does not say USBTMC or USB488 in words; the class name is an
  inference from that device name.
- **LAN:** set the address on the instrument with `SYS > Setting > IP Admin > IP address > Apply`, then add it in Agilent
  Connection Expert (p.6-7). The same settings can be set remotely: `:SYSTem:PORT:IP:ADDRess "<ip>"`,
  `:SYSTem:PORT:IP:ADDRess:TYPE STATIC|DHCP`, `:SYSTem:PORT:IP:APPLy` (p.58-59).
- **Raw socket, VXI-11, port number: not stated anywhere in this guide** (a search for socket, 5025, VXI, inst0, TCPIP
  found only the Connection Expert steps and generic VISA text). The guide only shows VISA (`viOpen`, `viPrintf`; Ch.4
  "Programming Example", p.31-47). Keysight's general rule is that its instruments use port 5025 for SCPI socket services
  ([Keysight, "Direct instrument connection using LAN"](https://www.keysight.com/hk/en/lib/resources/user-manuals/direct-instrument-connection-using-lan-572739.html)),
  and the sibling N9320B guide has sections "Using Socket to Send Commands" and "Using Telnet to Send Commands"
  ([N9320B Programmer's Guide, contents](https://www.keysight.com/jp/ja/assets/9018-02757/programming-guides/9018-02757.pdf)).
  **Unconfirmed:** that the N9322C accepts raw SCPI on TCP 5025. Test it once on the real instrument before building on it.
- ESA compatibility: the guide only mentions "optional programming compatibility modes" in general (p.9 and p.1) and does
  not name ESA or any other analyser. **Unconfirmed:** any ESA-style command set.

### Commands (from the guide's Command Reference, Ch.5)

| Task | Command | Page |
| --- | --- | --- |
| Identify | `*IDN?` returns `Agilent Technologies, N9322C, 45310116, A.04.20` (manufacturer, model, serial, firmware) | 51 |
| Reset | `*RST` (same as `:SYSTem:PRESet` plus `*CLS`) | 52 |
| Wait for done | `*OPC?` returns `1` when pending work, such as a sweep, is complete | 51 |
| Error queue | `:SYSTem:ERRor[:NEXT]?` | 56 |
| Centre, span | `[:SENSe]:FREQuency:CENTer <freq>`, `:FREQuency:SPAN <freq>`; also `:FREQuency:STARt`, `:FREQuency:STOP` | 71-74 |
| RBW, VBW | `[:SENSe]:BANDwidth[:RESolution] <freq>` (10 Hz to 3 MHz, rounds up to the nearest value; example `:BAND 1 kHz`), `:BWID:AUTO ON`, `:BANDwidth:VIDeo` | 80 |
| Sweep time | `[:SENSe]:SWEep:TIME <time>` | 86 |
| Continuous or single | `:INITiate:CONTinuous OFF|ON`; `:INITiate[:IMMediate]` runs one sweep and is ignored while continuous is ON | 101-102 |
| Trace data | `:TRACe[:DATA]? TRACE1` (TRACE1 to TRACE4) returns the displayed trace | 83 |
| Trace format | `:FORMat[:TRACe][:DATA] ASCii|REAL`; ASCii is comma separated, REAL is "4 bytes length float without comma" | 83 |
| Marker peak and readout | `:CALCulate:MARKer1:STATe ON`, `:CALCulate:MARKer1:MAXimum`, `:CALCulate:MARKer1:X?`, `:CALCulate:MARKer1:Y?` | 94-100 |
| Files | `:MMEMory:CATalog? "C:\"`, `:MMEMory:DATA? "<file>"` (file as definite-length block), `:MMEMory:STORe`, `:MMEMory:DELete` | 65-67 |
| Tracking generator (option TG7 only) | `:INSTrument TGENerator`, then `:OUTPut[:STATe] OFF|ON` | 212 |

### Minimal sequences

- **Identify:** `*IDN?`, then `:SYSTem:ERRor?` until empty.
- **Single sweep and read the trace:** `:INITiate:CONTinuous OFF`, `:INITiate`, `*OPC?` (blocks until the sweep ends),
  `:FORMat:TRACe:DATA ASCii`, `:TRACe:DATA? TRACE1`. The guide's own sequence is the same idea (p.101-102, p.51, p.83).
- **Frequency axis for the trace:** the guide does not say how many points a trace has or that the points are spread
  evenly from start to stop. **Unconfirmed;** read `:FREQuency:STARt?` and `:FREQuency:STOP?` and count the values returned.
- **Safe output control:** the analyser has no output unless option TG7 is fitted. Never send `:OUTPut:STATe ON`
  unprompted; query `:OUTPut:STATe?` first.

### Screenshot

- **No screen-capture command (`HCOPy`, `:DISPlay:...:DATA?`) is in the command reference.** (The words "screen" and
  "HCOP" appear only in `:SYSTem:SCReen:BRIGhtness`.)
- What is there: `:MMEMory:STORe` accepts file types including `JPG|BMP` in its description (p.66, the line is garbled in
  the PDF text), the copy example uses `"C:\N932X.jpg"` (p.65), and `:MMEMory:DATA? <file>` reads a file back as a
  definite-length block (p.66). So the likely route is: save a JPG on the instrument, read it with `:MMEMory:DATA?`,
  delete it. **Unconfirmed:** the exact `STORe` argument for a screen image, and the file name the instrument expects.
  Try on the real instrument, one command at a time, and read `:SYSTem:ERRor?` after each.

### Quirks and reach

- 2012 firmware. The guide says "REAL is 4 bytes length float without comma" and does not say whether a `#` block header
  comes first or the byte order. **Unconfirmed;** inspect the first bytes of a real reply.
- Single-session behaviour, busy handling and timing are not documented. Treat as unknown and measure.
- **From a page:** nothing directly. USB (USBTMC) could work with WebUSB only after swapping Windows' driver for WinUSB
  ([research-browser.md section 2](research-browser.md)). LAN needs the helper unless the port is a plain TCP socket and
  a helper proxies it.

## 2. Aim-TTi EX752M and EL302RT

**Both have no remote interface.** This is firm for the EX752M and strong for the EL302RT.

### EX752M

- Meaning of "M": "Multi-Mode". The manual says it "operate[s] as a dual power supply with two independent and isolated
  outputs, or as a single power supply of double the power" (modes A, B, C) ([EX752M Instruction Manual, Issue 9, Introduction](https://resources.aimtti.com/manuals/EX752M_Instruction_Manual-Iss9.pdf)).
- The manual's contents are: Specification, Safety, EMC, Installation, Connections, Operation, Maintenance. There is no
  remote-control chapter and no interface in the Specification. The Connections section begins "All connections are
  made from the front panel" (same document, p.1 and Connections page). Output on/off is a front panel electronic
  switch, and voltage and current are set by coarse/fine and logarithmic knobs (Specification, Operation).
- Issue 9 was read; the site also lists Issue 11 ([aimtti.com](https://aimtti.com/resources/ex752m-instruction-manual-issue-11)).
  Unconfirmed that Issue 11 changes this; a 300 W manual-only supply is not expected to gain an interface.
- The Aim-TTi datasheet says the EL-R and EX-R datasheet "also covers EL302P, EX355P, EX752M"
  ([EL-R & EX-R Series datasheet](https://static.rapidonline.com/pdf/85-4566.pdf), cover). That only says the datasheet
  covers it, not that it has an interface.

### EL302RT

- From the datasheet's model table: EL302RT has **three** outputs, two at 0 to 30 V / 0 to 2 A and an auxiliary
  1.5 to 5 V at 2 A, 130 W. So "T" means triple (compare EL302RD, "D" for dual). What "R" stands for is not stated
  (unconfirmed; the datasheet says the R series added "four digit meters and switchable remote sensing").
- The datasheet says "EL-R series power supplies use classic analog controls for voltage and current" and lists
  "EL302P: 30V/2A model with RS-232 interface" as a **related model** ([datasheet](https://static.rapidonline.com/pdf/85-4566.pdf)).
  No EL-R page mentions RS-232, USB, GPIB or LAN.
- **The EL302RT's own instruction manual was not read** (the host blocked the fetch), so "no interface" rests on the
  datasheet, not on the manual's rear panel text. Confirm it on the unit.
- **How to tell on the rear panel:** the remote-capable EL302P has a 9-way D-type serial connector on the rear panel
  ([EL302P Instruction Manual, Iss11, "RS232 Connector"](https://resources.aimtti.com/manuals/EL302P_Instruction_Manual-Iss11.pdf)).
  If the EL302RT has no such connector (only mains, remote-sense and aux terminals), it is manual only. Sense terminals
  on the front are not a data interface.

### If the owner ever gets a remote-capable sibling (EL302P, for reference)

From the EL302P manual, "Remote Operation" and "Remote Commands" (p.6-7 of that manual):

- Isolated RS-232, 9-way D, 600 to 9600 baud set from the front panel, 8 data bits, no parity, 1 stop bit; works through
  a USB serial adapter and so through Web Serial.
- ASCII, case-insensitive, command ends with LF (0x0A), wait 10 ms after a command, replies end with CR LF.
- `V <nr2>` set volts, `I <nr2>` set current limit, `ON`, `OFF`, `V?`, `I?`, `VO?` actual volts, `IO?` actual amps,
  `OUT?`, `M?` (CV or CC), `ERR?`, `*RST`, `*IDN?`. The set values and output state are saved at power-down and restored
  at power-up, so a script must not assume the output is off after a power cycle.
- **Unconfirmed:** TTi's multi-output command style (`V1 12`, `I1 0.5`, `OP1 1`, `V1O?`) used by its PL/QL/MX families; it
  was not read here and is not in the EL302P manual.

### What the tool can do for these two

Nothing remote. A bench tool can show them as "manual instruments" (a notes or setpoint log typed by the owner), and
should not add placeholder control.

## 3. Pico Technology PicoVNA 108

**Documents read:** "PicoVNA Programmer's Guide", pvpg-3 (2020, for the PicoVNA 2 and 3 libraries)
([PDF](https://res.cloudinary.com/iwh/image/upload/q_auto,g_center/assets/1/26/Pico_VNA_Series_-_Programmers_Guide.pdf));
"PicoVNA 5 User's Guide", chapter "Remote Control and APIs" (copy hosted by dataTec:
[PDF](https://www.datatec.eu/media/de/18/e2/1702455917/Pico-PQ111-HB-1_DE_(1).pdf)).
The separate "API Programmer's Guide" the user guide points to was not found or read.

### Three control routes

1. **PicoVNA 2/3 COM DLL (legacy, 2017-2020).** "The control library is a 32-bit Windows COM DLL":
   `PicoControl2.dll` (PicoVNA 2 software, for the **106**) and `PicoControl3.dll` (PicoVNA 3 software, for the **108**);
   COM classes `PicoControl2.PicoVNA_2` and `PicoControl3.PicoVNA_3`. Windows 7, 8, 10, 32 and 64 bit; USB 2.0 port
   (Programmer's Guide pvpg-3, 1.3 System requirements, 2.1 Installing the software). A 32-bit DLL cannot be loaded by a
   64-bit process, so from 64-bit Python, Node or Chrome it needs a 32-bit host or a 32-bit helper. Calls return strings:
   - `FND()` searches "all available serial ports" and takes about three seconds, returns the serial number or 0 (3.2.1);
   - `Measure("S11"|"S21"|"S11+S21"|"All"|"Raw")` returns `"OK"` or `"Error"`, one sweep, needs a matching calibration (3.4.3);
   - `GetData(Para, MeasType, Pnt)`: `Para` S11, S21, S12, S22; `MeasType` real, imag, logmag, phase, swr, gd, td;
     `Pnt` 0 or less returns the whole sweep as a comma-separated string (3.6.1);
   - `GetInfo("FreqPlan")` returns start, stop, step, points, test level (3.7.1).
2. **PicoVNA 5 software, SCPI.** PicoVNA 5 supports both the 106 and the 108 ([Pico press release](https://press-ori.picotech.com/press-releases/picovna-5-a-game-changer-amongst-usb-instrument-software/en);
   runs on Windows, macOS, Linux, Raspberry Pi 3 and up). The user guide lists three interfaces: **API** (no PicoVNA
   software needed, "not possible to control the instrument via the API and the PicoVNA software simultaneously"),
   **SCPI** (through the running PicoVNA software), and read-only **binary data broadcasts** (user guide, "Remote Control
   and APIs").
   - The software "listens for SCPI commands on TCP port" (the digits are lost in the PDF text; its own examples use
     `netcat localhost 5025` and `TCPIP::127.0.0.1::5025::SOCKET`). A third-party driver says the server "can be set up
     in the settings menu (by default, it is enabled and running on port 5025)"
     ([pylablib PicoVNA](https://pylablib.readthedocs.io/en/latest/devices/PicoTech.html)).
     **Unconfirmed:** whether it listens on the LAN or only on loopback; every example uses localhost.
   - `*IDN?` returns `Pico Technology Ltd,PicoVNA-108,A0000.00000,5.2.4-0-0` (user guide's `*IDN?` entry).
   - Commands seen: `INIT` (single sweep), `ABORT`, `*TRG`, `*RST`, `*OPC?`, `SENSe:FREQuency:STARt|STOP`, `SENSe:BANDwidth`,
     `CALCulate:AVERaging`, `CALCulate:DATa <S11|S21|S12|S22>,<LOGMAG|MAG|PHASe|TD|REAL|IMAGinary|GD|VSWR|POLARlinear>`,
     `CALCulate:DATA:STIMulus?` (frequency axis), `FORMat ASCii|REAL [length]`, `FORMat:BORDer BIG|LITTLE`,
     `MARKer<M>:X`, `HELP`.
   - **`CALC:DATA` blocks until the sweep ends**; `INIT` then `CALC:DATA S11,LOGMAG` is the whole measurement. NaN is the
     string `nan` in ASCII. A second connection can send `ABORT` to release a blocked reader (user guide).
   - A working Python driver sends `:CALC:DATA{} S11,POLAR`, with `:FORMAT REAL`, `:FORMAT:BHEADER GPIB` and
     `:FORMAT:BORDER LITTLE`, and decodes little-endian float64 (pylablib `vna_scpi` source,
     [here](https://pylablib.readthedocs.io/en/latest/_modules/pylablib/devices/PicoTech/vna_scpi.html); tested with a 106
     per its page, not a 108; the command list there is a driver's choice, not Pico's reference).
   - A calibration, power level and frequency plan are set up in the PicoVNA software; SCPI is "most useful" for
     measuring after the software has loaded a calibration (user guide). No screenshot command was seen in the SCPI list
     (unconfirmed that none exists; the list read was only partly extracted).
3. **API (PicoVNA 5, no GUI).** Pico lists examples for MATLAB, LabVIEW, Python, C, C#, C++ on GitHub (press release);
   the guide for it is separate and not read. Licence: the 2020 SDK licence says SDK files may be copied and
   distributed "without restriction" if Pico's copyright statements stay, and the example programs may be modified
   and distributed for programs that collect data with Pico products (pvpg-3, 1.1 Software license conditions).
   The licence of the PicoVNA 5 SDK and its GitHub examples was **not** confirmed (one aggregator lists ISC for the
   LabVIEW examples repository, unconfirmed).

### Minimal sequences (PicoVNA 5 SCPI)

- Identify: `*IDN?`.
- Read data: `INIT`, then `CALC:DATA S21,LOGMAG` (waits for the sweep), `CALC:DATA:STIMULUS?` for the frequency list.
- Stop: `ABORT`. "Safe output control": the VNA's source is on during a sweep; set the level in the software before
  starting. A level command (`SENSE:LEVEL?` in the pylablib driver) exists, but its reference entry was not read.

### Browser

- USB: PicoVNA 108 uses USB 2.0 (Batronix listing and the guide). The old library finds it by "search[ing] all
  available serial ports", so it probably shows as a USB serial device (FTDI-style; **unconfirmed**, the VID/PID and chip
  were not found). Even so, the byte protocol is not published, the measurements need Pico's calibration data (the
  guide has "Raw" data and the host "carries out the mathematical processing"), and this is a USB serial port that
  Pico's own software would hold open. **Not practical from a page. Needs the local helper**, which talks to the
  PicoVNA 5 SCPI port, with the PicoVNA software running.
- For the ZNB8 and the others, SCPI over TCP is the same shape (raw socket). A helper that proxies TCP to a WebSocket serves
  both.

## 4. Tektronix RSA306B

**Documents read:** "RSA306, RSA306B, and RSA500A/600A Series Spectrum Analyzers Application Programming Interface (API)
Programming Reference", 077-1031-04 REV A ([PDF copy](https://res.cloudinary.com/iwh/image/upload/q_auto,g_center/assets/1/26/Tektronix_Spectrum_Analyzers_Series_-_Programmers_Manual.pdf));
"RSA306B and RSA306B-SMA USB Real Time Spectrum Analyzer Datasheet" ([PDF](https://assets.testequity.com/te1/Documents/pdf/tektronix/RSA306B-Datasheet.pdf));
the [tektronix/RSA_API](https://github.com/tektronix/RSA_API) and archived [tektronix/RSA_PI](https://www.github.com/tektronix/RSA_PI)
repositories. The Tektronix application note "Programmatic control of Tektronix USB real-time spectrum analyzers" and
the SignalVu-PC programmer manual returned HTTP 403 and were **not read**; where they are used below it is through a
search summary and is marked.

### Routes

1. **RSA API (direct, no SignalVu-PC).** "The API software is designed to be used with PCs running the Microsoft Windows
   operating system"; the library is `RSA_API.dll`, "a C-language Win32 DLL", with `RSA_API.lib` for C/C++ and a Python
   example; "Programing languages supported ... include: C, C++, and Python" (Programming Reference, Preface, p.ii and
   "Example Python program", p.104). The datasheet says the API is "included for Microsoft Windows and Linux
   environments" (datasheet, feature list), so a Linux build exists, but its guide was not read. A third-party wrapper,
   NTIA's `tekrsa-api-wrap`, needs "the Tektronix RSA API for Linux" ([listing](https://awesome.ecosyste.ms/projects/github.com%2Fntia%2Ftekrsa-api-wrap), via search).
   - **Licence:** the code examples in `RSA_API` and `RSA_PI` are under the "Tektronix Sample Source Code License
     Agreement": download, copy, modify and distribute are allowed "only for use with Tektronix products", keep
     copyright notices, "AS-IS"
     ([LICENSE.md](https://raw.githubusercontent.com/tektronix/RSA_API/master/LICENSE.md)). The licence of the driver
     DLL/installer itself was **not found**. Check before the site ever links or serves it (it would not be served
     anyway; the owner installs it).
2. **SignalVu-PC remote interface (SCPI "PI").** Tektronix's `RSA_PI` examples drive SignalVu-PC through its "SCPI-based
   programmatic interface", with the PI command manual 077-0721-10 and SignalVu-PC 3.13.0087 recommended; the repository
   was archived by its owner on 2023-01-25 (read-only) ([RSA_PI README](https://www.github.com/tektronix/RSA_PI)).
   The transport, from a search summary of the application note (**the note itself was not read**): commands go "via
   either the TekVISA VXI-11 Server (virtual GPIB) or the TekVISA Socket Server (Windows sockets)". The socket port and
   how to switch it on in SignalVu-PC are **unconfirmed**. SignalVu-PC must be running, and so must TekVISA.
3. **Real-time analysis in SignalVu-PC** is a Windows desktop application with a 64-bit Windows 7/8/10 and USB 3.0
   requirement (datasheet, ordering and PC requirements).

### Data (datasheet, "Intermediate frequency and acquisition system")

- Frequency 9 kHz to 6.2 GHz; IF bandwidth 40 MHz; ADC 112 Ms/s, 14 bit; USB 3.0 Micro-B, bus powered at 5 V, 900 mA.
- **IF streaming:** 112 Ms/s of 16-bit integers is "block streaming data at an average rate of **224 MB/s**".
- **IQ:** bandwidths 40/(2N) MHz, sample rates 56/(2N) Msps, 32-bit float complex samples, maximum record 1 s.
  At 56 Msps with 32-bit float I and Q that is 448 MB/s into the host (derived: 56e6 samples/s × 8 bytes).
- IQ streaming: with the default 131,072-sample block at 56 Msps a client "must retrieve ... at an average rate of no
  less than 428 blocks/sec" or data backs up and is lost; the API keeps up to 500 ms of IQ internally
  (Programming Reference, IQ streaming functions, p.63-83).
- Spectrum: `SPECTRUM_SetSettings`, `SPECTRUM_AcquireTrace`, `SPECTRUM_WaitForTraceReady`, `SPECTRUM_GetTrace(trace,
  maxTracePoints, float *traceData, int *outTracePoints)`, `SPECTRUM_GetTraceInfo` (start frequency, step; p.87-93).
- Device: `DEVICE_Search`, `DEVICE_Connect`, `DEVICE_Run`, `DEVICE_Stop` (p.21-27); `CONFIG_SetCenterFreq`,
  `CONFIG_SetReferenceLevel` (p.7-20); IQ blocks: `IQBLK_SetIQBandwidth`, `IQBLK_SetIQRecordLength`,
  `IQBLK_AcquireIQData`, `IQBLK_WaitForIQDataReady`, `IQBLK_GetIQDataCplx` (p.55-62).
- The tracking generator functions are marked "for RSA500A Series and RSA600A Series instruments only"
  (`TRKGEN_GetEnable`, `TRKGEN_GetHwInstalled`, Programming Reference, Tracking generator functions, p.98), so the
  RSA306B has no output to make safe.

### Browser verdict

- **Raw USB from a page is not practical, and is not documented.** The USB 3.0 protocol is the vendor's; no public
  description or open reimplementation was found (search found only Tektronix material and a MATLAB wrapper that needs
  the vendor API). The API also does alignment, calibration and corrected IQ in the host library (an "Alignment
  functions" group, p.2), and the host must keep up with up to 224 MB/s. That refutes WebUSB as a sensible route; it
  does not prove the protocol cannot be read, only that nothing public exists.
- **Bridge needs:** a native helper on Windows (or Linux) that loads the RSA API, or talks to SignalVu-PC's SCPI. It
  should expose to the page:
  - the **spectrum trace** as float32 dBm values plus start frequency and step, at a few traces per second (small:
    for example 1,000 to 10,000 floats), with set centre, span, RBW-equivalent window, reference level, run/stop;
  - **IQ blocks** as short captures only (for example 131,072 complex samples ≈ 1 MB as float32 pairs, on request, not
    streamed), because streaming 448 MB/s into JavaScript is unnecessary: the helper should do FFT/decimation;
  - device state and warm-up/over-temperature status (`DEVICE_GetOverTemperatureStatus`, Device functions, p.21-27).

## 5. Rohde & Schwarz RTB2004 (brief)

**Document read:** "R&S RTB2000 User Manual", 1333.1611.02 version 09, firmware 2.2xx
([PDF](https://intranet.ee.ucl.ac.uk/facilities/teaching-lab/rtb_usermanual_en_09.pdf)). A newer edition exists
(1333.1611.03, version 12, German copy on R&S's site); the commands below were checked only in version 09.

### Connections (chapter 11, p.179-182)

- **LAN:** "IP port number (default = 5025) and the VXI-11 port number (default = 1024)" (p.180, "IP Port, VXI-11 Port"),
  so raw SCPI on 5025. R&S VISA is described for HiSLIP and VXI-11 (p.181); HiSLIP's own port is not stated.
- **USB device port:** the menu offers **USB TMC, USB VCP, USB MTP** (p.181):
  - TMC "does not need a driver installation but requires a VISA installation" (so: USBTMC, yes);
  - **VCP** "uses the virtual COM port ... any terminal program can send SCPI commands", with a driver from R&S if the
    computer asks for one (p.182): usable by Web Serial;
  - MTP is file transfer only, "Remote control using SCPI commands is not possible".
- The scope has a **built-in web server** with "a live view of the display", screenshots and a remote-command console
  (11.3, p.182); a page on https cannot fetch from it (mixed content), only open it in a tab
  ([research-browser.md section 5](research-browser.md)).

### Commands

| Task | Command | Page |
| --- | --- | --- |
| Identify | `*IDN?` returns `Rohde&Schwarz,RTB2004,1333.1005K04/101489,02.002` (example) | 282 |
| Errors | `SYST:ERR:ALL?` returns `0,"No error"` | 282 |
| Data format | `FORM REAL,32` (alias `FORM REAL`): 4-byte IEEE floats in a `#<n><len>` block; `FORM ASC`; `FORM UINT,8|16` | 400-401 |
| Byte order | `FORM:BORD LSBF` (little endian; default is MSBF) | 402 |
| Sample range | `CHAN:DATA:POIN DEF|DMAX|MAX` (`MAX` only when stopped; example MAX 4,194,302 points) | 403-404 |
| Header | `CHAN1:DATA:HEAD?` returns `xstart,xstop,record length,1` | 403 |
| Waveform | `CHAN1:DATA?` returns the block in the chosen format | 402 |
| One shot | `SING;*OPC?` returns `1` when the acquisition is done | 282 |
| Screenshot | `HCOP:LANG PNG|BMP|GIF`, then `HCOP:DATA?` returns the image as 488.2 block data; `HCOP:SIZE:X?`, `HCOP:SIZE:Y?`; `HCOP:COL:SCH COL|GRAY|INV` | 413-414 |

- Screenshot size: the manual does not state the pixel count or the file size; ask `HCOP:SIZE:X?` and `HCOP:SIZE:Y?`,
  and measure the PNG/BMP size on the real unit. Default format after `*RST` is PNG (p.414). The manual's own
  example saves a file to a USB stick (`HCOP:IMM`) then reads it with `MMEM:DATA? "GRAY.PNG"` (p.280-281); whether
  `HCOP:DATA?` works without a prior `HCOP:IMM` is stated by the command description alone ("Returns the data of the image
  file"), so test it.
- Waveform scaling: for `REAL` the values are already volts. For `UINT` conversion needs `XORigin?`, `XINCrement?`,
  `YORigin?`, `YINCrement?`, `YRESolution?` (p.282, 409-411). `CHAN:TYPE HRES` gives 16-bit data (p.282).
- **Safe control:** `RUN`, `STOP`, `SING` only change the acquisition; the scope has no output except the optional
  generator and the probe-compensation signal, none of which the data commands touch. Reading with `POIN DEF` while
  running returns the screen's points; `MAX` and `DMAX` need `STOP` (p.403-404).

### Browser

- **Web Serial: yes** in VCP mode (a COM port), no other software on the port.
- **WebUSB: yes** in TMC mode but only after Windows' driver is swapped for WinUSB, which takes the scope away from
  R&S VISA ([research-browser.md section 2](research-browser.md)).
- **LAN: no from a page,** needs the local helper (same as the DMMs).
- The plotter already reads RTB2004 captures as files (see [../plotter/test-files.md](../plotter/test-files.md)); a bench
  tool adds live acquisition.

## 6. What to build and what to ask the owner

- **Control tools worth building first:** RTB2004 (VCP over Web Serial, then LAN through the helper), N9322C trace and
  screenshot, PicoVNA 108 through PicoVNA 5 SCPI, RSA306B spectrum trace through a helper. All four need the
  helper for LAN or the vendor's DLL; only the RTB2004 (VCP) and the N9322C (USB, with a driver swap) could be reached
  without one.
- **No tool for** the EX752M and EL302RT unless the owner finds a serial connector on the EL302RT's rear.
- **To test on the real instruments** (read-only commands first): N9322C raw socket on 5025; the exact
  screenshot command and trace byte layout; the PicoVNA 5 SCPI server's bind address; SignalVu-PC's SCPI socket port and
  TekVISA socket server setting; `HCOP:DATA?` without `HCOP:IMM` on the RTB2004 and the image size.
- **To read next** if more certainty is wanted: the SignalVu-PC programmer manual (077-0721-10) and the Tektronix
  application note (both returned HTTP 403 here), the PicoVNA 5 API Programmer's Guide, the EL302RT instruction manual,
  and the N9322C user's guide for LAN port settings.
