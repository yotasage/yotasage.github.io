# FFT tool: findings register, engine (E1–E47)

Every problem found in `lib/fft/` by the engine review of 2026-12-07 (read-only, on `b2d0858`; [research.md](research.md)
§3). The page's findings are in [findings-page.md](findings-page.md). A step that fixes a finding sets its status to
**Fixed (step, commit)**; S0 turns every **Suspected** row into Verified, Wrong or Changed.

**Label:** **Verified** = read in the code at the given place; **Measured** = the engine compiled into a scratch folder
and run in Node on synthetic signals (from S1a: the harness `scripts/harness/fft/`, `npm run check`, on the fixtures of [test-files.md](test-files.md)) (a sine of amplitude 0.9 at a full scale of 2 V p-p, −0.92 dBFS, plus Gaussian
noise of known power, N = 8192 unless stated), windows also against scipy's periodic windows (Python 3.12);
**Suspected** = not confirmed. Line numbers are from `b2d0858`.

## 1. DSP

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E1 | Dolph–Chebyshev is not the periodic window the file claims: for even N it is scipy's *symmetric* `chebwin(N)`; for odd N it is shifted by one sample, so its sidelobes are −96.9 dB while the tool reports −100 dB (N = 1025, 4095). Every other window equals scipy's `get_window(fftbins=True)` to 4e-16 (Kaiser 3e-9). S1a (A-WIN, A-FACTS): max \|Δ\| against scipy 0.31 at N = 7 (100 dB) and 0.999 at N = 65 535 (50 and 60 dB); scipy's periodic 100 dB window at N = 4096 has −96.4 dB sidelobes where the tool's has −100. A1a: `lib/dsp/windows.ts` builds scipy's `chebwin(N + 1)` and drops the last point; A-WIN ≤ 1e-12 at every N. | **Fixed (A1a)** | `windows.ts:185-218` (shift at :209) | A1 |
| E2 | The window figures the metrics use (scalloping, sidelobe, main-lobe half width, bins per tone) come from a 256-point prototype on a 1/16-bin grid; the Window tab uses a second, exact implementation (DTFT, ≤ 4096 points). They can disagree (E1). S1a (A-FACTS "metrics vs view"): the two disagree by up to 4.5 dB in the highest sidelobe (Kaiser β 14). A1a: `lib/fft/dsp/windowMetrics.ts` takes sidelobe, scalloping and first null from `lib/dsp/windowFacts.ts`, the Window tab's module; the 256-point prototype is gone. The plotter's `harmonics.ts` reads them through it (one import line, notes-A1a.md §5); its own DSP moves in A1b. | **Fixed (A1a)** | `windows.ts:294-345`; `windowFacts.ts:247`; `report.ts:186-189` | A1 |
| E3 | A non-power-of-two N runs Bluestein with m = nextPow2(2N−1): at N = 2^20−1, m = 2^22, about 170 MB transient and 12× the work of a radix-2 real FFT; real input is fed as complex (2× waste); the real-FFT post-pass recomputes twiddles with `Math.cos/sin` per bin A1a: `lib/dsp/fft.ts` plans every length (radix 4/2/3/5, split S·R with Bluestein rows, Bluestein on a smooth length), packs even real input, keeps twiddles; 2^20 − 1 takes 2.95× the time and 1.7× the memory of 2^20 (was 11.5× and 6.5×). | **Fixed (A1a)** | `fft.ts:151-213, 280-281, 290-295` | A1 |
| E4 | Welch's segment length is rounded to a power of two only above 65 536, so ordinary records (50 000 samples, 4 × 50 % → L = 20 000) run Bluestein per segment, re-allocating about 10 arrays and the chirp each time A1a: `lib/dsp/welch.ts` rounds segments down to smooth lengths, so no Welch segment runs Bluestein; one real-FFT plan serves every segment. | **Fixed (A1a)** | `spectrum.ts:162-172, 233` | A1 |
| E5 | Welch clamps (≤ 64 segments, overlap ≤ 0.85) differ from the settings' (≤ 128, ≤ 0.9); when L is rounded down the loop uses more segments than asked A1a: settings and engine clamp with `lib/dsp/limits.ts` (≤ 128 segments, overlap ≤ 0.9) and Welch uses exactly the segments asked for. | **Fixed (A1a)** | `spectrum.ts:163-171`; `settings.ts:123-124` | A1 |
| E6 | The plot's scale is noise-correct (P[k] = 2\|X\|²/(N·S2)), so a tone's peak bin reads low by 10·log10(ENBW) + scalloping: Blackman–Harris shows a −0.92 dBFS tone at −3.94 dBFS. There is no amplitude (coherent-gain) scaling. The metrics integrate bins and are not affected. S1a (A-LEVEL): every window but the rectangular reads low at δ = 0, by 10·log10 ENBW. | Measured **Fixed (A2b-2)**: dBFS, dBV and dBm are on the amplitude scale (P·ENBW, `spectrum.ts` `unitSeries`); A-LEVEL passes every window (δ 0 within 6.6e-7 dB, δ 0.5 by the scalloping); the noise scale and the axis words in `lib/fft/plot/spectrumY.ts`, the setting `scale` in `state/settings.ts` (the page's switch: A4) | `spectrum.ts:118-127, 300-312`; `analyze.ts:462-480` | A2b (D6) |
| E7 | dBFS without a full scale: the axis says "dB rel. peak" but the values are 10·log10(P) re 1 unit² | Verified **Fixed (A2b-2)**: labelled "dB re 1 V²" (the signal's unit), read as dB | `spectrum.ts:308`; `engine.ts:386` | A2b |
| E8 | CZT is always dBFS and labelled so, whatever Y unit is chosen; its points are capped silently at 8192 (engine) and 4096 (settings); f1 > fs/2 draws an empty floor with no message | Verified **Fixed (A2b-2)**: the zoom FFT has every Y unit (`CztView`), its points clamped by `CZT_POINTS`, a typed range past fs/2 cut there with check C13 (`czt-range-cut`) | `analyze.ts:858-880`; `engine.ts:379-382`; `fft.ts:344, 356-375` | A2b |
| E9 | Kaiser's I0 is the Abramowitz–Stegun polynomial (relative error about 1e-7): fine to β ≈ 24, limits sidelobes near −170 dB; settings clamp β to 24, the window to 30. S1a (A-WIN): Kaiser windows differ from scipy by 2–9e-9 (budget 1e-12), coherent gain and ENBW by about 1e-9 relative. A1a: I0 by its power series; Kaiser equals scipy to ≤ 1e-12 up to β 30. | **Fixed (A1a)** | `windows.ts:50-73, 174`; `settings.ts:117` | A1 |
| E46 | `windowFacts.ts` misses the Kaiser window's first null from β ≈ 14: the nulls at √(k² + (β/π)²) bins crowd together (4.567 and 4.885 bins at β 14) and the search lands on the second, so the first sidelobe (−105.9 dB at 4.68 bins) counts as main lobe: first null 4.885 instead of 4.567 bins, highest sidelobe −110.5 instead of −105.9 dB (β 24: −192.7 vs −188.1; β 30: −242.8 vs −238.3). D8's bins per tone and the Auto window's sidelobe choice read these figures A1a: the search grid is 1/32 bin (nulls 0.155 bin apart at β 30); A-FACTS Kaiser passes at β 14, 24, 30. | **Fixed (A1a)** | `windowFacts.ts:160-227` (`shapeFigures`);. S1a A-FACTS against numpy's dense DTFT | A1 |

## 2. ADC and tone metrics

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E10 | **A tone up to 1e-3 cycles off an integer counts as coherent.** Auto then picks the rectangular window with a one-bin tone, and the leakage skirt is counted as noise with no check fired. True SNR 96.0 dB: δ = 1e-4 → 74.8 dB, 5e-4 → 60.8 dB, 9e-4 → 55.7 dB. S1a reproduces 74.80, 60.85 and 55.74 dB (A-SNR-NC, N = 65 536); δ = 1e-5 reads 92.4 dB at 96 dB and 94.8 dB at 130 dB. A2b-1: coherent only when the rectangular window's leakage is 20 dB under the noise or the offset within 3σ (D7, `lib/fft/metrics/tone.ts`); every `tone-nc` within 0.2 dB with Auto (A-SNR-NC). | **Fixed (A2b-1)** | `analyze.ts:47-56, 139-150, 378-380, 450-457`; `report.ts:89, 186` | A2b (D7) |
| E11 | **The window's leakage caps SNR, SINAD and ENOB.** Only the bins out to the first null go to the tone; the skirt beyond is noise. Non-coherent, true SNR 96.0 dB: Auto/Blackman–Harris 86.9, Nuttall 83.0, flat-top 80.5, Chebyshev 66.8, Blackman 55.8, **Hann 35.0, Hamming 32.5**, Kaiser β 14 96.1. True SNR 136 dB: Blackman–Harris 87.5, Kaiser 111.3. Auto thus caps ENOB near 14.1 bits; the check C10 is only "info". S1a (A-SNR-W, N = 65 536, δ = 0.5 / 0.25): Blackman–Harris 86.0 / 88.8, Nuttall 82.1 / 85.0, flat-top 79.6 / 82.5, Blackman 55.0 / 57.8, Hann 33.0 / 37.8, Hamming 31.5 / 34.6, Chebyshev 55.6 / 57.4, Kaiser 95.9 (passes): within about 1 dB of the numbers above except Hann (they depend on δ) and Chebyshev (its equiripple sidelobes are summed over N/2 bins, so its cap falls as N grows); at 130 dB Auto reads 86.5–89.7. A2b-1: each component's bins reach out to where its exact leakage falls under the floor − 10 dB (D8, `lib/dsp/metrics.ts`), Auto picks Kaiser β for 10 dB under the noise, and a window that cannot reach the noise fires C10 "leakage-limited" naming its limit (A-SNR-W: every window within ±0.2 dB of the truth or of the truth combined with the limit). | **Fixed (A2b-1)** | `analyze.ts:345-347, 410, 450-461`; `windows.ts:17-31`; `report.ts:186-206` | A2b (D7, D8) |
| E12 | The f0 hint overwrites the measured frequency (`tone.refinedFreqHz = f0Hint`), so the reported fundamental, harmonic positions, IMD, interleaving spurs and the jitter bound use the typed value (hint 0.1234 reported; measured 0.1234571). S1a reproduces it (A-F0: a hint 0.3 bin off is reported as f0). A2b-1: the hint only picks the starting bin; f0 is the sine fit's (A-F0 hint row). | **Fixed (A2b-1)** | `analyze.ts:473` | A2b |
| E13 | SFDR's worst "spur" is any local maximum summed over the tone's width: on spur-free records it is a noise peak, 1–2 dB below a peak-bin SFDR (Blackman–Harris 118.0 vs 119.7 dB); a non-coherent Hamming record's sidelobes are reported as spurs (SFDR 39.6 dB). S1a (A-NOSPUR): the worst "spur" is the leakage skirt 6–7 bins from the tone: Auto 89.3 dBc against a peak-bin SFDR of 118.6 at 96 dB, Hamming 41.6 against 61.1; coherent records agree. A2b-1: spurs by a 0.1 % false-alarm threshold on a local floor (D11); harmonics under the local floor are not detected; SFDR over the largest detected component, else a bound (A-NOSPUR). | **Fixed (A2b-1)** | `analyze.ts:637-675` | A2b |
| E14 | Noise in the excluded bins (DC, tone, harmonics) is dropped and `noiseBinCompensation` is off by default, so SNR is optimistic: about 0.1 dB at N = 8192, about 1 dB at N = 1024 with 10 harmonics (108 of 512 bins). S1a: on coherent records (11 of 2048 bins excluded or fewer) the bias stays under 0.03 dB and A-SNR-C passes. A2b-1: noise fill on by default (D9): the claimed bins get the unclaimed bins' mean. | **Fixed (A2b-1)** | `analyze.ts:51, 586-603` | A2b |
| E15 | A harmonic whose bins overlap the tone or an earlier harmonic keeps only its unclaimed bins, and THD sums those partial powers. S1a: an exact overlap (`tone-overlap`, H5 on the fundamental) is flagged and left out of THD correctly; partial overlaps are not measured yet. A2b-1: a harmonic whose main lobe meets an earlier component's is left out of THD and SINAD with its reason ("overlaps H2", "the fundamental", "at DC", "at Nyquist"), its bins claimed; a leaking window's skirt is not an overlap. | **Fixed (A2b-1)** | `analyze.ts:540-581` | A2b |
| E16 | Two tone-frequency estimators: a log-parabolic one (biased by up to a few % of a bin for Blackman–Harris and flat-top) drives the metrics; the exact `fitToneBin` feeds only the window view. S1a (A-F0, 96 and 60 dB): rectangular and Hann 7e-6 bin; Kaiser 0.0023, Blackman–Harris, Nuttall and Chebyshev 0.003, Blackman 0.0065, Gaussian 0.009, Hamming 0.016, Bartlett 0.020, Welch 0.052, Tukey 0.081, flat-top 0.14 bin (budget 1e-3). A2b-1: one estimator: fitToneBin on the first pass, then the IEEE 1057 4-parameter fit (A-F0 every window). | **Fixed (A2b-1)** | `analyze.ts:111-122, 439-446`; `windowFacts.ts:300-360`; `windowView.ts:56` | A2b |
| E17 | No IEEE 1057/1241 sine fit (3- or 4-parameter): SINAD and ENOB exist only through the FFT, so non-coherent records depend on E10/E11. Default harmonic count 10 (MATLAB's `thd`: 6). S1a: A-SINE is XFAIL; numpy's 4-parameter fit meets the budget on every fixture at 96 dB and above (REF rows). A2b-1: `sineFit3`, `sineFit4` in `lib/dsp/tone.ts`; `AnalysisResult.sineFit` (A-SINE). | **Fixed (A2b-1)** | `analyze.ts`, `DEFAULT_CONVENTIONS` :46-56 | A2b |

## 3. Coherent sampling and tone fit

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E18 | The Coherent setup search uses the same 1e-3-cycle tolerance, so it proposes setups whose rectangular leakage reaches about −55 dBc (it does show `leakageDbc`): the level that E10 shows ruins a 16-bit measurement | Verified **Fixed in part (A2b-2)**: `coherentTargetDbc(bits)`, `coherentTolForBits(bits)`; with `bits` in its options the search keeps leakage under −(6.02·b + 1.76) − 20 dBc; the panel passes `setup.bits` in A4 (until then it searches with coherenceTol) | `coherent.ts:384-386, 411-425, 444-470` | A2b |
| E19 | The record's tone fit is level-crossing based (robust and fast, 10 M samples in about 70 ms) but not a sine fit; harmonics or a second tone near the crossing level give "irregular"; it ignores a time column or resampling A2b-1 in part: `sineFit4` exists in `lib/dsp/tone.ts`; the record fit of `coherent.ts` moves onto it with the Coherent setup search (E18) in A2b-2. | Verified; in part (A2b-1) | `coherent.ts:249-360`; `coherentRecord.ts:28-33` | A2b |

## 4. Readers

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E20 | LTspice `.raw` files do not open: the UTF-16LE header is decoded as latin1 ("missing Values: or Binary: section"), and LTspice's layout (double time, float32 values) is not handled. S1a reproduces it with a generated LTspice file (A-READ). | Measured | `parsers.ts:550-570, 598` | A3 |
| E21 | SPICE variable names are always lost: the split on "Variables:" takes the text after "No. Variables:", so every column is `var_0`, `var_1`… | Measured | `parsers.ts:587-592` | A3 |
| E22 | Whitespace-separated text with decimal commas is read as comma-delimited: rows "0 1,5" give column 1 = 5 and column 0 NaN, with no error. S1a reproduces it: "0 1,5" rows give 5 (A-READ). | Measured | `parsers.ts:248-265` | A3 |
| E23 | Unreadable cells become NaN silently, with no line or column; the analysis zeroes them and only C12 counts them | Verified | `parsers.ts:293-298`; `analyze.ts:306-315` | A3 |
| E24 | Text is read whole and split into a line array; a CSV over about 512 MB fails with V8's "Invalid string length"; `MAX_ROWS` is unreachable for text | Verified | `parsers.ts:196-245, 744` | A3 |
| E25 | The plotter opens formats this tool cannot: RTB pairs (BL225), Tek IQ, `.npz`, JSON waveforms, raw binary with options, SPICE stepped and AC runs, Touchstone. There is no complex (I/Q, two-sided) spectrum at all | Verified | `parsers.ts:578-580, 638` vs `lib/waveforms/detect.ts:61` | A3 (formats), N3 (complex) |
| E26 | Non-uniform time grids are resampled on every analysis (and the CM column too), the output is capped at 2^20 samples so a longer record's tail is dropped without a word, and there is no anti-alias filter before a coarser grid. S1a (A-RESAMPLE): a 2^21-point non-uniform record is resampled to 2^20 samples, the second half dropped without a word; level (1e-7 dB) and aliases (−124.6 dBc) are within budget. | Measured | `analyze.ts:272-288`; `timegrid.ts:133-170, 138` | A3 |

## 5. Plot engine and exporters

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E27 | Compare overlays on the ASD axis draw the other result's dBFS (the unit switch falls through), mixing units on one axis | Verified | `engine.ts:453-462` | A4 |
| E28 | No zoom or pan in the engine (limits fixed from the data); hover snaps to the nearest x of the first series, so at 2^19 bins in about 700 px a pointer near a tone reads a neighbouring bin, not the peak; the reduction reruns over every point on each render | Verified | `engine.ts:293-361, 415-432, 1160-1195` | U2a, U2b |
| E29 | PDF text is standard Helvetica through `asciiSafe`: Ω → "Ohm", √ → "sqrt", µ → "u", any other non-ASCII (f₀, Δ, β, ·, ×) → "?" | Verified | `exporters.ts:283-306` | E1 |
| E30 | PDF marker labels 7 pt, ticks 8 pt; SVG names "DejaVu Sans" (neither the site's font nor embedded); TikZ markers `\tiny`; no publication presets or 8 pt minimum | Verified | `exporters.ts:72, 157, 417, 441, 598` | E1 |
| E31 | TikZ reduces series to 1200 points by index over the whole array, ignoring the X limits and the log axis: on a log X the lowest decades of a 2^19-bin spectrum fall into one bucket of about 870 bins; matplotlib writes every point, so the two exports differ | Verified | `exporters.ts:493-527, 578` | E1 |
| E32 | Each format draws on its own (SVG, PDF, TikZ, matplotlib), only `layoutPlot` is shared, and nothing checks parity between formats | Verified | `exporters.ts:62, 296, 529, 613`; `fft.test.ts:330` | E1 |

## 6. Worker and performance

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E33 | Results are cloned, not transferred: each result carries 8 arrays of N/2+1 doubles (freqs, power, dBFS, dBV, dBm, ASD, NSD, cumulative noise), about 34 MB at N = 2^20; five are computed though one unit is shown; compare results keep them all | Verified | `dspWorker.ts:166-168`; `spectrum.ts:285-330` | P1 |
| E34 | No cancellation: an analysis runs to its end; a newer setting waits behind a 10 M-sample Welch; only `terminateFftWorker` stops it | Verified | `dspWorker.ts:133-176`; `client.ts:223-230` | P1 |
| E35 | The thread is chosen by `setup.n < 8192`, not by the record: a short N on a 10 M-sample record runs on the page, including the time plot over every row, a whole-record resample (E26) and the clip scan | Verified | `client.ts:179`; `analyze.ts:272-288, 908` | P1 |
| E36 | A long Welch copies the whole record (80 MB at 10 M samples) even when every sample is finite; stats, clip check, Welch and the time plot are four passes | Verified | `analyze.ts:306-345, 908` | P1 |
| E37 | A worker crash rejects pending requests with "falling back to main thread" but does not run them on the page. S0: the analysis is lost, since `FftTool.tsx:263-265` swallows the rejection (its comment "Fallback already handled inside runAnalysisAsync" is wrong): the wait ends and the plot keeps the previous result until the next setting, which runs on the page (`workerFailed`); the Coherent setup's fit shows "no signal" (`CoherentSetup.tsx:133`); a plotter send being received in the worker is neither ended (`receiver.bad()` is not called) nor listened for again on the page | Verified (S0) | `client.ts:101-108`; `FftTool.tsx:257-266` | P1 |
| E48 | A change to the band fields (or any setting that only changes what is integrated or reported) reruns the whole analysis, so on a 10 M-sample record every band edit is a full Welch (S2b's T2: 3.65 s of page work, slower than the numpy script). The spectrum should be cached by the settings that shape it (record, estimator, N, window, segments) and the band, conventions and reports recomputed from it | Measured | `docs/fft/notes-S2b.md` (T2) | P1 |

## 7. State, links and security

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E38 | Saved presets from `localStorage` skip `sanitizeSetup`: only id and name are checked, and the page spreads the stored setup into the analysis (unknown window, N of 10^12, strings reach `runAnalysis`). The `#s=` link path is solid (4 KiB, base64url, prototype keys stripped, allow-lists). S1a (SEC): `loadSavedPresets` returns window "evil<script>", n 1e12, fs "abc" and 1e6 harmonics as stored; all six hostile `#s=` links are rejected or sanitised. | Measured | `settings.ts:255-287, 317-331`; `FftTool.tsx:433` | A4 |
| E39 | Limits disagree between settings and engine: Kaiser β 24 vs 30, CZT points 4096 vs 8192, Welch segments 128 vs 64, overlap 0.9 vs 0.85, N up to 201 M rows vs 2^20 for one FFT; f0 hint, band and CZT f1/f2 are not checked against fs/2 A1a: `lib/dsp/limits.ts` holds Kaiser β (0–30), CZT points (64–8192), Welch segments (1–128) and overlap (0–0.9), N (16–2^20) and the window parameters, and both settings and engine clamp with it; the f0 hint, band and CZT f1/f2 against fs/2 are A4's. | Verified; **Fixed in part (A1a)** | `settings.ts:84, 117-135`; `windows.ts:174`; `spectrum.ts:163-164`; `fft.ts:344`; `analyze.ts:365, 858-866` | A1 (one limits module), A4 (say when a value is cut) |
| E47 | The Markdown results export writes the dataset and signal names as they are (`# Spectral Analysis — ${datasetName}`): a name with `<b>` or `<img …>` stays raw HTML in the file, and a `\|` or a newline would break its table; CSV, LaTeX and XML escape | Measured | `results.ts:138-140`;. S1a SEC "names" row | E2 |

## 8. Tests

51 tests in 5 files (`fft.test.ts` 17, `coherent.test.ts` 12, `windowView.test.ts` 9, `windowFacts.test.ts` 8,
`progress.test.ts` 5).

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E40 | The metric tests check wide ranges on the built-in presets (SNDR 70–75 dB, ENOB 11.4–12.2) and never an independent computation, so E10–E14 all pass. S1a: the harness (`scripts/harness/fft/`, `npm run check`) checks every budget against independent computations; the unit-test subset is A2b's. | Verified | `fft.test.ts:124-210` | S1, A2b |
| E41 | Windows are tested for three windows' CG and ENBW and Harris's figures, never against scipy's vectors (E1 passes); nothing for Kaiser, Gaussian, Tukey or Chebyshev shapes. S1a: A-WIN checks every window and parameter set against scipy in the harness. | Verified | `fft.test.ts:100-122`; `windowFacts.test.ts:25-70` | S1, A1 |
| E42 | Untested: WAV, SPICE raw (E20, E21), decimal-comma text (E22), resampling accuracy, the dBm/ASD/NSD scales, CZT amplitude, export parity, preset checks, the worker protocol and cancellation | Verified | `fft.test.ts:262-380` | S1, then each step |

## 9. Code health

| ID | Finding | Label | Evidence | Fix in |
|---|---|---|---|---|
| E43 | `engine.ts` (34.3 kB) and `analyze.ts` (32.9 kB) are near the 40 kB budget; `runAnalysis` is one function of about 720 lines; `parsers.ts` 28 kB, `exporters.ts` 26 kB A2b-1: `analyze.ts` split by stage (record, spectrumStage, tone, measure, twoTone, report, metricsList; the largest 14.7 kB, no function over 150 lines); `engine.ts` stays for U2a. | **Fixed (A2b-1)** for analyze.ts | `analyze.ts:236-952`; `engine.ts:364-728` | A2b (analyze), U2a (engine), A3/E1 remove parsers and exporters |
| E44 | DSP is duplicated with the plotter: `lib/plotter/spectrogram.ts` has its own FFT, `fftSliced.ts` a third radix-2; `lib/plotter/harmonics.ts` copies `foldFrequency`, `gcd`, both peak refiners and the harmonic table, and applies the Hann interpolation formula to rectangular spectra, so the two tools can disagree on f0 and THD. S1a (A-PLOTTER): the two tables agree to 1e-10 with Blackman–Harris, Hann and flat-top and on coherent records; on a non-coherent record with the rectangular window the plotter's f0 is 0.5 bin off and its THD 0.022 dB. A2b-1: `lib/plotter/harmonics.ts` measures with `lib/dsp/estimate.ts` and `lib/dsp/metrics.ts` (its refiners and table are gone); A-PLOTTER passes with zero difference. `miniFft.ts` is left for A2b-2. | Measured **Fixed in part (A1b)**: the three FFTs, `foldFrequency` and `gcd` are lib/dsp's (`spectrogram.ts` and `harmonics.ts` use `realFft`, the alignment's `xcorr.ts` the resumable `fftSmoothSl`, `fftSliced.ts` removed); the peak refiners and the harmonic table stay copied until A2b.; harmonics.ts **Fixed (A2b-1)** **Fixed (A2b-2)**: `miniFft.ts` transforms with `lib/dsp/fft.ts` (the same spectra within 2e-6 dB down to 150 dB under the peak) | `lib/plotter/harmonics.ts:83-160` (:155); `lib/plotter/spectrogram.ts:223-280`; `lib/plotter/fftSliced.ts:58`; `analyze.ts:88-150` | A1, A2b; also `lib/plotter/miniFft.ts` (the docked live spectrum), a fourth FFT copy found in A1b, moves to `lib/dsp/` in A2b |
| E45 | Dead code: `goertzel` and `refDft` only in tests; `WindowMetrics.freqBins/freqDb` only as a fallback; `void zp` A1a: `goertzel`, `refDft`, `freqBins`/`freqDb` and `void zp` removed (the FFT tests use a direct DFT of their own). | **Fixed (A1a)** | `fft.ts:301-333, 408-434`; `windows.ts:345-368`; `windowSpecs.ts:185` | A1 |

## Facts the steps need (engine)

- **Limits:** one FFT ≤ `MAX_FFT_N` = 2^20 (`analyze.ts:44`); Welch over any length, L a power of two above 65 536
  (`spectrum.ts:150-172`); CZT ≤ 8192 (`fft.ts:344`), settings ≤ 4096 (`settings.ts:131`); `MAX_ROWS` = 1.5 GiB / 8
  (`parsers.ts:18`, `lib/waveforms/limits.ts:51`); ≤ 512 columns; resampled output ≤ 2^20 (`timegrid.ts:138`);
  settings link ≤ 4 KiB; ≤ 20 saved presets; the worker holds the last 3 datasets (`client.ts:33`); N < 8192 runs on
  the page (`client.ts:179`); the tone fit runs on the page up to 131 072 samples (`client.ts:186`).
- **Formats read:** text (CSV, TSV, semicolons, whitespace, header detection, decimal comma, SPICE suffixes), `.npy`
  v1–3, `.wav` PCM 8/16/24/32 and float 32/64, SPICE `.raw` (real; ASCII or all-double binary), and through the
  plotter's readers Keysight `.bin`, Rigol `.wfm`, Tektronix `.wfm`/`.isf`/`.r3f`, LeCroy `.trc`, MATLAB v5 and v7.3,
  HDF5, TDMS, Parquet (`parsers.ts:227-638`); sends from the plotter (`data/handoff.ts`).
- **Exports:** figure PNG (≤ 4×), SVG, PDF (460.8 × 345.6 pt, Helvetica), TikZ/pgfplots, matplotlib ZIP; results CSV,
  JSON, LaTeX, Markdown; Compare CSV and LaTeX (`export/results.ts`).
- **Windows:** 13 and Auto (Auto = rectangular if the DFT is coherent, else 4-term Blackman–Harris): rectangular,
  Hann, Hamming, Blackman, Blackman–Harris 4, Nuttall, flat-top, Kaiser (β 14), Dolph–Chebyshev (100 dB), Gaussian,
  Tukey, Bartlett, Welch. **Estimators:** DFT, Welch (no, mean or linear detrend), CZT zoom. **Y units:** dBFS, dBV,
  dBm (50 Ω), ASD, NSD.
- **Metrics:** tone (bin, refined f, level, coherence), SNR, SINAD, THD (dB, %), THD+N, SFDR (dBc, dBFS), ENOB (with
  full-scale correction), harmonics 2–50 (default 10) folded across Nyquist zones, top 12 spurs, noise floor per bin,
  NSD, ASD, integrated noise, OSR, ideal quantisation floor, IMD2, IMD3, OIP3/IIP3, interleaving spurs (≤ 32
  channels), jitter bound, Walden and Schreier FoMs, record statistics, checks C1–C12 (`report.ts:86-232`).
- **Bins per tone:** first-null half width (rectangular 1, Hann family 2, Blackman 3, Blackman–Harris and Nuttall 4,
  flat-top 5; others from the response), 0 for a coherent rectangular record (`windows.ts:17-31, 330-335`).
