# Backlog — FFT & Spectrum Analyzer

Open backlog items for the FFT tool (`/fft/main`, plan in [../fft/plan.md](../fft/plan.md)) (6 rows; BL307 and BL308 done in U5b-2, recorded in [done.md](done.md)). Index and next free ID: [../BACKLOG.md](../BACKLOG.md).

BL225, BL228, BL229 and BL230 were moved from [plotter.md](plotter.md) into the FFT plan on 2026-12-07 (step S0): BL225 is step A3, BL228 is step N1, BL229 is the whole plan and BL230 is steps U2 and U5; the move is recorded in [done.md](done.md). Work left out of an FFT step is added here with the next free ID.

The FFT plot's view maths (`lib/fft/plot/view.ts`, U2b-1) and the INL & DNL analyser's own (`lib/inl/plot/view.ts`) are to be
unified in `lib/plotter/` after both branches are merged: **BL413**, recorded on the `inl-dnl` branch in
[other.md](other.md) (agreed by both coordinators on 2026-12-08).

| id | tool | what | why / trigger |
|---|---|---|---|
| BL301 | FFT | Keep files over 4 MB for the next visit: the worker, which holds their samples, writes them into IndexedDB `ys-fft` itself (a `keep` request in lib/fft/worker/), so a reload brings them back instead of naming them in `fft-not-kept` | U1b keeps only datasets the page holds (read in the worker under 4 MB, or on the page) |
| BL302 | FFT | Received plotter sends dropped by the byte budget stay in memory while an undo entry refers to them; bound that (drop the oldest entries' samples with a "can no longer be undone" note) | U1b keeps every referenced dataset's samples, as ux.md §3 asks |
| BL303 | FFT | A slider moved with the arrow keys adds one undo entry per step; join steps of the same field within a short pause (the plotter's useFieldCommits keyboard rule) | U1b joins pointer drags only |
| BL304 | FFT | Read cursors A and B on the zoom FFT's (CZT) own grid while the zoom view is shown: today (U3b) they stay on the analysed DFT/Welch spectrum's bins and read that spectrum, which the Cursors tab says in one line; on the zoom's finer grid they would need their own bins, re-binning and the band numbers from the CZT points (and its noise calibration) | U3b, coordinator's decision; when the zoom FFT is used for close-in measurements |
| BL305 | FFT | The marker captions on the plot (f0, H2…, the spur, pinned markers) are drawn by the plotter's scene with its own `formatEng`: four significant figures, so a level reads "-0.5375 dBFS" where the rest of the page writes dB at two decimals (lib/fft/format.ts, U4a). Let the scene take the caption's formatter from the figure (a plotter change, announced to its plan) and use `fmtSi` there | U4a may not change shared plotter code |
| BL306 | FFT | A "Resampling rate" field in the Record section for a record on an uneven time grid (`setup.resampleFs` exists, read from links and sessions, but has no field), so check C14 (the resampled record cut by the memory budget) can offer "Lower the resampling rate to …" as its fix button | U4c-1 (D37) gives a check a button only for a setting the page shows |
| BL309 | FFT, INL & DNL | After both `fft` and `inl-dnl` are merged, make the headline strip (D38 on fft, phase 6 H0–H3 on inl-dnl) one shared component: the two copies under `components/Fft/`/`lib/fft/` and `components/Inl/`/`lib/inl/` built to the same spec, unified as BL413 unifies the plot view |
| BL310 | FFT | The Compare tab's checkbox column header (`th aria-label="Show on the plot"`) has no text of its own, so axe reports a minor empty-table-header in the compare-3 state (U6b-1, notes-U6b-1.md); give it visually hidden text (or a visible eye icon with its name) when the Compare table is next touched. A screen reader (NVDA) has not been tried by hand on the page: installs need the owner. |
