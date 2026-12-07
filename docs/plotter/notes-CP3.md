# Plotter: notes from Checkpoint 3 (benchmark again)

research.md §6 (D36) asks for the benchmark again at Checkpoint 3. Run 2026-12-07 on branch `wt-bench3` (from `plotter`
at fa775ee, after E3 and N1–N4), the same machine and method as S2b ([notes-S2.md](notes-S2.md) "Benchmark baseline").

**Command.** `PLOTTER_PORT=3046 npm run bench [base URL]` in `scripts/harness/plotter/`: 132 s in all against a
`next start` of this build; every timed item three times (medians below), every output passed its check.
Machine: AMD Ryzen 9 7950X (32 threads), 31 GB, Windows 11 Home 10.0.26300, Node 26.12.1, Edge 158 headless; Python
3.14.4 (numpy 2.4.4, pandas 3.1.1, matplotlib 3.10.9, PyMuPDF 2.1), MATLAB R2023a Update 2, Excel 16.0.20625
(not opened), LTspice 26.1.1.0 (installed, not opened: its steps stay counted from its documentation).

## What had to change first

- **T1 and T3 sessions broke** (`scrollIntoViewIfNeeded` timed out): they looked for the old Analysis card by its
  "Cursors & scope" tab and its `<select>` lists, gone since U3b (the dock, closed at start, with Measurements, Stats,
  Calculator… tabs; the active trace is a badge, chosen by selecting the trace). Rewritten to today's UI:
  - **T1:** Data tab, Open files, the file; Traces tab, the V(out) row (it becomes the active trace); the measurement
    chips along the bottom of the plot (U4b) then show its Rise (10–90%). The dock is not opened: the Overshoot tile,
    which the check needs for the page's levels, is read afterwards and not counted.
  - **T3:** since N4 the plotter aligns: Data tab, Open files, both files (3 for the dialog); Traces tab, capture B's
    Inspect button, "Align to…" (the dialog moves B onto the other file's trace, on an edge, every edge in the view:
    no field to change), Apply, "Add difference", Done. No typing; no value read and retyped by hand.
  - `session.mjs` gained `clickCounted` (a click, plus a scroll when the element is not wholly in view: a person
    scrolls, Playwright would do it silently). No hidden harness hook is used for a counted step.
- **T2 ran but its PDF failed the check** (text at 7.64 / 8 / 8.73 pt): the IEEE preset printed the plot's own small
  labels in proportion to the 8 pt text, so a reference line's label ("VDD = 3.3 V", 10.5 units) was 7.64 pt, below
  IEEE's 8 pt minimum. **Fixed in the product:** with a preset's text size, no text of the figure is smaller (the
  rule: ticks, axis labels, legend and every small label at the preset size; the title larger, 1.125 ×, or 12 units
  in a narrow figure). `buildFigure` gives the scene `textFloor` and measures every font below it at the floor
  (`flooredMeasure`, so pills, badges and caption boxes are sized for the raised text); `toDisplayList` raises every
  text item below it (`raiseText`); the eye's mask badge too (`atLeastFont`). The Default setup keeps the plot's own
  sizes. Sub- and superscripts of rich labels stay relative to their (raised) base. The TikZ and matplotlib exports
  keep their own sizes (E3b's open point). Checks: `exportPresets.test.ts` (an IEEE PDF with a title, a reference
  line, a span, a marker and the cursors: every Tf size 8 pt but the 8.73 pt title; ticks still not Courier without
  cursors), harness `presets` (pdf.js: `{"8.73":1,"8.00":13}`), and `bench/check_pdf.py` now asks for no text below
  8 pt and nothing larger than a title line at the top of the page (PyMuPDF).
- The LTspice note said "not installed"; it is installed (26.1.1.0). `manual.mjs` and the machine line say so; the
  viewer's steps stay counted from documentation, as research.md §6 says for LTspice (not automated, not timed).

## The table

