# Plotter: notes from S2

## Screenshot baseline (S2a)

**Run.** Claude Code on the owner's workstation, 2026-12-04, Edge 158.0.4370.45 headless through `playwright-core` 1.65.0, against a production build (`next build`, `next start -p 3026`). Plotter code as at `1fa5977`; no product code was changed.

**Command.** `npm run shots [step] [base URL]` in `scripts/harness/plotter/` (default step `S2`). 81 shots (9 states × 3 widths × 3 themes) plus 6 full-page shots in about 72 s after a 5 s warm build; ran end to end twice (once building, once against a running server), all 81 both times.

**Set.** `scripts/harness/plotter/out/shots/S2/` (git-ignored): `<state>-<width>-<theme>.png`, `example-{390,1440}-<theme>-full.png`, the contact sheets `sheet-light.png`, `sheet-dark.png`, `sheet-hc.png` (states as rows, widths as columns, 1840 px wide) and `index.json` (how each state was reached, the time of each shot). Widths 390×844 (with `isMobile` and touch), 1024×768, 1440×900; theme through `localStorage` `site.theme` (`light`, `dark`, `hc`) set by an init script before load. Each shot is a viewport screenshot of a fresh context, downscaled in the browser (drawn onto a 1000 px canvas, read with `toDataURL`), so the page is always laid out at its real width.

**How each state is reached today.**
- `empty`: **stand-in** (no start screen, F43): every "Remove run" of the Data tab clicked; the preset's traces go, the run stays.
- `example`: the page as it opens (first preset, four traces).
- `selected`: the second row of the Traces tab clicked (the first trace is selected when the page opens).
- `stacked`: traces 2 and 3 moved to lanes 2 and 3 with the right Inspector's lane list, then Stacked.
- `eye`: the SerDes example (`serdes-eye`, opens in Eye mode) from the Data tab's Quick example list.
- `analysis`: **stand-in** (no Analysis dock): the Analysis card under the plot scrolled to the top.
- `export`: the toolbar's Export button: the export dialog.
- `loading`: `gen-csv-100MB.csv` given to the file input; shot while the open button is busy (no CPU throttling needed).
- `error`: a 24-byte text file named `broken.npy` (`gen-csv-messy` shows no error today, F44).

**Not there yet:** the start screen (X1) and the Analysis dock (U1); both captured as the stand-ins above.

**What looks wrong.**
- No start screen; an empty page keeps empty 0–1 axes and the old title (F43).
- 1440: the canvas sits between two sidebars that stop early; with the Analysis card in view both side columns are empty gutters (F25).
- 1024: the site header is cut ("Plotter & wavefor…", the Guide pill cut to "Gu"); the layout is one column with the Traces panel first, so the plot is cut off at the bottom of the screen; the header is see-through over scrolled content (**F47**, new, U1).
- 390: the plot starts below the first screen (the Data or Traces panel and a toolbar of five rows come first); the loading and error shots show no plot at all; the page is 3212 px tall (F26).
- High Contrast: the plot keeps the dark navy scope theme with low-contrast grid and mid-tone traces inside a black/yellow shell (F40).
- Dark: the plot's navy background does not match the near-black shell (part of F40's theme question, U6).
- Stacked: the legend lists only lane 1's traces (F14).
- Loading: the Open files button reads "Exporting…" and nothing shows the file, bytes or progress (**F46**, new, B1; progress F41, P4).
- Error: a one-line banner with the reader's own words, no file name, no fix (**F48**, new, P4).
- Duplicate controls in view at once: the Figure & code tab and the right Figure tab (F16); axis limits in the footer bar and the style panel, two hint strips (F23, F24).

## Benchmark baseline (S2b)

**Run.** Claude Code on the owner's workstation, 2026-12-04: AMD Ryzen 9 7950X (32 threads), 31 GB, Windows 11 Home 10.0.26300, Node 26.12.1; Edge 158.0.4370.45 headless (`playwright-core` 1.65.0) against a production build (`next start -p 3026`); Python 3.14.4 (numpy 2.4.4, pandas 3.1.1, matplotlib 3.10.9; PyMuPDF 2.1 for the PDF check); MATLAB R2023a Update 2 (9.14.0.2254940, Signal Processing Toolbox); Excel 16.0.20625.20142 (not opened); LTspice absent. Plotter code as at `d41e53d`; no product code was changed.

**Command.** `npm run bench [base URL]` in `scripts/harness/plotter/`: 131 s in all with an 11 s warm build; every timed item ran three times (the table gives medians), every script output passed its check. Inputs in `fixtures/out/bench/` (`bench/data.mjs`): T1 is `gen-raw-50MB.raw` (V(out) = 0.7 sin(2π·10 kHz·t − 0.8), so 10–90 % of min..max is 2·asin(0.8)/(2π·10 kHz) = 29.52 µs); T2 `t2-two-channels.csv` (`t [ms],v_in [V],v_out [V]`, 1001 rows); T3 `t3-capture-a/b.csv` (a ringing step at 1 GS/s, 4000 samples; B 137.25 ns later, gain 1.03, other noise). Outputs and `results.json` (every action of every session) in `out/bench/`.

