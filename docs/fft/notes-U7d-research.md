# U7d: a Welch tone's level and frequency (research)

BL320 (T2's spur reads −94.28 dBV · 27.33 µVpk, 0.81 dB low) and BL321 (the Fundamental row gives the bin centre,
234 567.06 Hz, and "Cycles in record (M)" says "72 059 coherent"), found at Checkpoint 2 (notes-CP2.md). No code in
this step. Labels: **V** verified (with file:line, at 929a0c37), **M** measured, **S** suspected.

## 1. The cause: one rule, both faults

- **V** D7's leakage branch, `lib/dsp/estimate.ts:109`: `byLeak = signalPower·leak ≤ 0.01·pn`, with
  `leak = 1 − sinc²δ` and `pn` the **total** noise (floor·N/2, :101). It bounds the leakage against the noise (the
  SNR's bias, notes-A2a §3: "bias ≤ 0.043 dB"), never against the tone. When the tone is under the total noise
  (T2: 30 µVpk is 4.5e-10 V² against 2e-8 V², −16.5 dB), any δ passes up to the point where 1 − sinc²δ ≤ 0.01·pn/P_s
  (here δ up to about 0.4; at −17.7 dB every δ up to 0.5). T2's δ is 0.2287 (pass 1, Kaiser β 30), so it is "coherent by
  leakage". Not Welch's own fault: one DFT of the same tone does the same (§1's table, last rows).
- **V** What "coherent" then does: f0 is the integer bin (`estimate.ts:116-118`, `estimator: 'integer-bin'`; BL321's
  234 567.06 Hz = 72 059·fs/307 200); Auto takes the rectangular window (`lib/fft/metrics/tone.ts:69-77`); the tone's
  response is taken at frac 0 (`estimate.ts:162`), and the rectangular window's lobe is
  `ceil(firstNull) − 1 = 0` bins (`lib/dsp/metrics.ts:689`), so the tone is **one bin**
  (`bins:72059–72059`) and its power is P_s·sinc²(0.2287): −0.757 dB, plus this realisation's −0.05 dB.
  `toneInfo` gets `kc` and `coherent` (`lib/fft/metrics/measure.ts:125`), so M-CYCLES prints "72 059 coherent"
  (`lib/fft/metrics/metricsList.ts:100-110`).
- **V** Since when: **A2b-1 (b32e50b5)**, which brought D7 by leakage and Auto = Kaiser/rectangular. The engine
  exported by `git archive` at b32e50b5^ reads T2 with Auto = Blackman–Harris at 29.80 µVpk (−0.058 dB),
  234 567.812 Hz, "72059.2320 non-coherent"; at b32e50b5 and at HEAD exactly the page's −94.28 dBV · 27.33 µVpk.
  S2b's tree (e724392b, 2^18 segments) read 29.82 µVpk. The bench reads the row as before (its dBV from the
  Fundamental row's sub-line is the same figure as Vpk).
- **M** scipy agrees it is a bin-centre reading of a rectangular Welch: `welch(boxcar, nperseg 307200, noverlap
  153600)` on the bench WAV gives P[72059]·df·ENBW → **−0.809 dB**, the tool's figure to the digit; summing the
  tone's bins of a Hann or 4-term Blackman–Harris Welch gives −0.043 / −0.046 dB.

**M** The engine (runAnalysis, the worker's entry) against the known amplitude. Weak = T2's tone and noise (30 µVpk
in 200 nV/√Hz, 1 MS/s) on 2 M samples, K = 64 (L = 61 440); strong = 30 mVpk; δ off the segment's grid. Level
error in dB / frequency error in bins / coherence claimed:

| Case | Auto today | Hann today | BH today | Auto fixed | Hann fixed | BH fixed |
|---|---|---|---|---|---|---|
| bench T2 (δ 0.229) | **−0.809** / **−0.228** / yes (rect) | −0.069 / −0.228 / yes | −0.061 / −0.228 / yes | −0.056 / −0.001 / no (Kaiser 5.99) | −0.053 / −0.001 | −0.061 / −0.001 |
| weak δ 0 | −0.085 / 0 / yes | −0.066 / 0 / yes | −0.032 / 0 / yes | same | same | same |
| weak δ 0.23 | **−0.774** / **−0.23** / yes | −0.025 / **−0.23** / yes | −0.030 / **−0.23** / yes | −0.003 / −0.0003 / no | −0.003 / −0.0003 | −0.030 / −0.0003 |
| weak δ 0.5 | +0.044 / 0.0001 / no | +0.060 / 0.0001 | +0.078 / 0.0001 | same | same | same |
| strong δ 0, 0.23, 0.5 | 0.000 / 0 (δ 0 rect, else Kaiser 12.63) | 0.000 / 0 | 0.000 / 0 | same | same | same |
| weak 20 µVpk δ 0.45, Welch | **−3.121** / **−0.45** / yes | −0.015 / **−0.45** / yes | — | +0.060 / −0.0006 / no | +0.083 / −0.0006 | — |
| weak δ 0.23, one DFT 2^20 | **−0.769** / **−0.23** / yes | −0.086 / **−0.23** / yes | — | −0.085 / −0.0011 / no | −0.076 / −0.0011 | — |
| weak 20 µVpk δ 0.45, one DFT | **−3.155** / **−0.45** / yes | −0.166 / **−0.45** / yes | — | −0.106 / −0.0019 / no | −0.100 / −0.0019 | — |

scipy on the same synthetic files (Hann / BH, tone bins summed): δ 0 −0.002 / +0.027, δ 0.23 +0.047 / +0.029,
δ 0.5 +0.101 / +0.133 (weak); 0.000 on every strong case; the boxcar's peak bin −0.085, −0.774, −3.871 dB. A typed
window is not scalloped (its region stays its main lobe), but its frequency is the bin centre while "coherent".

## 2. The fix

- **One line in `lib/dsp/estimate.ts:111`** (estimateTone): coherent only when the tone's own one-bin loss is small
  too, `const coherent = (byLeak || byOffset) && leak <= 0.01 && kr >= 1;` (1 − sinc²δ ≤ 1 %, |δ| ≤ 0.0551 bin, the
  same √(0.03)/π as E18's target). Then a coherent reading is at most 0.044 dB low and its integer bin at most
  0.055 bin off; anything else goes to Kaiser by D8 with the sine fit's f0 (Welch: on the first 2^20 samples, already
  −0.001 bin on T2). Measured in a copy of the tree (the "fixed" columns above).
- **It is in `lib/dsp/`**: the plotter's harmonic table calls the same `estimateTone` (`lib/plotter/harmonics.ts:102`,
  `:243`), so the plotter and the FFT tool change together and keep agreeing to the digit (A-PLOTTER); no plotter
  file changes.
- **M** `npm run check` on that copy against an unchanged copy of HEAD: every A-SNR, A-HARM, A-F0, A-LEVEL, A-IMD,
  A-MATLAB and A-PLOTTER row unchanged. What moves: the pure-noise `noise-white-1M` (its "tone" is the largest noise
  bin, which today is always "coherent by leakage"; now not), A-DENS ∫ 10–100 kHz −0.0059 → −0.0068 dB, CUR rows in
  the 4th digit, and the golden `FIG welch1M int log` (y max 9.990897e-4 → 9.990837e-4): rewrite it with
  `--write-fig-golden` and say why in the step's notes.
- **BL321, the cycles row on Welch.** `toneInfo.cycles` is f0 in the transform's bins (`measure.ts:37-55`), which on
  Welch is a segment. Coherence per segment is the right question (every segment has the same length L, so integer
  cycles in one is integer cycles in all; the hop does not matter), and after the fix the claim is honest. The row's
  words are wrong: on Welch label it "Cycles per segment (M)" / "Perioder per segment (M)" (`metricsList.ts:100-110`,
  new keys beside `fft.m.cycles` in `lib/ui/i18n/fftResults.ts:85` / `fftResultsNb.ts:85` and
  `fft.strip.fig.M-CYCLES` in `fftStrip.ts:31` / `fftStripNb.ts:31`), and C1's cycles likewise (`report.ts:59-72`).
  Snap already offers nothing on Welch (`checkFixes.ts:89`).
- **S** Left alone: σ_δ (`estimate.ts:105`) uses one segment's SNR on Welch, so byOffset is looser there than the
  averaged spectrum warrants; with the new bound it can no longer cost more than 0.044 dB. A record with no tone can
  still be called coherent when its largest noise bin happens to have |δ| ≤ 0.055 (a backlog item, not this fault).

## 3. Accuracy rows to add (accuracy.md §4)

| ID | What | Signals | Budget |
|---|---|---|---|
| A-WELCH-TONE | A tone's level and frequency on a Welch average | `tone-welch-<δ>-<amp>`, Auto, Hann, 4-term Blackman–Harris | level ±0.2 dB, f0 ±0.1 bin of the segment at δ = 0, 0.23 and 0.5, weak and strong |
| A-WELCH-COH | No false coherence | the same, and `tone-nc-*` | `tone.isCoherent` only when \|δ\| ≤ 0.0551 (every segment then coherent); at δ 0.23 and 0.5 never, on Welch or one DFT; the M-CYCLES row on Welch says "per segment" |
| A-LEVEL-LOW | A weak tone on one DFT | `tone-weak-dft-0.23` | level ±0.2 dB, f0 ±0.1 bin |

Fixture (in `scripts/harness/fft/fixtures/families.mjs`, fixed seed, truth as made): fs 1 MS/s, white Gaussian noise
of 200 nV/√Hz (σ = 141.4 µV, its power as added), a sine of 30 µVpk (weak: −16.5 dB under the total noise, the
T2 case) or 30 mVpk (strong) at f0 = (round(234 567.8/df) + δ)·df with df = fs/L and L = `welchLayout(n, K, 0.5)`.
2 M samples with K = 64 reproduce the faults (above); 1 M with K = 32 should too and halve the time (check it stays
under the check's time). The DFT row: 2^18 samples, same tone and noise, δ 0.23. Truth: the amplitude and f0.

## 4. Outline for the code step

- **Files:** `lib/dsp/estimate.ts` (the bound, its comment and the `coherent` doc in `ToneEstimate`);
  `lib/fft/metrics/metricsList.ts` and the four i18n files (the Welch label); `lib/fft/metrics/report.ts` (C1's
  words); `scripts/harness/fft/fixtures/families.mjs` and `check-tone.mjs` (the rows); the FIG golden;
  `docs/fft/decisions.md` D7 ("and 1 − sinc²δ ≤ 1 %", amended by U7d), `notes-A2a.md` §3's rule, `accuracy.md` §4,
  `modules-dsp.md`, BL320 and BL321 to `docs/backlog/done.md`, the step's notes.
- **Tests:** a unit test in `lib/dsp/` (estimateTone on a −16.5 dB tone at δ 0.23: not coherent, f0 from the fit;
  at δ 0: coherent); `npm run check` (every existing A-row unchanged, the new rows); `npm test`; the bench's T2 again
  (expect about −93.52 dBV, 29.81 µVpk, 234 567.80 Hz, "non-coherent"; the window chip then says Kaiser).
- **Risks:** `metricsList.ts` is being edited by U7c: start after U7c's commit. Coherent setup's search
  (`lib/fft/dsp/coherent.ts`) has its own rule and must not change. Pages that show "coherent" for weak tones (the
  coherence home, the strip's KPI, `analysisSummary`) now say "non-coherent" for them, which is the truth; the ui
  harness rows on weak or noise-only records may need their expectations moved (`ui-coherent`, `ui-numbers`).
- **Must not change:** coherent fixtures (`tone-coh-*`, `adc-codes-*`, `tone-harm`, `tone-overlap`, `tone-nc-1e-5-60`
  stay coherent and right), the A-PLOTTER equality, the strong-tone readings, and Auto's choice on any tone whose
  |δ| ≤ 0.055.
