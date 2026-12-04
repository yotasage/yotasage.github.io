# Plotter: test files

Started by S0b (tools and recipes); S1 extends it with every fixture, what it is and how it is made. The required fixtures and the list of real files are in [performance.md](performance.md) §3.

- **Generated fixtures** (`fixtures/generate.mjs`) and **real files** (`fixtures/make-real.mjs`) go to `scripts/harness/plotter/fixtures/out/`, which is git-ignored. Nothing generated is committed.
- **Real files are made, never collected:** `make-real.mjs` runs the tools below on small netlists and scripts kept in the harness. It never searches the home or OneDrive folders for existing files (CLAUDE.md). A tool that is missing is skipped with a note.

## Run

Claude Code on the owner's workstation (plan.md "Two runs side by side"), checked by S0b on 2026-12-04. Details and the files' headers are in [notes-S0.md](notes-S0.md), "Workstation tools (S0b)".

## Tools on the workstation

| Tool | Version | Path `make-real.mjs` looks at |
|---|---|---|
| LTspice | **absent** (only `%LOCALAPPDATA%\LTspice` libraries are left) | `C:\Program Files\ADI\LTspice\LTspice.exe`, then `%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe` |
| ngspice | 47 (installed by S0b) | `C:\Spice64\bin\ngspice_con.exe` |
| MATLAB | R2023a Update 2 | `matlab` on PATH (`C:\Program Files\MATLAB\R2023a\bin\matlab.exe`) |
| Python | 3.14.4: numpy 2.4.4, scipy 1.17.1, pandas 3.1.1, matplotlib 3.10.9, h5py 3.16.0, pyarrow 26.0.1, npTDMS 1.14.0, RigolWFM 1.6.0 | `py -3.14` (`C:\Python314\python.exe`) |
| Excel | Microsoft 365 16.0.20625 | `C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE` (not automated; Python imitates its CSV) |
| TeX Live | 2026 | `pdflatex`, `lualatex` on PATH |
| Playwright browsers | Firefox 159.0 (firefox-1572), WebKit 27.2 (webkit-2388), for `playwright-core` 1.65.0 | `%LOCALAPPDATA%\ms-playwright` |
| sigrok-cli | absent (installer needs admin; skipped) | none |

## Recipes for `make-real.mjs`

Each was run once by S0b and its output inspected, except LTspice (absent).

- **ngspice, ASCII `.raw`:** `ngspice_con -b -r <out>.raw <net>.cir` (the Windows build's `spinit` sets `filetype=ascii`; CRLF; complex values as `re,im`).
- **ngspice, binary `.raw`:** the same, run in a folder holding a `.spiceinit` with `set filetype=binary` (header in ASCII with LF, then float64 rows, complex128 for AC).
- **ngspice, stepped:** `ngspice_con -b <loop>.cir` with `.control` `set appendwrite` / `foreach v … / alter … / tran … / write <out>.raw … / end`: one full header and data block per run, appended.
- **MATLAB:** `matlab -batch "cd('<dir>'); <script>"` with `save(f, vars…, '-v6')` (v5 uncompressed), `'-v7'` (v5 zlib), `'-v7.3'` (HDF5 with a 512-byte user block); about 11 s per call, so one call writes every `.mat`.
- **Python:** `py -3.14 <script>.py <outdir>` for `.npy`/`.npz`, WAV, Excel-style CSV, HDF5 (h5py), Parquet (pyarrow), TDMS (npTDMS).
- **LTspice (to confirm when installed):** `LTspice.exe -b <net>.cir` (binary, UTF-16LE header), `LTspice.exe -b -ascii <net>.cir`; `.options plotwinsize=0` turns compression off, `.options numdgt=7` makes every variable float64, `.step` gives one data block flagged `stepped`.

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
| `gen-npz-bomb` | `gen-npz-bomb.npz`, 280 | ZIP64 archive, one deflated entry `huge.npy` whose ZIP sizes claim 50 GB and whose `.npy` header claims 6.25e9 float64 (F34) |

`out/hostile/` (security.md §7, from `fixtures/hostile.mjs`): six `.ysplot.json` workspaces (`wrong-types`, `hostile-colour`, `proto-keys`, `huge-array`, `figure-not-object`, `newer-schema`) and `traversal.npz` (an entry named `../../evil/x.npy`). `npm run check` builds the same inputs in memory.

## Real fixtures (S1a)

`npm run real` (`fixtures/make-real.mjs`, about 8 s) runs each tool on the sources in `fixtures/real/` (committed) and writes into `fixtures/out/real/` with `made.json` (made or skipped, and why). Made on the workstation on 2026-12-04:

| Tool | Source | Files |
|---|---|---|
| LTspice | none | **skipped** (absent; the owner asked to skip it). `gen-raw-50MB` imitates its binary format |
| ngspice 47, `C:\Spice64\bin\ngspice_con.exe -b -r <out> <net>` | `rc_tran.cir`, `rc_ac.cir` (RC 1 kΩ / 100 nF) | `ngspice_tran_ascii.raw` (2073 points), `ngspice_tran_binary.raw`, `ngspice_ac_ascii.raw` (41 points, complex), `ngspice_ac_binary.raw`; ASCII and binary from a `.spiceinit` in a temporary working folder |
| ngspice, `ngspice_con -b rc_loop.cir` | `rc_loop.cir` (`alter R1` to 500, 1k, 2k with `appendwrite`) | `ngspice_loop_ascii.raw`: three appended header and data blocks of 289 points (N2) |
| MATLAB R2023a, `matlab -batch "cd('<real>'); mkmat('<out>')"` | `mkmat.m` | `matlab_v6.mat` (v5), `matlab_v7.mat` (v5 compressed), `matlab_v73.mat` (HDF5): `t`, `v` (1000 points of a 1 kHz sine), `vs` (single), struct `s` |
| Python 3.14, `py -3.14 make_real.py <out>` | `make_real.py` | `py_1d_f8.npy`, `py_2d_f4.npy` (1000 × 3 float32), `py_savez.npz`, `py_savez_compressed.npz` (`t`, `v`, `i`), `py_int16_stereo.wav` (48 kHz), `py_float32_mono.wav` (44.1 kHz), `py_excel_no.csv` (semicolons, decimal commas, BOM, CRLF), `py_data.h5`, `py_data.parquet`, `py_data.tdms`, and `expect.json` with the values the checks compare |

No reader takes `.mat`, HDF5, Parquet or TDMS yet (N1): the checks list them as SKIP with what the page does today (it refuses them as text).
