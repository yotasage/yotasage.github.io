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
