# Notes from step W3b: the plotter's Undo of "Remove file" (BL462)

Step W3b of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. A plotter fix, made here by the owner's
rule that the studio tools work as one and with the FFT coordinator's word.

## The cause

`handleRemoveDataset` (components/Plotter/usePlotterData.ts) took the dataset out of the page's list with
`setDatasets`, outside the history, and made one undo entry for the traces only. The data host (usePlotHost.ts
`syncDatasets`) posts `remove` to the core for every id that leaves the list, so the core dropped the samples at once.
Undo brought the trace rows back, but neither the dataset nor its data: on the first example, 3 datasets, Remove, Undo
gave 2 datasets and 4 trace rows that drew nothing.

## The fix

- **lib/plotter/heldDatasets.ts** (new, pure, unit-tested in heldDatasets.test.ts). A removed dataset is held as
  `{ shell, index, label }`, where `label` is the remove's `HistoryLabel` object. The undo stack keeps that same object
  through `pushEdit`, `undoEdit`, `redoEdit` and a gesture's commit, so `heldPlace(stack, label)` finds the entry by
  identity: done (past or running gesture), undone (future) or gone. `reconcileHeld` then makes the list agree. Undone
  puts the dataset back at its old index. Done takes it out. Gone drops the record: the entry fell off the cap of 100,
  a new edit after Undo cleared the future, or a new workspace or a loaded file reset the history. If the dataset is
  missing but the present's traces still draw it, as after a cancelled gesture, it is put back first. `syncHeld` sets
  what changed in the page's state.
- **usePlotterData.ts.** Remove builds its label with `editLabel`, records the held dataset and pushes the edit with
  `sess.edit(label, …)`. While anything is held, an effect on the history and the list runs `syncHeld`. heldDatasets.ts
  is loaded with `import()` on the first Remove, so it is not in the first load. The call lands in a microtask: an Undo
  or Redo is a discrete event, whose effects run at once, so it is done before the frame is painted. The core holds
  the dataset meanwhile. The hook returns `hostDatasets`: the list, then the held datasets that are not in it (the
  same array when there are none).
- **usePlotterController.ts.** `plotHost.setInputs` now runs after `usePlotterData` and is given `data.hostDatasets`.
  The core keeps a held dataset's samples, and frees them when the record goes while the dataset is not in the list.
  usePlotHost.ts is unchanged.
- **usePlotterSession.ts** returns `history` (the active figure's `UndoStack`).

## For the FFT coordinator

**lib/plotter/history.ts is unchanged.** The fix only reads the stack, and only through the label objects it already
keeps, so createUndoStack, pushEdit, undoEdit, redoEdit, the labels, sameData and the gesture functions behave as
before.

## Limits

- A remove that changes nothing in the document makes no undo entry, as before. That happens when the dataset has no
  traces and the figure's clock origin stays. Its record is dropped at once and the core frees the dataset.
- Held datasets are found in the **active** figure's history. The session has one figure today. If figures are added,
  a record also needs its figure's id.
- The history is not saved, so a reload starts with nothing held. The autosave names only the list's datasets.

## Checks

- `lib/plotter/heldDatasets.test.ts`: 7 tests (Undo, Redo, Undo again; a new edit after Undo; the cap; a history
  reset; a gesture and its cancel; a remove with no entry; remove, undo, remove again).
- The plotter harness's new area `undoremove` (scripts/harness/plotter/ui-undo-remove.mjs), on the first example:
  3 datasets. Remove leaves 2 and the core keeps the removed one. Ctrl+Z gives 3, with the traces back, the canvas
  the same as before the remove and the samples in the autosave. Ctrl+Y gives 2, then Ctrl+Z 3 again. A new edit (G)
  keeps the dataset and leaves Redo disabled. After a second remove the core keeps it until 100 grid toggles push the
  remove off the cap, then frees it. It asks the core with `window.__plotter.formula` over the dataset, which answers
  "no dataset …" once the dataset is dropped, so the page needed no new harness hook.
- Plotter harness, areas undoremove, open, undo, undoitems, undofields, shell, shellnb, a11y, axe, autosave,
  inspector, inspectornb, start and race: 151 PASS, 0 FAIL. Repo root: `npm run typecheck` passes, `npm test` gives
  1075 pass, `npm run check:repo` passes.
- B-JS of `/plotter/main` (gzip 9 of the page's scripts, from `next build`): 277.57 kB at HEAD, 277.77 kB now
  (+0.20 kB). With heldDatasets.ts in the first load it was +0.46 kB, so the file is loaded with `import()`.

## Found on the way (BL465)

About 98 edit keys pressed with no frame between them stop the page with React error #185 (maximum update depth).
The harness hit it pressing G in a loop after Remove, Undo, Redo, Undo and G. HEAD's plotter, before this fix, does
the same, so the fix did not cause it. It does not happen with a frame between presses or after 50 presses.
ui-undo-remove.mjs waits two frames per press. The crash is BL465 in docs/backlog/inl-dnl-2.md.
