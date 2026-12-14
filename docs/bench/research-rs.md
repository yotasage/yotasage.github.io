# Rohde & Schwarz instruments: what the official documents say

Read from R&S's own PDFs (searched as text, 2026-12-11). Nothing was sent to any instrument. "Unconfirmed" means the
documents do not say it, or only a third-party page does.

## Sources (referred to as [S#] below)

- [S1] HMC8012 SCPI Programmers Manual, version 01, 20 Jan 2016:
  https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/HMC8012_SCPI_ProgrammersManual_en_01.pdf
- [S2] HMC8012 User Manual (de/en), version 06: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_manuals/user_manual/5800_4505_01/HMC8012_UserManual_de_en_06.pdf
- [S3] HMC8012 fact sheet, v02.00, April 2020: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_brochures_and_datasheets/fact_sheet/5214_9350_32/Fact_sheet_-_HMC8012_v200.pdf
- [S4] HMC804x SCPI Programmers Manual, version 02: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/HMC804x_SCPI_ProgrammersManual_en_02.pdf
- [S5] HO732 Dual Interface Installation Guide (de/en) v03: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_manuals/installation_manual/5800_5499_01/HO732_Dual_Interface_InstallationGuide_de_en_03.pdf
- [S6] HO720/HO730 Dual Interface Installation Guide v02: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_installation_manual/HO720_730_Dual_Interface_InstallationGuide_de_en_02.pdf
- [S7] HMF2525/HMF2550 SCPI Programmers Manual, version 01: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/HMF25xx_SCPI_ProgrammersManual_en_01.pdf
- [S7b] HMF manual list page (all HMF/HO manuals): https://www.rohde-schwarz.com/manual/hmf/
- [S8] HMF2525/HMF2550 User Manual (de/en) v05: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/HMF25xx_UserManual_de_en_05.pdf
- [S9] R&S ZNB/ZNBT User Manual, version 74 (document 1173.9163.02, 2026): https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_manuals/user_manual/1173_9163_01/ZNB_UserManual_en_74.pdf
- [S10] Remote Control via SCPI, Getting Started (1179.4592.02, v04): https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_manuals/getting_started/1179_4592_01/Remote_Control_SCPI_GettingStarted_en_04.pdf
- [S11] Application note 1EF62, Hints and Tricks for Remote Control of Spectrum and Network Analyzers: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_application/application_notes/1ef62/1EF62_1E.pdf
- [S12] SMB100A Operating Manual 1407.0806.32, version 23: https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/SMB100A_OperatingManual_en_23.pdf
- [S13] HMExplorer software user manual (page): https://www.rohde-schwarz.com/manual/rs-hmexplorer-software-user-manual_78701-188611.html
- [S14] HMC8012 firmware page (needs a free R&S login, so its content could not be read): https://www.rohde-schwarz.com/firmware/hmc8012

"Owner's measurement" marks what the owner already measured on his own units (not from a document).

## Differences from the brief

- The HMC8012 is a **5 3/4 digit, 480,000 count** meter, not 6.5 digit [S3 "Clear 5 3/4-digit display"; S2 spec table].
- The HMC8012 SCPI manual has **no `INITiate`, no `NPLC`, no `TRIGger:SOURce`, no `SYSTem:COMMunicate:LAN` commands**
  [S1 command list, searched]. Speed is `ADCRate SLOW|MEDium|FAST`.
- HMF generators: no USB-TMC, only the virtual COM port (VCP) [S5 s.1.2].
- The ZNB manual documents RSIB, VXI-11 and HiSLIP for LAN and USB (USBTMC through VISA). A **raw socket on 5025 is not
  stated in the ZNB manual** (unconfirmed for ZNB; see section 3).

## Common facts for all of them

- End character: LF for HMC8012 and HMC804x [S1 s.1.1.2; S4 s.1.1.2]; LF or CR+LF for the HMF [S7 s.1.1]. R&S default ports:
  VXI-11 111 (then a port-mapper port), HiSLIP 4880, raw socket 5025 and 5125, RSIB 2525 [S10 table 2-1].
- Hameg instruments: `*IDN?` returns `HAMEG,<type>,<serial>,<firmware>` [S1, S4]; HMF example
  `HAMEG,HMF2550,011299686,HW90000000,SW02.300` [S7].
- Hameg LAN: web page on the IP address (device info, Ethernet settings, password; HO732 also screenshot and SCPI terminal);
  "RAW Port" (default 5025) and "VXI-11 Port" are set in the Ethernet settings [S1 s.1.2.2; S2 s.9.3.4; S4 s.1.2.2; S5 s.3.3, s.4].
- Windows USB: VCP needs the R&S/Hameg USB driver; USB-TMC needs a VISA library (NI-VISA is named) [S2 s.9.1, s.9.2.1].
  (Our remark, not R&S: a browser can reach a VCP with Web Serial, but not raw TCP or VXI-11.)
