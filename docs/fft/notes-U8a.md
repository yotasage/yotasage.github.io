# U8a: drag zoom, movable labels and notes (research)

The owner, 2026-12-09: (1) "the same drag action zoom features as the plotter tool"; (2) "The text boxes for the
harmonics and fundamental should be movable."; (3) "Annotations should be possible to add same as for the plotter
tool." Drag zoom is the INL & DNL analyser's D51 (its six points, adopted as is). No code in this step. Labels:
**V** verified (with file:line), **M** measured, **S** suspected, **G** general knowledge.

## 1. Summary

- **Drag zoom (D41).** The FFT has the Zoom box, Pan and Space-drag, the wheel, pinch, Fit and the zoom history; it
  lacks right-drag, plain left drag in Pointer, middle drag, axis-strip drags, Alt zoom-out and the hint. One plot area,
  so "crossing panels" never happens. New pure code: `lib/fft/plot/drag.ts`; the gesture changes go in `usePlotPointer.ts`.
- **Movable labels (D42).** The callouts are plotter `PlotMarker`s placed by the FFT's `placeMarkerLabels` through
  `labelDx`/`labelDy`. Each export already draws them from those offsets. So the work is: keep a dragged offset per marker id in the
  document, place moved ones first, clamp them, and hit-test them on the page.
- **Notes (D43).** The plotter's scene draws `figure.annotations` on the FFT's own page canvas and in every export
  (PNG, SVG, PDF, TikZ, matplotlib, escaped by escape.ts). The FFT only puts its notes into the figure.
  It still needs its own document field with its checks, the tools, a press router and the inline editor. The editor,
  `components/Plotter/ItemTextEditor.tsx`, can be imported **unchanged** through adapter sinks.
- **Shared code: no change is needed** to `interaction.ts`, `exportPresets.ts`, `ExportSetupFields.tsx`, `escape.ts`,
  the fonts or any other plotter file. The FFT would only *import*, unchanged: `computeMarkerLabelRect` (already
  used by the scene), `resolveBoxZoomRect` (test only), the icons `IconType` and `IconArrowUpRight`, and
  `ItemTextEditor.tsx`. **Tell the other session** that the FFT then depends on ItemTextEditor's props (`Sinks`,
  `DragSink`, `t`) and on `annotationItems`' geometry (§4). One optional shared change, needing agreement: a
  "moved" flag for marker leaders (§3, last point).

## 2. A. Drag zoom today against D51

Today (V): tools `pointer | zoom | pan` (`usePlotPointer.ts:14`). Only `button === 0` and touch get through
(`:116`). A press on a cursor's line drags it with any tool, before anything else (`:124-134`). Pan tool or Space
pans, and Zoom box draws the box (`:149-158`). **In Pointer a left press does nothing here** (`:150`, `mode` null), so it is
left to the hover and to `usePlotMarkers`' click: a badge click pins and a pinned marker click selects, both within
`CLICK_PX = 4` (`usePlotMarkers.ts:25,109-123`). `boxView`: a side under `BOX_MIN = 5` px keeps that axis
(`view.ts:184-208`). One history entry per gesture comes from `endGesture` (`usePlotPointer.ts:225-228`). Double click
fits (`usePlotView.ts:292`). The wheel hint is `HINT_MS = 1800` once per visit (`usePlotView.ts:76,198`). Views
(`types.ts:115`): spectrum, time, harmonics, window (Shape | Response), intnoise. Each has **one analog subplot**
(`scene.ts:69`); there is no waterfall or spectrogram. Integrated noise has a right axis, and the view's Y zoom acts on it
(`figure.ts:294,336`; `scene.ts` `sceneFrame`).

