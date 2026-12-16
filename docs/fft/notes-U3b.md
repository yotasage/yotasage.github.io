# Notes from step U3b: cursors on the page

**Done**: milestones.md U3b. Cursors A and B are placed, moved and read on the page, through U3a's store actions and
worker requests ([notes-U3a.md](notes-U3a.md)). U3c adds the pinned markers, the Markers list, the chips and the
markers in exports.

## What the page does

- **Drawing outside React** (`components/Fft/usePlotCursors.ts`, `lib/fft/plot/cursorMarks.ts` in the scene chunk):
  the lines in the plot theme's `cursorA` / `cursorB` (the active one thicker), the points where they meet the trace,
  the band between them shaded and the badges in the plotter's look ("A 21.2524 MHz" on the X axis, the level on the
  Y axis in the cursor's colour, without the letter so it fits left of the axis as the hover's does). They are drawn on
  every scene PlotStage draws (also each frame of a pan or zoom, so they follow it) and on every change of the store's
  cursors (a subscription). A drag renders only CursorReadout: the harness counts no commit of PlotStage, PlotLegend or
  FftTool.
- **Placing and moving**: C / Shift+C at the hover's point (its peak snap; Alt the bin under the pointer), the middle
  of the view without a pointer on the plot; a press within 5 px of a line drags it with any tool and Space held (only
  there; elsewhere the tools work as before), the pointer showing `ew-resize` over a line; ← → one bin, Shift ten,
  while the canvas has the focus (it is focusable now, its keys in its label); Delete removes the active cursor,
  Escape clears nothing. A drag, a press and a held arrow key are each one undo entry ("Cursor B: 245.48 kHz →
  279.17 kHz").
- **Peak search**: P the highest peak in view (U3a's `top` over `binsInView`), N the next lower and Shift+N the next
  higher from the active cursor, in the worker; a newer press or a new result drops an older answer.
- **Numbers** (`components/Fft/CursorReadout.tsx`): the dock's fifth tab, Cursors, holds every U3a number (f, level,
  ASD and NSD at A and B; Δf, ΔdB, band power in dBFS (or dBV) with its rms, the integrated noise in V rms with the note
  on the claimed bins filled or left out, the band clipped to the analysis band and the harmonics in the SNR, mean ASD
  and NSD, SNR over the band); the status line one line of them. Each answer is kept with the bins, unit, scale and
  result it was asked for and shown only while they are still those ("…" otherwise); "Reading the cursors…" after
  150 ms. Formatted by `formatSi` (frequencies with enough digits to tell neighbouring bins apart, at least five).
- **Re-bin note**: when a new fs or N leaves a cursor beyond the spectrum, the status line says "Cursor B is beyond the
  new range and is hidden" once for that grid; it goes with the next change of the cursors or a grid that holds them
  (undoing the fs shows B again).
- **Zoom FFT** (coordinator's decision): the cursors stay on the analysed spectrum's bins and read it; the Cursors tab
  says so in one line. Reading them on the CZT grid is BL304.

## Checks

- Unit tests: `lib/fft/plot/cursorMarks.test.ts` (lines at k·df and the level of the trace, the band, the badges, the
  grip, the bin under a pixel, the bins in view, a cursor out of view).
- `npm run verify` passes (946 tests, 944 pass, none fail). `npm run check`: 447 PASS, 0 FAIL, 1 XFAIL (unchanged).
- `npm run ui` whole: 184 PASS, 0 FAIL, 11 XFAIL (171 and 11 before), with the new area `cursors` (13 checks): see
  modules-harness.md. Its drag check waits until the commit counters are still for 600 ms first (one full run had a
  late commit from opening the tab counted in the drag). On `noise-white-1M` (Welch 64) the band
  power over 13 772 bins is within 0.05 dB of the truth. `dock` counts five tabs; onehome's `PLACES` has the tab.
- `npm run perf -- --budget=B-HOVER,B-PAN,B-SETTING --runs=9`: all PASS. B-HOVER median 1.5 ms (p95 of the runs
  1.9), B-PAN median 1.5 ms (p95 1.6), B-SETTING median 152 ms, the page's share 12.3 ms (11.8–12.5 in U2b-2; the
  worker's share swung 120–247 ms between runs).
- The shots (UI_SHOTS, 1000 px): the example zoomed to the tone with A and B around it, the band shaded and the Cursors
  tab open, in Light and Dark, looked at.

## For later

- U3c: pin from a hover badge or M, the Markers list (a sixth dock tab or a part of Cursors), markers in the figure
  exports (the cursors are not in exports yet either), the chips.
- X2: the keys table takes C, Shift+C, P, N, Shift+N, Delete and the arrows (today in `usePlotCursors`).
- U5: on touch a line is dragged with one finger like a mouse; ux.md §7's long press for A is not done.