- The HMC804x "does not support parallel processing of remote commands"; `*OPC?` returning 1 means it can take new ones [S4 s.2.1].

---

## 1. R&S HMC8012 digital multimeter

Measured behaviour of every command on the owner's meters (2026-12-11), which corrects some guesses below (for example
the log interval takes only 0 or whole seconds, and the 400 mV range is `RANG MIN`): [hmc8012.md](hmc8012.md).

### 1.1 Interfaces

| Interface | Detail | Source |
|---|---|---|
| LAN | 10/100 Mbit/s; raw socket (resource string `TCPIP::<ip>::5025::SOCKET`), VXI-11, LXI 1.4 core 2011 (no advanced functions), web page. DHCP/AutoIP by default; with no DHCP server it can take up to three minutes before the interface can be configured again. | [S1 s.1.1.2, s.1.2]; [S2 s.9.3.3] |
| USB device | User chooses in the SETUP menu: virtual COM port (VCP) or USB-TMC. HMExplorer works with VCP only, not USB-TMC. | [S1 s.1.1.1]; [S2 s.9.1, 9.2] |
| GPIB | Only the HMC8012-G, factory fitted. | [S2 s.9.4]; [S3] |

- Windows: R&S VCP driver [S2 s.9.1]; USB-TMC through NI-VISA [S2 s.9.2.1]. Driver link not found.
- Session limit: not documented. Owner's measurement: one TCP connection at a time.
- LAN setting commands: **none** in the SCPI manual. LAN is set on the front panel (SETUP, Interface, Ethernet,
  Parameter) or on the instrument's web page [S1 s.1.2.2; S2 s.9.3.4].

### 1.2 Minimal sequences

(a) Identify: `*IDN?` returns e.g. `HAMEG,HMC8012,12345,01.000` [S1 s.2.1 *IDN?]. Owner's units: `01.207`.
Also `SYSTem:ERRor?` (`0,"No error"` when empty) [S1 s.2.2].

(b) Read the main value:

```
CONF:VOLT:DC AUTO        # set function and range, no measurement started
READ?                    # trigger and return one reading
FETC?                    # return the value on the display without a new trigger
```

- `MEAS:VOLT:DC? [range]` configures and measures in one go and resets the statistics [S1 s.2.5.1].
- Out of range (manual range) returns `9.90000000E+37` [S1 s.2.5.1].
- `READ?` returns the current value in auto trigger mode; in single/manual mode it starts a trigger and "only queries the first
  measurement value" [S1 s.2.2]. `FETC?` "does not initialize a trigger"; send `*TRG` first for a fresh value.
- Function: `[SENSe:]FUNCtion[:ON] VOLTage[:DC] | VOLTage:AC | CURRent[:DC] | CURRent:AC | RESistance | FRESistance |
  FREQuency[:VOLTage] | FREQuency:CURRent | CONTinuity | DIODe | SENSor | CAPacity` [S1 s.2.5.2 Miscellaneous].
- `CONFigure?` returns the active configuration (e.g. `TEMP, PT100, RTD`) [S1 s.2.5.2].

(c) Screenshot: `HCOPy:FORMat BMP|PNG`, then `HCOPy:DATA?` (binary; "responses the screenshot data in binary format");
`HCOPy:SIZE:X?`, `HCOPy:SIZE:Y?` give the size [S1 s.2.7]. `*RST` default is BMP. **PNG is documented** [S1 s.2.7]; the
owner's unit reports `HCOP:FORM? "BMP"`. Whether the unit's firmware 01.207 accepts `PNG` is unconfirmed (try it,
read `SYSTem:ERRor?`). The block header format of `HCOPy:DATA?` is not described in the HMC manual (the HMF manual
shows an IEEE `#6<len>BM...` header [S7 s.2.9]); owner's measurement: BMP, 320x280, 24 bit, about 269 kB.
The HMC8012's own screenshot-to-USB-stick is separate (hold SAVE/RECALL) [S2 s.7.2].

(d) Safe output control: the DMM has no output. `SYSTem:REMote` locks the front panel (soft key unlocks); `SYSTem:RWLock` locks it
so that only `SYSTem:LOCal` unlocks [S1 s.2.2]; send `SYSTem:LOCal` on disconnect. `*RST` sets function DC V, ADC rate SLOW,
trigger AUTO, beeper ON [S1 s.2.1, 2.2, 2.4]. (Our caution: switching to a current function while leads sit across a voltage
source can blow the fuse.)

### 1.3 Functions and ranges [S1 s.2.5]

