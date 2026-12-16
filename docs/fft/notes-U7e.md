# U7e: a kept band that hid the tone (and BL325)

milestones.md U7e (owner, 2026-12-09). **Done.** Decision D44; D7 and D37 amended.

## Examples own their setup

`activate` in `lib/fft/state/store.ts`: choosing a starter example (`source: 'preset'`) drops `EXAMPLE_OWN` (band, full
scale, bits, channels, two-tone mode) from `owned` before D18's `carrySetup`, so the example's own values apply (band
none, or ΔΣ's 0–80 kHz) and stop being the visitor's: a file opened next takes its own band too. Still one undo entry
(the same `openDataset`/`selectDataset`); fs and N keep D18's chips; window, estimator and conventions stay the
visitor's. Files keep D18. Unit test in `store.test.ts`.

## C16, the band leaves out the strongest tone

`bandCheck` in `lib/fft/metrics/report.ts`, first in the list: with a typed band, the largest bin past DC outside it is
more than 20 dB over the band's largest bin (the full spectrum, `bandBins` from the measurement). 20 dB rather than
"above it at all", so a band that leaves out a comparable blocker on purpose says nothing (D44). Params: `f`, `lo`,
`hi` (5 figures), `db`, and the numbers `toneHz`, `wideLo`, `wideHi`. Fixes (`checkFixes` in `lib/fft/checkFixes.ts`,
D37: each one setting that clears it): "Clear the band" (`band: null`) and "Widen the band to include the tone" (the
peak with its lobe, at least 3 bins, and 2 more, rounded outward to two figures, at most fs/2). The fix key takes no
parameter (`undoText` translates `what` alone), so the button shows the tone through its change ("Band 0–100770 →
0–320000") and the sentence names it. Words: EN "The band {lo} to {hi} leaves out the record's strongest tone, at
{f}, {db} dB above the band's largest peak: the tone measured is likely noise.", NB in `fftCheckTextNb.ts`.

On the owner's band 0–100.77 kHz the engine finds: 12-bit ADC 21.4 MHz (+103 dB, widen to 22 MHz), SPICE var-step
317 kHz (+80 dB, 370 kHz), Two-Tone 11.8 MHz (+116 dB, 12 MHz), 4-ch 29.93 MHz (+117 dB, 31 MHz); each fix clears it
and f₀ is right (unit test in `checkFixes.test.ts`). Non-coherent Audio and ΔΣ: no C16.

## BL325 in `lib/dsp/estimate.ts` (shared with the plotter)

Coherent now also needs `stands`: the peak bin over the floor by D11's `spurThreshold(ν, band bins, ENBW)` (one false
alarm in 1000 records). σ_δ is divided by √(ν/2) (one DFT: ν = 2, unchanged). Pure white noise was never called
coherent before either (fitToneBin puts a noise peak 0.2–0.33 bin off the grid; 0 of 480 readings at 60 seeds), so the
row that bites is the owner's kind: the var-step example under the band, where Hann and BH4 read the skirt as
"6 coherent". `npm run check`: every row unchanged but HOSTILE all-zeros (now C1 and C10 as a warning, no tone) and
the two new A-NOISE-COH rows. Unit tests: a 9 dB peak at δ −0.045 (seed 62) not coherent, at 30 dB coherent; σ_δ with ν 32.

## First load (B-JS)

The words first measured 251.61 kB. The checks' sentences, fixes and looks moved from `fftChecks.ts` into
`lib/ui/i18n/fftCheckText.ts` (+Nb), registered by `lib/ui/i18nRegister/fftCheckText.ts`, which ChecksList imports
after its first paint (`useCheckWords`, "Loading…" after 150 ms) and CompareDock imports statically:
**250.24 kB** (15 scripts), 1.2 kB of room.

## Harness

- Area `band` (`ui-band.mjs`): the owner's case and a file with the kept band; `fixCase` of ui-fixes.mjs exported.
- a11y's tab contrast now waits for the tab's transitions (`getAnimations()`), the cause of U7d's 2.59:1.

## Checks

- FFT `npm run check`: 474 PASS (472 + 2 A-NOISE-COH), 0 FAIL, 1 XFAIL (E2); every tone row unchanged.
- `npm run ui` whole: 391 PASS (385 + 6 in `band`), 0 FAIL. Its a11y tab row ran with the old measurement and passed;
  the new one alone (`A11Y_PARTS=tabs`): Light Theory border 5.14:1, every theme ≥ 3.
- Root `npm test`: 1050 pass, 0 fail (+4). The plotter's harness `npm run check`: 257 PASS, 0 FAIL.
- Both tsc configs and `npm run check:repo` clean; B-JS 250.24 kB.
- Left for later: BL326 (the band's edges in the undo words as raw hertz).
