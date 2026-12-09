# Notes from step P7: checks, docs and the leader rule

Step P7 of [milestones-4.md](milestones-4.md), the last of phase 7. Done 2026-12-09 on `inl-dnl-2`. No plotter file
changed.

## What changed

- **The leader rule** (agreed with the FFT plan, its U8c): a code marker's leader is dashed while its label sits in its
  automatic place and solid once dragged; it was the reverse. lib/inl/plot/annotate.ts, with a test in
  annotate.test.ts. No golden list holds a note, and area `annotate` reads places, not dashes, so neither moved. The
  Python figure followed no rule (a bare label 6 pt off the point, no leader): `notesOf` now passes a dragged label's
  offset (`PyNote.dx`, `dy`) and python.ts `markerLabel` draws the chart's box at the chart's place with the leader
  dashed or solid; check-py's styled INL case has a dragged marker too and py-case checks both leaders (the probe in
  pyparts.ts reports `leader`).
- **The dialog's subtitle** and Export ▾'s figure items show `Figure.title`, the source and the chart's tab word
  ("A − B · INL", "A0 · Code histogram", "Sweep", "Settling"; NB "Differanse A − B · INL"); `name` stays the file stem.
- **The Default's note** now says plainly that the fields' width and DPI do not change the PNG, SVG and PDF, which keep
  the chart's own size (the line above it: 608 × 352 pt, PNG at 180 DPI), that only the Python script uses that width,
  and to choose another preset to set the size (EN and NB).
- **The status note** names the Theory tab, drag zoom, the trace inspector and figures for publication, and about 1,500
  checks.

## Checks added

- Area `shots`: sheets 11–19 (`p7Shots`), the Theory tab, the trace inspector (Traces ▾'s ⋯ on INL) and the dialog
  (Export ▾; on a phone the chart's export button, as area exports opens it there), each in
  Light, Dark and High Contrast at 1440, 1024 and 390 in EN and NB: 54 shots, no sideways overflow, no cut text (the
  dialog counted too). The inspector is shot last, as on a phone it leaves the Setup sheet open.
- Area `contrast`: the workspace tabs chosen and not, hovered, on the analyser and on the theory; "← Back" and the
  contents; every text, field and enabled button of the dialog. Lowest: the unchosen tab 6.62:1 (Dark), the dialog's
  labels and notes 6.91:1 (Dark); the chosen tab told 5.63:1 (Light) from the bar.

## Seen on the sheets

Every view reads in every theme and language. The Height field's placeholder "4.89 (from the plot)" is cut in its
field at every width (the plotter's own field): BL461. On a phone the dialog's preview caption scrolls under its
format row until the body is scrolled (as designed). Paths: scripts/harness/inl/out/v6b-sheet-11.png … -19.png.

## Results

The whole `npm run ui`: **1501 PASS, 0 FAIL** (13 min); B-JS **116.6 kB** (116.5 at P6c-2; the titles and the status
note's words). Area `shots` alone: 232 PASS (its first run failed six phone checks of the harness's own order, the
Setup sheet left over the Export menu; fixed by shooting the inspector last). Area `contrast`: 276 rows, all pass.
`npm run verify` passes (`npm test` 1062 pass, no timing failure this time); the harness's `npm run check` passes on
its first run (B-SETTING 72 ms; the 78 Python figures run by Python 3.14 with matplotlib 3.10, the new leader checks
among them).
