# INL & DNL analyser: research, part 3: other tools and the features list (R8)

Part of [research.md](research.md) (step L0, 2026-12-07).

## 1. How people do it today

| Tool | What it does for INL/DNL | What it shows | Source |
|---|---|---|---|
| **Python + numpy/matplotlib scripts** (the usual way for DMM staircases) | A script steps the DAC (or a calibrator) over VISA, takes a few readings per step (xdevs: 5 readings, median of the last 3; later every raw reading to a `;`-separated file, 3–10 per step; dwell 2–40 s), then fits a line or polynomial and plots the residual | INL against source voltage in ppm of range, differences between meters, peak-to-peak envelopes per step | xdevs "INL performance" guide (S7, read through a fetch summary) |
| **ADI's AD5791 Python application** | Drives the DAC through ACE, reads a 3458A over GPIB, computes INL and DNL over a code range with a code step | A results window and a spreadsheet with values and plots | wiki.analog.com AD5791 ACE remote control (S10, read through a fetch summary; dwell, averaging and line not described) |
| **MATLAB / Simulink Mixed-Signal Blockset, "DAC DC Measurement"** | Steps every code with a settling time and a hold-off; samples per code from an error tolerance | Offset error, gain error, INL and DNL, by **end-point** and **best fit** (both on by default); a plot | MathWorks R2026b page (S8, read through a fetch summary) |
| **MATLAB ADC histogram examples** | Ramp or sine code-density test | DNL and INL per code | MathWorks "ADC linearity measurement using histogram" (search result only, not read) |
| **Excel** | Paste the levels, `=SLOPE`/`=INTERCEPT` or end points, DNL and INL columns, a chart | Whatever the user builds; no settling, no outliers, no pooling | General knowledge |
| **TI ADCPro** (ADC EVMs) | Plug-ins for scope, FFT, histogram; "MultiHisto: a multichannel histogram test with DC noise analysis" | Code histograms and noise; no DAC staircase from a DMM log | ti.com ADCPRO page (search result only, not read) |
| **TI HSDC Pro** (high-speed converters) | Capture and FFT for high-speed ADCs and DACs; linearity through code density | Dynamic metrics first; static INL/DNL via histograms | General knowledge (not read) |
| **ADI histogram article / MT-010** | Histogram (code density) and cumulative-histogram tests; end-point and best-fit INL | Formulas and plots | analog.com could not be reached from the workstation on 2026-12-07 (not read) |
| **Keysight BenchVue DMM app** | Logs a DMM; trend chart, histogram and table views; markers to analyse between them; overloaded readings in red; export to a MATLAB file; limit tests in the Pro version | Logging and statistics, no linearity | Keysight help pages (search results only, not read) |
| **NI DAC INL/DNL reference example** | Digital ramp to the DAC, digitiser (or a DMM) reads the response, compared with an ideal one | INL/DNL plots | ni.com example (search result only, not read) |

**What none of them do** (and the owner needs): find the steps and settling in a long unattended log on their own;
pool every visit of a code over days, across files; show run-to-run change and its effect on the error bars; separate
a fast trial run from the real runs; read the instrument's own log format with its flags.

## 2. Features list (R8)

One row per feature: its source or reason, and the step where it is planned. **New** marks a feature L0 adds to the
milestones (milestones.md is updated in the same commit).

