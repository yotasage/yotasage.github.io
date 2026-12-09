# Checkpoint 2: the benchmark again (research.md §6)

`npm run bench` at 88ecdf79 plus the session fixes below (next build, `next start` on 3029, Edge 158 headless, 3 runs
each, 330 s). The machine was shared with other sessions (MATLAB's start-up 7–14 s against 3.7 s in S2b), so the
scripts' times are a little long; the page's work is timed the same way as in S2b ([notes-S2b.md](notes-S2b.md)).

## The sessions on today's page

S2b's sessions broke in T1 (the "Vector PDF" button and the Figures of Merit table are gone). `bench/session.mjs`
reads the Results rail by metric id (`resultsRail`, U4); `bench/fft-tasks.mjs` T1 saves through Export ▾ → Vector PDF,
T2 reads the spur's dBV from the Fundamental row's sub-line (no longer from Vpk); `bench/check_pdf.py` takes the U3
marker label "H2 (305.6 kHz, −85.26 dBFS)" as H2 marked. No script was changed.

## The table

Times as in S2b: the tool's page work (timed); the scripts' whole run, their own work in brackets. Same tolerances.

| Task | Side | Actions / lines | Time | Numbers against the truth |
|---|---|---|---|---|
| T1 | FFT tool | 11 actions | 0.99 s | SNR 84.54 (+0.06), SINAD 76.69 (−0.02), ENOB 12.610 (−0.005), SFDR 79.00 (+0.00), THD −77.47 (+0.04): **all right**; **figure wrong**: 10 × 7.5 in, smallest text 7.88 pt (marker labels; ticks 8.25, title 10.88), H2–H6 marked |
| T1 | numpy/scipy | 27 lines | 2.04 s (0.32) | all right; figure 3.5 × 2.4 in, 8 pt |
| T1 | MATLAB | 18 lines | 11.84 s (4.41) | all right; figure 3.5 in, 8.01 pt |
| T1 | HSDC Pro, VisualAnalog | 15 actions each | counted | as S2b |
| T2 | FFT tool | 7 actions | 1.72 s | ASD 200.0 nV/√Hz (−0.01 %), noise 63.25 µV (+0.00 %), spur 234.57 kHz (+2.2 Hz, right to the digits shown); **spur level −94.28 dBV: wrong (−0.81 dB)** |
| T2 | numpy/scipy | 13 lines | 1.99 s (0.56) | all right (+0.03 %, +0.03 %, +1.7 Hz, −0.05 dB) |
| T2 | MATLAB | 11 lines | 13.28 s (2.85) | all right, as numpy |
| T2 | RTB2004 FFT | 14 actions | counted | as S2b |
| T3 | FFT tool | 8 actions | 3.04 s | all right: M = 41, N = 1 024 925 (3.4e-5 cycles off), SNR 43.01 (−0.00) coherent, 43.03 (+0.02) at 2^20 |
| T3 | numpy/scipy | 19 lines | 1.25 s (0.34) | all right |
| T3 | MATLAB | 11 lines | 14.94 s (2.63) | all right |
| T4 | FFT tool (from the plotter) | 14 actions | 0.63 s | all right: −70.00, −76.00, difference 6.00 (+0.00) |
| T4 | numpy/scipy | 19 lines | 1.71 s (0.18) | all right |
| T4 | MATLAB | 11 lines | 31.06 s (16.20) | all right |
| T4 | RTB2004 FFT | 8 actions | counted | as S2b (no overlay, not on the files) |

Actions as S2b's, plus: T1 Export ▾ before Vector PDF; T3 a scroll to Coherent setup…; T4 the Compare dock tab, then
the example's box and Show on the plot. Work: T1 open 0.27 s, fs 0.29, full scale 0.15, bits 0.14, PDF 0.21; T2 open
1.49, bands 0.15 and 0.08; T3 open 0.91, candidates 0.15, apply 0.61, N 0.79; T4 sends 0.48 and 0.05, overlay 0.04.

## Against S2b

- **T1's numbers are right now** (A2b): SNR was −1.41 dB off, SINAD −0.29, ENOB −0.045; now +0.06, −0.02, −0.005.
- **T1's figure is still wrong.** The Vector PDF is 10 × 7.5 in (it was 6.4 × 4.8): `lib/fft/plot/figureExport.ts`
  exports at the plotter's 960 × 720 figure units, and there is no size setting. Its smallest text is 7.88 pt, which
  shrinks to 2.8 pt when the figure is scaled to a 3.5 in column. U2a moved the figure onto the plotter's scene but
  did not add the IEEE single column preset; that is E1 (publication presets with the 8 pt rule), not a new item.
- **T2's band change no longer reruns the Welch**: band f1 0.15 s and f2 0.08 s (1.31 and 1.13 s), so the page work
  went from 3.65 s to 1.72 s. The open is 1.49 s (1.20 in S2b), in line with B-OPEN-WAV's 1.7–1.8 s under load.
- **T2's spur level is newly wrong**: −94.28 dBV, 27.33 µVpk (S2b showed 29.82 µVpk, −93.52 dBV). That is BL320.
  On the way, T2's Fundamental row reads 234 567.06 Hz (the Welch bin's centre; the spur is 0.23 bin above it),
  and its "Cycles in record (M)" row says "72 059 coherent". That is wrong for a tone 0.23 bin off a segment's
  grid, and the figure counts a Welch segment, not the record. That is BL321.
