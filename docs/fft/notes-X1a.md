# X1a: the recent-files store and thumbnails (engine)

Step X1a of milestones-2.md "X1", designed in [notes-X1-research.md](notes-X1-research.md) §3, §4 and §8. Framework-free
code with unit tests; no page change. Written 2026-12-10 on `fft` from 77328729.

## 1. What was made

- **IndexedDB `ys-fft` v2** ([lib/fft/state/storage.ts](../../lib/fft/state/storage.ts)): the upgrade only adds the store
  `files` (`FILES`); v1's `datasets` and `recent` stay as they are. Two fixes came with the version bump: an open that
  is **blocked** (another tab still holds v1 open) now gives no storage (`null`) instead of hanging the restore, which
  awaits the database; and every connection closes itself on `versionchange`, so a later upgrade is not blocked by
  this page. Nothing else moved: storage.ts is on the first load (through components/Fft/session.ts), and its v1
  exports keep their signatures and behaviour.
- **Recent files keep the file itself** ([lib/fft/state/recent.ts](../../lib/fft/state/recent.ts), new, off the first
  load). A record in `files`, key = the dataset id: `{format:'ys-fft-file', v:1, name, size, lastModified, blob,
  companion?: {name, blob}, fix?: ReadFix, pasted?: true}`. The list stays at `recent`/`list`, now
  `{format:'ys-fft-recent', v:2, entries}`; an entry (`RecentFile`) is v1's `RecentEntry` plus `size`, `fileKey`,
  `lastModified`, `channels?`, `fs?` (`bytes` now counts the file and its companion; `thumb?` at most 128 bytes).
