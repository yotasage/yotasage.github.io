# Notes from step H2a: the headline strip on the page

Step H2a of [milestones-3.md](milestones-3.md) (D40, D42, D43, D45, D46; [notes-H0.md](notes-H0.md) §5–§7). Files and
test ids: [modules-headline.md](modules-headline.md) "The page (H2a)"; the check: area `headline`
([modules-harness.md](modules-harness.md)).

## What was built

- The strip is the stage's first row on every tab and at every width (V1d's four-figure `Headline` under the chart,
  `headlineRows` and its CSS are gone; `inl-headline` is the new strip's id). Tiles are views of the shown source's rail
  rows (the rows the rail draws, handed over as data), DAC static by default; the default shows **ADC static on an
  ADC log** (`shownTiles`: only DAC static as it comes, with no unit or limit changed).
- A press opens the rail (overlay or phone sheet when closed), opens More figures for a folded row, scrolls the row
  into its panel (never the page), flashes it (`data-flash`, 1.4 s animation, 1.6 s attribute) and focuses its value
  button. "—" tiles are divs with the reason.
- The toolbar's toggle collapses the strip to 0 px, kept in `inl.headline.v1`, no undo entry.
- Its own chunk `head`, fetched at page start; the placeholder (76 px, 73 on a phone) keeps the chart still.
- The rows `inl`, `dnl`, `offset` gained the volt form ("at code 31 · 20.06 mV"), also in the report's summary.
- Phone: the status note keeps two lines beside "Details" (opened, the whole text shows).
- The tile's accessible name is its own text (label, value, sub-line): an `aria-label` worded differently failed axe's
  label-content-name-mismatch.

## Measured (area `headline`, owner's A0/B0)

| Size | Strip shown | Collapsed |
|---|---|---|
| 1440×900, both panels, note closed | 868 × 691 = 46.3 % (D42 ≥ 45) | 868 × 767 = 51.4 % (≥ 50) |
| 1440×900, Logs & Setup closed | 1154 × 691 = 61.5 % (≥ 55) | |
| 1280×800, note closed | 748 × 591 = 43.2 % | 748 × 667 = 48.7 % |
| 1024×768, note closed | 758 × 559 = 53.9 % | 758 × 635 = 61.2 % |
| 390×844 on arrival (note clamped, 32 px) | 390 × 530 = 62.8 % (≥ 60) | |

DAC static's six tiles fit the 868 px stage at 1440 exactly (174 + 186 + 104 + 104 + 121 + 133 px with 6 px gaps);
at 1280 and 1024 the row scrolls with the fade. B-JS 117.9 kB of 120 (116.8 before).

## For H2b and H2c

- `useHeadDoc` (HeadlineSlot.tsx) holds the doc in the page and keeps it; it does not yet go through the session's undo
  (`headUndoLabel`), the session file (`headline` in `sessionText` / `parseSession`) or `withSources`, and
  `keptHeadline().dropped` is not named in the status note: H2b wires all four.
- `shownTiles` resolves the default per kind; with Customize… a chosen preset is a doc of its own, so choosing DAC
  static on an ADC log shows DAC static there (H2b may want "Default (by source)" as the first radio).
- Tiles show `limit ?? sub` in the sub-line; H2c adds the Δ (`delta`) to it. `data-state` already colours pass/fail.
- Room left: B-JS 2.1 kB for Customize…, the tile menu, the meter view and the reference chooser (D46 asks ≤ 1 kB, on
  first use).
- The strip's words for the chunk are in inlHeadView.ts (`region`, `moreHint` added); `inl.part.head` in inl.ts.
- Left for later: BL446 (one Tab stop with arrow keys).