- T3 unchanged in its numbers; 8 actions (a scroll to Coherent setup… is now counted), 3.04 s (2.84).
- T4 is 14 actions (13): Compare is now a dock tab, opened before the example is unticked. 0.63 s (0.79).

## Against research.md §6's bar (page work against the script's whole run)

- **Fewer actions than every alternative that does the whole task: yes on all four.** T1 11 against 15 counted;
  T2 7 against 14; T3 and T4 against scripts of 11–27 lines. Under the bar's literal words T4 still loses to the
  RTB2004's 8 counted actions, which give no overlay and cannot open the files. A send of both traces at once, and
  Compare without the starting example, would bring T4 to about 9.
- **Faster than the scripts on T1, T2 and T4: yes on all three.** T1 0.99 s against 2.04 / 11.84 s; T2 1.72 against
  1.99 / 13.28 (new: it lost at 3.65 s); T4 0.63 against 1.71 / 31.06. Against the scripts' own work (0.32, 0.56,
  0.18 s) the page is still slower.
- **Right on every number: not yet.** It fails twice. T1's figure is the wrong size until E1. T2's spur level is
  −0.81 dB off (BL320), and T2 was right in S2b.

## The budgets (`npm run perf`, measured by the coordinator at 88ecdf79)

PASS 13, OVER 1, XFAIL 1, XPASS 1, SKIP 1. B-SETTING 216 ms, B-START 287 ms, B-JS 251.3 kB, B-HOVER p95 3.2 ms,
B-PHONE p95 9.0 ms, B-EXPORT 118 ms, B-WELCH 1.30 s, B-MEM +100 MB. **B-OPEN-WAV is over**: median 1.82 s over 5
runs and 1.71 s over 7, while other sessions took the machine's load from 6 % to 65 %. It was 1.29 s on a quiet
machine at U5c. It is X1's budget. B-RECEIVE is skipped (the plotter measures it).

The two expected-failure marks in `perf.mjs` no longer match the page. The budgets' table was not changed.

- **B-LONG-PDF XPASSes**: the first PDF export no longer has a task over 50 ms. Its `xfail: 'E1'` should go, and the
  row should become a plain budget row.
- **B-TYPE is XFAIL owned by P29**, but P29 was fixed in A4a (draft and commit, `NumField`). The row is
  `xfailOnly` and is never measured. It needs a measurement (0 analyses while typing "50e6", no task over 16 ms), not
  a new owner.
