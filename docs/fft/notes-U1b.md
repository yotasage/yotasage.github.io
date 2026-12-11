# Notes from step U1b: the store on the page

**Done**: `FftTool.tsx`'s document state moved into U1a's store (P48), every edit one labelled undo entry with Undo
and Redo (P26), the session restored on reload (P25), the link read once and copied only (P51's hash). No layout
change but the two buttons at the end of the plot toolbar (U1c moves them). Files in [modules.md](modules.md).

## 1. What lives where

- **Store** (one per page, `FftStoreContext`): setup, `owned`, `followed`, signal, plot choices, the datasets' metadata,
  Compare's ids, view, ui (`workspace` synced from the page's tabs, `panels` for the three `<details>`).
- **Page** (FftTool): the samples by id in `dataRef` (kept while `referencedDatasetIds` holds them; else
  `dropDataset`), the result, `analysing`, read problems, notes, saved presets, `coherentOpen`.
- **Slices**: `PlotSlot`/`CompareSlot` read `plot`, `UndoRedo` the labels, `usePanel` the panels; FftTool reads setup,
  signal, datasets, followed. A plot choice no longer re-renders the sidebar.

## 2. Entries

| Edit | Action | Label |
|---|---|---|
| Setup field (NumField on Enter/Tab/blur, selects, checkboxes) | `setup` with the changed fields only (D18 `owned`) | "Window: Auto → Kaiser β 14" |
| A range's drag (Kaiser β, …) | `begin` (no label) … `commit` on pointerup | worded from the change at commit (store fix) |
| Gain, offset | `signal` on Enter or blur (`DraftNumber`; they were per keystroke) | "Gain: 1 → 2" |
| Plot choices | `plot` | "Plot tab: spectrum → time" |
| Files, paste, examples, sends | `openDataset` (store fix: `more`, `drop`, new ids join Compare) | "Open x.csv" |
| Snap | `setup {n}` | `fft.undo.snap` |
| Saved setup | `apply` | `fft.undo.preset` |
| Link on load | `apply` (`linkDoc`: an example link opens it) | `fft.undo.link` |
| Coherent setup | `begin` on open, Done `commit`, Cancel `cancel` | `fft.undo.coherent` |
| Worker lost | `load` without the lost files (history emptied) | — |

Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y on the document, not in text fields (`isTextEntry`) nor while Coherent setup is open.

## 3. Session

On mount: `restoreSession` only when `ys.fft.session.v1` exists (no IndexedDB open otherwise), `restoredDoc` makes
the examples again and falls back to the 12-bit example when nothing is left, `restoredNote` says lost files and reset
fields (`fft-session-note`), a restored workspace is passed to the page's tabs. Then the link and the `?fs=&f0=&n=`
bridge (then taken off the address, so a reload restores the session rather than the link), then `startAutosave` with
`flush` on `pagehide`. The analysis and received sends wait for this (`data-analysing` stays 1 until then).

Files: `rememberDataset` when the page holds the samples (`pageHolds`: read in the worker under 4 MB, or on the page);
the database is opened after the start so the samples are copied before an analysis can move them. A file only the
worker holds is named once in `fft-not-kept` (BL301 lets the worker keep it).

## 4. Checks

- Unit: store tests for `openDataset` `more`/`drop` and the label worded at commit; `npm test` 867 pass.
- `npm run ui` (whole): PASS 63, FAIL 0, XFAIL 2 (P8, P11); `today`'s P25 row passes; new area `undo` (8 rows:
  window undo/redo and tooltip, Ctrl+Z/Y/Shift+Z, typing adds none until Tab, Ctrl+Z in a field is the field's, a
  Kaiser β drag one entry, a reload restores a 4096-row CSV, window and tab with an empty history).
- `npm run check`: PASS 312, FAIL 0, XFAIL 1.
- `npm run perf -- --budget=B-SETTING,B-LONG,B-START,B-HOVER`: all PASS; B-START 226 ms (P2 267), B-HOVER p95 2.1 ms
  (2.0), B-LONG 0 long tasks. B-SETTING is bimodal on this machine in the worker's time (about 105 or 185 ms for the
  same job) on both the commit before U1b (9 runs: median 123 ms) and U1b (9 runs: median 198 ms, 5 runs: 188); the
  page's share (total − worker) is 11–17 ms in both, so the store adds no work per setting.
- `npm run verify` passes.

## 5. For later

BL301 (keep worker-held files), BL302 (bound the samples undo keeps for dropped sends), BL303 (join a slider's key
steps). U1c splits FftTool into the shell's consumers and moves Undo/Redo into the studio toolbar.
