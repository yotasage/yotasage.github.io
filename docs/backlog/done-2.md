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
