# INL & DNL analyser: research

Written by step L0 on 2026-12-07. This index holds the answers in short, the sources and what each may be cited for;
the detail is in three parts:

- [research-methods.md](research-methods.md): the standards, the definitions with formulas (LSB, offset, gain, DNL,
  INL, monotonicity, missing codes), ADC histogram methods, uncertainty of stepped DMM readings, drift, bit weights.
- [research-steps.md](research-steps.md): step detection compared (D7 against PELT, binary segmentation, CUSUM), the
  detector with automatic parameters, settling, per-visit statistics, levels, runs and codes.
- [research-tools.md](research-tools.md): how other tools and scripts do it, and the features list for R8 with the
  step of each feature.

The owner's files: [test-files.md](test-files.md). What is reused from the site and the target design:
[architecture.md](architecture.md).

## Answers in short

| Question | Answer |
|---|---|
| D7 step detection | **Keep the robust edge detector** (median windows, local robust σ, k = 8, a minimum step of 0.2 × the median step, non-maximum suppression, confirmation by a segment test, transitional segments), plus a **schedule fit** for regular dwell. PELT/binary segmentation/CUSUM assume a constant mean and σ per segment: on these logs (σ from 1 to 490 µV, 22–36 µV of drift inside a visit) they over-segment or miss steps, and the detector is O(n). PELT goes to the backlog as an expert option. research-steps.md §2–3 |
| Settling | Automatic from edge-aligned z-scores: lead trim 1 reading and trail trim 1 reading on the owner's logs (the 1 s reading that spans the edge); an exponential fit for fast logs. research-steps.md §4 |
| Per-visit statistics | 5σ-clipped robust mean, σ, slope, **batch-means SE** (lag-1 n_eff understates the SE by up to 1.5× because of 1/f noise, Measured). research-methods.md §4 |
| Levels, runs, codes | Natural-break clustering of long visits' means, a run-position fallback; runs by direction with full/partial and **dwell classes** (a fast 10 s trial run starts both logs). research-steps.md §6–8 |
| D10 definitions | IEEE 1241's terms confirmed by reading it: **terminal based** (= end-point, the default) and **independently based** (= least-squares best fit); DNL = step/Q − 1; INL = (V − line)/Q; also % FS and RMS DNL. IEEE 1658 was not readable (paywalled), so the DAC wording comes from IEEE 1241 by analogy and from TI SLAA013. research-methods.md §1–2 |
| D12 charts | The tool's own chart kinds emit the plotter's **display list** (`lib/plotter/scene/list.ts`), drawn by its Canvas, SVG and PDF writers (`drawDisplayList`, `displayListSvg`, `writeDisplayListPdf`); ticks from `lib/plotter/ticks.ts` (framework-free). One small change to shared code: move `fontCss` out of `scene/figure.ts` so the writers do not pull the plotter's figure module. architecture.md §1–2 |
| Uncertainty | Between-run change dominates: 5–150 × a visit's SE on the owner's logs (Measured). Both terms are shown; a code with two visits shows the half-difference, not a ±σ. research-methods.md §4 |
| Owner's logs | 64 levels (not 63) of a 6-bit binary DAC (superposition explains 97 % of the INL); per log 1 full + 1 partial 24 h run, a fast partial run at the start; max \|DNL\| 0.21 LSB at mid-scale, max \|INL\| 0.11 LSB; the lower half moved −0.85 mV between runs. test-files.md |
| Differential pair (owner: A, B are P and N) | Pair visits by time and use **matched in time** (paired readings) as the default: it measures P(t) − N(t) as defined, cancels common drift and noise (Measured r = 0.67, σ(P − N) = 0.75 × the independent sum) and never mixes times; pooled separately only when the logs do not overlap. Differential LSB 192.37 mV, max |DNL| 0.206, max |INL| 0.104 LSB, common mode −3.0299 V. research-steps.md §9 |
| Meter clocks | Vote on edge time differences, refine with the median of matched edges and a rate: B's clock is **8 h 02 min 53 s** ahead of A's (145 of 145 B edges matched; fit t_B = a + b·t_A gives +1.8 ± 0.7 ppm, a quarter of a reading over 39 h, residual 0.37 readings rms, so offset only). The header times differ by 973 s more because B's logging started 973 readings later; no readings were missed. Header clocks with a typed offset are the fallback. research-steps.md §9, test-files.md |
| Open in Plotter | Not possible without changing the plotter (it only sends to the FFT tool) and the plotter is under feature freeze until its U6: L9 writes a CSV the plotter opens; a direct handoff is a backlog row. architecture.md §1 |

## Sources

"Read" means the text was read (fully, or the named clauses); "read (summary)" means a fetched page was read through
the web-fetch tool's summary, good enough for a workflow description but not for a quotation; "not read" sources may
not go into `references.bib` (milestones L0, L14).

