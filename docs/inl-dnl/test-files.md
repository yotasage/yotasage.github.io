# INL & DNL analyser: test files

## The owner's logs (read where they are, never copied into the repo)

`E:\OneDrive - NTNU\MEAS\A0.CSV` and `E:\OneDrive - NTNU\MEAS\B0.CSV` (owner, 2026-12-07). `A1`, `B1`, … may come later
in the same folder as continuations: read them by exact name (`A1.CSV`, `A2.CSV`, …, stopping at the first missing
number), never by listing the folder (OneDrive, CLAUDE.md).

Everything below is **Measured** on 2026-12-07 (step L0) with a scratch Node script outside the repo that read the two
files by exact path. Clock times are the logs' own (header date + `hh:mm:ss`, the instrument's local time). Levels
are numbered **0…63 from the most negative voltage** (level 0 ≈ −6.06 V, level 63 ≈ 0 V), the script's own numbering.
**Owner (2026-12-07):** A and B are the positive (P) and negative (N) outputs of one differential DAC; there is no
code log; the meter is on auto range and `Overrange` marks readings taken while the signal changed too fast. B's
meter clock runs 8 h 02 min 53 s ahead of A's (see "The pair" below): times of B below are B's own clock unless
marked "A clock".

**Later logs (2026-12-11):** `A1.CSV` (8 300 038 B) and `B1.CSV` (8 296 197 B) appeared in the same folder on 2026-12-11, read by exact name only and not yet described here. The harness does not read them, and every figure below and every owner-log check is for `A0.CSV` and `B0.CSV` alone (since BL511 the harness reads only the files it is given, A0.CSV and B0.CSV by default; before, they were joined and 30 checks failed).

### Format

- 21 header lines: `"Rohde&Schwarz HMC8012 -Log-File"`, `"Date:"; 2026-12-05`, start and stop time, `#ADC Rate;Slow`,
  `#Input Imp.;10M`, `#Mode;Unlimited`, `#Logging Interval[s];1.000`, `"Actual Count:";141046`, then the column line
  `"DCV[V];Flag;Timestamp";`. Rows: `-3.066519;;14:59:32:997` (value; flag; `hh:mm:ss:mmm`). A flag is written with a
  trailing space (`Overrange `). Values have six decimals (1 µV).
- Read by `lib/waveforms/hmcLog.ts` (D3): X in seconds after the first row, a day added at every step back of more
  than 12 h (both midnights), `timeOrigin` from the header date, each flag text as its own digital channel.

### Per file

