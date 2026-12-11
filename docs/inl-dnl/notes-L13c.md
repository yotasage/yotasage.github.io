# INL & DNL analyser: notes of step L13c (Assumed full scale, D25)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules.md](modules.md), [modules-page.md](modules-page.md) and
[modules-harness.md](modules-harness.md).

## What was built

- **Engine**, `lib/inl/fullscale.ts`: `guessFullScale` takes a table of levels (code → value) and returns bits, full
  scale, zero, divisor (2ⁿ), the data's sign and a reason (a key and its numbers): bits from the code count (the highest
  code + 1 when the codes start at 0; log2 when a power of two, else the next whole bit), the LSB as the median of the
  steps that change bit 0 only (even → odd code, one code step apart; the best-fit LSB with fewer than two), full scale
  = 2ⁿ × LSB snapped to a common value within 0.5 % (`COMMON_FULL_SCALES` × 10^k) or rounded to 3 significant digits, the
  end within 1 % FS of 0 V anchored at 0 V (else the lowest code at its measured level, offset error 0 by construction).
  Every typed value (bits, full scale, zero, divisor) is used in place of its guess and the rest follows from it (a typed
  full scale keeps the 0 V anchor, so the zero moves with it).
- `resolveDiffIdeal`: the differential's line from the two sides' lines and the level relation of D22, N's own code =
  K + s·P's code (s = −1 mirror, +1 follow; K the median over the paired codes): slope qP − s·qN, zero zP − zN − qN·K,
  bits and divisor P's. When the slope cancels (follow with both sides rising) the differential's own levels are guessed.
  A typed P − N full scale or zero replaces the derived one.
- `linearity.ts`: `LinearitySettings.assume` (off by default for direct calls, so the numpy comparisons of
  check-linearity are unchanged; the core turns it on) and `typed`; `PairLinearitySettings.diffTyped`. A whole typed
  `ideal`/`diffIdeal` still wins. Results: `LinearityResult.idealUsed` and `PairLinearity.diffIdealUsed` (`ResolvedIdeal`:
  spec, `from` per value typed or assumed, `guess` with the typed values in place, `auto` with nothing typed),
  `LinearityTable.idealFrom` and `fullScaleFrom: 'assumed'`. The guess is made once per result from the pooled levels
  and used for the per-run tables, the normalised table and, through `linearityOfRecords`'s new fifth argument, the
  matched differential and the drift model's corrected table. The headline line stays terminal (D10). The protocol
  checks `assume`, `typed`, `diffTyped` and the new result fields.
- **Page**: the Linearity section's bits, full scale, zero and P − N fields show the guess as their automatic value,
  "assumed 6.25" (`NumField.autoText`), with the reason in the hint; notes `inl-ideal-assumed` (and `-diff` for a pair)
  say what was assumed and why, and that typing overrides it and Automatic goes back; each change is one undo entry. The
  offset and gain tiles appear whenever an ideal line exists and say "· assumed line" (`data-assumed`, the reason as
  tooltip), so the report's tiles do too; the report's setup lists each assumed line with its reason; the Codes table's
  column is "INL ideal (assumed)" and the Codes CSV/TSV header "INL ideal assumed from the data (LSB)". Sessions and kept
  settings store the typed values only (`IdealDraft` as before; `idealTyped` replaces `idealSpecs`).
- % FS (INL % FS, offset and gain % FS) now uses the assumed full scale when nothing is typed, as IEEE 1241 uses the
  nominal one; before L13c it was the measured span.

## The owner's numbers (A0.CSV, B0.CSV)

| | A | B | A − B (matched) |
|---|---|---|---|
| Bits, full scale | 6, 6.25 V | 6, 6.25 V | 6, 12.5 V |
| Bit-0 steps (median of 32) | 97.729 mV → 6.25467 V, snapped −0.075 % | 97.752 mV → 6.25611 V, snapped −0.098 % | from the sides, mirror, K = 63 |
| Anchor | code 63 at −0.004 mV → 0 V | code 63 at +0.073 mV → 0 V | — |
| Zero (code 0) | −6.15234375 V | −6.15234375 V | −6.15234375 V |
| Offset at code 0 | +93.24 mV (+1.49 % FS) | +92.48 mV (+1.48 % FS) | +93.16 mV (+0.75 % FS) |
| Gain error | −0.955 LSB (−1.49 % FS) | −0.946 LSB (−1.48 % FS) | −0.951 LSB (−1.49 % FS) |

The median of all 32 bit-0 steps (97.73 mV) is a little below the 97.78–97.83 mV of the three steps test-files.md
names; both snap to 6.25 V. On the page's example the guess is 6 bits and 6.13 V (95.72 mV × 64 = 6.126 V, no common
value within 0.5 %, so rounded).

## Harness

- `npm run check` (check-linearity.mjs): prints the guess for A, B and A − B with the reason and the offset and gain
  errors, and asserts 6 bits, 6.25 V, code 63 anchored at 0 V, zero −6.15234375 V and 12.5 V for the differential. All
  checks pass.
- `npm run ui -- --area settings` (ui-settings.mjs): on the example and the owner's logs the fields show "assumed",
  the gain and offset tiles say "assumed line", the ideal line needs nothing typed, a typed full scale (6.155 V,
  owner 6.4 V) changes the gain error (owner −0.955 → −2.409 LSB), undo, redo, Automatic and undo after it; owner: the
  automatic values are 6, 6.25, −6.15234375 and P − N 12.5. 31 checks pass.
- Unit tests `fullscale.test.ts` (7), a protocol test of the new result fields, a tables test of the column header.

## Leftovers

- BL299: typed ideal values per side of a pair (P and N share one set now), a guess of the divisor 2ⁿ − 1, a mid-scale
  anchor for bipolar DACs.
- BL400: a way to leave the ideal line out entirely (% FS from the measured span as before).
