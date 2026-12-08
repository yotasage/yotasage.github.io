# FFT tool: decisions

Every decision of the plan. **Approved** = the owner said so; **Chosen** = the coordinator took the recommended option
so the work does not stop (the owner may overrule it; a step that meets a Chosen decision it cannot keep records why
and picks the next best option); **Proposed** = waits for the owner (plan.md "Open questions") or for a step's
research. New decisions are added at the end with the step that made them.

## Order and scope

| ID | Decision | Status | Why |
|---|---|---|---|
| D1 | **The numbers come first.** Phase 1 (A1–A4) runs before any UI step; until it is done, no new metric or feature is added | Chosen | A measuring tool that shows a wrong SNR is worse than one with an old-fashioned look (E10, E11) |
| D2 | **Feature freeze until U6**; new features come in phase 6 (N1–N10), all approved by the owner (Q4) | Approved | As the plotter's D1: the problems come from adding without consolidating |
| D3 | Plan, module map, harness, references and baseline numbers first (S0–S2), before code changes | Chosen | Every other large tool has them; this one has none of its own |

## The numbers

| ID | Decision | Status | Why |
|---|---|---|---|
| D4 | **One shared DSP core `lib/dsp/`**: FFT plans for every length (radix-2/4 with 3 and 5 factors, Bluestein cached per length for the rest, real input packed), windows (scipy's periodic definitions), window facts on the exact DTFT, tone and harmonic metrics, sliced generators for long work. The FFT tool, the plotter (`harmonics.ts`, `spectrogram.ts`, `fftSliced.ts`) and the INL & DNL analyser call it; their copies are removed | Chosen | E44: three FFTs and two harmonic tables that already disagree; one place to check against the references |
| D5 | **Definitions follow IEEE Std 1241** (ADC terms: SNR, SINAD, ENOB, SFDR, THD) with IEEE Std 1057 for the sine fit; MATLAB's `snr`, `sinad`, `thd`, `sfdr`, `toi` and `pwelch` and scipy's `welch` are the second reference. Where the tool and MATLAB differ by definition (harmonic count, DC bins, aliased harmonics), the convention line on the page says so in words, and [accuracy.md](accuracy.md) 2 lists every difference | Chosen | The tool's users compare with those programs; a difference must be explained, not found |
| D6 | **Plot scaling:** dBFS, dBV and dBm are amplitude-correct by default (a full-scale tone's peak reads 0 dBFS whatever the window: coherent-gain scaling), ASD and NSD are noise-correct (ENBW scaling); a visible switch "Tone level / Power per bin" in the Inspector, the axis label saying which, as spectrum analysers do | Chosen | E6: today a −0.92 dBFS tone reads −3.94 dBFS on the plot; the metrics are unaffected |
| D7 | **Coherence is decided by leakage, not by a fixed tolerance:** a record counts as coherent only when the rectangular window's leakage at the measured fractional offset is at least 10 dB under the measured noise floor; the Coherent setup search uses the same rule with a target from the ADC's bits | Chosen; A2a: rule in [notes-A2a.md](notes-A2a.md) (refined: 20 dB under the total noise or δ within 3σ) | E10, E18 |
| D8 | **The tone's bins come from the window's actual response:** every bin where the tone's leakage (exact DTFT at the measured offset) is above the noise floor minus 10 dB belongs to the tone; the same for DC and each harmonic. **Auto window** picks the shortest window whose sidelobes stay under the measured floor (rectangular when coherent by D11, else Kaiser with β from the needed sidelobe level, up to a 7-term Blackman–Harris), says which and why on a chip, and the visitor can choose another; a fixed window that cannot reach the floor gives a "leakage-limited" check with the limit in dB | Chosen; A2a: rule in [notes-A2a.md](notes-A2a.md) | E11: Hann reports 35 dB on a 96 dB tone today |
| D9 | **Noise in excluded bins is filled in by default** (mean noise per bin × excluded bins, IEEE 1241's recommendation), the switch kept in Conventions | Chosen; A2a: rule in [notes-A2a.md](notes-A2a.md) | E14 |
| D10 | **One tone estimator:** the exact window-prototype fit (`fitToneBin`) for every window, refined by a 3- or 4-parameter sine fit (IEEE 1057) when the record is short enough to fit in the worker within the budget; the f0 hint only chooses the starting bin | Chosen; A2a: rule in [notes-A2a.md](notes-A2a.md) | E12, E16, E17 |
| D11 | **SFDR and spurs:** a spur must stand above the local noise floor by a set margin (default 3σ of the log-noise in its neighbourhood) and outside the tone's leakage; SFDR is reported against the largest spur's peak bin, with the integrated power beside it. A harmonic sharing bins with the tone or another harmonic is shown as "overlaps H…" and left out of THD, with the reason | Chosen; A2a: rule in [notes-A2a.md](notes-A2a.md) (refined: a 0.1 % false-alarm threshold instead of 3σ; SFDR on the bins' power, peak bin beside it) | E13, E15 |

## Engine, data and speed

| ID | Decision | Status | Why |
|---|---|---|---|
| D12 | **Every file goes through `lib/waveforms/`** (`streamWaveform` for files, `loaders.ts` for pasted text): `lib/fft/data/parsers.ts` is removed; the FFT tool gets every format the plotter reads, streaming, line-and-column errors and RTB pairs (BL225) | Chosen | E20–E25; the INL & DNL plan made the same choice (its D3) |
| D13 | **The analysis worker owns the arrays** (each record held once, as 32- or 64-bit like the plotter's precision setting); the page holds metadata and the shown result only. Results carry one power array (transferred, not cloned); the shown unit is derived on the page or on request. Work runs in slices; a newer setting cancels the running analysis; the page runs the same core when no worker can be made | Chosen | E33–E37, P31, P32 |
| D14 | Non-uniform records are resampled once per dataset and rate (cached), with an anti-alias low-pass when the grid is coarser than the samples, and a visible cap | Chosen | E26 |
| D15 | **The spectrum is drawn by the plotter's renderer** (`lib/plotter/scene/` display list, `lib/plotter/render/`, `ticks.ts`), fed by an FFT figure builder; `lib/fft/plot/engine.ts` and `exporters.ts` are removed once U2a and E1 cover what they draw. If S0 finds the renderer bound to the plotter's data core, U2a's first part makes the needed seam in `lib/plotter/` (with the plotter's checks) rather than copying it | Chosen; S0: reusable with a small seam (log-X columns, figure defaults, export-setup key; notes-S0.md §5) | R2; E28–E32 come for free; the INL & DNL analyser chose its own light chart (its D12) because it needs no cursors or publication exports, which this tool does |

## Page

| ID | Decision | Status | Why |
|---|---|---|---|
| D16 | **The plotter's studio design language** (tokens shared from one module, full-height shell, toolbar row, Inspector on the right, dock, status line), following the site's theme choice (Light, Dark, High Contrast) | Approved (Q3) | R2; the two tools are used together; the shell gives the plot most of the window (P10) |
| D17 | **The plotter's interaction rules** ([ux.md](ux.md)): pan and zoom never by a plain wheel (R8), box zoom, Fit, zoom history; view changes outside undo; anything the tool picks on its own (window, estimator, Welch for long records, fs, N, units) is a default shown as a chip with the way back and undo (R7, CLAUDE.md "No forced modes") | Chosen | R2, R7, R8; P28 |
| D18 | **Settings belong to the visitor, not to the dataset:** opening a file or switching datasets keeps the window, estimator, band and conventions; only fs and N follow the data, shown as chips ("fs from the file", "N fitted to the record") with a way back; one undo entry | Chosen | P22 |
| D19 | **Number fields keep a draft** and commit on Enter, blur or a step button; SI prefixes and exponents ("50M", "50e6", "1.25 GS/s") parse; a bad value shows an inline message and keeps the last good one; one analysis per commit | Chosen | P29, P30 |
| D20 | **Undo and redo** over setup, signal, plot and marker edits, each entry labelled ("Window: Hann → Kaiser β 14"); the view (zoom, pan) is in the zoom history, not undo (the plotter's D3); no toasts on undo (its D37) | Chosen | P26 |
| D21 | **Autosave** of the session (settings, datasets, markers, the view) in IndexedDB, and a start screen with "Continue where you left off", recent files and the examples (the plotter's X1) | Chosen | P20, P25 |
| D22 | **Workspaces merge into the studio:** Analyzer and Compare are one plot (overlays and a compare table in the dock, N2); Examples move to the start screen; Theory becomes a panel opened from each number's "i" and kept as a page section for reading | Chosen | P1–P3, P44–P47 |
| D23 | **Results have one home:** a results rail (the metrics with their conditions) and measurement chips on the plot that open their row; the KPI strip goes | Chosen | P1, P17 |
| D24 | **Exports go through the plotter's scene exporters and publication presets** (E2/E3 of the plotter), with a conditions caption (estimator, N, segments, window, ENBW, band, conventions) on every figure and report | Chosen | E29–E32, P4, P17 |
| D25 | Plot titles, series labels and canvas words are translated like every other text (the window view's "plot titles stay in English" of FW2 is reversed) | Chosen | P41 |

## Work

| ID | Decision | Status | Why |
|---|---|---|---|
| D26 | Branch `fft` from `main`, docs and work on it; one commit per step | Chosen | As every tool since the plotter; docs on `fft` so the parallel run touches neither `main` nor the main folder (D30) |
| D27 | Harness `scripts/harness/fft/` with its own `package.json` (`playwright-core`, `tsx`, `axe-core`), port 3029 | Approved (Q2) | Same packages as the plotter's harness; CLAUDE.md asks before installs |
| D28 | References: Python with numpy and scipy (on the workstation); MATLAB with the Signal Processing Toolbox where S0 finds it (`matlab -batch`), skipped with a note where not; a small numpy IEEE 1057 sine fit in the harness | Chosen | E40: no independent number exists today |
| D29 | Fixtures are generated with a fixed seed and a known answer (noise power, harmonic levels, density); no large file is committed | Chosen | As the plotter's D39 |
| D30 | **Parallel with the INL & DNL analyser** in a separate folder: the git worktree `E:\repos\yotasage-fft` on `fft`, its own `node_modules`, `.next`, dev port 3030 and harness port 3029; shared code changes are announced to the other session | Approved (Q1) | The owner's answer; two working trees cannot disturb each other's files, builds or dev servers |
| D31 | The owner's DAC signals in `E:\OneDrive - NTNU\MEAS` are real-file extras for the checks (read in place by exact path; never searched, listed or copied; their names from `notes.txt`, read by its exact path, and the two test-files docs) | Approved (Q5) | No ADC captures exist; generated signals with known answers stay the required set (D29) |
| D32 | Budgets after the S1c baseline: B-WELCH shows the share from 150 ms and the time left once the wait passes 1 s (the site's waits never estimate sooner, `lib/waits/timeLeft.ts` `ESTIMATE_AFTER_MS`); B-EXPORT is "≤ 1 s, no main-thread task over 50 ms", at 1600 px once a size setting exists. Every other budget of performance.md is kept (baseline in notes-S1c.md) | Chosen (S1c) | The budget as written could not be met by any page that follows the site's wait rule; today's export has no size setting |
| D33 | The benchmark's bar (research.md §6) compares the tool with every alternative **that does the whole task**, and the tool's page work with a script's **whole run** (start-up included) | Chosen (S2b) | S2b's baseline: the RTB2004 cannot open the files or overlay captures, and a script's user waits for its start-up too |
| D34 | After P1b: B-LONG's one remaining task (the first load of the PDF export's library, 53 ms) is an expected failure owned by E1, which moves exports off the page; it is counted, not exempted. B-OPEN-WAV (1.61 s against 1.5 s, over since S1c) goes to P2 | Chosen (P1b) | The task belongs to the export path, not to the analysis; a budget stays honest by naming who fixes it |
