# Instrument control, B1a: research notes R0 (2026-12-14)

For the code agents of B1a: read this instead of the sources. Marks: **(m)** measured (docs/bench, `probe/results/`),
**(c file:line)** read from code on branch `bench`, **(i)** inferred. Nothing here was run. Probe files are
`scripts/harness/bench/probe/results/<name>`; never open `2026-12-14-backup/before-8042-*.json` whole (one 20 kB line each).

## 1. HMC8012 (firmware 01.207), for a driver and a simulator

**Link (m):** USB CDC ACM, vendor `0x0AAD`, product `0x00FF`, USB serial `VCP<serial>`; open 115200 8N1, no flow
control (the baud is ignored), DTR and RTS on (the probes set both; Edge's `open()` does too). Commands and replies end
in **LF**; a reply's LF may come in a later chunk, so skip leading CR/LF and never take a chunk as a reply. Port open
4–5 ms, first reply at 7–16 ms (once 77 ms).

**Identity (m):** `*IDN?` → `HAMEG,HMC8012,029645241,01.207` and `HAMEG,HMC8012,029970603,01.207` (4 fields; match
field 2, key on field 3). `SYST:VERS?` → `01.207-02.430-03.730`.

**State queries a read-only driver needs (m, verbatim from `2026-12-11-campaign-vcp-029645241.txt` and the backups):**

| Query | Reply (owner's state) | Other replies seen |
| --- | --- | --- |
| `CONF?` | `"VOLT,4.0000000E+01"` (quotes included) | `"VOLT:AC,4.0000001E-01"`, `"CURR,2.0000000E-02"`, `"RES,4.0000000E+02"`, `"FRES,…"`, `"FREQ:VOLT,…"`, `"FREQ:CURR,…"`, `"CAP,5.0000000E-09"`, `"CONT"`, `"DIOD"`, `"TEMP, PT100, RTD"` |
| `FUNC?` | `"VOLT"` | `"VOLT:AC"`, `"CURR"`, `"CURR:AC"`, `"RES"`, `"FRES"`, `"FREQ"`, `"FREQ:CURR"`, `"CONT"`, `"DIOD"`, `"CAP"`, `"SENS"` (temperature) |
| `VOLT:DC:RANG?` | `4.00000000E+01` | `4.00000000E+00`, `4.00000000E+02`, `1.00000000E+03`; 400 mV range exists (`MIN`) |
| `VOLT:DC:RANG:AUTO?` | `0` | `1` |
| `ADCR?` | `SLOW` | `MED`, `FAST` |
| `VOLT:DC:NULL?` | `1` | `0` |
| `VOLT:DC:NULL:VAL?` | `4.410E-04` (029645241), `3.930E-04` (029970603) | `-1.692395E+00` (digits vary) |
| `TRIG:MODE?` | `AUTO` | `SING`, `MAN` |
| `CALC:FUNC?` / `CALC:STAT?` | `NULL` / `0` | `AVER`, `LIM`, `DB`, `DBM`, `POW` |
| `DATA:LOG:STAT?` | `0` | `1` while the meter logs on its own |
| `DATA:LOG:FNAM?` | `"/USB_FRONT/B0008.CSV"` (029645241), `"/USB_FRONT/A0005.CSV"` (029970603) | `"/INT/DATA/BT0001.CSV"` |
| `SYST:DATE?` / `SYST:TIME?` | `2026,12,14` / `19,42,35` (no leading zeros, whole seconds) | |
| `SYST:ERR?` | `0,"No error"` | `-113,"Undefined header"`, `-410,"Query INTERRUPTED"` (format `<int>,"<text>"`; one entry per query) |
| `*ESR?`, `*STB?`, `*OPC?` | `164`/`160` first read after power-on, `4` = error queue not empty, `1` | |
| `FETC?` | `-5.77011919E+00` | `-5.95650054E-04`, `0.00000000E+00`, `4.98035522E+02` |

- **`FETC?` format (m):** 9 significant digits, `[-]d.dddddddddE±dd`, no unit; always answers with the latest reading
  (also in CONT, DIOD, CAP, MAN trigger, where `READ?` hangs). The value has the null offset already taken off (i, from
  "with the DC V null offset subtracted", hmc8012.md:181). The meter's own log prints 6 decimals (`-3.066519`).
- **Over range (m):** `READ?`/`MEAS?` give `9.90000000E+37`; **`FETC?` does not**: it gave about 1.245 × range in
  resistance (`4.97809204E+02` on 400 Ω). On DC V over range with `FETC?` is unmeasured: treat ≥ 1.24 × range and
  ≥ 9.9E+37 both as over range (i).
- **No NPLC, no rate in Hz (m):** `SENS:VOLT:DC:NPLC?`, `VOLT:DC:NPLC?`, `SENS:NPLC?`, `SENS:RATE?`, `SENS:ADC:RATE?`
  are undefined (no reply). Only `ADCR?`.
- **Second function (m):** no command reads it (`FUNC2?`, `FETC2?`, `FETCH2?` → `-114`, no reply). It shows only in the
  meter's own log columns (`"DCV[V];DCI[A];P[W];Flag;Timestamp"`). The driver cannot know it is on.
- **Compound (m):** `CONF?;ADCR?;TRIG:MODE?` → `"VOLT,4.0000000E+01";SLOW;AUTO` (7–21 ms); `*IDN?;SYST:ERR?` →
  `HAMEG,HMC8012,029645241,01.207;0,"No error"`. Replies joined by `;`. (`ADCR?;:SYST:VERS?` also works.)

**Timing over VCP (m):** query round trip median 2.0–3.0 ms, p95 5–9 ms, max 34–41 ms; three in one line 7–21 ms.

**New readings (m):** `FETC?` changes 4.7–5.2/s at SLOW, 9.4–9.7/s at MED, 10.2–10.5/s at FAST (the ADC runs 200/s at
FAST in DC V, but the remote value follows the display). Own log, interval 0, DCV only: SLOW one row per 200 ms
exactly, FAST 4–5 ms. So the ADC period is ≈ 200 ms SLOW, ≈ 100 ms MED; polling at FAST sees ≈ 100 ms (D34).

**Polling does not disturb the meter's own log (m):** stick log at SLOW: 60 rows 200 ms apart under 3 980 `FETC?` polls
in 12 s (≈ 330/s); FAST: 4/5 ms steps, no gaps under 460 polls in 1.7 s, also with a screenshot. D34's 20–50/s is far
inside.

**Rules (m, hmc8012.md:10–50):** (1) one query at a time, read the whole reply; a second command before the reply is
read gives one reply and `-410`. (2) An unknown query, or one not allowed in the mode, gets **no reply**, only an error
queued: per-command timeout, then drain until quiet, then `SYST:ERR?` until `0,"No error"`. (8) Errors persist across
sessions: drain on connect. A cut-off reply poisons the next command (`-410`, old bytes): after any timeout drain first.
A power cycle gives DC V, **auto range on, null off and 0**, SLOW, AUTO: read the state again after every reconnect (D39).

**Remote and local (m, with a contradiction):** hmc8012.md:41 says any command puts the meter in remote ("Remote",
soft key "Unlock Keys", panel locked); lab-setup.md:103 saw a query-only LAN session leave both meters in local. Not
resolved: D41 measures it in the real run. `SYST:LOC`, `SYST:REM`, `SYST:RWL` are commands with **no reply**. A crashed tab leaves "Unlock Keys".

**A meter left streaming (m):** `DATA:STREAM 1` sends one endless line, no LF, values like `-1.3530E+00,` (5
digits, a comma after each), 5/s at SLOW to 200/s at FAST; `DATA:STREAM 0` stops it and 11–37 more bytes follow. At
connect: bytes arrive unasked, match `/^[-\d.E+,]+$/`, hold no LF, and bury any `*IDN?` reply. D34: offer "Stop the
stream", never send it unasked. What a query does while it streams is unmeasured.

**Safe in B1 (queries only):** every query of the table, `SYST:VERS?`, `*OPC?`, and the command `SYST:LOC` (D10, D37).
**Forbidden in B1:** `*RST`, `*CLS`, `DATA:DEL` (the third delete jams file access, rule 0), `DATA:STREAM`,
`DATA:DATA?`/`DATA:LIST?`/`DATA:POIN?`, `READ?` and `MEAS:…?` (`MEAS` reconfigures: 1.2–1.4 s, may change range),
`HCOP:*`, `CONF:*` (resets null), `SYST:REM`/`RWL`, every setting. No reply ever: `*OPT?`, `SYST:ERR:COUN?`,
`DATA:STREAM?`, `DATA:LIST?` without argument, `FUNC2?`. The console (D35) should refuse `MEAS`, `READ`, `DATA:`,
`HCOP:` and `LOG` queries too (i).

**Error codes (m):** `-101`, `-108 "Parameter not allowed"`, `-109`, `-113 "Undefined header"`,
`-114 "Header suffix out of range"`, `-222 "Data out of range"`, `-256`, `-257 "File name error"`,
`-410 "Query INTERRUPTED"`, `-510 "Such a query not allowed"`.

**Owner's state, end of 2026-12-14 (m):** both meters as the table's first column, not logging, local, DUT connected:
**nothing may be changed** (D37). COM9 = 029645241, COM12 = 029970603, COM10 = HMC8042 029979945, COM11 = 029979958
on NTNU09667 (COM names differ per PC). Clocks set 20:43:47 to ±4 ms; drift +76, −25 (meters), −33, −14 ppm.

## 2. HMC8042 (firmware 01.303), for a driver and a simulator

**Link (m):** as the meter, product **`0x0135`**; 115200 8N1, LF. Measured with PowerShell only: **Web Serial in Edge
was never tried on an HMC8042** (the HMC8012 was).

**Rules (m, hmc8042.md:14–80, short):**
1. Read the whole state first, change nothing on connect (channels are left armed with master off).
2. One query at a time, read the whole reply (two `*IDN?` → one reply and `-410`).
3. Unknown or bad-parameter query: no reply; `-113`, `-510` or `-224`, then `-410` at the next command. Timeout, drain,
   `SYST:ERR?` until `0,"No error"`.
4. Every channel command acts on the selected channel (`INST:NSEL 1|2`), which the front panel shares. Read
   `INST:NSEL?` on connect, select before each channel command, put the visitor's back at the end.
5. Compounds across subsystems need `;:`. `MEAS:VOLT?;MEAS:CURR?` → one value and `-113`; `MEAS:VOLT?;:MEAS:CURR?` →
   `0.000E+00;0.0000E+00`.
6. `OUTP?` = `OUTP:CHAN?` = armed, not live; live needs `OUTP:MAST?` 1 too. (`OUTP ON` also switches master on: never.)
7. Panel and `OUTP:CHAN?` can disagree (EasyRamp switched on while live): trust `MEAS:VOLT?` for "is it live".
8. Readback is stale for 0.3–0.65 s after master on (old value), 0.15–0.4 s after a set-value change.
9. A query after a setting waits for it (2–110 ms).
10. Never `*RST`, `*SAV`, `*RCL`, `DATA:DEL`.
11. Logging commands open the logging menu on the panel; no SCPI closes it.
12. **A log to internal memory plus file queries froze the USB interface** (`LOG?` 0.3–0.9 s, `DATA:*` no reply, then
    the serial *write* blocked and the port would not reopen until a power cycle). B1: never `LOG?`, `LOG:*`, `DATA:*`;
    every write has a timeout (D36).
13. A power cycle may bring back an older saved state: read the state again.
14. **`MEAS:VOLT?` reads 0 while the output is off, whatever is on the terminals** (the stick log saw 12.5 V there).
    Show and log an off channel as off/blank, never 0 V.
15. Any command puts it in remote; `SYST:LOC` gives the panel back (`SYST:RWL` shows a lock box only `SYST:LOC`
    clears). Errors persist; first `*ESR?` after power-on 148.

**Queries and replies (m, verbatim from `2026-12-14-campaign-8042-vcp-029979958.txt`, `load560-8042.txt`, backups):**

| What | Query | Reply |
| --- | --- | --- |
| Identity | `*IDN?` | `Rohde&Schwarz,HMC8042,029979958,HW42000000,SW01.303` (and `…,029979945,…`): **5 fields** |
| Version, clock | `SYST:VERS?`, `SYST:DATE?`, `SYST:TIME?` | `01.303-02.420-03.720`, `2026,12,14`, `19,48,28` |
| Selected channel | `INST:NSEL?` (also `INST?`) | `1` or `2` |
| Measured V | `MEAS:VOLT?` | `0.000E+00`, `5.000E-01`, `8.000E+00` (1 mV; `1.0000E+01` at ≥ 10 V per hmc8042.md:116) |
| Measured I | `MEAS:CURR?` | `0.0000E+00`, `9.0000E-04`, `1.4200E-02` (0.1 mA) |
| Measured P | `MEAS:POW?` | `0.00E+00`, `1.10E-01` (10 mW) |
| Set V, set I | `VOLT?`, `CURR?`, `APPL?` | `6.000E+00`, `5.0000E-01`, `6.000E+00, 5.0000E-01` (comma and space) |
| Armed | `OUTP:CHAN?` (= `OUTP?`) | `1` / `0` |
| Master | `OUTP:MAST?` | `0` / `1` |
| CV/CC and trips | `STAT:QUES:INST:ISUM<n>:COND?` | bit 0 (`1`) = **CV**, bit 1 (`2`) = **CC** (the manual has them swapped), `8` OPP, `512` OVP, `1024` fuse; seen `1`, `2`, `9`, `512`, `1025`; on an off channel 0/1/2 mean nothing; the CC bit lags 0.85 s |
| Trip flags | `VOLT:PROT:TRIP?`, `POW:PROT:TRIP?`, `FUSE:TRIP?` | `0` / `1` (a trip disarms the channel, master stays on) |
| Errors | `SYST:ERR?` | `0,"No error"`; `-113,"Undefined header"`, `-224,"Illegal parameter value"`, `-410,"Query INTERRUPTED"`, `-510,"Such a query not allowed"`, `-222`, `-221,"Settings conflict"`, `-250`, `-251` |
| Whole poll | `INST:NSEL 1;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2;:MEAS:VOLT?;:MEAS:CURR?` | `0.000E+00;0.0000E+00;0.000E+00;0.0000E+00` |
| Set values, both | `INST:NSEL 1;:VOLT?;:INST:NSEL 2;:VOLT?` | `6.000E+00;7.000E-01` |
| Same subsystem | `VOLT?;CURR?;OUTP:CHAN?` | `6.000E+00;5.0000E-01;1` |

Never ask `FUSE:LINK? <own channel>` (no reply, `-224`). `STAT:QUES:COND?` (summary) lagged or disagreed once: read
`ISUM<n>:COND?`. The summary poll leaves the selection on channel 2, so a poll must end with `;:INST:NSEL <found>` or
restore on stop (D36 names stop, disconnect and before `SYST:LOC`; restoring at the end of every poll line costs nothing
and survives a crashed tab) (i).

**A measured-value query that names the channel without selecting it: unmeasured.** No probe tried `MEAS:VOLT? OUT1`,
`MEAS:VOLT? (@1)` or the like; only `APPL <V>,<A>,OUT1` (a setting) is known to take a channel. D36 asks to probe once
in the real run; a wrong form gets no reply and queues `-113`/`-224` (rule 3), so probe with a timeout and drain.

**Timing (m):** single query median 1.8–2.3 ms (p95 2.3–2.6, **max 65–102 ms**); `MEAS:VOLT?;:MEAS:CURR?` 3.8 ms; both
channels in one line 8.7 ms (p95 15, max 69); `ISUM1:COND?` 2.7 ms. The readback changes at most every 0.2–1.7 s
(median 0.75 s), so 1–2 polls a second lose nothing. A setting takes effect at the terminals 30–90 ms after it is sent.

**State as found (m):** 029979945: both channels armed, 15 V (60 mA, 50 mA), master off, selected 1. 029979958: CH1
armed 6 V / 0.5 A, CH2 off 0.7 V / 0.5 mA, master off. Both: OVP, OPP and fuse off, not logging.

**The supply's own log file (m, `2026-12-14-pair-P203500.CSV`; LF, no quotes):** `#Device;HMC8042`,
`#Device Name;NO NAME`, `#Format;LOG`, `#Date;2026-12-14`, `#Version;01.303-02.420-03.720`, `#Serial No.;029979958`,
`#Mode;Count`, `#Logging Interval[s];0.010`, `#Specified Logging Count;400`, `#Sequence;Off`, per channel
`#CH1 Voltage Target[V];1.000`, `#CH1 Current Target[A];0.020`, `#CH1 EasyArb;On`, `#CH1 OVP;Off` …,
`#Start Time;20:34:54`, `#Stop Time;20:34:58`, `#Actual Count; 400`, then `U1[V];I1[A];Timestamp` and rows
`0.254;0.0004;20:34:54:010` (3 decimals V, 4 A). Its row times are 0.4–1.2 s early (hmc8042.md:283).

## 3. The HMC log shape both readers accept

One reader: `lib/inl/logs.ts` `readPart` (c :39–43) goes through `streamWaveform` → `streamHmcLog`
(c stream/index.ts:218), the plotter through `parseHmcLog` (c loaders.ts:707); both run `HmcReader` (c hmcLog.ts:144).

**Detection, `isHmcLog(head)` (c hmcLog.ts:51–57):** a BOM is skipped; the first line, trimmed and unquoted, matches
`/^Rohde\s*&\s*Schwarz\s+HMC\s*80\d\d\b[^\n]*Log/i` (meter), **or** the first line matches
`/^#\s*Device\s*[;:\t,]\s*[^\n]*HMC\s*80\d\d/i` and `/^#\s*Format\s*[;:\t,]\s*LOG\b/im` matches in the first 8192
characters (supply). The title must be line 1.

**Header (c hmcLog.ts:195–216, 104–132):** lines end in LF; a trailing CR is dropped (the real meter mixes both).
Empty lines are skipped. Every line until the column line is a field: with `;` or tab, key = the part before it,
unquoted, a trailing `:` dropped (`"Date:"; 2026-12-15`, `#ADC Rate;Slow`, `#Serial No.;029970603`); `[unit]` in a key
is the unit. Keys with a meaning (any case): `Date` (`yyyy-mm-dd`), `Device`, `Serial No.`, `Version` or `Firmware`,
`Actual Count`. **`Start Time` and `Stop Time` are plain fields: the time origin is the header's date plus the first
row's time** (c :396–399), as `new Date(y, m-1, d, h, min, s, ms)` in the reader's local zone. `Actual Count` only adds
the warning `The header says N value(s) were logged; M row(s) were read.` when it differs: leave it out (D40).

**Trap (c hmcLog.ts:204–214):** a header line that does **not** start with `#`, has a `;`, and whose every part starts
with a letter and has no `": "` inside is taken as **the column line** (e.g. `"Function:"; DCV` would be). Lines whose
value starts with a digit (`"Date:"; 2026-…`, `"Start Time:"; 09:…`) are safe. **Write every settings line with a
leading `#`**; section titles without `;` (`"Measurement Settings:"`) are safe. A non-`#` line of only digits and
punctuation before the column line throws `HMC log: line N holds data before any column line`.

**Column line (c hmcLog.ts:206–238):** quoted or not, a trailing `";` or `;` tolerated; separator `;`. `Timestamp`
(any case) is the time column, names starting `Flag` are flag columns, every other column is a value `name[unit]`.
Meter, as it writes it: `"DCV[V];Flag;Timestamp";` (c hmcLog.test.ts:149); other functions as `<name>[<unit>]`
(the meter's own `DCI[A]`, `ACV[V]`; its names for resistance etc. are not in the repo (i)). Supply:
`U1[V];I1[A];U2[V];I2[A];Timestamp`. A title or `#Device` with `8012` gives the layout "R&S HMC8012 log", else
"R&S HMC804x log" (c :392–402).

**Rows (c hmcLog.ts:259–323):** split on the separator; fewer fields than the highest used column → skipped, warning
`Skipped N line(s) with fewer than K fields.` Values by `Number()` (so `-3.066519` and `-5.77011919E+00` both read;
a decimal comma too). A blank or non-numeric value is NaN ("shown as gaps", warning
`N value field(s) were not numbers and are shown as gaps.`). **A row whose values are all blank and has no flag is
dropped** (warning `Skipped N line(s) without a readable timestamp or value.`). Flag: empty, one space or `-` = none;
any other text becomes a digital channel of that name. After the column line, a `#` line is not a row: the first 16 are
kept as fields, the rest ignored silently (so a `# clock pair: …` or gap line inside the rows is harmless) (c 186–191).
Fewer than 2 rows → throws `HMC log: fewer than 2 rows could be read.`; no column line → throws (c 453–456).

**Timestamp, `hmcTimeMs` (c hmcLog.ts:60–77):** fast path exactly 12 characters `hh:mm:ss:mmm` (hh < 24, mm < 60,
ss < 61); else `h:mm:ss`, `hh:mm:ss:d{1,3}` (after a colon the digits are milliseconds as a number, so `:5` = 5 ms and
4+ digits fail) or `.`/`,` plus a fraction. **Always write three digits.** Unreadable → the row is skipped.

**Midnight and back steps (c hmcLog.ts:264–275):** a time lower than the row before by **more than 12 h** adds a day; a
lower time by less is kept as it is (X goes back) and counted: warning
`The time steps back N time(s) by less than 12 hours; those rows are kept where they are.` So inside one file: no gap
may hide a day (a gap of 12–24 h whose next time of day is later reads as the same day; ≥ 24 h loses whole days), and a
DST step back in October reads as a back step. Hence D40: a new file after about an hour's gap.

**What `lib/inl` adds (c logs.ts:76–141, 170–234):** the measured channel is the first value column (or by name);
absolute times need the header date, else the part is "no-time" and cannot be paired by clock. Files join into one log
when their names share a stem and differ in a **trailing number** (`A0.CSV`, `A1.CSV`; same channel and unit) and the
next starts 0 to 24 h after the previous ends. **Name the bench's files `<stem><n>.CSV`** so a reload's file joins.

**The owner's real files** (c hmcLog.test.ts:145–152) are the example below plus `"Stop Time:"; 00:00:01`,
`#AC Filter;------`, `#Input Imp.;10M`, `"Actual Count:";6        ;` and flags such as `Overrange `.
`lib/inl/synth.ts:386–405` `hmcText(spec)` already writes that shape (a model for the writer).

**Example the bench writes, meter (D40; DC V, 40 V, SLOW, null on):**

```
"Rohde&Schwarz HMC8012 -Log-File"
"Date:"; 2026-12-15
"Start Time:"; 09:30:00

"Measurement Settings:"
#ADC Rate;Slow
#Function;DCV
#Range[V];40
#Auto Range;Off
#Null;On
#Null Value[V];3.930E-04
#Serial No.;029970603
#Version;01.207

"Logging Settings:"
#Mode;Unlimited
#Logging Interval[s];0.000
#Logged By;Instrument control, FETC? polled, PC clock

"DCV[V];Flag;Timestamp";
-3.066519;;09:30:00:123
-3.066521;;09:30:00:324
```

**Supply:**

```
#Device;HMC8042
#Device Name;NO NAME
#Format;LOG
#Date;2026-12-15
#Version;01.303-02.420-03.720
#Serial No.;029979958

#Mode;Unlimited
#Logging Interval[s];1.000
#Logged By;Instrument control, MEAS polled, PC clock

#Start Time;09:30:00

U1[V];I1[A];U2[V];I2[A];Timestamp
6.000;0.0142;;;09:30:00:412
6.000;0.0142;;;09:30:01:415
```

Verified by reading the code (not run): title and `#Device`/`#Format` detection, `Date`, `Serial No.` and `Version`
pick-up, `#` settings lines, both column lines, the rows, blank CH2 as gaps with one warning. Inferred: the names of the
added `#` lines (`Function`, `Range`, `Null`, `Logged By` are free text to the reader), dropping `#AC Filter` and
`#Input Imp.` (no query reads them on 01.207). **Consequence of the dropped-row rule:** a supply with both channels
off (master off: the normal state today) writes only all-blank rows, the reader drops them all and then **throws**
(fewer than 2 rows). Options for the coder: write no row while every channel is off (events file says why), or accept
that such a file opens only once an output was on. D40's unit test should cover it.

## 4. Serial monitor code the bench imports unchanged

**`lib/serial/port.ts`** (worker or page; needs only a `SerialPortLike`):
- `SerialPortLike extends EventTarget { readable; writable; connected?; open(LineSettings & { bufferSize }); close(); getInfo(): PortIds; setSignals(); getSignals() }` (c :25–35).
- `export const stamp = (): number => performance.timeOrigin + performance.now()` (c :126–128): the clock of every
  chunk. A clock pair is `{ stamp: stamp(), wall: Date.now() }` (`ClockPair`, c format.ts:23).
- `static SerialLink.open(port, options: LinkOptions, host: LinkHost | null = null, confirmTouch = false): Promise<SerialLink>` (c :186).
  `LinkOptions { settings: LineSettings; dtr?; rts?; pacing?; connectCommands?: readonly Uint8Array[]; connectDelay?; onChunk(bytes: Uint8Array, t: number): void; onEvent?(e: LinkEvent): void; signalPollMs?; reconnectHintMs? }` (c :103–116).
  It claims the port at the host, calls `port.open({...settings, bufferSize})` (64 KiB at 115200), keeps one writer,
  starts the read loop, polls `getSignals()` every `signalPollMs` (1000) and sends `connectCommands`.
- Read loop (c :263–323): each chunk → `onChunk(bytes, t)`, `t` stamped right after `reader.read()`; the five
  recoverable errors get a new reader and an `error` event; anything else is a loss.
- `LinkState`: `closed | opening | open{since} | waiting{since, reconnect} | ask{since, choices} | failed{name, message}`;
  `LinkEvent`: `state | error | lost{t, message} | gap{from, to} | signals` (c :60–77).
- Lost (c :326–372): port closed, state `waiting`, one retry of the same port after 250 ms; `resume(port, tries = 3)`
  reopens with the same settings, sends `connectCommands` again, emits `gap`. `ask(ports)`, `choose(i)`, `rescan()`.
- `send(bytes: Uint8Array, pacing?): Promise<void>` (c :455): FIFO, resolves when `writer.write` resolved, rejects
  when not open, closed or lost. **No timeout**, and `clearQueue()` cannot drop the write in progress.
- `close(): Promise<void>` (c :394): cancels the reader first, awaits the loop, releases the writer, `port.close()`.
- `counters` (`rxBytes`, `txBytes`, `lastRx`, `lastTx`, `losses`, `reconnects`). No reply framing: the bench's SCPI
  session reads to LF on top of `onChunk` (i).

**`portRules.ts`:** `LineSettings { baudRate; dataBits: 7|8; stopBits: 1|2; parity; flowControl }`, `DEFAULT_SETTINGS`
= 115200 8N1 none (c :9–17); `PortIds { usbVendorId?; usbProductId?; … }`, `sameIds`, `idsKey` (`usb:0aad:00ff`),
`requestFilter(ids)`; `pickRequested`: the one free port with these ids new to the context, else the only free one,
several → `ask` (c :122–129); `pickReconnect`: one free port and one waiting link → it, else `ask` (c :137–147).

**`ports.ts`:** `new PortManager(serial)` with `serial: EventTarget & { getPorts() }` (listens to `connect` and
`disconnect`); `prime()`; `candidates()` (granted, connected ports with `ids`, `busy`, `seen`); `pick(ids)`;
`open(port, options)`; `openRequested(ids, options)` → `{kind:'open',link} | {kind:'ask',ports} | {kind:'none'}`;
`reopen(entries)`; `scan(ids, preferFresh)`; `dispose()` (c :25–149).
- **How the worker gets a port (c worker/serial.worker.ts:19, core.ts:186–187, protocol.ts:63–83):** nothing is
  transferred. The page calls `navigator.serial.requestPort({filters})` on a click and posts only the port's
  `usbVendorId`/`usbProductId`; the worker has its own `navigator.serial` (`new PortManager(self.navigator.serial)`,
  `prime()` at start) and takes the port that is new in its `getPorts()`.
- **The `ask` case:** two alike instruments give `ask`. For D39 the bench can go round the rule: `candidates()` and
  `open(port, …)` are public, so open every free `0x0AAD` candidate, ask `*IDN?`, bind by serial. After a loss `scan`
  runs by itself on `connect` and may put two links in `ask`: answer `link.choose(i)`, re-identify, and swap which
  driver owns which link (i).

**`logger/sink.ts`:** `LogFile { logger; loggerId; name; format; index; pair: ClockPair; stamp; wall; bytes; records }`
(the writer raises `records` before `write`), `CloseReason = 'rotate' | 'stop' | 'move'`,
`LogSink { open(file); write(file, data: Uint8Array); close(file, reason) }`, `MemorySink` (`files`, `text(file)`).

**`logger/journal.ts`:** `static Journal.start(root: DirLike, o?: { dest?; flushMs?; manifestMs?; wall?; mono?; timer?; lock? }): Promise<Journal>`
(c :210) makes `root/s-<base36 time>-<6 random>/` and holds the Web Lock `serial-journal:<session>` (`sessionLock`,
c :62). It is a `LogSink`: `open(file)` takes the spare sync handle (entry id `j000001`…), `write` appends at once,
`close(file, reason)`; `flush()` at most every 100 ms by a timer; the manifest (`manifest-0.json`, `manifest-1.json`
in turn) at open/close and byte counts every 1000 ms. A session folder holds the two manifests, one `j<6 digits>` per
log and a spare. Also `entries`, `listen(fn)` (`open | close | released | error`), `released(entry)`,
`file(entry): Promise<Blob>`, `read(entry, at, buf)` (open file), `markDone`, `forget(entry)`, `dispose()` (open
entries stay `open`, as after a crash). Needs `createSyncAccessHandle`: **dedicated worker only**.
- **`files.ts`:** `DirLike`, `FileLike`, `SyncHandle`, `asDir(handle)`, `syncHandle`, `removeIfThere`. `serialRoot()`
  is the serial monitor's (`serial/`); the bench's root:
  `asDir(await (await navigator.storage.getDirectory()).getDirectoryHandle('bench', { create: true }))`.
- **`recover.ts`:** `scanLogs(root, alive: (session) => boolean): Promise<FoundLog[]>`,
  `FoundLog { session; dir; manifest; entry; status: 'interrupted' | 'unsaved' | 'browser' | 'saved'; size; keep }`;
  `heldSessions(): Promise<Set<string>>` (`navigator.locks.query()`, prefix `serial-journal:`), so
  `alive = (s) => held.has(s)`; `logFile(log)`, `settle(log, 'done' | 'keep' | 'discard')`, `prune(root, alive)`. Page or worker.
- **`download.ts`:** `keptLength(file, format)` (to the last LF), `logBlob`, `downloadName(entry)` (the name as it is
  when it has an extension), `offerDownload(blob, name)` (page only), `downloadEntry(sessionDir, entry, keep?)`.
  **`copy.ts`** (B1b): `DiskCopy`, `saveKept`.
- **`format.ts`:** `LogFormat = 'raw' | 'text' | 'csv' | 'json'` (use `'csv'` for HMC files), `LOCAL_ZONE`,
  `localFields(wall, zone)`, `dateText(d)`, `clockText(d)`, `isoLocal`, and `clockLine(format, pair, zone)` (c :132) →
  `# clock pair: unix_ms=1765700000000 stamp_ms=1765700000000.123 local=2026-12-14T09:13:20.000+01:00` + LF (`text`) or CRLF (`csv`).
- **Test fakes:** `fakefs.ts`: `MemDir`/`MemFile` (sync handles lock; `crash()` frees them), `FakeTime { now; timer; clear; clock; advance(ms) }`,
  `settle()`, `rig()` = `Journal.start(new MemDir('serial'), { lock: false, wall: () => BASE + time.now, mono: time.clock, timer: time.timer })`.
  `testkit.ts`: `BASE`, `euZone()`, `csvRows`.

**Worker creation (c worker/spawn.ts:10–12)**, in a file of its own because `import.meta` cannot load in Node tests:

```ts
// @ts-expect-error -- tsconfig uses module: node16 which flags import.meta.url; Next.js bundles module workers
const w: Worker = new Worker(new URL('./serial.worker.ts', import.meta.url), { type: 'module' });
```

`worker/protocol.ts` types the messages as two unions: `Command` (page → worker, each with `req`) and `WorkerEvent`
(first `ready`), plus `errorOf(e)`.

**Simulated devices (`lib/serial/devices/`):** `type DeviceProgram = (d: Device) => Promise<void>` over
`Device { lineEnd; random; print(text?); write(data); readLine(timeout?): Promise<string | null>; read(timeout?); time(); sleep(s); onSignal; signals(); log(note); unplug(s) }`
(seconds; a stopped wait rejects with `DeviceStopped`). `run(program, { clock, seed, lineEnd, output(bytes), … }): DeviceRun`
with `input(data)`, `stop()`, `done` (c run.ts:11–58); `VirtualClock` (`advance(s)`, `advanceTo`), `realClock()`;
`simulate(program, { seconds, seed, lineEnd, steps })`. An instrument is a loop of `await d.readLine()` and
`d.write(reply + '\n')`. No `SerialPortLike` over a device exists in `lib/`; `port.test.ts:108` `StubPort` is the model
(a `ReadableStream` with a kept controller, a `WritableStream`, `connected`): the bench writes its own in `lib/bench/`.

**Browser harness (B1b):** `scripts/harness/serial/fakeSerial.js` replaces `navigator.serial` in window and worker;
its ports are the devices of `globalThis.__serialDevices` (it uses `DEVICES`, `deviceById`, `run`, `realClock`),
configured by `__fakeSerialConfig = { ports: [{ device, usb?, granted?, … }] }`. `lib.mjs`
`installFakeSerial(context, { ports, workerGlob, marker, bundle })` (c :185–209) injects it with
`context.addInitScript` and, for the worker, with `context.route('**/_next/static/**/*.js')`, prefixing the chunk that
holds the marker string (`__SERIAL_WORKER__`, `serial.worker.ts:18`). The bench needs its own marker and bundle.

## 5. Unit tests

- `npm test` = `scripts/run-unit-tests.mjs`: every `lib/**/*.test.ts`, compiled by `tsc` to a temp folder as CommonJS
  (`module: node16`, `strict: false`, lib `dom` + `ES2022`), run with `node --test`, `TZ=Europe/Oslo`. One file:
  `node scripts/run-unit-tests.mjs lib/bench/x.test.ts`. Tests: `import test from 'node:test'; import assert from 'node:assert/strict';`.
- No DOM; Node's `ReadableStream`, `EventTarget`, `Blob`, `performance`, `DOMException` exist. A file with
  `import.meta` cannot be imported by a test.
- Clocks: no `mock.timers` in `lib/`. Injected instead (`FakeTime`, `VirtualClock`, `wall`/`mono`/`timer` options).
  `SerialLink` uses real `setTimeout`, so tests over it run in real time: give the session queue and the poller an
  injected clock and timer. CI is Node 22 (CLAUDE.md).
- `tsconfig.strict.json` lists folders by hand; `lib/serial`, `lib/inl`, `lib/waveforms`, `lib/ui`, `components/UI`
  are in, **the bench's are not**: add `"lib/bench/**/*"`, `"components/Bench/**/*"`, `"pages/instruments/**/*"` (i:
  newer tools did; `check:repo` does not demand it).
- A dynamic import of our own file takes `// @ts-expect-error` on the line before `import('./x')` (no `.js`).

## 6. Route chores for `/instruments/main`

`npm run check:repo` (`scripts/check-repo.mjs`) rules a new route meets:

| Rule | What to do |
| --- | --- |
| 5a (c :417–433): `'/instruments/main'` appears in `pages/index.tsx` or `lib/ui/toolCatalog.ts` | a `SiteTool` in `toolCatalog.ts` |
| 5c (c :453–503): the page file contains `<PageHead`; an `ogImage="…"` literal exists under `public/` | name an image only once it exists |
| Translations (c :688–736): every `lib/ui/i18n/*.ts` has `en` and `nb` with the same keys (or `nb` in `<stem>Nb.ts`), no key twice across files, `lib/ui/translations.ts` contains `'./i18n/<stem>'` | below |
| Page meta (c :777–855): `lib/generated/page-meta.json`, `page-head.json` list every route | run `npm run generate:meta`; add `'/instruments/main': 'Instrument control'` to `CANONICAL_TITLES` (c generate-page-meta.mjs:38) |
| Sizes (c :332–352): files in `docs`, `pages`, `components`, `lib`, `styles` under 40 960 B | split early |
| Static bans, case-exact imports, licences, lockfile | no new package is needed |

The serial monitor's card commit `baf6506f` touched: `lib/ui/toolCatalog.ts`, `lib/ui/i18n/home.ts`,
`lib/ui/i18n/serialNote.ts` (+`Nb`), `lib/ui/i18nRegister/serial.ts`, `lib/ui/translations.ts`,
**`lib/ui/uiModules.test.ts`**, `components/Serial/SerialNote.tsx`, `styles/SerialNote.module.css`, the page, the OG image.

- **Card:** `SiteTool { id; href; group: 'electronics'; titleKey; categoryKey; descKey; icon: HomeIconName; accentLight; accentDark; tagsKey?; searchKeywords?; aliases? }`
  (c toolCatalog.ts:9–24), as the `serial` entry (c :196–212), with `home.tool.bench.title|category|desc|tags` in
  **both** `en` and `nb` of `lib/ui/i18n/home.ts` (tags `|`-separated).
- **Icon:** the name in `HomeIconName` (c components/Home/ToolIcon.tsx:5) and an SVG beside `serial` (c :332).
- **`lib/ui/uiModules.test.ts:65,78`** asserts `SITE_TOOLS.length === 32` and `electronics: 10`: now 33 and 11.
- **Words** (as `hash`): `lib/ui/i18n/bench.ts` exporting `en` and `nb: Record<keyof typeof en, string>`; in
  `lib/ui/translations.ts` `import { en as benchEn, nb as benchNb } from './i18n/bench';` spread into `en` (c :275)
  and `nb` (c :468); `lib/ui/i18nRegister/bench.ts` =
  `import * as bench from '../i18n/bench'; import { registerI18nModules } from '../i18nCore'; registerI18nModules([bench]);`;
  the page's first line `import '../../lib/ui/i18nRegister/bench';`. Keys are global: prefix `bench.`. `const { t } = useI18n()`.
- **PageHead (c components/PageHead.tsx:8–16):** `title`, `description`, `path="/instruments/main"`, `ogImage?`
  (default `/og/home.png`), `ogAlt?`, `themeColor?`, `noIndex?`.
- **OG image:** no generator script. `public/og/serial-monitor.png` (1200 × 630) was an HTML card shot by headless
  Edge through the serial harness's `playwright-core`; the HTML was not kept (docs/serial-monitor/notes-S5d2.md:14).
- **README.md** has a tools table (not checked). `lib/ui/storageManager.ts:43` maps a `localStorage` prefix
  (`['serial.']`) to a tool: add `bench.` if the page stores settings.
- **A plain panel page (model `pages/hash/main.tsx`):** `useDesignSystemPage(accentLight, accentDark)` (`lib/ui/theme`);
  root `<div className={styles.page} data-ds="v2">`; `<PageHead/>`;
  `<ToolHeader title workspaces? activeWorkspace? onWorkspaceChange? actions? showExperienceMode? allowWideView? />`
  (`WorkspaceTab { id; label; badge? }`; brings the home link, theme, language); `<main>`.
  `PillTabs { items: { id; label; badge?; icon?; disabled? }[]; value; onChange; ariaLabel; size?; variant?: 'segmented' | 'subtle' }`;
  `TeachingCallout { title; children; formula?; theoryLabel?; onTheoryClick?; forceShow? }`; `components/UI/Fields.tsx`:
  `Field({ label, help?, wide?, children })`, `Select({ value, onChange, options, disabled? })`,
  `Checkbox({ label, checked, onChange, disabled? })`, `NumberInput({ value, onChange, min?, max?, step? })`.
  `styles/design-system.css`: `--ds-bg`, `--ds-surface(-elevated)`, `--ds-well`, `--ds-border(-strong)`,
  `--ds-ink(-2|-3)`, `--ds-accent(-soft|-ink)`, `--ds-good|warn|bad(-soft)`, `--ds-radius-card|ctrl|pill|sm`,
  `--ds-shadow-card`, `--ds-font-ui|mono`, `--ds-focus-ring`.
- **The honest note (model `components/Serial/SerialNote.tsx`, 35 lines, `styles/SerialNote.module.css`):** an
  `<aside aria-label>` under the title bar: a `<strong>` lead and one sentence, a "What is checked" / "Less" toggle
  opening two paragraphs; keys `serialNote.aria|lead|now|more|less|checked|limits`. B1a's must say: unit tests on
  simulated instruments and one real run, no browser harness yet (D33); FAST gives about 10 readings/s (D34); pairing
  by the PC clock is good to about 100 ms plus the poll interval (D42); a crashed tab can leave "Unlock Keys" (D41).

## 7. Log hub facts D38 rests on

- **Staying loaded (m, docs/log-hub/findings.md:27–50):** Edge freezes a hidden tab at **900 s**. A Web Lock stops it
  **only when the page holds it**: taken in the worker it was granted and the tab froze all the same (3 of 3). On a
  busy PC the lock did **not** stop Edge *discarding* a background tab (after 58 s to 8 min; on a quiet PC it lived
  20 min); a window of its own lived. No wake-lock measurement is there: the screen wake lock is the bench's own
  rule (it is released when the page hides, hence taken again on `visibilitychange`) (i).
- **Storage (Log hub D36):** one OPFS folder per tool (`serial/`, `bench/`, `log-hub/`), each with its own size and
  "Clear logs" in the storage manager. Bench D32: root `bench/`; the lock prefix stays `serial-journal:`.

## 8. Open questions and risks

1. **A supply with every output off gives a file the reader refuses** (all-blank rows dropped, under 2 rows throws;
   §3). Today both supplies sit with master off. Decide: no rows while all is off, or accept.
2. **`SerialLink.send` has no timeout** and the write in progress cannot be dropped (§4). D36's write timeout must be
   the bench's own race, then `link.close()`; whether `port.close()` returns on a frozen HMC8042 (rule 12) is unknown.
3. **`FETC?` and the key lock** (D41): the docs disagree (§1); the front-panel button waits for the real run.
4. **HMC8042 over Web Serial in Edge is unmeasured** (PowerShell only); `SerialLink` also polls `getSignals()` each
   second, untested on these ports (raise `signalPollMs` if it disturbs).
5. **No channel-addressed `MEAS` query is known** (§2); each poll changes the panel's selected channel for a few ms,
   and a crashed tab leaves it changed unless every poll line ends by restoring it.
6. **Header lines without `#`** can be taken for the column line (§3).
7. **Second function** cannot be read (§1): with DCI on, `FETC?` still gives the first function and the meter's own
   log slows to a row per 600 ms at SLOW, so D34's row-count check would differ.
8. **Over range on DC V with `FETC?`** is unmeasured (resistance gave 1.245 × range, not 9.9E+37).
9. **Reader zone:** the file has local time of day and one date; read in another zone, or across the October DST
   hour, it shifts or shows a back step. The events file's clock pair line (UTC ms) is the way back.
10. **Meter row digits:** the meter's log has 6 decimals, `FETC?` 9 digits; D34 compares to 6. Write `toFixed(6)` or
    the full digits (both are read)? Recovery must scan only `bench/` (`heldSessions()` sees every tool's locks).
11. **B1b:** `fakeSerial.js` takes devices only from a `__serialDevices` bundle built from `lib/serial/devices`; the
    bench needs its own bundle and worker marker (§4). `uiModules.test.ts` counts tools (§6).
