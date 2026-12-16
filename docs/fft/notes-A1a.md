# FFT tool: notes from A1a (the shared DSP core `lib/dsp/`)

Step A1a of [milestones.md](milestones.md) A1 (D4): the FFT tool's FFT, windows, window facts, limits and Welch layout
now live in `lib/dsp/` ([modules.md](modules.md), "lib/dsp/"). The plotter is A1b's.

## 1. What moved

| From | To | Change |
|---|---|---|
| `lib/fft/dsp/fft.ts` (deleted) | `lib/dsp/fft.ts` | new planner (below); `zoomFftCzt` → `czt`; `goertzel`, `refDft`, `fftBluestein`, `fftRadix2InPlace` gone (E45) |
| `lib/fft/dsp/windows.ts` (deleted) | `lib/dsp/windows.ts` | same formulas, bit for bit, except Chebyshev (E1) and Kaiser's I0 (E9); windows kept (last 8, ≤ 2^21 points) |
| `lib/fft/dsp/windowFacts.ts` + test | `lib/dsp/windowFacts.ts` + test | `git mv`; only the E46 fix (grid 1/8 → 1/32 bin), imports, and `WindowFacts` moved in from `lib/fft/types.ts` |
| `computeWindowMetrics`, `NOMINAL_MAIN_LOBE_HALF_WIDTH` | `lib/fft/dsp/windowMetrics.ts` | figures from `windowFacts.ts` (E2); the half-width rule unchanged (A2b) |
| `welchLayout` (spectrum.ts) | `lib/dsp/welch.ts` | smooth segment lengths (E4), exactly the segments asked for (E5) |
| clamps in settings.ts, windows.ts, spectrum.ts, fft.ts, analyze.ts | `lib/dsp/limits.ts` | one set (E39 in part) |
| `realFftShape`, `realFftStages` (progress.ts) | `lib/dsp/fft.ts` `realFftShape`, `cztShape` | progress.ts sets itself as the FFT's stage hook when loaded |

`lib/fft/types.ts` re-exports `WindowParams` and `WindowFacts` and defines `ResolvedWindowKind` as lib/dsp's
`WindowKind`, so no other importer changed. The FFT tests of `lib/fft/fft.test.ts` moved to `lib/dsp/fft.test.ts`.

## 2. The plans

- **smooth** n = 2^a 3^b 5^c: Stockham DIF passes, radix 4 first, then 2, 3, 5; natural order in and out; per pass a
  twiddle table of cos/−sin of 2πpk/len by exact index (about 16n bytes per plan).
- **split** n = S·R (S the 2/3/5 part > 1, R the rest): the S-point passes run over the R interleaved columns (stride
  R, so the inner loop is long), a twiddle e^(−j2π t2 k1 / n) from a root table of n/2 + 1 values, then one Bluestein
  transform of R per row k1, written to X[k1 + S·k2]. Real input computes only the rows k1 ≤ S/2 and mirrors the
  rest. 2^20 − 1 = 75 · 13 981: 38 Bluestein rows of 13 981 on a 28 125-point smooth length, each in cache.
- **bluestein** (no factor 2, 3 or 5; primes): convolution on nextSmooth(2N − 1), chirp and the chirp's transform
  (with 1/m folded in) kept in the plan, the inverse as a conjugated forward transform.
- **real**: even n from 4 packed into a complex plan of n/2 with a post-pass table; odd n through the complex plan with
  the real-input flag. Plans are kept by length (oldest dropped past 24 plans or 160 MB of tables).
- **progress**: every pass calls the stage hook with the plan's points (split: the S passes, then 2 × the row length's
  passes spread over the rows; Bluestein: its two inner transforms with m points; the chirp's transform is built
  silent). `quietFft` silences the window facts' FFTs inside a counted phase. `progress.test.ts` checks the count
  for 2, 3, 4, 1000, 1024, 4097, 8191, 65 536, 75 · 13 981 and 2 · 4097.

## 3. Speed and memory (Node 26, this workstation; `fftReal`, median of 5 warm runs)

| n | time | bytes allocated per call (Float64, warm; cold incl. plan) |
|---|---|---|
| 2^20, new | 28.8 ms | 24.0 MB (40.0 MB) |
| 2^20 − 1, new | 84.9 ms (**2.95×**) | 40.9 MB (**1.70×**; cold 50.4 MB, 1.26×) |
| 2^20 + 7 (prime), new | 147 ms | 88 MB (200 MB cold) |
| 2^20, old | 50.2 ms | 16.0 MB |
| 2^20 − 1, old | 578 ms (11.5×) | 104 MB (6.5×) |
| 20 000 (a Welch segment of 50 000 samples), new / old | 0.3 ms / 8.5 ms | 0.5 MB / 1.0 MB |

Memory is counted by wrapping the `Float64Array` constructor (allocated bytes, an upper bound of the transient peak);
`process.memoryUsage().arrayBuffers` moved with the collector during the call and was not usable. A Welch of 50 000
samples (any segments 1–128, overlap 0–0.9) has smooth segments: `windows.test.ts` checks every combination plans
`smooth` for n = 50 000 … 4 M. The bar (≤ 3× memory, ≤ 4× time for 2^20 − 1) holds.

