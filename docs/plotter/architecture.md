# Plotter: architecture

Section 1 describes the code as it is on 2026-12-04 (commit `1fa5977`), read by the coordinator. Sections 2–11 are the **target**, built by the P-, U-, X- and E-steps. Items marked **SPIKE** have a default here and are settled by the step named.

## 1. The code today

```
pages/plotter/main.tsx            PageHead, ToolHeader, PlotterTool
components/Plotter/PlotterTool.tsx    all state (40.7 kB)
  |- datasets: WaveformDataset[]           React state, Float64Array x and values
  |- history: { past, present: { traces, figure }, future }   lib/plotter/history.ts
  |- zoomHist                               separate back/forward of limits
  |- cursors, selection, panels, toasts
  |- resolvedTraces = resolveTracesFromDatasets(datasets, traces, figure)   copies transformed arrays
  |- autosave effect: serializeWorkspace -> localStorage + IndexedDB (string)
  |- left:  TracesAndInspectorPanel, DataSidebarPanel
  |- centre: PlotStageToolbar, PlotCanvasStage (base + overlay canvas, usePlotCanvasPointer), OverviewMinimap, PlotStageFooter
  |- right: RightInspectorPanel, StyleAndAxesPanel
  '- bottom: AnalysisPanel (also mounts StyleAndAxesPanel)
lib/plotter/engine.ts      renderPlotBaseCanvas / renderPlotOverlayCanvas on the main thread
lib/plotter/layout.ts      computePlotLayout, ticks, auto limits, decimateSeries (pyramid.ts)
lib/plotter/worker.ts      parses files and evaluates formulas only
lib/plotter/export*.ts     SVG, PDF, TikZ, matplotlib: each walks the figure on its own
```

What this costs is listed in [findings.md](findings.md): every gesture frame re-renders React, re-resolves traces and repaints on the main thread (F5, F6); autosave serialises all data on the main thread (F4); four exporters drift from the canvas (F19).

## 2. Target overview

```
main thread                                          data worker (lib/plotter/worker/)
-----------                                          ---------------------------------
React UI (components/Plotter/)                       dataset store: typed arrays, time axes
  shell, Inspector, dock, start screen               pyramids (built while loading)
document store (undoable)  --- doc patches ------->  renderer: base layer on OffscreenCanvas
view store (not undoable)  --- view per rAF ------>  hover queries, analysis, fits, decoders
overlay canvas: cursors, hover, selection,  <--- frame done, timings, readouts
  drafts (drawn on the main thread for latency)      autosave of datasets to IndexedDB
                            <--- progress, metadata  file parsing (streamed)
                            --- export request --->  figure description -> SVG / PDF / PNG bytes
```

- The page never holds sample arrays. It holds dataset **metadata**: id, name, channel names and units, length, time axis kind, value ranges, warnings.
- The base layer (grid, traces, fills, heatmaps, decoders) is drawn in the worker. The overlay (cursors, crosshair, selection, drafts, snap guides) stays on the main thread so the pointer feels instant.
- During a gesture the page moves the last base frame with a CSS transform at once, and asks the worker for a new frame once per animation frame; the worker drops stale requests (newest wins). This is how the PCB viewer keeps gestures smooth (`lib/pcb/render/view.ts`).
- **Fallback:** where `OffscreenCanvas` or `transferControlToOffscreen` is missing, the same renderer module runs on the main thread behind the same interface. **SPIKE P3a:** support on the owner's browsers (General knowledge: Chrome 69+, Firefox 105+, Safari 16.4+).

## 3. State model

| Kind | Holds | Undo | Saved | Where |
|---|---|---|---|---|
| Data | datasets: time axis, channel values, digital tracks | Adding and removing a dataset is undoable; the arrays stay in the worker until no history entry refers to them | IndexedDB, natively, when a dataset is added or changed | worker |
| Document | traces (style, axis, lane, transforms, formula), figure style, axes settings, typed limits, annotations, markers, spans, reference lines, decoders, fits | Yes | workspace JSON | main |
| View | current limits per subplot from pan and zoom, zoom history, bookmarks, hover, selection, active tool, panel sizes | No (zoom history has back and forward) | limits and bookmarks in the workspace JSON; panel sizes in `localStorage` | main |
| Cursors | cursor positions and kinds | No; "Clear cursors" instead | workspace JSON | main |

**Per figure (D41).** Document, view, cursors and undo history are kept in a record keyed by a figure id, with one figure for now; the dataset store is shared. Multi-figure tabs (N15) then add figures without another rewrite.

