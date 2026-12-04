# Plotter: notes from B2

B2 is split in two: **B2a** (the engine, framework-free, unit tests only) and **B2b** (wiring the page, the browser checks of milestones.md "B2"). This file is B2a's hand-over to B2b.

## Decision (SPIKE): view limits live in a sibling `view`, not in `figure.view`

Each figure's state (`FigureState` in `lib/plotter/session.ts`) holds `history` (the document: `{ traces, figure }`), `view` (a `FigureView`), `zoom` (the zoom history) and `cursors` side by side. The document's `FigureConfig` keeps its `xLim`, `yLeftLim`, `yRightLim` fields but they are always `null`, and its `subplotConfigs` hold no `yLeftLim` / `yRightLim`; `figureForRender(fig)` (`withView`) writes the view back in.

Why not `figure.view`:
- **Undo snapshots stay clean.** With the view inside the figure, every snapshot would carry the view of its moment, and Undo would move the view (ux.md §4: "the view does not move by itself"). A sibling keeps the view out of `history` by construction.
- **Renderers and exporters do not change.** About 20 files read `figure.xLim` and `subplotConfigs[i].yLeftLim` (layout, engine, SVG/PDF/TikZ/matplotlib exports, minimap, popovers). They keep reading a merged `FigureConfig`; exports therefore use the current view limits, as architecture §3 says.
- **Typed limits were already apart.** The Inspector and the footer write `homeXLim` / `homeYLeftLim` (document) and clear `xLim`; the layout uses `xLim` when set and the home limits otherwise (`layout.ts:621-627`). So "typed limit = document edit and a zoom-history entry" (architecture §3) needs no new field: an `edit` with `{ homeXLim, xLim: null }` gives one undo entry and one zoom entry.
- **Workspace files** (`ysplot-v2`) save the document and the view apart per figure; v1 files are split on load.

`FigureView` is the zoom history entry type (`ZoomViewEntry`, which gained `subplotYRightLimits`), so a zoom history entry is a view and back/forward just sets it. Invariant: outside a running pan, `view` equals `zoom.entries[zoom.index]`.

Not moved: `figure.bookmarks` stay in the document (architecture §3 lists them under View); adding a bookmark is then an undoable edit, which does no harm. Move them later if wanted.

## API

`lib/plotter/history.ts` (generic, beside the old `createHistory` / `pushHistory`, which the page still uses):
`createUndoStack(initial, limit = 100)`, `beginGesture(stack, label)`, `updateGesture(stack, next)` (ignored with no gesture), `commitGesture(stack)` (one entry iff `sameData(base, present)` is false), `cancelGesture(stack)`, `pushEdit(stack, next, label)` (no entry when equal), `undoEdit` / `redoEdit` → `{ stack, label }` (undo during a drag cancels the drag), `undoLabel` / `redoLabel` for the tooltips, `sameData` (structural equality, shared subtrees by reference). Labels: `HistoryLabel = { key, params? }`.

