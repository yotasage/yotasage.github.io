# U8c research: movable callout labels (D42)

Research for the coordinator's brief of step U8c (milestones.md U8; notes-U8a.md §3, §5, §7). Read at `4ee7d3ad` on
`fft`. **V** = read in the code (file:line at that commit), **G** = a guess or a proposal. Nothing was built or run.

## 0. The shared-scene change (for the INL session)

- **Field: `leaderDash?: boolean`** on `PlotMarker` (lib/plotter/types.ts:160-172, beside `labelDx`/`labelDy`/`showLabel`)
  and on `SceneMarker` (lib/plotter/scene/figure.ts:283-294). `true`: the leader is dashed `[3, 2]`; `false`: solid;
  absent: today's look in every writer. Neutral by name on purpose: the plotter's rule is the opposite of D42's
  (displayOverlay.ts:193-195, V: "dashed when the label was moved off its default place (both offsets set) …, solid at
  the default place"), so a field called `moved`/`labelMoved` would mean "solid" in the FFT and "dashed" in the
  plotter. The FFT sets `leaderDash: !moved` on every shown callout.
- **The leader item (V).** It is no item type of its own: `markerItems` pushes `line(px, py, ax, ay, stroke)` (a `path`
  DisplayItem) with `dash: [3, 2]` when `moved` (displayOverlay.ts:191-196). The canvas, SVG
  (`stroke-dasharray`, svg.ts:127) and PDF writers already draw `stroke.dash`, so **no writer of list.ts changes**.
- **Every FFT leader is dashed today (V):** figureLabels.ts:138-139 sets both offsets on every placed callout, so
  `moved` is always true. TikZ (tikz.ts:548-551: `\draw[col, line width] (pin) -- (mk_i)`) and matplotlib
  (matplotlib.ts:623: `arrowprops=dict(arrowstyle="-", …)`) draw every leader **solid**: the formats disagree today.
- **The smallest additive change (G, 5 places, ~12 lines):**
  1. types.ts `PlotMarker`: `/** The leader's look: dashed (true) or solid (false); absent: dashed when both offsets are set. */ leaderDash?: boolean;`
  2. scene/figure.ts `SceneMarker` the same field, and the mapping at :690-704 adds
     `leaderDash: typeof m.leaderDash === 'boolean' ? m.leaderDash : undefined`.
  3. displayOverlay.ts:195 `const dashed = m.leaderDash ?? moved;` (comment updated; `moved` kept for the default).
  4. tikz.ts:550: when `m.leaderDash === true` add `dash pattern=on ${L(3)} off ${L(2)}` to the `\draw` options.
  5. matplotlib.ts:623: when `m.leaderDash === true` add `ls=(0, (3, 2))` inside `arrowprops` (G: a patch's dashes
     scale with its lw, as the Line2D's do; check the drawn pattern once).
  Not touched: `overlayRenderer.ts:231` (the plotter's live canvas, not used by the FFT), `validateFigure.ts` (a
  workspace file's field is not read, so it cannot arrive from a file), `escape.ts:251-260` (spreads `...m`, so the
  field passes; booleans only, mapped in 2.). Absent field = byte-for-byte today in every plotter and INL golden test.
- **INL (V):** `git diff HEAD inl-dnl-2` touches lib/plotter/scene/{figure.ts (fontCss → font.ts re-export, lines
  38-80), font.ts, list.ts:10, svg.ts, canvas.ts, code.ts, displayPlot.ts, matplotlib.ts, tikz.ts}` and types.ts, but
  the differences in displayOverlay.ts, matplotlib.ts, tikz.ts and types.ts are the FFT's own (U7g's legend fix,
  formatEng's dB rule), not INL edits. INL's P7 flips its leaders in lib/inl/plot/annotate.ts, its own display list
  (coordinator's word). **Merge:** U8c's hunks are at figure.ts:283-294 and :690-704 (INL's figure.ts hunk is :38-80,
  no overlap), displayOverlay.ts:193-195, tikz.ts:548-551, matplotlib.ts:623 (no INL hunk at these lines on
  `inl-dnl-2` today). If INL ever wants the scene's leaders, it uses the same `leaderDash` name.

## 1. Document, undo, session, link

- **Where (V).** `FftDoc` lib/fft/state/doc.ts:114-128 (markers, cursors, binGrid, strip). The legend's offsets are in
  `FftView.legend` (outside undo, :141-154) with `LEGEND_OFFSET_MAX` 4000 (:136) and their check in `sanitizeView`
  :583-596 (the pattern to copy: per-tab record, `isRecord`, `ok(v) = isFiniteNum(v) && |v| ≤ MAX`, a bad entry named
  `view.legend.<tab>` and dropped).
- **Proposal (G).** `FftDoc.labels?: FftLabels`, `type FftLabels = Partial<Record<'spectrum' | 'intnoise', Record<string, [number, number]>>>`,
  keyed by the **figure's marker id** (`f0`, `f1`, `f2`, `H2`…`H8`, `IM<i>` on two-tone records (figure.ts:169, U7d),
  `spur`, `pin-<id>`), value `[dx, dy]` in CSS px = the box's top-left minus the pin (the meaning of `labelDx/Dy`,
  figureLabels.ts:138-139, computeMarkerLabelRect interaction.ts:246). Optional, so `defaultDoc()` (:227-240) and the
  session v1 stay as they are.
- **`sanitizeLabels(raw, problems)`** in doc.ts after `sanitizeView`: tabs in `['spectrum','intnoise']`, ids matching
  `/^(f[012]|H\d{1,2}|IM\d{1,2}|spur|pin-[A-Za-z0-9_-]{1,32})$/` (G: check `nextMarkerId`, marks.ts:76, for the pinned
  id alphabet), at most 80 ids per tab, both numbers finite with |v| ≤ `LEGEND_OFFSET_MAX`; `Object.create(null)` or a
  Map for the records (`__proto__` ids are refused by the regex anyway). Bad entries dropped and named
  `labels.<tab>.<id ≤ 16>`. In `sanitizeDoc` (:648-669) add `...(labels ? { labels } : {})` so a doc without labels
  stays `deepStrictEqual` to today's (an explicit `labels: undefined` key would break autosave/session tests).
- **Actions (G)** in marks.ts's `MarkAction` (:15-27; the store routes `MARK_ACTIONS` :29 to `applyMarkAction`
  :96, store.ts:188): `{ type: 'label'; tab; id; at: [number, number] | null; label?: HistoryLabel }` (null resets one)
  and `{ type: 'labels'; ids?: string[]; tab?; label? }` (reset all, or the ids on both tabs for the Markers tab's ↺).
  No change → same doc → no entry. `removeMarker` (:132-135) and `markers` (:136-151) also drop the removed
  `pin-<id>` keys in the same entry (else a reused id inherits an old place). A new record keeps every entry.
- **Undo words (V: fftUndo.ts:25-27, fftUndoNb.ts:26-28).** New keys `fft.undo.labelMove` "Move label {name}" /
  "Flytt etiketten {name}", `fft.undo.labelReset` "Reset label {name}" / "Tilbakestill etiketten {name}",
  `fft.undo.labelsReset` "Reset label places" / "Tilbakestill etikettenes plass". **The page passes the label** on the
  action (`label?` exists on every MarkAction), with `{name}` = the scene marker's own `label` ("f0", "H3", "2f1−f2",
  "Spur", a pin's name), so the state needs no names table. Fallback: `describeEdit` (history.ts:98-122) gains
  `labelsLabel(before, after)` (one changed → labelMove with the id, else labelsReset) so a gesture's commit is worded.
- **Session (V):** `sessionOf` saves `history.present` whole (session.ts:37-38) and `checkSession` → `sanitizeDoc`
  (:64): labels ride along once sanitized. **Link (V):** `encodeLink` picks fields one by one (link.ts:71-94), so labels
  are left out with no change. `docFromLink` (:193-201) is spread over the current doc (components/Fft/session.ts:77):
  when `link.marks` replaces the markers, drop the `pin-` entries of `doc.labels` (G, two lines).

## 2. Placement today and where a moved offset enters

- **Callouts (V).** `spectrumPart` (figure.ts:159-176) pins `f0` (or `f1`,`f2`), `H<order>` for `harmonics.slice(0,7)`
  (or `IM<i>`), `spur`, with `priority` = tones, spur; `addPinned` (:406-423) adds `pin-<id>` with `showLabel: true`
  and the order tones → pins → rest. `buildFftFigure` (:321-399) calls `placeMarkerLabels(part.markers, frame,
  priority)` (:346-365) with the plot area `options.plot` and `options.measure`; the scene passes the canvas measure
  (scene.ts:46-66) and the area guessed then corrected (`sceneFigure` :85-104). Exports build the same at 960 × 720
  (figureExport.ts:40-48).
- **The algorithm (V, figureLabels.ts:51-141).** Plot-area px (0…W, 0…H); blocked boxes = floors' labels and the
  legend; pins as 14 px boxes; per marker in order: caption width `measure(caption, 10.5) + 12`, h 20, ~25 candidate
  offsets, skip any outside `EDGE` 4 or overlapping `placed`/`blocked` (GAP 3), cost = rank + 200 per covered pin + 4 ×
  curve overlap; none → `showLabel = false`; else `labelDx/Dy = box − pin`.
- **Change (G).** `LabelFrame` gains `moved?: ReadonlyMap<string, readonly [number, number]>` (or a record).
  A first loop, before `order`: for each marker with `moved.get(m.id)` and an in-view pin (`pins[i]`, so a pin off view
  is skipped) and `m.showLabel !== false`: w from the caption, box = pin + offset **clamped** to
  `[EDGE, W − EDGE − w] × [EDGE, H − EDGE − h]`, push to `placed`, set `labelDx/Dy` from the clamped box,
  `leaderDash = false`, always shown. The main loop skips those indices; every placed automatic one gets
  `leaderDash = true`. `buildFftFigure` passes `view.labels` (figureParts.ts `FftView` gains
  `labels?: Readonly<Record<string, readonly [number, number]>>`, the tab's record) into the frame.
- **The page's view (V).** usePlotScene.ts:48-70 builds `baseView` from the store (pinned :42-46); add
  `useFft(s => s.history.present.labels?.[tab])` for spectrum/intnoise (a stable selector) and `labels` in baseView and
  its deps. `view` (:83-86) feeds PlotExports, so the exports get them with no other change.
- **`labelPlaces(scene, measure?)`** in a new lib/fft/plot/labelMarks.ts (scene chunk; re-export from scene.ts as
  pinMarks is, scene.ts:27): for each `scene.figure.markers` with `showLabel !== false` and finite offsets, pin px
  from `mapValueToPx` exactly as pinMarks.ts:21-25, box `{ id, label, x: px + labelDx, y: py + labelDy, w:
  measure(caption, 10.5) + 12, h: 20, moved: leaderDash === false }`, the caption as displayOverlay.ts:187
  (`formatEng(m.x, xUnit)`, the trace's unit). `labelAt(places, x, y)` (topmost = last drawn, a 3 px margin as
  `hitTestMarker` interaction.ts:277). Test (labelMarks.test.ts): build `sceneFigure(...)`, then `canvasFigure(
  createRecordingContext(...), traces, figure, W, H, { precomputedLayout: layout, cursors })` +
  `toDisplayList(fig, { overlay: true })` as drawScene does (scene.ts:154-159; the plotter's scene.test.ts:20-31 shows
  the recording context), take the `rrect` items with `r: 4` after each marker's caption and assert each equals a
  `labelPlaces(scene, fig.measure)` box within 1e-6.

## 3. Interaction (all V unless marked)

- **Press order** (usePlotPointer.ts:111-183): right → box; middle → pan; then pointers map; **cursor grip** (:144-152);
  two fingers → pinch (:153-165); Pan tool/Space (:168); Zoom tool (:169-173); Pointer: `if (touch || !where) return`
  (:176), strip pan (:177), pending box (:178). **The label press goes after `if (tool === 'zoom')` and before :176**
  (G), only with the Pointer tool and no Space, mouse/pen button 0 or one finger: `const lab =
  c.labels?.current?.hit(p.x, p.y); if (lab) { take(e); drag.current = { kind: 'label', id: e.pointerId };
  c.labels.current.start(lab, p); return; }`. Add `{ kind: 'label'; id: number }` to `Drag` (:29-33), and in
  `onPointerMove` (:191-194) and `finish` (:233-238) mirror the `cursor` branches (`move(p.x, p.y)`, `end(cancelled)`).
  `PointerContext` (:36-47) gains `labels?: RefObject<LabelGrip | null>`, wired like `grip` (usePlotView.ts:108 call
  in PlotStage.tsx:108).
- **The grip (G, the cheapest shape):** `LabelGrip { hit(x,y) → id | null; start(id, p); move(x, y); end(cancelled) }`
  built in PlotStage beside `painter` (:68-86). `start` keeps the box's offset from `labelPlaces`; `move` sets
  offset = start + (p − p0), clamps it to the plot area (`scene.sub`) and **paints live outside React** through a
  `painter.paint(limits, labelsOverride)` variant (paint :76-83 already builds and draws a scene per frame for a pan);
  `end(false)` dispatches **one** `{ type: 'label', … , label: { key: 'fft.undo.labelMove', params: { name } } }`
  (a moved-by-< 1 px press dispatches nothing); `end(true)` repaints the stored view. No begin/commit gesture, so no
  "Edit" entry and no React render per move (as cursors: "no React commit on a drag" is a cursors harness row). Put
  the offset and clamp maths in labelMarks.ts (`dragLabel(scene, place, p0, p)`), so the hook stays small.
- **Click after a label press (V):** usePlotMarkers' click (:105-123) still fires (preventDefault on pointerdown does
  not stop `click`); it clears the selection, or pins when a hover badge is under it. Skip it when the press began on
  a label (G: the grip sets `canvas.dataset.label = 'drag'` until the click, or onDown checks `labels.hit`).
- **Hover hand (G):** a `mousemove` listener as usePlotCursors.ts:240-245 (`data-grip`): `data-label='1'` when no button
  is down and `labelAt` hits; CSS in FftPlot.module.css next to `.curCanvas[data-grip='1']` (:217-220):
  `.curCanvas[data-label='1'] { cursor: grab }` and `grabbing` while dragging. ≤ 80 boxes per move: far under B-HOVER.
- **Double click (V):** usePlotTouch.ts:183-184 → usePlotView.ts:309 `onDoubleClick: () => api.current.fit()` (no
  position). Change (G): pass the event; if `labels.hit(at(e))` → dispatch `label … at: null` (labelReset), else fit.
  Touch: the second tap fits at usePlotTouch.ts:130-137; same test there (G).
- **Long press (V):** usePlotTouch.ts:104-105 returns for `cursor`/`pinch`; add `'label'` so a held finger on a label
  keeps dragging instead of placing A. `abort()` (PlotPointer :63) need not drop a label drag.
- **Show ▾ (V):** PlotToolbar.tsx:156-163, Spectrum only (`fft-show-menu`); props from slots.tsx. Add a button
  `fft-labels-reset` "Reset label places" / "Tilbakestill etikettenes plass", shown when the spectrum's record has
  any entry; one `labels` action (both tabs, G). Integrated noise has no Show menu: its labels reset by double click and
  ↺.
- **Markers tab ↺ (V):** MarkersTable.tsx (lazy, has `store`; rows `data-id` = `f0`/`H3`/`spur` for auto rows :106,
  the marker id for pinned rows :117-120, remove button :135). Read `useFftStore(store, s => s.history.present.labels)`
  **inside** MarkersTable and dispatch from it (no page module imported: notes-U8b's lesson); ↺ button
  `fft-marker-label-reset-<id>` per row whose id (or `pin-<id>`) is moved, resetting it on both tabs.
- **Per frame:** a label drag = one `sceneWithView` + `drawScene` per move, as a pan (B-PAN p95 1.5 ms); the moved
  loop adds ≤ 80 boxes (G: µs).

## 4. Exports (V)

PlotExports.tsx:49 takes `view` (usePlotScene :83-86) → `exportFigureOf` (figureExport.ts:40-48) → `sceneFigure` at
960 × 720 → `placeMarkerLabels` with the same `labels` (clamped to the export's plot area) → `figure.markers` with
`labelDx/Dy/leaderDash` → `exportJob` (escape.ts:251-260 spreads the marker) → SVG/PNG/PDF via `markerItems`, TikZ
via `xshift/yshift = labelDx/−labelDy`, matplotlib via `xytext` offset points. Nothing else to add. **Seen while
reading (G, pre-existing, not U8c):** TikZ anchors the node `south west` at pin + (dx, −dy) and matplotlib puts the
text baseline there, while the SVG's `labelDy` is the box's **top**, so both draw the box about one box height (20
units) higher than the SVG: a BL for the export parity, unless U8c's export row shows it matters.

## 5. B-JS (249.9 of 251.5 kB, 1.56 kB left; notes-U8b)

- **Scene chunk (free):** labelMarks.ts (labelPlaces, labelAt, dragLabel), figureLabels.ts's moved loop and
  leaderDash, figure.ts/figureParts.ts plumbing, and the shared plotter edits (displayOverlay, tikz, matplotlib,
  scene/figure.ts: all reached only through scene.ts or the export's `await import`; types.ts is types only).
- **Lazy (free):** MarkersTable's ↺.
- **First load (G, gzip):** doc.ts `sanitizeLabels` + regex ≈ 0.20; marks.ts two actions + pin cleanup ≈ 0.25;
  history.ts `labelsLabel` ≈ 0.08; words EN + NB (3 undo keys, the menu item) ≈ 0.20; usePlotPointer branch ≈ 0.20;
  the grip, hover listener and click skip in PlotStage/a small hook ≈ 0.35; usePlotTouch (long press, double tap)
  ≈ 0.06; PlotToolbar/slots item ≈ 0.10; usePlotScene selector, `data-labels` ≈ 0.08. **Total ≈ 1.4–1.6 kB: at the
  budget, leaving U8d nothing.** Make room first: usePlotTouch loaded on the first touch (0.8 kB, U5c §3, the
  standing candidate), and keep the grip's maths in labelMarks.ts. Measure from the script list (15 scripts) after
  each move; watch the chunk-split cliff (notes-U4d-2a §6).

## 6. Harness rows

Existing hooks (V): `[data-testid=fft-plot]` with `data-area`, `data-xdomain`, `data-markers`, `data-lines`
(PlotStage.tsx:211-215); `fft-pins` `data-pins` "id|x|y;…"; ui-markers.mjs helpers `geom`, `pageXOf`, `pins`,
`undoTitle`, `download`, `svgTexts`, `pdfTexts` (:24-130); ui-dragzoom.mjs `dragWith(page, button, p0, p1)` (:23-31);
ui-touch.mjs `toucher` (CDP `Input.dispatchTouchEvent`, :57-60). ui-markers.mjs is 28 kB: **put the rows in a new
`scripts/harness/fft/ui-labels.mjs`** (`runLabels`, called from `runMarkers` so the area stays `markers`; or a new
area `labels` in ui.mjs AREAS :39). New attribute (G): `data-labels` on `fft-plot`, "id|x|y|w|h|m;…" from
`labelPlaces` (m = 1 when moved).

- `markers`: H3's box dragged by (−60, −40) lands within 1 px (data-labels), its leader solid and the others dashed
  (a `data-labels` m flag; the SVG's `stroke-dasharray`); "Undo Move label H3", undo/redo; a drag past the plot's edge
  is clamped inside (4 px); a reload keeps it; a new record (another example, same tone) keeps H3's offset; a link
  (`#…`) holds no labels; double click resets (one entry) and a double click elsewhere still fits; Show ▾ "Reset label
  places" (shown only when moved; one entry); the Markers tab's ↺; a moved pinned marker's label goes with its removal
  (Undo brings both); the automatic placement keeps the others clear of a moved box (no overlap in data-labels);
  Escape mid-drag (pointercancel) leaves no entry; a hostile session (`labels` with `__proto__`, 1e9, NaN, 10 000 ids)
  loads with them dropped and named.
- `export` (in the same file): the SVG and PDF of the moved H3: caption text x − 6 and y − 10 relative to the pin (the
  triangle path's apex is (px, py − 6.8), displayOverlay.ts:179) equal the stored offset within 1 unit; the TikZ has
  `dash pattern` on the automatic leaders only; the matplotlib script has `ls=(0, (3, 2))` on them only.
- `cursors`: a press on a cursor's line over a label still drags the cursor (grip first).
- `hover`: the hand (`data-label='1'`) over a label, none beside it; B-HOVER unchanged (`npm run perf -- --budget=B-HOVER`).
- `touch`: one finger drags a label (Pointer); a long press on a label does not place A; two fingers still pinch.

## 7. Proposed brief

**Files.** lib/plotter/types.ts, lib/plotter/scene/{figure.ts, displayOverlay.ts, tikz.ts, matplotlib.ts}
(`leaderDash`, §0); lib/fft/state/doc.ts (`FftLabels`, `labels?`, `sanitizeLabels`, sanitizeDoc), marks.ts (`label`,
`labels` actions, pin cleanup), history.ts (`labelsLabel`), link.ts (`docFromLink` drops pin labels);
lib/ui/i18n/fftUndo.ts + Nb, the Show item's words (fftPlot words file, G); lib/fft/plot/figureParts.ts
(`FftView.labels`), figureLabels.ts (moved first, clamped, leaderDash), figure.ts (pass labels), new labelMarks.ts
+ scene.ts re-export; components/Fft/usePlotScene.ts, PlotStage.tsx (grip, `data-labels`, painter override),
usePlotPointer.ts, usePlotView.ts (labels ref, double click), usePlotTouch.ts, PlotToolbar.tsx + slots.tsx,
MarkersTable.tsx, styles/FftPlot.module.css; tests doc/marks/figureLabels/labelMarks; harness ui-labels.mjs; docs
(notes-U8c, status, milestones, ux.md §4/§7, the module maps, decisions D42 "done").

**Split (G: whole ≈ 170–190k, over the 130k line).**
- **U8c-1 (engine, model, placement, exports; ≈ 90k).** §0's `leaderDash` (announced to INL first), doc/marks/history/
  link and the words, figureLabels/figure/figureParts, labelMarks.ts, usePlotScene passing `labels` (so a session or a
  test store shows them). Done when: `npm test` adds ≥ 12 tests — moved labels placed first at their offset, clamped
  to EDGE 4 at all four sides, never hidden, the automatic ones clear of them; `labelPlaces` equals the display list's
  rrect within 1e-6 on spectrum, two-tone and intnoise; `leaderDash` false only on moved ones; sanitizeLabels drops
  hostile input (`__proto__`, NaN, 1e9, 10 000 ids, unknown tabs) and names it; removing a pin drops its label in the
  same entry; the undo words; an export SVG (exportJob in Node, as exportLegend.test.ts) puts the moved caption at the
  offset within 1 unit with a solid leader; plotter and INL scene/golden tests unchanged; `npm run verify` passes;
  B-JS measured (expected +0.4–0.5 kB: doc/marks/history/words).
- **U8c-2 (interaction and ui; ≈ 100k).** Room first (usePlotTouch on first touch), then the grip, pointer branch,
  hover hand, click skip, double click and double tap, long press, Show ▾ reset, ↺, `data-labels`, ui-labels.mjs.
  Done when: §6's rows pass (≈ 20 new), `npm run ui` areas markers, cursors, hover, touch, zoom pass with no
  regressions; `npm run perf -- --budget=B-JS,B-PAN,B-HOVER,B-PHONE` PASS with B-JS ≤ 251.5 kB and the figure
  recorded.

## 8. Open points

- None needs the owner. For the coordinator: ↺ and the reset-all act on both Spectrum and Integrated noise (G,
  proposed); moving a label by keys and "show hidden labels" stay BL (notes-U8a §3); the TikZ/matplotlib box being a
  box height above the SVG's (§4) is a BL candidate.