- DC V: 400 mV, 4 V, 40 V, 400 V, 1000 V (the `MEAS` text says MAX 750 V, the `CONF` text 1000 V; the spec says 1000 V DC [S2]).
- AC V: 400 mV, 4 V, 40 V, 400 V, 750 V. AC bandwidth filter `[SENSe:]VOLTage:AC:BANDwidth 10|50|400` (Hz).
- DC/AC I: 20 mA, 200 mA, 2 A, 10 A. AC filter 10/50/400 Hz.
- 2-wire resistance: 400, 4k, 40k, 400k, 4M, 40M, 250M ohm. 4-wire: 400 to 4M ohm. Capacitance: 5 nF to 500 uF.
  Frequency (second function of AC V / AC I): `FREQ:APERture 10ms|100ms|1s` [S1 p. 52].
- Temperature: `CONF:TEMP RTD|FRTD,PT100|PT500|PT1000`.
- `[SENSe:]VOLTage[:DC]:RANGe:AUTO ON|OFF`, `[SENSe:]VOLTage[:DC]:RANGe[:UPPer] <v>`.
- Null: `[SENSe:]VOLTage[:DC]:NULL[:STATe] ON|OFF`, `...:NULL:VALue`; auto zero `[SENSe:]VOLTage[:DC]:ZERO:AUTO` [S1 s.2.5.2].
- Second function (e.g. DC V plus DC I) and **input impedance** (log header "Input Imp.: 10M" [S2 s.6.3.1]): no SCPI command
  found in [S1] (unconfirmed for newer firmware). `CALC:POWer?` gives DC power only in DC V + DC I mode, else `-1` [S1 s.2.6].

### 1.4 Speed, trigger model, streaming

- ADC rate: `[SENSe:]ADCRate SLOW | MEDium | FAST` (`*RST`: SLOW), `ADCRate?` returns `SLOW|MED|FAST` [S1 s.2.5.2 ADC rate].
  There is **no NPLC command**.
- Rates: SLOW 5 readings/s (5 3/4 digits, 400,000 counts), MEDIUM 10/s, FAST 200/s (4 3/4 digits, 40,000 counts); frequency
  1, 10, 100/s; diode 10/s; continuity 200/s [S2 ADC-rate text and specification table]. The fastest documented rate is **200 readings/s**.
- Trigger: `TRIGger:MODE AUTO|MANual|SINGle` (`*RST` AUTO). In SINGle: `TRIGger:COUNt 1..50000`,
  `TRIGger:INTerval 0..3600` (seconds, `*RST` 0). In AUTO: `TRIGger:LEVel -1000..1000` and
  `TRIGger:LEVel:MODe CONTinue|ABOVe|BELow` [S1 s.2.4]. `*TRG` triggers a waiting action [S1 s.2.1].