| Task | Side | Actions / lines | Time | Output checked |
|---|---|---|---|---|
| T1 | Plotter | **5 actions** (S2: 6) | **0.47 s** page work (S2: 1.81 s): open 0.20 s, measure V(out) 0.27 s | yes: 28.48 µs = the generator at the page's levels (±0.546 V); min/max levels give 29.52 µs (−3.5 %) |
| T1 | Python + matplotlib | 17 lines + 7 reader | 0.81 s in all: 0.34 s work, 0.39 s start-up | yes: 29.52 µs (min/max levels) |
| T1 | MATLAB (`risetime`) | 8 lines + 11 reader | 11.09 s in all: 3.35 s work, 7.75 s start-up | yes: 29.10 µs at its own levels |
| T1 | LTspice viewer | 25 actions (counted, not timed) | — | not run; no rise-time readout (`.meas` needs the netlist and a new run) |
| T2 | Plotter | **8 actions** | **0.12 s** page work: open 0.03 s, PDF 0.09 s | **yes** (S2: no): 3.5 × 2.5 in, text 8 pt, the title 8.73 pt, "t [ms]", "Voltage [V]" |
| T2 | Python + matplotlib | 13 lines | 1.02 s in all: 0.19 s work, 0.68 s start-up | yes: 3.5 × 2.4 in, 8 pt |
| T2 | MATLAB | 15 lines | 10.26 s in all: 3.68 s work, 6.63 s start-up | yes: 3.5 × 2.40 in, 8.01 pt |
| T2 | Excel | 27 actions (counted, not timed) | — | not run; no chart-sized PDF |
| T3 | Plotter | **11 actions** (S2: 18) | **0.23 s** page work: open 0.05 s, preview 0.08 s, apply 0.04 s, difference 0.07 s | yes: offset 137.18 ns (true 137.25, −0.07 ns), difference RMS 0.0282 V (expected 0.0285; unaligned 0.200) |
| T3 | Python + matplotlib | 21 lines | 0.53 s in all: 0.06 s work, 0.39 s start-up | yes: 137.20 ns, 0.0281 V |
| T3 | MATLAB | 18 lines | 10.29 s in all: 3.51 s work, 6.79 s start-up | yes: 137.20 ns, 0.0285 V |
| T3 | Excel | 33 actions (counted, not timed) | — | not run; whole-sample (1 ns) alignment |

Every action of every session is in `out/bench/results.json`.

## Against research.md §6's goal (by R1)

- **Fewer actions than every alternative:** yes on all three. T1 5 against LTspice's 25 actions and 24 / 19 script
  lines; T2 8 against Excel's 27 and 13 / 15 lines; T3 11 against Excel's 33 and 21 / 18 lines (lines are not
  actions; each line is at least a typed entry, so the comparison is fair to the scripts).
- **Faster than the scripts on T1 and T3:** yes as the goal is measured, page work against the scripts' whole run
  (what the person waits for): T1 0.47 s against Python's 0.81 s and MATLAB's 11.09 s; T3 0.23 s against 0.53 s
  and 10.29 s. Against the scripts' own work without start-up the plotter is level on T1 (0.47 s against Python's
  0.34 s for the same 50 MB file) and slower on T3 (0.23 s against 0.06 s), which is no goal of §6 but the honest
  margin: T1's open (0.20 s) and measure (0.27 s) are the next speed work if R1 wants a clear lead there.
- **No task misses the goal**, so nothing new becomes "the next thing to fix" from the goal itself. Seen on the way,
  for the backlog or the owner:
  - **The Align dialog calls two files "one capture"**: t3-capture-a.csv and t3-capture-b.csv have the same stored
    time axis, so N4c's `sameTimeAxis` says "share one time axis (one capture): the scope aligned them…", which is
    wrong for two separate files. The test should also ask for the same dataset or file (BL237).
  - **T2's title** is the file name (8.73 pt); a paper figure has its caption in the text, so a person would clear
    the title (one more action) or a preset could leave it out. Not counted: the task does not forbid a title.
