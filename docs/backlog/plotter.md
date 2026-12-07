# Backlog — Plotter & waveform viewer

Open backlog items for the plotter (`/plotter/main`, plan in [../plotter/plan.md](../plotter/plan.md)) (3 rows). Index and next free ID: [../BACKLOG.md](../BACKLOG.md).

BL210–BL222 were scheduled on 2026-12-04, when the owner asked for all of them (plan.md Q7): they are steps N2 and N4–N15 of [../plotter/milestones-2.md](../plotter/milestones-2.md); the move is recorded in [done.md](done.md), as are BL224 (done in B2c) BL216 (the protocol packet table, done in N10), BL227 (the FFT tool's "Coherent setup…" panel) and BL222 (Bode gain and phase margins, done in N6). Work left out of a plotter step is added here with the next free ID.

| id | tool | what | why / trigger |
|---|---|---|---|
| BL223 | plotter | Move view bookmarks (`figure.bookmarks`) from the document into the per-figure view, so saving or deleting a bookmark is not an undo entry (architecture §3 lists them under View) | Left out of B2b: it needs a view field, a `ysplot-v2` change and an upgrade of saved files; today adding a bookmark is an undoable edit, which does no harm, and applying one already changes only the view |
| BL225 | FFT | Open a Rohde & Schwarz RTB2000 header and data pair (`.BXM`/`.BIN`, `.FXM`/`.FLT`) in the FFT tool: its file input takes several files, pairs them as the plotter does (`pairRtbFiles`) and reads the pair with `parseRtbPair` | Left out of N1r-b: the FFT tool opens one file at a time through `parseUploadedFile`, so taking two files is page work there; until then a lone `.BIN`/`.FLT` is refused with `missing-header`, and the plotter's "Send to FFT" carries an RTB trace over |
| BL228 | FFT | Integer decimation with an anti-alias filter as a new field of the FFT tool's setup (and in the "Coherent setup…" panel), so one FFT can cover more whole periods than 2²⁰ samples hold: the coherent setups then count decimated samples (fs/D) | Left out of BL227 (owner, 2026-12-07, its "Later" part): at 1.25 GS/s a 50 kHz tone has 25 000 samples per period, so 2²⁰ samples hold at most 41 periods; the filter must keep the tone and its harmonics of interest and say how far its passband ripple and stopband reach |
