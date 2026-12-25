# Step K18b: Export tab writers, part 2 (BL489, BL455, BL497, BL498's INL part; BL496 and BL452 → K18c)

Done 2026-12-20 on `inl-dnl-3`, beside steps K7p and K16 in the same worktree. Module lines:
[modules-export.md](modules-export.md) (pyspec/settling.ts, the Sweep's band), [modules-export-tab.md](modules-export-tab.md)
("K18b:" line), [modules-harness-ui.md](modules-harness-ui.md) (ui-exporttab-e.mjs).

## What the visitor gets

- **BL489, the settling chart in every format.** The Export tab writes the settling chart in Python, TikZ and CSV as
  well as PDF, SVG, PNG and JPG, and Copy ▾ offers all five copies. The figure is the drawn chart's: the start and end
  of a visit as medians with their 10–90 % bands in % of the step, the tolerance (dotted) and zero, the suggested trims
  (dashed) and the trims used (the accent); the two coloured words of the drawn chart are a legend there ("start of a
  visit", "end of a visit", "suggested trim", "trim used"; Norwegian too).
- **Its field: Readings shown** (empty = the chart's own choice). The planned "step" field cannot be backed by data:
  the steps stage keeps one settling profile per log, over all its steps (and with K2's bands only the dominant band's).
  The catalogue's never-drawn `step` option is replaced by `offsets`; an old session's `step` is dropped. A settling
  chart per step or per band is BL891 (engine work).
- **BL455, the Sweep's band and run bars in Python and TikZ.** Each lane has the visits' colour band and the run bars
  at its foot, as the drawn chart has them under the lane; the lane's y range is widened below by 9 % so they cover no
  reading. The band's code colours (`hsl()` in the chart) are written as hex, since the writers' colour reader takes
  no `hsl()` (before this they would all have been black). The runs' names stand at the top left of each run, where
  the chart writes them.
- **BL497, the Sweep's From and To.** Two fields in seconds from the start of the Sweep's span (empty: its start and
  end). The preview, the drawn files and the code files show that window, read at the figure's width from the worker
  (not a crop of the whole span). Also: a figure whose name equals another's derived file name (`a` and `a_matplotlib`,
  or a TikZ table's `a_s3`) is renamed `_2` before its files are made, so its script reads its own data file.
- **BL498 (INL part).** A figure whose source is no longer open shows "B (closed)" in the Figures list (red italics,
  with a tooltip) and in its Source field, which used to show "—". The shared page setup's selects stay for the
  plotter's coordinator.

## Checks

- `npm run check`'s check-py: 159 cases pass (156 + three settling cases: Default, IEEE one column, thesis with 12
  readings shown); check-tex: 141 documents compile with pdflatex and read back. The golden overview cases now carry the
  band and run bars, checked in both (span positions and height fractions in matplotlib's JSON and in the TikZ
  coordinates).
- Unit tests: `pyspec/settling.test.ts`, `pyspec/sweepBand.test.ts` (the spans equal the drawn chart's band rectangles
  per lane), `pyspec.test.ts` (the Sweep's widened y range), `batch.test.ts` (derived-name clashes; its K18 stems test
  updated to `A-B`, failing since 23ef6d49), `catalog.test.ts`, `figures.test.ts`. Both typechecks clean.
- `npm run ui -- --area exporttab,exports,bjs` (owner's A0/B0): every check passes, among them the settling chart saved in
  all formats with Readings shown 6 giving x −0.5…6.5 in the Python file, the Sweep's band and bars in its script and
  From 10 / To 40 s giving its x window, and a removed log's figure marked.
- **B-JS 109.7 kB** (K16 moved the Sweep out of the first load; nothing of K18b is in it).

## Left for K18c

BL496 (texts of the writers on data or touching), BL452 (one script or notebook for the whole session).