- There is **no SCPI reading buffer** (no stored array to fetch), so no documented fast stream. Options:
  1. Poll `READ?`/`FETC?`: about 41 ms per query (owner's measurement), so about 24 readings/s, far below 200/s.
  2. Use the built-in logger and read the log back afterwards. The user manual logs DCV at "a maximum sampling rate of 200 Sa/s"
     (5 ms interval) to a USB stick [S2 s.6.3.2] and warns that "Gaps in the logging may occur ... High load caused by SCPI
     commands", so polling while logging may disturb the log.
  3. Single trigger mode with a count (up to 50,000) while logging is ON; read the file with `DATA:DATA?` [S1 s.2.7].
- Statistics: **no `CALC:STAT?`**. Use `CALC:FUNC AVER`, `CALC ON`, then `CALCulate:AVERage:AVERage?`, `:MAXimum?`, `:MINimum?`,
  `:PTPeak?`, `:SDEViation?`, `:COUNt?`, `:CLEar`. Other math: `CALC:FUNC NULL|DB|DBM|AVERage|LIMit|POWer`,
  `CALC:LIMit:LOWer/UPPer`, `CALC:DB:REFerence`, `CALC:DBM:REFerence` [S1 s.2.6].
- Display text: `DISPlay:TEXT "WAITING FOR TRIGGER"` and `DISPlay:TEXT:CLEar` [S1 s.2.3].

### 1.5 Data logging commands [S1 s.2.7]

```
DATA:LOG:FNAMe "Test01.CSV",INT      # INT = internal memory, EXT = USB stick
DATA:LOG:FORMat CSV                  # or TXT
DATA:LOG:MODE UNLimited|COUNt|TIME
DATA:LOG:COUNt 100                   # internal max 50,000 samples
DATA:LOG:TIME 3600                   # seconds; internal max 50,000 h
DATA:LOG:INTerval 0.005              # 0..3600 s (a 5 ms example is in [S2 s.6.3.2])
DATA:LOG:STATe ON
...
DATA:LIST? INT                       # file names
DATA:POINts? "LOG0029.CSV",INT       # number of values
DATA:DATA? "LOG0029.CSV",INT         # file content as text (header lines start with #)
DATA:DELete "LOG0029.CSV",INT
```

- "The logging function has to be activated" in manual/single trigger mode, else nothing is stored [S1 s.2.7].
- The log header carries date, start/stop time, `ADC Rate`, `AC Filter`, `Input Imp.`; the columns are
  e.g. `DCV[V];ACV[V];Flag;Timestamp`; Flag `clipped` means over range; timestamp `hh:mm:ss:ms`; decimal comma is
  used in the English example of [S2 s.6.3.1], decimal point in [S1 s.2.7]. Parse both (and `;`/`,` separators).
- Whether `DATA:DATA?` returns a block or plain text, and how long 50,000 lines take: not documented.

### 1.6 Firmware

- Owner's firmware: 01.207. The latest version and its change list: **unconfirmed**. R&S's firmware page needs a login
  [S14]; web search found no release notes. The update is done from a USB stick (ZIP unpacked to the stick's root,
  SETUP, UPDATE soft key) [S2 s.8.1]. Saved settings of an old firmware cannot be loaded after an update [S2 s.7.1].

---

## 2. R&S HMC8042 two-channel power supply

### 2.1 Interfaces

- LAN: raw socket `TCPIP::<ip>::5025::SOCKET` (LF end), VXI-11, LXI, web page. USB device: VCP or USB-TMC (chosen in the
  SETUP menu). Optional GPIB. Windows XP to 10 drivers, 32/64 bit [S4 s.1.1].
- 5 A per channel, 0 to 32.05 V, 50 W per channel (SCPI manual: voltage 0 to 32.050 V in 1 mV steps; current MAX
  5.000 A for HMC8042) [S4 s.2.5.2, 2.5.3]. Channel 3 commands are "not supported" on the HMC8042 [S4 s.2.5.1].

### 2.2 Minimal sequences

(a) Identify: `*IDN?` returns `HAMEG,<type>,<serial>,<firmware>` [S4]. `SYSTem:VERSion?` returns firmware and SCPI version.

(b) Read the main values (select the channel first; all `VOLT/CURR/MEAS/FUSE/OVP/...` commands act on the selected one):

```
INSTrument:NSELect 1            # or INST OUT1
MEASure:VOLTage?                # measured volts   (MEASure[:SCALar][:VOLTage][:DC]?)
MEASure:CURRent?                # measured amps
MEASure:POWer?                  # watts
VOLTage?  / CURRent?            # the set values
OUTPut:CHANnel:STATe?           # output state of the selected channel
```

[S4 s.2.5.1, 2.5.2, 2.5.3, 2.6]. Energy: `MEAS:ENERgy:STATe ON`, `MEAS:ENERgy?` (Ws), `MEAS:ENERgy:RESet`.
Readback speed: not documented.

(c) Screenshot: `HCOPy:FORMat BMP|PNG`, `HCOPy:DATA?` (binary), `HCOPy:SIZE:X?`, `HCOPy:SIZE:Y?` [S4 s.2.9]. Header format
of the reply: not described (see HMF: `#6<len>BM...` [S7 s.2.9]); parse the block header if present, else look for `BM`
(BMP) or the PNG signature.

(d) Safe output control:

```
INSTrument:NSELect 1
OUTPut:CHANnel:STATe OFF        # this channel only
OUTPut:MASTer:STATe OFF         # master off
```

- `OUTPut[:STATe] ON` turns the selected channel **and the master output on**; `OUTPut[:STATe] OFF` turns only the channel
  off, the master stays on [S4 s.2.5.5]. Prefer the explicit `OUTPut:CHANnel[:STATe]` and `OUTPut:MASTer[:STATe]` forms.
- Master ON switches on **all previously selected (armed) channels simultaneously** [S4 s.2.5.5].
- `APPLy <V>,<A>,OUT1` sets voltage and current in one command, takes about 100 ms [S4 s.2.5.4].
- `*RST`: output OFF (`*RST: OFF`), fuse OFF, OVP OFF, OPP OFF, arbitrary OFF, EasyRamp OFF, logging OFF [S4, each
  command's `*RST` line]. The manual recommends starting a program with `*RST` [S4 s.2.1]. The reset values of voltage and
  current are **not stated** in the manual (default current step 0.1 A; `APPLy` defaults 1 V / 0.1 A).
- Protection: `FUSE[:STATe] ON`, `FUSE:DELay 0.01..10` (s), `FUSE:TRIPed?`, `FUSE:LINK <ch>`; OVP: `VOLTage:PROTection[:STATe] ON`,
  `...:LEVel`, `...:TRIPped?`, `...:CLEar`, `...:MODE MEASured|PROTected`; OPP: `POWer:PROTection[:STATe]`, `...:LEVel 0..33` (W),
  `...:TRIPped?`, `...:CLEar` [S4 s.2.5.6 to 2.5.8].
- Remote lock: `SYSTem:REMote` (keys locked, UNLOCK KEYS soft key unlocks), `SYSTem:RWLock` (only `SYSTem:LOCal`
  unlocks), `SYSTem:LOCal` [S4 s.2.2].
- Display message: `DISPlay:TEXT "..."` [S4 s.2.3].

### 2.3 Logging, arbitrary, EasyRamp

- Logging: `[DATA:]LOG[:STATe]`, `LOG:CHANnel[:STATe]` (per selected channel), `LOG:FNAMe "x.CSV",INT|EXT`, `LOG:FORMat CSV|TXT`,
  `LOG:MODE UNLimited|COUNt|TIME`, `LOG:COUNt`, `LOG:TIME`, `LOG:INTerval 0.001..3600` (s), `LOG:TRIGgered`;
  read-back with `DATA:LIST?`, `DATA:POINts?`, `DATA:DATA? "LOG0001.CSV",INT` (text, columns
  `U1[V];I1[A];U2[V];I2[A];U3[V];I3[A];Timestamp`) [S4 s.2.9].
- Arbitrary (EasyArb): `ARBitrary:DATA <V1>,<A1>,<t1>,<interp1>,...` at most **512 points**, dwell 10 ms to 10 min;
  `ARB:REPetitions 0..255` (0 = forever); `ARB:BEHavior:END OFF|HOLD`; `ARB:SAVE`, `ARB:LOAD`; `ARBitrary[:STATe] ON` starts it on
  the selected channel [S4 s.2.7]. **Risky:** an arbitrary run changes the output voltage by itself; start only with a clear confirmation.
- EasyRamp: `VOLTage:RAMP[:STATe] ON`, `VOLTage:RAMP:DURation 0.01..10` (s) [S4 s.2.8.2].

---

## 3. R&S ZNB8 vector network analyzer

### 3.1 Interfaces

- LAN: **RSIB, VXI-11 or HiSLIP**; "A VISA installation on the remote control PC is required" [S9 s.6.1]. HiSLIP resource
  `TCPIP::<ip>::hislip0`; "If the connection fails, ... open port 4880 for incoming connections" [S9 s.6.1]. R&S default
  ports: VXI-11 111, HiSLIP 4880, raw socket 5025 and 5125, RSIB 2525 [S10 table 2-1]. Whether the ZNB listens on a raw
  socket 5025: **not stated in the ZNB manual (unconfirmed)**. (The ZNB manual mentions `SOCKET` only for external
  power meters [S9 table 5-11].)
- USB device connector: USBTMC through VISA, resource `USB::0x0AAD::<product id>::<serial>::INSTR`; product ids per model
  in [S9 s.6.1.1] (ZNB8, 2 port: 0x019E first generation, 0x01E6 second generation; 4 port: 0x019F / 0x01E7).
- GPIB with option ZNB-B10.
- It runs Windows. **Remote Desktop (RDP)** is enabled by default for users `instrument` and `administrator`; the firewall
  needs no change [S9 s.13.1.2.3, s.13.1.2.4]. No VNC mentioned. There is also a "remote screen" with softkeys "Go to
  Local" and "Display" [S9 s.6.1.4]. A built-in browser page (LXI): not found in [S9] (unconfirmed).

### 3.2 Minimal sequences

(a) Identify: `*IDN?` (R&S format `Rohde&Schwarz,ZNB8-..,<serial>,<fw>`, format unconfirmed in this PDF). `SYSTem:ERRor:ALL?`.

(b) Trace data:

```
*RST                              # RISKY, see below
INITiate1:CONTinuous OFF          # single sweep mode (channel 1)
INITiate1:IMMediate               # start one sweep (overlapped command)
*OPC?                             # wait; returns 1 when the sweep has finished
FORMat REAL,32                    # binary block of 32 bit floats; ASCii is the *RST default
CALCulate1:DATA? SDATa            # raw real and imaginary pairs per point, all points
CALCulate1:DATA? FDATa            # formatted (e.g. dB)
CALCulate1:DATA:STIMulus?         # frequency axis ("CALC:DATA:STIM?")
```

- `CALC:DATA? SDAT` returns two values per point (re, im); `FDAT` one value per point for Cartesian formats, two for polar
  [S9 s.7, table 7-1]. Without a trace name, it reads the **active trace** of the channel;
  `CALC:DATA:TRAC? 'Trc2',FDAT` reads a named one; `CALC:DATA:ALL? FDAT` reads all traces [S9 CALCulate:DATA].
- `INITiate...` "have been implemented for overlapped execution" (all other commands are sequential), so follow with
  `*OPC?` [S9 INITiate; S11 s.5]. Careful: `INIT;*OPC?` in **continuous** sweep returns at once and is not tied to sweep
  end [S11, line "INIT;*OPC? will return immediately"]. Hence switch to `CONT OFF` first.
- Data in the past sweeps: `CALC:DATA:NSWeep:FIRSt? SDAT,<count>` [S9 CALCulate:DATA:NSWeep].
- Block format: `#<n><length digits><bytes>`, e.g. `#45168xxxx`; `#0` = indefinite length ended by NL^END [S9 s.6.2.3.5].
  For REAL, 32: 4 bytes per value. Binary **to** the instrument needs the receive terminator `EOI`
  (`SYSTem:COMMunicate:GPIB[:SELF]:RTERminator EOI`) [S9 FORMat[:DATA]]. Over a raw socket there is no EOI, so reading
  a definite-length block by its length is the safe way.
- Touchstone: `MMEMory:STORe:TRACe:PORTs <ch>,'<name>.s2p',COMPlex|LINPhase|LOGPhase[,CIMPedance|PIMPedance,<ports...>]`
  and `MMEMory:STORe:TRACe:CHANnel <ch>,'<file>'[,FORMatted|UNFormatted,...]`. The file extensions `.s<n>p`, `.csvc`,
  `.dat` are mandatory; default folder `C:\Users\Public\Documents\Rohde-Schwarz\Vna\Traces`; the channel must hold the full
  set of n^2 S-parameter traces, else the export fails [S9 MMEMory:STORe:TRACe:CHANnel/PORTs].
  (Our remark: building the Touchstone text in the tool from `CALC:DATA? SDAT` avoids the instrument's file system.)

(c) Screenshot to a file, then read the file back over SCPI:

```
HCOPy:DEVice:LANGuage PNG                    # BMP | PNG | JPG | PDF | SVG
MMEMory:NAME 'C:\Users\Public\Screenshots\PLOT1.PNG'
HCOPy:DESTination 'MMEM'
HCOPy:IMMediate                              # "HCOP"; writes the file
MMEMory:DATA? 'C:\Users\Public\Screenshots\PLOT1.PNG'    # block data of the file
MMEMory:DELete 'C:\Users\Public\Screenshots\PLOT1.PNG'
```

[S9 s.7.3.7 HCOPy; MMEMory:NAME; MMEMory:DATA; MMEMory:DELete]. `MMEM:DATA?` on a file returns IEEE 488.2 block data; "The delimiter
EOI must be selected to achieve correct data transfer" [S9 MMEMory:DATA]. `HCOP:DEST 'MMEM'` ("print to file") is needed; `*RST`
does not change the printer configuration. There is no direct "screenshot as block" query. The display can be on, off, or
updated once with `SYSTem:DISPlay:UPDate ONCE` in remote state; off is recommended for fast scripts [S9 s.6.1.4]. What a
screenshot shows while the display is off: unconfirmed.

(d) Output control: `OUTPut[:STATe] OFF` turns "the internal source power at all ports and the power of all external
generators" off; `*RST: ON` [S9 OUTPut]. Source power level `SOURce<Ch>:POWer<PhyPt>[:LEVel][:IMMediate][:AMPLitude]`.
Risky: `*RST` creates the default channel/trace and **turns the source power on** (RF output at the default level on
all ports), and discards the current setup and traces. Safe tool behaviour: do not send `*RST`; read before writing;
do not change power or `OUTPut` without a user click.

### 3.3 Quirks

- Remote state locks the front panel; "Go to Local" soft key, or `@LOC` / `@REM` over RSIB or VXI-11 [S9 s.6.1.4]. The display may be on or off.
- Firmware: manual version 74 goes with FW V4.25 per R&S's listing (seen in a search result; not printed in the PDF cover text).

---

## 4. R&S SMB100A RF signal generator

### 4.1 Interfaces [S12 s.5.1, Table 5-1]

- LAN: **HiSLIP** (`TCPIP::<ip>::hislip0`, port 4880), **VXI-11** (`TCPIP::<ip>::inst0::INSTR`), **raw socket**
  (`TCPIP::<ip>::5025::SOCKET`, "simple telnet"). Raw socket needs no VISA [S12 s.5.1.3].
- USB device (type B): VISA finds it, no driver string needed; resource `USB::0x0AAD::0x0054::<serial>::INSTR`
  [S12 s.5.1.4]. Serial (RS-232 via USB adapter or Bluetooth), preset 115200 8N1 [S12 s.5.1.5]. Optional GPIB.
- Web / remote screen: (1) any web browser with Java ("VNC Authentication" screen; **default password `instrument`**)
  [S12 s.3.1.16.1]; (2) an HTML5 browser through the LXI interface "Web Control", with an "SCPI Remote Trace"
  page [S12 s.3.1.17, p. 45-46]; (3) a VNC client such as Ultr@VNC [S12 s.3.1.16.2]. The VNC service must be switched off
  to prevent unauthorised access [S12 s.3.1.16.2]. HiSLIP supports several users with locking [S12 s.5.1.3.1].
- Raw socket low-level messages: `&DCL` (device clear), `&GTL`, `&GTR`, `&LLO` and others [S12 s.5.1.3.4].

### 4.2 Minimal sequences

(a) Identify: `*IDN?` (R&S format; exact string not printed in the part read).

(b) Read the state: `SOURce:FREQuency:CW?` (long form `[:SOURce<hw>]:FREQuency[:CW|FIXed]`), `SOURce:POWer:LEVel:IMMediate:AMPLitude?`
(short `:POW?`), `OUTPut:STATe?`, `OUTPut:AMODe?` (attenuator AUTO|FIXed) [S12 s.6.13.4 FREQuency, s.6.13.12 POWer, s.6.11 OUTPut].
Set (example from the manual): `SOURce:FREQuency:CW 4000000000`, `SOURce:POWer:LEVel:IMMediate:AMPLitude -25`.
Modulation: `SOURce:AM:STATe`, `SOURce:FM:STATe`, `SOURce:PM:STATe`, `SOURce:PULM:STATe`, LF output `SOURce:LFOutput...` [S12 s.6.13.1, 6.13.3, 6.13.6, 6.13.11, 6.13.13].

(c) Screenshot: the HCOPy subsystem **writes a file on the generator**; `HCOPy:DATA?` "transfers the hardcopy data
directly as an NByte stream to the remote client" [S12 s.6.8]:

```
HCOPy:DEVice:LANGuage PNG                       # BMP | JPG | XPM | PNG   (*RST: PNG)
HCOPy:REGion DIALog                             # region to copy
HCOPy:FILE:NAME:AUTO:STATe 1                    # automatic file name (or HCOPy:FILE:NAME "<path>")
HCOPy:EXECute                                   # makes the hard copy, file
HCOPy:DATA?                                     # transfers it to the client as block data
```

The manual example calls `HCOPy:EXECute` and then `HCOPy:DATA` [S12 s.6.8 example]. Default auto directory `/var/user/`.
`HCOPy:FILE:NAME:AUTO:DIRectory:CLEar` deletes `*.bmp/*.jpg/*.png/*.xpm` in the auto directory. Clean up after use.
Block header format is IEEE (`#...`), not spelled out in the part read (unconfirmed).

(d) Safe output control and **risks**:

- `OUTPut:STATe OFF` is RF off; `*RST: 0` (off) [S12 s.6.11].
- `*RST` is "equivalent to `SYSTem:PRESet`"; level after `*RST`: **-30 dBm**; `OUTPut:STATe` `*RST: 0` [S12 s.5.3 common commands `*RST` (p. 286); s.6.13.12 SOURce:POWer].
- **Power-on state:** `OUTPut:STATe:PON OFF | UNCHanged`; the factory preset is **UNCHanged**, so the RF output may come
  up ON after a power cycle if it was on when switched off [S12 s.6.11 `:OUTPut<hw>[:STATe]:PON`]. A tool can offer
  to set `OUTP:PON OFF` (this writes a setting, so ask first).
- Level limit: `[:SOURce<hw>]:POWer:LIMit[:AMPLitude] <dBm>` limits the maximum output level in CW and sweep mode (it
  does not affect the displayed level or the `POW?` answer) [S12 s.6.13]. A good first command for a safe tool: read it, offer to set it.
- Safe order: set level first, then RF on. Queries never change state.

### 4.3 Quirks

- HiSLIP is "fire and forget": a successful write only means the command reached the TCP buffer [S12 s.5.1.3.1]; use `*OPC?`.

---

## 5. R&S HMF2525 function and arbitrary generator

### 5.1 Interface modules (rear slot, one interface at a time; replace each other)

| Module | What | Source |
|---|---|---|
| HO720 | standard: USB (VCP) and RS-232 (9-pin, handshake NONE or CTS/RTS) | [S6]; [S7 s.1.1] |
| HO730 | optional: USB and Ethernet (older name); same driver family as HO720 | [S6]; [S8 s.8.3] |
| HO732 | optional: USB and Ethernet 10/100, "supports raw socket and VXI-11", built-in web server with **screenshot function in a browser** and SCPI device control; USB-TMC and USB-CDC (VCP) for the series HMF, HMO, HMP, HMS, but for the HMF "only the virtual COM port (VCP)" works | [S5 s.3.3, s.4, s.1.2] |
| HO740 | optional: GPIB (IEEE 488.2), address 0 to 30, default 20 | [S7 s.1.1.4]; [S7b] |

- The SCPI manual names the Ethernet module "HO730" but shows an HO732 resource string (`TCPIP0::192.1.2.3::inst0::INSTR`) [S7 s.1.1.3].
  Which module the owner's unit has: unknown, check the rear label.
- RS-232 without handshake: wait 50 to 100 ms between commands; CTS/RTS recommended [S7 s.1.1.1].

### 5.2 SCPI basics [S7 s.2.4]

```
*IDN?                       # HAMEG,HMF2525,<serial>,HW...,SW...
FUNCtion SINusoid           # SINusoid|SQUare|RAMP|PULSe|ARBitrary   (*RST: SIN)
FREQuency 1000              # Hz; min 1e-5
VOLTage 1.0                 # amplitude (Vpp), *RST 1 V, range 10 mV..20 V (open circuit)
VOLTage:OFFSet 0
OUTPut:LOAD INFinity        # or 50 / TERMinated; *RST: INF
OUTPut ON | OFF             # *RST: OFF
OUTPut?                     # ON | OFF
```

- Amplitude/limits are given for the selected load: with `OUTPut:LOAD INF` (open circuit) a 50 ohm load sees half;
  the user manual's offset explanation quotes a maximum of 20 Vpp open circuit including offset [S8, text next to "Fig. 6.2: Explanation for offset function"] (levels depend on load; check with `VOLTage? MAX`).
- Also AM, FM, PM, FSK, PWM, sweep, burst, trigger (`TRIGger:SOURce IMMediate|EXTernal`) [S7 s.2.5 to 2.8].

### 5.3 Screenshot [S7 s.2.9]

```
HCOPy:FORMat PNG            # BMP | GIF | PNG
HCOPy:DATA?                 # block: "#6333878BM..." ; "#6" = 6 digits follow, 333878 = byte count
HCOPy:SIZE:X? / HCOPy:SIZE:Y?
```

Strip the `#6<len>` header; the BMP then starts with `BM` [S7 s.2.9]. Via LAN the HO732 web page offers a screenshot too [S5 s.3.3].

### 5.4 Arbitrary waveform upload [S7 s.2.4.4; S8]

- `DATA <binary block>`: block header `#<digits><length>`, e.g. `#3512` followed by 512 bytes = 256 points; data are
  **16 bit integers**, two bytes per point, so the byte count is even [S7 `DATA`]. Value range and
  byte order are not stated in the parts read (unconfirmed).
- `FUNCtion:ARBitrary RAM` selects the user waveform (also `SINusoid|SQUare|PRAMp|NRAMp|TRIangle|WNOise|PNOise|CARDinal|EXPRise|EXPFall`);
  `DATA:SAVE "ABC.HRT"` stores it into non-volatile memory; `DATA:MODulation <block>` for a modulation waveform [S7].
- Memory depth "256 kPts", 250 MSa/s [S8 s.3]; points accepted per `DATA` block: unconfirmed. HMExplorer can transfer arbitrary
  curves over VCP [S5 s.1.2; S13].

### 5.5 Risks

- `*RST` returns to sine, amplitude 1 V, offset 0, **output OFF** (`OUTPut` `*RST: OFF`), load INF [S7 s.2.4.1]; it does not
  change LED brightness or display intensity [S7 s.2.3]. Good: `*RST` is safe for the output state.
- `OUTPut ON` with a wrong `OUTPut:LOAD` setting doubles or halves the voltage at the load; change load only when output is off.
- No USB-TMC; no HiSLIP.

---

## 6. Still unconfirmed (check read-only on the real units)

HMC8012: latest firmware and changes (login needed [S14]), `DATA:DATA?` framing. (`HCOPy:FORMat PNG` on 01.207: works, measured
2026-12-11, lab-setup.md.) HMC8042: screenshot
header and readback speed measured 2026-12-14 (hmc8042.md: a definite block of a 320×280 picture; readback updates
every 0.2–1.7 s over SCPI, 3–4 ms in the logger); `*RST` voltage/current still unknown (not sent). ZNB8: raw socket 5025, `*IDN?` string. SMB100A: `*IDN?`, HCOP block header.
HMF2525: which interface module is fitted, arbitrary value range and byte order.



## 7. Design hints from the documents

- Never send `*RST` automatically (it turns the ZNB source on, resets the SMB, clears the HMC8042's set values). Read before write;
  put every output-changing command (`OUTPut ON`, `OUTPut:MASTer`, `ARBitrary ON`, `SYSTem:RWLock`) behind a visible user action.
- End a session with `SYSTem:LOCal` on the Hameg instruments. Use `*OPC?` after overlapped commands (`INIT` on ZNB, `APPLy` on HMC804x).
- Screenshots: HMC8012, HMC804x and HMF answer `HCOPy:DATA?` directly; SMB100A and ZNB write a file first, then read it back and
  should delete it.
