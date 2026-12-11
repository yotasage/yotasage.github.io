# Notes from step V6c: one-code charts (page)

Step V6c of [milestones-2.md](milestones-2.md), from the owner's test on 2026-12-09: on Drift "only a single code is
shown but it is not clear and easy to change which code is plotted". Module lines in [modules-page.md](modules-page.md)
and [modules-harness.md](modules-harness.md); the rule in [ux.md](ux.md), one paragraph in [howto.md](howto.md).

## What changed

- **A head above the chart** (components/Inl/CodeSelector.tsx) on Drift, Averaging and Auxiliary: the chart's title and
  its code selector in one 28 px row, "Code ◀ 37 ▶ · the largest run-to-run spread", then the suggestion's button.
  ◀ ▶ step through the codes with data for that chart only (Drift: the codes with levels; Averaging: codes with an
  Allan series; Auxiliary: codes with visits); the field takes a typed code (Enter; ↑/↓ step; Esc reverts) and refuses
  a word or a code without data with the reason under it (`inl-code-error`, gone after 6 s or the next change). The
  reason is picked, the largest run-to-run spread (Drift), mid-scale (Averaging, Auxiliary) or the first code with
  data (Drift with fewer than two runs). The suggestion's button: Drift "Largest spread" (`inl-code-spread`),
  Averaging and Auxiliary "Mid-scale" (`inl-code-mid`), disabled while the suggestion shows.
- **Why a head, not the strip**: at 1280 px the strip had about 73 px free on Drift (tabs 347, More 44, view tools
  207, export 33 of 748), and the smallest useful selector is about 180 px, so in the strip it took the strip to two
  rows. The head costs the chart 28 px of height on these three charts only.
- **Page Up / Page Down** on the chart (handled on `.chartBody`, not in a field) step the code; key map row
  `chart-code` (PgUp, PgDn), words `inl.keys.chart-code`.
- **One pick**: every change calls ResultCharts' `pickCodeAt`, the same `onPick` a click on INL makes, so INL and DNL
  follow, the `inl-pick` chip shows it, Escape clears it and the session file keeps it as before (the pick is not an
  undo entry today, and still is not). The suggestion's button sets the pick to the suggested code.
- **Titles in exports**: on screen the head is the title; a figure export of Averaging and Auxiliary now has "Code 32"
  above the plot (`AllanWords.title`, the aux words' `title`, both optional: without one the plot keeps its place, so
  the goldens are unchanged). Drift's drawn title ("Code 22: 2 visits of A") is as before.
- **Checks**: area `codesel` (ui-codesel.mjs), 41 checks; the shot `scripts/harness/inl/out/v6c-drift-selector.png`.

## Numbers

Area codesel: every check passes (on the example: Drift's suggestion code 22, Averaging's mid-scale 32; Auxiliary on
`?inlFixture=drift` with T: 15). At 1280×800, EN and NB, the strip stays 32 px and the head 28 px on Drift and
Averaging. The whole `npm run ui`: 928 PASS, 0 FAIL in 20 areas (888 at V6b). `npm test` (1000 pass), `npm run
typecheck`, `npm run check:repo` and `npm run verify` pass. The harness `npm run check`: goldens unchanged, every check
but B-SETTING, at 102 and 103 ms against 100 in two full runs; `--only core` twice gave 99.2 and 88.0 ms (pass). The
core is not changed by V6c (only the chart builders' optional title in lib/inl/chart/), so this is the machine's
load, as at V6a and V6b.

## For later

- BL439: a step of ten (Shift+Page Up/Down) and a jump to the code of the largest |INL| or |DNL| for logs with
  thousands of codes.
- The Drift chart's own ←/→ still step codes (as before V6c), Averaging's and Auxiliary's ←/→ step points; Page Up/Down
  are the one key pair that steps the code on all three.
