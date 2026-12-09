# INL & DNL analyser: notes of step P1 (contrast of the toggles; D50, R19)

## What changed

- `styles/InlShell.module.css`: a class `.toggle` whose `[aria-pressed='true']` state (also hovered) is the icon in
  `--pl-accent` on `--pl-accent-soft` with a 1px `--pl-accent` border. It replaces PlotterToolbar's `.on` on
  `inl-toggle-left`, `inl-toggle-right` (InlTool.tsx), `inl-headline-toggle` (HeadlineSlot.tsx) and the Sweep's
  fullscreen `inl-ov-fullscreen` (OverviewBar.tsx); the class is always set and the state comes from `aria-pressed`.
  The title bar's theme switch (`.segBtn[aria-pressed]`) has an accent border instead of `--pl-line`.
- `styles/InlResults.module.css`: the chosen chart tab (`.chartTab[aria-selected]`, also the ADC box's tabs) has an
  accent border; the checked view tool (`.viewBtn[aria-checked]`: Select, Pan, Zoom box…) looks like a pressed toggle.
- `styles/InlOverview.module.css`: the Sweep's pressed drag mode gets an inset 1px accent ring (its buttons have no
  border of their own).
- `styles/InlHeadline.module.css`: in Light, a failing value is `color-mix(in srgb, var(--pl-bad) 85%, var(--pl-ink))`
  (4.83 → 6.10:1); Dark and High Contrast keep `--pl-bad`.
- No shared file is changed; the same fault in the plotter and FFT stays BL450.

## Area `contrast`

`scripts/harness/inl/ui-contrast.mjs`, registered in ui.mjs: in Light, Dark and High Contrast at 1440 × 900 on the
example pair, each colour composited over its real background (COLOUR_JS of ui-a11y.mjs). The four toggles pressed,
not pressed and hovered in both; every visible `[aria-pressed|checked|selected=true]` of the toolbar, the chart strip
(and the Sweep's row) and the title bar; the headline's label, value, rest, sub-line, "—" (a copy of a tile marked
`data-dash` where the example shows none), Pass, Fail, a failing value (limits offset ≤ 1e9, missing codes ≤ −1),
Customize…, the meter button and ⋮. Passes when ink ≥ 4.5:1 on its own background and a pressed, checked or selected
control is told from the surface around it by its border, an inset ring or its background at ≥ 3:1. Prints the
whole table (96 rows) and writes `out/p1-toolbar-<theme>.png` (title bar to chart strip, 1000 px wide).

## Before and after (ink on its background; told = best of background, border or ring against the surface)

| Control, state | Light before → after | Dark before → after | HC before → after |
|---|---|---|---|
| panel, headline and Sweep fullscreen toggles, pressed (also hovered): icon | 1.20 → 5.28 | 1.30 → 5.88 | 1.28 → 12.93 |
| same: told | 1.74 (green border) → 6.32 | 2.76 → 7.54 | 2.95 → 16.57 |
| same, not pressed / hovered (unchanged) | 7.58 / 14.77 | 7.24 / 14.38 | 19.26 / 15.91 |
| view tool checked: icon / told | 6.32 / 1.19 → 5.28 / 6.32 | 7.19 / 1.37 → 5.88 / 7.54 | 16.57 / 21 → 12.93 / 16.57 |
| chart tab selected: told | 1.19 → 6.32 | 1.37 → 7.54 | 21 → 16.57 |
| theme switch pressed: told | 1.12 → 5.63 | 1.25 → 6.90 | 18.73 → 14.78 |
| Sweep drag mode pressed: told | 1.20 → 6.32 | 1.28 → 7.54 | 1.28 → 16.57 |
| failing headline value | 4.83 → 6.10 | 6.70 | 7.57 |
| headline label, rest, sub-line, buttons (unchanged) | 7.58 | 7.24 | 19.26 |
| headline value / "—" / Pass / Fail (unchanged) | 17.85 / 6.39 / 5.91 / 6.59 | 17.77 / 6.32 / 11.24 / 8.05 | 21 / 14.17 / 13.84 / 9.19 |

## Checks

Area `contrast` passes in all three themes; areas `studio`, `headline` and `a11y` pass; `bjs` 119.0 kB (unchanged,
CSS only); `npm run typecheck` passes. The toolbar shots in Light, Dark and HC were looked at: the pressed toggles,
the chosen tab and the checked view tool read clearly in each.

## For later steps

- P3 (the theory tab) replaces the title bar's Theory button, whose `aria-pressed` has no style of its own; the area
  scans the title bar, so the new tabs are measured as they come (`aria-selected`).
- The theory panel's "Full width" (`inl-theory-full`, `aria-pressed`) is outside the scanned regions and not changed.
- Any new pressed control in the toolbar or strip should use `.toggle` (InlShell) rather than PlotterToolbar's `.on`.
