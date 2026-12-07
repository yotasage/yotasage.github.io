# N1d-1: The owner's lab instruments, research (2026-12-07)

Run: Claude Code, Opus 5.5, workstation, 2026-12-07. Research only, no site code, no installs. Sources were fetched on 2026-12-07; anything not read in a maker's manual or programming guide is marked **not confirmed** (list in section 7).

Contents: 1 what each instrument saves, 2 recognition by content, 3 layouts per format, 4 the existing Touchstone and CSV paths, 5 samples and reference readers, 6 recommendation and split, 7 not confirmed.

## 1. What each instrument saves

| Instrument | Saves (front panel / USB, and PC software) | Measured data the plotter could show | Relevant? |
|---|---|---|---|
| Keysight N9322C (spectrum analyser) | State `.STA`, trace `.TRA` (binary, own recall), setup `.SET`, screen `.JPG`, limits `.LIM`, trace data `.CSV` ("records the trace data and available for review on PC"), task planner `.TPF`; Spectrum Monitor logging `.SPE` or `.CSV` (200-1500 frames per file); marker and peak tables to CSV (User's Guide N9322-90002, "Locating and Viewing Files", "File Logging", "Exprt Table to CSV") | Trace CSV (amplitude vs frequency), spectrogram CSV | Yes, but the CSV layout is not documented: wait for the owner's files |
| R&S ZNB 8 (VNA) | Touchstone `.snp` (v1.1 "ZNx", v1.1, v2.0), ASCII `.csv`, Matlab `.dat`; one file per channel; Re/Im, lin mag-phase or dB mag-phase; raw or "Formatted Values" (ZNB User Manual v74, 4.4.2 and "Trace Data" export dialog) | S-parameters, any trace (incl. memory, time domain, power/CW sweeps) | Yes: Touchstone (read already, fixes in section 4) and CSV (documented with example) |
| PicoVNA 108 (VNA, PicoVNA 3/5 software) | PicoVNA 3: File > Save Measurements, Touchstone `.s1p`/`.s2p` and other formats chosen in a dialog, frequency always in MHz; Save-on-trigger files (one file per sweep, or one per parameter with a column per sweep). PicoVNA 5: Export Data > S-Parameters (Touchstone; several channels go into a ZIP of Touchstone files), CSV (more data types, several channels in one file), raw a/b data (User's Guide pvug-4 6.3.8, 6.5; PicoVNA 5 User's Guide v5.2.4, 4.11) | S-parameters, other trace formats, raw a/b | Touchstone yes (read already; ZIP of `.snp` new); CSV and raw a/b: layout not documented, wait for files |
| Tektronix RSA306B + SignalVu-PC / RSA API | SignalVu-PC: acquisition data with setup `.tiq`, acquisition data export `.csv` or `.mat`, results export `.csv`, selected trace (extension varies), measurement settings `.txt`, setup `.setup`, pictures; recording: `.r3f` (SignalVu-PC Printable Help 077-0720-09, "Data, Settings, and Picture File Formats"). RSA API: IF streaming to `.r3f` or `.r3h`+`.r3a` (and Midas 2.0), IQ streaming to `.tiq`, `.siq` or `.siqh`+`.siqd` (and Midas 2.0) (RSA API Programming Reference 077-1031-04) | IQ time records (complex baseband), raw IF samples (real, 112 MS/s), spectra and other traces | Yes: TIQ, SIQ, R3F/R3H+R3A, the `.mat` export documented; results CSV only in outline |
| R&S HMC8012 (DMM) | Logging to internal memory (50 000 values) or USB stick (FAT, 4 GB), file format CSV or TXT; settings; screenshots (HMC8012 User Manual de/en 06, 6.3) | Time series of the main (and second) reading | Yes: CSV documented with example |
| R&S HMC8042 (PSU) | Logging (internal 512 kB or USB stick), CSV or TXT; settings `.HDS` (binary); screenshots BMP/PNG (HMC804x User Manual de/en 05, 7 and 8) | U and I per channel over time | Yes: CSV documented with example |
| R&S HMF2525 (function/arb generator) | Loads arbitrary waveforms as CSV from a USB stick (point number, amplitude in -1..+1, comma separated, decimal point, CR LF, up to 256 000 points, no header); keeps them internally (Hameg HMF2525/2550 manual, arbitrary section, via manualslib) | None measured. An arb CSV already opens through the text path as index vs amplitude | No reader |
| R&S SMB100A (signal generator) | Settings, list-mode and UCOR tables (setting files) | None | No (not confirmed from its manual) |
| AimTTI EX752M, EL302RT (PSUs) | Nothing: no remote or storage interface on these models (the EL-R/EX datasheet lists USB only for the `-USB`/`P` variants) | None | No (not confirmed for the EL302RT) |

## 2. Recognition by content (where the new tests go)

The present order is in `lib/waveforms/detect.ts` `detectFormat` (notes-N1a section 1 plus WAV, NPY, NPZ, SPICE, VCD). TIQ starts with about 100 kB of XML text, so `looksText` passes and it would fall to the CSV path: its test must come before `looksText`. SIQ has a text header followed by binary within the first 4 kB, so without a test it is "binary content that no reader claims".

| # | Test (first match wins; then the reader checks sizes) | Format | Place |
|---|---|---|---|
| T1 | bytes 0-26 `Tektronix RSA300 Data File` then `00`, and int32 LE at 512 = `0x12345678` (`78 56 34 12`); int32 at 2048 = 161; descriptor at 2052 non-zero and size = 16384 + k × 16384: `.r3f`; descriptor zero and size = 16384: `.r3h` (needs its `.r3a`) | Tektronix R3F / R3H | with the binary tests (line 24 list), after `testRigolWfm` |
| T2 | bytes 0-17 `<DataFile offset="`, bytes 18-26 nine ASCII digits, then `"`; `<DataSetsCollection` within the first 4 kB; offset < size | Tektronix TIQ | after SPICE `Title:`, before `looksText` |
| T3 | bytes 0-8 `RSASIQHT:`, then digits `,` digits CR LF; header size ≤ size. Size = header size (all text): `.siqh` (needs `.siqd`); larger: `.siq` | Tektronix SIQ / SIQH | same place as T2 |
| T4 | first line `Rohde&Schwarz HMC8012 -Log-File` | R&S HMC8012 log | text, after `rs-rtb`, before CSV |
| T5 | first line `#Device;R&S` + `HMC804` and a `#Format;LOG` line | R&S HMC804x log | as T4 |
| T6 | first line `freq;`/`power;`/`time;`/`trigger;` and every name `re`/`im`/`mag`/`ang`/`db` + trace name, line ends with `;` | R&S ZNB ASCII export | CSV path with a header hint (not a format of its own) |
| (T7) | bytes 0-3 `BLUE` | Midas 2.0 (RSA API option) | recognised only: "not supported" |

Weakness: T2, T3, T4 and T5 are long literal strings, so a collision is unlikely. `.r3a` and `.siqd` are bare int16/int32 data: recognised only through their header file (like the R&S `.BIN` of N1r), else the raw-samples card with the guess int16 LE (`.r3a`).

## 3. Layouts per format

### 3.1 Tektronix TIQ (`.tiq`)

Source: SignalVu-PC Printable Help 077-0720-09, "Acquisition Data with Setup File (.tiq) Format"; RSA API reference, `IQSTREAM_SetOutputConfiguration`; checked against the public sample (section 5).

- Text XML header, then binary. Line 1 `<DataFile offset="000096648" version="0.3">`: the offset (9 digits, always from the 19th character) is the byte where the data starts.
- `DataFile > DataSetsCollection > DataSets > DataDescription` holds `NumberSamples` (IQ pairs), `SamplingFrequency units="Hz"`, `NumberFormat` (`Int32`, or `Int16` from the RSA API: "TIQ format files only allow Int32 or Int16"), `Endian` (`Little`), `Scaling` (volts per count into 50 Ω), `DateTime` (ISO with zone), `TriggerPosition`, `TimestampOffset`; `ProductSpecific name="..."` holds `Frequency units="Hz"` (centre), `AcquisitionBandwidth`, `RFAttenuation`, `ReferenceLevel`, `SerialNumber`; `Setup` holds the whole SignalVu-PC state (`NumericParameter name pid`).
- Data: interleaved I, Q, I, Q; value × `Scaling` = volts. Elements carry the namespace `http://www.tektronix.com`: match local names.
- Plotter: two channels I and Q (V) on a time axis at `SamplingFrequency`, or one complex trace if the plotter gets IQ traces; centre frequency, bandwidth, reference level, instrument, serial and date into the dataset `source` record (O1c), so Send to FFT can label the axis as centre ± fs/2.

### 3.2 Tektronix SIQ (`.siq`, `.siqh` + `.siqd`)

Source: RSA API reference 077-1031-04, "IQ Streaming SIQ/SIQH/SIQD File Formats" (fully documented, with an example header).

- Header: ASCII lines ending CR LF, `<InfoID>:<value>`, any order after line 1 `RSASIQHT:<headerSizeInBytes>,<version>` (version 1). In `.siq` the data starts at `headerSizeInBytes` (header padded with spaces); `.siqd` starts at byte 0.
- Keys: `FileDateTime`, `Hardware` (`RSA306-B010114`), `Software/Firmware`, `ReferenceLevel` (dBm), `CenterFrequency` (Hz), `SampleRate`, `AcqBandwidth`, `NumberSamples` (IQ pairs), `NumberFormat` (`IQ-Single`, `IQ-Int32`, `IQ-Int16`), `DataScale` (to volts into 50 Ω; Int types; `IQ-Single` "scaled the same as Int32" for type 3), `DataEndian` (`Little`/`Big`), `RecordUtcSec` (seconds.nanoseconds since 1970), `RecordUtcTime`, `RecordLclTime`, `TriggerIndex`, `TriggerUtc*`, `AcqStatus` (hex), `RefTimeSource`, `FreqRefSource`.
- Data: I(0) Q(0) I(1) Q(1) ... as in TIQ.

### 3.3 Tektronix R3F (`.r3f`) and R3H + R3A

Source: RSA API reference 077-1031-04, "Streaming IF Sample Data File Format", Table 5 (the PDF table is laid out in columns; the offsets below are added up from its sizes and agree with `iqtools/r3fdata.py`, which reads 1024, 2084 and 2192).

- 16384-byte header (same in `.r3h`). `.r3f`: header, then 16384-byte frames of 8178 int16 LE IF samples + a 28-byte footer (trigger indicators, frame counter); only whole frames. `.r3a`: the samples only, contiguous.
- Header fields (LE): 0 ID string (27 bytes + NUL); 512 endian check int32 `0x12345678`; 516 file format version (V.V.W: 1, 1, 2 bytes; 1.0.0 = API 3.4, 1.1.0 = 3.7, 1.2.0 = 3.10); 520 API version; 524 FX3 FW; 528 FPGA FW; 532 serial (64 bytes, string); 596 nomenclature (32 bytes, from v1.1, e.g. `RSA306B`); 1024 reference level dBm (f64); 1032 RF centre Hz (f64); 1040 temperature °C (f64); 1048 alignment int32; 1052 freq ref state; 1056 trigger mode; 1060 trigger source; 1064 trigger transition; 1068 trigger level dBm (f64); 2048 file data type (161 = 16-bit IF); 2052 six int32: offset to first frame (16384), frame size (16384), sample offset in frame (0), samples per frame (8178), non-sample offset (16356), non-sample size (28) (all zero in `.r3h`); 2076 IF centre of the sampled data Hz (f64, 28 MHz + LO offset); 2084 sample rate (f64, 112e6); 2092 usable bandwidth (f64, 40e6); 2100 data corrected int32 (0 = no); 2104 ref time type; 2108 wall time 7 × int32 (Y M D h m s ns); 2136 FPGA sample count (u64); 2144 ticks per second (u64, 112e6); 2152 UTC 7 × int32 (v1.1); 2180 ref time source; 2184 start sample count (u64, v1.2); 2192 start wall time 7 × int32 (v1.2); 3072 gain scaling factor (f64, volts per IF count into 50 Ω); 3080 signal path delay s (f64); 4096 correction type int32 (0 = LF, 1 = RF/IF); 4352 table length Nt int32 (≤ 501); 4356 frequencies Hz (f32 × 501); 6360 amplitudes dB (f32 × 501); 8364 phases deg (f32 × 501); 12288-16383 reserved.
- Samples are "unscaled for signal path gain, and uncorrected for internal IF signal path channel amplitude and phase deviations": volts = count × gain factor; the channel correction is a frequency response to apply in the frequency domain (optional, a later step).
- Plotter: one real channel at 112 MS/s (a 1 s recording is 112 M samples, 224 MB: the streamed path and the 1.5 GiB budget of O1d apply); IF centre and RF centre in the `source` record so a spectrum can be relabelled to RF (RF = IF frequency − IF centre + RF centre, sign per the spectral inversion, **not confirmed**).

### 3.4 SignalVu-PC acquisition `.mat` and CSV

Source: SignalVu-PC help, "Acquisition Data Files (.mat)" and "(.csv)". `.mat` is MATLAB Level 5 with `InputCenter` (Hz), `XDelta` (s), `Y` (complex IQ), `InputZoom` (Hz) plus SignalVu-PC settings: once N1b-6's `.mat` reader exists, a convention rule (variables `Y` complex and `XDelta`) turns it into an IQ record without the mapping dialog. The CSV export starts with `SamplingFrequency`, `NumberSamples`, `DateTime`, `Frequency`, `AcquisitionBandwidth`, then IQ pairs in volts, with `[...]` groups; exact lines **not confirmed**. Results export CSV: groups `[Global Parameters]`, `[Parameters]`, `[Trace Parameters]`, `[Results]`, `[Traces]` with `[Trace]` subgroups (units, number of points, x scaling, then points); exact keys **not confirmed**.

### 3.5 R&S HMC8012 log (CSV)

Source: HMC8012 User Manual de/en 06, 6.3.1 "Data Format Example for a Logging File".

```
Rohde&Schwarz HMC8012 -Log-File
Date: 2016-02-08
Start Time: 00:02:53
Stop Time: 00:03:11
Measurement Settings:
#ADC Rate: Fast
#AC Filter: ------
#Input Imp.: 10M
Logging Settings:
#Mode;Unlimited
#Logging Interval[s];1.000
#Specified Logging Count ------
#Specified Logging Time[s] -----
Actual Count: 16
"DCV[V];ACV[V];Flag;Timestamp"
0,031153;0,004516; ;00:02:53:974
```

- Semicolon delimiter, decimal comma in the example; units in brackets in the names (`DCV[V]`); `Flag` is a space or `clipped` (OVER RANGE: show as a gap); `Timestamp` `hh:mm:ss:mmm` with a colon before the milliseconds and no date: the date comes from `Date:`, and a time that goes backwards means midnight passed. Header 374 bytes, 26 bytes per line; up to 200 Sa/s. Whether the column line is in quotes (the PDF prints typographic quotes) is **not confirmed**; the reader accepts both.

### 3.6 R&S HMC804x log (CSV)

Source: HMC804x User Manual de/en 05, 7.1 (example from an HMC8043).

```
#Device;R&S®HMC8043
#Device Name;Device under test HM
#Format;LOG
#Date;2000-01-01
#Version;00.014-02.301-03.651
#Serial No.;NO SERIAL NUMBER
#Mode;Unlimited
#Logging Interval[s];1.000
#Specified Logging Count;-----
#Specified Logging Time[s];-----
#Sequence;Off
#CH1 Voltage Target[V];25.050   (and Current Target, Sequence Delay, EasyArb, OVP, OPP, Ramp, Analog in, per channel)
#Start Time;01:20:15
#Stop Time;01:20:18
#Actual Count; 3
U1[V];I1[A];U2[V];I2[A];U3[V];I3[A];Timestamp
0.000;0.0000;0.000;0.0000;0.000;0.0000;01:20:16:136
```

- `#Key;value` header, semicolon delimiter, decimal point here (the HMC8012 example uses a comma: accept both, the semicolon keeps them apart), `U<n>[V];I<n>[A]` per channel (HMC8042: two channels), the same `hh:mm:ss:mmm` timestamp. The `®` is one byte or two (encoding **not confirmed**: read as Latin-1 if not UTF-8). The `#Date` spacing `2000 - 01 - 01` in the PDF text is most likely typesetting.
- The plotter's `TIME_OF_DAY` (`lib/waveforms/timestamp.ts`) does not accept `:mmm`; the HMC reader parses its own column (or the regex gains `[.,:]` before the fraction for these files only).

### 3.7 R&S ZNB ASCII export (`.csv`)

Source: ZNB User Manual v74, 4.4.2.2 and the Trace Config "Export Data" options.

```
freq;reTrc1_S21;imTrc1_S21;reMem2[Trc1]_S21;imMem2[Trc1]_S21;
300000.000000;0.000000;0.000000;0.000000;0.000000;
```

- First column `freq`, `power`, `time` or `trigger` (Hz, dBm, s; frequency always in Hz); per trace two columns `re`/`im`, `mag`/`ang` or `db`/`ang` + trace name; with "Formatted Values" a Cartesian trace gives one column (name prefix **not confirmed**). Field separator semicolon by default, or comma, tab or space; decimal separator point or comma; a separator ends every line (the existing CSV path must not make an empty last column). "Add Ref Impedances" adds Z0 lines to the header (layout **not confirmed**). Up to 15 decimals. Stimulus ascending.
- `.dat` (Matlab): same option set, separator always fixed; layout **not confirmed**.

### 3.8 Touchstone from the ZNB and PicoVNA

- ZNB "Version 1.1 (ZNx)": `# HZ S RI R 50.00`, comments `! Rohde & Schwarz Vector Network Analyzer`, `! Rohde-Schwarz,ZNB8-4Port,<serial>,<fw>`, `! Created: UTC ...`, `! freq[Hz] re:S11 im:S11 ...` (physical port numbers; balanced `Sdd11` etc.). For 3-4 ports each matrix row is one line (public `RS_ZNB8.s4p`: 4 pairs per line). Port-renormalisation comments; "Version 2.0" writes `[Version]`, `[Number of Ports]`, `[Reference]`, `[Network Data]`, `[End]`; ZNB import honours only `[Two-Port Data Order]`.
- PicoVNA: frequency always in MHz (`# MHZ`); partial sets (S11 and S21 only) are allowed but "not Touchstone compliant"; PicoVNA 5 writes several channels as a ZIP of Touchstone files.

## 4. Gaps in the existing Touchstone and CSV paths

`parseTouchstoneText` (`lib/waveforms/loaders.ts` 344) flattens every number after removing `!` comments, `#` and `[` lines:

1. A 2-port noise block (rows of 5 numbers after the network data; frequency starts again) is read as network data (fixture: scikit-rf `ntwk_noise.s2p`).
2. Touchstone 2.0 keywords are skipped: `[Number of Ports]` (needed for `.ts` files, whose extension gives no port count), `[Two-Port Data Order] 12_21` (swaps S21 and S12), `[Matrix Format] Upper/Lower` (reduced matrix), `[Number of Frequencies]`, `[Noise Data]`, per-port `[Reference]`.
3. Without an `.snp` extension the port count is guessed from the first line, wrong for wrapped 3+ port files.
4. The parameter letter (Y, Z, H, G) is ignored: every file is labelled S; `R` (reference) is not kept.
5. Ports are clamped to 8.
6. A ZIP of `.snp` files (PicoVNA 5) opens only if the ZIP path hands each entry to this parser (**not checked**).

CSV path: `detectDelimiter` already handles `;` and decimal comma; the ZNB trailing `;` and the HMC header blocks need checking in N1d-4/5.

## 5. Public samples and reference readers

| Format | Sample (download by the harness, pinned, SHA-256 in the manifest) | Licence | Reference reader (harness only) |
|---|---|---|---|
| TIQ | `xaratustrah/iqtools` `docs/files/p_400_MeV_u_332_uA_0.tiq` (31.3 MB, RSA5103A, Int32 LE, 3 906 250 IQ pairs at 390 625 Hz, centre 244.7789 MHz), commit `4a261a5472c0b92e0a1cc45c8addc44a1dd1911d` | the repository's LICENSE.md: data set CC0-1.0, code GPL-3.0-or-later (the file itself carries no tag) | `iqtools/tiqdata.py` (GPL-3.0, never copied, run only); a 30-line numpy script in the harness is simpler |
| TIQ Int16, SIQ, SIQH+SIQD | none public; synthetic from the documented layout (the manual's example header) | | harness numpy script |
| R3F, R3H+R3A | none public; synthetic from Table 5 (sine at a known IF, known gain factor) | | `iqtools/r3fdata.py` (GPL-3.0; reads the fixed 8178/16384 layout and 1024/2084/2192) |
| SignalVu-PC `.mat` | none public; synthetic with `scipy.io.savemat` (`InputCenter`, `XDelta`, complex `Y`, `InputZoom`) | | `scipy.io.loadmat` |
| HMC8012 / HMC804x logs | none public; the manuals' examples typed in as fixtures (a few lines, documentation excerpt) | | the manual's printed values |
| ZNB Touchstone | scikit-rf `skrf/tests/RS_ZNB8.s4p` (real ZNB8-4Port, FW 2.82, 858 kB) | BSD-3-Clause (scikit-rf, commit `6905f71971bddc4a28978b273cbdae44ebc6fbdb`) | `skrf.Network` (pip, BSD-3; needs the owner's approval to install) or numpy |
| Touchstone 2.0, noise | scikit-rf `skrf/io/tests/ts/ex_1.ts` ... `ex_18` (the IBIS spec examples), `skrf/tests/ntwk_noise.s2p`, `skrf/io/tests/HFSS_2019R2/test_multiport.s1p`-`s9p` | BSD-3-Clause | as above |
| ZNB CSV | none public; the manual's example | | manual values |

Tektronix's `RSA_API` repository (commit `712cf5c84b22b2d8095984414bffc423be06bd19`) has no sample files; its licence (Tektronix sample source code licence, use only with Tektronix products) rules out copying any of it. Not found: N9322C, PicoVNA, HMC or SignalVu-PC CSV samples on GitHub (web search only; GitHub code search needs a login).

## 6. Recommendation and split

Build now (documented layout, and a public sample or the maker's own example):

1. **N1d-2 Tektronix IQ: TIQ, SIQ, SIQH+SIQD** (1 step): tests T2, T3; header parsers; streamed int16/int32/float32 reads with scale; I and Q channels (or the complex trace) and the `source` record; the pair `.siqh`+`.siqd` through the existing pair mechanism of N1r; fixtures: iqtools TIQ (public, CC0) and synthetic SIQ/TIQ-Int16/big-endian. Done when the TIQ matches the reference to the printed digits of `Scaling`.
2. **N1d-3 Tektronix R3F and R3H+R3A** (1 step): test T1, frame walking with the descriptor from the header (not hard-coded), scaling by the gain factor, the header into `source` (RF/IF centre, temperature, time stamps), 112 MS/s streaming within the byte budget; synthetic fixtures (also a v1.0 header without the nomenclature). The channel correction stays a backlog item.
3. **N1d-4 R&S HMC logs** (0.75 step): tests T4, T5, the header into `source` (device, serial, interval, settings), `hh:mm:ss:mmm` with the header date and midnight roll-over, `clipped` as a gap, decimal comma or point; fixtures from both manuals plus synthetic long ones (200 Sa/s, past midnight).
4. **N1d-5 VNA files** (1 step): Touchstone gaps 1-5 of section 4 (noise block, v2.0 keywords, `.ts`, parameter letter and reference into `source`, ports > 8 or a refusal), the ZIP of `.snp`, the ZNB CSV hint (T6: stimulus name and unit, `db`/`ang` pairs as dB and degrees, frequency X axis); fixtures from scikit-rf (BSD-3) and the manual's example.
5. **SignalVu-PC `.mat`** (0.25 step, after N1b-6): the convention rule of 3.4, inside N1d-2 if N1b-6 is done by then, else after it.

Order: N1d-5 first if the owner uses the VNAs most (smallest risk, fixes a reader already in use), then N1d-2, N1d-3, N1d-4. About 4 agent-steps in all.

Wait for the owner's files: Keysight N9322C trace CSV and Spectrum Monitor CSV/`.SPE`; SignalVu-PC results export CSV, acquisition CSV and selected-trace files; PicoVNA CSV export, raw a/b data and Save-on-trigger files; HMC TXT logs; ZNB `.dat`; a real `.r3f` from the owner's RSA306B to confirm the synthetic reading (and the footer). Each is probably 0.25-0.5 step once a file exists.

Not worth a reader: state/setup/limit files (`.STA`, `.SET`, `.LIM`, `.TPF`, `.TRA`, `.setup`, `.HDS`, SMB100A settings and lists), HMF2525 arb CSV (already opens as text), Midas 2.0 (recognise only), SMB100A and the AimTTI supplies (no data).

## 7. Not confirmed

- N9322C: the trace CSV and Spectrum Monitor CSV layouts (the User's Guide names the files only), `.TRA` and `.SPE` (binary, undocumented).
- SignalVu-PC: exact keys of the results export and acquisition CSV; the selected-trace file extensions; whether newer SignalVu-PC versions changed TIQ `version="0.3"` or write Int16.
- R3F: offsets were added up from a table the PDF text extraction scrambled (agrees with iqtools at 1024, 2084, 2192); the 28-byte footer layout; the sign of the IF-to-RF mapping.
- HMC8012: quotes around the column line; whether the decimal mark follows a language setting; the TXT layout. HMC804x: the `®` encoding, `#Date` spacing, TXT layout.
- ZNB: the formatted-values column prefixes, the reference-impedance header lines, the `.dat` layout.
- PicoVNA: CSV export, raw a/b and Save-on-trigger layouts; whether PicoVNA 3 writes `# MHZ S RI R 50` or another format by default.
- SMB100A and AimTTI EX752M/EL302RT save no data: from datasheets and general knowledge, manuals not read.
- HMF2525: whether it can write an arb waveform back to the USB stick.

## N1d-5: VNA files (done 2026-12-07)

- **Touchstone** moved to `lib/waveforms/touchstone.ts` (loaders.ts re-exports `parseTouchstoneText`). Gaps 1-5 of section 4 fixed: v2.0 keywords (12_21, Full/Lower/Upper, per-port `[Reference]`, `[Number of Frequencies]`, information block, `[End]`), the port count from `[Number of Ports]` (`.ts`), the name (`.s1p`-`.s99p`) or the rows; ports up to the channel cap (2N² ≤ 4096, 45 ports); S/Y/Z/H/G labelled with units.
- Decisions: the **noise block is left out** (its frequencies differ from the network data's) with a warning and a source field; Y/Z/H/G show magnitude in Ω or S (dimensionless entries in dB) and degrees; version 1 Z/Y/H/G are de-normalised by R, version 2 values taken as written (the spec examples ex_7/ex_9 agree); MA with a negative magnitude adds 180°; a 1-point file is still refused (the plotter needs 2 points); `[Mixed-Mode Order]` is kept as a field, labels stay numeric. A non-number in the data is now refused with its line (the old reader skipped it silently). Instrument from an `*IDN?` comment (ZNB8: family ZNB, model, serial, firmware) or a PicoVNA comment.
- **ZNB ASCII export** (`lib/waveforms/znbCsv.ts`, T6): recognised by its header line, read whole; pairs become `<trace> [dB]`/`[deg]` like Touchstone, `Z…`/`Y…` traces in Ω/S, formatted single columns kept; reader `rsZnbCsv`, instrument Rohde & Schwarz ZNB (or the family a line before the header names; "Add Ref Impedances" lines are kept as Header fields, layout still not confirmed).
- **Checks**: 19 synthetic files (470 traces) within 1e-12 of the complex truth whole and streamed, frequencies exact; 9 hostile files refused; 9 public v1 files (1191 points, ZNB8 included) against `ref-touchstone.py` (standard library; scikit-rf is not installed: SKIP); the spec pairs and hand values; 8 unit tests; ui `formats` opens RS_ZNB8.s4p and a 16-trace ZNB CSV.
- Not done: the ZIP of `.snp` files (PicoVNA 5, gap 6), noise traces, ZNB `.dat`. The file pickers accept `.s9p`-`.s32p` and `.ts`. tsconfig excludes `scripts/harness/**/fixtures/out` (a downloaded `.ts` is not TypeScript).
## N1d-2: Tektronix IQ, `.tiq`, `.siq`, `.siqh` + `.siqd` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1d2` (branch `wt-n1d2`).

**Done.** `lib/waveforms/stream/tekIq.ts` reads TIQ (Int32/Int16, either `Endian`) and SIQ (IQ-Int16/Int32/Single,
either `DataEndian`), single file or `.siqh` + `.siqd`; `detect.ts` tests T2 and T3 after SPICE, before `looksText`
(a TIQ is claimed even with an offset past the end, so the reader refuses it rather than the text path). Decisions:

- IQ is two analog channels `I` and `Q` (V; no unit when the header has no scale) on `X = i / rate` from 0; the
  plotter has no complex trace type, and |IQ| is a math trace `sqrt(I^2+Q^2)`. Trigger position/index stay in the
  source record. Dataset format `tek-iq`.
- Source record (`tekIq`): TIQ `ProductSpecific name` as model, `SerialNumber`, `FirmwareVersion`; every leaf of
  `DataDescription`, `DataSet`, `ProductSpecific` with its `units` (`OptionKey`, a licence key, left out); SIQ
  `Hardware` split at its last `-` into model and serial, `Software/Firmware`, every `key:value` line.
- The pair goes through N1r's pairing and card (`rtbFiles.ts`, `RtbFileError` `siq-missing-data`/`siq-missing-header`,
  words EN/NB); names in `lib/waveforms/tekIqNames.ts` so the page does not load the reader.
- IQ-Single samples are multiplied by `DataScale` like the integer types (**not confirmed**: no real `IQ-Single` file).

**Reference.** The iqtools TIQ (RSA5103A, 31.3 MB, 3 906 250 pairs, 390 625 S/s, centre 244.7789 MHz): every sample
equal to a plain DataView decode in `check-tekiq.mjs` and 1 000 samples equal to `ref-tekiq.py` (numpy, already
installed), ΣI² and ΣQ² within 1e-13; read in about 60 ms in Node. The `iqtools` package is not importable and was not
installed. 10 synthetic files (22 131 pairs) round-trip exactly; 19 hostile cases refused.

**For the FFT tool.** It would need the IQ as complex input: take `I + jQ` from the two channels, `sampleRateHz`, and
the centre frequency from the `Frequency`/`CenterFrequency` field to label the axis `centre ± fs/2` (a two-sided
spectrum); its whole-file `parseWaveformFile` does not read these formats yet.

## N1d-4: R&S HMC8012 and HMC804x logs (2026-12-07)

**Done.** `lib/waveforms/hmcLog.ts` (module map in modules-formats.md): tests T4/T5 in the text path (no `FormatId`,
like the ZNB CSV), streamed in slices; header lines into `sourceInfo` (`rsHmcLog`, instrument "Rohde & Schwarz
HMC8043" with serial and firmware); `U1[V]`…, `DCV[V]`… as channels with units; `hh:mm:ss:mmm` as clock time: X in
seconds after the first row, a step back of more than 12 h adds a day (smaller ones are kept and warned about), the
header's `Date`/`#Date` with the first time is the dataset's local `timeOrigin` (X4), so the X axis shows clock
times; without a date X is seconds only. `clipped` (any non-blank flag) made the row a gap (until N1d-6: now a digital
channel beside the kept reading).

**Checks.** 5 unit tests; `check-hmclog.mjs` (10 synthetic logs, 202 340 rows, exact; 9 hostile); ui `formats` opens
the synthetic HMC8043 log. The 200 000-row log streams in about 0.13 s in Node.

**When the owner's files arrive** (notes-N1d §7), check: the HMC8012 column names per function (here `DCV`, `ACV`,
`DCI`, `RES[Ohm]`, `TEMP`, `FREQ` are guesses past the manual's `DCV;ACV`) and its second-reading columns; whether the
column line is quoted; the decimal mark per language setting; the TXT layout (the reader accepts `;`, tab or `,`,
`Key: value` and `#Key;value`, extra columns and a trailing separator, but a space-separated TXT is not read); the
`®` byte; what an over-range value field holds (a non-number becomes a gap with a warning); whether the HMC804x adds
power columns or a flag; and the `Actual Count` against the rows read (a mismatch is a warning).

## N1d-6: the owner's real files (2026-12-07)

**What differed from the manual** (§3.5) in the owner's HMC8012 logs `B0.CSV` and `A0.CSV` (test-files.md): the title
is in quotes (`"Rohde&Schwarz HMC8012 -Log-File"`), so neither `isHmcLog` nor the reader recognised the file and it
opened through the plain CSV reader as one column named after the title; the header lines are `"Date:"; 2026-12-05`
(key and colon inside the quotes, a space before the value), the settings `#Key;value` (not `#Key: value`), section
lines `"Measurement Settings:"` in quotes, `"Actual Count:";140074        ;` padded with spaces and a trailing `;`,
LF and CRLF mixed, and the column line `"DCV[V];Flag;Timestamp";` (quoted, then `;`). The flag is `Overrange ` or
`Clipped ` (trailing space; not the manual's `clipped`), always with a number in the value field; a blank flag is an
empty field. Values use a decimal point.

**Fixed** in `lib/waveforms/hmcLog.ts`: the title and header keys are unquoted (a trailing colon dropped), values
lose the padding and trailing separators, a quoted section line is no field. **Flags** (coordinator's decision,
2026-12-07): a flagged row keeps its reading; each flag text gets a digital channel named after it (`Overrange`,
`Clipped`; unit `bit`, 1 on its rows, with a transition track; up to 7 texts, more share `Other flags`), the record's
`Flagged rows` says `39 (Overrange 38, Clipped 1)` and a warning gives the same count; only a value that is not a
number is a gap. The synthetic manual example's `clipped` rows now keep their numbers too. With digital channels the
plot opens in the digital layout (DCV in an analog lane, the flags as lanes), as a mixed-signal scope file does.

**The RTB2004 two-channel CSV** `WFMSS01_VIS.CSV` was already right: one dataset, C3 and C4 in V over s, 125 000 rows,
the times on the 4.8 ns grid exactly (the scope prints its own rounding near 0 as `7.177612E-20`), stored as a
uniform axis (max error 1.4e-19 s). The single-channel RTB CSV has no instrument guess either, so none was added.

**Numbers** (independent plain split in the harness, every row): B0.CSV 140 074 rows = Actual Count, first
−2.997893 V at 2026-12-05 23:18:38.997, last −2.313444 V at 2026-12-07 14:13:11.996 (X 140 072.999 s), midnights at
rows 2482 (X 2482 s) and 88 882 (X 88 882 s), 39 flagged (Overrange 38, Clipped 1). A0.CSV 141 046 rows = Actual
Count, first −3.066519 V at 2026-12-05 14:59:32.997, last −3.747308 V at 2026-12-07 06:10:17.994 (X 141 044.997 s),
midnights at rows 32 428 and 118 828, 706 flagged (Clipped 2, Overrange 704). Each streams in about 30 ms in Node.
The logger's clock drifts about 1 ms a day against its 1.000 s interval (`:997` → `:994`); no step back.

**Checks.** hmcLog.test.ts (6 tests: the owner's form across two midnights and a year, flags, a non-number value,
streamed at f32, 9 flag texts); `check-hmclog.mjs` (the synthetic set gains the owner's form; B0 and A0 whole,
streamed and through the core); `check-rtb.mjs` (WFMSS01_VIS.CSV); ui `realfiles`/`realfilesnb` (B0's traces, time
origin and info dialog; WFMSS01_VIS's two traces and a Differential pair C3 − C4 sent to the FFT tool, 125 000
samples, Diff with the CM monitor).

## N1d-3: Tektronix R3F, `.r3f` and `.r3h` + `.r3a` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1d3` (branch `wt-n1d3`). Written from §3.3's Table 5 offsets
only; `iqtools/r3fdata.py` (GPL-3.0) was neither read nor run.

**Done.** `lib/waveforms/stream/tekR3f.ts`; `detect.ts` test T1 with the binary tests after `testRigolWfm`: the ID
`Tektronix RSA300 Data File` + NUL claims the file (`tek-r3f`), so a wrong endian check, data type or descriptor is
refused by the reader as a damaged R3F, never read as raw or text. Decisions:

- **Family**: a file of exactly 16384 bytes is a `.r3h` (needs its `.r3a`), anything else a `.r3f` (a shorter file
  is "ends inside its header"). The pair goes through N1r's pairing and card (`rtbFiles.ts` now pairs `.siqh`/`.siqd`
  and `.r3h`/`.r3a`; `RtbFileError` `r3-missing-data`/`r3-missing-header`, EN/NB; `tekPartner` in `tekIqNames.ts`).
- **Frames** are walked by the header's descriptor (offset of the first frame, frame size, sample offset, samples per
  frame, footer offset and size), each checked against the frame and the file; only whole frames, a cut last frame is
  a warning. Nothing assumes 16384/8178/28.
- **Footer** (layout **not confirmed**; `FOOTER` in the reader): 8 reserved bytes, frame counter u32 at 8, trigger 2
  and trigger 1 indices u16 at 12 and 14 (an index ≥ samples per frame is no trigger), time sync and status u16 at 16
  and 18, a u64 time stamp at 20. A footer shorter than 28 bytes: counter and triggers not read, with a warning.
- **Counter**: a gap of d − 1 frames moves the following frames' X by the frames missing (the plot shows the hole);
  a repeat or step back, or a jump over 2^20 frames (a counter fault), keeps X running. Each is a warning and a
  `Frame <k>` line in the source record (up to 8); `Frames read` and `Frame counter` (first to last) are listed.
  Trigger indicators are listed as `Trigger 1 indicators` / `Trigger 2 indicators` (count, up to 8 positions).
- **Samples**: one real channel `IF`, volts = int16 × gain scaling factor (3072); a zero gain shows counts with a
  warning. X = (slot × samples per frame + i) / sample rate. Dataset format `tek-r3f`, reader `tekR3f`; the source
  record starts with `Content: Real IF samples at 112 MS/s around 28 MHz (RF centre …)`, then every Table 5 field
  (versions as V.V.W bytes 1, 1, u16, **not confirmed**; serial; nomenclature as the model, else family RSA300).
- **Time**: the first sample's epoch is the UTC (2152) moved by (start count − reference count) / ticks per second,
  else the start wall time, else the reference wall time (both taken as local time, **not confirmed**); listed as
  `Start time`, and the clock origin of X when the record is at least 0.1 s (as LeCroy and TDMS).
- **FFT tool**: `tek-r3f` in `SCOPE_FORMATS`; its picker lists only `.r3f` (it opens one file at a time, so a `.r3h`
  or `.r3a` alone could only be refused). The plotter's three pickers list `.r3f`, `.r3h`, `.r3a`. A 28 MHz tone
  sampled at 112 MS/s lands at 28 MHz (a plain DFT in the harness); relabelling to RF (sign of the mapping not
  confirmed) and the channel correction table are not applied.

**Checks.** tekR3f.test.ts (5 tests); `check-r3f.mjs` with `fixtures/r3f.mjs` (Table 5 writer): 8 `.r3f` and a pair,
11 806 676 samples, every sample = code × gain exactly and within half an int16 step of the sine, X = the counter's
time, the DFT peak at the tone, the source record; 18 hostile cases refused; 600 fuzzed or cut headers read or stop
with a reason. 0.1 s at 112 MS/s (22.9 MB) streams in about 0.1 s in Node. ui `formats`/`formatsnb` (`ui-r3f.mjs`).

**When the owner's real `.r3f` arrives** (test-files.md): check the version byte order, the footer (counter offset,
what a frame without a trigger writes, the status bits), whether the wall time is local, the descriptor values, and
the IF-to-RF sign with a known RF tone.
