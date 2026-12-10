# Notes from step W6: checks of phase 8

Step W6 of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. Harness and docs; no page code changed but
the status note's words.

## What changed

- **Area `shots`** gains sheets 20–32 of phase 8's layout
  ([ui-shots-w6.mjs](../../scripts/harness/inl/ui-shots-w6.mjs); `npm run ui -- --area shots --w6` makes only these,
  about 4 minutes against a running build). ui-shots.mjs exports `openAs`, `openPair`, `settle` and `sheet` (now with
  a width limit) and calls `w6Shots` after the P7 sheets. 18 contexts (Light, Dark, HC × 1440, 1024, 390 × EN, NB),
  each: the toolbar, the Data tab with the logs, Traces, Results, the Inspector with a log, the pair and the INL trace
  (opened by a row's press), the Data tab with nothing open. 301 checks (no sideways overflow, panel on screen, each
  opening, no page errors).
- **Area `contrast`** measures phase 8's parts per theme
  ([ui-contrast-w6.mjs](../../scripts/harness/inl/ui-contrast-w6.mjs), 211 rows a theme): both panels' tabs, the Data
  tab with logs and with nothing open, the trash and ⋯ at rest and hovered, the Traces rows with an eye off, the marked
  row, the Inspector with a trace, a log and the pair, every field's and choice's boundary.
- **Status note** (`inl.note.text`, `inl.note.detail`, EN and NB): names the layout like the Plotter's, the Data and
  Traces tabs with remove and undo, the view tools in the toolbar, Results and Inspector and a press opening the
  settings; "about 1,600 checks"; "not done yet" adds the faint chosen tab and field edges in Light and Dark (BL473).
- Docs: howto.md ("The panels and the toolbar"; Traces ▾ and the Setup sheet replaced by the Traces tab and the
  Inspector), ux.md (the left panel's rules, the Traces tab), design.md (the Data and Traces tabs' look, contrast in
  phase 8), modules-harness-ui-2.md, plan.md, plan-done.md (phase 7's state moved there).

## What the sheets showed

Looked at: 20 (left panel 1440 EN), 21 (right 1440 EN), 26 (left 1024 NB), 27 (right 1024 NB), 28 (toolbars), 29 (phone
Data sheet EN), 30 and 32 (phone right sheets EN, NB). Nothing overflows sideways, no text over text, the panels at
D62's widths (Data 280 and right 300 at 1440; 260 and 280 at 1024, Data overlaying), every NB word translated (Data,
Spor, Resultater, Inspektør, Åpne filer, Lim inn tekst, Prøv et eksempel, Fortsett der du slapp). The toolbar is one row
at 1440 and 1024 in both languages; on a phone the view tools take a second line (D57). Two small findings:

- The plotter's `PlSelect` cuts a long value with an ellipsis and no title in the narrow Inspector: the pair's
  Differential "Matched in time (de…" at 300 px (whole at 390), the log's step kind "Automatic: DAC staircase" at 280
  px. A plotter file: **BL474**.
- The contrast of the shared studio look (below). Seen once in the first of three runs: the Light 390 NB pair's Sweep
  trace showed line width 1.25 where every other shot showed 1; not seen again in two more runs of the 18 contexts.

The detector's first runs flagged text over text in the Results rail: the rows inside the closed "More figures"
`<details>` keep their boxes in Chromium; `checkVisibility` now leaves them out.

## Contrast (WCAG AA)

- Text and icons, lowest: Light 5.33, Dark 4.93, HC 11.05 (the pair block's grey line "100 % of the edges coincide"),
  every other text above. The marked trace row is told from the list at 6.32 / 7.54 / 16.57.
- **BL473** (the plotter's shared look, printed as a NOTE, not failed): the chosen panel tab is told from its well at
  1.12 / 1.09 / 1.12 (Light / Dark / HC; its text is bold and 15.9–21:1), and the fields' and choices' boundaries at
  1.34–1.42 (Light) and 1.44–1.86 (Dark); HC's boundaries are 16.6–21. The fix belongs in the plotter's files for all
  three studio tools once the coordinators agree.

## Numbers

- Whole `npm run ui`: **1630 PASS, 0 FAIL** (W5d 1629; contrast adds one check, its W6 rows are inside the area's
  table check). Area `shots --w6`: 301 PASS; area `contrast`: 879 rows a run, PASS.
- B-JS **116.1 kB** gzip in 6 chunks (116.0 at W5d; the longer status note), budget 120.
- `npm run verify`: typecheck passed; `npm test` lost four timing tests of the plotter and waveforms under load (an
  analysis job's 10 ms yield, the spectrogram steps, the hand-off copy shares), which pass alone (1078 of 1078);
  `npm run check:repo` and `npm run build:export` (69 routes) then passed run separately.
