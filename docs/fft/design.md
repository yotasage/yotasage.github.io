# FFT tool: design spec

The FFT tool takes the plotter's studio design language (D16, Q3): read the plotter's
[design.md](../plotter/design.md) §1–§2 (principles, tokens), §7 (the plot), §8 (motion), §10 (states) and §11
(icons) as this tool's own. This file says only what differs or is added.

## 1. Principles for this tool

1. **The spectrum is the page.** The plot takes what the window leaves after one toolbar row, the side panels and
   the status line: at least 60 % of 1440×900 with both panels open, 75 % with them closed (39 % today, P10).
2. **Every number says where it came from.** Each metric shows its conditions on hover and in the conditions line
   (estimator, N, segments, window, band, conventions; the window's ENBW is in the dock's Window figures, D36); exports carry the same line (P17).
3. **One home per control** (the plotter's §5): the setup in the left panel, results in the right panel, view and
   plot choices in the toolbar, details in the dock. Nothing appears twice (P1–P4).
4. **Automatic choices are visible** as chips with their reason and the way back (R7).

## 2. Tokens

The plotter's `--pl-*` tokens, moved to the shared `styles/StudioTokens.module.css` (`.studioRoot`, names and values kept;
`PlotterTokens.module.css` is a shim) in U1c-1, so both tools read one set. The plot follows the site theme
(Light, Dark, High Contrast) with the plotter's palettes (Okabe–Ito, HC); the matplotlib looks (MPL Default, Grid,
Dark) become export presets, not page themes (P11).

## 3. The studio shell (U1c)

```
┌ title bar: FFT & Spectrum Analyzer · dataset name ─── ( Analyzer · Theory ) ─── theme EN/NB ⌘K ⚙ ┐
├ toolbar: File │ View: Spectrum Time Harmonics Window Noise │ Unit Scale │ Cursors Markers │ Fit │ Export ┤
├──────────────┬───────────────────────────────────────────────────────────┬───────────────────┤
│ Data & Setup │                                                           │ Results           │
│ ▸ Datasets   │                         plot                              │ SNR   …  dB       │
│ ▸ Signal     │    (headline strip of figures on top, D38; band chips)    │ SINAD …  dB       │
│ ▸ Record     │                                                           │ ENOB  …  bit      │
│ ▸ Estimator  │                                                           │ SFDR  …  dBc      │
│ ▸ Window     │                                                           │ THD   …  dBc      │
│ ▸ Band       │                                                           │ conditions line   │
│ ▸ Conventions│                                                           │ Checks (with fix) │
├──────────────┴───────────── dock: Harmonics │ Spurs │ Cursors │ Compare │ Window figures ───────┤
└ status line: tool hint · cursor A/B deltas · waits · N, fs, estimator · saved ────────────────┘
```

- **Status note (R1a):** "New." and one line saying what the tool does, with "What is checked" opening a popover (how
  it is checked, what is not done yet) that moves nothing. From 1360 px it sits in the title bar's row, between the
  tabs and the site's controls (no row of its own, D39); below that, a slim row under the title bar (on a phone too,
  its toggle a 40 px target). In the served HTML, over the start screen too (components/Fft/FftNote.tsx).
- **Data & Setup** (left, resizable, kept in `ys.fft.layout.v1`): sections collapsible, label-left fields, the
  plotter's field components (`SiNumberInput`, `PlSelect`); Conventions written in words with the setting inline
  ("Harmonics counted: 10 (MATLAB uses 6)") instead of codes (P6).
- **Results** (right): the headline metrics in one list with units and their precision rules, a row per metric
  opening its "i" panel (formula, convention, link to the theory); the conditions line; the checks, each with a fix
  button ("Open Coherent setup", "Use Kaiser β 38", "Use Welch") (P18).
- **Dock** (bottom, collapsible): Harmonics and Spurs tables, Cursors (A, B, Δ, band power), Compare (N2), Window
  figures (FW2's strip).
- **Status line:** the tool hint, cursor deltas, the waits (the plotter's), the analysis in short ("DFT · N 1 048 576
  · Kaiser β 38 · coherent"; M is the results rail's Cycles row's, D36), the saved state; Send to FFT's received note lives here (P24).
- **Dialogs:** Coherent setup (kept, docked as today), Export; one dialog component with focus and Escape (P39).
- **Theory (U7, owner's D40, amends D22):** a tab in the title bar, "Analyzer · Theory" (NB "Analysator · Teori"), the
  site's PillTabs (small) centred between the name and the site's controls; on a phone the same tabs lead the top bar.
  The Theory is a full-width view over the rows under the title bar (under the top bar on a phone): "← Back to the
  analyzer", the title, then the theory and references in a column of at most 880 px. The analyzer stays laid out under
  it, hidden and inert, so nothing in it is measured again or redrawn on the way back, its keys are off and the worker
  is sent nothing. Ways in: the tab, each metric's "i" (at its part), `#theory` and `#fft-theory-m-<id>`; ways out: the
  Analyzer tab, Escape, Back, the focus returning to the "i" or the Analyzer tab. The address names it while it shows,
  and the session keeps the tab only then.

## 4. The plot (U2)

The plotter's §7: SI prefix in the axis label and short tick labels (P12), minor ticks, log decades, pixel-aligned
grid, badges on the axes for the crosshair and the cursors. Added for spectra:

- Markers on f₀, the harmonics and the largest spur, with labels placed without overlap and kept inside the plot
  (P12); a marker click pins its readout; hidden markers stay in the Harmonics table.
- The noise floor and the "mean floor" line in one vocabulary (P7).
- "Zoom to tone" (±32 bins around f₀, R5) in the View group and as a key.
- Legend draggable, series hideable (P15).

## 5. Phone layout (U5)

The plotter's §9: plot first (at least 60 % of 390×844), the toolbar as a top bar with More, Data & Setup and Results
as bottom sheets, the dock as a sheet, 40 px targets (P34–P36), the results as stacked rows (P35).

## 6. States

Empty (start screen, X1), loading (the waits), analysing (the result place busy with share and time left, never older
numbers), error (where, what, fix: the plotter's error card), leakage-limited and other checks (on the result row),
received from the plotter (status line).

## 7. Screenshot matrix (S2, then every U-step)

`npm run shots` into `scripts/harness/fft/out/shots/<step>/` (git-ignored): states (start screen, coherent 16-bit
example, non-coherent with Auto window, 1 M Welch, harmonics view, window view, cursors placed, compare of three,
error card, export dialog) × 390, 1024, 1440 px × Light, Dark, High Contrast × EN, with NB at 1440 Light. S2 records
the baseline set and a short list of what looks wrong.
