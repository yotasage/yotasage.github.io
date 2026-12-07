# Plotter: test files

Started by S0b (tools and recipes); S1 extends it with every fixture, what it is and how it is made. The required fixtures and the list of real files are in [performance.md](performance.md) §3.

- **Generated fixtures** (`fixtures/generate.mjs`) and **real files** (`fixtures/make-real.mjs`) go to `scripts/harness/plotter/fixtures/out/`, which is git-ignored. Nothing generated is committed.
- **Real files are made, never collected:** `make-real.mjs` runs the tools below on small netlists and scripts kept in the harness. It never searches the home or OneDrive folders for existing files (CLAUDE.md). A tool that is missing is skipped with a note.

## Run

Claude Code on the owner's workstation (plan.md "Two runs side by side"), checked by S0b on 2026-12-04. Details and the files' headers are in [notes-S0.md](notes-S0.md), "Workstation tools (S0b)".

## Tools on the workstation

| Tool | Version | Path `make-real.mjs` looks at |
|---|---|---|
| LTspice | 26.1.1 (installed per user on 2026-12-04 with the owner's approval) | `%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe`, then `C:\Program Files\ADI\LTspice\LTspice.exe` |
| ngspice | 47 (installed by S0b) | `C:\Spice64\bin\ngspice_con.exe` |
| MATLAB | R2023a Update 2 | `matlab` on PATH (`C:\Program Files\MATLAB\R2023a\bin\matlab.exe`) |
| Python | 3.14.4: numpy 2.4.4, scipy 1.17.1, pandas 3.1.1, matplotlib 3.10.9, h5py 3.16.0, pyarrow 26.0.1, npTDMS 1.14.0, RigolWFM 1.6.0 | `py -3.14` (`C:\Python314\python.exe`) |
| Excel | Microsoft 365 16.0.20625 | `C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE` (not automated; Python imitates its CSV) |
| TeX Live | 2026 | `pdflatex`, `lualatex` on PATH |
| Playwright browsers | Firefox 159.0 (firefox-1572), WebKit 27.2 (webkit-2388), for `playwright-core` 1.65.0 | `%LOCALAPPDATA%\ms-playwright` |
| sigrok-cli | 0.8.0-git-f44dd91 (libsigrok 0.6.0-git; installed by the owner); decoders `uart`, `spi`, `i2c`, `can` (also `lin`, `i2s`, `usb_signalling`); its 15 example `.sr` captures are in `C:\Program Files\sigrok\sigrok-cli\examples\` (UART `mtk3339_8n1_9600.sr`, CAN `mcp2515dm-bm-125kbits_msg_222_5bytes.sr`, SPI flash `mx25l1605d_read.sr`, I²C with analog `sainsmart_dds120_powerup_scl_sda_analog.sr`, …); no `sigrok-dumps` folder in `E:\repos\` | `C:\Program Files\sigrok\sigrok-cli\sigrok-cli.exe` (not used by `make-real.mjs` or the checks yet: N10) |

## Recipes for `make-real.mjs`

Each was run once and its output inspected (by S0b; LTspice and sigrok-cli on 2026-12-04, after their installs).

- **ngspice, ASCII `.raw`:** `ngspice_con -b -r <out>.raw <net>.cir` (the Windows build's `spinit` sets `filetype=ascii`; CRLF; complex values as `re,im`).
- **ngspice, binary `.raw`:** the same, run in a folder holding a `.spiceinit` with `set filetype=binary` (header in ASCII with LF, then float64 rows, complex128 for AC).
- **ngspice, stepped:** `ngspice_con -b <loop>.cir` with `.control` `set appendwrite` / `foreach v … / alter … / tran … / write <out>.raw … / end`: one full header and data block per run, appended.
- **MATLAB:** `matlab -batch "cd('<dir>'); <script>"` with `save(f, vars…, '-v6')` (v5 uncompressed), `'-v7'` (v5 zlib), `'-v7.3'` (HDF5 with a 512-byte user block); about 11 s per call, so one call writes every `.mat`.
- **Python:** `py -3.14 <script>.py <outdir>` for `.npy`/`.npz`, WAV, Excel-style CSV, HDF5 (h5py), Parquet (pyarrow), TDMS (npTDMS).
- **LTspice, binary `.raw`:** `LTspice.exe -b <net>.net` writes `<net>.raw`, `<net>.op.raw` (operating point) and `<net>.log` beside the netlist, about 0.1 s for a small netlist. UTF-16LE header with LF, ending `Binary:`; time float64, every other variable float32 (`Flags: real forward`).
- **LTspice, options:** `.options plotwinsize=0` adds `nocompression` to the flags. The default (compression on) dropped no point and wrote no negative time in these runs, which all set a maximum step. `.options numdgt=7` gives `Flags: real double forward …` and float64 for every variable. AC is `Flags: complex forward log`: complex128 for every variable, frequency included.
- **LTspice, ASCII:** `LTspice.exe -b -ascii <net>.net`: single-byte header and values with CRLF, `Values:`, then per point its index, a tab and the first value, and one tab-indented `%.15e` value per line after it.
- **LTspice, `.step`:** `Flags: … stepped`; all steps one after another in one block (`No. Points` is their sum, time goes back to 0 at each new step); the step values are only in the `.log` (`.step r=500`).
- **sigrok-cli, decode to text:** `sigrok-cli -i <file>.sr -P uart:baudrate=9600:rx=TX -A uart=rx-data --protocol-decoder-samplenum` prints one `76-243 uart-1: 31` line per annotation (sample range, decoder, hex byte); `sigrok-cli -i <file>.sr --show` lists the channel names the decoder options take.

## Generated fixtures (S1a)

`npm run fixtures` in `scripts/harness/plotter/` (`fixtures/generate.mjs`, Node only) writes them into `fixtures/out/` in about 4 s (about 520 MB in all). Every sample is a pure function of its index in `fixtures/signals.mjs` (hash-based noise, `GEN_VERSION` 1), so a run is identical everywhere and the checks recompute any sample. `out/manifest.json` holds each file's size, SHA-256, format and counts; a file that matches is kept, `--force` rewrites. Formats are those today's readers take (`lib/waveforms/`), chosen per fixture:

| Fixture | File, bytes | Content and format |
|---|---|---|
| `gen-1M-2ch` | `gen-1M-2ch.npz`, 24 000 692 | 1M samples at 1 MS/s: `t`, `sine_noise` (1 kHz sine + 0.05 Gaussian noise), `square` (1 kHz, ±1); stored ZIP of three float64 `.npy` (the `.npz` reader takes `t` as X) |
| `gen-10M-4ch` | `gen-10M-4ch.wav`, 160 000 044 | 10M frames × 4 channels at 100 MS/s, IEEE float32: sine 1 MHz, chirp 0.1→5 MHz, noisy square 500 kHz, PRBS7 at 5 Mb/s (20 samples per UI, 4-sample edges). WAV caps the byte-rate field, so 1 GS/s × 4 float32 channels cannot be written |
| `gen-10M-nonuniform` | `gen-10M-nonuniform.raw`, 160 000 260 | 10M points, steps of 1 ns ± 20 % jitter; ngspice-style binary `.raw` (ASCII header, float64 `time`, `v(out)`: a decaying 1 kHz sine plus 50 kHz) |
| `gen-xy-500k` | `gen-xy-500k.csv`, 17 500 019 | 500k-point spiral (40 turns), CSV `t [s],x [V],y [V]` |
| `gen-csv-100MB` | `gen-csv-100MB.csv`, 100 000 022 | the first 1 887 382 rows of `gen-10M-4ch` (float64, 6 decimals), comma, decimal point, header with units |
| `gen-csv-messy` | `gen-csv-messy.csv`, 280 633 | 5000 rows, semicolons, decimal commas, CRLF, a timestamp column first (`2026-12-04 10:00:00,040`), units in the header (`Tid [s]`, `Strøm [mA]`, `Temp (°C)`), line 1042 cut short with `#REF!` |
| `gen-raw-50MB` | `gen-raw-50MB.raw`, 52 429 536 | LTspice-style binary `.raw`: UTF-16LE header, `Flags: real forward`, 2 621 440 points of float64 `time` (jittered) and float32 `V(in)`, `V(out)`, `I(R1)` |
| `gen-vcd-large` | `gen-vcd-large.vcd`, 7 142 683 | 24 wires and 8 eight-bit buses in scopes `tb.dut` and `tb.io`, timescale 1 ns, 250 000 time steps of 4 changes (1M transitions) |
| `gen-rtb-flt-40MB` | `gen-rtb-flt-40MB.FLT`, 40 000 000, and `.FXM` | N1r: R&S RTB2000 REAL32 pair, 10M samples at 1.25 GS/s of a 1.5 V sine with noise, little-endian (`SRTB.flt`) |
| `gen-rtb-bin-40MB` | `gen-rtb-bin-40MB.BIN`, 40 000 000, and `.BXM` | N1r: R&S RTB2000 UINT16 pair, 20M codes of a sine with noise, little-endian (`SRTB.bin`); the manifest names each header as `companion` |
| `gen-npz-bomb` | `gen-npz-bomb.npz`, 280 | ZIP64 archive, one deflated entry `huge.npy` whose ZIP sizes claim 50 GB and whose `.npy` header claims 6.25e9 float64 (F34) |

`out/hostile/` (security.md §7, from `fixtures/hostile.mjs`): six `.ysplot.json` workspaces (`wrong-types`, `hostile-colour`, `proto-keys`, `huge-array`, `figure-not-object`, `newer-schema`) and `traversal.npz` (an entry named `../../evil/x.npy`). `npm run check` builds the same inputs in memory.

## Real fixtures (S1a)

`npm run real` (`fixtures/make-real.mjs`, about 22 s) runs each tool on the sources in `fixtures/real/` (committed) and writes into `fixtures/out/real/` with `made.json` (made or skipped, and why). Made on the workstation on 2026-12-04:

| Tool | Source | Files |
|---|---|---|
| LTspice 26.1.1, `LTspice.exe -b [-ascii] <work>\<out>.net` (each netlist copied under its output's name into a temporary work folder; about 5 s for all) | `lt_rc_tran.net` (RC 1 kΩ / 100 nF, 1 kHz pulse, default options), `lt_rlc_tran.net` (series 10 Ω, 1 mH `Rser=0`, 1 µF on a 1 V step; `numdgt=7`), `lt_rc_ac.net`, `lt_rc_step.net` (`.step param R list 500 1k 2k`), `lt_rc_long.net` (18 ms at 10 ns) | `ltspice_tran.raw` (2042 points, float32), `ltspice_tran_ascii.raw` (`-ascii`), `ltspice_rlc_double.raw` (4027 points, float64), `ltspice_ac.raw` (41 points, complex), `ltspice_step.raw` (772 points in one block, N2) with `ltspice_step.log`, `ltspice_step4.raw` / `ltspice_step4_ascii.raw` (`lt_rc_step4.net`: R = 1k, 2k, 4.7k, 10k, 4 × 237 points) and `ltspice_step4_ac.raw` (`lt_rc_step4_ac.net`: R × C = 100n, 220n, 8 runs) with their `.log` (N2a), `ltspice_long.raw` (50.4 MB, 1 800 056 points: a real file for B-OPEN-RAW). Skipped with a note when LTspice is absent (the cloud run) |
| ngspice 47, `C:\Spice64\bin\ngspice_con.exe -b -r <out> <net>` | `rc_tran.cir`, `rc_ac.cir` (RC 1 kΩ / 100 nF) | `ngspice_tran_ascii.raw` (2073 points), `ngspice_tran_binary.raw`, `ngspice_ac_ascii.raw` (41 points, complex), `ngspice_ac_binary.raw`; ASCII and binary from a `.spiceinit` in a temporary working folder |
| ngspice, `ngspice_con -b rc_loop.cir` | `rc_loop.cir` (`alter R1` to 500, 1k, 2k with `appendwrite`) | `ngspice_loop_ascii.raw`: three appended header and data blocks of 289 points (N2) |
| MATLAB R2023a, `matlab -batch "cd('<real>'); mkmat('<out>')"` | `mkmat.m` | `matlab_v6.mat` (v5), `matlab_v7.mat` (v5 compressed), `matlab_v73.mat` (HDF5): `t`, `v` (1000 points of a 1 kHz sine), `vs` (single), struct `s` |
| MATLAB R2023a, `matlab -batch "cd('<real>'); mkmat73('<temp>')"` (check-hdf5.mjs runs it once into the OS temp folder `plotter-harness-hdf5`) | `mkmat73.m` | `rich_v7.mat`, `rich_v73.mat` (N1c-1): the same 26 variables saved both ways (every numeric class, int64/uint64 past 2^53, complex, logical, char, matrices both ways, struct, struct array, cell, nested struct, sparse, function handle, string, table, empty, `fs`, `d_unit`); never in the repo |
| Python 3.14, `py -3.14 make_real.py <out>` | `make_real.py` | `py_1d_f8.npy`, `py_2d_f4.npy` (1000 × 3 float32), `py_savez.npz`, `py_savez_compressed.npz` (`t`, `v`, `i`), `py_int16_stereo.wav` (48 kHz), `py_float32_mono.wav` (44.1 kHz), `py_excel_no.csv` (semicolons, decimal commas, BOM, CRLF), `py_data.h5`, `py_data.parquet`, `py_data.tdms`, and `expect.json` with the values the checks compare |

The LTspice files match the RC, RLC and 1/(1 + jωRC) formulas at every sample (binary = ASCII to 3e-8); the reader opens the 50 MB file in about 60 ms in Node. Since N2a the stepped files are read as families (runs where time goes back, values from the paired `.log`; notes-N2a.md), and ngspice's loop as three runs; synthetic families come from `fixtures/sweeps.mjs`. No reader takes Parquet yet (N1c-3): the checks list it as SKIP with what the page does today; `.mat`, HDF5 and TDMS are read (N1b-6, N1c-1, N1c-2).

## Public test files (N1b-1)

`npm run public` (`fixtures/public.mjs`) downloads the files listed in the committed `fixtures/public-manifest.json` into the git-ignored `fixtures/out/public/<source>/<path>`, each pinned to a commit and checked against its SHA-256 (a mismatch is deleted; a failed download is a SKIP with its URL). They are never committed or served. `npm run check` ("Formats (N1b-1)") detects each by content and expects the format its folder names. The set (79 files, 8.6 MB, 2026-12-07; N1b-3b added 3, N1d-5 added 30):

| Source (commit) | Licence | Files |
|---|---|---|
| `scottprahl/RigolWFM` (18abaf0) | BSD-3-Clause (repository; per-file origin not confirmed) | `tests/files/bin/`: agilent_1–4 (AG10), MSO5000-A, MSO5074-A/B (RG01; the file size field differs from the file's), DHO824-ch1 (RG03), SDS814X-3v0-probe1x (Siglent, `unknown`); `wfm-tek/`: all 6 (`:WFM#003`); `wfm/`: 18 Rigol files (DS1000Z, DS1000E/D, DS1102E-E (1 M points), DS1042C, DS1202CA, DS1204B, DS2000, DS2072A, DS4022, DS4024-A, DHO824-ch1, DHO824-ch1234, DHO1074); `trc/`: lecroy_1–4 (`#9` prefix), trace1.000; `rs/rs_rtp_01.Wfm.bin` (R&S RTP data, `unknown`) |
| `scipy/scipy` (7e70654) | BSD-3-Clause | `scipy/io/matlab/tests/data/`: testdouble_7.4_GLNX86 (v5 LE), testdouble_6.1_SOL2 (v5 BE), testdouble_4.2c_SOL2 (v4, `unknown`), testhdf5_7.4_GLNX86 (v7.3; its text says "MATLAB 7.0 MAT-file"); N1b-6 added 47 v5 files (structs, cells, complex, sparse, objects, function handles, corrupt zlib, malformed) |
| `apache/parquet-testing` (c2530e4) | Apache-2.0 | `data/`: alltypes_plain, single_nan, encrypt_columns_plaintext_footer (PAR1), encrypt_columns_and_footer (PARE, refused) |
| `h5py/h5py` (e19c4da) | BSD-3-Clause | `h5py/tests/data_files/`: vlen_string_dset.h5, compound-dtype-complex.h5 |
| `adamreeve/npTDMS` (e236ab7) | LGPL-3.0 (downloaded for the harness only, never copied or served) | N1c-2: `nptdms/test/data/`: Digital_Input.tdms (three groups: full rate and two decimated), big_endian.tdms, raw1.tdms (DAQmx raw, linear scaling, 7 channels), raw_timestamps.tdms |
| `scikit-rf/scikit-rf` (6905f71) | BSD-3-Clause | N1d-5 (30 files, 2.3 MB, `text`): `skrf/tests/`: RS_ZNB8.s4p (real ZNB8-4Port, FW 2.82, 1001 points), ntwk_noise.s2p, ntwk_noise_interp.s2p, thru.s2p (v1 noise blocks), RS_ZVR_1.20_beta_f.s2p (1 point, refused), Clarity_example.S2P, fet.s2p, hfss_19.2.s10p, cst_example_6ports_V2.ts (v2, 1001 points); `skrf/io/tests/ts/`: the Touchstone 2.0 specification examples ex_1–ex_18 (no ex_15) and ansys.ts; `skrf/io/tests/HFSS_2019R2/`: test_multiport.s9p, .s12p |
| `xaratustrah/iqtools` (4a261a5) | CC0-1.0 for the data set (repository LICENSE.md; the code is GPL-3.0 and never copied) | `docs/files/p_400_MeV_u_332_uA_0.tiq` (31.3 MB, RSA5103A, Int32 LE, 3 906 250 IQ pairs; N1d-2, `check-tekiq.mjs`) |

N1b-2: `npm run check` compares every Keysight/Rigol `.bin` of this set with RigolWFM 1.6.0 (I7, already installed in the user site on 2026-12-07, so no install was made; `check-keysight.mjs`, cache `fixtures/out/keysight-ref.json`). RigolWFM refuses MSO5074-A/B ("malformed concatenated RG01 export"), and so does the plotter. The synthetic `.bin` set (`fixtures/out/keysight/`, 10 files of 3 to 17 kB, written by `npm run fixtures`) covers what this set lacks.

N1b-3a: `check-rigolwfm.mjs` compares the six DS1000Z/DS2000 `.wfm` files of this set (DS1054Z-A, DS1054Z-ch1SquareCH2Uart, DZ1104Z-A, DS2000-A, DS2072A-5, DS2072A-8) with RigolWFM 1.6.0 (cache `fixtures/out/rigolwfm-ref.json`); N1b-3b compares the other twelve too (DS1000E-A, DS1052E, DS1102D-A, DS1102E-E, DS1042C-A, DS1202CA-A, DS1204B-A, DS4022-A, DS4024-A, DHO824-ch1, DHO824-ch1234, DHO1074). None has MSO1000Z or DS1000D logic; RigolWFM has no DS6000 file.

N1d-5: `check-touchstone.mjs` compares the version 1 S-parameter files with `ref-touchstone.py` (standard library only, `python -I`; scikit-rf when installed, which it is not: SKIP) and the specification examples with each other (ex_5 = ex_6, ex_7 = ex_9 = ex_10, ex_17 = ex_18) and with hand values (ex_2, ex_13). One-point files (ex_1, ex_4, ex_8, ex_11, ex_12, ex_16, ansys, RS_ZVR) are refused (2 points needed). The synthetic Touchstone and ZNB CSV set is in `fixtures/touchstone.mjs` (`npm run fixtures` writes it to `fixtures/out/touchstone/`).

To add a file: list it in the manifest without `sha256`, run `npm run public -- --update` (writes its hash and size) and commit the manifest.

## Owner's oscilloscope captures (R&S RTB2004)

The owner's own measurements from a Rohde & Schwarz RTB2004 (firmware 02.202), saved on 2026-12-05 in `E:\OneDrive - NTNU\MEAS\` (owner, 2026-12-06). Read them where they are, by exact path, and never copy them into the repo or upload them; never search that folder (CLAUDE.md: OneDrive). The folder's `notes.txt` says what each capture is (channel, connector, test settings).

| Files | What |
|---|---|
| `WFMSS01.CSV`, `WFMSS02.CSV` | The scope's CSV: header `in s,C2 in V`, then time and volts (`-2.116E-07,8.48633E-01`); 01 is 39.9 MB, 02 is 1258 rows |
| `WFMSS01–04.BXM` + `.BIN` | 16-bit ADC codes, little-endian; 01, 03, 04 are 20 M samples (40 MB), 02 is 1258 samples and the same capture as `WFMSS02.CSV` |
| `WFMSS01–27.FXM` + `.FLT` | 32-bit floats in volts, little-endian, 10 M samples (40 MB) each, at 1.25 GSa/s |
| `WFMSS01_VIS.CSV` (owner, 2026-12-07) | Two channels in one CSV (the scope exports several channels only as CSV): header `in s,C3 in V,C4 in V`, 125 000 rows, −300 µs to +300 µs (4.8 ns step), the visible part of the screen; 5.1 MB |
| `WFMSS16` (C3) + `WFMSS17` (C4) (owner, 2026-12-07) | Channel 3 and channel 4 of one acquisition, captured at the same time on the same time axis: the **differential output of a DAC the owner designed** (50 kHz, 400 periods in 8 ms), so C4 is C3 inverted and C3 − C4 is the differential signal. Never "align" C4 to C3 by half a period: the scope already aligned them; any remaining skew (C4 rising vs C3 falling) is the sum of the DAC's own output skew, the probes/cables and the scope's channel-to-channel skew, which the data cannot separate |

The same folder holds the owner's **R&S HMC8012** multimeter logs (owner, 2026-12-07), read by exact path only and never copied into the repo:

| Files | What |
|---|---|
| `B0.CSV` (3.4 MB), `A0.CSV` (3.4 MB) | `"Rohde&Schwarz HMC8012 -Log-File"`, `"Date:"; 2026-12-05`, `"Start Time:"; 23:18:38` / `"Stop Time:"; 14:13:11` (B0 runs about 39 h, past midnight twice, with one date), `"Measurement Settings:"` with `#ADC Rate;Slow`, `#AC Filter;------`, `#Input Imp.;10M`, `"Logging Settings:"` with `#Mode;Unlimited`, `#Logging Interval[s];1.000`, `"Actual Count:";140074        ;` (padded with spaces and a trailing `;`), then the column line in quotes with a trailing `;`: `"DCV[V];Flag;Timestamp";`, and rows `-2.997893;Overrange ;23:18:38:997` (decimal point; the flag `Overrange ` with a trailing space on rows whose value is a number, or empty: `-2.313191;;14:13:08:996`); A0: 141 046 rows from 14:59:32, no flags at its start; N1d-6 found `Clipped ` too (B0: 38 Overrange, 1 Clipped; A0: 704 and 2) |

**Expected: a real Tektronix RSA306B `.r3f`** (the owner plans to send one). Until then the R3F reader (N1d-3) is
checked only against synthetic files from Table 5; notes-N1d.md's N1d-3 section lists what the real file should
confirm (version bytes, frame footer, wall time zone, IF-to-RF sign).

What the coordinator found on 2026-12-06 (N1a confirms the rest from R&S's documentation):

- The `.BXM`/`.FXM` header is XML: `<Database FWVersion SaveItemType="Data">` with one `<Group Name="ReferenceCurveAttributes">` of `<Prop Name Value [Unit]>`: `Source` (`C2`, `C3`), `XStart`, `XStop` (s), `BaseYStart`, `BaseYStop` (V), `RecordLength`, `InterleavedTraceCount` (1), `MultiChannelExport` (1), `DataFormat` (`UINT16` or `REAL32`), `MSBFirst` (0 = little-endian).
- The data file is the bare samples, no header: its size is `RecordLength` × 2 (UINT16) or × 4 (REAL32).
- UINT16 to volts: `BaseYStart + code × (BaseYStop − BaseYStart) / 65535` matches `WFMSS02.CSV` within 5e-6 V on every sample (the CSV prints 6 digits; `BaseYStart + code × 10 V / 65536` fits as well, so N1a confirms the exact form).
- Time: sample i is at `XStart + i × (XStop − XStart) / (RecordLength − 1)` (matches the CSV's time column to 1e-22 s).

**Kept in the repo** (owner, 2026-12-06: small versions committed, no 40 MB files): the RTB2000 step writes
- **excerpts** of these captures into `scripts/harness/plotter/fixtures/real/rtb2004/`, each under about 50 kB: `WFMSS02.BXM`/`.BIN` and `WFMSS02.CSV` as they are (2.5 kB and 30 kB, the same capture), and the first few thousand samples of one `.FXM`/`.FLT` pair and one 20 M-sample `.BXM`/`.BIN` pair with `RecordLength` and `XStop` in the header rewritten to match (the only change; a `README.md` beside them says which file, which samples, and that the rest is unchanged);
Done in N1r (notes-N1r.md): `fixtures/real/rtb2004/` holds WFMSS02.BXM/.BIN/.CSV unchanged and the first 10 000 samples of WFMSS01.FXM/.FLT and WFMSS01.BXM/.BIN (a `README.md` says which; `.gitattributes` keeps their CRLF), written by `fixtures/make-rtb-excerpts.mjs`; the generators are `rtbHeaderXml`, `rtbDataBytes`, `rtbNumber` and `rtbCsv` in `formats.mjs` (UINT16 or REAL32, either byte order, any length; one channel, as no multi-channel layout is documented yet), used by `generate.mjs` for `gen-rtb-*-40MB`. As planned:

- **generators** in `fixtures/formats.mjs` for the RTB2000 header and data pair (UINT16 and REAL32, little- and big-endian, any length, several channels if N1a finds the layout) and its CSV, used by `generate.mjs` for the large timed fixtures, so nothing large is ever committed.

The owner's notes (`notes.txt`), screenshots and full captures stay in the folder above. The repo is public: an excerpt is a few thousand samples of a test signal, nothing more.