**How it is counted.** Plotter: one action is a click (a list is two), a key, a drag, a scroll that brings a panel into view, one typed field, a double-click on a file in the file dialog (click, Ctrl+click, Open for two). Page work: from the action to the condition that shows it done, polled each frame. Scripts: non-blank, non-comment lines, without the lines that only report to the harness; an inline `.raw` reader is counted apart as "reader" (a real user might install one). Start-up = interpreter and imports (Python) or `matlab -batch` until the script runs (MATLAB, about 6 s here, not the 11 s of S0b).

| Task | Side | Actions / lines | Time | Output checked |
|---|---|---|---|---|
| T1 | Plotter | 6 actions (counted) | 1.81 s page work (timed): open 0.96 s, measure V(out) 0.84 s | yes: 28.48 µs, matching the generator at the page's own levels (±0.546 V, histogram); 3.5 % under min/max levels |
| T1 | Python + matplotlib | 17 lines + 7 reader | 0.77 s (timed): 0.32 s work, 0.37 s start-up | yes: 29.52 µs (min/max levels, exact) |
| T1 | MATLAB (`risetime`) | 8 lines + 11 reader | 9.05 s (timed): 3.01 s work, 6.05 s start-up | yes: 29.10 µs at its own levels (±0.554 V, `statelevels`) |
| T1 | LTspice viewer | about 25 actions (counted, not timed; from documentation) | — | not run |
| T2 | Plotter | 8 actions (counted) | 0.14 s page work (timed) | **no**: 3.5 × 2.42 in and axes "t [ms]", "Voltage [V]", but text at 9, 9.5, 10 and 13 pt |
| T2 | Python + matplotlib | 13 lines | 0.94 s (timed): 0.17 s work, 0.62 s start-up | yes: 3.5 × 2.4 in, all text 8 pt, both labels with units |
| T2 | MATLAB | 15 lines | 9.55 s (timed): 3.44 s work, 6.10 s start-up | yes: 3.5 × 2.40 in, 8.01 pt, both labels |
| T2 | Excel | 27 actions (counted, not timed) | — | not run; SVG only (no chart-sized PDF) |
| T3 | Plotter | 18 actions (counted) | 0.12 s page work (timed) | yes: delay 137.10 ns (true 137.25), difference RMS 0.0283 V (expected 0.0287; unaligned 0.200) |
| T3 | Python + matplotlib | 21 lines | 0.50 s (timed): 0.06 s work, 0.36 s start-up | yes: 137.20 ns, RMS 0.0281 V |
| T3 | MATLAB | 18 lines | 9.85 s (timed): 3.56 s work, 6.25 s start-up | yes: 137.20 ns, RMS 0.0285 V |
| T3 | Excel | 33 actions (counted, not timed) | — | not run; whole-sample (1 ns) alignment |

Checks are computed by the harness, never read from the tool: T1 against the rise time the generator implies at the levels each tool used (the plotter's from its Overshoot tile), T2 by reading the PDF with PyMuPDF (page size, every text span's size, a label with `(ms)`/`[ms]` and one with `(V)`/`[V]`), T3 against the true offset (within one sample) and an RMS of B − A recomputed from the files. Two script findings: matplotlib's mathtext subscripts and MATLAB's TeX subscripts in the legend come out at 5.6 and 6.4 pt, and MATLAB's documented defaults make labels 1.1 × and the legend 0.9 × the axes font, so both scripts use plain legend text and set the sizes explicitly.

**What the plotter cannot do today.**
- **T1:** the task works (Data tab, Open files, the file, scroll to the Analysis card, Active trace V(out); the Rise tile). Choosing V(out) costs 0.84 s of page work on 2.6M points (the memos of notes-S0.md run again: P1, P3). The rise time uses histogram levels, which for a sine differ from min/max by 3.5 %; no setting for the levels (later analysis work, not scheduled).
- **T2:** no text size for exports: the PDF writes 9–13 pt whatever is chosen (E1–E3: D25 presets in points, D26 one figure description); the file name stays as a 13 pt title (E3 preview); the labels come from the CSV header as "t [ms]", which is right.
- **T3:** no alignment (N4, D35). The nearest today: Delay ref t_pd gives the delay, which is typed by hand twice: into the Calculator as `c1 - delay(c2, -1.371e-7)` and into the right Inspector's Deskew of capture B. Both captures are listed as "v [V]" in every list, told apart only by order (X4 smart defaults should name them by file); the signal chips insert `v [V]` and `v [V]_t3captureb`, which the formula reader refuses ("Unknown signal "v""), and append at the end (B1 "chips at the caret"; the names: N11 formula editor), so the c1/c2 names of the placeholder must be guessed. The t_pd tile already shows the value with Delay ref on Auto, so that step's 0.00 s is the memo of the earlier step.

**Against research.md §6's goal (by R1).** Fewer actions than every alternative: yes on T1 (6 vs about 25) and T2 (8 vs 27, but the output fails); T3 (18) beats Excel (33), and the scripts are lines, not actions. Faster than the scripts on T1: **no** (1.81 s against Python's 0.77 s in all; MATLAB 9.05 s); on T3: yes (0.12 s against 0.50 s). T1's open and measure time is the next thing to fix (P1–P3), then T2's text size (E3) and T3's alignment (N4).
