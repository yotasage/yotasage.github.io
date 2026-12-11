# FFT tool: notes from S2b (benchmark baseline)

research.md §6's benchmark on today's page, run 2026-12-07 on branch `fft` with `npm run bench` in
`scripts/harness/fft/` (165 s in all with the build; every timed item three times, medians below; every number of
every side judged against the fixture's truth). Files: [modules-harness.md](modules-harness.md) (`bench.mjs`,
`bench/`, `fixtures/bench.mjs`); every action and run is in `out/bench/results.json`.

**Machine.** AMD Ryzen 9 7950X (32 threads), 31 GB, Windows 11 Home 10.0.26300, Node 26.12.1, Edge 158 headless
(playwright-core); Python 3.14.4 with numpy 2.4.4, scipy 1.17.1, matplotlib 3.10.9 (PyMuPDF 2.1 for the figure
check), run as `py -3.14 -E -P`; MATLAB R2023a Update 2 (9.14.0.2254940) with the Signal Processing Toolbox,
`matlab -batch`, one process per run. HSDC Pro, VisualAnalog and the RTB2004 are not here: their rows are counted
from general knowledge, not checked (no manual fetched).

## Fixtures (truth from the samples as made)

| Task | File | Truth |
|---|---|---|
| T1 | `bench-t1-adc16.csv`: 65 536 signed codes in one column, 10 MS/s (not in the file), 1001.3 cycles at −1 dBFS, H2–H6 at −84/−79/−95/−91/−101 dBc, 1.2 LSB noise | SNR 84.48 dB, SINAD 76.71 dB, ENOB 12.615 bit (full-scale corrected), SFDR 79.00 dBc, THD −77.51 dBc |
| T2 | `bench-t2-noise10M.wav`: 10 M float32 at 1 MS/s, white noise, one spur | 200.02 nV/√Hz, 63.25 µV rms in 10 Hz–100 kHz, spur 234 567.8 Hz at −93.47 dBV |
| T3 | `bench-t3-scope.wav`: 4 M float32 at 1.25 GS/s (16 MB), 50.0037 kHz at 0.4 V, 2 mV noise | SNR 43.01 dB |
| T4 | `bench-t4-before.csv`, `-after.csv` (`time,v`, 65 536 rows, 100 kS/s): a 1 kHz tone, a 7.3 kHz spur | −70.00 and −76.00 dBc, difference 6.00 dB |

## The table

Times: the tool's are its page work (from each action to its painted result, timed); the scripts' are the whole run
a person waits for (start-up included, timed), their own work in brackets. Tolerances: SNR, SINAD ±0.2 dB, ENOB
±0.03 bit, SFDR, THD ±0.1 dB, density and noise ±1 %, spur ±2 Hz and ±0.2 dB, difference ±0.1 dB.

| Task | Side | Actions / lines | Time | Numbers against the truth |
|---|---|---|---|---|
| T1 | FFT tool | 10 actions | 0.47 s (timed) | **SNR 83.07 (−1.41 dB), SINAD 76.42 (−0.29), ENOB 12.570 (−0.045): wrong**; SFDR 79.00 (+0.00), THD −77.48 (+0.03) right; **figure wrong**: 6.4 × 4.8 in, 7 pt marker labels (H2–H6 marked) |
| T1 | numpy/scipy | 27 lines | 1.68 s (0.26) | all right: SNR +0.08, SINAD −0.02, ENOB −0.002, SFDR +0.00, THD +0.04; figure 3.5 in, 8 pt, H2–H6 |
| T1 | MATLAB | 18 lines | 10.51 s (3.65) | all right: SNR +0.08, SINAD −0.02, ENOB −0.001, SFDR +0.00, THD +0.04; figure 3.5 in, 8.01 pt, H2–H6 |
| T1 | TI HSDC Pro | 15 actions | counted | not run; a raster image, no 3.5 in vector PDF |
| T1 | ADI VisualAnalog | 15 actions | counted | not run; a raster image |
| T2 | FFT tool | 7 actions | 3.65 s (timed) | all right: ASD 200 nV/√Hz (−0.01 %), noise 63.24 µV (−0.01 %), spur 234.57 kHz (+2.2 Hz, right to the digits shown), −93.52 dBV (−0.05) |
| T2 | numpy/scipy | 13 lines | 1.54 s (0.46) | all right: +0.03 %, +0.03 %, +1.7 Hz, −0.05 dB |
| T2 | MATLAB | 11 lines | 7.50 s (0.86) | all right: same as numpy |
| T2 | RTB2004 FFT | 14 actions | counted | n/a on the WAV (its FFT is of its own acquisition); live: no density, no integrated noise |
| T3 | FFT tool | 7 actions | 2.84 s (timed) | all right: M = 41, N = 1 024 925 (3e-5 cycles off), SNR 43.01 (−0.00) coherent, 43.03 (+0.02) at 2^20 non-coherent |
| T3 | numpy/scipy | 19 lines | 0.97 s (0.29) | all right: M = 41, N = 1 024 924, 43.01 (+0.00), Hann 42.90 (−0.11) |
| T3 | MATLAB | 11 lines | 7.59 s (0.86) | all right: 43.03 (+0.02) both |
| T3 | HSDC Pro, VisualAnalog, RTB2004 | n/a | n/a | not ADC-board captures; the scope's FFT has no SNR and no coherent setup |
| T4 | FFT tool (from the plotter) | 13 actions | 0.79 s (timed) | all right: −70.00, −76.00, difference 6.00 (+0.00), read as the two rows' SFDR |
| T4 | numpy/scipy | 19 lines | 1.57 s (0.18) | all right: −70.00, −75.99, 6.00 (−0.00) |
| T4 | MATLAB | 11 lines | 10.41 s (3.77) | all right: same |
| T4 | RTB2004 FFT | 8 actions | counted | n/a on the files; live, before and after: no overlay, difference by hand |

