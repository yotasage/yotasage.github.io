# U8c-1: movable callouts, the engine half (D42)

milestones.md U8, step U8c-1 of [notes-U8c-research.md](notes-U8c-research.md) §7. **Done.** The model, the placement,
the exports and the shared `leaderDash` field; U8c-2 adds the drag, the menu item and the Markers tab's ↺.

## What was built

- **Shared plotter field (cleared with the INL & DNL session, 2026-12-09).** `leaderDash?: boolean` on `PlotMarker`
  (lib/plotter/types.ts) and `SceneMarker` (scene/figure.ts, mapped only when it is a boolean). `true` dashes the leader,
  `false` draws it solid, absent keeps each writer's look byte for byte: displayOverlay.ts `m.leaderDash ?? (both
  offsets set)`, tikz.ts adds `dash pattern=on 3 off 2` (in its units) only for `true`, matplotlib.ts adds
  `ls=(0, (3, 2))` to `arrowprops` only for `true`. No other plotter file changed; the plotter's 257 checks and every
  golden are unchanged.
- **Document** (lib/fft/state/doc.ts). `FftDoc.labels?: FftLabels`, per tab of `LABEL_TABS` ('spectrum', 'intnoise'),
  figure marker id → `[dx, dy]` CSS px from the pin to the box's top-left; absent when nothing is moved, so a
  document without moved callouts is what it was (`defaultDoc`, session v1 unchanged). `isLabelId`: `f0|f1|f2`,
  `H<1–3 digits>`, `IM<1–3 digits>` (two-tone records mark up to 108 products), `spur`, `pin-<marker id>` (isId).
  `isLabelOffset`: two finite numbers within `LEGEND_OFFSET_MAX` 4000. `LABELS_MAX` 256 a tab. `sanitizeLabels`
  names each dropped entry `labels.<tab>.<id ≤ 16>` (16 a tab, then `labels.<tab>.…`; unknown tabs `labels.<tab>`);
  the records are plain objects whose keys all pass isLabelId, so `__proto__` never becomes a key. `sanitizeDoc`
  also drops a pinned marker's callout whose marker is not in the document (`dropPinLabels`).
- **Actions** (marks.ts, routed by the store with the other mark actions). `label` {tab, id, at | null}: one entry, none
  for the same place, a bad tab, id or offset, or a reset of a callout in its place. `labels` {tab?, ids?}: the ids
  (all when absent) on the tab (both when absent). `removeMarker`, `markers` (a list edit, Remove all) and `pinMarker`
  drop the `pin-<id>` callouts of markers that are gone, in the same entry, so a later pin that takes the id starts
  in its automatic place.
- **Undo words** (history.ts `labelsLabel`, used by `describeEdit`; lib/ui/i18n/fftUndo*.ts): "Move label {name}" /
  "Flytt etiketten {name}", "Reset label {name}" / "Tilbakestill etiketten {name}", "Reset label places" /
  "Tilbakestill etikettenes plass". A pinned marker's callout that leaves with its marker is the marker's edit
  ("Remove marker …"). U8c-2's page passes its own label with the marker's shown name ("2f1−f2", a pin's name).
- **Link** (link.ts). Holds no callouts (encodeLink picks its fields); `docFromLink` drops the pinned callouts when
  the link's marks replace the markers.
- **Placement** (lib/fft/plot/figureLabels.ts). `LabelFrame.moved` (from `FftView.labels`, on Spectrum and
  Integrated noise; figure.ts passes it): before the automatic loop, each moved marker whose pin is in view gets its
  box at pin + offset clamped to `[EDGE, W − EDGE − w] × [EDGE, H − EDGE − h]` (`clampBox`; EDGE 4), shown even when
  it covers another, `leaderDash: false`. The automatic ones skip those indices and keep clear of their boxes (they
  are in `placed`), each placed one with `leaderDash: true`. The exports build the same at 960 × 720, so a moved
  callout is clamped to the export's plot too.
- **Places** (new lib/fft/plot/labelMarks.ts, scene chunk, re-exported by scene.ts): `captionMeasure` (moved from
  scene.ts), `labelPlaces(scene, measure?)`, `labelAt(places, x, y)` (topmost within 3 px), `dragLabel(scene, place,
  p0, p)` (the offset of a box dragged from p0 to p, clamped inside `scene.sub` by EDGE).
- **Page** (components/Fft/usePlotScene.ts): `view.labels` from `history.present.labels[tab]` (Spectrum, Integrated
  noise), so a session file or a test store shows them and PlotExports draws them. No pointer or menu work.
- **§8's open point, decided:** the Markers tab's ↺ and Show ▾ "Reset label places" act on both tabs (the `labels`
  action without `tab`).

## Changes in what the exports write

- Automatic leaders were solid in TikZ and matplotlib (dashed in SVG, PDF, PNG and on the page); now dashed in every
  format, and a moved one solid in every format. Markers off the view keep no `leaderDash` (matplotlib still
  annotates them, clipped, as before).

## Measurements

- `npm test`: 1096 pass, 0 fail (1080 before; 16 new: `lib/fft/state/labels.test.ts` 9, `lib/fft/plot/labelMarks.test.ts` 7).
  `npm run verify` passes.
- `scripts/harness/fft` `npm run check`: 487 PASS, 1 XFAIL (step E2), 0 FAIL. No code-export golden changed (the
  harness's TikZ/matplotlib rows do not compare the leaders' options).
- `scripts/harness/plotter` `npm run check`: 257 PASS, 0 FAIL, goldens unchanged.
- `scripts/harness/fft` `npm run ui`: 413 PASS, 1 FAIL: the `phone` area timed out once on a `waitFor` (60 s) and its
  later rows did not run; rerun alone at 9 % CPU it passes 16 of 16. No other area changed.
- **B-JS: 251.3 of 251.5 kB** (250.5 before, 15 scripts, 789 kB raw): +0.8 kB, more than the research's +0.4–0.5.
  The first version measured 251.4; building the reducer on one `filterLabels` (doc.ts) and keeping history.ts's import
  of doc.ts type-only gave 0.1 back. What stays on the first load: `sanitizeLabels`, `isLabelId`, `isLabelOffset`,
  `filterLabels` (doc.ts), the two actions (marks.ts), `labelsLabel` (history.ts), six words, the usePlotScene
  selector. Everything of the placement and the places is in the scene chunk.

## For U8c-2

- `labelPlaces(scene)` and `labelAt` give the press target; `dragLabel(scene, place, p0, p)` the offset to paint live
  (a `view.labels` override for the painter) and to dispatch once on release:
  `{ type: 'label', tab, id: place.id, at, label: { key: 'fft.undo.labelMove', params: { name: place.label } } }`.
  Reset one: `at: null` with `fft.undo.labelReset`; reset all: `{ type: 'labels', label: { key: 'fft.undo.labelsReset' } }`;
  the Markers tab's ↺: `{ type: 'labels', ids: ['H3'] }` or `['pin-m1']`.
- `place.moved` says whether a callout has a stored place (the ↺ button, the reset item's visibility).
- **B-JS room: only 0.2 kB is left.** Make usePlotTouch load on the first touch first (0.8 kB, notes-U8c-research
  §5), and keep the grip, its live paint and the hover test in the scene chunk or a lazy part; pass state as props
  (notes-U8b's lesson). If more is needed, the reducer's checks could move behind an action that carries the new
  record built in the scene chunk.
- BL candidate seen while reading (not changed): TikZ and matplotlib anchor the box's lower left (text baseline) at
  pin + (dx, −dy) while the SVG's `labelDy` is its top, so they draw it about a box height higher. (Fixed with BL329,
  2026-12-23: both draw the display list's box; the harness's EXP-BOX compares them with the SVG.)