`FigureConfig` today mixes document and view (for example `xLim`). B2 separates them: a sibling `view` object (decided in B2a, [notes-B2.md](notes-B2.md); the document's limit fields stay empty and `withView` merges the two for the renderers) holds pan and zoom limits; typed limits are the document's `homeXLim` / `homeYLeftLim`. Typing a limit in the Inspector is a document edit **and** a zoom-history entry; panning is only a zoom-history entry. Exports use the current view limits.

## 4. Undo

Snapshots stay (they are cheap once data is out of the document). `lib/plotter/history.ts` gains a gesture API and labels, all pure and unit-tested:

```ts
interface Entry<T> { state: T; label: string }      // label shown in the Undo/Redo tooltips
beginGesture(stack, label)   // remembers present; nothing pushed
updateGesture(stack, next)   // replaces present only
commitGesture(stack)         // pushes the remembered state if present changed; no-op otherwise
cancelGesture(stack)         // restores the remembered state (Escape during a drag)
pushEdit(stack, next, label) // a normal edit
```

Pointer-down on an editable item calls `beginGesture`; moves call `updateGesture`; pointer-up `commitGesture`. A click that moves nothing leaves no entry. History limit: 100 entries (Proposed). Text fields commit once on blur or Enter, not per key.

## 5. Data model

```ts
type TimeAxis =
  | { kind: 'uniform'; t0: number; dt: number; n: number; maxError: number }  // D8
  | { kind: 'samples'; values: Float64Array; ascending: boolean };
type Values = Float64Array | Float32Array;                                    // D9
```

- **Precision setting (D9):** `Auto` (default: 64-bit below 20M samples per channel, 32-bit above), `Always 64-bit`, `Always 32-bit`, kept in `localStorage` (`ys.plotter.precision.v1`). It applies when a file is read; changing it offers to re-read open files whose source is still available (recent files keep their stored precision). The dataset panel shows each dataset's precision.

- **Uniform detection** at load: every step within a relative tolerance of the mean step. **SPIKE P2:** the tolerance, checked on real scope and SPICE files (SPICE transient output is usually not uniform). `maxError` is the largest difference between stored and reconstructed times and is shown in the dataset panel when it is not zero.
- Index lookup is arithmetic for `uniform`, a binary search for ascending `samples`, and a linear scan only for unsorted data (XY data).
- Exports write reconstructed times for `uniform` axes.
- `lib/waveforms/` stays the loader layer and keeps returning a `WaveformDataset` for the FFT tool; the plotter converts it in the worker (F39).

## 6. Transforms at draw time

A trace's transform is affine: `x' = x + xOffset`, `y' = gain · y + offset`, where `offset` includes the waterfall step times the trace's rank (D5).

- **Drawing** asks the pyramid of the untransformed channel for the window `[xMin − xOffset, xMax − xOffset]`, then maps the bucket minima and maxima; a negative gain swaps them.
- **Bounds** are the transformed bounds of the raw bounds.
- **Log axes:** the smallest positive transformed value is not affine in the raw values. Use the pyramid's per-bucket minima and maxima after transforming (exact for the drawn buckets), and a full scan only when the auto range needs it, cached per (channel, gain, offset).
- **Analysis** (statistics, measurements, fits, decoders) runs in the worker on a transformed view; when a function needs a real array, the worker makes it once and caches it per (channel, xOffset, gain, offset), with an LRU memory budget ([performance.md](performance.md) §2).

## 7. Pyramid and queries

- A min/max pyramid per channel, built in the worker while the file loads (progressive levels so the overview shows early). Add a per-bucket smallest positive value for log axes (Proposed, P2).
- Zoomed auto-Y asks the pyramid (F7). Digital lanes binary-search the visible transitions (F13). XY plots above 100k points are reduced by a screen-space grid (one point per occupied pixel cell, in draw order) (F13).
- Hover asks the worker for the value at x per trace, answered from the arrays (not the pyramid), at most once per animation frame.

## 8. Worker protocol

`lib/plotter/worker/protocol.ts` defines versioned messages; both sides validate every message ([security.md](security.md) M1).

| Request | Reply |
|---|---|
| `load { file or stream, options }` | `progress { bytes, rows }`, `meta { dataset }`, `error { line, column, message, fix? }` |
| `cancel { jobId }` | `cancelled` |
| `render { frameId, view, doc revision, size, dpr, theme }` | `frame { frameId, ms, pointsDrawn }` |
| `doc { revision, patch }` | — |
| `hover { x, subplot }` | `values { per trace }` |
| `analyse { kind, traceId, range }` | `result` (transferable arrays) |
| `decode { decoder, range }` | `frames` (cached per source and settings) |
| `save` / `restore` | `saved` / `restored { meta }` |
| `export { format, preset }` | `bytes` (transferred) |

Large arrays are always transferred, never copied (F11). Job ids let the page cancel analysis that a newer request made stale.

## 9. Storage

IndexedDB database `ys-plotter` (new; the old `yotasage_plotter_studio_v1` and the `localStorage` keys `ys.plotter.autosave.v1` and `ys_plotter_autosave_v1` are read once for migration, then deleted):

| Store | Content | Written |
|---|---|---|
| `datasets` | id → `{ meta, time axis, channel arrays }` as typed arrays (structured clone) | by the worker when a dataset is added or changed |
| `workspace` | document + view + cursors as small JSON, schema `ysplot-v2` | debounced 500 ms, on the main thread (≤ 2 ms) |
| `recent` | recent files: name, size, date, the dataset's storage key, a small thumbnail (X1: the plot's envelope as bytes, drawn as SVG; one record in `sessions`, at most 12 entries and 256 MiB) | when a file is opened |

