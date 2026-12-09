# Backlog — FFT & Spectrum Analyzer

Open backlog items for the FFT tool (`/fft/main`, plan in [../fft/plan.md](../fft/plan.md)) (8 rows). Index and next free ID: [../BACKLOG.md](../BACKLOG.md).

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
| BL307 | FFT | The Compare tab's Checks column lists the analysed datasets' check ids ("C1, C9") where Results writes each check in words (U4c-1, P18): give it the count and levels in words ("2 to look at") with each check's words in a tooltip or a line under the row | Seen in U4c-2's screenshots with three datasets; U4c-2 changes no words, and the numbers area's states have no Compare tab with several datasets; U6 (words) or a later page step |
| BL308 | FFT | The dock's wide tables on a phone: at 390 px the Harmonics table (409 px) and the Compare table (898 px) scroll sideways inside their own box in the dock's sheet (the sheet itself does not); give them stacked rows below 600 px as the Figures of Merit table got in A4b (P35: name, value, note), or drop the least needed columns there | U5a (the phone layout) keeps the tables as they are; `npm run ui` area `phone` lists the overflow as a NOTE |
