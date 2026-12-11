# Notes from step U1a: the store, labelled undo, autosave and the link (engine)

**Done**: the store of [architecture.md](architecture.md) §5 in `lib/fft/state/` with D20's labelled undo and
gestures, D21's autosave (session JSON in `localStorage`, datasets natively in IndexedDB, recent files), the old
`fft:presets` moved once (E38) and the settings link v2 (P27's groundwork for X2). No page change: U1b wires it. Files
in [modules.md](modules.md) (its lib/dsp section moved to [modules-dsp.md](modules-dsp.md) to stay under 40 kB).

## 1. The store's shape

```ts
FftState = { history: UndoStack<FftDoc>, view: FftView, ui: FftUi }
FftDoc   = { setup, owned: (keyof Setup)[], followed: { fs?, n? }, signal, plot: PlotChoices,
             markers: Marker[], cursors: Cursor[], datasets: { list: DatasetMeta[], activeId, compareIds } }
FftView  = { limits: Partial<Record<PlotTabId, { x: [a, b] | null, y: [a, b] | null }>> }   // outside undo
FftUi    = { workspace: 'analyzer' | 'compare' | 'examples' | 'theory', panels: Record<string, boolean> }
```

- `PlotChoices` holds every plot `useState` of `FftTool.tsx`: `tab`, `yUnit`, `scale`, `xScale`, `theme`,
  `showMarkers`, `showIdealFloor`, `showNoiseFloor`, `windowView`, `windowCompare`, `windowed`, `windowAtF0`.
- `DatasetMeta` is what the store keeps of a dataset: id, name, format, rows, column count, source (`file`, `preset`,
  `received`), `presetId`, and the dataset's `defaults` (so D18 runs in the reducer). Never samples: the page keeps
  `ParsedDataset`s by id (the worker holds the arrays) and may drop one only when `selectReferencedDatasets` (every id
  in past, present, future and a running gesture) no longer holds it.
- `owned` and `followed` replace the page's `ownedRef` and `followed` state, so undo brings them back with the setup.
- `Marker` (`id`, `freqHz`, `label?`) and `Cursor` (`id`, `axis`, `value`) are provisional; U3 gives them kinds and
  extends their checks in `doc.ts`.
- Not in the store (stay page state): the analysis result, `analysing`, read problems, parse errors, the received
  note, sends, the lost-worker note, `coherentFrom` (the Coherent panel's own Cancel), saved presets (their own list).

## 2. Actions

| Action | Effect | Undo |
|---|---|---|
| `setup {patch, owned?}` | fields set; they join `owned` (unless `owned: false`) and drop their fs/N chip | one entry |
| `signal {patch}`, `plot {patch}` | fields set | one entry |
| `markers {markers}`, `cursors {cursors}` | replaced | one entry |
| `openDataset {meta}` | added (or replaced by id) and active; D18: `carrySetup`, the dataset's signal columns | one entry |
| `selectDataset {id}` | active, carried as on opening | one entry |
| `removeDataset {id}` | out; the last one left becomes active if it was | one entry |
| `compare {ids}` | Compare's ids (known ones, no repeats) | one entry |
| `followBack {field}` | D18's chip: the visitor's own fs or N back | one entry |
| `apply {doc, label}` | several parts at once (a preset, Snap, a link: `docFromLink`) | one entry |
| `begin {label}` / `commit` / `cancel` | a gesture: doc actions between them replace the present only; `commit` adds one entry if anything changed; `cancel` (Escape) goes back | one per gesture |
| `undo` / `redo` | undo during a gesture cancels it | — |
| `view {tab, limits}`, `resetView`, `ui {patch}` | view and ui | never |
| `load {doc, view?, ui?}` | a restored session: replaced, history emptied | resets |

A doc action that changes nothing adds no entry (the plotter's `sameData`); the reducer returns the same state
object, and the store tells no subscriber.

## 3. History API and labels

The stack is the plotter's (`lib/plotter/history.ts`, re-exported by `state/history.ts`; limit `FFT_UNDO_LIMIT` 100).
An action's label is its own `label` or `describeEdit(before, after)`: `{ key: 'fft.undo.setup', params: { field:
'window', from: 'hann', to: 'kaiser β 14' } }`. Keys: `fft.undo.setup|signal|plot` (field, from, to; nested fields
as `conventions.harmonicsCount`), `…Many` (count, field), `open`/`remove`/`select` (name), `compare` (count),
`markers`/`cursors` (count), `followed`, `many` (count), `edit`; the page passes its own for `apply` (`fft.undo.preset`,
`fft.undo.snap`, `fft.undo.link`) and gestures. Values in params are language-free (window ids, numbers, `on`/`off`,
`—` for null); U1b words the keys and the field names in English and Norwegian.

## 4. Autosave records

| Where | Key / store | Record | Checked on read |
|---|---|---|---|
| `localStorage` | `ys.fft.session.v1` | `{format: 'ys-fft-session', v: 1, savedAt, doc, view, ui}` | ≤ 256 Ki chars, JSON with prototype keys dropped, format, version; then field by field (`sanitizeDoc`, `checkSetup` = the link's `sanitizeSetup`), each dropped field named in `problems` |
| `localStorage` | `ys.fft.presets.v1` | the saved presets (was `fft:presets`, moved once by `migrateLegacyPresets`, called by `loadSavedPresets` and `restoreSession`) | `sanitizePreset` (E38) |
| IndexedDB `ys-fft` | `datasets` / id | `{format: 'ys-fft-dataset', v: 1, savedAt, dataset: ParsedDataset}` natively | `checkStoredDataset`: Float64Array columns of `rows`, ≤ 256 MiB, ≤ 4096 columns, defaults in range, known fields only |
| IndexedDB `ys-fft` | `recent` / `list` | `{format: 'ys-fft-recent', v: 1, entries: RecentEntry[]}` (id, name, format, rows, bytes, openedAt, `thumb` ≤ 512 bytes) | each entry; bad ones skipped and named; ≤ 12 entries, ≤ 256 MiB |

Chosen: the session JSON goes to `localStorage` rather than IndexedDB (read synchronously before the first paint, a few
kB; the INL tool's pattern), the samples to IndexedDB. The session is written 500 ms after the last change, never
during a drag (a running gesture's base is what is saved), and not again when unchanged.

## 5. What U1b must wire

1. Create one store in `FftTool.tsx` (`createFftStore(restored?.state)`), read slices with `useFftStore` (stable
   selectors only; `selectReferencedDatasets` makes a new Set, so call it in effects, not in the hook), and move the
   `useState`s of §1 into it (P48). Remove the page's copies of `defaultSignalFor`, `defaultSetupFor`, `carrySetup`
   and `Followed` (now in `doc.ts`); `FollowedValue` in `SetupPanel.tsx` matches `doc.ts`'s.
2. Every edit dispatches an action; number fields commit on blur or Enter; presets, Snap and a link use `apply` with
   their own label. Drags (U3's markers, later) use `begin`/`commit`/`cancel`.
3. Undo and Redo buttons with `selectUndoLabel`/`selectRedoLabel` worded in the tooltips; Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y.
4. Datasets: on open, `metaOf(ds, source, presetId)` then `openDataset`; keep the `ParsedDataset` by id while
   `selectReferencedDatasets` holds it; `rememberDataset(kv, ds, { keep: session ids })` for files (not presets).
5. `startAutosave(store, { storage: localStorage, onError })` with `flush` on `pagehide`; on load
   `restoreSession(localStorage, await openFftKv())`, make the `presets` again with `generateBuiltinPreset`, say
   `lost` and `problems` in the status note, then dispatch nothing more (the restored state starts a new history).
6. The link: `encodeLink(doc, view)` for "Copy settings link" (say `dropped`), `decodeLink` on load; `data` says which
   file or preset the link meant ("the link holds no samples").

## 6. Checks

`lib/fft/state/store.test.ts` (300 random sessions of commits and gestures: as many undos give the first document,
as many redos the last; a click and a cancelled drag add nothing; view and ui never; the limit; labels; D18 carry),
`autosave.test.ts` (session and stored datasets round trip through `MemoryFftKv` with structured-clone copies; hostile
sessions, datasets and recent entries skipped with their reasons; the recent bounds; the presets moved once),
`link.test.ts` (v2 round trip, ≤ 4 KiB for a full state, v1 links, hostile links). `npm run check` in
`scripts/harness/fft`: PASS 312, FAIL 0, XFAIL 1 (E2); `npm run verify` passes.
