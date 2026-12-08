# V1b Tab strip and source switch (page): notes

Step V1b of phase 5 ([milestones-2.md](milestones-2.md)), on D30, D31 and [notes-V0.md](notes-V0.md) §1 ("Tab strip")
and §7.

## What changed

- **The strip** (ResultCharts' `.chartBar`): one row, 32 px, never wrapping (on a phone it scrolls sideways):
  Sweep, Transfer, INL, DNL, DNL histogram, then the extra chart chosen from More ▾ (or the one chosen last) as a
  sixth tab, **More ▾** (`inl-chart-more`, radio items keeping `inl-chart-tab-<k>`; the offered extras are named in
  `inl-chart-more-wrap`'s `data-kinds`), **Show ▾** (`inl-chart-show`, a small dialog holding the chart's check boxes
  with their old ids; hidden when the chart has none), the note in the free width (ellipsis, the full text as its
  title; BL417 for touch screens) and the figure export last. The parts are in `ChartStrip.tsx`.
- **ADC charts as tabs**: with an ADC log chosen, AdcBox is the stage's chart (`inl-charts` with `data-adc` and the
  old `data-log`, `-name`, `-mode`, `-typed`) with the strip Sweep, Code histogram, Transition levels, the note and
  `inl-adc-export`. The ADC box above the DAC charts and its log select `inl-adc-log` are gone: the stage holds one
  chart at a time, so a session with ADC and DAC logs no longer scrolls the stage.
- **The source switch** (D31, `SourceSwitch.tsx`): `inl-chart-source` moved to the toolbar after Export ("Showing"),
  listing the pair, each log and each ADC log ("name (ADC)", `data-adc`); shown with two or more. It drives the stage
  and the rail: the rail puts the shown source's group first and marks it (`data-shown`, `aria-current`; ResultTiles'
  groups also carry `data-source`), with the ADC tiles first when an ADC log is shown. V1c folds the other groups.
- A DAC source without a fitted line (the ADC fixture's `adc-in` as a DAC: one level) has no chart, so the Sweep tab
  shows its readings instead of an empty stage.

## Measured (area `studio`, the owner's A0/B0 paired, first visit, status note open)

| Screen | Stage | Chart canvas | Plot share | Strip | V1a canvas (share) |
|---|---|---|---|---|---|
| 1440×900 | 868 × 759 | 868 × 726 | 48.6 % | 32 px, one row | 868 × 668 (44.7 %) |
| 1280×800 | 748 × 659 | 748 × 626 | 45.7 % | 32 px, one row | 748 × 536 (39.2 %) |

D28 planned 51.6 % and 49.0 % without the status note; the note's 40 px row is the rest of the gap (closing it gives
868 × 766 and 748 × 666). At 1280 px the strip with the owner's pair offers 12 chart kinds (Transfer, INL, DNL,
DNL histogram, Runs, Drift, Logs, Pair, Noise, Up/down, Bits, Drift model) and stays one row in EN and NB with any of
them chosen.

## Checks

- Area `studio`: the strip one row at both sizes; at 1280 px in EN and NB every kind the strip offers opens from it
  with the strip one row; the switch on the pair, A and B changes the chart's `data-source` and the rail's first,
  marked group together; on `?inlFixture=adc` an ADC log takes the stage alone and the rail's top, and the DAC log back.
- `ui-strip.mjs`: `chartTab(page, k)`, `chartShow(page, id, on)`, `offered`, `untilOffered`, `stripKinds`, used by
  the areas that reach extras and check boxes; area adc chooses ADC logs in the toolbar's switch.

## For V1c–V1d

- **V1c**: the rail's order already follows the switch; fold the groups that are not shown to one line each.
  ResultTiles takes `shown`, AdcTiles `current`.
- **V1d**: on a phone the strip scrolls sideways and the switch hides its label under 560 px; the note's full text
  is only in its tooltip (BL417).
