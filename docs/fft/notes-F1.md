# F1: a band change on a long Welch record, and B-SETTING (BL342, BL346)

Step F1 after Checkpoint 3 ([coordinator.md](coordinator.md)). Measured first, in Node on the harness's own fixtures with
`performance.now()` marks between the analysis's stages (taken out again), then in Edge through `npm run perf` and
`npm run bench` against `next start` on 3029, each timing on a quiet machine (CPU load under 20 % before it).

## BL342: the band's upper edge on T2 (10 M samples, Welch 64 segments, Auto)

**Cause.** Not D46's probe (0 probes ran again) and not the cache: Auto's pick changed. T2's record is white noise with
one spur at 234.57 kHz. With no band, and with f1 = 10 Hz, Auto sizes the window for the spur (Kaiser β 5.99). With
f2 = 100 kHz the spur is outside the band, so the band's "tone" is its largest noise bin, and D8 picked β 2.2 for it
(2.22 at 200 kHz): a new window, so a new Welch over 10 M samples (610 ms in Node, 0.73 s on the page). At Checkpoint 2
the same edit took 0.08 s only because the spur and the band's noise were both called coherent then (rectangular both
times; BL321, BL325 fixed that in U7d and U7e), as CP2's code run on the same file shows.

**Fix (D47, the coordinator's decision, refines D8).** When the band's peak does not stand out from the band's noise by
D11's spur factor (`standsOut`, the test `probeUnsure` already made first), Auto picks its window from the first pass's
tone estimate over the whole record (no band), kept in the record's stage cache by the pass's key and the typed f0
(`toneOf`). That tone's leakage reaches the band whatever its edges, so it is the right tone to size the window for.
The measurement still reads the band's own peak. With no band, or a band holding a tone that stands out, nothing
changes. D46's probe rule runs on whichever estimate drives the pick.

**How often the band changes Auto's choice on the fixtures.** In the FFT check, 2 analyses run Auto with a band. One
has a tone that stands out in the band (no change). The other is the var-step example with the band 0–100.77 kHz (row
A-NOISE-COH "skirt in a band"). Its band holds only the 317 kHz tone's skirt, and its window goes from Kaiser β 1.58
(picked from the skirt) to β 16.02 (picked from the tone). No check row's value changed: the check's verbose output is
the same line for line as before F1, timings aside. On T2 the choice no longer changes between f1 and f2 (β 5.99 kept).

| T2, band f2 = 100 kHz | before | after |
|---|---|---|
| Node, the analysis | 610 ms (1 Welch) | 55 ms (0 transforms) |
| page (`npm run bench`, 3 single runs) | 0.73 s (CP3, 3 of 3) | 0.11, 0.12, 0.11 s |
| T2 page work, median of 3 | 2.19 s | 1.55 s (numpy 1.60 s) |

Unit test (core.test.ts, "a band of noise alone keeps Auto's window…"): T2 in small (2^19 samples, 32 segments, a
spur outside the bands 10 Hz–100 kHz and 10 Hz–200 kHz). The test checks that there is no new transform, the open's
β is kept, the band's own peak is measured, and the result is the same without the cache. It fails before the fix
(9 transforms against 8) and passes after it.

## BL346: B-SETTING (Hann → Blackman–Harris on the 2^20-point DFT of the coherent 16-bit tone)

**What did not change since CP2.** In Node, CP2's code (88ecdf79, from `git archive`) and HEAD give the same stage
times for the page's sequence. The worker's folder hardly changed. The browser's runs are bimodal. In a fast run every
part of the measurement is near its optimised time. In a slow run the worker has not yet optimised it. The measured
analysis is the worker's fifth, on a fresh page.

Stage times of the measured analysis in Edge (ms; marks from the worker; 7 runs, quiet machine):

| stage | before: fast run | before: slow runs | after (all 7) |
|---|---|---|---|
| transform (window, FFT, power) | 61 | 41–68 | 43–58 |
| tone estimate (sine fit) | 22 | 26–39 | 22–34 |
| floor, local floor, spurs | 25 | 47–54 | 48–67 |
| account (noise, SNR, **leakage left**) | 11 | **58–92** | **19–31** |
| worker total (with the marks) | 138 | 214–280 | 157–221 |

**Cause.** The leakage the fitted tone leaves in the noise bins (`leakageLeft` in lib/dsp/metrics.ts, inside
`account`) was one loop over the 524 288 band bins with two modulos per bin. It runs once per analysis, so the worker
often ran it before optimising it. Under Node's baseline tier alone it takes about 75–100 ms.

**Fix (speed only).** The sum runs in chunks of 4 096 bins through two small functions (`leakFitChunk`,
`leakPowerChunk`), each walking the two image indices from its first bin instead of two modulos per bin. It adds the
same terms in the same order, so no number changes. The FFT check's verbose output is identical apart from timings, and
`npm test` passes. No exported signature changed. The other stages vary less between fast
and slow runs and were left as they are.

| B-SETTING, 7 runs, quiet machine | median | worker | page | runs |
|---|---|---|---|---|
| before (e1c73b6e) | 238 ms | 222 ms | 16 ms | 153–300 ms |
| after the modulos alone | 236 ms | 216 ms | 20 ms | 173–318 ms |
| after (chunks) | 165 ms | 142 ms | 23 ms | 148–258 ms |

One run of the seven was still over 250 ms (258 ms; a slow worker in the other stages).

## Checks

FFT `npm run check` 788 PASS, 0 FAIL, 0 XFAIL. `npm test` 1239 of 1239 (1 new). `npm run ui` areas waits, auto and band
57 PASS, 0 FAIL. The whole `npm run ui` 711 PASS, 2 FAIL: area report's wait and its "en" flow timed out on a click
after 20 minutes of the run, and area report alone then passed 27 PASS, 0 FAIL. `npm run verify` passes. The perf
breakdown used temporary marks, which are gone; perf.mjs is unchanged. docs/fft/modules.md is 40 951 B against the
40 960 B budget (it was 40 953 B): its next change needs a split.
