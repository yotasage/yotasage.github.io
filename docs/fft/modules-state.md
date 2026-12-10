# FFT tool: module map, the state, exports and worker

Part of the [module map](modules.md) (split off in U3b when modules.md neared 40 kB, as [modules-dsp.md](modules-dsp.md)
was). The engine's `lib/fft/export/`, `lib/fft/state/` and `lib/fft/worker/`, plus `layout.ts` and `setupView.ts`. Read
the part you need here rather than the code.

## lib/fft/export/, state/, worker/

- [export/caption.ts](../../lib/fft/export/caption.ts) (3.0, E1a, P17, D24, [notes-E1a.md](notes-E1a.md)): the figure's
  conditions caption: `captionLines(result, view, t)` (`conditionsLines` with the window line extended by ENBW in bins
  and Hz, `fft.cond.windowEnbw`; on the Spectrum the Y scale, `fft.cap.yTone|yNoise|yDensity`, and the compared
  datasets, `fft.cap.compare`), `captionText` (one paragraph), `enbwHz`. Words EN and NB in
  `lib/ui/i18n/fftExport.ts`, registered by `lib/ui/i18nRegister/fftExport.ts`, which only the Export dialog's chunk
  will import (E1d). Test `caption.test.ts`.
- [export/escape.ts](../../lib/fft/export/escape.ts) (U2a-3b, from the old plot/exporters.ts): `escapeXml`,
  `escapeLatex` (the results' LaTeX), `sanitizeCsvCell`, `pyStringLiteral` (these four go in E2c-1); E2a: `texRich`
  (the plotter's `texRuns` with Unicode sub- and superscripts as `\textsubscript{}`/`\textsuperscript{}` and the thin
  space U+2009/U+202F as `\,`) and `mdText` (the plotter's `xmlText`, then CommonMark's inline markup
  characters backslash-escaped, line breaks as spaces).
- [export/results.ts](../../lib/fft/export/results.ts) (8.6; U7h-2: on two tones the CSV's `Product` rows by name, "2f1 − f2", with
  `m=…;n=…;order=…`; the JSON's `harmonics` carry `m`, `n`, `label`): `exportResultsCsv`, `exportResultsJson`,
  `exportResultsLatex` (booktabs), `exportResultsMarkdown`, `exportBatchCompareCsv`, `exportBatchCompareLatex`; every
  one carries the conventions and the fired checks. Names reach each format through the plotter's escapes (E47, A4b):
  CSV cells through `csvCell` (the CSV starts with Record rows for the dataset and signal), LaTeX names through
  `texText`, Markdown through `mdText(value)` (`xmlText`, `\|`, line breaks as spaces).
  Replaced by resultsText.ts when the Export dialog moves onto it (E2c-1).
- [export/reportModel.ts](../../lib/fft/export/reportModel.ts) (E2a, [notes-E2a.md](notes-E2a.md)): the results model,
  the one place a result becomes text: `resultsModel(result, view, t, at, language)` → `ResultsModel` (schema 2: every
  string the page shows beside its raw value, `Shown {text, value, code?}`; metrics in the rail's order, HEAD_IDS
  first, M-HD2 kept; conditions = `captionLines`, caption = `captionText`; checks, harmonics or two-tone products
  (key `H3` / `m2n-1`), spurs; the heads and titles in the page's words; `conventions` and `raw` language-free) and
  `compareModel(results, t)` (the Compare dock's columns `fs, n, window, M-SNDR…M-SFDR, checks`, each cell with its
  raw value or code); `conventionsSummary`. Numbers only through lib/fft/resultsWords.ts' row formatters (E2a:
  `checkParams`, `checkText`, `harmonicCells`, `spurCells`, `COMPARE_METRICS`, `compareCells`), never its own.
  Tests `reportModel.test.ts` (EN and NB, two tones, NaN → null), words and analyses for both in
  `reportTestWords.ts`.
- [export/resultsText.ts](../../lib/fft/export/resultsText.ts) (E2a): the writers over the model: `resultsCsv` (one
  long table, `CSV_COLUMNS` Section, Id, Field, Label, Shown, Unit, Value, Code), `resultsJson` (`schemaVersion: 2`),
  `resultsLatex` (booktabs: metrics with the caption, harmonics or products, spurs; the checks as `itemize`),
  `resultsMarkdown`, `compareCsv` (per column the shown text and `<id>:value`, `window:id`, `checks:list`),
  `compareLatex`. Escapes: `csvCell`, `texRich`, `mdText`. Test `resultsText.test.ts` (hostile name, two-tone
  subscripts, NB). Read back by scripts/harness/fft/read-exports.mjs for A-EXPORT (group `report`).
- [export/reportParts.ts](../../lib/fft/export/reportParts.ts) (E2b, [notes-E2b.md](notes-E2b.md)): what the report's PDF
  and HTML share: `ReportPaper` (`a4`, `letter`), `PAPER` (points, CSS `@page` size), `REPORT_MARGIN` (40 pt),
  `REPORT_URL`, `FIGURE_RATIO` 0.5 / `FIGURE_RATIO_MIN` 0.35 of the text width, `reportTime(iso)` (local time to the
  minute with the UTC offset), `reportFigureSetup(setup, w, h)` (the dialog's setup at the report's size, text 8 pt,
  STIX Two when it has no publication font), `scriptRuns` (Unicode sub- and superscripts as runs of plain characters).
- [export/reportLayout.ts](../../lib/fft/export/reportLayout.ts) (E2b): `reportLayout(model, t, paper, measure, family)`
  → `{ list, figure, cut, sideBySide }`: the one page as a plotter display list in points (heading, the figure's empty
  rectangle, conditions in two columns with hanging lines, figures of merit, checks, harmonics or products and spurs
  side by side or stacked, footer), body 9 pt, tables 8 pt, nothing under 8; the fit rule (figure × 0.5 → × 0.35, then
  the tables cut with `moreRows`, then the checks after the first with `moreChecks`); wrapping at spaces only, columns
  ≥ 10 pt apart. Also `headingRows`, `reportFooter`, `REPORT_PT`.
- [export/reportPdf.ts](../../lib/fft/export/reportPdf.ts) (E2b): `reportPdfSteps(model, t, fig, paper)` → `{ bytes,
  layout }`: pdf-lib by `await import`, `loadPubFontSteps`, `PdfFonts`, the layout written by `writeDisplayListPdfSteps`
  at 1 pt per unit, the spectrum (`exportFigureOf` at `reportFigureSetup`, no caption) as the figure export's own PDF
  placed with `embedPdf`/`drawPage`; title, language and the caller's time as the document's dates. `ReportFigure`
  (result, view, figure words, look, setup).
- [export/reportHtml.ts](../../lib/fft/export/reportHtml.ts) (E2b): `reportHtml(model, t, svg, paper)` and
  `reportHtmlSteps` (the figure export's SVG at the text width, inlined): one self-contained file, `REPORT_CSP` meta, no
  script, system fonts, print CSS for the paper, every shown cell with `data-k` (the harness's canonical key); never cut.
  Words: lib/ui/i18n/fftReport.ts and fftReportNb.ts, registered by lib/ui/i18nRegister/fftReport.ts (the report's
  chunk). Test `report.test.ts` (one page, fit and cut, hostile name, CSP, no script, the PDF's page and fonts).
- [state/settings.ts](../../lib/fft/state/settings.ts) (21.2): `PRESET_STORAGE_KEY` (`ys.fft.presets.v1`; U1a),
  `LEGACY_PRESET_STORAGE_KEY` (`fft:presets`), `MAX_HASH_BYTES` (4096), `ShareableSettings` (`v`, setup, Y unit,
  `scale`, X scale, plot theme), `SavedUserPreset` (`dropped`: the fields E38's checks reset), `parseSiNumber(text)`
  (D19: "50M", "50e6", "1.25 GS/s", "0,5"), `sanitizePreset(raw)` (E38: the link's checks, only the preset's own
  fields kept; tests in settings.test.ts), `DEFAULT_SPECTRUM_SCALE` ('tone'), `sanitizeSpectrumScale(raw)`,
  `isWindowKind`, `isYAxisUnit`, `isPlotTheme`, `sanitizeSetup(raw, base)`, `checkSetup(raw, problems)` (U1a: a full
  setup, every dropped or reset field named "setup.…"), `parseGuardedJson` (prototype keys dropped),
  `toBase64Url`/`fromBase64Url`, `encodeSettingsHash`, `decodeSettingsHash` (v1 only), `parseSimSetupQuery`,
  `buildSimSetupHref` (the `/simsetup/main` bridge), `KeyValueStorage`, `migrateLegacyPresets(storage)` (U1a: the old
  key read once through `sanitizePreset`, moved, removed), `loadSavedPresets` (migrates first), `saveUserPreset`,
  `deleteUserPreset`. P25, P27.
- [state/doc.ts](../../lib/fft/state/doc.ts) (25.9; U1a, architecture.md §5): the undoable document `FftDoc` (`setup`,
  `owned` D18's visitor-chosen setup keys, `followed` fs/N chips, `signal`, `plot: PlotChoices` (tab, Y unit, scale,
  X scale, theme, the three overlays, window view/compare, windowed, at f0), U3a's `markers: Marker[]` (`id`, `bin`,
  `name?`), `cursors: CursorsDoc` (`a?`, `b?`, `active`) and `binGrid: BinGrid | null` (`df`, `bins`), `datasets: DatasetsDoc` of `DatasetMeta` (id, name, format, rows, columns, source file/preset/received,
  `presetId`, `defaults`; never samples), U4d-1's `strip: StripDoc` (lib/fft/strip.ts; `sanitizeDoc` checks it with
  `sanitizeStrip`, a session without one gets the ADC preset)), `FftView` (limits per tab, outside undo; U2b-2: `legend` offsets per tab and `hidden` series ids, checked by `sanitizeView`, `isSeriesId`, `LEGEND_OFFSET_MAX`, `HIDDEN_MAX`), `FftUi` (workspace, panels; U7, D40: `FftWorkspace` is 'analyzer' | 'theory', 'theory' saved while the Theory tab shows and read back as the Analyzer with `openTheory`);
  `DOC_LIMITS`, `defaultDoc`/`defaultPlot`/`defaultSignal`/`defaultView`/`defaultUi`, `metaOf(ds, source, presetId)`,
  D18's `defaultSignalFor`, `defaultSetupFor`, `carrySetup` (copies of the page's, which U1b removes), and every check
  of untrusted input: `sanitizeSignal`, `sanitizePlot`, `checkBinGrid`, `checkMarker`, `sanitizeMarkers(raw, grid)`,
  `sanitizeCursors(raw, grid)` (marks off the grid, or without one, dropped and named), `checkDatasetMeta`,
  `sanitizeDatasets`, `checkLimits`, `sanitizeView`, `sanitizeUi`, `sanitizeDoc` (each names what it dropped).
  X2a: `DatasetMeta.bytes?` (the file's size) and `fp?` (data/fingerprint.ts), copied by `metaOf` from the worker's
  read and checked by `checkDatasetMeta` (a bad one left out, the dataset kept); `isFp`; `sanitizeOwned` exported for
  the link.
  U8c-1 (D42): `labels?: FftLabels` (per `LABEL_TABS` tab 'spectrum' | 'intnoise', figure marker id → `LabelOffset`
  [dx, dy] CSS px from the pin; absent when none), `LABELS_MAX` (256 a tab), `isLabelId` (`f0|f1|f2`, `H<n>`, `IM<n>`,
  `spur`, `pin-<marker id>`), `isLabelOffset` (finite, ≤ `LEGEND_OFFSET_MAX`), `sanitizeLabels` (bad entries named
  `labels.<tab>.<id>`, the first 16 a tab), `dropPinLabels(labels, keep)`; `sanitizeDoc` drops pinned callouts without
  their marker. Kept in the session, never in the link (`docFromLink` drops the pinned ones with the markers it replaces).
  U8d-1 (D43): `notes?: FftNote[]` (absent when none) and the type `FftNote` (id `n<k>`, `kind` textbox | arrow, `tab`,
  data `x`, `y`, an arrow's tail `x2`, `y2`, `text`; spectrum `unit` + `scale`, window `view`). No check here: session.ts
  keeps the raw list as `rawNotes` and [state/notesCheck.ts](../../lib/fft/state/notesCheck.ts) reads it off the first load.
- [state/notes.ts](../../lib/fft/state/notes.ts) (U8d-1, D43, [notes-U8d-1.md](notes-U8d-1.md); scene chunk, types-only
  imports): `NOTES_MAX` 64, `NOTE_TEXT_MAX` 1000, `NOTE_COORD_MAX` 1e300, `noteText` (`
`, `	` kept, other controls
  out), `isNoteId`, `isNoteCoord`, `nextNoteId`, `NotePlot`, `noteWhere(plot)` (a new note's unit + scale or view), the
  unit rule `noteShown`/`notesShown(list, plot)` (spectrum: unit, and scale for dBFS/dBV/dBm; window: view; others
  always), `notesHidden(list, plot)` ({count, places}: the Notes list's line, U8d-2b), list edits `addNote`, `editNote`,
  `movedNote`, `moveNote` (data units; body moves an arrow's both ends), `placeNote` (a drag's place), `removeNote(s)`,
  `withNotes(doc, list)` ([] → key deleted), and the store actions `noteAdd`, `noteEdit`, `noteMove` ({handle, dx, dy}
  or {at}), `noteDelete`, `notesDelete(ids?)`: each an `edit` with its words (`fft.undo.noteAdd|arrowAdd|noteEdit|
  arrowEdit|noteMove|arrowMove|noteDelete|arrowDelete|notesDelete`, in lib/ui/i18n/fftFigure*.ts). Tests: notes.test.ts.
- [state/noteStyle.ts](../../lib/fft/state/noteStyle.ts) (U8d-3, D43, off the first load: notesCheck, figureNotes and
  NoteStyle.tsx import it): `NOTE_STYLE_KEYS` (PlotAnnotation's `color`, `bgColor`, `fontSize`, `fontWeight`,
  `textAlign`, `bgOpacity`, `borderWidth`, `padding`; an arrow `ARROW_STYLE_KEYS`, the first two and size and weight),
  bounds (font 6–48, border ≤ 8, padding ≤ 40, opacity 0–1), `noteStyleDefaults(kind)` (the drawing's), `noteColour`
  (the plotter's parseColour → lowercase hex), `checkStyleField`, `readNoteStyle(raw, out)` (the session's: bad fields'
  names returned), `styledNote`/`styleNote` (a default clears the field), `NOTE_STYLE_RESET`, `noteStyleEdit(id, kind,
  patch)` (one `edit`, words `fft.undo.noteStyle|arrowStyle`). Tests: lib/fft/plot/noteStyle.test.ts.
- [state/notesCheck.ts](../../lib/fft/state/notesCheck.ts) (U8d-1, loaded by `restoreSession` only for a session with
  notes): `sanitizeNotes(raw, problems)` (not an array `notes`; bad or duplicate `notes.<i>` (16, then `notes.…`); cut
  text `notes.<i>.text`; reading stops at 64 kept or 256 read, the rest one `notes.…`; fresh literals, so no
  `__proto__`), `withNotes(checked)` (the sync twin the tests use: `rawNotes` → `doc.notes` + problems; U8d-2a: also
  `rawLabels` → `doc.labels` by ./labelsCheck, the pinned callouts kept only with their markers). U8d-2a: loaded for a
  session with notes or moved callouts. U8d-3: each note's style through ./noteStyle `readNoteStyle`, a bad field
  dropped alone and named `notes.<i>.<field>`.
- [state/labelsCheck.ts](../../lib/fft/state/labelsCheck.ts) (U8d-2a, moved from doc.ts off the first load):
  `isLabelId`, `isLabelOffset` (also ./labelEdits'), `sanitizeLabels(raw, problems)`; session.ts keeps the raw
  `doc.labels` as `rawLabels` for it.
- [state/labelEdits.ts](../../lib/fft/state/labelEdits.ts) (U8d-1 moved U8c's callout edits off the first load; the scene
  chunk re-exports `labelEdit`): `LabelAction` (`label` {tab, id, at | null}, `labels` {tab?, ids?}),
  `applyLabelAction`, `labelsLabel` (`fft.undo.labelMove|labelReset` {name}, `labelsReset`), `labelEdit(a)` → the
  store's `edit` (the page's label, or labelsLabel's words). Tests: labels.test.ts.
- [state/marks.ts](../../lib/fft/state/marks.ts) (10.7, U3a): `CursorId`, `MarkAction` (`cursor`, `activeCursor`,
  `pinMarker`, `renameMarker`, `removeMarker`, `markers`, `cursors`; a removed marker's callouts dropped in the same
  entry; U8d-1 moved U8c-1's `label`/`labels` to ./labelEdits), `withLabels`, `MARK_ACTIONS`, `sameGrid`, `rebin` (nearest
  bin at the same frequency, null past the last), `MarksOnGrid`, `marksOn(doc, grid)` (what the page shows on a
  result's grid, with `dropped` for the note), `onGrid`, `nextMarkerId`, `applyMarkAction` (an edit on a new grid
  re-bins the document in the same entry), `binText`, `marksLabel` (the undo labels below). Tests in marks.test.ts.
- [state/history.ts](../../lib/fft/state/history.ts) (6.5; D20): re-exports the plotter's undo stack and gesture API
  (`createUndoStack`, `pushEdit`, `beginGesture`, `updateGesture`, `commitGesture`, `cancelGesture`, `undoEdit`,
  `redoEdit`, `undoLabel`, `redoLabel`, `sameData`), `FFT_UNDO_LIMIT` (100), `windowText` ("kaiser β 14"),
  `labelValue`, `setupChanges` (U8c-1's `labelsLabel` moved to ./labelEdits in U8d-1),
  `describeEdit(before, after)` (labels `fft.undo.setup|signal|plot` with field, from,
  to; `…Many`, `open`, `remove`, `select`, `compare`, U3a's `cursor` {cursor, from, to}, `cursors`, `cursorActive`,
  `markerPin` {f}, `markerRename`, `markerRemove`, `markers`, then `followed`, `many`, `edit`),
  `referencedDatasetIds(stack)`. U4c-1: `whatLabel(what, before, after)` (`fft.undo.what`/`whatMore`: a named action with its change, N first), `isPendingWhat`, `resolveLabel` (the store words a pending label on an edit and on a gesture's commit).
- [state/store.ts](../../lib/fft/state/store.ts) (15.2): `FftState` (history, view, ui), `DocAction` (`setup`,
  `signal`, `plot`, U3a's `MarkAction`s, `openDataset` (U1b: `more`, `drop`, new ids join Compare), `selectDataset`, `removeDataset`, `compare`, `followBack`,
  `apply`, U8d-1's `EditAction` `edit` {edit(doc) → doc, label or (before, after) → label}: the callouts' and notes'
  edits built off the first load, one case in the reducer; U7e: `activate` gives a starter example its own band, full scale, bits, channels and two-tone mode, `EXAMPLE_OWN` dropped from `owned`; U7g: `applyDocAction` swaps the untouched ADC strip and the two-tone preset when two-tone mode changes, strip.ts `stripForTwoTone`), `HistoryAction` (`undo`, `redo`, `begin` (no label: worded on commit), `commit`, `cancel`), `OtherAction` (`view`, `resetView`, U2b-2 `legend` and `hideSeries`, `ui`,
  `load`), `createFftState`, `applyDocAction`, `reduceFft`, the selectors (`selectDoc` … `selectUndoLabel`,
  `selectReferencedDatasets`, `selectActiveDataset`, `selectActivePreset`, `selectLimits`, U4d-1's `selectStrip`; a strip
  change is an `apply` with `{ strip }` and its label: strip.ts `pinLabel` or stripView.ts `changeLabel`), `createFftStore`
  (`getState`, `dispatch`, `subscribe`). Tests in store.test.ts (the B2 property tests). X2a: the DocAction `auto`
  {`to`: 'own' | 'auto', `fields`, `edit`, `label`}, Keep and Back to Auto, one entry each, its change built off the
  first load by lib/fft/autoChoices.ts `keepAction`/`autoAction` and run as `edit` is.
- [state/useFftStore.ts](../../lib/fft/state/useFftStore.ts) (0.5): `useFftStore(store, selector)`
  (`useSyncExternalStore`; selectors must return stable values).
- [state/session.ts](../../lib/fft/state/session.ts) (3.0; D21): `FFT_STORAGE_KEYS` (`ys.fft.session.v1`,
  `ys.fft.presets.v1`, X2c-1's `ys.fft.link.v1`: the pending link), `SESSION_FORMAT` (`ys-fft-session`) v1, `MAX_SESSION_CHARS` (256 Ki), `sessionOf`,
  `serializeSession` (a running gesture's base), `parseSession`/`checkSession` (refused with `empty`, `size`, `json`,
  `format`, `version`; else the checked parts and `problems`; U8d-1: `rawNotes`, the unread `doc.notes`, which
  autosave.ts `restoreSession` checks by awaiting ./notesCheck `withNotes` (a failed load drops them, named `notes`)).
- [state/storage.ts](../../lib/fft/state/storage.ts) (12.5; D21; X1a: v2 adds the store `FILES` = `files`, a blocked
  upgrade gives no storage (null) instead of a hang, each connection closes on `versionchange`): IndexedDB `ys-fft` (stores `datasets`, `recent`, `files`),
  `FftKv`, `openFftKv`, `MemoryFftKv` (structured-clone copies; tests), `STORAGE_LIMITS` (12 recent, 256 MiB),
  `checkStoredDataset` (format, version, ids, Float64Array columns of `rows`, size, defaults; known fields
  only), `saveDataset`, `loadDataset` (`missing`, or the check's reason), the type `RecentEntry`. X1b-1b deleted the v1
  list's functions (`checkRecentEntry`, `loadRecent`, `boundRecent`, `rememberDataset`, `forgetRecent`,
  `collectDatasets`): ./recent.ts writes the list, and reads a v1 list left by an older visit as dropped and named.

### Recent files (X1a, [notes-X1a.md](notes-X1a.md); off the first load)

- [state/recent.ts](../../lib/fft/state/recent.ts) (16.5): a recent file keeps the file itself as a Blob in `files`
  (key = the dataset id). `FILE_FORMAT` (`ys-fft-file`) v1, `RECENT_VERSION` 2 (same key `list`), `RECENT_LIMITS` (12
  entries, 256 MiB of file bytes, 128-byte thumbs, 1024-char file names, 4096 channels), `StoredFile`, `RecentFile`
  (v1's `RecentEntry` + `size`, `fileKey`, `lastModified`, `channels?`, `fs?`), `RecentOpen`, `Collected`,
  `checkRecentFile`, `checkStoredFile` (format, version, name, `blob instanceof Blob` of `size`, companion, fix
  through readFix.ts, `pasted`), `loadRecentFiles` (v1 entries dropped and named `recent[i]: v1, no file kept`),
  `boundRecentFiles`, `collectStored(kv, keep, entries?)` (both stores), `rememberFile(kv, ds, file, {companion, fix,
  pasted, thumb, channels, fs, keep, now})` (same name, size and lastModified replaces; over 256 MiB `fft-not-kept`; a
  quota error drops the oldest once, then `fft-storage-full`; other errors thrown), `loadRecentFile(kv, id)` (Files for
  the readers, the fix kept), `setRecentThumb`, `forgetRecent`, `clearRecent` (Clear all, both stores, `keep` spared).
- [recentThumb.ts](../../lib/fft/recentThumb.ts) (3.3): `THUMB_COLUMNS` (128), `thumbSeries(spectrum)` (dBFS, else
  dBV), `spectrumThumb(series)` (peak-hold columns quantised 0…255 between the 10th percentile, kept 20–160 dB below
  the top, and the top), `thumbPath(thumb, w, h)` (SVG `M…L…`).
- [data/readFix.ts](../../lib/fft/data/readFix.ts) (2.7): `checkReadFix(fix, size)` (the worker's `read` request and
  a stored file's fix), `checkRawOptions` (the readers' `rawOptionsProblem` against the file size, channels ≤ 4096).
- [data/exampleThumbs.ts](../../lib/fft/data/exampleThumbs.ts) (2.3): `EXAMPLE_THUMBS` (the six examples' thumbs as
  base64 data, no generator import), `exampleThumb(id)`; exampleThumbs.test.ts recomputes them (generator → default
  setup → analysis → `spectrumThumb`); regenerate with `FFT_THUMBS=print node scripts/run-unit-tests.mjs
  lib/fft/data/exampleThumbs.test.ts`.
- [layout.ts](../../lib/fft/layout.ts) (3.3, U1c-1): `FFT_LAYOUT_KEY` (`ys.fft.layout.v1`), `FFT_SHELL` (the
  plotter's `ShellSpec`: Data & Setup 240–440 px, first 240 (U1c-2a); Results 180–480, first 200 (U1c-2b); both open, dock
  closed; pane ids `fft-left-pane`, `fft-right-pane`, `fft-dock`), U1c-2b's dock tab (`FFT_DOCK_KEY` `ys.fft.dock.v1`
  beside the layout, whose writer keeps only its own fields; `FFT_DOCK_TABS` harmonics, spurs, window, compare (U1c-3a), cursors (U3b); `parseDockTab`,
  anything else Harmonics; `serializeDockTab`), `analysisSummary(conditions,
  tone, t)` ("DFT · N 1 048 576 · Kaiser β 38 · coherent"; U4b-2, D36: coherent or not, M is the rail's Cycles row's; numbers and window name by format.ts since U4a,
  `groupDigits` and `windowShortName` moved there); `layout.test.ts`.
- [setupView.ts](../../lib/fft/setupView.ts) (2.2, U1c-2a): `SETUP_SECTIONS` (datasets, signal, record, estimator,
  window, band, conventions, with the reasons for the order), `SetupSectionId`, `SETUP_VIEW_KEY` (`ys.fft.setup.v1`),
  `isSetupSectionId`, `parseSetupView` (anything but `{ "collapsed": [known ids] }` gives none collapsed),
  `serializeSetupView`, `toggleSetupSection`; `setupView.test.ts`.
- [state/autosave.ts](../../lib/fft/state/autosave.ts) (7.8; D21; U1c-1: `onState` pending/saved/failed, `SaveState`): `startAutosave(store, {storage, delayMs: 500,
  schedule, onError})` (writes the session 500 ms after the last change, not during a drag, unchanged text not again,
  a full storage reported as `quota`; `flush`, `stop`), `restoreSession(storage, kv, reread?)` ("Continue": the session and its
  kept datasets, presets to make again, X1b-1b: a dataset without kept samples given to `reread` and taken when it
  comes back under its id, `lost` datasets taken out of the document with the reason, `problems`).
- [state/link.ts](../../lib/fft/state/link.ts) (P27, groundwork for X2; U8d-2a: off the first load, fetched by
  components/Fft/useFftSession.ts only for an address with `s=`, beside the restore; the encoder is
  [state/linkEncode.ts](../../lib/fft/state/linkEncode.ts), fetched at idle and by "Copy settings link"): `LINK_VERSION` 3 (X2a), `encodeLink(doc, view, fix?)`
  (`#s=`: the setup's non-default fields, signal, plot, data as preset id or file name and rows, the shown tab's
  limits, U3a's `marks` (grid, up to 16 markers, the cursors); within 4 KiB, leaving out markers, then the cursors,
  then halving the name, then the view, said in `dropped`), `decodeLink(hash)` (v1 and v2, checked, `samples: false`, `problems`), `docFromLink(doc, link)` (for an
  `apply` action labelled `fft.undo.link`). X2a, v3 ([notes-X2a.md](notes-X2a.md) §3): a file's `data` adds `bytes`,
  `fp` and `fix` (data/readFix.ts `checkReadFix` against `bytes`), the link adds `owned` (always written) and `strip`
  (when not the default; left out first, `dropped` "strip"); every new field checked, a bad one dropped and named
  (`data.bytes`, `data.fp`, `data.fix`, `owned`, `strip…`); v2 links never read them. `docFromLink` returns `owned`
  and `strip` when the link has them; `linkMatches(link, meta)` → `LinkMatch` {`kind` 'same' | 'name' | 'other',
  `differs` 'name' | 'rows' | 'bytes' | 'fp'}. X2c-1: a file's `data` may say `src` 'pasted' | 'received' (written by
  `encodeLink` for a `paste-…` dataset or a send; any other value dropped as `data.src`): the page cannot match it.
- [state/linkPending.ts](../../lib/fft/state/linkPending.ts) (X2c-1, [notes-X2c-1.md](notes-X2c-1.md); loaded with
  link.ts, off the first load; tests linkPending.test.ts): `LINK_WAITS` (fs, n, start), `PENDING_LINK_KEY`
  (= `FFT_STORAGE_KEYS.link`), `chosenKeys(setup)` (moved from components/Fft/session.ts: v1/v2 links' owned fields),
  `linkOwned(base, link)` (`link.owned`, else D18's rule), `linkWaits(link)` (it names a file), `linkNowDoc(base, link,
  fromLink)` (setup without fs, N and Start, and the plot: applied at once), `linkFullDoc(doc, link, fromLink, meta)`
  (every part, `followed: {}`; a signal naming columns `meta` lacks is left out, `signalFits`), `findLinkMatch(link,
  metas, matches)` (first 'same', else first 'name'), `readPendingLink(storage)` / `writePendingLink(storage, hash)`
  (only `#s=` + base64url, ≤ 4 100 characters).
- [worker/protocol.ts](../../lib/fft/worker/protocol.ts) (P1a, D13, architecture.md §4): `PROTOCOL_LIMITS`, `SeriesView`,
  `Request` (`open`, `drop`, `receive`, `analyse`, `fit`, `cancel`, `query`, `bandPower`, U3a's `cursors` and
  `peak`: bins checked as integers 0 … 2^31, `from` needed for N), `PeakData`, `Reply`
  (`progress`, `result`, `fitted`, `cancelled`, `error` with `bad`/`notHeld`/`failed`, `query`, `bandPower`, `cursors`, `peak`,
  `handoff`), `AnalysisResultWire` (the spectrum as `SpectrumWire`: one power array and the noise mask),
  `QueryData`, `BandPowerData`, `checkDataset`, `checkSignal`, `checkRequest(raw)` (types, sizes, ids; X1a: `read`'s fix through data/readFix.ts; a setup through
  `sanitizeSetup`; anything else refused), `refusedIds`. Tests in `core.test.ts`. P1b: `read`/`cancelRead` (a `File` and its companion
  read in the worker; fix fields checked) and `ReadReply` (progress, done with the columns when under 4 MB, failed with
  the `ReadProblem`). U2a-3b: P1b's reduced series (`PlotHint`, the `series` request and reply, `SeriesData`) are
  gone: the page draws every bin through the plotter's pyramid.
- [worker/core.ts](../../lib/fft/worker/core.ts) (P1a): `NOT_HELD`, `STAGE_CACHE_BYTES` (24 MB), `SLICE_MS` (8),
  `FftCore` (`hold(key, ds, compact)`: each dataset once, an evenly spaced time column kept as t0 and dt;
  `analyse(key, panel, signal, setup)` a step generator over `analyzeDatasetSteps` with the record's scoped
  `ByteLru`, the result kept per panel; `fit`; `query` (the exact bin and the peak of its column), `bandPower` (on `binRangePower`), U3a's `cursors` and `peak`), `resultWire(r)` (the power copied and
  transferred with the mask, E33), `Job`, `messageTurn()` (a message-channel yield), `JobQueue` (one job at a time in
  8 ms slices; a newer job of the panel or `cancel(id)` stops a job at its next slice, E34; each job's progress state
  kept with it). Used by the worker and by the page's own core in client.ts. (P1b's `series`, `seriesKey`, `seriesView` and
  `seriesOf` removed in U2a-3b.)
- [worker/client.ts](../../lib/fft/worker/client.ts) (P1a; X2b-1b: the page's own read loads lib/fft/data/open.ts by
  `await import`): `AnalysisProgress`, `PAGE_NS` (6 ms of modelled work),
  `TRANSFER_BYTES` (4 MB), `AnalysisCancelled`, `WorkerLost`, `HandoffReceiver` (`done(p, ds, key)` with the metadata
  only; `lost`), `runAnalysisAsync(ds, signal, setup, onProgress, panel = 'main')` (the page when the cost model says
  under `PAGE_NS` and the page has the data, E35; else the worker, the dataset posted once: moved when large, D13),
  `cancelAnalysis`, `fitToneAsync`, `queryAsync`, `bandPowerAsync`, U3a's `cursorsAsync` and `peakAsync`, `listenInWorker`, `adoptDataset`,
  `dropDataset`, `onWorkerLost` (E37: jobs whose data the page has rerun there, the others end with `WorkerLost`),
  `heldOnlyByWorker`, `terminateFftWorker`. Marks `fft-cancel-asked` / `fft-cancel-done` for B-CANCEL. P1b:
  `readFileAsync(unit, id, watch, fix)` (the file read in the worker; read again on the page when it stops) and
  `ReadFailed` (its `problem`). U5c: the page's own core (core.ts, and through it analyze.ts with every stage) and the
  record tone fit (dsp/coherentRecord.ts) are loaded with `await import` only when the page analyses or fits itself (no
  worker, a short fit, or the worker lost with the data here), so they are not in the first load (B-JS); an analysis
  replaced while the core loads is never started, and `queryAsync` and the others answer from the page core only once
  it holds a result.
- [worker/dspWorker.ts](../../lib/fft/worker/dspWorker.ts) (P1a): the module worker: every message through
  `checkRequest`, `FftCore` and a `JobQueue`, progress every 40 ms, results with their power transferred, plotter sends
  held in the core under negative keys with only their metadata posted (`handoff` `done` with `meta`). P1b: files read
  with lib/fft/data/open.ts and held under the page's key; after the first
  result the fixed windows' shape figures are worked out while idle (one a task).

### Keys, automatic choices and the fingerprint (X2a, [notes-X2a.md](notes-X2a.md))

- [keys.ts](../../lib/fft/keys.ts) (first load from X2b-1a, read by components/Fft/useFftKeys.ts; about 1.0 kB gzip alone, 0.3 of it the table): `RunKeyId`,
  `ListedKeyId`, `KeyId`, `KeyRow` {`id`, `keys`, `at?` 'plot', `repeat?`, `match?` false}, the rows a press runs as
  one string `SPEC` read once by `keyRows()`, `KeyLike`, `keyName` (the plotter's with Mod for Ctrl or Cmd),
  `matchKey`, `KeyTarget`, `KeyContext` {`away` (Theory), `meter`}, `OWN_KEYS` (X2b-1a: also `[data-own-keys]`, an open
  toolbar menu), `typesInto`, rows Alt+C, Shift+Alt+C and Alt+M (X2b-1a: the exact bin under the pointer), `keyMay` (the guard),
  `routeKey`, `isMacPlatform`, `keyText(key, mac)` ("Ctrl+Shift+Z" or "⇧⌘Z"), `keyHint(id, mac?)`. Never imports
  lib/plotter/keys.ts. Tests in keys.test.ts (no key twice, the plotter's meanings with the named exceptions, the
  guard, Mod, words).
- [keySheet.ts](../../lib/fft/keySheet.ts) (lazy: the sheet and the palette): `LISTED` (rows never matched: paste,
  Esc, Space, Mod+K, the focused plot's keys, the mouse), `allRows`, `KeyGroup`, `KEY_GROUPS`, `keyGroup` (by the id's
  prefix), `keyLabel` (`fft.keys.<id>`), `PALETTE_GROUPS`, `NOT_LISTED`, `rowsOf`, `paletteRows`. Words in
  lib/ui/i18n/fftKeys.ts / fftKeysNb.ts, registered by lib/ui/i18nRegister/fftKeys.ts.
- [autoChoices.ts](../../lib/fft/autoChoices.ts) (lazy: chips, Setup marks, palette): `AutoId`, `AutoWords`,
  `AutoChoice` {`id`, `fields`, `value`, `reason`, `keep`, `chip`}, `ASSUMED_FS`, `autoChoices(doc, meta, result)`
  (window, estimator, fs, n, start, fullScale, bits, band, twoTone, channels, f0, czt, signal, most telling first),
  `keepDoc`, `autoDoc`, `keepAction`, `autoAction` (the store's `auto` with labels `fft.undo.what` +
  `fft.auto.keep`/`fft.auto.back`, or `fft.auto.<keep|back>.<id>` when no value changes). Words in
  lib/ui/i18n/fftAuto.ts / fftAutoNb.ts, registered by lib/ui/i18nRegister/fftAuto.ts. Tests in autoChoices.test.ts.
- [autoText.ts](../../lib/fft/autoText.ts) (X2d-1, lazy with autoChoices.ts): `autoParams`/`autoText(words, t)` (hertz by
  `fmtSi`, β as `windowShortName` writes it, dB at one decimal, counts by `fmtNumber`), `AUTO_FIELDS` (each choice's
  fields), `backChoices(doc)` (the choices whose Back to Auto would change something: the palette's rows),
  `SETUP_HOME` (a chip's section and field for Show in Setup). Tests in autoText.test.ts.
- [data/fingerprint.ts](../../lib/fft/data/fingerprint.ts) (worker only): `FP_SAMPLES` (1 024), `FP_COLUMNS` (16),
  `fingerprint(columns, rows)` (two FNV-1a 32 lanes over rows, column count and evenly spaced samples, base36, ≤ 14
  characters). Set with `bytes` on the read result by worker/dspWorker.ts (`ParsedDataset.bytes?`/`fp?`). Tests in
  fingerprint.test.ts (stable, a changed sample, 10 M samples ≤ 5 ms).
