# INL & DNL analyser: design

The site's design system v2 (`styles/design-system.css`, `docs/ui-redesign/plan.md`): `ToolHeader`, `PillTabs`,
`TeachingCallout`, the shared fields of `components/UI/Fields.tsx`, Inter and JetBrains Mono (numbers), Light, Dark and
High Contrast.

- **Layout at ≥ 1200 px:** a left column (300 px) with Data, Steps and Codes as collapsible cards; the middle with the
  figures (overview on top, then INL and DNL, tabs for Transfer, Runs, Drift, Settling); a right column (320 px) with
  the summary tiles and the per-code table. 768–1199 px: two columns (settings, figures), the table below. Phone:
  one column.
- **Charts:** one look for every chart: thin axes, ticks by the plotter's rules (SI prefixes, fewest decimals),
  tabular numbers, the log colours from an Okabe–Ito palette (A blue, B orange, …), uncertainty as a light band or
  thin error bars, zero line emphasised on INL/DNL, ±0.5 LSB and ±1 LSB guide lines (toggle).
- **Tiles:** value large in JetBrains Mono, unit and the code where it occurs small, a green/amber note only for facts
  (monotonic yes/no, missing codes), never a judgement of the device.
- **Motion:** none beyond the design system's; results swap without animation.
- **Exports** use the same display list as the screen, in a publication look (white background, 8 pt minimum text).
