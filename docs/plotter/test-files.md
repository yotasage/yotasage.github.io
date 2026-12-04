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
