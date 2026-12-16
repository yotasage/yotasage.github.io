# INL & DNL analyser: notes of step E7b (checks and docs, the state of phase 10)

Step E7 of [milestones-7.md](milestones-7.md), after E7a fixed the faults left before it.

## Sheets of the Export tab

New area `shots` part [ui-shots-e7.mjs](../../scripts/harness/inl/ui-shots-e7.mjs) (`--area shots --e7` alone, about
6 minutes): sheets `out/v6b-sheet-33.png`–`48.png`, the tab with three figures in Light, Dark and HC at 1440, 1024 and
390, EN and NB: the whole tab, the Figure, Look and Files tabs, the Python view, a save under way (PNG and JPG at 1200
dpi, then Cancel) and the pair's figure after log A is removed. Looked at; faults found and fixed:

- The Codes table's source in Data and documents was cut to "A…" at 1024 (the two Save buttons took the row): the
  source keeps 5.5 rem and the buttons wrap under it (`.dataRow .dataPick`, styles/InlExportTab.module.css).
- The legend's automatic place "Where it covers no data" / "Der den ikke dekker data" was cut in its field at 1024 and
  in NB at 1440: now "Clear of the data" / "Fritt for data".
- NB "Én mappe per format" (ZIP layout) was cut at 1024: now "Mappe per format".

After the fixes the E7 views print no NOTE (no text cut, none over other text). Put in the backlog: BL498 (the gone
figure's Source shows "—"; the Look tab's shared page setup has native selects and BL461's cut placeholder) and BL497's
file stem with U+2212 (`A_B_A_−_B_inl.pdf`).

## Contrast

`exportContrast` (ui-exporttab-b.mjs, area `contrast`) also measures the Files tab and the Python view's text and
buttons: the lowest text in either is 6.32:1 (Dark); the fields' boundaries are W7's (3.59 Light, 4.06 Dark).

## Words

- The status note (EN, NB) names the Export tab and its formats; its "Not done yet" adds notes added in fields rather
  than on the preview and the settling chart's drawn formats only. B-JS 115.4 → 115.6 kB by those words.
- howto.md's "Saving your work" is rewritten for the tab; the toolbar line says File ▾ and Export.

## Backlog

BL496–BL499 in `docs/backlog/inl-dnl-2.md` (the writers' texts on data, the figure fields and file names, the
settings on screen, B-JS room). The INL range BL400–BL499 is used up; BACKLOG.md's next free is BL500.

## Checks

See "State at the end of phase 10" in [plan.md](plan.md) for every result.
