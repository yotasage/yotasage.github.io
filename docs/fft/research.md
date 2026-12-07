# FFT tool: research and session record

## 1. The request

On 2026-12-07 the owner asked: "I want the FFT tool to get the same kind of treatment as the plotter did. Type up a
plan that does that." Earlier the same day the owner had parked this as BL229 ("a large update of the FFT tool after
the plotter's plan is finished, carrying over what the plotter built and taught: its plot engine and interaction
rules, waits, exports, file readers, design language; BL225, BL228 and BL230 are part of it").

## 1a. The owner's answers (2026-12-07)

In parallel with the INL & DNL analyser in a folder of its own (Q1, D30); harness packages approved (Q2); the
plotter's studio design, for the INL & DNL analyser too (Q3); every new feature (Q4); no ADC captures, but DAC signals
in `E:\OneDrive - NTNU\MEAS` (Q5, D31). Details in plan.md "Owner answers".

## 2. What was read

- The plotter's plan set (`docs/plotter/plan.md`, `milestones.md`, `decisions.md`, `findings.md`, `performance.md`,
  `research.md`, design and UX outlines) as the model; `docs/plotter/fft-window.md` and `modules-handoff.md` (the FFT
  tool's only docs so far); `docs/agent-workflow.md`; the backlog rows BL225, BL228–BL230.
- The INL & DNL analyser's plan (`docs/inl-dnl/`, written the same day on the branch `inl-dnl`), to line up ports,
  labels and shared modules.
- The code, by two reviewers (§3), each in a fresh context, read-only.

## 3. The two reviews, in short

Both ran on 2026-12-07 as background agents, one after the other, each briefed with the scope, the files and a
yardstick but not with the coordinator's expectations.

**Engine review** (`lib/fft/`, compared with `lib/waveforms/` and the plotter's scene): 45 findings (E1–E45; 13
measured, 31 verified, 1 suspected). It compiled the engine into a scratch folder and ran synthetic tones whose noise
power was known, and compared the windows with scipy. The heart of it: the SNR, SINAD and ENOB are wrong whenever a
record is not exactly coherent or a window with high sidelobes is chosen (E10, E11: 96 dB read as 74.8 dB, or 35 dB
with Hann), the f0 hint replaces the measured frequency (E12), LTspice files do not open (E20), decimal-comma text is
misread silently (E22), and none of this is caught because the tests check wide ranges on presets (E40). The engine
also clones about 34 MB per analysis and cannot cancel (E33, E34), and the plotter has drifted copies of its DSP (E44).

**Page review** (`components/Fft/`, the words, the page in headless Edge at 1440×900 and 390×844 with a generated
1 M-sample WAV, against the plotter's design.md and ux.md): 51 findings (P1–P51) and two strengths (the plotter
handoff, the worker analysis of long records). The heart of it: number fields cannot be typed into (P29: "50e6"
becomes 506 Hz; P30: N cannot be retyped), opening a file resets the setup (P22), nothing survives a reload and there
is no undo (P25, P26), the plot has no zoom, pan or cursors and takes 39 % of the window (P8–P10), the headline numbers
and presets appear in two or three places (P1–P3), and much text is English only (P41).

## 4. The coordinator's view

- The plotter's plan put speed first because its numbers were mostly right and its problem was stutter. This tool's
  problem is different: **its numbers can be wrong**, and a measuring tool must fix that before anything else (D1).
  So the plan keeps the plotter's shape (survey, harness, phases, checkpoints) but inserts an accuracy phase with its
  own budget file (accuracy.md), before speed.
- Much of what the plotter built is directly usable: readers, waits (already shared), the renderer and exports, the
  storage pattern, the studio tokens, the key table's shape. The plan reuses them instead of rebuilding (R2), and the
  one real risk is the renderer's seam (D15), which S0 measures before U2a commits to it.
- The DSP should be shared the other way: the plotter's harmonic table and spectrogram should call this tool's core
  (E44, D4), and the INL & DNL analyser's ADC tests will want the same sine fit.
- The tool is already broad; new features wait for the owner (Q4) and come after the consolidation (D2).

## 5. Options considered

| Option | For | Against | Chosen |
|---|---|---|---|
| Merge the FFT tool into the plotter as a mode | one program; the plotter has a spectrogram and a harmonic table | the FFT tool's setup, conventions, coherent search and results need a panel of their own; the plotter's dock is full; two pages keep first loads small | no: two pages sharing libraries (D4, D12, D15) |
| Keep the FFT tool's own chart engine and add zoom, cursors and exports to it | no seam work in `lib/plotter/` | duplicates what the plotter has measured and polished (ticks, gestures, presets, PDF fonts, parity) | no (D15) |
| A light chart of its own, as the INL & DNL plan chose (its D12) | small | this tool needs publication exports and cursors at the plotter's level | no |
| Fix the metrics in place in `analyze.ts` | smaller step | the plotter keeps its copy and the two drift again | no: one core (D4) |
| Site Design System v2 instead of the studio look | consistent with most of the site and the INL & DNL plan | the plot would keep less of the window; the two tools used together would look different | studio, pending Q3 (D16) |

## 6. Benchmark tasks

Run by the coordinator, not the owner, at S2, Checkpoint 2, Checkpoint 3 and R1 (`npm run bench`). Each task goes
from "file on disk" to "done", and **every number is checked against the fixture's truth**: a fast wrong answer
fails.

| Task | FFT tool | Alternatives |
|---|---|---|
| T1: A 16-bit ADC capture (65 536 codes, non-coherent tone, harmonics at known levels): report SNR, SINAD, ENOB, SFDR and THD, and make a spectrum figure with the harmonics marked for an IEEE single column (PDF, 8 pt) | scripted session | numpy/scipy + matplotlib script; MATLAB (`snr`, `sinad`, `thd`, `sfdr`, plot); TI HSDC Pro or ADI VisualAnalog as counted steps from their manuals (not installed) |
| T2: A 10 M-sample noise capture (WAV, or an RTB2004 pair): noise density in nV/√Hz by Welch, the integrated noise from 10 Hz to 100 kHz, the frequency and level of the largest spur | scripted session | `scipy.signal.welch` script; MATLAB `pwelch`; the RTB2004's FFT as counted steps |
| T3: A 1.25 GS/s capture of a 50 kHz tone: find a coherent setup (with decimation after N1), measure SNR, compare with a non-coherent setup | scripted session | numpy/MATLAB script with the coherent arithmetic by hand |
| T4: Two plotter captures (before and after a change): send both to the FFT tool, overlay their spectra with the same setup, read the difference in a spur's level | scripted session through the plotter | numpy/MATLAB script; the RTB2004 |

**How each side is measured:** as the plotter's research.md §6: the tool's actions counted and the page's own work
timed by a harness script; scripts counted in lines and timed; programs not installed counted from their manuals and
labelled so. Each number of each side is compared with the truth and marked right or wrong with the difference.

The FFT tool should need clearly fewer actions than every alternative that does the whole task (a scope that cannot
open the file or overlay two captures does not count for that task), finish T1, T2 and T4 with less page work than
the scripts' whole run (start-up included, as the user waits for it), and be right on every number, by R1 (D33). A task where it does not is the next thing to fix.

## 7. General knowledge to confirm

| Claim | Confirm in |
|---|---|
| MATLAB's `snr` uses a Kaiser window with β = 38 and excludes 6 harmonics (fundamental included); `thd` uses 6 harmonics; `sfdr` includes harmonics as spurs | A2a |
| IEEE 1241 recommends filling excluded bins with the mean noise per bin | A2a |
| ADC evaluation software (HSDC Pro, VisualAnalog/ACE) uses coherent captures and a rectangular window by default, with a set number of bins around DC and the tone | A2a, S2 |
| A Kaiser window with β ≈ 38 keeps leakage under −250 dB beyond a few bins, enough for 24-bit floors | A2a, A-SNR-W |
| The plotter's scene and exporters can draw a figure without its data core | S0 |

## 8. Sources

Harris 1978 (window figures; already in `references.bib`), IEEE Std 1241 and IEEE Std 1057 (to add to
`references.bib` in A2a if the theory cites them), the MATLAB documentation of `snr`, `sinad`, `thd`, `sfdr`, `toi` and
`pwelch`, scipy's `get_window`, `chebwin` and `welch` documentation.
