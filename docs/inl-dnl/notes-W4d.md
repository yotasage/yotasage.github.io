# Notes from step W4d: the Inspector's choices and buttons in the plotter's look (BL468)

Step W4d of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## What changed

- Every choice of the Inspector is the plotter's `PlSelect` (components/Plotter/PlSelect.tsx, imported unchanged): the
  `ChoiceField`s of every section (15 with log A opened and every section open: line, divisor, combine, runs, interval,
  weights, align, direction, settling, the ADC mode and input, the links' reference, mode, code log and auxiliary; the
  pair's differential with the pair) and the Trace section's line style `inl-look-dash` and markers `inl-look-marker`.
- [SettingFields.tsx](../../components/Inl/SettingFields.tsx) has `Pick`, a PlSelect whose button (the role=combobox,
  test id = the old select's id) is given the old `id` after mount, as PlSelect takes no id, so the row's
  `<label for>` still names it and ui-rows.mjs measures it; the label is also its `ariaLabel` (names its list too).
  The default's words ("… (default)"), the values, "Default" back and the undo entries are as before: PlSelect calls
  `onChange` only for another value, so one entry per choice.
- The Inspector's buttons (`.back` of [InlSettings.module.css](../../styles/InlSettings.module.css): Automatic,
  Default, Clear, Reset this trace, Swap, Edit the clock, the links' buttons) mirror the plotter's `.toolBtn` rules
  (weight 600, `--pl-line-strong` border, `--pl-radius-s`, `--pl-panel`, accent border on hover, disabled at 0.45)
  rather than import styles/Plotter.module.css (28 kB) into INL's chunks. One rule more than the plotter's:
  `line-height: normal`, as INL's panel sets 1.5 and the plotter's buttons do not inherit it (28.9 px tall without it).
  The reset buttons beside a field are this same button, 24.9 px tall beside a 30 px field.
- `select.input` (W4c) is gone: no native select is left in the Inspector.
- Out of scope, BL469: the selects outside the Inspector (the dock's log, the codes' source, the chart's source, the
  overview's colour, the headline editor's, the notes' size).

## The harness helper

[ui-insp.mjs](../../scripts/harness/inl/ui-insp.mjs) `pickChoice(scope, testId, value)` (scope a page or a locator):
scrolls to the combobox, does nothing when the value is chosen, else opens it and clicks the option
`[data-testid=<id>-list] [role=option][data-value=…]` (5 s), presses Escape and throws when the option is not there,
and returns the value read back; `choiceValue(id)` and `choiceText(id)` read a combobox in `page.evaluate`. Every
`selectOption` on `inl-set-<choice>` and `inl-look-dash|marker` uses it (ui-adc, -annotate, -codesel, -drift,
-exports, -headhome, -inventory, -memory, -plotview, -results, -settings, -traceinsp); readers of `.value` or
`selectedOptions` read `dataset.value` or the text (ui-adc, ui-tables). Also: `openSection` reads, clicks and checks
that the section stayed open, up to three times (the pair's Pair opens itself on the pair's press, and a click read
just before that closed it again: area studio failed 3 of 6 runs on "every Inspector section opens" with the pair's
section closed); ui-traceinsp.mjs's focus-ring check takes PlSelect's ring (an accent border and a 1 px box-shadow in
`--pl-focus`, no outline) for a combobox.

## Checks, measured

- New in area `studio` (ui-rows.mjs `choicesCheck`, through ui-rtabs.mjs): at 1440 with log A opened and all 9
  sections open, no native select in the Inspector; 15 choices, each a role=combobox button named by its row's label,
  its text the chosen option's (each list opened), line, interval, combine and line style in the old words; the
  buttons Reset this trace and Default against the plotter's `plotter-inspector-align` in Light: weight 600, border
  1 px rgba(15, 23, 42, 0.17), radius 8 px, height 24.9 px, the same; Line by the keyboard (Down opens, Down moves,
  Enter) and Line style by the mouse each make one undo entry (one Undo brings the value and the undo button's words
  back). Area studio 78 PASS (was 72).
- Areas alone on the build: settings 32, traceinsp 45, plotlooks 45, a11y 53, contrast 6, studio 78, drift 29,
  codesel 42, adc 49: all PASS. B-JS **115.5 kB** in six chunks (unchanged; budget 115.8): PlSelect is in the
  Inspector's lazy part.
- The whole `npm run ui`: **1574 PASS, 0 FAIL** (W4c: 1568).

## The shot

[out/w4d-vs-plotter.png](../../scripts/harness/inl/out/w4d-vs-plotter.png) (Dark, 1440; was w4c-vs-plotter.png):
INL's Line style and Markers now read as the plotter's (its button, chevron and font), Reset this trace has the
plotter's bold button look (disabled at 0.45, as the plotter's Align to… when it cannot align). What still differs: INL's
head × goes back to Analysis (D61), and INL's number fields show the automatic value under their label.
