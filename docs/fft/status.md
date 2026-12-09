# FFT & Spectrum Analyzer: status

Each step of the [plan](plan.md) with its state. Details and each step's "Done when" are in
[milestones.md](milestones.md) (U1–U6's entries in [milestones-done.md](milestones-done.md)). Split out of plan.md on 2026-12-09 to keep it under the 40 kB doc rule.
The rows of the finished steps S, A, P and U1–U7 are in [status-done.md](status-done.md).

| Step | What | Status |
|---|---|---|
| | **Checkpoint 1: the numbers are right** (accuracy table green; the owner may try it; the work does not wait) | **Reached** (A4b, 2026-12-08): see the paragraph under this table |
| | **Checkpoint 2: consistent and smooth** (benchmark again) | **Reached** (2026-12-09, [notes-CP2.md](notes-CP2.md)): see the paragraph under this table |
| U8a | Research: the plotter's drag zoom (the INL & DNL analyser's D51), movable harmonic and fundamental labels, annotations (owner, 2026-12-09); proposes D41–D43 and the code steps | **Done** ([notes-U8a.md](notes-U8a.md)); D41–D43 taken |
| U8b | Drag zoom as the plotter's (D41 = the INL & DNL analyser's D51; page, small engine) | **Done** ([notes-U8b.md](notes-U8b.md)): `lib/fft/plot/drag.ts` in the scene chunk (equal to the plotter's `resolveBoxZoomRect` on 6000 drags); right drag in every tool (area X+Y, X strip X, Y strip Y, right on Integrated noise), Alt zooms out, Pointer's left drag after 5 px, middle and strip pans, the context menu off over the plot area and strips and once after a right drag, the wheel as the plotter's (Alt pans Y, Ctrl+Shift zooms Y), the 2 s drag hint once, V/H/Z; the Markers tab's table lazy. check 474 PASS, 1 XFAIL; ui 410 PASS, 0 FAIL; npm test 1065 pass; B-JS 249.9 kB |
| U8c-1 | Movable callouts, the engine (D42): model, undo, session, placement, exports, the shared `leaderDash` | **Done** ([notes-U8c-1.md](notes-U8c-1.md)): `FftDoc.labels` per tab and marker id (session yes, link no; hostile entries dropped and named), `label`/`labels` actions with "Move label {name}", "Reset label {name}", "Reset label places" (EN/NB), a removed pin's callout dropped in the same entry; moved callouts placed first, clamped by 4 px, never hidden, solid leaders, the automatic ones clear of them and dashed in every format (TikZ and matplotlib too); `labelMarks.ts` for the drag; `leaderDash` on the plotter's markers (cleared with the INL & DNL session). npm test 1096 pass; check 487 PASS, 1 XFAIL; plotter check 257 PASS; ui 413 PASS, 1 FAIL (phone timed out once; alone 16 PASS); B-JS 251.3 kB |
| U8c-2 | Movable callouts, the interaction: room first (usePlotTouch on the first touch), drag, double click and tap, long press, Show ▾ "Reset label places", the Markers tab's ↺, ui rows | **Done** ([notes-U8c-2.md](notes-U8c-2.md)): touch's own gestures (plotTouch.ts) load on the first touch, the first finger adopted; a Pointer drag (mouse, pen, one finger past the slop) moves a callout as one entry "Move label {name}" (Escape or a cancel none), live outside React; press order cursor line → callout → strip → box; the hand; no click pin after it; double click or tap on a moved one puts it back; a long press on one places no A; a second finger pinches; Show ▾ "Reset label places" and the Markers tab's ↺; `data-labels`; BL332 left. npm test 1102 pass (6 new); check 487 PASS, 1 XFAIL; ui 443 PASS, 0 FAIL (area `labels` 27); B-JS 251.4 kB (0.13 kB left) |
| U8d-1 | Notes (D43), the model, the figure and the exports: room in B-JS first (the callouts' edits off the first load, the notes checked in the async restore) | **Done** ([notes-U8d-1.md](notes-U8d-1.md)): the store's generic `edit` (labelEdits.ts takes U8c's callout logic off the first load); `FftDoc.notes` (session yes, link no; checked by notesCheck.ts, loaded by `restoreSession` only for a session with notes; 100 000 notes, `__proto__`, NaN, 1 MB text, unknown tabs dropped and named); notes.ts add, edit, move (body, tip, tail), delete, one entry each with EN/NB words; spectrum notes hide in another unit or scale (`notesHidden` counts them); figureNotes.ts maps them to the plotter's annotations (theme ink, right axis on Integrated noise), drawn on the page and in every export; noteMarks.ts places, hits and drags. npm test 1127 pass, 0 fail (25 new); check 487 PASS, 1 XFAIL; plotter check 257 PASS; ui 443 PASS, 0 FAIL; B-JS 251.42 kB (0.08 kB left) |
| U8d-2a | Notes: the Text and Arrow tools, the press router, the editor (ItemTextEditor), place, edit, move, delete, the part's wait; area `notes` | **Done** ([notes-U8d-2a.md](notes-U8d-2a.md)): room first (the callouts' check and the link's reader and encoder off the first load), B-JS 250.75 kB; npm test 1127 pass; check 487 PASS 1 XFAIL; ui 469 PASS 0 FAIL (area `notes` 29) |
| U8d-2b | Notes: the Notes list in the Markers tab with the unit line, phone and touch, the `onehome`/`a11y`/`phone`/`touch` rows | **Done** ([notes-U8d-2b.md](notes-U8d-2b.md)): NotesList.tsx (a chunk of its own under the Markers table): rename, Show, Delete, Delete all, the unit line; touch: a Text tap, an Arrow finger, a finger moves a note, a long press edits, a pinch lets a taken note go; npm test 1127 pass; check 487 PASS 1 XFAIL; ui 492 PASS 0 FAIL; B-JS 250.9 kB |
| U8d-3 | Notes: styling as the plotter's (size, bold, colours, alignment) | **Done** ([notes-U8d-3.md](notes-U8d-3.md)): the fields PlotAnnotation carries on `FftNote` (colours, size, weight; a text box's alignment, opacity, border, padding), checked one by one in the session, one entry each, a lazy Style popover in each Notes-list row (ColorSwatchPicker, PlSelect, contrast in three themes), every export; npm test 1138 pass; check 487 PASS 1 XFAIL; ui 515 PASS (hover 1 FAIL once, alone 0); B-JS 250.9 kB. **U8 done** |
| X1 | Start screen, drop anywhere, Ctrl+O and Ctrl+V, recent files, examples with thumbnails, errors with a fix | In progress (X1a done; research [notes-X1-research.md](notes-X1-research.md)) |
| X1a | Recent-files store and thumbnails (engine) | **Done** ([notes-X1a.md](notes-X1a.md)): `ys-fft` v2 with `files` (a recent file kept as a Blob, its companion and fix), the v2 list in `lib/fft/state/recent.ts` off the first load (12 entries, 256 MiB, quota retry, hostile records named), `ReadFix.raw` checked in the worker's `read`, `ReadProblem.raw` offers the raw-samples form, `recentThumb.ts` (≤ 128-byte thumbs, SVG path), the examples' thumbs as data with a recomputing test. npm test 1154 pass, 0 fail (16 new); check 487 PASS, 1 XFAIL; B-JS 251.0 kB |
| X1b-1 | The start screen and recent files on the page | Not started: the page starts empty, a lazy StartScreen with Open, Paste, recent files (thumbs) and examples; every file remembered with `rememberFile`, big files re-read on restore; preset generators off the first load |
| X1b-2 | Open from anywhere | Not started: window drop with an overlay, paste outside text fields, Ctrl+O and Ctrl+V |
| X1c | Error cards | Not started: a lazy ReadErrorCard with the fixes, "Read as raw samples" with its form (`ReadFix.raw`), "Pick the missing file" for a pair |
| X1d | B-OPEN-WAV | Not started: measured with X1b-1 in, then the probe on fewer segments to ≤ 1.5 s |
| X2 | Keys and palette from one table, a settings link that reproduces the analysis, automatic choices as chips | Not started |
| E1 | Exports through the plotter's scene: SVG, PDF with embedded fonts, PNG, TikZ, matplotlib, parity matrix; one Export dialog with preview and publication presets; the conditions caption | Not started |
| E2 | Results exports and a one-page measurement report | Not started |
| | **Checkpoint 3: benchmark; the owner uses it** | |
| N1–N10 | New features (all approved, Q4): decimation (BL228), Compare as overlays with a shared setup, complex and I/Q input, averaging and hold modes, ADC sweep across files, phase noise and jitter, two-tone and multitone, spur hunting, theory linked from each number, links to the other tools | Not started |
| R1 | Release: status note, `howto.md`, README, CLAUDE.md section, Open Graph image, final benchmark | Not started |

**Checkpoint 1 (for the owner): the numbers are right.** The accuracy table (`npm run check` in `scripts/harness/fft`)
went from PASS 181, XFAIL 95 (S1) to PASS 312, FAIL 0, with one expected failure left (the results report, step E2).
On a non-coherent tone with a true SNR of 96 dB the tool read 86.0 dB with Auto (Blackman–Harris), 33.0 with Hann and
31.5 with Hamming (S1a, N = 65 536, half a bin off); now Auto (a Kaiser window fitted to the level) reads every such tone within 0.07 dB, and Hann,
Blackman, Blackman–Harris, Kaiser and Tukey within 0.05 dB (the other windows say that leakage limits them and stay
within 0.06 dB of that limit). A tone 1e-4 cycles off an integer, which read 74.8 dB as "coherent", now reads within
0.2 dB. A tone's peak reads its level in dBFS with every window (A-LEVEL, 12 windows), the plotter's spectrum agrees
with this tool to the digit, and every format the plotter reads opens here too. The benchmark's T1 (a 16-bit ADC,
SNR −1.41 dB off in S2b) is next measured at Checkpoint 2.

**Checkpoint 2 (for the owner): the benchmark again.** On the four benchmark tasks the tool now needs fewer actions
than any alternative that does the whole task (T1 11 against 15 for HSDC Pro, T2 7 against 14 for the scope). Its own
work also beats the Python script's whole run on T1, T2 and T4: 0.99 s against 2.04 s, 1.72 against 1.99 and 0.63
against 1.71 (MATLAB takes 12 to 31 s). T2 was lost in S2b, but a band change no longer redoes the Welch.
T1's SNR, SINAD and ENOB, wrong in S2b, are now right within 0.06 dB. Two things are still not right. T1's PDF is
10 × 7.5 in with no size setting, not a 3.5 in IEEE column; that is step E1. T2's spur level reads 0.81 dB low on the
Welch spectrum (BL320), with a false "coherent" in its cycles row (BL321). The budgets pass, apart from opening a
40 MB WAV, at 1.7–1.8 s against 1.5 s on a busy machine (1.29 s quiet at U5c, step X1).

