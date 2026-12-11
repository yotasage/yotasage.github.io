# U7d: Welch levels and frequency, and the Two-Tone tones (BL320, BL321)

milestones.md U7d (Checkpoint 2 and the owner, 2026-12-09). **Done.** Cause and fix: [notes-U7d-research.md](notes-U7d-research.md).

## BL320 and BL321: one line in the shared estimate

`estimateTone` in `lib/dsp/estimate.ts` calls a tone coherent only when its one-bin loss is small too:
`(byLeak || byOffset) && leak <= 0.01 && kr >= 1` (1 − sinc²δ ≤ 1 %, |δ| ≤ 0.0551 bin). D7's leakage branch bounded the
leakage against the total noise only, so a tone under it (T2: −16.5 dB) passed at any δ and was read at the integer bin
from one rectangular bin. The plotter's harmonic table calls the same function, so its spectrum changes the same way
(A-PLOTTER unchanged, the plotter's harness 257 PASS). New unit test `lib/dsp/estimate.test.ts`: −16.5 dB at δ 0.23 is
not coherent and its f0 is the sine fit's; at δ 0 it is coherent (fails on the old rule).

What moved in `npm run check` (old rule vs new, every tone row unchanged): A-DENS ∫ 10–100 kHz −0.0059 → −0.0068 dB,
CUR rows in the 4th digit, and the golden `FIG welch1M int log` (its "tone" is noise-white-1M's largest noise bin,
no longer called coherent; y max 9.990897e-4 → 9.990837e-4, 6e-6 relative), rewritten with `--write-fig-golden` for
that case only (the other cases' entries kept byte for byte).

## The rows (accuracy.md §4)

`scripts/harness/fft/check-welch.mjs` (group `welch`, run with `tone`), fixtures `WELCH_FIXTURES` in
`fixtures/families.mjs` (not in `FIXTURES`: no Python or MATLAB reference reads them). 2^20 samples in 32 segments of
62 500 (df 16 Hz, asserted against `welchLayout`) reproduce the faults: on the old rule 7 of the 11 rows fail (Auto weak
δ 0.23 −0.73 dB −0.23 bin; one DFT −0.90 dB). Now: A-WELCH-TONE weak within +0.054 dB and 0.0003 bin for Auto, Hann and
BH4 at δ 0, 0.23, 0.5, strong within 1.2e-4 dB; A-LEVEL-LOW −0.103 (Auto), −0.106 (Hann), −0.061 dB (BH4), +0.0047 bin;
A-WELCH-COH 6 of 27 readings coherent, all at δ 0; the Cycles row's words.

## Welch's cycles row

On a Welch estimate the row reads "Cycles per segment (M)" / "Perioder per segment (M)" (`fft.m.cyclesSegment`), the
strip's tile is named so (the row's key) with the sub-line "Cycles of f₀ in one segment". C1's
sentence still says "in the record": BL323.

## The Two-Tone example's tones

`lib/fft/tonePair.ts` (types only, so the first load is unchanged): f₁ the lower, f₂ the upper of `tone` and
`secondTone`. The rail's M-FUND row is "Lower tone (f₁)" / "Nedre tone (f₁)" with f₁'s level; M-IMD's sub-line names
f₂; the strip's tiles are named f₁ and "Level of f₁" / "Nivå for f₁" (`tileName` swaps f₀ for f₁ in the figure's own
words, no new first-load key), each tile's value its row's (D35); the plot's callouts and the Markers tab show f1 and f2
(f₁, f₂) and the four IMD products the engine measures (`IM0`–`IM3`, labelled "f2 − f1", "f1 + f2", "2f1 − f2",
"2f2 − f1") in place of H2–H8. B-JS: a shared `tonePair` module in the first load re-split two chunks (+0.3 kB, 251.6);
the Markers tab writes the rule out instead and the tile names reuse existing words: 251.4 kB. Exports follow (they take the rail's labels and the
figure). Unit test `lib/fft/tonePair.test.ts`: f₁ = 919/8192 × 100 MHz, f₂ = 967/8192 × 100 MHz, no H2–H8 mark, one
tone with two-tone mode off keeps f₀ and its harmonics. The rail's harmonic rows and THD in two-tone mode: BL324.

## Checks

- `npm run check`: 472 PASS (461 + the 11 new rows), 0 FAIL, 1 XFAIL (E2); every tone row as before.
- `npm test`: 1046 pass, 0 fail (+2 estimate, +4 Two-Tone). The plotter's harness `npm run check`: 257 PASS, 0 FAIL.
- `npm run ui`: the first whole run 384 PASS and 1 FAIL, a11y's Analyzer · Theory tab contrast (light Theory border
  2.59, a reading mid-transition: no style changed); `--area=a11y` alone 59 PASS, 0 FAIL; the whole run after the B-JS
  trims 385 PASS, 0 FAIL.
- B-JS 251.4 kB of 251.5 (251.3 before). Both tsc configs and `npm run check:repo` clean.
- Bench T2 (`--task=T2 --runs=1`): the spur −93.52 dBV (truth −93.47; was −94.28), 4/4 right; its frequency reads
  "234.57 kHz" (+2.2 Hz from the 5 digits shown, as before the fix). The engine on the same record: 234 567.797 Hz
  (−0.003 Hz; was 234 567.06), 29.81 µVpk, Kaiser, "72 059.2 non-coherent" under "Cycles per segment (M)".
