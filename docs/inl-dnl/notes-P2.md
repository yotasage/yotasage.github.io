# Notes from step P2: the notes on first use

Step P2 of [milestones-4.md](milestones-4.md) (D56 in [decisions-2.md](decisions-2.md), BL440). The parts and how they
load are in [modules-page-parts.md](modules-page-parts.md), the notes' files in
[modules-page-view.md](modules-page-view.md) "The notes"; the check is areas `bjs` and `parts` of `npm run ui`.

## What loads when

The notes' code is the part `notes` ([notesPart.ts](../../components/Inl/notesPart.ts)): ChartNotes.tsx (the V5b hook,
now `useNotesImpl` inside `ChartNotesHost`), NoteParts.tsx, noteOps.ts (the changes, split from plotNotes.ts),
noteSources.ts and lib/inl/plot/annotate.ts with annotateForm.ts: one chunk of 8.4 kB gzip. The first load keeps
plotNotes.ts' store (notes, selection, caps, orphans, keys) and the thin [useChartNotes.tsx](../../components/Inl/useChartNotes.tsx).

- **Asked for** by every chart's thin hook while a note tool is chosen (Notes ▾, T, A, M) or the chart has notes; by
  InlTool while the page holds any note (a session file, an undo that brings one back); by exportRun.ts' `saveFigure`
  before it builds a figure when any note exists; and fetched on idle with the other parts (`prefetchParts`), so in
  use it is nearly always there before anyone chooses a tool.
- **The wait**: on the status line only ("Loading the notes…" after 150 ms, `inl.part.notes`). lazyPart.tsx now shows
  one wait per part however many components ask (both charts ask for `notes`; before, the line read "+1 more").
- **Before it arrives** a chart draws no notes, has no `data-notes`, and a press with a note tool on the box is held
  (no code picked); the tool stays chosen and the first press once the part is there places the note (area `parts`).
- **After**: the thin hook renders `ChartNotesHost` as `overlay`; the host fills a ref with `draw`, `figure`, `skip`
  and bumps the hook when its `draw` changes, so the charts' drawing effects (keyed on `nt.draw`) run as before.
  ResultCharts now always renders the overlay, `quiet` while a More ▾ chart is shown (state kept, as before).
- **The report**: reportInput.ts imports annotate.ts itself, so the export chunk carries it (it loads before it draws).
- `NoteCommit` now takes the label ready made (`(label(t), next)`), so InlTool no longer imports `noteUndoLabel`.
- ResultCharts hands its data as `NoteDraw.results` and the part makes the marker source (`resultsSource`).

## B-JS

| | B-JS | Chunks (gzip) |
|---|---|---|
| Before (P1's build) | **119.0 kB** | 48.0, 27.5, 17.6 (notes and looks), 12.6, 12.3, 0.9 |
| After (this step's build) | **113.0 kB** | 44.8 (page entry), 28.8 (strip, Export menu, view tools), 13.7 (looks, plotState, their undo labels; the notes gone), 12.3 (setting fields), 12.3 (Logs panel), 1.0 (part loaders) |

6.0 kB saved: 8.4 kB of notes code out, the thin hook, the host plumbing and the shared-wait code in. The notes'
words (`inl.ann.*`, in inlLooks.ts) stay in the first load: Notes ▾ shows some, and moving the rest would save under
0.5 kB. Area `bjs`'s limit stays at 120 kB (the milestone does not lower it).

## For P3–P6

- Room: 7.0 kB under 120 kB. D56's budget per step (P3 ≤ +2.0, P4/P5b ≤ 0.3, P6c ≤ 0.2) fits.
- A component that draws notes calls `useChartNotes` and renders `nt.overlay` always (use `quiet` to hide it); a new
  export path that draws notes awaits `NOTES.load()` first when `anyNotes()`.
- docs/inl-dnl/modules-harness.md is 39.8 kB: the next step that adds to it splits it first.

## Checks

Areas `bjs` (113.0 kB), `parts` (21, with the notes' slowed wait), `annotate` (53: made, moved, edited, deleted,
undone, in the SVG, PDF and report, saved and opened in a fresh browser), `plotview` (323, with the looks), `report`
(10), `exports` (47), `memory` (13), `contrast` (6) pass; `npm test` (1021, the 29 chart goldens unchanged) and
`npm run typecheck` pass, and `npm run check:repo`. The whole `npm run ui`: **1331 PASS, 0 FAIL** (B-JS 113.0 kB).
