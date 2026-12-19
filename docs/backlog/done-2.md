# Backlog — Done and removed (2)

Completed and merged items moved out of [../BACKLOG.md](../BACKLOG.md), continued from [done.md](done.md) when it
reached 40 kB (2026-12-18). IDs are never reused.

Done: BL437, BL261, BL416, BL417 and BL410 (INL & DNL analyser: the status line's last warning cut at the edge; the
warnings also in the dock's Notes tab; a range chip and keys on the minimap; the chart's note readable in full on a
touch screen; the note and toolbar rows outside any landmark), done 2026-12-18 in step K8 on `inl-dnl-3`: the status
line moved to `components/Inl/StatusLine.tsx`, warnings that do not fit whole are hidden and counted on a "+n more"
chip that opens Notes ("n warnings" on a phone), Notes lists every warning first as a link to its place, a range chip
opens the Sweep tab once a range or a left-out stretch is chosen, the minimap pans with ←/→, Home and End, the chart's
note (and the ADC box's) is a button that shows its full text, and the analyser, Theory and Export tabs each sit in a
`main` landmark with the top rows in a named section (axe: no `region` finding in Light, Dark and High Contrast);
notes in [../inl-dnl/notes-K8.md](../inl-dnl/notes-K8.md).

Done: BL270 and BL245 (INL & DNL analyser: the normalised combination bent by a partial run; N on P's codes without an
ideal line and the pooled-separately differential without per-run results), done 2026-12-18 in step K5 on
`inl-dnl-3` ([notes-K5.md](../inl-dnl/notes-K5.md)): `lib/inl/linearityNorm.ts` alternates the runs' fits and the pool
until it settles (the synth's bend 0.077 → 9·10⁻⁶ LSB; `ref.py` does the same), N on P's codes carries N's line through
the level relation (`idealOnCodes`), and `PairLinearity.pooledRuns` pairs each P run with the N run holding most of its
paired visits. The engine halves of BL299, BL400 and BL258 were done in the same step; their page parts stay open (K10).

Done: BL499 (INL & DNL analyser: export-only values in first-load modules), done 2026-12-19 in step K13a on `inl-dnl-3`: plotState.ts `setNotes`/`legendOf` (with `setPlotView`) moved to `lib/inl/plot/plotEdit.ts`, headline/config.ts `figOf`/`headUndoLabel` (with `editHead`, `shownTiles`) to `lib/inl/headline/edit.ts`, view.ts `pointsYExtent` (with `fitPanel`, `kindOfKey`) to `lib/inl/plot/viewMore.ts`; with the clock chip and robust.ts no longer pulled in by `aheadWords` and `studentT975`, pairClocks.ts by the log panel, and 47 words that are only shown later, B-JS fell from 119.9 to 115.7 kB with the page unchanged ([../inl-dnl/notes-K13a.md](../inl-dnl/notes-K13a.md)).

Done: BL246 and BL291 (INL & DNL analyser: the coverage study widened; the drift model's coefficient uncertainty in the
corrected bars), done 2026-12-19 in step K6b on `inl-dnl-3`: check-coverage.mjs has 4 and 6 runs, a segmented DAC, a
code step of 2, offset and gain alone and the drift path (short runs and owner-like long ones), with the 200-seed table
in [../inl-dnl/notes-K6b.md](../inl-dnl/notes-K6b.md) (every case 95 ± 3 on average but the owner-like drift path,
85–87 %, which BL291 does not explain: BL584); `lib/inl/linearityModel.ts` adds gᵀ·Cov·g of the model to every bar of
the drift-corrected table, never narrowing a 95 % interval (Welch–Satterthwaite guard), checked against `ref.py` to
1e-9; A0's corrected INL bar at code 31 ±0.0274 → ±0.0288 LSB, A3 and A8 unchanged.

Done: BL432 and BL434 (INL & DNL analyser: a note's text as rich text; selecting and moving a note by keyboard), done 2026-12-19 in step K14 on `inl-dnl-3`: a note's text goes through the plotter's rich-text code unchanged (`V_{out}`, `x^2`, `\mu`, `\Omega`), drawn alike on the chart, in PNG/SVG/PDF, the report, the Python script (matplotlib maths text) and TikZ (`\textsubscript`/`\textsuperscript`); full TeX would need plotter files and was not added. On a focused chart Tab and Shift+Tab step through its notes, the arrow keys move the selected one (Shift: 10 px; a held key is one undo step), a marker moves by code, Enter or F2 edits, and a live region says what is selected. BL433 is narrowed to code markers on the other charts ([../inl-dnl/notes-K14.md](../inl-dnl/notes-K14.md)).

Done: BL582, BL257, BL241, BL299, BL258 and BL400 (INL & DNL analyser: the Steps inspector's trims per band; a typed code count; noisy visits filling run holes; typed ideal values per side; the differential's ideal line from the sides'; leaving the ideal line out), engines in steps K2, K3 and K5, pages done 2026-12-19 in step K10 on `inl-dnl-3`: the Steps section lists each length band's trims (and says fixed trims apply to every band), Levels and codes has "Codes the source has" with a sentence of what the runs show and the "Noisy visits fill run holes" toggle (off), Linearity has Ideal line None, "N has its own ideal values" and "Use the sides' line"; each is one undo entry, kept in the settings memory and the link, and settings and links from before K10 read the same. BL463 is narrowed (removed readings held while a join, split or move is within undo reach), BL245's page part is BL585 and the "% FS" wording without an ideal line BL586 ([../inl-dnl/notes-K10.md](../inl-dnl/notes-K10.md)).

Done: BL247, BL244 and BL584 (INL & DNL analyser: a run-to-run model of the bit weights for the INL bars; the covariance of INL across codes and the LSB's own uncertainty; the drift-corrected bars' under-coverage on owner-like runs), done 2026-12-19 in step K6c on `inl-dnl-3` ([notes-K6c.md](../inl-dnl/notes-K6c.md)): `lib/inl/runModel.ts` fits every run's change of the bit weights (full covariance over the runs, R − 1 df, a pooled residual) on the levels after each run's own line and gives the INL bars of both measured lines and the bit weights' `errorU` with Student t on runs − 1 degrees of freedom; `linearVariance(model, c)` is the covariance of any linear function of the levels (BL244), and `UNCERTAINTY_MODEL` says the LSB's own uncertainty adds under 10⁻⁵ LSB. On the drift-corrected path the model also takes smooth patterns in the code (Legendre columns from the drift model's degrees, over the codes the runs share): the owner-like drift path covers 98.4 / 96.6 / 96.2 % (INL terminal, best fit, DNL) at 200 seeds instead of 85.4 / 88.6 / 96.2 % (BL584). At 200 seeds every case's INL covers 95.0–98.8 % and 94.8–98.3 % at the codes where a moved bit switches on (D23: 87.3–98.0 %); A0's 95 % bar at mid-scale ±0.0097 → ±0.032 LSB (two runs, t(1)), A3 and A8 unchanged; values unchanged; ref.py checks the model to 1e-9. BL587 added (DNL of two drifting runs, 91–93 %).

Done: BL439, BL289, BL268 and BL266 (INL & DNL analyser: stepping codes ten at a time and jumping to the max |INL|/|DNL| code; the Averaging tab's several codes and every code's minimum τ as a strip; a picked Drift visit with its readings, Show in overview and other codes beside it; the pair's P − N drift), done 2026-12-19 in step K11 on `inl-dnl-3` (c129872d, 01f2273d; [../inl-dnl/notes-K11.md](../inl-dnl/notes-K11.md)). BL267, BL419 and BL263 (the Runs difference view after each run's fit, on by default with normalised runs; a picked code's block on an ADC log in the rail; the plotter's axis badges on INL, DNL and Transfer, with Show ▾ "Readout box" kept), done 2026-12-19 in step K11b (5ddda73c; [../inl-dnl/notes-K11b.md](../inl-dnl/notes-K11b.md)); the badges on the other charts and the readout box's default are BL588.

Engine halves done (rows narrowed to their page parts, still open): BL285, BL286, BL287, BL271 and BL272 (INL & DNL analyser: the differential's Allan curves; the Allan deviation's bounds by noise type and the clipping on its series; the weighted polynomial INL with its order; up − down with bars and the offset between directions; the noise of the differential and common mode and the 1/f part per code), done 2026-12-19 in step K7 on `inl-dnl-3` (d934cbdf; [notes-K7.md](../inl-dnl/notes-K7.md)): lib/inl/pairAllan.ts, allanStats.ts, chi2.ts, polyChoice.ts, updown.ts and noise.ts `pairNoise`, checked against numpy/scipy in check-k7.mjs with ref_k7.py; the owner's results unchanged.