| D51 | FFT today | Needed |
|---|---|---|
| 1 Right-drag box, any tool; area: x+y; x strip: x; y strip: y; side < min leaves its axis; Alt zooms out | No right button (`:116`); `boxView` already keeps a thin side's axis | Right-drag in every tool; the start decides the axes (`dragZoomAxes`); Alt+release zooms out (new `boxOutView`). Plotter ux.md §2 promises Alt zoom-out, but its pointer has none (V: `altKey` only at `usePlotCanvasPointer.ts:298-299`); the FFT maps the view into the box |
| 2 Context menu suppressed over the plot area | No `contextmenu` handler in `components/Fft/` (V, grep) | Prevent `contextmenu` when the press was in the plot area or a right-drag zoomed; elsewhere the browser's menu shows. (the plotter: whole canvas, `PlotCanvasStage.tsx:704`) |
| 3 Plain left drag on empty area in Pointer box-zooms (mouse and pen); a press under 4–5 px is a click; legend and note presses first | Pointer: nothing (`:150`) | Box past `BOX_MIN`; under it the click stays usePlotMarkers'. The cursor line keeps first place (`:124`); the legend is DOM over the canvas. Order: cursor line → label (D42) → note (D43) → axis strip → box |
| 4 Pan: middle drag, Space+drag, H tool, axis-strip drag pans that axis, Shift/Alt+wheel | Space, Pan tool; no middle or strip drag | Middle drag pans (`preventDefault`: no autoscroll); a strip drag pans its axis (x below, 24 px; y left, 48 px; intnoise: the **right** strip). **Wheel conflict:** FFT Alt+wheel *zooms* Y (`view.ts:36-41`), the plotter's Alt+wheel *pans* Y and Ctrl+Shift zooms it (`wheel.ts:28-31`). Question 2 in §6 |
| 5 Touch: one finger in Pointer never zooms or pans; two fingers pan+pinch; Zoom tool boxes with one finger; pen = mouse | Matches (U5b-1, ux.md §7; `usePlotPointer.ts:153-155` holds a finger until the slop) | Left drag in Pointer only when `pointerType !== 'touch'` |
| 6 One history entry per box (B, Shift+B), not undo; double-click fits; 2 s hint on the first drag zoom of a visit | History and Fit match | The hint "Drag zooms · right-drag anywhere · double-click fits · B goes back" in `fft-wheel-hint`, 2 s, once a visit |

**`dragZoomAxes`** goes in a new `lib/fft/plot/drag.ts`, not in `view.ts`. view.ts is on the first load through
usePlotView (V, `usePlotPointer.ts:10`), and the scene chunk can re-export drag.ts (as `sceneHover`, `scene.ts:23`).
Signature: `dragZoomAxes(area, start, end, strips) → { x: boolean, y: boolean, rect } | null`, plus
`axisStripAt(area, px, py, right)` and `boxOutView(f, area, rect)`. Unit test `drag.test.ts`: on a one-subplot
`PlotLayout`, inside the area and from outside (x only), it equals `resolveBoxZoomRect(..., baseXOnly, true, layout)`
(`interaction.ts:191-229`), imported in the test only. The y-strip case (y only) has no plotter counterpart and is
tested alone. The INL wrote the same function as `lib/inl/plot/drag.ts` on `inl-dnl-2` (S: seen in the main folder's
status, not read; BL413 folds both later).

## 3. B. Movable harmonic and fundamental labels

- **Today (V).** `spectrumPart` pins f₀, f₁, H2–H8 (`harmonics.slice(0, 7)`) and the spur as `PlotMarker`s, with the ids
  `f0`, `f1`, `H<order>` and `spur` (`figure.ts:159-165`). Pinned markers are `pin-<id>` on spectrum and intnoise
  (`figure.ts:330,409`). `placeMarkerLabels` sets `labelDx`/`labelDy` for each callout in priority order, or
  `showLabel = false` when there is no room (`figureLabels.ts:48,133-139`). The labels are placed again in each
  build's plot area: the page's canvas (`scene.ts:83-98`) and the export's 960 × 720 (`figureExport.ts:1-3,19`). The
  scene draws the box at pin + offset (`displayOverlay.ts:186-198`, `computeMarkerLabelRect` `interaction.ts:232`).
  matplotlib and TikZ take the same offsets as offset points (`matplotlib.ts:613`, `tikz.ts:544`).
- **How the plotter moves them (V).** A press on a marker's box (`hitTestMarker`, estimated width,
  `interaction.ts:255`) drags `labelDx/Dy` (`usePlotCanvasPointer.ts:407-414,639`), one gesture (`undoLabels.ts:92`).
- **Store.** Recommended: `FftDoc.labels?: { spectrum?, intnoise? }`, each a record from marker id (`f0`, `f1`, `H2`…`H8`,
  `spur`, `pin-<id>`) to `[dx, dy]` in CSS px from the pin. |v| ≤ `LEGEND_OFFSET_MAX` (4000, `doc.ts:136`), at most 80
  ids, checked by a new `sanitizeLabels` (unknown ids and non-finite values dropped and named). The field sits in the
  document, so a drag is one undo entry ("Move label H3"), as the plotter's. The legend stays in `FftView`, outside
  undo (`doc.ts:143`). A removed pinned marker drops its entry in the same entry (`marks.ts` `removeMarker`).
  A new record keeps every entry: the offset is relative to the pin, so H3's box follows H3. An absent order simply
  waits. Session: yes (optional field, v1 unchanged). Link v2: left out (4 KiB, `link.ts`; it reproduces the analysis).