Saved `.ysplot.json` files stay the exchange format (v2 reads v1). `navigator.storage.persist()` is asked for when the app is installed (X2). Style presets stay in `localStorage` (`ys.plotter.stylePresets.v1`).

## 10. Figure description and export (E1, E2)

Two levels in `lib/plotter/scene/`:

1. **Semantic figure** (`buildFigure(document, view, data, size, theme)`): resolved subplots, axes with ticks and labels, series references with their transforms, legend entries, fits with their results, annotations, markers, cursors, fills, insets, decoder frames. Every feature is added here once.
2. **Display list** (`toDisplayList(figure)`): primitives in figure units (points): polyline (typed arrays), rect, rich-text run, image (heatmaps), clip group, marker symbol.

Renderers: canvas (worker and fallback) and PNG draw the display list; SVG and PDF serialise it; TikZ and matplotlib generate code from the semantic figure. A parity test lists every feature and checks it in every format (E2). All strings pass through one escaping module per format ([security.md](security.md) X1–X4).

## 11. Loading, offline and install

- **Lazy chunks** (D12): exporters, decoders, curve fitting, formula engine, WebGL density view, CSV mapping dialog, the readers of N1. Each is loaded with `await import(...)` on first use (our own files need `// @ts-expect-error`, see CLAUDE.md).

**Install-ready rules** (D23: install is deferred, but every step keeps it easy to add):

1. **One way in for files.** Drop, Open, paste, recent files and the examples all call one function, `openFiles(files: File[] | FileSystemFileHandle[], source)`; `launchQueue` will call the same one.
2. **No network after load.** Nothing the page needs at run time is fetched except its own build files and the self-hosted assets under `public/`; every lazy chunk works the same from a cache.
3. **All state in IndexedDB or `localStorage`**, never in the URL alone or in memory only, so an installed window restores the last session after the OS closes it.
4. **No assumptions about browser chrome.** Layout uses `100dvh` and the safe-area insets; no reliance on the browser's back button (zoom back is the plotter's own); `window.open` only for downloads. **Owner's exception (2026-12-07, O1 item 6, built in O1b):** Send to FFT opens the FFT tool with `window.open('/fft/main?handoff=1', 'ys-fft')` (a named tab, so later sends reuse it), or posts to an FFT tab already open on the `BroadcastChannel` `ys-fft-handoff` (it answers a ping within 150 ms); the data stays on this device (channel or `sessionStorage`), never in the URL, the receiver validates it like a file import (security.md M3), and each tool works with the other closed.
5. **Paths stay under `/plotter/`** for anything the plotter serves of its own (future `public/plotter/sw.js`, manifest, icons), so a service worker scoped to `/plotter/` covers them and never touches other tools.
6. **Versioned storage** (`ysplot-v2` schema, database version) so an installed copy that updates late migrates instead of breaking.

When the owner says go (X2):

- **Service worker** `public/plotter/sw.js`, scope `/plotter/`: caches the plotter page and the chunks it loads so it works offline; it intercepts requests from pages in its scope, including `/_next/static/...` (General knowledge, confirm in X2). It never serves code from storage that page content can write (as the Python playground's D15).
- **Manifest** `public/plotter/manifest.webmanifest` with `file_handlers` for `.csv`, `.tsv`, `.txt`, `.raw`, `.vcd`, `.npy`, `.npz`, `.wav`, `.s*p`, `.ysplot.json` and the formats N1 adds; the page reads `launchQueue` (Chromium desktop only; General knowledge).

## 12. Target module layout

New folders under `lib/plotter/` (filled by the steps; the module map is updated as they land):

| Folder | Holds | Step |
|---|---|---|
| `data/` | time axis, dataset store, transforms, pyramid, queries | P2 |
| `render/` | the base-layer renderer used by the worker and the fallback | P3b |
| `worker/` | protocol, data worker entry, job queue | P3b |
| `storage/` | IndexedDB stores, migration | P1, P3b |
| `scene/` | semantic figure, display list | E1 |
| `export/` | SVG, PDF, PNG, TikZ, matplotlib, CSV on the scene | E2 |
| `escape.ts` | escaping per output format | B3 |
