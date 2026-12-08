# INL & DNL analyser: notes of step L15 (Benchmark)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules-harness.md](modules-harness.md).

## Method

`npm run bench` in `scripts/harness/inl` ([bench.mjs](../../scripts/harness/inl/bench.mjs)) on the owner's `A0.CSV` and
`B0.CSV`, read by exact path. The tool is its core (`lib/inl/worker/core`, as the page's worker runs it) with the pair
A = P, B = N. Each script is what a competent engineer would write for the job, not a port of the engine:

- [inl_numpy.py](../../scripts/harness/inl/bench/inl_numpy.py) (Python 3.14, numpy 2.4),
  [inl_matlab.m](../../scripts/harness/inl/bench/inl_matlab.m) (MATLAB R2023a, `-batch`) and
  [inl_excel.ps1](../../scripts/harness/inl/bench/inl_excel.ps1) (a workbook built with formulas in a hidden Excel through COM,
  never saved).
- Each skips the 21 header lines, drops flagged readings, splits the log where the first difference exceeds 20 mV, trims
  one reading at each end of a visit, keeps visits with 5 or more readings left, sorts the visit means and starts a new
  code at a gap over 20 mV (Excel instead rounds each reading to a code between the log's min and max with 64 typed
  codes), pools each code weighted by readings, and computes INL and DNL on the terminal line.
- A − B: the scripts subtract pooled levels with B mirrored (A's code k against B's code 63 − k). The tool's default
  differential matches readings in time on B's corrected clock.

The page time comes from `npm run bench -- --ui` (area `shell` of `npm run ui`, Edge, the files dropped as
`DataTransfer` files). The full UI harness was not run again: it covers every area and passed with 432 checks at
`c9208c5`; only area `shell` ran here, for the timing, and passed.

## The table

```
L15 benchmark on the owner's A0.CSV and B0.CSV (terminal line; Δ = |script − tool| per code, LSB)
| run            | wall-clock s         | log | max |DNL| LSB (code) | max |INL| LSB (code) | max Δ INL | max Δ DNL |
| tool engine    | 0.421 (engine 0.418) | A   | -0.2071 (32)         | -0.1063 (32)         | ref       | ref       |
| tool engine    |                      | B   | -0.2043 (32)         | -0.1078 (32)         | ref       | ref       |
| tool engine    |                      | A-B | -0.2057 (32)         | +0.1043 (31)         | ref       | ref       |
| Python + numpy | 0.756                | A   | -0.2084 (32)         | -0.1063 (32)         | 1.2e-3    | 1.2e-3    |
| Python + numpy |                      | B   | -0.2043 (32)         | -0.1078 (32)         | 4.6e-5    | 3.4e-5    |
| Python + numpy |                      | A-B | -0.2063 (32)         | +0.1049 (31)         | 6.4e-4    | 6.3e-4    |
| MATLAB R2023a  | 6.550 (work 0.331)   | A   | -0.2084 (32)         | -0.1063 (32)         | 1.2e-3    | 1.2e-3    |
| MATLAB R2023a  |                      | B   | -0.2043 (32)         | -0.1078 (32)         | 4.6e-5    | 3.4e-5    |
| MATLAB R2023a  |                      | A-B | -0.2063 (32)         | +0.1049 (31)         | 6.4e-4    | 6.3e-4    |
| Excel (COM)    | 12.937 (work 11.305) | A   | -0.2084 (32)         | -0.1063 (32)         | 1.2e-3    | 1.2e-3    |
| Excel (COM)    |                      | B   | -0.2043 (32)         | -0.1078 (32)         | 4.6e-5    | 3.4e-5    |
| Excel (COM)    |                      | A-B | -0.2063 (32)         | +0.1049 (31)         | 6.4e-4    | 6.3e-4    |

A − B against the tool's pooled differential (no time matching), max Δ INL / DNL: Python + numpy 6.2e-4 / 6.3e-4; MATLAB R2023a 6.2e-4 / 6.3e-4; Excel (COM) 6.2e-4 / 6.3e-4

page (Edge, npm run ui --area shell, exit 0):
  PASS owner's A0 + B0 dropped to logs, clock chip and summary within B-OWNER 1500 ms: 474 ms
  PASS owner: the pair accepted shows the differential: 552 ms (from the drop, the click on Accept included)
```

## Time

| | wall-clock | notes |
|---|---|---|
| Tool, page (Edge) | 0.47 s drop → summary of A and B; 0.55 s to the differential | B-OWNER 1.5 s; the worker is made inside it |
| Tool, engine (Node) | 0.42 s | both files read and every stage with the pair |
| Python + numpy | 0.76 s | interpreter start and numpy import included |
| MATLAB | 6.6 s warm (start-up 6.2 s, work 0.33 s); 15.7 s cold (first run of the day, work 0.39 s) | `matlab -batch` |
| Excel | 12.9–15.2 s (Excel start 1.6–3.5 s, work 11.3–11.7 s) | pasting 2 × 141 k rows through COM and the formulas' recalculation |

Writing the scripts is not counted: about 40 lines each in Python and MATLAB, and about 40 formula entries in Excel.

## Actions

- **Tool:** open the page, drop both files (1), click Accept on the pair suggestion (2). Nothing is typed: steps,
  levels, runs, codes, B's clock offset and the mirrored codes are found.
- **Python or MATLAB:** write the script once, choosing the header length, flags, step threshold, trim, minimum visit
  length, code gap and B's mirror; then run one command. The choices do not show in the output.
- **Excel:** paste each log into a sheet; per log, 6 helper columns filled down 141 k rows and 4 constant cells (the
  code count 64 typed), and a per-code sheet with AVERAGEIFS, INL, DNL, the LSB and max-and-locate formulas; a
  differential sheet with INDEX mirroring B. About 40 entries; `inl_excel.ps1` makes them through COM.

## Agreement and its reasons

The three scripts give the same numbers to 4 decimals (one method). All find 64 codes, the largest DNL at 31 → 32 and
the largest INL at code 32 (31 for A − B), as the tool does. Their largest per-code difference from the tool is
1.2·10⁻³ LSB (A), 4.6·10⁻⁵ LSB (B) and 6.4·10⁻⁴ LSB (A − B), under half the tool's standard uncertainty of the INL
(median 2.5·10⁻³ LSB, max 4.0·10⁻³). Scratch variants of `inl_numpy.py`, compared per code with the core, show why:

- **The visit before the first run (A, code 31):** A's first 267 readings sit at level 31's place 1.19 mV off. The
  scripts pool them; the tool leaves them out (outside every run). 267/2967 × 1.19 mV = 0.11 mV = 1.1·10⁻³ LSB, the
  whole of A's difference (INL at 31, DNL at 32); half of it carries into A − B. With only visits of 1000+ readings, the
  scripts agree with the tool within 2·10⁻⁵ LSB at every code but 24.
- **Code 24 (A):** run 2 ends inside a 579-reading visit, which both the tool and the scripts keep; a "long visits only"
  filter drops it and differs by 2.8·10⁻³ LSB there.
- **The fast trial runs:** 10-reading visits (8 after the trim) that the tool's dwell classes leave out are pooled by
  the scripts at about 0.3 % weight: at most 5·10⁻⁵ LSB (B's whole difference).
- **Transitional readings:** without the one-reading trim, B's difference rises from 4.6·10⁻⁵ to 1.1·10⁻⁴ LSB.
- **Flags:** a script that keeps the flagged readings finds 65 levels in B (the `Overrange` warm-up visits at −2.9992 and
  −3.0301 V): B's INL is off by 0.51 LSB and DNL by 0.62 LSB at code 33, and A − B cannot be formed; A is off by
  6.7·10⁻³ LSB.
- **Pooling over runs:** both pool every visit of a code weighted by readings, so pooling itself adds no difference.
- **Clock alignment for the pair:** the scripts' pooled A − B differs from the tool's time-matched one by 6.4·10⁻⁴ LSB
  and from its pooled one by 6.2·10⁻⁴ (A's code-31 visit). With long visits only, the pooled script and the matched
  tool agree within 2.8·10⁻⁵ LSB: on these logs, matching in time moves the differential by less than 3·10⁻⁵ LSB. The
  scripts need the mirror (63 − k) to be known; the tool finds it and B's clock (8 h 02 min 53.002 s ahead).

## What the tool gives that the scripts do not

- A standard uncertainty and a 95 % interval (Student t) for every level, DNL and INL, from batch means and run-to-run.
- The runs found and named (fast 10 s, full, partial), with results per run and run 2 − run 1 per code.
- A drift model between runs.
- Bit weights b0…b5 fitted to the INL with the share explained (97.1 % for A).
- B's clock offset from coinciding edges with its rate, and the differential matched in time with its common mode.
- Best-fit and ideal lines, offset and gain errors, % of full scale.
- Noise per visit: σ, autocorrelation, batch-means ratio and the Allan deviation.
- Flags, transitional readings, settling and short visits handled by rules shown on the page, each with undo.
- Charts, CSV/TSV, PNG/SVG/PDF exports, a one-page report and session files.

## Left out

- BL412: the bench on the owner-like synth pair when the owner's logs are absent, and a median of several page drops.

## Safety

`inl_excel.ps1` uses its own hidden Excel and an unsaved new workbook; `bench.mjs` stops only `EXCEL.EXE` or
`MATLAB.exe` processes that are new after a run. None was running before or left after.
