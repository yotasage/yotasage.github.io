# Checkpoint 3: the benchmark again, and what the owner should try first

`npm run bench` at 42224512 (E2c-2 done; phases 4 and 5, X1, X2, E1 and E2, finished): next build, `next start` on
3029, Edge 158 headless, 3 runs each, 183 s. The machine was quiet (CPU load 3–5 %) for the bench; MATLAB's start-up
was 6.4–7.0 s (7–14 s at CP2, 3.7 s in S2b). The page's work is timed as in S2b ([notes-S2b.md](notes-S2b.md)) and
CP2 ([notes-CP2.md](notes-CP2.md)).

## The sessions on today's page

CP2's sessions ran unchanged on T2, T3 and T4 (the steps since CP2 had kept them up to date: the start screen's drop
zone, the Export dialog in place of Export ▾, Compare without the example). **One change, in T1** (allowed by the
brief, `bench/fft-tasks.mjs`): the task asks for an IEEE single column, and the dialog opens at the plotter's
Default preset (10 × 7.5 in), so the session now picks **IEEE one column** in the dialog's size preset before Vector
PDF (two actions: open the list, pick). Without it T1 measures a figure the task does not ask for.

## The table

Times as in CP2: the tool's page work (timed, median of 3); the scripts' whole run, their own work in brackets.

| Task | Side | Actions / lines | Time (CP2) | Numbers against the truth |
|---|---|---|---|---|
| T1 | FFT tool | 14 actions (11) | 0.62 s (0.99) | SNR 84.54 (+0.06), SINAD 76.69 (−0.02), ENOB 12.610 (−0.005), SFDR 79.00 (+0.00), THD −77.47 (+0.04): **all right**; figure **3.5 × 2.5 in, smallest text 8 pt** (title 8.73 pt): right size; **only f₀ and H2 labelled**: H3–H6 have their markers but no label (no room at 3.5 in; the dialog says so): **WRONG** by the check (BL341) |
| T1 | numpy/scipy | 27 lines | 1.82 s (0.31) (2.04) | all right; figure 3.5 × 2.4 in, 8 pt, H2–H6 marked |
| T1 | MATLAB | 18 lines | 10.68 s (3.70) (11.84) | all right; figure 3.5 in, 8.01 pt |
| T1 | HSDC Pro, VisualAnalog | 15 actions each | counted | as S2b |
| T2 | FFT tool | 7 actions (7) | **2.19 s (1.72)** | ASD 200.0 nV/√Hz (−0.01 %), noise 63.25 µV (+0.00 %), spur 234.57 kHz (+2.2 Hz, to the digits shown), **spur level −93.52 dBV (−0.05 dB): all right** (BL320 fixed in U7d) |
| T2 | numpy/scipy | 13 lines | 1.61 s (0.48) (1.99) | all right |
| T2 | MATLAB | 11 lines | 7.42 s (0.79) (13.28) | all right |
| T2 | RTB2004 FFT | 14 actions | counted | as S2b |
| T3 | FFT tool | 8 actions (8) | 2.01 s (3.04) | all right: M = 41, N = 1 024 925 (3.4e-5 cycles off), SNR 43.01 (−0.00) coherent, 43.03 (+0.02) at 2^20 |
| T3 | numpy/scipy | 19 lines | 0.83 s (0.24) (1.25) | all right |
| T3 | MATLAB | 11 lines | 7.22 s (0.87) (14.94) | all right |
| T4 | FFT tool (from the plotter) | 13 actions (14) | 0.75 s (0.63) | all right: −70.00, −76.00, difference 6.00 (+0.00) |
| T4 | numpy/scipy | 19 lines | 1.29 s (0.16) (1.71) | all right |
| T4 | MATLAB | 11 lines | 10.83 s (4.05) (31.06) | all right |
| T4 | RTB2004 FFT | 8 actions | counted | as S2b (no overlay, not on the files) |

Work: T1 open 0.25 s, fs 0.15, full scale 0.07, bits 0.07, PDF 0.10; T2 open 1.29 (1.49), band f1 0.17 (0.15),
**band f2 0.73 (0.08)**; T3 open 0.79 (0.91), candidates 0.18, apply 0.52 (0.61), N 0.55 (0.79); T4 open both 0.10,
sends 0.52 and 0.08, Compare 0.05.

T1's actions: drop zone, file, a scroll to Sample rate, fs (2), full scale (2), bits (2), Export…, size preset (2),
Vector PDF, Download. T4's: Data tab, Open files, the two files (3), Q, the plotter's tab, Traces, the second trace,
Q, the FFT tab, Compare, Show on the plot (the example's box is gone: a first visit opens no example since X1b-1a).

## Against CP2

- **T1's PDF is now an IEEE single column** (E1): 3.5 × 2.5 in with no text under 8 pt (CP2: 10 × 7.5 in, 7.88 pt
  labels). It costs 3 more actions (Download is now a separate press, and the preset), so T1 is 14 against 11. The
  preset is the plotter's shared setup and is remembered, so a second figure is 3 actions (Export…, Vector PDF,
  Download), or 2 with Ctrl+E.
