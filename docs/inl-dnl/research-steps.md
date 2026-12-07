# INL & DNL analyser: research, part 2: steps, settling, levels, runs and codes

Part of [research.md](research.md) (step L0, 2026-12-07). Numbers marked **Measured** come from the owner's logs
([test-files.md](test-files.md)).

## 1. What the detector faces

- **Steps are large against the noise, by design.** A DAC linearity test steps by one code (or a few); a level is held
  long enough to average. In the owner's logs the smallest step is 76 mV and the largest noise σ 0.5 mV: a ratio of
  150 (Measured). A 16-bit DAC on a 10 V span has a 153 µV LSB; a 6½-digit DMM on the 10 V range resolves about 1 µV
  with σ of a few µV: still ≥ 20. The hard cases are fast logs of high-resolution DACs where σ approaches the LSB.
- **The noise is not stationary.** σ grows from 1 µV at 0 V to 490 µV at 6 V (80 ppm × |V|, Measured): a single
  global noise scale is wrong by 500× at one end of the staircase.
- **Drift and 1/f noise inside a visit** (22–36 µV over a 1350 s visit, Measured) are 20–40× the 1 µV σ near 0 V.
- **Transitional readings** at about 10 % of the edges (one reading spans the edge, Measured) and rare heavy-tailed
  readings (20 beyond 5 σ in 139 k, Measured).
- **Visits of very different length in one log**: 10-reading visits of a fast run and 1350-reading visits (Measured).
- **Sizes:** 1.4·10⁵ readings (the owner's), up to 10⁷ (B-10M: 100 S/s for 28 h).

## 2. Methods compared

| Method | Cost | Drift and 1/f | Non-stationary σ | Settling, transitional readings | Outliers | Parameters |
|---|---|---|---|---|---|---|
| **D7: robust edge detector** (median of w before vs after, robust local σ, threshold k·σ and a minimum step, non-maximum suppression, minimum dwell) | O(n·w) one pass; w ≤ 9: about 0.1 s per 10⁶ samples (General knowledge; the unoptimised scratch version did 1.4·10⁵ in well under 0.25 s with parsing, Measured) | Immune: a slow drift never makes a w-sample median jump by the minimum step | Handled with a local σ (per provisional visit) | Medians skip a single transitional reading; settling is found after detection | Medians ignore isolated outliers | k, w, minimum step, minimum dwell: all automatic (§3) |
| **PELT** with a normal mean-change cost (Killick et al. 2012, S9) | Exact optimum of Σ segment costs + β per change; expected O(n) when the number of changes grows linearly with n, O(n²) worst case (S9: "linear in the number of observations" under "mild conditions"; optimal partitioning is O(n²)) | Cost assumes a constant mean per segment: drift of 20σ inside a visit near 0 V is "explained" by extra changepoints, so it over-segments unless β is raised (and then it misses real steps of noisy levels) | Needs σ known per segment, or a mean-and-variance cost (more parameters, worse at drift) | Each transitional reading tends to become its own short segment | The L2 cost is not robust; one 7σ reading can cost more than a changepoint | Penalty β (S9: BIC/SIC β = p·log n) and σ |
| **Binary segmentation** (Scott and Knott 1974; S9 §2.1) | O(n log n) (S9) | Same weakness as PELT (same cost); greedy, so a drifting visit is split where the drift is steepest | Same | Same | Same | Penalty or number of changes |
| **CUSUM** (Page 1954; General knowledge) | O(n), sequential | Drift accumulates in the cumulative sum and triggers false alarms unless the reference is re-estimated | Threshold per σ | Detects a step a few samples late; then needs a separate backtrack to the change | Sensitive | Reference drift k and threshold h per noise level |

**Recommendation for D7: keep the robust edge detector**, with the changes below, as the default. Its weaknesses
(small steps near the noise) are covered by a **schedule fit** and a **confirmation test**, not by a changepoint
optimiser. PELT with an L2 cost goes into the backlog as an expert option for logs whose steps are within a few σ
(it would run on the candidate segments only, so its cost stays small).

## 3. The detector, with automatic parameters (for L2)

1. **Noise scale per block.** σ_d = 1.4826 · MAD(Δx) / √2 over blocks of 1024 readings (MAD by quickselect; O(n)).
   Each sample's scale is its block's σ_d, raised to the median of its neighbours' when a block holds an edge (the MAD
   of differences is barely moved by one edge in 1024). Measured σ_d over A0 as a whole: 130 µV; per level 1–490 µV.