`lib/plotter/figureView.ts`: `FigureView`, `emptyView`, `viewOfFigure`, `documentFigure`, `splitFigureView`, `withView`, `sameView`, `splitFigurePatch(patch, mergedFigure)` (routes the page's existing patches: `xLim`/`yLeftLim`/`yRightLim` and subplot limits to the view, the rest to the document; patches must be built from the merged figure, which is what the page passes to its children).

`lib/plotter/session.ts`: `PlotterSession { figures, order, activeFigureId, feedback }`, `createFigureState`, `createSession`, `activeFigure`, `figureForRender`, `reduceSession(session, action)` (pure, for `useReducer`), `editLabel(key, params)`, `POINTER_DRAGS` and `dragLabel(kind, params)`. Actions (each takes an optional `figureId`, default the active one): `edit {label, change}`, `gestureBegin {label}`, `gestureUpdate {change}`, `gestureCommit`, `gestureCancel` (also restores a running pan), `viewUpdate {view}`, `viewCommit`, `viewCancel`, `setView {view}`, `zoomBack`, `zoomForward`, `undo`, `redo`, `cursors {patch}`, `selectTrace {id}`, `replace {document, view?, cursors?, selectedTraceId?}` (new workspace: history and zoom reset), `load {session}`. `change` is a `Partial<FigureConfig>` (split as above) or `(doc) => doc` (document only). After `undo`/`redo` that did something, `session.feedback = { kind, label, figureId, seq }`; `seq` grows by one each time, so an effect on it shows the D37 status line for 2 s and flashes the item.

`lib/plotter/workspace.ts`: `serializeSession(datasets, session)` writes `ysplot-v2`; `deserializeSession(json)` reads v2 and upgrades v1 (one figure `LEGACY_FIGURE_ID = 'fig1'`, limits moved to the view, old legend names upgraded). `deserializeWorkspace` (the page's reader until B2b) also reads v2, merged.

## Gesture kinds (`usePlotCanvasPointer.ts:97-132`, `POINTER_DRAGS`)

- **gesture** (`gestureBegin` at pointer-down, `gestureUpdate` per move, `gestureCommit` at pointer-up, `gestureCancel` on Esc): `markerPin`, `markerLabel` (label param `name`), `annotBody`, `annotTip`, `annotTail`, `legend`, `divider`, `spanEdge`, `spanBody` (`name`).
- **edit at pointer-up** (a draft is drawn meanwhile): `arrowCreate`, `spanCreate` (`name`), `traceDrag` (`name`, `lane`).
- **view** (never undo): `pan`, `axisPan` (`viewUpdate` per move, `viewCommit` at the end), `boxZoom` (one `setView` or an `edit` whose patch has only view fields).
- **cursor** (not undoable): `vCursor`, `hCursor`.

## i18n keys (added in `lib/ui/i18n/plotterShell.ts`, EN and NB)

`plotter.undo.button` "Undo {label}", `plotter.redo.button`, `plotter.undo.undone` "Undone: {label}", `plotter.undo.redone`, `plotter.undo.nothing`, `plotter.redo.nothing`; labels `plotter.edit.*`: `generic`, `figure`, `setLimits`, `moveMarker`, `moveMarkerLabel`, `moveAnnotation`, `moveArrowTip`, `moveArrowTail`, `moveLegend`, `resizeLanes`, `moveSpan`, `resizeSpan`, `moveTrace`, `addMarker`, `addTextBox`, `addArrow`, `addSpan`, `deleteItem`, `deleteItems`, `addTraces`, `removeTrace`, `editTrace`. The page renders a label as `t('plotter.undo.button', { label: t(label.key, label.params) })`. Add keys for further edits (trace style, mode settings) as B2b labels each `handleUpdateFigure` call.

## Call sites B2b changes (lines as of commit `d9e702b`)

- `components/Plotter/PlotterTool.tsx:96` `PlotSnapshot` → `PlotDocument`; `:115-119` `history`/`zoomHist` state, `:120` cursors and `:121` selected trace → one `useReducer(reduceSession, …)`; `:143` read `figureForRender(activeFigure(session))` (memoised) as `figure`.
- `:153-170` autosave restore and `:172-181` autosave save → `deserializeSession` / `serializeSession` (the IndexedDB and `localStorage` autosave too).
- `:184-207` `commitSnapshot` / `handleUpdateFigure(patch, recordHistory)` → `edit` with a label (the `recordHistory=false` path goes away: moves use `gestureUpdate` or `viewUpdate`); the zoom push at `:194-205` is done by the reducer.
- `:209-210` undo/redo → `undo` / `redo` actions; `:212-236` `applyZoomEntry` → `zoomBack` / `zoomForward`; `:244-255` keys unchanged.
- `:262-263` example load, `:310-315` file ingest (keeps a new zoom history), `:328-329` workspace load → `replace` / `load`.
- `:507-513` Reset view and Clear home limits: `setView(emptyView())`; Clear home limits is an `edit` (`homeXLim: null, …`) labelled `setLimits`.
- `:826-829` and `PlotStageToolbar.tsx:292,302`: tooltips from `undoLabel` / `redoLabel`; add the D37 status line and flash on `feedback.seq`.
- `usePlotCanvasPointer.ts:186,223,244,267,288,378-396,452,465,488-491` (pointer-down per kind), `:565-577` pan moves → `viewUpdate`, `:585-725` gesture moves → `gestureUpdate`, `:789-791` the `onUpdateFigure({}, true)` commit → `gestureCommit` / `viewCommit`, `:812` spanCreate, `:860,865` boxZoom, `:890` arrowCreate, `:899` spanEdge/Body end; `finishDrag(e, true)` (`PlotCanvasStage.tsx:702`) and Esc (`PlotCanvasStage.tsx:472`, during a drag) → `gestureCancel`.
- `PlotCanvasStage.tsx:309-370` wheel zoom and pan → `setView` (one zoom entry per wheel step, or `viewUpdate` with a commit after a pause).
- `AxisPopover.tsx:47-64` sets `xLim` / subplot limits from typed fields: a typed limit is a document edit (architecture §3), so B2b either writes the home limits there too or keeps it as a view change; `StyleAndAxesPanel.tsx:160-172` and `PlotStageFooter.tsx:70-80` already write home limits plus `xLim: null` (an `edit`, correct as is). `StyleExtrasSection.tsx:362-366` bookmark → `setView`.

## Harness

`scripts/harness/plotter/check-engine.mjs`: the F2/F3 XFAILs model the page's call pattern (`pageModel`: `handleUpdateFigure(patch, false)` then `({}, true)`), so they stay XFAIL until B2b changes the page; flip them then (or rewrite `pageModel` to the page's new calls). Three new PASS checks run the same cases on the engine API (`B2 engine`).

## Tests

`lib/plotter/history.test.ts` (10 tests, about 0.2 s): the stack's gesture and limit rules, `sameData`, two seeded property tests (3000 and 2000 random sequences of gestures with clicks, returns and cancels, edits, typed limits, pans, zooms, back/forward and cursor moves) checking that N Undos return the first document and leave the view alone, Redo returns the last, labels come back in order, a gesture or edit adds one entry iff it changed the document, cancel restores pointer-down, and view and cursor actions never touch the undo stack; the F2/F3 cases on the engine; pan cancel; per-figure routing and `replace`; split and merge; v1 upgrade, v2 round trip and the old reader on v2; every undoable drag kind has a translated label.

## B2b: the page

**What changed.**
- `components/Plotter/usePlotterSession.ts` (new) holds the session (`useReducer(reduceSession)`), the datasets, the autosave and restore (`serializeSession` once per save, to IndexedDB and, under the size limits, `localStorage` `ys.plotter.autosave.v1` as `ysplot-v2`; restore reads v1 too), labelled edits, Undo/Redo and zoom back/forward with their keys, the D37 feedback and the `DragSink`. `PlotterTool.tsx` went from 40,665 to 34,821 bytes; its trace edits carry labels (`addTraces`, `removeTrace`, `editTrace`, `moveTrace`, `reorderTraces`, `removeDataset`).
- Panels still hand plain `FigureConfig` patches; `updateFigure(patch)` labels them with `figurePatchLabel` (`lib/plotter/undoLabels.ts`): delete one or several items, add a marker (or several, Pin peaks), text box, arrow, region, edit a marker, annotation or region, move the legend, set limits, else "Edit figure". New keys `plotter.edit.addMarkers`, `editMarker`, `editAnnotation`, `editSpan`, `reorderTraces`, `removeDataset` (EN, NB). The tooltip keys now read "Undo: {label}" / "Angre: {label}"; the toolbar adds " · Ctrl+Z" / " · Ctrl+Y" (ux.md §4 wrote "Undo Move marker M1").
- `usePlotCanvasPointer.ts`: `handlePointerDown` wraps the old body and opens a gesture when the new drag's `POINTER_DRAGS` kind is `gesture` (label from `gestureLabel`); moves call `drag.update`, pans `drag.view`; pointer-up commits (`drag.commit`, `drag.viewCommit`; span edges are normalised by one more update before the commit); Escape (a capture listener of its own, only while a drag runs) and pointercancel call `drag.cancel`, which also puts a running pan back. Adds at pointer-down and pointer-up (marker, text box, region, arrow) and box zoom are plain `onUpdateFigure(patch)` calls; a box zoom's patch holds only view fields, so it gives one zoom entry and no undo entry.
- Wheel zoom and Shift+wheel pan, pinch and the minimap call `nudge`: the view moves at once and one zoom history entry is written 400 ms after the last move (zoom back/forward, Reset view and loading flush a pending one first). Reset view is `setView(emptyView())`; Clear home limits is an edit labelled `setLimits`.
- `AxisPopover.tsx`: typed X limits and the first lane's left Y limits are home limits (`homeXLim`/`homeYLeftLim` plus the view cleared: one undo entry and one zoom entry when the view moves); the right axis and other lanes have no home limit and still set the view. The fields show the home limits when the view has none.
- D37: after Undo/Redo the hint strip under the plot shows "Undone: …"/"Redone: …" (`plotter-undo-status`, `role=status`) for 2 s; the markers, annotations and regions that differ between the two documents are drawn as selected for 150 ms (not with `prefers-reduced-motion`); `data-flashed` keeps their ids while the line shows.
- `ExportModal` takes `workspace = { datasets, json }`; its workspace download is `ysplot-v2`.

**Bookmarks** stay in the document (BL223): moving them needs a view field, a schema change and an upgrade; applying a bookmark already changes only the view.

**Harness.** `check-engine.mjs` models the page's new calls (F2 ×2, F3 PASS) and checks the labels; `ui-undo.mjs` has two areas (`undo`, `undo-items`, 18 PASS); `ui-lib.mjs` reads the v2 autosave (`readState` merges the view, `autosaveText` gives v1 text for ui-legend and ui-hostile); `ui-export.mjs` expects `ysplot-v2`. `npm run check` 28 PASS, 11 XFAIL (was 27 and 14); `npm run ui` 113 PASS, 0 FAIL, 9 XFAIL (was 95 PASS, 13 XFAIL). Perf (3 runs, medians): B-HOVER p95 2.1 ms (S1c 1.9 ms), B-SAVE preset 0.7 ms (S1c 0.8 ms); B-SAVE (10M) still 2.0 s OVER (F4, P1).

**Left.** Panel text fields and sliders still write on every change, so typing a title gives one undo entry per keystroke (architecture §4 wants one per blur or Enter): BL224, done in B2c (below). `usePlotCanvasPointer.ts` is 39.7 kB, close to the cap: split it before adding more there.

## B2c: one entry per field commit (BL224)

`components/Plotter/useFieldCommits.ts`: an edit made while a field's `input` event is handled (`window.event`) is a `liveEdit` (session.ts: opens a gesture with the edit's label if none runs, then updates the present, so the autosave sees the live value); the document listeners commit it on blur, Enter (not in a textarea), a slider's pointer release (keyboard steps commit on blur or Enter) or a colour input's `change`, and cancel it on Escape. Moving straight to another field commits the first (its `focusout`, and `live()` flushes a different field). Undo/Redo (button or key) commit an open field edit first, so Undo takes back the whole edit and Redo restores it; Ctrl+Z inside a text field stays the field's own text undo, on a slider or checkbox it is the page's. No panel changed; `SiNumberInput` already committed on blur or Enter. Harness area `undofields` (7 PASS); `npm run ui` 120 PASS, 0 FAIL, 9 XFAIL; `npm run check` 28 PASS, 0 FAIL, 11 XFAIL.