- **Placing.** `placeMarkerLabels` places the moved ones first, at their offset clamped inside the plot area (EDGE 4), and
  always shows them. Then it adds them to `placed`, so the automatic ones keep clear of them. A hidden automatic
  callout cannot be grabbed (S: wanted later, "show hidden labels", BL).
- **Hit test.** `labelPlaces(scene)` goes in a new `lib/fft/plot/labelMarks.ts` (scene chunk, as `pinMarks.ts`). Each
  shown callout's box uses `computeMarkerLabelRect` and the scene's own `measure`. A unit test equals the box with the
  `rrect` that `toDisplayList` emits for that marker, so the geometry cannot drift from the scene's.
- **Reset.** A double click on a label puts it back (one entry, before the plot's Fit). Show ▾ gets "Reset label places",
  shown only when any label is moved (one entry). The Markers tab's row gets ↺ for the keyboard.
- **Exports.** Nothing new: the figure carries the offsets, PNG, SVG and PDF draw them, and TikZ and matplotlib use them
  as points. An offset stays in px on a 960-wide export, so it is clamped there too.
- **Keys and screen reader (ux.md §9).** Nothing read depends on the place; moving a label by keys waits (BL).
- **Leader (V).** The scene dashes a leader when both offsets are set (`displayOverlay.ts:195`), and the FFT sets
  them on every callout (`figureLabels.ts:138-139`), so every FFT leader is dashed today, moved or not. Telling them
  apart needs a plotter flag: **the other session's agreement**; not required.

## 4. C. Notes (annotations)

- **Model (V).** `PlotAnnotation`: `kind` textbox | arrow, `x`, `y` (textbox's left-middle, or the arrow's tip), `x2`,
  `y2` (tail), `text`, `color`, `bgColor`, `fontSize`, `fontWeight`, `textAlign`, `bgOpacity`, `borderWidth`,
  `padding`, `subplot`, `yAxis`, in **data coordinates** only (`types.ts:175-195`). Its checks (`validateFigure.ts:174`)
  are not exported; the plotter's hostile fixture: 100 000 annotations, `__proto__` (plotter modules-harness.md:73).
- **Tools (V).** Text: a click places "Note" and opens the editor. Placing and the first edit are one undo gesture
  (`usePlotCanvasPointer.ts:353-376`). Arrow: a drag from tip to tail (`:378-395`). Existing notes: body, tip and tail
  drags (`:419-431`, `hitTestAnnotation` `interaction.ts:286`). Keys: T and A pick the tools (plotter ux.md §3).
  Tab cycles the canvas items, and the arrows nudge them (`canvasKeys.ts:30,51`).
- **Editor (V).** `ItemTextEditor.tsx` (10.9 kB, React, lazy in the plotter) takes `edit`, `figure`, `layout`, `theme`,
  `width`, `height`, `t`, `fieldRef`, `commitRef`, `onDone` and the sinks `drag` (`DragSink`: `begin`, `update`, `commit`,
  `cancel`, `view`, `viewCommit`), `onUpdateFigure`, `onSelectItem` (`:74-120`, `usePlotterSession.ts:65-73`). It
  writes only `{ annotations }` or `{ markers }` patches (`:110-133`). **It can be imported unchanged**: an FFT adapter
  maps those patches onto store actions and passes its own `t` for the three keys `plotter.a11y.edit*` (`:42`), and
  `view`/`viewCommit` are no-ops. Its state hook `useItemTextEdit.ts` (1.5 kB) is small enough to copy.
- **Drawing (V).** `overlayItems` → `annotationItems` (`displayOverlay.ts:202-254,280-287`) is drawn by the FFT's own
  `drawScene` with `overlay: true` (`scene.ts:152-156`) and by `exportJob`. matplotlib escapes through `pyStr(mplText)`
  (`matplotlib.ts:43,617-640`). **No drawing code to write.** `createBaseFigure` takes `annotations`
  (`figureDefaults.ts:9,43`).
- **Import unchanged?** (M: `gzip -9` of the source with comments; minified is smaller.) Scene `annotationItems`
  (framework-free): yes, already in the scene chunk. `ItemTextEditor.tsx` (React, ≈ 3.9 kB): yes, lazy.
  `hitTestAnnotation` (framework-free): yes, or an exact FFT version as for the labels. `canvasKeys.ts` (≈ 3.2 kB):
  not needed, because the FFT's arrows move cursor A or B (ux.md §9). `undoLabels.ts` and `validateFigure.ts`: not
  used; they are shaped for the plotter's figure, and the FFT words its own labels and checks.
- **FFT shape (recommended).** `FftDoc.notes?: FftNote[]` (≤ 64, text ≤ 1000 characters). An `FftNote` is a
  `PlotAnnotation` without `subplot` and the style fields, plus `tab` and, on spectrum, the `unit` and `scale` it was
  placed in. It is shown only when the view has the same tab, unit and scale. The Notes list says how many are kept for
  another unit, so none is lost or misplaced. Intnoise notes anchor to its right axis (the zoomed one). The check is
  `sanitizeNotes` in `doc.ts`, with hostile tests (100 000 notes, `__proto__`, huge text, NaN). The actions are `addNote`,
  `editNote`, `moveNote` and `removeNote`, each one entry. A move uses the store's gesture API, as the cursor drag does
  (`modules-state.md:43-44`). Session: yes. Link: no. Exports: through the figure, as the labels.
- **Tools on the page.** Text and Arrow are two more icons in PlotViewBar's tool group (`fft-tool-text|arrow`), and on a
  phone in More. **Key conflict:** T is Zoom to tone (`usePlotKeys.ts:45`), so Text cannot have T (§6, question 1). A is free.
  Touch (the plotter's ux.md §10): a tap places a text, one finger draws an arrow, and one finger on a note or label
  moves it.

## 5. D. Budgets, harness, risks

- **B-JS 251.3 of 251.5 kB.** All new code must sit outside the first load: drag.ts and labelMarks.ts in the scene chunk,
  and the notes part (adapter, press router, the editor, its words) as `next/dynamic` or `await import` on first use.
  That means a Text or Arrow press, a tab with notes, or idle, as the INL's `notes` part. **Room is needed first**: the
  hooks' small additions (usePlotPointer, PlotViewBar's two icons, `sanitizeLabels` and `sanitizeNotes` on the
  restore path) add an estimated 0.6–1.2 kB. Candidates: MarkersTab.tsx lazy with its dock tab (≈ 3.5 kB source
  gzip, S: ≈ 1.5–2 kB minified), and usePlotTouch on the first touch (U5c §3, 0.8 kB). Watch the chunk-split cliff
  (notes-U4d-2a.md §6: +1.1 kB when the store's chunk splits). Measure with the script list, not only the total.
- **Per frame.** A label or note drag rebuilds the figure per frame, as a pan does (B-PAN p95 1.5 ms at 2^20 bins,
  notes-U2b-1.md). The label placement adds about 12 boxes × 40 candidates (G: microseconds). Hover: one loop over the
  per-scene label and note boxes, for the hand only (≤ 76 boxes), so B-HOVER should stay well under 4 ms
  (it was 1.3–1.6). B-PHONE: no change to the two-finger path.
- **Harness rows.** `zoom`: right-drag from the area, the x strip and the y strip (within 1 px); a thin side; Alt
  zoom-out; a Pointer drag; a press under 5 px pins or selects with no history; middle drag; strip pan; the context menu
  only inside; one entry per box; the hint once. `cursors`: a line drag still wins. `markers`: H3's label moved within
  1 px (new `data-labels`), undo, reload, a new record, the resets, a removed pin, the SVG box. New `notes`: place, edit,
  move, delete, one entry, the unit rule, reload, escaped exports, a hostile session, the wait with `?fftSlowParts`.
  `onehome`: the two tools, the reset and the Notes list get a place. `a11y`: axe with notes and the editor open.
  `phone`: the tools in More at 40 px. `touch`: label drag, Text tap, Arrow drag, Pointer never zooms. `hover`: the
  hand over a label.
- **Risks.** (1) A plotter change to the editor or `annotationItems` changes the FFT: parity tests guard it. (2) Notes
  hide on a unit switch (the list says so). (3) A clamped label on a phone may cover the curve. (4) B-JS room first.

## 6. Proposed decisions

- **D41: drag zoom = the INL's D51**, as listed in §2, with the FFT's specifics: one area, the intnoise y strip on the
  right, `contextmenu` prevented in the area or after a zoom, and the press order of §2, row 3. Also V, H and Z for Pointer,
  Pan and Zoom box (free in the FFT, the plotter's letters), cost about 0.1 kB.
  *Alternatives:* right-drag only; Pointer drag pans (against R7).
- **D42: every callout is movable** (f₀, f₁, H2–H8, the spur and the pinned markers), by a drag in Pointer, mouse,
  pen or one finger. The offset is kept per tab and marker id in the document, relative to the pin, clamped inside the
  plot, one undo entry. It is reset by a double click, Show ▾ "Reset label places" or the Markers tab's ↺. It is kept
  in the session, left out of the link, and the exports draw it.
  *Alternatives:* in `FftView` outside undo, as the legend; offsets as plot fractions (not following the pin).
- **D43: notes v1 = Text and Arrow, as the plotter's**, with the inline editor (`ItemTextEditor.tsx` unchanged, lazy).
  Place, edit, move (body, tip, tail), Delete and undo. A note belongs to its tab, in data coordinates, with spectrum
  notes tied to their unit and scale. It is drawn in the plot's ink and background, saved in the session, left out of
  the link, and every export draws it. The Notes list is in the Markers tab (rename, delete, keyboard access).
  *Alternatives:* a plot-fraction anchor (survives a unit switch, not a zoom); the Inspector's styling now.
- **Questions for the owner:** (1) Which key for Text, now that T is Zoom to tone? Recommended: none in v1 (the toolbar and palette), A for
  Arrow. (2) Should Alt+wheel follow the plotter (pans Y, Ctrl+Shift+wheel zooms Y)? Recommended: yes, "the same as the plotter".
  (3) Note styling (size, bold, colours) now or later? Recommended: later (BL).

## 7. Proposed steps

None of them changes a file under `lib/plotter/` or `components/Plotter/` (import only). Each runs `npm run verify`,
`npm run check`, the whole `npm run ui` (0 FAIL) and `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE` (all PASS,
B-JS ≤ 251.5 kB read from the script list), and leaves its notes file.

- **U8b (page, small engine; D41; ~120k).** Files: new `lib/fft/plot/drag.ts` and `drag.test.ts`, a `scene.ts`
  re-export, `usePlotPointer.ts`, `usePlotView.ts` (hint, zoom-out), `usePlotKeys.ts` (V, H, Z), `view.ts` (the wheel
  rule if Q2), PlotStage's `onContextMenu`, words in EN and NB, ux.md §4 and §7, the module maps. MarkersTab becomes
  lazy first, to make room. Done when: `dragZoomAxes` equals `resolveBoxZoomRect` in their shared cases; the new
  `zoom` rows pass within 1 px; `cursors`, `touch` and `markers` pass unchanged.
- **U8c (engine and page; D42; ~130k).** Files: `doc.ts` (`labels`, `sanitizeLabels`), `marks.ts`, the undo words,
  `figure.ts` and `figureLabels.ts` (moved ones first, clamped), new `labelMarks.ts` with tests, the press and double
  click, Show's reset, the Markers tab's ↺. Done when: unit tests cover the placement with moved labels, the clamp,
  `labelPlaces` against the display list's rrect and hostile labels; the `markers` rows of §5 pass; the SVG export's
  box is at the moved place within 1 px. B-JS: labelMarks in the scene chunk.
- **U8d-1 (engine; D43's model; ~90k).** Files: `doc.ts` (`notes`, `sanitizeNotes`), new `lib/fft/state/notes.ts`
  (actions, the unit rule), `figure.ts` (`annotations`), new `lib/fft/plot/noteMarks.ts`, tests. Done when: tests
  cover hostile notes (100 000 notes, `__proto__`, 1 MB of text), the unit rule, hit boxes against the display list,
  and the SVG, TikZ and matplotlib of a note whose text holds `"""\` and `</svg>`, escaped; `npm run check` 0 FAIL.
- **U8d-2 (page; D43; ~150k).** Files: a new lazy `components/Fft/notes/` (the press router, the sinks adapter, the
  editor host), PlotViewBar's two tools, the Notes list, phone More, words, `ui-notes.mjs` and the `onehome`, `a11y`,
  `phone` and `touch` rows, ux.md, the module maps. Done when: area `notes` passes; the notes part is not in the first
  load; its wait shows after 150 ms with a new `?fftSlowParts` (as the INL's `?inlSlowParts`).