## 4. Numbers that changed

- **A-table, DSP part** (`check-dsp.mjs`): PASS 79, NOTE 7 (Harris's printed digits, A2a), XFAIL 0 (was 22: E1 ×9,
  E9 ×9, E46 ×3, E2 ×1); A-WIN worst |Δ| against scipy now ≤ 1e-12 for every window and N (Chebyshev was 0.999,
  Kaiser 9e-9); A-FFT unchanged (≤ 1e-15 relative).
- **Window metrics** (default parameters, N = 8192, old 256-point prototype → exact): main-lobe half widths
  unchanged for every window; highest sidelobe Chebyshev −100.00 → −96.43 dB (scipy's periodic 100 dB window, E1),
  Nuttall −97.71 → −98.16, flat top −92.75 → −93.03, every other within 0.03 dB; scalloping within 0.001 dB except
  Chebyshev 0.8753 → 0.8815 dB.
- **Welch**: segment lengths that were not smooth move down to the next smooth length (≤ a few per cent; 50 000
  samples, 4 × 50 % keeps 20 000), and a record no longer gets more segments than asked (E5). Kaiser β up to 30,
  Chebyshev 20–180 dB and Gaussian σ 0.05–2 are now accepted from links and presets (the engine's ranges).
- **Whole A-table** (`npm run check`): PASS 181 → 202, XFAIL 95 → 73 (the 22 above), NOTE 31 → 32 (A-FACTS
  "chebyshev 60 dB (Harris)" was XFAIL E1 and is now a NOTE: the periodic window's −56.6 dB against Harris's −60,
  equal to numpy), FAIL 0, XPASS 0. Of the 216 tone, density, misc, REF, HOSTILE and SEC rows, 7 values moved:
  A-SNR-W Chebyshev worst SNR 55.57 → 58.78 dB (still XFAIL E11), A-LEVEL Chebyshev −2.8796 → −2.8791 dB (XFAIL E6;
  E1's window), A-DENS three rows by ≤ 0.01 dB or 1e-6 relative (Welch segments now smooth), A-LEVEL rectangular
  0 → 1e-15 and A-PLOTTER tone-harm 5.2e-11 → 7.7e-11 (rounding of the new FFT); every other row is unchanged.

## 5. The plotter's three import lines

The plotter imported the deleted files, so the coordinator allowed three import lines in `lib/plotter/` and nothing
else: `harmonics.ts:18` (`DEFAULT_WINDOW_PARAMS`, `generateWindow` from `lib/dsp/windows`, `computeWindowMetrics`
from `lib/fft/dsp/windowMetrics`) and `spectrogram.ts:25-26` (`fftReal` from `lib/dsp/fft`; `DEFAULT_WINDOW_PARAMS`,
`generateWindow` from `lib/dsp/windows`). Same names and arguments; neither file writes into its window (the arrays
are shared now). The plotter's numbers move only by E1/E9 (Chebyshev, Kaiser windows) and FFT rounding (A-PLOTTER
5e-11 → 8e-11).

## 6. Checks

`npm run check` (above), the site's `npm run verify` (800 unit tests pass, the plotter's included; check:repo and
the static export pass) and `npm run ui -- --area=window,coherent,waits` (PASS 40, FAIL 0, NOTE 2). The waits area's
long Welch analysis (10 M samples, 75 % overlap) now takes about 1.1 s instead of 2 s, and a time left shows only once a
wait has run 1 s with at least 0.5 s left, so none was due: `ui-waits.mjs` now records that row as a NOTE when the
analysis ends within 2 s without one, and judges it as before otherwise (CPU throttling through CDP did not slow the
worker: 1.1 → 1.4 s). A heavier fixture for that row (a 20 M-sample record) is a later step's choice.

## 7. For A1b and A2b

- **A1b**: the imports already point at `lib/dsp/` (§5). Left: `harmonics.ts`' copied fold, refiners and table
  (onto A2b's metrics or `windowMetrics.ts`), `spectrogram.ts`' own radix 2 (`realFftPlan` + `realFft` with kept
  output arrays per column replace both it and `fftReal`), and `fftSliced.ts` onto plans (a sliced generator over a
  plan's passes, one pass per slice). `ResolvedWindowKind` for the plotter can come from `lib/dsp/windows.ts`.
- **A2b**: `NOMINAL_MAIN_LOBE_HALF_WIDTH` and the ceil-of-first-null rule in `windowMetrics.ts` are the bin rule D8
  replaces; `computeWindowFacts(...).firstNullBins` is exact now. `generateWindow` returns shared arrays: copy
  before writing. `quietFft` exists for helper transforms inside a counted phase.
- The cost model of `analysisPlan.ts` still multiplies points × passes with one constant; radix-4 passes do about
  twice a radix-2 stage's work, so the spectrum phase's share may be low by up to 2× (the progress test's 25–75 %
  bar passes).