The sessions: T1 drop zone, the file, Sample rate (click, type 10000000), scroll, Full scale (65536), Bits (16),
Vector PDF. T2 drop zone, the file, Band f1 (10), Band f2 (100000); the spur read from the full band first (the
page takes it as the fundamental and shows −90.51 dBFS and 29.82 µVpk; dBV is worked out from Vpk). T3 drop zone,
the file, "Coherent setup…", the row with most cycles (M = 41), Done, N (1048576). T4 in the plotter: Data tab,
Open files, two files (3), Q; the plotter's tab, Traces tab, the second trace, Q; the FFT tab, the example's Compare
box, Compare. Typing uses `fill` (one change per field; a person typing digit by digit would start more analyses).

## What the FFT tool should win, and where it loses today

- **Right on every number: no, on T1.** SNR −1.41 dB, SINAD −0.29 dB and ENOB −0.045 bit are E11 (Auto picks
  Blackman–Harris on a non-coherent tone; its leakage skirt counts as noise; A2b, D7/D8). Both scripts and MATLAB are
  right with Kaiser 38. The T1 figure is the wrong size: the Vector PDF is fixed at 6.4 × 4.8 in with 7 pt marker
  labels and no size or text setting (E1, the Export dialog). THD shows "dB" rather than dBc and sums H2–H10 (equal
  here, as H7–H10 are absent).
- **Fewer actions than every alternative: T1 and T2 yes** (10 against 15 counted; 7 against 14), **T4 no**: 13
  actions against the RTB2004's 8 counted (live, no overlay). The tool's T4 cost is two tab switches, choosing the
  second trace, and unticking the example dataset that Compare keeps. A send of both traces at once, and Compare
  without the starting example once real data arrives, would take T4 to about 8. Scripts count lines, not actions;
  each line is at least one typed entry, so 7–13 actions are well under 11–27 lines.
- **Faster than the scripts on T1, T2, T4** (page work against the script's whole run, as the plotter's
  benchmark): T1 yes (0.47 s against 1.68 / 10.51 s), T4 yes (0.79 against 1.57 / 10.41 s), **T2 no: 3.65 s against
  numpy's 1.54 s**. The 10 M-sample Welch runs three times (open 1.20 s, then again for Band f1 1.31 s and Band f2
  1.13 s): a band change recomputes the whole spectrum where only the metrics change (P1 work: keep the spectrum and
  recompute metrics). One Welch alone (1.2 s) would beat numpy's 1.54 s. T3 has no speed bar; the tool's 2.84 s
  (the coherent apply 1.77 s) against numpy's 0.97 s.
- Seen on the way: T3 opens as a Welch estimate (4 M rows > 65 536) for a tone record, and a single FFT holds at most
  2^20 samples, 41 of the 160 cycles, with no decimation (N1). T2's numbers show few digits (ASD "200 nV/√Hz",
  234.57 kHz), the spur's level only in dBFS and V peak, and tone metrics run on noise (P53). Compare analyses
  datasets other than the active one with their own default setup, not the setup in use: "the same setup" holds in T4
  only because both are defaults.

## For the coordinator (research.md §6's bar)

- "Finish T1, T2 and T4 faster than the scripts" should say how: this run and the plotter's (notes-CP3) compare the
  page's work with the script's whole run, start-up included. Against the scripts' own work the tool is slower on T2
  and T4 (0.46 and 0.18 s). Suggest the words "page work against the script's whole run".
- "Fewer actions than every alternative" meets a counted RTB2004 row that does less than the task (no overlay, not
  on the files). Suggest "every alternative that does the whole task", or keep it and make T4 shorter as above.
- No research.md change was made.