- **`ReadFix.raw`** ([lib/fft/data/open.ts](../../lib/fft/data/open.ts)): the raw-samples form's settings
  (`RawSampleOptions`), passed to `streamWaveform`'s `raw`. The one check of a fix from outside the page is the new
  [lib/fft/data/readFix.ts](../../lib/fft/data/readFix.ts) `checkReadFix(fix, size)`: known fields only, `raw` through
  the readers' own `rawOptionsProblem` against the file's size and channels ≤ 4096 (the plotter's cap). The worker's
  `read` request ([lib/fft/worker/protocol.ts](../../lib/fft/worker/protocol.ts)) and a stored file's record both use it;
  protocol.ts's inline check moved there.
- **The raw-samples offer**: `ReadProblem.raw: true` when the readers offer `raw-samples` (a format error, as the
  plotter's loader offers it for an unknown or refused format), with the form's first guess in `params.rawType` and
  `params.rawOrder` (already there). **Not** added to `fixes`: the DatasetsSection banner turns every `fixes` entry
  into a one-press re-read button with `fixFor(id)`, and `fixFor('raw-samples')` is `{}` with no words, so listing it
  there would show a broken button until X1c. A line's import issue never offers it (csv.ts), so that filter stays.
- **Thumbnails** ([lib/fft/recentThumb.ts](../../lib/fft/recentThumb.ts), new): `spectrumThumb(series)` splits the dB
  levels into at most 128 columns, keeps each column's highest level (a one-bin tone still shows), and quantises to
  0…255 between a floor (the columns' 10th percentile, kept 20 to 160 dB below the top) and the top; NaN and +∞ are
  left out, a series without a finite level gives an empty thumb. `thumbSeries(spectrum)` picks dBFS when there is a
  full scale, else dBV. `thumbPath(thumb, w, h)` is an SVG `M…L…` through the column centres (one decimal).
- **The examples' thumbnails as data** ([lib/fft/data/exampleThumbs.ts](../../lib/fft/data/exampleThumbs.ts), new):
  `EXAMPLE_THUMBS` (base64, six × 128 bytes) and `exampleThumb(id)`; it imports only the preset id type. Its test
  recomputes each (generator → `metaOf` → `analyzeDataset` with `defaultSignalFor`/`defaultSetupFor` → `thumbSeries` →
  `spectrumThumb`) and fails when a preset, the analysis or the thumbnail changes. Regenerate with
  `FFT_THUMBS=print node scripts/run-unit-tests.mjs lib/fft/data/exampleThumbs.test.ts` and paste the printed lines.

## 2. The API (lib/fft/state/recent.ts)

| Export | What |
|---|---|
| `rememberFile(kv, ds, file, {companion, fix, pasted, thumb, channels, fs, keep, now})` | `ds` = `{id, name, format, rows}`. Keeps the File as the Blob under `ds.id` and puts its entry first. The same file again (display name, size, lastModified) replaces its entry. Returns `{ok:true, entries, collected}` or `{ok:false, reason:'fft-not-kept' \| 'fft-storage-full', entries}`. A bad `fix` is not stored. Errors other than a full storage are thrown. |
| `loadRecentFile(kv, id)` | `Checked<RecentOpen>`: `{entry, file: File, companion: File \| null, fix, pasted}` for the readers, or `missing`, `read`, `size` (entry and record disagree) or the record check's reason. |
| `loadRecentFiles(kv)` | `{entries, problems}`: bad, repeated (id or file key) and v1 entries skipped and named. |
| `setRecentThumb(kv, id, thumb)` | sets an entry's thumb after its first result (false if gone or over 128 bytes). |
| `forgetRecent(kv, id, keep)` / `clearRecent(kv, keep)` | Remove / Clear all: the list written, then files and samples no entry and no `keep` names are deleted. |
| `collectStored(kv, keep, entries?)` | deletes samples (by entry id) and files (by file key) that nothing names; `keep` = the session's dataset ids. |
| `checkStoredFile`, `checkRecentFile`, `boundRecentFiles`, `RECENT_LIMITS` | the checks and bounds, exported for tests and the harness. |

## 3. The limits

- 12 entries; 256 MiB of kept file bytes (file + companion) together, newest first; a single file over 256 MiB is not
  kept (`fft-not-kept`, the page's existing note). A file exactly 256 MiB is kept alone.
- A quota error (`QuotaExceededError`, Firefox's `NS_ERROR_DOM_QUOTA_REACHED`) drops the oldest other entry (its file and
  samples unless kept), then tries once more; then the new file is left out, the list written without it and
  `fft-storage-full` returned. With no older entry the first quota error is the answer.
- Samples in `datasets` are kept while an entry's id or `keep` names them (as v1); the files kept outside the bound
  because `keep` holds them (a session still showing a dropped file) are not counted in the 256 MiB.
- Read back: `blob instanceof Blob` and `size === blob.size`, names a non-empty string ≤ 1024 characters with control
  characters made spaces (display names ≤ 200, longer ones refused), the fix through `checkReadFix`, `pasted` only
  `true`; inherited fields do not count (a structured clone keeps own fields only), `__proto__` keys are never copied.

## 4. What X1b-1 must do to use it

1. In components/Fft/session.ts `useKeptFiles.remember`: for every file (the worker-held ones too), `await
   import('../../lib/fft/state/recent')` and call `rememberFile(kv, ds, unit.file, {companion, fix, keep, channels, fs})`
   with `keep = referencedDatasetIds(history)`; map `fft-not-kept` and `fft-storage-full` to the existing notes. Keep
   `saveDataset` for the small page-held datasets (fast restore), but **stop calling `rememberDataset`**: it writes a v1
   list over the v2 one (recent.ts reads v1 as dropped). Its v1 list code in storage.ts may then go (B-JS room).
   Pasted text: `rememberFile(kv, ds, new File([text], 'pasted.txt'), {pasted: true})`.
2. After a file's first result: `setRecentThumb(kv, id, spectrumThumb(thumbSeries(result.spectrum)))`.
3. Opening a recent file: `loadRecentFile(kv, id)` → `readFileAsync({file, companion}, newId, watch, fix)` (or
   `openUnit(..., name)` for a pasted one). A failure (`missing`, `blob`, `size`, ...) is said and the entry forgotten.
4. Restore: a session dataset whose samples are not in `datasets` but whose file is in `files` (`kv.get(FILES, id)`
   through `checkStoredFile`) is re-read instead of being lost.
5. The start screen draws `thumbPath(entry.thumb, w, h)` and `thumbPath(exampleThumb(id), w, h)`; neither needs the
   generators.
6. Remove and Clear all: `forgetRecent(kv, id, keep)`, `clearRecent(kv, keep)`.

X1c shows the raw-samples form when `problem.raw`, starting from `params.rawType`/`rawOrder`, and reads with
`{...fix, raw}`.

## 5. Numbers

- `npm test`: 1154 pass, 0 fail (1138 before; 16 new: 15 in lib/fft/state/recent.test.ts, 1 in
  lib/fft/data/exampleThumbs.test.ts).
- `npm run typecheck` clean. FFT `npm run check`: 487 PASS, 0 FAIL, 1 XFAIL (A-READ unchanged).
- B-JS (`npm run perf -- --budget=B-JS`, 5 runs): 251.0 kB gzip of 251.5 kB (250.9 before; storage.ts's blocked and
  versionchange handling and open.ts's `raw` option and offer).

## 6. Left

- The v1 recent functions in storage.ts stay until X1b-1 stops calling `rememberDataset` (see §4).
- Two tabs on the new version share one list; their writes are not merged (the last write wins, as v1).
- Blob structured clone in the Node tests relies on Node's Blob cloning (Node 22 and later).