- **T1's figure is still not right, for a new reason:** at 3.5 in the callouts of H3–H6 (and H7, H8, the spur) have
  no room and are left out; only f₀ and H2 are labelled. The dialog says how many labels were left out. A reader of the
  figure sees the markers but cannot tell which harmonic is which. BL341.
- **T2's spur level is right again** (BL320, U7d): −93.52 dBV, −0.05 dB off (CP2 −0.81 dB). BL321's false "coherent"
  is gone with it.
- **T2's page work grew from 1.72 to 2.19 s**: the open got faster (1.29 s against 1.49, X1d), but typing the band's
  f2 now takes 0.73 s (0.08 s at CP2) in all three runs on a quiet machine, about one Welch over the record
  (B-WELCH 0.77 s). A band change was meant to reuse the Welch spectrum (CP2, E48). BL342.
- T3 is faster: 2.01 s (3.04): the open, the apply and the N change each 0.1–0.25 s quicker.
- T4 is 13 actions (14), 0.75 s (0.63; 0.65–0.87 over the runs).

## Against research.md §6's bar (page work against the script's whole run)

- **Fewer actions than every alternative that does the whole task: yes on all four**, T1 now only just: 14 against
  HSDC Pro's and VisualAnalog's 15 counted (neither makes a 3.5 in vector PDF). T2 7 against 14; T3 8 and T4 13
  against scripts of 11–19 lines. Under the bar's literal words T4 still loses to the RTB2004's 8 counted actions,
  which give no overlay and cannot open the files.
- **Faster than the scripts on T1, T2 and T4: T1 and T4 yes, T2 no.** T1 0.62 s against 1.82 / 10.68 s; T4 0.75
  against 1.29 / 10.83. **T2 2.19 s against the Python script's 1.61 s** (it won at CP2, 1.72 against 1.99): the band
  change of BL342. Without it (0.08 s as at CP2) T2's work would be about 1.5 s.
- **Right on every number: all but one.** Every figure of merit, density, noise, spur, coherent setup and difference is
  right. T1's figure is the right size and text, but names only H2 of H2–H6 (BL341).

## Exporting: actions per task

The Export dialog (Export… in the toolbar, or Ctrl+E) holds the figure and every data file:

| What | Actions | Notes |
|---|---|---|
| A figure at the open preset | 3 (Export…, format, Download) | 2 with Ctrl+E |
| A figure at another preset (T1's IEEE column) | 5 the first time | the preset is remembered (shared with the plotter and the INL & DNL analyser) |
| The one-page report, PDF or HTML | 3 (Export…, Report (PDF) or Report (HTML), Download) | A4 by default; Letter is one more press, remembered |
| Results as CSV, JSON, LaTeX or Markdown (T1, T2, T3) | 3 | Copy text instead of Download for the text formats |
| Compare as CSV or LaTeX (T4) | 3 (Export… in the Compare dock, the format, Download) | |

## The budgets (`npm run perf -- --runs=5`, 42224512, CPU 3 % at the start)

PASS 13, OVER 2, XFAIL 1, XPASS 1, SKIP 1, FAIL 0 (18 budgets, 259 s). B-WELCH 772 ms, B-CANCEL 5.1 ms, B-LONG 0 long
tasks, B-PAN p95 1.8 ms, B-HOVER p95 2.0 ms, B-OPEN-CSV 1.62 s, **B-OPEN-WAV 1.24 s** (over at CP2, 1.82 s; X1d),
B-START 404 ms, B-JS 250.9 kB, B-PHONE p95 9.5 ms, B-EXPORT 100 ms, B-EXPORT-REPORT 124 ms (PDF; HTML 25 ms),
B-COMPARE no long task. B-RECEIVE is skipped (the plotter measures it).

- **B-SETTING is at its edge, and over on a quiet machine too**: median 252 ms against 250 in the whole run (one run
  479 ms); 529 ms alone while another session's builds held the CPU at 96–100 % (load); then alone on a quiet machine
  (CPU 0–9 %) 305 ms over 5 runs and 263 ms over 7 (runs from 137 to 317 ms, the worker 117–287 ms of it, the page
  16–30 ms). CP2 measured 216 ms and X1d 224 ms. Not the load: the worker's share is larger and spreads 2.3×. BL346.
- **B-MEM is over: +116 MB against 105 MB** (80 MB record + 25 MB), 116 MB in every run and again alone (CP2: +100 MB).
  The worker's share grew (+111 MB); memory does not depend on the load. Since X1b-1a the baseline is taken on the
  start screen, where no example has been analysed, so part of the growth may be the baseline's; the rest is not
  explained yet. BL343.
- **The two stale expected-failure marks CP2 found are still there**: B-LONG-PDF XPASSes (its `xfail: 'E1'` should go,
  E1 is done) and B-TYPE is still `xfailOnly` under P29, fixed in A4a, and never measured. BL344.

## The checks

| Check | Result |
|---|---|
| FFT `npm run check` | PASS 788, FAIL 0, XFAIL 0, XPASS 0, NOTE 32 (820 rows, 114.5 s) |
| `npm run ui`, whole | PASS 716, FAIL 1, XFAIL 0, XPASS 0, NOTE 11 (728 rows, 1296 s, quiet machine). The FAIL is area `link`'s X2c-2 (d): with link-ab.csv just opened in the same browser, the new tab's start screen card does not find it in recent files (`data-hit` 0 after 15 s), so "Open from recent files" is missing. Area `link` alone: 23 PASS 0 FAIL, then 22 PASS **1 FAIL** (the same row), both on a quiet machine: an intermittent failure, not load. BL345 |
| `npm test` | 1238 tests, 1238 pass, 0 fail, 0 skipped (in `npm run verify`). A first run under another session's load failed two of the plotter worker's timing tests (sliced.test.ts slice 32.8 ms, specFrame.test.ts 52.4 ms) and a second run one (handoffProgress.test.ts); each passed alone on a quiet machine (3 of 3, 4 of 4): load |
| `npm run verify` | passes: typecheck, 1238 tests, check:repo, static export of 68 routes |
| Plotter `npm run check` | PASS 303, FAIL 0, XFAIL 0, XPASS 0, SKIP 14, NOTE 21 (338 checks). Its generated fixtures were missing in this worktree (49 skips at first); `npm run fixtures` made them. The 14 left are public files not downloaded (`npm run public`, not run: third-party requests) and the readers N1 has not built (.mat, .h5) |

## What the owner should try first

1. **Open a file**: drop one of your own captures anywhere on the page (or Ctrl+O, or paste numbers with Ctrl+V). The
   start screen also has six examples and your recent files.
2. **An IEEE figure with its caption**: Export… (Ctrl+E), size preset **IEEE one column**, Vector PDF, Download. The
   caption switch is off at that size because the whole caption would be cut; Copy beside it gives the caption as
   LaTeX `\caption{…}`. At Default or a two-column preset the caption is drawn in the figure.
3. **The report**: Export…, Report (PDF), Download; then Report (HTML), and print it from the browser (one page).
4. **Compare**: open two captures (or send two traces from the plotter with Q), the Compare tab in the dock, Show on
   the plot; Export… in the Compare tab for its CSV.
5. **The link**: Copy settings link beside Setup, open it in a new tab and open the same file: the same analysis, to
   the last digit.
6. **On the phone**: the page on port 3032 from the PC's address: the plot first, two-finger pan and pinch, the
   export sheet.

## Known not right yet

- BL341: at IEEE one column a harmonics figure labels only f₀ and H2 (T1).
- BL342: on a long Welch record a change of the band's upper edge takes 0.73 s (T2), as if the Welch ran again.
- BL343: B-MEM +116 MB against its 105 MB budget.
- BL344: perf.mjs's stale marks (B-LONG-PDF, B-TYPE).
- BL345: the settings link's card sometimes does not find the file in recent files (2 of 3 runs of area `link`), so
  the visitor opens it with Open… instead of one click.
- BL346: B-SETTING median 252–305 ms against 250 ms on a quiet machine (216 ms at CP2).
- BL333: at IEEE one column the Window response with a compare draws its dots over the legend.
- BL329: TikZ and matplotlib draw the callouts about one box height higher than the SVG, PNG and PDF.
- BL305: the plot's marker captions give four significant figures ("−0.5375 dBFS") where the page writes two decimals.
- BL338 and BL340: the report leaves out each figure's convention in words and the fundamental's coherence badge.
- BL314: no screen reader tried by hand.

## For the coordinator

- The FFT page has **no status note at the top yet** (what works, what is checked; R1 adds it, milestones-2.md): so
  there is no "not done yet" wording about export or the report to update.
- `docs/fft/modules-harness.md`'s `bench/fft-tasks.mjs` row still says T1 goes "Export ▾ and Vector PDF"; today it is
  Export…, the IEEE one column preset, Vector PDF, Download (outside this step's files).
- `docs/BACKLOG.md`'s FFT next id should become **BL347** (BL341–BL346 new here; outside this step's files).
- The plotter harness's generated fixtures are now in this worktree's `scripts/harness/plotter/fixtures/out/`
  (git-ignored), so its check runs 303 rows instead of 257.
