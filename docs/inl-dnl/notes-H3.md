# Notes from step H3: the headline strip's checks and the end of phase 6

Step H3 of [milestones-3.md](milestones-3.md) (D40–D48; [notes-H0.md](notes-H0.md) §7). The new area is `headhome`
([modules-harness.md](modules-harness.md), `scripts/harness/inl/ui-headhome.mjs`); area `headline` keeps H2a–H2c's checks.

## Found and fixed

- **A limit the value rounds onto** (seen by the coordinator in h2c-compare-1440.png): the offset tile said "Fail · ≤
  0.477 LSB" beside the value 0.477 (the owner's A0/B0 offset is 0.4770018 LSB; the harness typed the shown text as the
  limit). Now, when the value as shown and the limit's text read the other way than the verdict (a failing value that
  looks within, or a passing one that looks over), the sub-line compares them with the digits that decide it: "Fail ·
  0.477002 > 0.477 LSB", the whole words "Limit ≤ 0.477 LSB; the value is 0.477002 LSB" (NB "Grense …; verdien er …").
  `limitEdge` in lib/inl/headline/view.ts takes the value's decimals as shown in the limit's unit (a volt value shown in
  mV has three more; another unit: the bound's own decimals) and adds decimals until the rounded value agrees with the
  verdict and differs from the bound. A value exactly at a "≤" limit passes with the plain limit. Checked by a unit test
  (the rule, a negative bound, the pair's offset at its number, at its shown text, a hair under and half way, NB) and
  in ui-headedit.mjs on A0/B0 (the shown text, a hair under, half way: all three read apart, each with the verdict's
  sign and two different numbers).
- **Shots:** area `shots` counted screen-reader-only text (H2c's whole words in a 1 px clipped span) as cut; it now
  skips 1 px boxes. Nothing else needed a fix.

## One home (area `headhome`)

Six strips (By source, DAC static, ADC static, Production, Custom with every figure of the kind in its last unit,
Custom in the middle unit) on A − B, A and B of the owner's A0/B0, and on the ADC fixture's adc-sine and adc-code
(histograms), adc-sine typed as a ramp and adc-in linked to adc-code as a stepped test, in EN and NB; then the meter
view under By source and Custom on each source: **112 strips, 1062 tiles, 620 presses**. Every tile equals its row's
value text, or in % FS or V the named part of its sub-line, with `data-number` the row's `data-value`, `data-pct` or
`data-v`; every "—" is no button and says why; every press (the rail closed before each strip's first) flashed exactly
its row with the focus there, also in the meter view. No fault found.

## D42 at every width (EN and NB the same)

| Size | Strip shown | Collapsed | One panel closed | Seven tiles, a limit, a Δ |
|---|---|---|---|---|
| 1440×900 (both panels, note closed) | 46.3 % (≥ 45) | 51.4 % (≥ 50) | 61.5 % (≥ 55) | 46.3 % |
| 1280×800 (note closed) | 43.2 % | 48.7 % | | 43.2 % |
| 1024×768 (note closed) | 53.9 % | 61.2 % | | 53.9 % |
| 390×844 on arrival | 62.8 % (≥ 60) | | | 62.8 % |

With seven tiles, an offset limit and a reference, the strip keeps 76 px (73 on a phone), no label, value or sub-line
is cut at any of the four sizes, and the page is no wider: the row scrolls (notes-H2c's "six fit 868 px" still holds
only for the default).

## BL449

Log A compared with A − B, then Unpair: the reference, its "Δ … ✕" chip and every Δ go, and the toolbar says "The
headline no longer compares with A − B: it is not open." BL449 is closed (moved to docs/backlog/done.md). The page has
no way to close a single log, so unpairing is the only way a source goes away within one set of logs.

## Shots

Area `shots` (124 checks) with a tenth sheet: the strip compared with A and two limits, and the meter view, in Light,
Dark and High Contrast at 1440×900, and the meter view at 390×844 in Dark. Sheets 1–5 and 10 were looked at, downscaled:
the strip at every width, theme and language reads whole (on a phone two tiles and the "›"), Pass and Fail are
readable in the three themes, the meter view fills the stage. Nothing to backlog.

## Counts at the end

- Whole `npm run ui`: **1320 PASS**, 0 FAIL (1030 at H2c; area `headhome` has 290, area `headline` 82).
- Area `shots`: 124 PASS, ten sheets.
- B-JS **119.0 kB** of 120 (118.9 at H2c: the status note's clause; the edge words are in the strip's chunk).
- `npm test` (1021 tests; the plotter's timing test `sliced.test.ts` failed once at 11.6 ms under the ui run's load and
  passed alone), `npm run typecheck`, `npm run check:repo`, the harness's `npm run check` and `npm run verify` pass.
- The status note's details name the configurable headline and "about 1,300 checks of the page in a browser".

## Left for the owner

Their test of phases 5 and 6 before the merge into `main`; V0's five defaults (notes-V0.md §8); D41's presets as
taken defaults (H0's Q3). Nothing new backlogged in H3; BL442–BL448 stay open.