| | A0.CSV | B0.CSV |
|---|---|---|
| Size, readings | 3 392 533 B, 141 046 | 3 361 187 B, 140 074 |
| First and last reading | 2026-12-05 14:59:32 → 2026-12-07 06:10:17 | 2026-12-05 23:18:38 → 2026-12-07 14:13:11 |
| Interval | 999–1000 ms, no gap over 1.5 s | same |
| Flags | `Overrange` 704 (one block, readings #306–#1009, 15:04:38–15:16:21: a whole 694-reading visit at −2.9946 V and 10 readings at −3.0135 V, values plausible); `Clipped` 2: #291 at 15:04:23 (−0.4844 V inside a mixed 39-reading stretch) and #68927 at 2026-12-06 10:08:19 (the first reading of a visit, 0.6 mV from its level) | `Overrange` 38 (readings #0–#37, 23:18:38–23:19:15, the first two short visits); `Clipped` 1: #86852 at 2026-12-06 23:26:10, the first reading after the reset from 0 V to −6.06 V (value −4.9965 V, a reading taken during the edge) |
| Edges found (median-window detector, 10 mV floor) | 147 (L2's detector: 150, see "Steps (L2)") | 145 (L2: 149) |
| Levels | **64** (not 63): gaps between levels ≥ 74.9 mV; spread inside a level ≤ 0.92 mV | **64**: gaps ≥ 76.1 mV; spread ≤ 1.35 mV |
| Direction | falling: level 63 (0 V) → level 0 (−6.06 V), then a reset to 0 V | rising: level 0 (−6.06 V) → level 63 (0 V), then a reset to −6.06 V |
| Dwell | 1349–1350 readings (1350 s); a full run is 64 × 1350 s = 24 h 00 min | same |

### Runs and the start of each log

| Log | What | From → to | Levels | Visits × readings |
|---|---|---|---|---|
| A | one visit before anything else | 12-05 14:59:32 → 15:03:58 | at −3.0666 V (level 31's place, +1.19 mV from its pooled value) | 1 × 267 |
| A | warm-up: mixed stretch, an all-`Overrange` visit at −2.9946 V, short mixed visits | 15:03:59 → 15:16:50 | — | 39, 694, 10, 29 readings |
| A | **fast run** (10 s dwell, partial) | 15:16:51 → 15:23:10 | 62 → 25 | 38 × 10 (then an 18-reading stretch) |
| A | **run 1, full** | 12-05 15:23:29 → 12-06 15:23:15 | 63 → 0 (−0.000004 → −6.0591 V) | 64 × 1349–1350 |
| A | **run 2, partial** (log ends inside a visit) | 12-06 15:23:16 → 12-07 06:10:17 | 63 → 24 (0 → −3.7474 V) | 39 × 1350 + 1 × 579 |
| B | warm-up: two `Overrange` visits (−2.9992 V, −3.0301 V), a mixed 29-reading stretch | 12-05 23:18:38 → 23:19:43 | — | 27, 10, 29 readings |
| B | **fast run** (10 s dwell, partial) | 23:19:44 → 23:26:03 | 1 → 38 (−5.9615 → −2.4111 V) | 38 × 10 (then an 18-reading stretch) |
| B | **run 1, full** | 12-05 23:26:22 → 12-06 23:26:09 | 0 → 63 (−6.0592 → +0.0001 V) | 64 × 1349–1350 |
| B | **run 2, partial** (log ends inside a visit) | 12-06 23:26:10 → 12-07 14:13:11 | 0 → 39 (−6.0605 → −2.3133 V) | 39 × 1350 + 1 × 579 |

So each log has 1 full and 1 partial long run (104 long visits; A also the lone 267-reading visit), and a fast
partial run with 10-reading visits at the start. The two logs overlap in time from 12-05 23:18 to 12-07 06:10.

### Settling and edge readings

- The first reading after an edge is already settled in the median: (reading − settled)/step = −7.5·10⁻⁵ (about
  −7 µV of a 97 mV step); readings 1…40 after the edge stay within ±0.03 % of the step, and the median deviation at 5,
  10, 20, 50, 100, 400, 1000 readings is within ±12 µV (no visible tail).
- A 5-reading median comes within 1 mV of the settled level at once (0 readings) for every visit; within 0.1 mV after
  a median of 0, p90 5 (A) / 10 (B), max 17 / 33 readings, and within 1 σ after a median 0, max 5 / 7. These counts are
  set by the noise (σ up to 0.5 mV), not by settling.
- **Transitional readings:** the first reading after an edge is more than 3 σ from its level in 8 of 105 (A) and 10
  of 104 (B) visits (one was flagged `Clipped`); the last reading before an edge in 10 of 105 / 10 of 104. Readings 1–3
  after an edge: 0 of 105 (A), 1 of 104 (B). So the 1 s reading that spans the edge is the only one affected: the
  automatic rule should trim **1 reading at the start and 1 at the end** of each visit.

### Noise and per-visit statistics (long visits, after the trim)

| | A0 | B0 |
|---|---|---|
| σ per visit | 1.0–1.1 µV at 0 V, rising to 485–497 µV at −6.06 V | 0.6 µV at 0 V, up to about 490 µV |
| σ model (least squares over visits) | 80.4 ppm × \|V\| − 4.1 µV | 79.6 ppm × \|V\| − 4.3 µV |
| lag-1 autocorrelation (detrended), median | 0.024 | 0.017 |
| integrated autocorrelation time τ, median / max | 1.30 / 8.0 | 1.23 / 28.7 |
| batch means: sd(block means) ÷ (σ/√b) for b = 10, 30, 100 (median) | 1.16, 1.26, 1.52 | 1.15, 1.25, 1.49 |
| standard error of one visit's mean: σ/√n, with τ | 5.3 µV, 5.9 µV (6·10⁻⁵ LSB) | 7.5 µV, 8.9 µV (9·10⁻⁵ LSB) |
| slope inside a visit, median \|.\| (max) | 0.017 µV/s (0.19), 22 µV over a visit | 0.027 µV/s (0.15), 36 µV over a visit |
| settled readings beyond 4 σ / 5 σ (Gaussian expects ≈ 9 / 0.08) | 150 / 20 of 139 141, max 6.0 σ | 136 / 22 of 138 882, max 7.3 σ |

The noise is proportional to the output (about 80 ppm of |V|), so it comes from the DAC or its reference, not from
the meter (1 µV floor). The batch-means ratio still rises at 100 readings: there is low-frequency (1/f-like) noise, so
σ/√n_eff from the lag-1 autocorrelation understates a visit's standard error by up to about 1.5×.

### Levels, DNL and INL (pooled over the long visits, weighted by readings)

| | A0 | B0 |
|---|---|---|
| Level 0 and level 63 | −6.059106 V, −0.000004 V | −6.059867 V, +0.000073 V |
| End-point LSB; best-fit LSB | 96.1762 mV; 95.9804 mV | 96.1895 mV; 95.9993 mV |
| Smallest step | 76.14 mV, levels 31→32 (−3.0678 → −2.9917 V) | 76.54 mV, levels 31→32 (−3.0687 → −2.9922 V) |
| Next smallest | 88.97 mV (47→48), 89.07 mV (15→16) | 89.38 mV (15→16), 89.39 mV (47→48) |
| Largest steps | 97.78–97.83 mV (0→1, 4→5, 30→31) | 97.77–97.78 mV (32→33, 0→1, 2→3) |
| Max \|DNL\| (end-point) | −0.208 LSB at 31→32 | −0.204 LSB at 31→32 |
| DNL pattern | +0.016 at every odd step, +0.008 at steps ≡ 2 (mod 4), −0.020 at ≡ 4 (mod 8), −0.028…−0.031 at ≡ 8 (mod 16), −0.074/−0.075 at 16 and 48, −0.208 at 32 | the same within 0.005 LSB |
| Max \|INL\| end-point; best fit | −0.106 LSB at level 32 (+0.102 at 31); 0.105 LSB at 32 | −0.108 at 32 (+0.097 at 31); 0.105 at 32 |
| 6-bit binary weights fitted to the INL (bits of the level number) | bit errors b0…b5 = +0.016, +0.024, +0.020, +0.030, +0.013, −0.105 LSB; residual rms 1.7·10⁻³ LSB (max 3.5·10⁻³) against an INL rms of 0.058 | +0.016, +0.022, +0.018, +0.031, +0.015, −0.103; residual rms 2.3·10⁻³ (max 3.5·10⁻³) against 0.057 |

64 levels, a mid-scale step 0.2 LSB short and quarter-scale steps 0.07 LSB short, and a superposition fit that
explains 97 % of the INL point to a **6-bit binary-weighted** DAC (or six binary-weighted bits of a larger one). If the
full scale is 6.25 V the ideal LSB is 97.656 mV and the gain error is about −1.5 % (an assumption: the full scale is not known).

### Drift between runs (run 2 − run 1, same level, 24.00 h apart)

| | A0 (40 levels in both runs: 24–63) | B0 (40 levels: 0–39) |
|---|---|---|
| Levels 32–63 (−2.99 … 0 V) | −27 … +98 µV, median +29 µV | levels 32–39: −13 … +90 µV, median +58 µV |
| Levels 0–31 (−6.06 … −3.07 V) | levels 24–31: −750 … −891 µV, median −833 µV | −779 … −1349 µV, median −905 µV, growing towards −6.06 V |
| Largest \|difference\| | 0.891 mV = 0.0093 LSB (level 24) | 1.349 mV = 0.0140 LSB (level 1) |

The lower half (levels 0–31, where bit 5 of the level number is 0) moved by about −0.85 mV against the upper half in
both logs: a change of the top bit's weight (plus a gain term in B), not an offset or gain change of the whole
transfer. The fast run and A's first visit (12-05 afternoon) sit +0.8 … +1.4 mV above the pooled levels in the lower
half, so this half kept moving in the same direction from the start. These differences are 5× (upper half) to 150×
(lower half) a single visit's standard error: **run-to-run change, not noise, sets the uncertainty** of a pooled level.

### The pair: A = P, B = N of one differential DAC

**Clock offset (Measured by matching edges).** The time differences between every A edge and every B edge, counted
in 1 s bins, have one clear peak: 120 votes at **B clock − A clock = 28 973 s = 8 h 02 min 53 s** (next best 94). With
that offset, 145 of 145 B edges and 145 of 147 A edges coincide within 5 s; the 2 unmatched A edges (15:03:59 and
15:04:38) are in A's warm-up before B's first reading. The matched edges differ by 28 973.000 … 28 974.002 s, median
28 973.002 s.

**Offset and rate from the data (fit t_B = a + b·t_A over all 145 edge pairs, 38.7 h apart):** a = 28 973.08 s,
b − 1 = **+1.8 ± 0.7 ppm**; residuals 0.37 readings rms, 0.91 readings at most. The offset-only fit leaves 0.38
readings rms: the rate changes the alignment by 0.25 s over the whole log, a quarter of a reading, so **no rate
difference that matters is visible**; the edges, quantised to 1 s readings, cannot resolve it better. The reading
numbers agree too: at every matched edge A's reading index minus B's is 973 (972 at a few edges late in the log).
Both meters stamp exactly 1000 ms per reading on average (intervals 999–1000 ms, no gaps), so **no readings are
missed** in either log.

**The puzzle (header starts 8 h 19 min 06 s apart, edges 8 h 02 min 53 s apart, B has 972 fewer readings):** the
difference, 8 h 19 min 06 s − 8 h 02 min 53 s = 973 s, is exactly the 973 readings A logged before B's first reading.
So the data supports **a start delay**: B's logging started 16 min 13 s after A's (on A's clock B's first reading is
2026-12-05 15:15:45, A's first 14:59:32), and both stopped together (B's last 06:10:18 on A's clock, A's last
06:10:17; B has one reading after A's last, so 973 − 1 = 972 fewer). Not a rate difference (≤ 2 ppm), not missed
readings. From 15:15:45 to the end the two meters did log at the same time, as the owner says, with clocks 8 h 02 min
53 s apart. The owner's first look (8 h 02 min 53 s from the first edges, 8 h 02 min 54 s from the stop times) is
confirmed. Both fast runs start at 15:16:51 on A's clock. 140 073 readings pair up within
±500 ms (median skew 0 ms).

**Levels pair as k ↔ 63 − k**: whenever A is at level k (counted from the most negative), B is at level 63 − k, for
all 103 paired long visits.

| | Measured |
|---|---|
| Common mode (A + B)/2 per paired visit | −3.0299 V median, −3.03044 … −3.02934 V (1.1 mV range); against the A level it is +0.5 mV at levels 0–13, about +0.2 mV at 16–24, −0.1 mV at 25–44, 0 … +0.2 mV at 45–63 (from −3.03 V) |
| Noise correlation of paired readings, A against B | r = 0.67 median (0.65–0.78 away from 0 V; about 0 where A sits at 0 V); lag-1 cross-correlation 0.02 |
| Noise of the difference and of the common mode | σ(A − B) = 0.75 × √(σ_A² + σ_B²); σ((A + B)/2) = 1.20 × ½√(σ_A² + σ_B²): the shared noise is common mode and cancels in the difference |
| Differential (A − B) levels | 64, from −6.05918 V to +6.05986 V; end-point LSB **192.3658 mV** (2 × 96.18) |
| Differential DNL | max \|DNL\| −0.206 LSB at step 31→32 (mid-scale); −0.072/−0.073 at quarter scale; the single-ended pattern |
| Differential INL (end-point) | max \|INL\| 0.104 LSB at code 31, −0.101 at 32 |
| Matched in time against pooled separately | the differential levels agree within 0.3 µV and the INL within 2·10⁻⁶ LSB, because both logs cover the same visits; they differ in the uncertainty (r = 0.67 is lost when the sides are pooled apart) and whenever one log has visits the other lacks |
| Run 2 − run 1, same code, matched in time (39 codes) | differential: −0.84 … −0.97 mV for A levels 24–31, +0.80 … +1.36 mV for A levels 32–63; common mode −0.43 mV median (−0.67 … −0.33 mV); A alone +17 µV median, B alone −0.88 mV median |

So between the runs the side that was below the common mode moved by about −0.85 mV (A for A levels 24–31, B for
A levels 32–63) and the other side stayed within 0.1 mV.

**As the engine finds it (L3b, `check-pairs.mjs`):** B 28 973.002 s ahead (offset only: +1.96 ± 0.73 ppm moves 0.27 readings), residual 0.45 readings rms, 147 edges matched, k ↔ 63 − k in all 142 paired visits (104 long), 139 203 readings paired with a median skew of 1 ms, common mode −3.02990 V median (−3.03044 … −3.02934 V), r 0.69, differential end-point LSB 192.3657 mV matched and pooled separately; the two differ by at most 6.45 µV per code (0.75 × the pooled SE), more than the 0.3 µV above because the engine trims and clips each visit its own way ([notes-L3b.md](notes-L3b.md)).

**Flags against edges (Measured).** Of A's 706 flagged readings, 674 are more than 10 readings from any edge (the
704-reading `Overrange` block of the warm-up, where the readings were steady near −2.99 … −3.01 V) and 7 are within one
reading of an edge; B: 17 of 39 far from edges (its first visit), 6 within one reading. Inside the long runs each log
has a single flagged reading, at an edge (`Clipped`). So a flag is a reliable sign of a transitional reading where it
appears, but almost all edges carry none.

### Steps (L2)

Measured on 2026-12-07 with `lib/inl/steps.ts` (`npm run check` in `scripts/harness/inl/`), every setting automatic:

| | A0, every reading | A0, flagged left out | B0, every reading | B0, flagged left out |
|---|---|---|---|---|
| w, Δ_min | 3, 19.4 mV | 3, 19.4 mV | 3, 19.5 mV | 3, 19.5 mV |
| Edges | 150 | 149 | 149 | 147 |
| Long visits | 104 × 1349–1350 readings | same | 104 × 1349–1350 | same |
| Schedule | steps every 1349.81 s (the meter's 1 s is 999.86 ms), 104 edges on it, none off or missing | same | same | same |
| Trims (z rule) | 1 at the start, 1 at the end; no exponential (settled within the first reading) | same | same | same |
| σ of the long visits | 1.0–500 µV | same | 0.6–520 µV | same |
| Time (Node 26) | 25–35 ms per log | | | |

**Correction of the edge counts above (147 and 145).** The L0 scratch detector counted three stretches as one segment
each; the readings show they are not:

- A's "29-reading mixed stretch" (15:16:22–15:16:50) is a ramp of 2-reading steps from 0 V down to −0.87 V (too
  short for w = 3: found as three short visits of 6, 3 and 10 readings, whose σ of about 0.1 V marks them noisy) and
  10 readings at 0 V, the fast run's first code (63). B's (23:19:15–23:19:43) is likewise a flagged reading at −4.9965 V, one at
  −6.059 V, a 2-reading ramp up to −5.19 V (again visits of 6, 3 and 10 readings) and 10 readings at −6.059 V
  (code 0) before the fast run's code 1.
- The "18-reading stretch" after each fast run is two codes: 10 readings at the next code and 8 at the one after,
  where the run was stopped.
- A's all-`Overrange` 694-reading visit at −2.9946 V and the 10 `Overrange` readings at −3.0135 V that follow differ
  by 18.9 mV, just under Δ_min = 0.2 × the median step = 19.4 mV (D7), so the detector joins them into one visit of
  704 readings. With flagged readings left out (the default, D11) neither is in the selection.

So the fast runs hold 39 visits of 10 readings (A: codes 62 → 24, B: 1 → 39) plus the 8-reading one. The settling
measurement above (1 reading trimmed at each end) and the dwell and schedule agree with L0.

### Levels, runs and codes (L3a)

Measured on 2026-12-07 with `lib/inl/levels.ts` (`npm run check` in `scripts/harness/inl/`), flagged readings left out,
every setting at its default (codes 0…63 from the most negative voltage):

| | A0 | B0 |
|---|---|---|
| Levels | 64, all measured; −6.0591 V … −0.000004 V; natural break 83 at 8.3 mV over 103 long visits (64 clusters) | 64; −6.0599 V … +0.00007 V; natural break 56 at 10.1 mV |
| Fast run (class 10 s) | codes 63 → 24, falling, partial (ends by the reset to 63), 39 visits, 15:16:41 → 15:23:20 | codes 0 → 40, rising, partial (ends by the reset to 0), 39 visits, 23:19:34 → 23:26:21 |
| Run 1 (class 1350 s, dominant) | 63 → 0, full, 64 visits, 12-05 15:23:29 → 12-06 15:23:15 | 0 → 63, full, 64 visits, 12-05 23:26:22 → 12-06 23:26:09 |
| Run 2 (class 1350 s) | 63 → 24, partial (the log ends), 40 visits, → 12-07 06:10:17 | 0 → 39, partial (the log ends), 40 visits, → 12-07 14:13:11 |
| Outside the runs | 4 (the lone 267-reading visit at code 31's level, warm-up pieces), 4 noisy | 2, 3 noisy |
| Reports | value order agrees with run order; no gap, hole or shared code | same |
| Time | under 1 ms per log | |

The fast runs include the 10-reading visit at the code before the 39 listed under "Steps (L2)" (A's code 63, B's code
0). A's last fast-run visit (8 readings at code 23, where the run was stopped) is marked noisy by the steps stage, so
the run ends at 24; B's (code 40) is kept. B's fast-run code 2 is noisy too and stays a hole of the run (its place is
known from the time).

### Linearity (L4a)

As `check-linearity.mjs` finds it (long runs, the dominant class, weighted by readings, terminal line unless named;
numpy's `ref.py` agrees within 2·10⁻¹¹ relative):

| | A0 | B0 | A − B matched in time |
|---|---|---|---|
| LSB terminal; best fit | 96.1762 mV; 95.9804 mV | 96.1895 mV; 95.9993 mV | 192.3657 mV; 191.9796 mV |
| Max \|DNL\| | −0.207 ± 0.0001 LSB at 31→32 | −0.204 at 31→32 | −0.206 at 31→32 |
| Max \|INL\| terminal; best fit | −0.106 at 32 (−0.164 % FS); −0.105 at 32 | −0.108 at 32; −0.105 at 32 | +0.104 at 31; +0.103 at 31 |
| RMS DNL | 0.0333 LSB | 0.0325 LSB | 0.0329 LSB |
| Monotonic | monotonic | monotonic (inverting on A's codes) | monotonic |
| Run 2 − run 1 | 40 codes, median +16 µV, max 916 µV = 0.0095 LSB at 31 | 40 codes, median −876 µV, max 1350 µV = 0.0140 LSB at 1 | 40 codes, median +905 µV, max 1362 µV = 0.0071 LSB at 62 |

The level bars are 6–8 µV (within-visit SE): every code has one or two long visits, so none takes the between-visit SE
(D8 needs three) and the run-to-run half-difference (up to 0.46 mV on A, 0.67 mV on B) is shown beside the bar, not in
it. Pooled separately the differential agrees with the matched one within 3·10⁻⁵ LSB in INL. The common mode is
−3.02994 V median (−3.03022 … −3.02934 V) with a slope of −9.4 µV per code. If the full scale were 6.25 V with code
63 at 0 V (an assumption), A's gain error would be −93.2 mV = −0.955 LSB = −1.49 % FS, as above. L0's numbers (L0 used
its own trims) agree within 0.001 LSB; only A's max \|DNL\| reads −0.207 rather than −0.208.

### Error bars and bit weights (L4b)

As `check-linearity.mjs` finds it with D23's bars (±u, then the 95 % interval with Student t):

| | A0 | B0 | A − B matched in time |
|---|---|---|---|
| Max \|DNL\| | −0.207 ± 0.0052 LSB (95 %: ±0.066, k 12.7) at 31→32 | −0.204 ± 0.0046 (±0.058) | −0.206 ± 0.0049 (±0.062) |
| Max \|INL\| terminal | −0.106 ± 0.0027 LSB (95 %: ±0.0068) at 32 | −0.108 ± 0.0030 (±0.012) | +0.104 ± 0.0035 (±0.016) at 31 |
| Run to run per visit: levels; after each run's line; steps | 267 µV; 195 µV; 116 µV | 630 µV; 167 µV; 111 µV | 707 µV; 353 µV; 220 µV |
| Bit errors b0…b5 (terminal LSB) | +0.016, +0.023, +0.019, +0.030, +0.013, −0.105 | +0.016, +0.022, +0.018, +0.031, +0.015, −0.103 | +0.016, +0.023, +0.019, +0.030, +0.014, −0.104 |
| Residual rms; INL rms; explained | 1.67·10⁻³; 0.0578; 97.1 % | 2.29·10⁻³; 0.0569; 96.0 % | 0.88·10⁻³; 0.0573; 98.5 % |
| Run 2 − run 1, weights | bit 5 +0.958 mV, offset −0.973 mV | bit 5 +0.632 mV, offset −0.834 mV (and −0.17 mV on bit 4) | bit 5 +1.594 mV |

The weights agree with L0's fit above within 0.001 LSB. The top bit's run change is 189× (A) and 106× (B) its
within-run uncertainty: the drift between runs is the top bit's weight.

### Timing

The scratch script (plain arrays, a median of 5 per sample, not optimised) read and analysed one log in about
0.23–0.25 s in Node 26 on the workstation, so B-OWNER (1.5 s for both logs in the browser) has room.

## A3 and B3: a fast sawtooth (owner, 2026-12-14)

`A3.CSV` and `B3.CSV` in the same folder (on this laptop `C:\Users\jonathse\OneDrive - NTNU\MEAS`; read by exact name). `A1`, `A2`, `B1`, `B2` are there too
(2026-12-11, not looked at). Measured 2026-12-14 with scratch scripts and the engine:

| | A3.CSV | B3.CSV |
|---|---|---|
| Size, readings | 29 975 828 B, 1 299 900 | 29 931 288 B, 1 299 754 |
| First and last reading | 2026-12-11 16:50:50.187 → 2026-12-14 17:03:49.987 | 16:51:20.022 → 2026-12-14 17:03:50.622 |
| Interval | 200 ms exactly, no gap (header: `Logging Interval[s];0.000`) | same |
| Header | `Stop Time` 17:03:50 is on the stop day, not the header date; the reader takes times from the rows | same |
| Flags | none | none |
| Range | −0.2971 … 5.7696 V | −0.1025 … 5.9656 V |
| Shape | falling 64-code sawtooth, 1 s per code (5 readings), about 4 070 runs | rising, the same |

- About 3 edges in 4 have one reading taken while the DAC steps, anywhere between the two levels (slightly U-shaped
  over the step); the rest fall between two readings. So a code has 4 settled readings, 5 at a clean edge.
- The DAC's 1 s is about 0.9977 s on the meters' clocks; the edges wander against a strict schedule.
- The owner (2026-12-14): the DAC's P and N outputs step at exactly the same time, so A's code + B's code = 63 at
  every instant. The meters' clocks were set together at 15:19 the same day (../bench/lab-setup.md), yet that holds
  with B's row timestamps about 0.9 s after A's at the start and 0.4 s at the end (−2 ppm): the two meters' log
  timestamps differ by about 0.9 s. At the header clocks' own offset A + B = 62.
- The clock fit gives B 0.763 s ahead at the centre, −2.04 ppm (it gave 63.08 s behind, one run off, until the fix in
  notes-A3-pairs.md, "The clock of A3/B3").
- Steps stage: window 2, trims 1/0, see notes-A3-steps.md. Levels, linearity, pair and timing: notes-A3-pairs.md
  (A: LSB 96.2386 mV, max |DNL| −0.179 LSB at 31→32; differential DNL −0.177; about 90 s for the pair, BL513).

## A8 and B8 (owner, 2026-12-18)

`A8.CSV` and `B8.CSV` in `C:\Users\jonathse\Downloads\LOGS\Long\2` (this laptop only; read by exact name), with
Instrument control's polled files of the same two meters beside them (`HMC8012_029970603_5.CSV` = A,
`HMC8012_029645241_5.CSV` = B, PC-clock stamps) and its events file. Results in [notes-A8.md](notes-A8.md).

| | A8.CSV | B8.CSV |
|---|---|---|
| Size, readings | 12 316 268 B, 513 220 | 12 311 517 B, 513 228 |
| First and last reading | 2026-12-17 13:25:56.011 → 2026-12-18 17:56:39.811 | 13:26:14.118 → 2026-12-18 17:56:59.518 |
| Interval, flags | 200 ms exactly, no gap, no flag | same |
| Range | −6.0713 … 0.0001 V | −6.0715 … 0.0001 V |
| Shape | falling 64-code sawtooth, 1 s a code (5 readings), 1 609 runs | rising, the same |

- Default settings: window 2, trims 1/0, 64 levels; A LSB 96.3184 mV, max |DNL| −0.172 at 31→32; B 96.3377 mV,
  −0.169; differential 192.6563 mV, −0.170; about 23 s for the pair. numpy agrees to 2·10⁻⁴ LSB.
- Clock: B 19.04 s ahead, −1.66 ppm, and that is the truth (from the bench's PC-clock files, to 1 ms). The meters'
  logs stamp a 200 ms grid while they convert every 200.47 ms (2 342 ppm, 240 s over the log).
- The bench's files load; meter A's gives A8's results, meter B's gave a 65-code axis (a polled-stamp gap read as a
  missing code; notes-A8.md) and, since step K0 (BL575, notes-K0.md), B8's: 64 codes, 96.3377 mV, −0.1688.

## The harness and the later files

Since step S7 of the A3/B3 work (BL511, 2026-12-16) the harness reads exactly the files it is given, by exact path,
and never another file of the folder (`scripts/harness/inl/owner-files.mjs`): `--dir <folder>` (default
`E:\OneDrive - NTNU\MEAS`; the laptop has `C:\Users\jonathse\OneDrive - NTNU\MEAS`), `--a` and `--b` (default `A0.CSV`
and `B0.CSV`; `npm run a3`: `A3.CSV` and `B3.CSV`, from `--a3-dir` when given, else `--dir`). A comma-separated list
(`--a A0.CSV,A1.CSV`) joins several files into a log; the logs are named by the files' stems, and every figure the
checks hold to is that of A0.CSV and B0.CSV alone. Each run prints the files it reads at its start; `--files` prints
them and stops. `npm run ui` reads A0.CSV and B0.CSV of `--dir` only (other `--a`/`--b` are refused), `npm run bench`
one file a log. So `--dir` points at the owner's own folder, A1–A3 and B1–B3 beside them; no folder of hard links is
needed. Before, check.mjs read A0, B0, then A1, B1, … up to the first missing number.

## Generated fixtures

See [performance.md](performance.md) "Fixtures": made by `lib/inl/synth.ts` with a known INL and DNL, written by the
harness into a git-ignored folder. L0 adds to `synth-owner` what the owner's logs show: 64 codes of a 6-bit binary DAC
with the bit errors above, noise of 80 ppm × |V| + 1 µV with a 1/f part, one transitional reading at about 10 % of
the edges, a fast 10-s-dwell partial run and an all-flagged warm-up visit at the start, a weight change of the
top bit of −0.85 mV between runs, and a **pair**: P and N logs (levels k and 63 − k, common mode −3.03 V, noise
correlated with r ≈ 0.67) whose meter clocks differ by 8 h 02 min 53 s plus 2 ppm.
