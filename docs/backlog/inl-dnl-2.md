# Backlog — INL & DNL analyser (2)

Open backlog items for the INL & DNL analyser (`/inl-dnl/main`) from BL457 on, started 2026-12-09 (step P6b-2) because
[inl-dnl.md](inl-dnl.md) reached 40 kB (4 rows). Index and next free ID: [../BACKLOG.md](../BACKLOG.md).

| id | tool | what | why / trigger |
|---|---|---|---|
| BL457 | INL & DNL analyser | The pair charts' "median … · range" note of the common-mode panel sits top right on the trace (a rising common mode ends there): put it in the panel's free corner, chosen from where the levels are, on the site's builder (`drawCm` in lib/inl/chart/compare.ts) and in the Python figure (`cmPanel` in pyspec/compare.ts) alike | 2026-12-09, step P6b-2: seen on the IEEE one-column contact sheet (compare-pair-narrow, -over, -side); moving it changes the Default files and the golden hashes of the pair cases, which P6b-2 kept byte for byte |
| BL458 | INL & DNL analyser | A rotated y label longer than its panel is tall (Residual (LSB) under Transfer, the stacked pair's INL panels) is squeezed by its `maxWidth` in the drawn figures: break it in two or shorten it, as the Python writer breaks long y labels | 2026-12-09, step P6b-2: at IEEE one column (315 × 225 units) the residual and the stacked pair's panels are about 45 units tall |
| BL459 | INL & DNL analyser | The drawn figures at a small preset keep the chart's legend inside the plot, where it covers data (Logs with three logs, Noise, the stacked pair): place it as the Python writer does (where it covers nothing, else above the panels) when a figure is made at a setup | 2026-12-09, step P6b-2: seen on the IEEE one-column contact sheet; the Default's legends are unchanged |
| BL460 | INL & DNL analyser | A code axis of few codes at a narrow width labels one tick as a decimal ("5.0" on the 3-bit DNL with gaps at IEEE one column, where the Default shows 2, 4, 6): ticks of an integer axis on whole codes, at least two | 2026-12-09, step P6b-2: seen on the IEEE one-column contact sheet (dnl-3bit-gaps); whether the tick step or the thinning of the labels at 252 pt causes it was not looked into |