2. **Window w.** Start with w = 5. After the first pass, w = clamp(⌊d_min/3⌋, 2, 32) with d_min the 5th percentile of
   the visit lengths, and rerun if w changed. The owner's 10-reading visits give w = 3; the 1350-reading visits allow
   up to 32 (w = 5 is enough: the score's noise is ≈ 1.25·σ·√(2/w)).
3. **Score.** s[i] = median(x[i … i+w−1]) − median(x[i−w … i−1]). Medians of a few samples: a sorting network for
   w ≤ 9, a two-heap running median above.
4. **Candidates.** |s[i]| > max(k·σ_d·√(2/w)·1.25, Δ_min) with **k = 8** (fixed; about 10⁻¹⁵ false alarms per sample
   for Gaussian noise; heavy tails are handled by step 6) and the **minimum step Δ_min** = 0.2 × the median of the
   |steps| of the candidates found with Δ_min = 0, but at least 10 σ_d of the quieter side. Measured: the 76 mV
   mid-scale step is 0.79 × the median step; Δ_min ≈ 19 mV catches it with margin.
5. **Non-maximum suppression** within ±w, then the **edge position** = the sample with the largest |x[i] − x[i−1]|
   within ±w of the peak (the first reading of the new level).
6. **Confirmation.** For each edge, the robust means (§5) of the segments on both sides must differ by more than
   max(Δ_min, 6·sqrt(SE₁² + SE₂²)); otherwise the two segments merge. This removes edges from spikes and from bursts.
7. **Minimum dwell.** A segment shorter than d_min_abs = max(2, w) readings is a **transitional segment**: kept, shown,
   not a visit. Measured: the owner's mixed 18–39-reading stretches between runs are found as short visits whose spread
   is too large (§5's quality flags mark them, §6 leaves them unmatched), not as transitional segments.
8. **Flags as hints** (owner, 2026-12-07: `Overrange` marks readings taken while the signal changed too fast). A
   flagged reading within ±w of a candidate is marked transitional and trimmed with the edge; a run of flagged readings
   never forms a settled part; a flag alone never creates an edge. Measured: inside the long runs each log has one
   flagged reading, at an edge, so flags confirm an edge where they appear but cannot find the other 99 %.
9. **Gaps and boundaries.** A time gap over 5 × the median interval, a part (file) boundary, and a flagged stretch
   longer than d_min always end a segment.
10. **Schedule fit (new).** When ≥ 80 % of the visits have the same length within ±1 reading (the owner's: 1349–1350),
   fit period P and phase φ to the edge times by a robust line through (edge number, time). Show it ("steps every
   1350 s"), mark edges that are off the schedule (extra, missing, early), and offer "place edges on the schedule"
   for a log whose small steps were not detected. A visible choice, never forced (CLAUDE.md).

All of it is one pass plus one pass per rerun; each pass is sliced for the worker (L5).

## 4. Settling (for L2)

The owner's DMM readings (1 s, Slow) settle within the first reading; a fast log (100 S/s) will show an exponential.
One rule covers both:

1. Align every confirmed edge at reading 0; for each offset j = 0 … J (J = min(200, half the median dwell)) compute
   z_j = (x[s+j] − μ_visit)/σ_visit for every long visit (μ, σ from the visit's second half).
2. **Suggested lead trim** = the first j from which, for at least 3 consecutive offsets, the fraction of |z_j| > 3 is
   ≤ 1 % (Gaussian: 0.27 %) and the median of z_j·sign(step) is within ±0.25. Measured: j = 1 for both logs (8–10 %
   at j = 0, 0–1 % from j = 1).
3. **Suggested trail trim** the same rule backwards from the next edge. Measured: 1 reading.
4. For fast logs, also fit (x − μ)/step = A·e^{−j/τ} to the median aligned response; show τ and the settling time
   τ·ln(step/tolerance) for the tolerance typed (default 0.1 LSB). The suggestion is max(rule 2, the fitted time).
5. The settling view (L7) draws the aligned, normalised edges (median and 10–90 % band) with the chosen trim.

## 5. Per-visit statistics (for L2)

For the settled readings of a visit (after lead and trail trim, flagged readings left out by D11):

- **Robust mean:** iterate twice: median and σ_r = 1.4826·MAD, drop readings beyond 5 σ_r from the median, then the
  mean of the rest. Measured: 5 σ drops about 20 readings per 139 k; 4 σ would drop 150.
- **σ** of the kept readings; **slope** by least squares over time (drift inside the visit, µV/s); **σ about the
  slope**.
- **Standard error:** batch means with b = ⌈√n⌉ (research-methods.md §4); **n_eff** = σ²/SE²; also the lag-1 ρ and
  the integrated τ for the table.
- **Quality flags** (shown as chips, never silent): slope × duration > 3 SE (drifting visit); σ more than 3× the
  σ model of its neighbours (noisy visit); more than 1 % of readings beyond 5 σ_r; the visit holds a flagged reading.

## 6. Levels: clustering visit means (for L3)

1. Sort the robust means of the **long** visits (length ≥ ½ × the median dwell of the log's main runs); short visits are
   matched afterwards to the nearest level when within half the smallest gap, else listed as unmatched.
   (Measured: clustering all visits together made 66 levels out of 64, because of mixed 29- and 39-reading stretches.)
2. Gaps g between neighbours; the threshold is the **natural break**: the largest ratio g_(i+1)/g_(i) in the sorted
   gaps. Measured: within-level gaps ≤ 0.92 / 1.35 mV, between-level gaps ≥ 74.9 / 76.1 mV, a ratio of 56–81. When
   the best ratio is under 5 the clustering is **ambiguous** and step 3 decides.
3. **Sequence assignment** (the fallback, and a check): inside a run, consecutive visits are consecutive codes, so a
   run's visits are aligned to the longest run by position (offset found by least squares over the visit means).
   This survives drift of half a step between runs, which value clustering does not.
4. The tool shows the clustering (levels against value, gaps marked) and lets the visitor move the threshold.

## 7. Runs (for L3)

A **run** is a maximal sequence of visits whose level number changes by the same sign and size each time (±1 level,
or the run's common step for coarse stepping). It ends at a reversal, a jump of more than one step (the reset), a time
gap, or a change of dwell class. Each run gets: direction (rising or falling in level, and so in code), first and last
level, **full** when it covers every level, **partial** otherwise (and why: log starts or ends inside it), the median
dwell, start and end time.

**Dwell classes.** Runs are grouped by median dwell (a factor of 3 apart is a different class). Measured: both logs
have a 10 s class (a partial fast run at the start) and a 1350 s class. Default: the class with the most readings is
used for the result; the other classes are shown, with a visible switch to include them (a default, not a mode).
**Unassigned visits** (the lone 267-reading visit of A, all-flagged visits, mixed stretches) are listed with the
reason.

**Non-monotonic DACs.** With value clustering, a non-monotonic code is still its own level; its place in the run then
disagrees with its place in value order, which the tool reports (D6) and which run-position assignment (§6.3)
resolves. Two codes whose outputs coincide (DNL = −1) collapse into one level by value: the run position shows that a
level is missing from the sequence and the tool reports "two codes at one level" at that place.


## 8. Codes (for L3 and L7)

The owner has no code log (Q2, 2026-12-07), so **level order is the main path**: levels in value order, checked
against run position (a disagreement is reported as non-monotonic, D6), then the first code, the code step and the
direction applied. Run position takes over only where value clustering is ambiguous (§6). Reading a time → code file
stays as a later, lower-priority feature (L12). Measured: both logs give 64 levels in value order that agree with run
order (A falling, B rising in voltage).

## 9. Differential pairs and meter clocks (for L3, owner's answers of 2026-12-07)

**Clock offset between logs.** Two meters log one staircase on their own clocks (B's runs 8 h 02 min 53 s ahead of
A's, Measured). Method, O(E_A·E_B) on edge lists of a few hundred to a few thousand edges:

1. Vote: for every pair of edges (one per log) add one vote to the bin ⌊(t_B − t_A)/Δ⌋ with Δ = the larger reading
   interval. The peak bin is the offset if it holds at least 50 % of the smaller edge count and twice the votes of the
   next bin (Measured: 120 votes against 94; more decisive when the vote also requires the step signs to agree or
   oppose consistently, which a pair's mirror steps do).
2. Refine: match each edge to the nearest edge of the other log within 5 intervals and fit t_B = a + b·t_A by least
   squares over all matched pairs. Keep the rate b only when it is significant (|b − 1| > 3 standard errors) and
   moves the alignment by more than half a reading over the log; else the offset alone (the median of the matched
   differences). Show the residual in readings (rms and max); a residual above 1 reading rms is a warning (the logs
   may not be the same staircase, or a meter skipped readings). Measured: 145 matches, a = 28 973.08 s, b − 1 =
   +1.8 ± 0.7 ppm, residuals 0.37 readings rms (0.91 max), offset only 0.38: offset only is kept.
   **Fallback:** when edges cannot be matched (too few, no peak in the vote), use the header clocks (the logs' own
   `timeOrigin`) with an offset the visitor types; the chip says "header clocks, typed offset".
3. Show it as a chip on the log ("B's clock is 8 h 02 min 53 s ahead of A's", with the rate when kept and the
   residual in readings),
   typed or dragged to change, undoable, with "no offset" as the way back (no forced modes). The offset is a property
   of the log (all its parts) and moves only its times for display and pairing, never its readings.

A start delay between the meters needs nothing extra: it only changes which readings overlap. Measured: B started
973 readings after A, which explains the 8 h 19 min 06 s between the header start times (test-files.md).

Cross-correlating step patterns (the sign sequence of the steps) gives the same answer when the edges are regular,
but the vote is simpler, needs no resampling and works for logs with different intervals.

**Pairing P and N.** Two logs are suggested as a pair when, after the clock offset, their edges coincide (≥ 80 % of
the smaller edge count) and their level numbers mirror (k ↔ N − 1 − k) or follow each other; the visitor marks P and N
(default: the first log in name order is P) or swaps them. Each paired visit is the overlap of a P visit and an N
visit in time, after both sides' trims.

**Matched in time against pooled separately; which is right.** For a differential DAC the output is
V_d(t) = V_P(t) − V_N(t) at one instant. *Matched* computes, for each paired visit, the mean of the paired readings'
differences (and sums for the common mode), then pools those per code. *Pooled separately* pools each side's levels
on their own and subtracts. **Matched is right and is the default**, because:

1. It measures the quantity defined: P and N at the same time. Drift and noise common to both sides (reference,
   temperature, supply, the common mode) cancel reading by reading; Measured: the paired readings correlate with
   r = 0.67, so σ(P − N) = 0.75 × √(σ_P² + σ_N²), and pooling apart would overstate the differential's standard
   error by 1.33×.
2. Its uncertainty comes from the paired differences themselves (batch means over the pair), so the P–N correlation
   is included without a model.
3. It never mixes times: when one log has visits the other lacks (A's warm-up, a third file, a meter that stopped),
   pooling apart subtracts levels taken at different times and lets drift into the differential.

*Pooled separately* is right only when P and N were logged at different times (one meter moved from P to N), where no
pairing exists; the tool falls back to it with a note. On the owner's logs both give the same differential levels
within 0.3 µV (Measured), because every visit has its partner.

**Results for a pair.** INL and DNL of P, of N, of the differential (the default result) with its LSB about twice the
single-ended step (192.37 mV Measured), and the common mode (P + N)/2 against code (−3.0299 V, a 1.1 mV range
Measured), each with the same pooling, runs and uncertainty rules as a single log.
