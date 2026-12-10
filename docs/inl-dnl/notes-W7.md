# Notes from step W7: the studio's shared controls at 3:1, long choices readable

Step W7 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10 (BL473, BL474; agreed with the FFT
coordinator). Plotter files where the rules live, INL's mirrored rules alike, so the plotter, the FFT tool (through the
plotter's shared files) and the INL & DNL analyser all get it. No token value changed.

## The rules

- **Chosen panel tab** (Plotter.module.css `.sidebarTabBtnActive`, mirrored by InlShell.module.css
  `.rTab[aria-selected='true']`): `box-shadow: inset 0 0 0 1px var(--pl-accent), var(--pl-shadow-tab)`. An inset ring
  in the page's accent: nothing moves, the raised look stays. The inset comes first so the measure reads it.
- **Fields and choices** (Plotter.module.css `.input, .select, .textarea`; PlotterSelect.module.css `.trigger`, the
  `PlSelect`; InlSettings.module.css `.input`; InlPanels.module.css `.input, .textarea`): the border keeps its width and
  takes `var(--pl-line-control, color-mix(in srgb, var(--pl-ink-3) 75%, var(--pl-panel)))` in Light and Dark, through
  `:where(html:not([data-ds-theme='hc'])) .x`, so the class keeps its own weight (focus, open and invalid states still
  win) and High Contrast keeps `--pl-line-strong` (#ffe600) as before.
- `--pl-line-strong` (`--ds-border-strong`, 1.34–1.86:1) is far under 3:1 and the accent would hide the focus state, so
  the edge is the plotter's quiet ink three quarters over the panel: Light **#7d8898**, Dark **#75757d**. The FFT
  coordinator may add `--pl-line-control` with these values in StudioTokens on `fft` (High Contrast: `--pl-line-strong`);
  the rules take it unchanged.
- Disabled fields keep the same edge; a disabled `PlSelect` stays at its 0.55 opacity (WCAG 1.4.11 exempts inactive
  parts).
- **BL474**: `PlSelect`'s trigger carries the whole shown value as its `title` when a value is chosen (no title on a
  placeholder); its DOM, keys and screen-reader names are unchanged.

## Ratios (before → after)

| Part | Light | Dark | High Contrast |
|---|---|---|---|
| Chosen tab, INL (magenta) | 1.12 → 5.63 | 1.09 → 6.90 | 1.12 → 14.78 |
| Chosen tab, Plotter (green, computed) | → 4.88 | → 8.83 | as INL |
| Chosen tab, FFT (blue, computed) | → 3.65 | → 7.92 | as INL |
| Field and choice edge on the panel | 1.34–1.42 → 3.59 | 1.44–1.86 → 4.06 | 16.6–21 (unchanged) |
| Same edge on a well (computed) | 3.20 | 3.71 | |

## Checks

- INL area `contrast`: the BL473 NOTE is gone; the tabs and every boundary are checked like the other rows (879 rows,
  PASS; W6 lowest boundary Light 3.59, Dark 4.06, HC 14.78), and every `PlSelect` in the scanned panels must carry its
  shown value as its title (BL474). Areas `studio` 78 PASS, `a11y` 53 PASS (axe: 0 serious), `bjs` 116.1 kB,
  `shots --w6` 301 PASS; sheet 21 looked at (rings and edges in Light and Dark, High Contrast as before).
- Plotter harness (`UI_ONLY=shell,shellnb,inspector,inspectornb,phone,phonenb,a11y,axe`): 98 checks, 96 PASS, 2 NOTE,
  0 FAIL (as W4a). Shots `W7`: 108 of 108; `inspector-1440-light` and `-dark` looked at (the Traces tab ringed in
  green, the Inspector's fields and choices with a clear grey edge).
- `/plotter/main` B-JS: 277.82 kB before and after (+0.002 kB; PlSelect is not in the first load).
- Whole INL `npm run ui`: **1630 PASS, 0 FAIL** (as W6: the BL473 rows became checks inside the contrast area's table
  check, and the BL474 title rows sit in the same table).
- `npm run verify`: passes in one run (typecheck, 1078 unit tests, check:repo, the static export of 69 routes).
