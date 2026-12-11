# Notes from step W4c: the Inspector's fields in the plotter's rows (BL467)

Step W4c of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## What changed

- Every field of every section (Trace, Data, Test, Links, Pair, Steps, Levels and codes, Linearity, Drift, Advanced)
  is the plotter's Inspector row: label left (`minmax(64px, 38%)`), control right, centred on one line.
- [SettingFields.tsx](../../components/Inl/SettingFields.tsx) has `Line`, drawn with the classes of the plotter's
  `Field` (`.field`, `.label`, `.ctrl`, `.unit` of styles/PlotterInspector.module.css, imported unchanged) but with a
  `<label for>`: the plotter's `Field` wraps the control in its `<label>`, which would add the reset button's words
  ("Auto", "Default") to the control's name, and its `label` is a string, which cannot hold the automatic value
  (`inl-set-<id>-autoval`) or the tooltip. `NumField`, `ChoiceField`, `CheckField` (the box now on the right, as the
  plotter's ticked fields), the codes list (InspectorStages.tsx) and the Trace section's `LookField` use it; a bad value
  or the codes' count check spans the row under both (`.line > :nth-child(n + 3)`).
- Read-only facts (`Facts`, the Data section of InlInspector.tsx) are the plotter's info rows: `.field` with the name
  as `.label` and the value as `.readout` (mono), still `dl`/`dt`/`dd` with `data-k`, so the harness reads them as
  before. The Linearity section's two-column `.pairRow` is now two rows, one under the other.
- From Field.tsx itself: `Field` with `group` for the colour (the picker) and the Trace scope (its radios; was a
  `fieldset`, now the plotter's `role=group` with the same name and `inl-look-scope`), `Row` for lone buttons (Reset
  this trace, Swap, the links' Remove and Use … as the code log), which no longer stretch over the panel.
- Choices (`select.input`) read in the page's font, as the plotter's PlSelect; numbers stay mono.
- Test ids, words and behaviour are unchanged; the width, marker size and opacity fields are now named "Line width",
  "Marker size", "Opacity" with the unit after the control (they were "Line width px" with the unit in the label).

## The plotter's rule at 240 px, measured

The plotter's right panel cannot be narrower than 280 px (its own limit), so ui-rows.mjs sets its pane to 240 px in
the page and measures its Inspector with a trace inspected: 13 rows, every label left of its control on one line,
none under its label (a grid, which never wraps). INL mirrors that: at 240 px a long label wraps within its 38 % column
(and the automatic value under it), the control stays right of it, centred.

## Checks

- New, in area `studio` (ui-rtabs.mjs → [ui-rows.mjs](../../scripts/harness/inl/ui-rows.mjs)): at 1440 with log A
  opened and Trace, Data, Steps and Linearity open, 46 rows (Trace 7, Data 9, Steps 18, Linearity 12) at 300 and at
  240 px each have the label left of the control with the vertical centres within 4 px (worst 0 px).
- Areas run alone on the build: settings 32, traceinsp (with plotlooks and rowopen) 45, plotlooks 45, a11y 53,
  contrast 6, studio 72 (was 66): all PASS. B-JS **115.5 kB** in six chunks (was 115.4; budget for W4c 115.8).
- The whole `npm run ui`: **1568 PASS, 0 FAIL** (W4b-2: 1562). `npm run verify` passes.

## The shot, and what still differs

`scripts/harness/inl/out/w4c-vs-plotter.png` (Dark, 1440): INL's Inspector with log A opened beside the plotter's with
V(in) inspected. The rows now match: the label's column, size and colour, the control's height and border, the unit
after the control, the colour picker, the section heads. What still differs (BL468): INL's choices are native selects
where the plotter has its PlSelect (a button with its own list), and INL's buttons (Reset this trace, Auto, Default,
Swap) are lighter than the plotter's bold `toolBtn`; INL's head button is × back to Analysis where the plotter's
collapses the panel (W4b-1's choice, D61); INL's number fields show the automatic value under their label, which the
plotter has no counterpart for.
