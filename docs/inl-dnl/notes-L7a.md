# Notes from step L7a (stage settings in the Inspector)

## Built

- The Inspector's sections Data, Steps, Levels and codes, **Pair** (new), Linearity, Advanced (module map in
  [modules.md](modules.md)): `InspectorSteps.tsx` (window, k, smallest step, clipping, settling automatic with its
  tolerance or fixed lead and trail seconds; the selected log's noise scale, edges, visits, dwell, suggested and used
  trims; the settling chart; the schedule with period, edges on and off it, missing ones, timing spread, and "place
  the missing steps"), `InspectorStages.tsx` (codes D6, pair D18, linearity D9/D10 with the ideal line and the bars,
  advanced), `SettingFields.tsx` (every field shows its automatic value or default and a way back).
- The settings are `InlEditState.stages` (`stageEdit.ts`), so every change is one labelled undo entry ("Threshold k
  (× noise) 8 → 0.5", "Bits: 6"); `applyStages` puts them in `defaults.steps`/`levels` (every log) and `linearity`
  (`ideal`/`diffIdeal` once bits and full scale are typed). The core's cache reruns only the stages a change affects;
  the summary dims while it runs and the waits show on the status line as before.
- The ideal line shows "Type the DAC's bits and full scale" until both are typed (the core uses the end-point line
  meanwhile); the differential has its own full scale and code-0 output (BL258). The offset error needs the output at
  code 0; the gain error does not.
- The summary shows the 95 % interval by default (it did since L6a) or u, with k and the degrees of freedom (`dfOfK`,
  the inverse of `studentT975`) in each bar's tooltip and the note "another run narrows it".
- `lib/inl/chart/settling.ts`: the aligned responses in % of the step, shown up to four times the longest trim
  (at least 8 readings; the owner's logs settle within one reading of J = 150), suggested trims dashed, used in the
  accent. Unit test `settling.test.ts` (3 tests).
- Ctrl+Z / Ctrl+Shift+Z now also work while a choice or a check box has the focus (a text field keeps its own text
  undo), so a changed select can be undone at once.

## Harness (`npm run ui`, Edge 158 headless, `next build` + `next start -p 3028`)

79 checks pass in the areas `shell`, `overview` (B-PAN draw p95 0.90 ms) and `settings`:

- Example: 221 edges, k auto 8, the chart drawn; k 0.5 → 7 145 edges in 285 ms, "Automatic" → 221; LSB end-point
  95.3356 mV → best fit 95.2175 mV; ideal line note, then 6 bits and 6.155 V: LSB 96.1719 mV, gain −0.548 LSB
  (−0.856 % FS); undo removes the gain row, redo returns it; DNL ± 0.010 (95 %, k 2.68, 4.4 degrees of freedom) →
  ± 0.004 (u), undo back.
- The owner's A0/B0: 149 edges; k 0.5 → 20 630 in 899 ms, back to 149; LSB 96.1762 → 95.9804 mV (best fit); ideal
  6 bits 6.155 V: gain +0.003 LSB (+0.004 % FS); DNL ± 0.036 (95 %, k 6.91, 1.4 degrees of freedom) → ± 0.005 (u).
- 390×844: the Inspector sheet (388 px) with the settings and the chart (364 px), no sideways overflow.
- `npm run verify` passes (863 unit tests, check:repo, static export of 69 routes).

## What L7b needs

- The dock (`InlDock.tsx`) has the empty tabs Codes, Visits, Runs, Levels. Per-visit edits (exclude, split, merge)
  need a field in `LogSettings` (none in the protocol yet) or a selection exclusion per visit; put them in
  `InlEditState` like `stages` so `settingsFor` sends them and undo covers them.
- Off-schedule edges are `StepsResult.schedule.off` (indices into `edges`): a warning chip can open the Steps
  section (`data-section=steps`) or mark the edge on the overview; the levels' `nonMonotonic`, `missing` and partial
  runs are in `LevelsResult`.
- Leftovers: BL256 (stage settings per log), BL257 (a typed expected code count), BL258 (the differential's ideal
  line from the sides').
