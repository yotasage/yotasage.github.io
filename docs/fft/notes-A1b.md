# FFT tool: notes from A1b (the plotter's DSP onto `lib/dsp/`)

Step A1b of [milestones.md](milestones.md) A1 (D4, E44): the plotter's three FFTs and its copied `foldFrequency` and
`gcd` now come from `lib/dsp/` ([modules.md](modules.md), "lib/dsp/"). With A1a, A1 is done.

## 1. What moved

| Before | Now |
|---|---|
| `lib/plotter/spectrogram.ts` `fftPlan` / `fftPow2` (radix 2, bit reversal), `fftReal` for other N | `realFftPlan(N)` once and `realFft(plan, buf, out)` per segment with one kept output |
| `lib/plotter/harmonics.ts` `fftPlan` / `fftPow2` from spectrogram.ts, its own `foldFreq` and `gcd` | `realFftPlan` (in a step of its own) and `realFft`; `foldFrequency`, `gcd` from `lib/dsp/tone.ts` |
| `lib/plotter/fftSliced.ts` (deleted): `fftSl`, `fftSteps`, `pow2AtLeast` | `lib/dsp/fft.ts` `fftSmoothSl(re, im, inverse, work, tick)`, `fftSmoothSlSteps`, `nextPow2` (xcorr.ts) |
| `lib/plotter/transfer.ts` `fftSl` drained per segment and its own Hann loop | `fftInPlace(fftPlan(seg), …)` and `generateWindow('hann', …)` (the same values bit for bit) |
| `lib/fft/metrics/analyze.ts` `gcd`, `foldFrequency` | `lib/dsp/tone.ts`; analyze.ts, coherent.ts and lib/fft/fft.test.ts import it |

`harmonics.ts` and `spectrogram.ts` take lib/dsp's `WindowKind` (as `ResolvedWindowKind`). `lib/plotter/types.ts` and
`specConfig.ts` still import `ResolvedWindowKind` from `lib/fft/types.ts` (outside this step's files; the same type).
Left as they were, by the brief: harmonics.ts' peak refiners (`refineLog`, `refineHann`) and its table, which A2b
replaces with the shared metrics (A-PLOTTER `tone-nc-0.25-96` stays XFAIL E44).

## 2. The resumable FFT

- `fftSmoothSl` runs the smooth plan's Stockham passes in chunks: each pass function now takes a butterfly range
  (p0..p1, q0..q1); a chunk is `work / radix` butterflies, over p when a pass has short columns, over q in the last
  passes. Each output is the same expression as in `fftInPlace`, so the numbers are equal bit for bit at any `work`
  (unit test at work 1, 7, 64, 2^15, forward and inverse, n 2 … 960).
- A plan that is not kept is built in steps too (`smoothTablesSl`, which `buildSmooth` drains in one go); a twiddle
  counts two points (cos and sin): at 2^21 a table step then takes 2–4 ms, as before.
- The plotter passes `work = 4 · sliceStep()` points (2^17). Lengths must be smooth (the alignment's are powers of
  two); `fftSmoothSlSteps` counts the yields exactly (± 3 when the plan is built).
- Memory at 2^21: the plan's twiddles are about 2n values (32 MB, kept in the plan cache) and the out-of-place passes
  need two n-value work arrays (32 MB per transform); the old radix 2 kept n/2 cos and sin (16 MB) and worked in place.

## 3. Kept work arrays for short real FFTs

The spectrogram's 10 M-sample check first had steps of 8–9.6 ms (its limit is 8): `realFft` allocated four arrays per
segment (19 530 segments), and the collector paused inside steps. Packed real plans up to 2^16 points whose half
length is smooth now keep their four n/2 work arrays (counted in the plan cache's bytes), so a segment allocates
nothing. This also serves the FFT tool's Welch segments up to 2^16.

## 4. Numbers (plotter checks, `check-bode`, `check-align`, `check-spectrogram`; 7d566ba → A1b)

| Check | Before | After |
|---|---|---|
| align 10 M: xcorr 1 000 001 samples, FFT 2^21 | 1386 steps, longest 4.01 ms, 530 ms; error −0.0063 samples | 843 steps, longest 3.71 ms, 278 ms; error −0.0063 |
| spectrogram 10 M, 800 × 400 | 827 steps, longest 5.81 ms, 687 ms | 827 steps, longest 4.31 ms, 304 ms |
| harmonics 2^16 | 7 steps, longest 2.73 ms | 7 steps, longest 1.89 ms |
| chirp ridge, THD, SFDR; pulse-train xcorr and edge; bode margins | 0.500 bins, −39.547 dB, 40.000 dBc; −0.0152, −0.1880; as N6 | the same digits |

All 7 PASS, 3 NOTE, as before. FFT harness `npm run check`: PASS 202, XFAIL 73 (E44 ×1), NOTE 32, FAIL 0, as after A1a;
A-PLOTTER `tone-harm` 7.7e-11 → 0 (both tools now run the same real FFT).

## 5. The waits check

A1a's NOTE for an analysis that ends before a time left is due is gone: the fixture is now a 100 MB WAV (25 M float32
samples, `waits-100MB.wav`, reads slowed 16 ms per MiB), whose 75 % Welch (64 segments of about 1.5 M samples) takes
about 3.8 s, and the first time left ("about 3 s left" at 1.0 s, 26 %) is judged within a factor of two again.
`npm run ui -- --area=waits`: PASS 10, NOTE 2, FAIL 0.

## 6. For later steps

- `lib/plotter/miniFft.ts` (the docked live spectrum) has a fourth FFT, a radix 2 with a recurrence twiddle and a
  symmetric Hann (N − 1). It is not in E44 and was outside this step; moving it onto `realFft` and the periodic Hann
  changes its picture (golden renders), so it needs a step and a backlog id of its own.
- `xcorr.ts` still pads to a power of two (`(m − q) & (m − 1)` folds the cross spectrum); a smooth size would save up
  to half the work and memory.
