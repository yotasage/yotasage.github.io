# Backlog — Plotter & waveform viewer

Open backlog items for the plotter (`/plotter/main`, plan in [../plotter/plan.md](../plotter/plan.md)) (2 rows). Index and next free ID: [../BACKLOG.md](../BACKLOG.md).

BL210–BL222 were scheduled on 2026-12-04, when the owner asked for all of them (plan.md Q7): they are steps N2 and N4–N15 of [../plotter/milestones-2.md](../plotter/milestones-2.md); the move is recorded in [done.md](done.md). Work left out of a plotter step is added here with the next free ID.

| id | tool | what | why / trigger |
|---|---|---|---|
| BL223 | plotter | Move view bookmarks (`figure.bookmarks`) from the document into the per-figure view, so saving or deleting a bookmark is not an undo entry (architecture §3 lists them under View) | Left out of B2b: it needs a view field, a `ysplot-v2` change and an upgrade of saved files; today adding a bookmark is an undoable edit, which does no harm, and applying one already changes only the view |
| BL224 | plotter | Text fields and sliders of the panels give one undo entry per commit (blur or Enter; a slider per release), as architecture §4 and ux.md §4 say | Left out of B2b: panels call `onUpdateFigure` on every change (e.g. the title field in `StyleAndAxesPanel.tsx:228`), so typing a title gives one entry per keystroke; needs a commit-on-blur field or coalescing of equal-label edits in `history.ts` |
