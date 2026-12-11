# Notes from step V6a: polish and docs (page)

Step V6a of [milestones-2.md](milestones-2.md) (the coordinator's split of V6). Module lines in
[modules-page.md](modules-page.md), [modules-page-view.md](modules-page-view.md), [modules-charts.md](modules-charts.md)
and [modules-harness.md](modules-harness.md); the rules in [design.md](design.md), [ux.md](ux.md) and
[howto.md](howto.md).

## What changed

- **The strip wraps** (styles/InlResults.module.css `.chartBar`, `.chartTabs`): one 32 px row at 1280 px and up (EN and
  NB, area studio as before); narrower, `flex-wrap` puts what does not fit on the next row (2 px apart) instead of
  scrolling it off screen. The tabs are a scroller of their own (`max-width: 100%`), so a tab row wider than the stage
  scrolls sideways alone. At 390 px the strip is two rows (58 px): the tabs, then Show ▾, the note, the view tools,
  Notes ▾, Traces ▾ and the export. The phone's R14 check still holds (chart 315 px ≥ 290).
- **The Sweep's controls in one place each**: its pair traces (A − B, P, N, (A + B)/2) are the Sweep kind's looks, so
  the legend and Traces ▾ show and hide them; the old check box row is gone. P, N and the common mode are hidden until
  shown (plotLooks.ts `DEFAULT_HIDDEN`; plotState.ts keeps a shown one as `TraceStyle.shown`); a hidden pair trace has
  no lane and is listed in the legend and Traces ▾ by `absentPairTraces`. Its +, − and Show all buttons are gone (the
  strip's Fit, the Zoom box, + and −); its band colours moved into the strip's Show ▾ (`SweepShow`, in all four strips
  the Sweep shows in). The Sweep's row is one line at 1440 and at 1280 in EN and NB; NB's "Slipp inn flaggede
  målinger" became "Ta med flaggede" with a title in both languages (`inl.ov.flagsTitle`) to fit.
- **Hover readout and legend**: `useChartLegend`'s `readout` ref, on the readout of ResultCharts, CompareBox, ArchBox,
  DriftBox and AdcBox; after each render the readout moves under the legend's box where they would overlap
  (`data-avoid`).
- **BL430**: `legendLayout` keeps a legend within half its room's height (`LEGEND.share`), the rest one row "+ n more in
  Traces" (`LegendLayout.more`, words `inl.looks.more` through `legendMore()`), whose click opens Traces ▾. Golden
  charts are unchanged (the builders' own legends are not this one; `legendChart.test.ts` passes).
- **Docs**: design.md's shell is the studio as built; ux.md gains the strip and Sweep rule and the long legend;
  howto.md's quick start, zoom and legend paragraphs and limits follow phase 5; the status note (EN and NB) names the
  studio, the Sweep, zoom, legends and notes, the test counts, and drops "no zoom on ADC charts" and "no pinch zoom"
  (pinch is built, not yet checked: BL428).
- **Checks**: area studio (`stripReach` at 1100×800 and at 390×844 with Show ▾ and Traces ▾ open on screen),
  overview (`sweepRow` at 1440 EN and 1280 EN and NB; ui-sweep through Traces ▾ and the legend), plotview
  (ui-legendfit.mjs: readout and long legend on `?inlFixture=1M`'s Runs at 1440×560), inventory (the Sweep's merged
  ids name the strip's controls; `inl-ov-colour` in `show:sweep`). Shots for the coordinator in
  `scripts/harness/inl/out/`: `v6a-phone-strip.png`, `v6a-sweep-unpaired-1440.png`, `v6a-inl-hover-legend.png`,
  `v6a-runs-legend.png`.

## Numbers

The whole `npm run ui`: 886 PASS, 0 FAIL in 19 areas (875 at V5b). `npm test`, `npm run typecheck`, `npm run
check:repo`, the harness `npm run check` (goldens unchanged; one run's B-SETTING took 108 ms against 100 under load, the
rerun 81 ms) and `npm run verify` pass. The status note's text was changed after that `npm run ui` run (words only).

## What V6b must look at

- **1024–1279 px**: the strip may now take two rows there (checked at 1100 only for every control in sight); look at
  the 1024 shots for a lone item on the second row.
- **The Sweep's row at 1280** has about 20 px to spare in EN and 25 in NB; a longer word there wraps it.
- **Phone**: the tabs' row scrolls when a sixth tab (the extra chart chosen) is added; the strip's second row holds
  the note in what width is left (often only an ellipsis).
- **Long legends** fold by trace order, not hidden ones first; the fold is per chart size, so a figure export at the
  print size may show more rows than the screen.
- Left for later: BL435 (the link does not carry a shown P, N or common mode); BL431 (keyboard on the canvas legend)
  and BL433/BL434 stay.
