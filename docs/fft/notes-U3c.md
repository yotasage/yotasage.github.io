# Notes from step U3c: markers and chips (closes U3)

**Done**: milestones.md U3c. The visitor pins, names and removes markers, they are in every figure export with cursors
A and B, and measurement chips run along the plot's bottom. P9 is fixed (U3b and U3c).

## What the page does

- **Pinning** (`components/Fft/usePlotMarkers.ts`): M pins a marker at the hover's point (its peak snap, Alt the bin
  under the pointer), or with no pointer on the plot at the active cursor; a click on a hover badge pins there too
  (`usePlotHover` keeps the point while the pointer is on a badge, 4 px of slack so the gap to the X axis's badge is
  crossed; the canvas shows a pointer and a tooltip). Each pin is U3a's `pinMarker`, one undo entry, and selects the new
  marker. A click on a pinned marker selects it (a ring in the `fft-pins` overlay, drawn outside React on every scene),
  a click elsewhere on the plot clears it; Delete removes the selected marker before the active cursor.
- **Drawing**: the figure draws pinned markers (`view.pinned`, built from the document by `usePlotScene` with
  `marksOn`), as squares in the ink slot (their own look beside f₀'s circle, the harmonics' triangles and the spur's
  diamond), on Spectrum and Integrated noise, always labelled ("M1" or the name), placed by `placeMarkerLabels` after
  the tones' and before the spur's and harmonics'. A pin rebuilds the scene through React once (a discrete action; the
  drags stay outside React).
- **The Markers list is a sixth dock tab**, `fft-dock-tab-markers`, not a part of Cursors: the Cursors tab already holds
  two tables and a note and is read while dragging; markers are another task (named points kept with the session), and
  design.md §3's toolbar names Cursors and Markers as two groups. Automatic markers (f₀, f₁, H2–H8, the largest spur, as
  the figure draws them) are read-only above the pinned ones; each row has frequency, level in the plotted unit and
  scale (`plotLevel` on the bin) and dBc re f₀'s bin. A pinned row's name field commits with Enter or blur (one
  `renameMarker`), Escape reverts; × removes (one entry). Each marker action has one home: pin on the plot (M, badge),
  rename and remove in the tab, Delete for the selection.
- **Re-bin**: a new fs or N keeps each marker's frequency (U3a's rule); markers beyond the new spectrum are listed as
  "Beyond the spectrum, hidden" and the status line says so once per grid (`fft-marker-note`), as U3b does for cursors.
- **Exports** (`PlotExports` → `figureExport.ts` → the plotter's `exportJob`): the pinned markers come with the view;
  cursors A and B are added for the file only (`view.cursors`): both placed become the plotter's A and B with
  `exportShowCursors` and a `followCursors` span for the band, one alone an extra cursor in the look's colour. So PNG,
  SVG, PDF, TikZ and the matplotlib ZIP draw them with the plotter's own writers; no plotter change.
- **Chips** (`components/Fft/PlotChips.tsx`): SNR, SINAD, ENOB, SFDR, THD with the analysis's formatted value and unit
  (the Results list's numbers), and with A and B placed on a frequency view the band power and band SNR as the Cursors
  tab words them (`CursorReadout` publishes them through `pageMarks`). Inside the plot area at its bottom left, above the
  X axis and its badges; not on Time and Window. A chip opens the Results pane (`hosts.showResults`) or the dock's
  Cursors tab, scrolls its row into view and flashes it (`flashRow.ts`; no animation with reduced motion).

## For U4

- Chips and the Results rows show the same five figures: onehome's `KNOWN` holds them as one P1 row (XFAIL), which U4's
  results rail decides (D23).
- The Markers tab's automatic rows repeat the Harmonics table's H2… and the Spurs tab's spur as levels per bin (not the
  analysis's dBc sums); onehome does not count them. U4 may fold them into one table.

## Checks

- Unit tests: `lib/fft/plot/pinMarks.test.ts` (pinned markers at their bins and levels in their look, labels placed with
  the automatic ones unchanged, only on the frequency views, a bin beyond left out; A and B with the band, one alone,
  none on Time; the pixels and the hit test). `npm run verify` passes (957 tests, 955 pass, none fail).
- `npm run check`: 453 PASS, 0 FAIL, 1 XFAIL (E2). FIG has a 21st case `harm pinned+AB` (two pinned markers, A and B):
  6 new rows; its fixed values are a new entry of `fig-golden.json`, the 20 old entries unchanged (compared before and
  after `--write-fig-golden`).
- `npm run ui` whole: 196 PASS, 0 FAIL, 12 XFAIL (184 and 11 before) with the new area `markers` (12 checks:
  modules-harness.md). `dock` counts six tabs; `onehome` walks the Markers tab (before Compare, so Compare stays the tab
  left open when the SPICE record is opened and P60's duplicate is still seen) and holds the chips as one P1 row (XFAIL).
- `npm run perf -- --budget=B-HOVER,B-PAN,B-SETTING,B-EXPORT --runs=9`: all PASS. B-HOVER median p95 1.6 ms, B-PAN 1.6 ms,
  B-SETTING median 234 ms with the page's share 13.6 ms (12.5–16.5 over the runs; 12.3 in U3b; the worker's share swung
  113–251 ms), B-EXPORT median 102 ms (SVG 57 ms, PDF 102 ms, no long task).
- Shots (UI_SHOTS, 1000 px): two pinned markers (one selected) with A and B, the band and the chips and the Markers tab,
  in Light and in High contrast, and the exported PNG (A and B pills and badges, the band, the named marker), looked at.

## For later

- X2: the keys table takes M and the selection's Delete (today in `usePlotMarkers`).
- U5: on touch, pinning is M-less: a tap shows the readout, but pinning from it needs a button (the badge is small).
- E1: the Export dialog may offer to leave the cursors or markers out of a figure.
