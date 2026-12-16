# FFT tool: notes from S1a (harness, fixtures, references, the accuracy table)

S1 was split into S1a (this step: engine checks, Node and Python only) and S1b (`npm run ui` with the moved FFT
scripts, `npm run perf` and its baseline). Commit on `fft`; files in [modules-harness.md](modules-harness.md),
fixtures and references in [test-files.md](test-files.md).

## 1. What was built

- `scripts/harness/fft/` with its own `package.json` (`tsx` ^4.19, `playwright-core` 1.65.0 pinned as the plotter's,
  `axe-core` ^4.10; Q2), lock file committed, `node_modules/`, `out/`, `fixtures/out/` ignored. Scripts: `check`,
  `fixtures`, `refs`; `ui` and `perf` print "comes in S1b", `shots`, `bench`, `recheck` "comes in S2".
- `fixtures/families.mjs`: every family of accuracy.md §3 (31 fixtures, one slow: `noise-white-10M` under `--all`),
  truths computed from the samples as made. `fixtures/generate.mjs` writes them with JSON sidecars for the references.
- References committed as small JSON (numbers only): `ref/windows.json` (31.8 kB, the largest), `fft.json` (7.5 kB),
  `metrics.json` (29.8 kB), `matlab.json` (3.4 kB). Whole vectors and spectra are replaced by sampled values and
  random projections with weights from a counter-based generator that Python reproduces bit for bit (`h32`/`u01` in
  `lib.mjs` and `refcommon.py`), so 65 535-point windows and 2^20-point spectra fit in a few kB.
- `ref-metrics.py` implements accuracy.md §1 as written (D8 bins from the window's DTFT above the floor − 10 dB,
  D9 noise fill, folded harmonics with overlaps left out, SFDR by peak bin) plus IEEE 1057 3- and 4-parameter fits.
  `ref-matlab.m` runs `snr(x, fs, 6)`, `sinad`, `thd(x, fs, 6)`, `sfdr`, `toi` (R2023a, toolbox 9.2; under a minute).
- `check.mjs` (+ `check-dsp.mjs`, `check-tone.mjs`, `check-misc.mjs`) prints one table; every A-budget has a row
  (a budget without one fails the run). About 9 s (`--all` 9.3 s). Exit 1 only on FAIL.

## 2. The A-table (trimmed; `npm run check` prints all 307 rows)

Counts: **PASS 181, XFAIL 95, FAIL 0, XPASS 0, NOTE 31, SKIP 0**. Expected failures by finding or step: E1 ×9, E9 ×9,
E46 ×3, E2 ×1, E6 ×12, E10 ×13, E11 ×20, E12 ×1, E13 ×4, E16 ×11, E20, E22, E26, E38, E44, E47 ×1 each, A2a ×2,
A2b ×2, A3 ×1, step E2 ×1.