| # | Feature | Source or reason | Step |
|---|---|---|---|
| F1 | Open HMC8012 logs and every format the plotter reads; continuation of `A0`, `A1`, … into one log | R6, D3, D5 | L1, L6 |
| F2 | Values read in Float64 always (`precision: 'f64'`); Float32's step at 6 V is 0.48 µV | Measured: 1 µV readings; `AUTO_F32_ROWS` = 20 M switches the reader to Float32 above 20 M rows | L1 (**new** detail) |
| F3 | Steps found without settings, every automatic value shown with a way back | R1, CLAUDE.md "no forced modes" | L2, L7 |
| F4 | Local noise scale (σ per block), so 1 µV and 500 µV levels in one log both work | Measured: σ = 80 ppm × \|V\| | L2 (**new** detail) |
| F5 | Settling suggestion from edge-aligned statistics, lead and trail trim | MathWorks' settling time and hold-off (S8); Measured: 1 + 1 readings | L2 |
| F6 | **Schedule fit**: the period and phase of the steps, edges off the schedule marked, "place edges on the schedule" | Measured: dwell 1349–1350 readings; small-LSB logs | L2, L7 (**new**) |
| F7 | Transitional readings and flagged readings shown on the overview, left out by default | Measured: 10 % of edges, `Clipped` at edges; D11 | L2, L6 |
| F8 | Per-visit robust mean, σ, slope, batch-means SE, n_eff, quality flags | research-methods.md §4; Measured 1/f | L2 |
| F9 | Levels by natural-break clustering, sequence fallback, threshold movable | research-steps.md §6 | L3, L7 |
| F10 | Runs: direction, full/partial, dwell classes; a fast trial run kept apart by default | Measured: 10 s fast run at the start of both logs | L3 (**new** detail: dwell classes) |
| F11 | Code assignment: value order checked against run position; first code, step, direction; typed codes (a time → code file later, L12) | D6; owner: no code log | L3, L7 |
| F12 | Pooled INL and DNL, terminal based (end-point, default) and independently based (best fit), and ideal | IEEE 1241 7.4, 8.2, 8.4; S3; S8 | L4 |
| F13 | Offset and gain error in V, LSB and % FS; INL also in % FS and ppm of range | IEEE 1241 eq. 39; xdevs ppm (S7) | L4 |
| F14 | **RMS DNL** next to the max | IEEE 1241 eq. 45 | L4 (**new**) |
| F15 | Uncertainty: within-visit SE and between-run spread, the degrees of freedom shown; a 2-visit code shows the half-difference | research-methods.md §4 | L4, L8 |
| F16 | Monotonic / monotonic inverting / non-monotonic at code k; missing (never visited) codes | IEEE 1241 8.6; S3 | L4 |
| F17 | Per-run INL/DNL, run differences, code × run map | R4, D9 | L4, L8 |
| F18 | Bit weights (binary, segmented) with the residual INL | research-methods.md §6; Measured 97 % explained | L4, L13 |
| F19 | **Run difference fitted with bit weights**: which bit's weight moved between runs | Measured: the top bit moved −0.85 mV in both logs | L12 (**new**) |
| F20 | **Noise against level** (σ per code against V, with the fitted a + b·\|V\| model) | Measured 80 ppm × \|V\|: tells reference noise from meter noise | L8 (**new**) |
| F21 | **Noise spectrum of a visit**: batch-means ratio (or Allan deviation) against averaging time | Measured: ratio 1.5 at 100 readings; says how long to dwell | L13 (**new**) |
| F22 | One code's level over time (drift) and the joint drift model | R3; research-methods.md §5 | L8, L12 |
| F23 | Reference log by clock time (ratio or difference); auxiliary column such as temperature | xdevs tandem meters (S7) | L12 |
| F24 | **Up against down** (hysteresis) when a device is stepped both ways | IEEE 1241 8.7; logs A (falling) and B (rising) | L8 (**new**) |
| F25 | Logs compared (A and B on one INL chart, their difference) | R6, owner's two logs | L8 |
| F26 | **Limit lines** (± x LSB from a datasheet) with pass/fail per code | BenchVue Pro limit tests; datasheet comparison | L8 (**new**) |
| F27 | **Polynomial INL** (residual from a 2nd/3rd-order fit) to separate a smooth bow from local errors, as meter linearity tests do | xdevs best-fit polynomial (S7) | L13 (**new**) |
| F28 | ADC: ramp and sine code density, cumulative-histogram transitions, the sample count needed for ±β LSB at a confidence | IEEE 1241 6.3, 6.4; S4 eq. 2.8 | L11 |
| F29 | ADC: missing codes by DNL ≤ −0.9 | IEEE 1241 eq. 44 | L11 |
| F30 | Exports: CSV/TSV (per code, visit, run), PNG/SVG/PDF figures, one-page report with file names and hashes, session file, settings link | R9 (plotter's treatment) | L9 |
| F31 | **A Python/numpy script** that recomputes the table from the exported visit CSV (the same one the harness uses) | Engineers check a tool against their own script; L4's `ref.py` exists anyway | L9 (**new**) |
| F32 | "Open in Plotter" | The plotter cannot receive data today (architecture.md §1) and is under feature freeze until its U6 | L9 exports a CSV the plotter opens; the direct handoff is a backlog row (**changed**) |
| F33 | Hover and keyboard reading of every chart; virtualised tables with copy as TSV | Site rules | L8 |
| F34 | Settings, recent logs, "Continue where you left off" | Plotter X1, D17 | L10 |
| F35 | Theory with citations (only sources read: research.md), how-to | R9 | L14 |
| F36 | Benchmark against a script, Excel and MATLAB on the owner's files | R9 | L15 |
| F37 | **Differential pairs**: P and N marked, matched in time (default) or pooled separately; INL/DNL of P, N and P − N, the common mode against code | Owner, 2026-12-07 (R11, D18); research-steps.md §9 | L3, L4, L7, L8 (**new**) |
| F38 | **Meter clock offset** found from edges, shown as a chip, typed, undoable; a rate in ppm for long logs | Owner, 2026-12-07 (R12, D19); Measured 8 h 02 min 53 s | L3, L6, L7 (**new**) |
