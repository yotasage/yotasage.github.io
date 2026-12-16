# X1 research: start screen, opening files, recent files, error cards, B-OPEN-WAV

Research for the coordinator's briefs of the X1 code steps (milestones-2.md "X1"; ux.md §6; D21, D22; findings P20,
P21, P23, P46; B-OPEN-WAV). Written 2026-12-10 on `fft` at 5eb72f41. **V** = read in the code (file:line), **G** = a
guess or a proposal. Line numbers are from 5eb72f41; grep the named anchors once a step has moved them.

## 0. In short

- The plotter has the whole of X1 already (its notes-X1.md, modules-page-start.md): page starts empty, a lazy
  `StartScreen` in the stage, recent files with envelope thumbnails in IndexedDB, `startExample` in its harness. The
  FFT reuses its **design and rules**, not its components (plotter words, test ids, `FileLoader` types) (V, §1).
- The FFT already has a recent-files store with room for a thumbnail (`lib/fft/state/storage.ts`, U1a) that nothing
  reads; every opened file the page holds is written to it (V, §3). Files of 4 MB or more live only in the worker and
  are **never kept**, so a 40 MB WAV can be neither restored nor a recent file today (V).
- Proposed: the page starts empty on a first visit (start screen in the stage), the examples' generators leave the
  first load to make B-JS room, recent files keep the **file's bytes as a Blob** (any size, re-read through the same
  readers), thumbnails are 128-byte spectrum envelopes made from the first result, the examples' thumbnails are
  precomputed constants (G).
- Split: X1a engine, X1b-1 start screen, X1b-2 open anywhere and keys, X1c error cards, X1d B-OPEN-WAV (§8).

## 1. Prior art in the plotter (Q1)

