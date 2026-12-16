# FFT tool: notes from A2b-2 (amplitude-correct plot scaling and the metric leftovers)

A small engine step after A2b-1. The page is unchanged except for what the engine hands it: the axis label.

## What changed

- **D6, E6 (A-LEVEL).** `lib/fft/dsp/spectrum.ts` `unitSeries` makes every Y unit from the noise-calibrated P[k]:
  dBFS, dBV and dBm on the amplitude scale, P·ENBW (notes-A2a §6: P_amp = 2|X|²/S1²), ASD and NSD noise-calibrated.
  `SpectrumView` carries `enbwBins` and `toneDb` = 10·log10 ENBW; the mean and ideal floors stay per bin on the noise
  scale and the plot adds `floorOffsetDb` to draw them on the amplitude scale. The metrics integrate P[k] and do not
  change. A-LEVEL: every window reads 0 dBFS at δ 0 (worst 3.6e-5 dB, Chebyshev) and at δ 0.5 the scalloping.
- **The setting.** `SpectrumScale = 'tone' | 'noise'` (types.ts), `ShareableSettings.scale`, `DEFAULT_SPECTRUM_SCALE`
  ('tone') and `sanitizeSpectrumScale` in `lib/fft/state/settings.ts` (links and saved presets; anything else is
  'tone'). `SpectrumPlotOptions.scale` defaults to 'tone', so today's page plots the amplitude scale with its label.
  **The switch on the page is A4's**, as is passing the page's `t` as `SpectrumPlotOptions.words`.
- **Axis words** (`lib/fft/plot/spectrumY.ts`, keys `fft.plot.yTone`, `yBin`, `yDensity`, `yRe1`, `yCzt` in EN and NB):
  "Tone level, dBFS (peak-calibrated, window: Kaiser β 19.1)", "Power per bin, dBFS (noise-calibrated, ENBW 2.00
  bins)", "Noise density, dBFS/Hz (ENBW corrected)", the ASD as "Noise density, dB V/√Hz (ENBW corrected)", dBm as
  "Tone level, dBm, 50 Ω (…)". The engine's English words are the EN keys filled in, so A4 only passes `t`.
- **E7.** Without a full scale dBFS (and NSD, and dBV of a non-volt signal) reads "dB re 1 V²" (the signal's unit;
  "unit" for unitless) and its readout unit is "dB"; it was "dB rel. peak" over values re 1 unit². Not normalised to
  the peak: the values stay what they are and the words say so.
- **E8.** `cztStage` returns a `CztView` in every unit with the DFT's normalisation (its peak equals the DFT's at δ 0
  within 0.01 dB), `points` from `CZT_POINTS` (64–8192, lib/dsp/limits.ts), `f1`, `f2`. A typed f1 or f2 past fs/2
  sets `cut` and check **C13** (`czt-range-cut`, warn, `{f1}`, `{f2}`, `{nyquist}`; words in EN and NB); a range
  wholly past fs/2 shows the 50 bins under it instead of an empty floor. The compare overlays use the DFT or Welch
  spectrum of the other result on the same scale.
- **E18.** `coherentTargetDbc(bits)` = −(6.02·b + 1.76) − 20 and `coherentTolForBits(bits)` = √(3·10^(L/10))/π (8 bits
  1.8e-4 cycles, 16 bits 6.9e-7); `CoherentSetupOptions.bits` makes the search use the smaller of `tol` and that.
  **The panel does not pass `bits` yet:** the one-line change in `components/Fft/CoherentSetup.tsx` (`bits:
  setup.bits` in `opts`, its memo deps and `optsKey`) was refused by the permission system in this step (components/
  were out of scope), so it is A4's. With an irrational f0/fs and 16 bits there may be no setup at 2^16 (the expected
  count is about 0.1); at 2^20 and 12 bits there are about 20, so the panel needs a "none under the target" line then.
- **E44.** `lib/plotter/miniFft.ts` transforms with `realFft` on a cached plan; exports unchanged. Before and after
  (72 cases: lengths 15–70 000, four signals, three ranges, compiled to a scratch folder): the same nFft, rate, bins,
  peak frequency and peak level (1.6e-12 dB); bins within 150 dB of the peak within 2.1e-6 dB, deeper ones differ by
  up to 0.006 dB because the old radix 2's twiddle recursion was less exact there.

## The cold first run of the plotter's 2^16 harmonics job

Measured in Node per step, fresh process (ms): 2.6, **21.6**, 1.7, 0.6, 2.3, 1.8, 1.4, **13.4**, **19.0**, 0.2; second
run 0.0, 0.9, 2.1, 0.3, 0.0, 1.9, 0.1, 3.7, 3.0, 0.0. The long step 2 is `computeWindowMetrics` → `computeWindowFacts`
on the 4096-point prototype: with the JIT warm and only the cache cold it still takes 14.9 ms, of which the real-FFT
plan of 2^17 points (the 32× padded grid of `shapeFigures`) is 6–7 ms, its first transform 3–6 ms and the golden
searches the rest; steps 8–9 are first calls (JIT) of the lib/dsp metric code. Not changed here, because:

- The cost is once per worker: the plan and the shape figures are cached in lib/dsp, every later run's longest step
  is 3–4 ms, and the job runs in the plotter's data worker, so the page never waits on it; the slice limit bounds
  cancel latency, and one 14–22 ms step once per session delays a cancel by that much at most.
- Splitting it needs a resumable `shapeFigures` (plan build and padded FFT in pieces) **and** a step for it in
  `lib/plotter/harmonics.ts`, outside this step's files; warming in the job's first step needs that file too.
  So the plotter harness's retry stays the accepted answer; a resumable window-facts step can come with the plotter's
  next harmonics change.

## Checks

- FFT harness `npm run check`: PASS 290, FAIL 0, XFAIL 7 (E26, E22, E20, A3, step E2, E38, E47), XPASS 0; A-LEVEL 12
  rows PASS, A-DENS's Y-unit row now expects dBFS, dBV and dBm on the amplitude scale (worst 3.3e-16 relative).
- Unit tests: `lib/fft/plot/spectrumY.test.ts` (5) and two new in `coherent.test.ts`.
- `npm run verify` passes (824 unit tests, 0 fail; static export of 68 routes). `npm run ui -- --area=window,coherent,today`:
  PASS 35, FAIL 0, XFAIL 7, as after A2b-1.
- The canvas's Y label now shrinks to 10 px, then is squeezed (fillText's maxWidth) to stay on a short plot, since
  D6's words are longer than "Magnitude (dBFS)".
