# FFT tool: test files

Every signal the checks use is **made, not collected** (plan.md, D29): `scripts/harness/fft/fixtures/families.mjs`
builds each one with a fixed seed and computes its truth from the samples as made. `npm run check` makes them in
memory; `npm run fixtures` (or `npm run refs`) writes them to `scripts/harness/fft/fixtures/out/` (git-ignored) as
`<name>.f64` (float64 little-endian samples), `<name>.t.f64` (times, when the fixture has them) and `<name>.json` (the
sidecar: rate, the setup the checks use, the truth, the reference's window), for the Python and MATLAB references and
for opening in the tool by hand (`.f64` is not a format the tool reads; the sidecar says the rate).

Full scale is 2 (±1, the tool's default `fullScale`), the rate 1 MHz unless named. Random numbers come from a
counter-based generator (lowbias32 of a counter, `lib.mjs` `h32`/`u01`, Gaussian by Box–Muller) that the Python and
MATLAB references reproduce bit for bit where they need it.

## Fixtures (accuracy.md §3)

| Name | Content | Truth | Used by |
|---|---|---|---|
| `tone-coh-8`, `-12`, `-16`, `-24` | coherent sine at −0.5 dBFS, quantised (mid-tread, ±2^(b−1) codes) to 8/12/16/24 bits; N = 4096, 8192, 65 536, 2^18; cycles 127, 1009, 4099, 20 001 (odd, so coprime with N) | the quantisation error e = q − ideal projected on the fundamental and H2–H10 (exact for a coherent record): Ps = ideal plus e's part at f0, harmonics e's parts, noise everything else; SNR, SINAD, THD, ENOB from those | A-SNR-C, A-NOSPUR, A-MATLAB, REF |
| `tone-coh-12-m60` | as `-12` at −60 dBFS (a few LSB: large quantisation harmonics) | as above | A-SNR-C, A-MATLAB |
| `tone-coh-ideal` | coherent sine at −0.5 dBFS, N = 2^20, cycles 100 003, Gaussian noise for 120 dB, not quantised | as above (the noise is e) | A-SNR-C |
| `tone-nc-<δ>-<snr>` | sine at 1001 + δ cycles in N = 65 536, −0.5 dBFS, DC offset 1e-3, Gaussian noise for 60, 96 or 130 dB; δ = 1e-5, 1e-4, 5e-4, 9e-4, 1e-2, 0.25, 0.5 at 96 dB and 1e-5, 1e-4, 0.25, 0.5 at 60 and 130 dB | SNR = SINAD from the noise's variance as added; f0 = (1001 + δ)·fs/N; A, offset | A-SNR-NC, A-SNR-W, A-F0, A-NOSPUR, A-MATLAB, A-PLOTTER, REF |
| `tone-harm` | coherent sine (N = 16 384, 2011 cycles, −1 dBFS) with H2–H9 at −60, −70 … −130 dBc, random phases, H5–H9 folded past Nyquist, and a spur at bin 5000, −95 dBc; no noise | each harmonic's dBc and bin, THD (10 and 6 harmonics), SFDR 60 dBc, the spur's bin and level (SFDR-NH 95 dBc) | A-HARM, A-MATLAB, A-PLOTTER, A-EXPORT |
| `tone-overlap` | N = 6000, 1000 cycles (6·M = N): H5 folds onto the fundamental (H3 to Nyquist, H4 onto H2, H6 to DC); only H2 (−70 dBc) and H5 (−50 dBc) made | H5 overlaps the fundamental; THD without it = H2 against the combined fundamental | A-HARM, A-MATLAB |
| `two-tone` | tones at bins 1999 and 2111 of 16 384, −7 dBFS each; IM3 products at −80 dBc, IM2 at −90 dBc | IMD3, IMD2, OIP3 = tone dBm (50 Ω) + 40 | A-IMD, A-MATLAB (`toi`) |
| `interleave-4` | 4-way interleaved ADC, 1013 cycles of 16 384 at −1 dBFS, offsets, gains and timing skews per channel | each spur's bin and dBc, analytically from the mismatches' DFT (offset spurs at k·fs/4, image spurs at f0 + k·fs/4) | A-ILV* (no §4 budget yet) |
| `noise-white-1M`, `-1M-f32`, `-10M` | Gaussian noise σ = 1 mV, 2^20 samples (float64 and rounded to float32), 10 M samples (slow tier, `--all`) | NSD = 2·variance/fs as added; band power = NSD × band | A-DENS |
| `noise-pink-1M` | a sum of sines at every bin of the 2^20-sample record, amplitudes ∝ 1/√k, random phases (the generator's own radix-2 FFT) | power in any band exactly: Σ a_k²/2 over its bins | A-DENS |
| `tone-nonuniform` | 0.9 V sine at 10 007.3 Hz sampled at jittered times (±0.125 of the step around 1 µs), 2^21 points, with a time column | level −0.915 dBFS, f0; nothing above −100 dBc away from the tone | A-RESAMPLE |
| `adc-codes-ob`, `-tc` | integer codes of a 14-bit ADC, −1 dBFS, 1021 cycles of 16 384, offset binary (0…16 383) and two's complement | as `tone-coh` in codes, full scale 16 384 | A-SNR-C, A-MATLAB |
| hostile (in `check-misc.mjs`) | NaN, ±Inf, constant, all zeros, N = 1, 2, 3, prime N = 8191, 2^22 + 1 samples | no crash; the checks that fire are printed | HOSTILE |
| full-scale tones (in `check-tone.mjs`) | a ±1 sine at 1001 and 1001.5 cycles of 8192, no noise | 0 dBFS at δ = 0; the window's scalloping at δ = 0.5 | A-LEVEL |
| reader files (in `check-misc.mjs`) | 4096 samples of `tone-coh-12` as CSV, `.npy` `<f8`, `.wav` float32 and PCM16; a whitespace text with decimal commas; an LTspice-style UTF-16 binary `.raw` | the plotter's reader's samples, or the values written | A-READ |

## References (committed under `scripts/harness/fft/ref/`, numbers only)

`npm run refs` regenerates them: it writes the fixtures, runs the Python scripts with `python -E -P` (numpy and scipy
are in the user site, which `-I` hides; `-P` keeps the script's folder off the path, and each script adds its own
folder for `refcommon.py`), then MATLAB through `matlab -batch` when found (`--no-matlab` skips it). `npm run check`
reads only the JSON files, so it needs neither Python nor MATLAB. Each metrics entry carries the fixture's sum and sum
of squares: a fixture that changed without new references is a FAIL ("run npm run refs").

| File | Made by | Holds |
|---|---|---|
| `windows.json` | `ref-windows.py` (scipy 1.17.1 `get_window(…, fftbins=True)`; the Welch window by its formula, scipy has none) | 31 window and parameter sets at N = 7, 8, 1025, 4096, 65 535: whole vectors for N ≤ 8, else six samples, two random projections and the sum; each window's figures at N = 4096 from a dense DTFT (1/512 bin) |
| `fft.json` | `ref-fft.py` (numpy 2.4.4 `rfft`, `fft`) | 13 real and 5 complex lengths (2^k, 3·2^k, 5·2^k, 15·2^k, primes up to 2^20 + 7): energy, four bins, four complex random projections |
| `metrics.json` | `ref-metrics.py` | accuracy.md §1 as written (bins from the window's DTFT above the floor − 10 dB, noise fill, folded harmonics, overlaps left out, SFDR by peak bin) with a rectangular window on coherent fixtures and Kaiser β = 38 otherwise; the IEEE 1057 3- and 4-parameter fits; two-tone products and interleaving spurs by bin |
| `matlab.json` | `ref-matlab.m` (MATLAB R2023a, Signal Processing Toolbox 9.2) | `snr(x, fs, 6)`, `sinad`, `thd(x, fs, 6)`, `sfdr` on 25 single-tone fixtures, `toi` on `two-tone` |

Harris (1978) Table 1's figures are typed into `check-dsp.mjs` for the windows the tool has; the rows where the exact
DTFT disagrees with the printed digits are NOTEs for A2a to confirm against the paper.

## The owner's captures (optional extras, read in place)

Never copied, listed or searched: read by exact path only (plan.md, D31). From notes-S0.md §7: the R&S RTB2004 sine
pairs `E:\OneDrive - NTNU\MEAS\WFMSS12.FXM`/`.FLT` … `WFMSS23` (6-bit DAC sines from 10 kHz to 347 kHz, P and N,
1.25 GS/s, 10 M float32 samples each, not coherent with the scope's clock; a 6-bit DAC's ideal SINAD is about 37.9 dB),
`WFMSS16/17` the main pair, `WFMSS03/04, 08/09` (fixed code: noise floor and spurs), `WFMSS05, 06` (clocks). The
HMC8012 logs `A0.CSV`, `B0.CSV` are staircases for the INL & DNL analyser, not spectra. S1a's `npm run check` does not
read them; S1b's `npm run ui` area `realfiles` opens the pair, as the plotter's `ui-realfiles.mjs` does.