| Key | Source | Read? | May be cited for |
|---|---|---|---|
| S1 | *IEEE Standard for Terminology and Test Methods for Analog-to-Digital Converters*, IEEE Std 1241-2010 (a copy at amst.ece.iastate.edu) | Read: clauses 6.3, 6.4, 7.4, 8.2, 8.4, 8.5, 8.6 | Transition levels; ramp (eq. 20) and sine (eq. 27) histograms, overdrive, monotonic/no-hysteresis assumption; independently based and terminal-based gain and offset (eq. 34, 37, 38); INL (eq. 39, 40), DNL (eq. 43), missing code DNL ≤ −0.9 (eq. 44), RMS DNL (eq. 45); monotonic and inverting (8.6) |
| S2 | *IEEE Standard for Terminology and Test Methods of Digital-to-Analog Converter Devices*, IEEE Std 1658-2011 (revised 2023) | Not read (scope page only) | Only that it exists and its scope; no definitions |
| S3 | Texas Instruments, *Understanding Data Converters*, application report SLAA013, 1995 (title checked in L14a from the PDF's own metadata at ti.com/lit/an/slaa013/slaa013.pdf; its first page shows only "Mixed-Signal Products, Application Report SLAA013") | Read: §2–3.4 | LSB = FSR/(2^n − 1); offset and gain error for ADC and DAC; DNL as step height minus 1 LSB; INL against best straight line or end points, end-point "the usual definition"; INL as the sum of DNL; nonmonotonic when DNL exceeds 1 LSB |
| S4 | J. Doernberg, H.-S. Lee, D. A. Hodges, "Full-speed testing of A/D converters", *IEEE J. Solid-State Circuits*, vol. SC-19, no. 6, pp. 820–827, Dec. 1984 (scan at hslee.mit.edu) | Read: pp. 820–823 (scan, some equations garbled) | Code density test; DNL from bin counts (eq. 2.1); cumulative histogram gives the transitions; samples needed (eq. 2.8, 268 000 for 8 bits / 0.1 LSB / 99 %; 4.2 M for 12 bits); offset from counts above and below zero |
| S5 | A. Zięba, "Effective number of observations and unbiased estimators of variance for autocorrelated data — an overview", *Metrol. Meas. Syst.* XVII(1), 3–16, 2010, doi:10.2478/v10178-010-0001-0 | Read: §1–3 | Variance of the mean of autocorrelated data (eq. 10), n_eff (eq. 12), AR(1); the sample variance biased low |
| S6 | N.-F. Zhang, "Calculation of the uncertainty of the mean of autocorrelated measurements", *Metrologia* 43(4), S276–S281, 2006 | Not read (abstract only) | Nothing until read; S5 covers the formulas |
| S7 | xDevs.com, "INL performance" guide (xdevs.com/guide/inlperf) | Read (summary) | How metrology hobbyists test DMM/calibrator linearity: stepped sweeps, dwell 2–40 s, median of readings, tandem 3458A meters, polynomial best fit, ppm of range, Python scripts |
| S8 | MathWorks, "DAC DC Measurement" block, Mixed-Signal Blockset (R2026b) | Read (summary) | MATLAB's DAC static test: settling time, hold-off, end-point and best-fit INL/DNL, offset and gain error |
| S9 | R. Killick, P. Fearnhead, I. A. Eckley, "Optimal detection of changepoints with a linear computational cost", *J. Am. Stat. Assoc.* 107(500), 1590–1598, 2012 (arXiv:1101.1438) | Read: §1–3 | PELT: pruning condition F(t) + C(y_(t+1):s) + K ≥ F(s); expected linear cost; optimal partitioning O(n²); binary segmentation O(n log n); SIC/BIC penalty p·log n |
| S10 | Analog Devices wiki, "AD5791 ACE remote control" | Read (summary) | A vendor Python script stepping a DAC and reading a 3458A to compute INL/DNL |
| S11 | S. Arar, "ADC Linearity Testing: the Sinusoidal Histogram Method", All About Circuits, 2023-10-20 | Read (summary) | Sine PDF p(V) = 1/(π√(A² − (V − B)²)); expected counts per code by arcsin; DNL = measured/expected − 1 |
| — | ADI MT-010 (W. Kester), ADI "Histogram testing determines DNL and INL errors", Maxim "INL/DNL measurements for high-speed ADCs" | Not read (analog.com refused connections on 2026-12-07) | Nothing; retry in L14 |

For `references.bib` (L14): S1, S3, S4, S5, S9 may go in as read (L14a added S1 as `IEEE1241v2010`, S2 as `IEEE1658` for its existence only, S3 as `TISLAA013`, S4 as `Doernberg1984`, S5 as `Zieba2010`; S9 is not cited, see [claims.md](claims.md)); S7, S8, S10, S11 only as web pages for what the
"May be cited for" column says, after L14 reads them directly.

## Measured facts that changed the plan

1. 64 levels, not 63; 1 full and 1 partial long run per log plus a fast 10 s partial run at the start (test-files.md).
2. The noise scales with the level (80 ppm × |V|): the detector needs a local noise scale (F4).
3. Lag-1 n_eff is not enough (1/f noise): batch means for the SE (D8 note).
4. Between-run change is 5–150 × the within-visit SE and is a bit-weight change, not offset or gain: per-run
   normalisation cannot remove it; a run-difference bit-weight fit can (F19, L12).
5. The plotter's display list and writers are reusable for this tool's figures (D12).
6. The plotter cannot receive data and is frozen: "Open in Plotter" becomes a CSV plus a backlog row (F32, L9).
7. Readers must be asked for Float64 (F2): `AUTO_F32_ROWS` switches to Float32 at 20 M rows.
8. Storage keys use the `inl.` prefix (the storage manager's convention, e.g. `plotter.`), not `ys.inl.` (D17).
9. The owner's answers (2026-12-07): A and B are one differential DAC's P and N, no code log, auto range; B's clock
   offset confirmed (D18, D19, plan.md "Owner answers").