**What exists (V):** docs/plotter/ux.md:81-91 (§5 opening, §6 start screen); notes-X1.md; modules-page-start.md.
- `components/Plotter/StartScreen.tsx` (9 kB, lazy): props at :9-26 (`t, locale, recent: RecentFiles, examples,
  palette, session, asked, onContinue, onFiles, onPaste, onRecent, onExample, toast`); words `plotter.start.*`
  (in `lib/ui/i18n/plotterStudio.ts`, the plotter's first-load words); test ids `plotter-start-*`; its own `ACCEPT`
  (:28, no `.dat`, `.wfm`, `.mat`, `.h5`… that the FFT's `OPEN_ACCEPT` has, lib/fft/data/open.ts:20); `lanePath` (:38,
  not exported) draws a 64-column min/max envelope as an SVG path; examples through `components/UI/ExamplesGallery.tsx`
  (no thumbnails; it registers every tool's example words, `lib/ui/i18nRegister/examples.ts`).
- `components/Plotter/recentFiles.ts` `useRecentFiles(plotHost)` (through the plotter's worker host),
  `lib/plotter/storage/recent.ts` (`RecentThumb {columns, lanes}`, `checkRecentInfos`), `recentStore.ts`,
  `worker/recentJobs.ts`: tied to the plotter's `WorkspaceStore`/`DatasetStore` (IndexedDB `yotasage_plotter_studio_v1`).
- Paste anywhere: `components/Plotter/usePlotterData.ts:202-214` (window `paste`, not in INPUT/TEXTAREA/SELECT, text of
  ≥ 3 lines with a digit → `handlePasteData`). Drop overlay: `PlotCanvasStage.tsx:649, 825-828`. Ctrl+O: plotter
  `lib/plotter/keys.ts` (X3).
- Error card: `components/Plotter/LoadPanel.tsx` (12.8 kB: progress card :66-80, RTB pick-the-missing-file
  `plotter-load-pick` :154-170, error card `plotter-load-error` :180-218 with where/excerpt/message, the fixes,
  `RawSamplesForm` at :200 when `f.fixes` holds `raw-samples`). `RawSamplesForm.tsx` (4.8 kB) takes
  `{ loader: FileLoader; f: LoadFailure; t }` but uses only `loader.readRaw(opts)`, `f.file.size`, `f.params.rawType`,
  `f.params.rawOrder` (:31-49); it imports `PlotterLoad.module.css` and registers `plotter.formats.*` EN **and** NB
  together (`lib/ui/i18nRegister/plotterFormats.ts`), so it works on the FFT page in Norwegian too.
- Harness: `scripts/harness/plotter/ui-start.mjs`; `startExample(page, index)` in its ui-lib.mjs:109-116, called by
  `openArea` when `start === 'example'`.
- INL & DNL: not on `fft` (no `lib/inl`, `components/Inl`) (V).

**Reuse unchanged (G):** `styles/PlotterStart.module.css` (5.3 kB, `--pl-*` tokens, which the FFT's styles use too:
Fft.module.css has 147 `--pl-` uses) for the start screen's look; `lib/waveforms/stream` `rawFrames`,
`rawOptionsProblem`, `RawSampleOptions` (exported at stream/index.ts:66); `RawSamplesForm` through a two-member adapter
(`{ readRaw }` and `{ file, params }`, cast) **or** better a type-only narrowing of its props to
`Pick<FileLoader,'readRaw'>` / `Pick<LoadFailure,'file'|'params'>` (a shared-code change, no behaviour change; not in
the INL seam's list). Do **not** reuse `StartScreen.tsx`, `recentFiles.ts`, `recent*.ts`, `ExamplesGallery`. Nothing in
DataSidebarPanel, Inspector, inspector/*, PlotterShell or PlotterRegions is needed.

## 2. The FFT's first visit today (Q2)

- **The store starts with the 12-bit example open** (V): `components/Fft/FftTool.tsx:48-52` `initialState` (doc +
  `openDataset` of `adc-12bit`), :79-80 `initialDs = generateBuiltinPreset('adc-12bit')`, `createFftStore`;
  `useFftData.ts:23` seeds the samples map with it; `AnalysisRunner` (useFftAnalysis.tsx:32) starts once `ready`.
  Until the first result the stage shows `fft-first` (`fft.wait.first`), FftTool.tsx:209-212; `data-analysing` is
  `analysing || !ready` (:132).
- **Restore** (V): `useFftSession.ts:87-114`: only when `localStorage['ys.fft.session.v1']` exists (:91) →
  `restoreSession` (lib/fft/state/autosave.ts:122-175: session JSON from localStorage, kept datasets from IndexedDB,
  examples made again, `lost` named) → `takeRestored` (:54-60) → `restoredDoc` (components/Fft/session.ts:29-48), which
  **opens the example when nothing is left** (:43-46). Then the `#s=` link (lazy `link.ts`) and the `?fs=&f0=&n=`
  bridge, then `startAutosave` (500 ms after a change) and `restored.done()`.
- **Opening** (V, `components/Fft/useFftOpen.ts`): `openDatasets` :36-43 (one `openDataset` entry, settings kept, then
  `remember`); `onLoadPreset` :45-58 (selects an open example, else generates); `readUnits` :60-94 (a wait per file with
  bytes and Cancel through `fftWaits.begin` :70-73; `readFileAsync` in the worker :77-80; a failure becomes a
  `ReadProblemView` with `retry` for each fix :83-84; waits for `restored.promise` :90); `onUploadFiles` :97-103
  (`pairFiles`); `onPasteText` :105-126 (`openText` **on the page**, name "Pasted (time)"). UI only in
  `components/Fft/setup/DatasetsSection.tsx`: drop zone :52/:76 (that box only), input `fft-file-input` :84-85
  (`OPEN_ACCEPT`), Paste data opens a textarea :102-118, `fft-read-error` banners :129-150, example buttons
  `fft-example-<id>` :154-169 (words `fft.preset.<id>` and `.tip`, first load). A collapsed section renders no body.
- **Worker read** (V): `lib/fft/worker/dspWorker.ts:91-125`: `openUnit` (lib/fft/data/open.ts), progress posts,
  `KEEP_ON_PAGE_BYTES = 4 << 20` (:85): smaller datasets come back whole, larger ones as metadata only (:115-117), then
  `core.hold` (:118; may keep an even time column as t0/dt). `heldOnlyByWorker` (client.ts:499).
- **Examples** (V): `lib/fft/data/presets.ts` (11.0 kB): `BUILTIN_PRESETS` meta :22-29 (English labels, unused by the
  page, which words them by `fft.preset.<id>`), generators :32-end (`makeRng`, `colInfo`, `generateBuiltinPreset` :76).
  Importers of the generator: FftTool.tsx:11, session.ts:5 (restore :32, link :68), useFftData.ts:77 (the worker-lost
  fallback), useFftOpen.ts:7; type-only elsewhere.
- **Thumbnails (G):** examples: 6 × 128 bytes precomputed (`lib/fft/data/exampleThumbs.ts`, in the start chunk), from
  the auto-analysed spectrum of each preset, with a unit test that analyses each preset (`analyzeDataset` in Node) and
  wants the bytes within 1 LSB, so they never go stale. Files: made on the page from the first `main` result of a
  just-opened file (the result's plotted series is on the page already; no worker cost), 64 columns × min/max of the dB
  spectrum in the auto unit, scaled 0–254 between the series' 1st percentile and its maximum (128 B ≤
  `STORAGE_LIMITS.thumb` 512), then written to its entry. Drawn as one SVG path (the plotter's `lanePath` idea, ~15
  lines of the FFT's own) in the plot theme's trace colour. The plot scene's canvas writer is not needed.

## 3. Recent files (Q3)

**What is kept today (V):** session JSON in `localStorage` `ys.fft.session.v1` (autosave.ts:1-4); IndexedDB `ys-fft`
v1 (storage.ts:10-29) with `datasets` (a checked `StoredDataset`, Float64Array columns) and `recent` (key `list`,
`{format:'ys-fft-recent', v:1, entries}`); limits 12 entries, 256 MiB of samples, thumb 512 B, 4096 columns.
`RecentEntry` (:246-256: id = dataset id, name, format, rows, bytes, openedAt, thumb?), `checkRecentEntry` (:258-269),
`loadRecent` (:272), `boundRecent` (:302-314, newest first), `rememberDataset` (:325-341; same name/rows/bytes
replaces; collects samples no entry or session refers to), `forgetRecent` (:344-350), `collectDatasets` (:353).
Written by `useKeptFiles().remember` (session.ts:97-138) on every open, **skipping** worker-held datasets (:113,
`pageHolds`) with the `fft-not-kept` note (FftTool.tsx:158-160). No `thumb` is ever written and `loadRecent` has no
caller outside tests (V: grep).

**Proposal (G), one design:**
- **A recent entry keeps the file itself**: a new store `files` (DB v2, `onupgradeneeded` adds it; v1 data kept) with
  `{format:'ys-fft-file', v:1, name, size, lastModified, blob: Blob, companion?: {name, blob}, fix?: ReadFix,
  pasted?: true}`. IndexedDB stores Blobs natively (the browser copies the bytes into its own store; JS does not clone
  them), so a 40 MB WAV costs no main-thread or worker time to keep, and reopening is `readFileAsync(new File([blob],
  name))` through the same readers, wait, Cancel, fixes and `pairFiles`, giving the same dataset. Pasted text is kept
  as a text Blob and reopened with `openText`. Examples are not recent files (the plotter's rule).
- `RecentEntry` v2: + `size` (file bytes), `fileKey`, `channels?`, `fs?`; `bytes` counts the Blob(s). Limits: 12
  entries, 256 MiB of file bytes together, newest first; a single file over 256 MiB is not kept (said once, the
  existing `fft-not-kept` note); a quota error drops the oldest entry and tries again, then `fft-storage-full`.
- **Session restore uses it too**: a dataset of the session whose samples are not in `datasets` but whose file is in
  `files` is re-read (with its wait) instead of being `lost`, so a big file survives a reload (closes the gap at
  session.ts:113). Small page-held datasets stay in `datasets` as today (fast restore; no change to v1 sessions).
- Reading back: every field checked (`checkRecentEntry` v2, `checkStoredFile`: `blob instanceof Blob`, size equal to
  `blob.size`, names by `cleanText`), a bad record skipped and named (security.md row "Autosave": the plotter's L1-L4).
  A Blob is only ever given to the readers, never shown or decoded as an image.
- Not chosen: `FileSystemFileHandle` (Chromium only, a permission prompt on every reopen, nothing in Firefox/Safari);
  only names + thumbnail with a re-pick (breaks "recent files open in one" action); storing parsed f64 samples of big
  files (2× to 4× the file's size; a structured clone of 80–160 MB would block the worker ~100 ms+).

## 4. B-JS: 0.6 kB of room (Q4)

- Today 250.9 of 251.5 kB (coordinator.md "seventh handover"). Lessons there (V): a module shared by the first load
  and a lazy chunk compresses worse; a lazy part importing a first-load CSS module split a chunk (+0.9 kB); pass state
  and styles in as props.
- **Must be lazy (G):** the start screen with its cards, recent list, thumbnail drawing, example thumbs and its words
  (`StartScreen` in components/Fft/lazy.tsx as a `dynamic` entry, preloaded at mount when the page is empty); the error
  card with the raw-samples form and pick-the-missing-file; the recent-files reader/writer (`lib/fft/state/recent.ts`
  new, out of storage.ts, which the first load holds through session.ts); the thumbnail maker.
- **Must be on the first load (G):** the decision to show it (`ready` and no datasets: already there), the Start
  button (FftTitleBar.tsx), the window `drop`/`dragover`, `paste` and Ctrl+O listeners and a page-level hidden file
  input (≈ 0.3–0.5 kB), a CSS-only drop overlay with two first-load words.
- **Room (G, measure):** the preset generators leave the first load: split `lib/fft/data/presets.ts` into the meta and
  types (first load) and `presetGen.ts` (generators, loaded by the start chunk, by a restore or link that names an
  example, by `onLoadPreset`). Generators are ~8 kB of source (presets.ts:32-end), estimate 1.5–2.5 kB gzip. The
  first visit no longer needs the example before the first paint. Every caller becomes async: FftTool.tsx:79,
  useFftData.ts:23 and :77, session.ts:32 and :68, useFftOpen.ts:53. Keep the new lazy chunk free of first-load CSS
  modules (own `styles/FftStart.module.css` or the plotter's PlotterStart.module.css, never Fft.module.css or
  FftSetup.module.css).

## 5. B-OPEN-WAV (Q5)

Budget ≤ 1.5 s (performance.md:22), `perf.mjs:313-320` with `openFile` (:109-116: set the first `input[type=file]`,
until `full === n` painted). Measured: P2 1.43 s, U5c median 1.41 s quiet (1.22–1.50; worker analysis 1.02–1.19 s,
notes-U5c.md:77), 1.29 s quiet and 1.7–1.8 s under load (status.md:44).

**Where the time goes (V, notes-P2.md:48-63):** read in the worker ~220 ms; page round trip (read `done` → `await
restored.promise` useFftOpen.ts:90 → `openDataset` → render → `AnalysisRunner` → `analyse`) tens of ms; the analysis
~1.0–1.2 s, mostly **two full Welch passes** (Auto window: the probe with Kaiser β 30, then the picked window;
lib/fft/metrics/spectrumStage.ts:84-95), 64 FFTs of 307 200 points each at 6–7 ms (5-smooth; `pass5` costliest in
lib/dsp/fft.ts, shared); then ~40 ms to paint.

**Proposals (G), in order:**
1. **The probe on fewer segments**: for Welch, pass 1 (spectrumStage.ts:85-86) only needs the tone estimate; run it on
   at most 8 evenly spaced segments (or on 2^20 samples). Saves ~0.3 s (about 7/8 of one pass). Can change the
   picked β in rare cases (P2 called it a decision): record it as a D-number, and the A-table (`npm run check`) must
   stay green.
2. Measure again with the start screen in place: no example analysis or `workAhead` (dspWorker.ts:71) runs before the
   file on a first visit, so the worker is idle when the WAV arrives (perf `newPage` :49-61 today waits for the
   example to settle first).
3. If still over: a faster radix-5/3 pass in lib/dsp/fft.ts (~0.2 s; shared with the plotter, whose `npm run check`
   and B-perf must pass; ask before touching it as it is shared code), or start the analysis in the worker straight
   after the read (−20–50 ms).
Not proposed: a 2^k segment length (changes Δf, a setting decision); splitting Welch over two workers (architecture);
showing the probe's spectrum first (shows numbers that then change).

## 6. The harness (Q6)

**How a first visit is scripted today (V):** `openArea` (scripts/harness/fft/ui-lib.mjs:137-147) opens a fresh
context (empty localStorage and IndexedDB) and waits for `idle` (:189), the first analysis over; `stored(key, value)`
(:131) seeds a session for areas that need one. `closeArea` (:150-168) records the storage keys left.

**What breaks if the page starts empty (V/G):** with no example, `idle` returns with no result and every area that
reads the example fails: openArea is called ~108 times across 32 areas; files naming the example's test ids or words:
ui-a11y, band, files, fixes, numbers, strip-limits, strip-meter, strip, theory, twotone, undo and shots-states.mjs.
**Fix (G, the plotter's):** `openArea(..., { start = 'example' })` clicks the start screen's 12-bit card
(`startExample(page, id = 'adc-12bit')`) when the start screen shows (not when a seeded session was restored), then
`idle`; `start: 'none'` for the new area. Same in perf.mjs `newPage` (:49-61) and `B-START` (:343-360, redefined as the
plotter's: cold start → the start screen's first card visible → clicked → drawn; budget stays ≤ 1.0 s), and
shots-states.mjs (`arrival` :102 → the example after one click; `start` :101 is `later: 'X1'`, built now). Rows to
recheck: `onehome` (the start screen's controls and the examples in two homes: walk the workspace without the start
screen, or name it a place of its own), `phone` (the plot's share "on arrival" after the click), `a11y` (axe on the
start screen in the three themes, the walk's region order with the Start button), `layout` and `contrast` (the new
state), `files` (`input[type=file]` `.first()` may now be the page-level input: same handler, still passes),
`waits` (the read wait from the start screen).

**New rows (G):** a new area `start` (`ui-start.mjs`, after the plotter's): first visit shows `fft-start` with no
analysis run and the privacy line; Open + pick = spectrum (2 actions: `page.waitForEvent('filechooser')`); an example
card = spectrum (1 click); a reload restores the session (no start screen); Start button → Continue closes it; a
recent file opens in 1 click without the file (also a 40 MB WAV held only by the worker) with its thumbnail; Remove
and Clear all; a hostile `recent`/`files` record skipped; no IndexedDB → the "not kept" line; drop anywhere (a
synthetic `drop` with a DataTransfer on the page body and on the plot); Ctrl+O opens the chooser; Ctrl+V with a
ClipboardEvent carrying text and one carrying a File; not in a text field; NB words; 390 px (no sideways scroll, 40 px
targets). Error card rows in `files`/`fixes`: the raw-samples form reads an unknown binary; a lone `.bxm` offers
"Pick <name>" and the pair opens. Unit tests: storage v2 (migration from v1, Blob entries, bounds, quota retry,
hostile records), thumbnails (`exampleThumbs` against the engine), recent re-read keeps the fix.

## 7. Words (Q7)

- EN/NB live in `lib/ui/i18n/fft*.ts` (+`Nb`), all listed in `lib/ui/translations.ts` (the key type and the parity
  check, :42-47, :182-184, :315-317 for fftData/fftShell). First-load English is registered in
  `lib/ui/i18nRegister/fft.ts:39-50`; all Norwegian loads together through `registerI18nNbLoader` (:51ff); chunk words
  register themselves (`lib/ui/i18nRegister/fftStripView.ts`, imported by HeadlineStrip.tsx:27).
- **New (G):** `lib/ui/i18n/fftStart.ts` + `fftStartNb.ts` (`fft.start.*`: start screen, recent list, error card,
  raw form if the FFT's own), English registered by a new `lib/ui/i18nRegister/fftStart.ts` imported only by the lazy
  start screen and error card; Norwegian added to the loader list in i18nRegister/fft.ts; both into translations.ts.
  The few first-load words (Start button, drop overlay, the Ctrl+V "nothing to paste" note) go into `fftShell.ts` /
  `fftData.ts` and their Nb. The examples' names are already words (`fft.preset.<id>`, `.tip`).

## 8. Proposed code steps (Q8)

Each brief: run only the touched areas while working, the whole `npm run ui` once at the end (coordinator.md "Cost").

**X1a: recent-files store and thumbnails (engine, ~100k).**
Change: lib/fft/state/storage.ts (DB v2, `files` store, `RecentEntry` v2, `rememberFile`, `forgetRecent`/collect over
both stores; keep it under 40 kB or move recent code to `lib/fft/state/recent.ts`), lib/fft/data/open.ts (`ReadFix.raw?:
RawSampleOptions` passed to `streamWaveform`'s `raw`; `raw-samples` no longer filtered at :289, offered as the plotter's
loader does for unknown formats), lib/fft/worker/protocol.ts (`read` checks `fix.raw` with `rawOptionsProblem`).
New: lib/fft/recentThumb.ts (`spectrumThumb(series)`, `thumbPath`), lib/fft/data/exampleThumbs.ts (+ test),
storage/recent tests. Out: any page change. Bar: `npm test`, typecheck, the FFT `npm run check` (A-READ unchanged),
`npm run verify`.

**X1b-1: the start screen and recent files on the page (page, ~140k).**
Change: FftTool.tsx (empty start: :48-52, :79-80; StartScreen in the stage instead of `fft-first` :209-212 when ready
and no datasets), useFftData.ts (:23, :77), session.ts (`restoredDoc` :43-46 no longer opens the example; an empty
session shows the start screen; `useKeptFiles.remember` writes Blob entries for every file, the worker-held ones too;
thumb written after the first result), useFftSession.ts (big files re-read on restore), useFftOpen.ts (`onLoadPreset`
async, `openRecent(id)`), presets.ts split (generators to `presetGen.ts`), lazy.tsx (`StartScreen` entry + preload),
FftTitleBar.tsx (Start button `fft-start-button`; Continue when asked over a session). New:
components/Fft/start/StartScreen.tsx (`fft-start`, `fft-start-open`, `fft-start-paste`, `fft-start-recent-*`,
`fft-start-example-<id>`, `fft-start-privacy`; ux.md §6 order; opening from it is an ordinary `openDataset`, settings
kept, D18), styles (PlotterStart.module.css reused or FftStart.module.css), words fftStart(Nb).ts. Harness:
ui-lib `openArea` `start` option + `startExample`, perf `newPage` and B-START, shots-states `arrival`/`start`, new
ui-start.mjs (first visit, example 1 click, Open 2 actions, recent 1 click, Continue, Remove/Clear). Bar: B-JS ≤
251.5 kB, B-START ≤ 1.0 s, whole `npm run ui` green, axe on `start`, `npm run verify`. Out: drop anywhere and keys.

**X1b-2: open from anywhere (page, ~90k).**
New: components/Fft/useOpenAnywhere.ts (window `dragover`/`drop` with an overlay that names what happens, the
DatasetsSection drop zone and the plot not handled twice; `paste` with files or text outside text fields, as
usePlotterData.ts:202-214; Ctrl+O and Ctrl+V outside text fields and with `keysOff` respected, a page-level hidden input
with `OPEN_ACCEPT`); Paste data on the start screen reads the clipboard, else says to press Ctrl+V. X2 later moves the
keys into `lib/fft/keys.ts`. Harness: ui-start rows for drop, Ctrl+O, Ctrl+V, phone 390. Bar: B-JS, touched areas,
whole ui once, verify.

**X1c: error cards (page, ~100k).**
New: components/Fft/start/ReadErrorCard.tsx (lazy; the plotter's card design: file, line and column, excerpt,
message, the fixes as `button[data-fix]`, keeping `fft-read-error` with `data-key/line/column` so `files`/`fixes`
pass), shown in the stage over the start screen or plot (one home: the DatasetsSection banner :129-150 goes or points
to it; check `onehome`); "Read as raw samples" with `RawSamplesForm` (props narrowed, §1) → `readUnits([unit], { raw })`;
the `pair` problem (open.ts:296) with "Pick <need>" → `pairFiles([original, picked])`; the readers' English `detail`
texts worded in NB where they have a key (A3's leftover). Bar: rows in `files`/`fixes`, a11y, verify.

**X1d: B-OPEN-WAV (engine, ~80k).**
Measure first with X1b-1 in (§5.2); then the probe on fewer segments (spectrumStage.ts:84-95, a D-number), A-table
green, `npm run perf --budget=B-OPEN-WAV,B-WELCH,B-SETTING --runs=5` median ≤ 1.5 s quiet with room (target ≤ 1.2 s).
Out: lib/dsp/fft.ts unless the coordinator agrees (shared).

## 9. Open questions for the owner (Q9)

1. **First visit: the start screen or the example?** P20 calls the example analysed at once good; D21/D22 and ux.md §6
   follow the plotter (start screen when there is no data). Default: the start screen, the 12-bit example's card
   first (one click analyses it); a returning visitor's session opens as today.
2. **Recent files keep the file's bytes in this browser** (up to 12 files and 256 MiB, Remove and Clear all, the
   privacy line saying so). Default: yes; nothing leaves the device.
3. **Auto window's probe on fewer Welch segments** (X1d) can change the picked Kaiser β in rare records. Default: yes
   if the accuracy table stays green.