| Budget | Rows (P / XF / note) | Sample row |
|---|---|---|
| A-WIN | 17 / 10 | Hann 1.7e-16 PASS; Chebyshev 100 dB 0.31 at N = 7 XFAIL E1; Kaiser 2–9e-9 XFAIL E9 |
| A-FACTS | 23 / 12 / 6 | Kaiser β 14 sidelobe −110.5 vs numpy −105.9 XFAIL E46; "metrics vs view" XFAIL E2; 6 Harris NOTEs |
| A-FFT | 18 / 0 | every length within 2e-15 rms (budget 1e-13·log2 N); prime 2^20 + 7 in 1.1 s |
| A-SNR-C | 8 / 0 | `tone-coh-16` 97.594 vs 97.594; ENOB within 1e-4 bit on all eight |
| A-SNR-NC | 5 / 10 | δ 1e-4 at 96 dB: 74.80 XFAIL E10; δ 0.5: 86.02 XFAIL E11; δ 0.01 at 96 dB and every 60 dB one pass |
| A-SNR-W | 1 / 12 | Kaiser β 14 95.9 PASS; Blackman–Harris 86.0 / 88.8 XFAIL E11 |
| A-HARM | 13 / 0 | H2–H9 (−60…−130 dBc, five aliased) within 2e-10 dB; spur at bin 5000; `tone-overlap` flagged, THD right |
| A-NOSPUR | 2 / 4 | coherent agree; Auto 89.3 vs peak-bin 118.6, Hamming 41.6 vs 61.1 XFAIL E13 |
| A-F0 | 2 / 13 | rectangular, Hann 7e-6 bin; flat-top 0.14 bin XFAIL E16; hint XFAIL E12; sine fit XFAIL A2b |
| A-SINE | 0 / 1 | XFAIL A2b (numpy's fit meets the budget: REF rows) |
| A-DENS | 12 / 0 | white NSD −117.00 vs −116.99; pink decades within 0.03 dB; Y units exact (0 difference) |
| A-LEVEL | 1 / 12 | rectangular 0.00 dBFS and −3.920 at δ 0.5 PASS; Blackman–Harris −3.02 dBFS XFAIL E6 |
| A-IMD | 3 / 0 | IMD3 −80.000, IMD2 −90.000, OIP3 43.000 dBm |
| A-RESAMPLE | 2 / 1 | level within 1e-7 dB, aliases −124.6 dBc; 2^21 → 2^20 samples XFAIL E26 |
| A-MATLAB | 13 / 13 / 23 | SNR, SINAD on coherent tones within 0.1 dB; non-coherent XFAIL E10/E11; THD/SFDR under the noise NOTE |
| A-PLOTTER | 1 / 1 | coherent agree; non-coherent rectangular: plotter f0 0.5 bin off XFAIL E44 |
| A-READ | 4 / 3 | CSV, `.npy`, `.wav` f32/PCM16 bit-identical; decimal comma E22, LTspice E20, other formats A3 |
| A-EXPORT | 0 / 1 | CSV writes `String(value)`, not the shown string: XFAIL step E2 |
| A-ILV* | 5 / 0 | 4-way interleaving spurs within 4e-12 dB (no §4 budget yet: ±0.1 dB used; A2a adds one) |
| REF | 44 / 0 / 2 | numpy against the truth: SNR/SINAD within 0.09 dB, 4-parameter fits within 1e-5 bin |
| HOSTILE | 9 | NaN, Inf, constant, zeros, N = 1, 2, 3, 8191, 2^22 + 1: no crash, checks printed |
| SEC | 1 / 2 | presets XFAIL E38; six hostile links rejected or sanitised PASS; Markdown names XFAIL E47 |

**E10 reproduces exactly** (74.80, 60.85, 55.74 dB against the finding's 74.8, 60.8, 55.7). **E11 within about 1 dB**
for Blackman–Harris (86.0 vs 86.9), Nuttall (82.1 vs 83.0), flat-top (79.6 vs 80.5), Blackman (55.0 vs 55.8),
Hamming (31.5 vs 32.5) and Kaiser (95.9 vs 96.1) at δ = 0.5; Hann reads 33.0 at δ 0.5 and 37.8 at δ 0.25 (35.0 in the
finding: the review's δ was in between), and Chebyshev 55.6 against 66.8: its equiripple sidelobes are summed over
N/2 bins, so its cap falls by 10·log10 of the record length ratio (the review's N was 8192, here 65 536).

**MATLAB against numpy:** SNR and SINAD agree within 0.11 dB on every noisy fixture (worst `tone-coh-8`), and both
within 0.09 dB of the truth (MATLAB's 6-harmonic SNR on `tone-coh-12-m60` differs by its harmonic count).

## 3. Surprises

- **New E46:** `windowFacts.ts` misses Kaiser's first null from β ≈ 14 (nulls at √(k² + (β/π)²) crowd together): first
  null 4.885 instead of 4.567 bins, highest sidelobe −110.5 instead of −105.9 dB. A1.
- **New E47:** the Markdown results export writes names raw (`<b>` stays HTML). Step E2 (results and the report).
- **The FFT itself is accurate:** every length, primes included, within 2e-15 of numpy. E3 is a speed finding only.
- **The plotter's harmonic table equals the FFT tool's** for Blackman–Harris, Hann and flat-top; they differ only on
  non-coherent rectangular records (E44's Hann formula on rectangular spectra).
- **Harris's Table 1** (typed from memory into `check-dsp.mjs`) differs from the exact DTFT for Hamming's scalloping
  (1.78 vs 1.751), Blackman's widths, Blackman–Harris's 6 dB width, Bartlett's 6 dB width and every Gaussian figure;
  numpy and the tool agree with each other, so these are NOTE rows. **A2a should check them against the paper** (the
  Gaussian rows may use another α definition). The budget is enforced against numpy's DTFT.
- The windowed noise estimate scatters by about 0.1 dB at N = 8192 (fewer effective samples under a window), more
  than A-SNR-NC's ±0.2 dB allows for a reference: `tone-nc` uses N = 65 536 (scatter ≤ 0.09 dB in the REF rows).
- The tool's worst "spur" next to a non-coherent tone is the leakage skirt, so A-RESAMPLE's alias row measures the
  largest bin more than 50 bins from the tone itself (−124.6 dBc) instead of the tool's spur (−89.6 dBc, E13).
- MATLAB's `snr` reads 88.5 dB on `tone-harm` (noise-free, one −95 dBc spur and H7–H9) where the definition gives
  94.85 (tool and numpy): XFAIL A2a, to be explained from MATLAB's documentation.
- `python -E -P` keeps the script folder off `sys.path`: each reference script adds its own folder for `refcommon.py`.
  `ref-matlab.m` is not a valid MATLAB identifier, so `refs.mjs` runs it as `eval(fileread(...))`.
- The Bash tool on this workstation collapses `\\` in inline Python; scripts with backslashes go in files.

## 4. For S1b, A1 and A2b

- **XFAIL bookkeeping:** `check-tone.mjs` `XF` (by budget, then fixture or window), `check-misc.mjs` `XF_*`, and inline
  in `check-dsp.mjs` (Chebyshev → E1, Kaiser → E9 or E46) and for single rows (E12, E26, E38, E44, E20, E22, A2b, A3,
  step E2). A fix shows as XPASS (printed with `!!`, not a failure): remove the entry then.
- **A1** turns A-WIN Chebyshev and Kaiser, A-FACTS Kaiser (E46) and "metrics vs view" (E2: the row checks whether
  `windows.ts` still exports `computeWindowMetrics`) green. If `lib/dsp/` replaces the imports, change the three
  `import … from '../../../lib/fft/dsp/…'` lines in `check-dsp.mjs` and `check-tone.mjs`.
- **A2b** owns E6 (A-LEVEL reads `max(spectrum.dbfs)`: amplitude scaling makes it pass), E10/E11 (A-SNR-NC/-W,
  A-MATLAB), E13, E16, E12, and the A-SINE and A-F0 "sine fit" rows, which are fixed XFAIL rows today: replace them
  with checks of the new fit's A, offset, f0 and SINAD against `fx.truth` (budgets in the REF rows' code). A-SNR-W
  accepts a check `{ id: 'leakage-limited', params: { limitDb } }` within 1 dB of the measured SNR. A-DENS reads
  `spectrum.power` as noise-correct power per bin; if D6 changes what `power` holds, read the NSD array instead.
- **A2a:** the 6 Harris NOTEs, MATLAB's `tone-harm` and `tone-coh-12-m60` SNR, the THD/SFDR NOTE rows (harmonics under
  the noise), and a §4 budget for the interleaving spurs (rows `A-ILV*` use ±0.1 dB).
- **S1b:** `npm run ui` and `npm run perf` replace the placeholders; the A-table helpers in `lib.mjs` are for engine
  rows; the plotter's `ui-lib.mjs` is the pattern for browser rows. Port 3029.
- `npm run refs` regenerates every reference (Python about 15 s, MATLAB under a minute); a changed fixture without new
  references fails its REF row. MATLAB is found at its R2023a path or `MATLAB=<path>`.
- Processes: none left running (the MATLAB and `npm run verify` runs ended).
