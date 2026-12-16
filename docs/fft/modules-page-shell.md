# FFT tool: module map, the page: the tool, the shell and Data & Setup

Part of the page's module map ([modules-page.md](modules-page.md), the index; split out in U5b-2). The phone layout is in [modules-page-phone.md](modules-page-phone.md).

## components/Fft/ — the page (React)

- [FftTool.tsx](../../components/Fft/FftTool.tsx) (10.2, U1b; U1c-1 renders FftShell; U1c-2c split it, P48; X2b-1b:
  key 6's `strip.meter` action, lib/fft/strip.ts `toggleMeter`, and the meter toggle's `meterKeys` for HeadlineStrip): the store's
  page as a thin composition: `FftWorkspaceId`, `FftToolProps`, default `FftTool`. One store (`createFftStore`; X1b-1a:
  no dataset at the start); X2b-1a: `useFftKeys(store)`, the page's one key router; X2b-2: `usePageCommands` with
  lazy.tsx `fftCommands()?.fftCommandGroup({...})` (null until the builder has loaded, `preloadFftCommands` when idle); reads only the datasets (through `useFftData`) and the signal's kind; starts the plot's scene chunk at idle (U2a-3a, `preloadSceneWhenIdle`); holds the result and
  `analysing` (set by `AnalysisRunner`), the plot's column count for the worker, and passes the hooks' parts to the
  shell: the notes (`fft-session-note`, `fft-link-note`, `fft-not-kept`, `fft-storage-full`, the worker-lost notice),
  the overlays (`CoherentOverlay`, the wait bar), the regions (SetupPanel, PlotSlot or `fft-first`, ResultsAndChecks)
  and the Theory tab (U7, D40: `useTheoryTab(store)` from theoryTab.tsx; `theory` {at, nonce} or null, `openTheory` as
  each metric's "i", the lazy TheoryView as the shell's `theory`, `onTab` for the tabs; the Examples page went, the
  examples are the Datasets section's; FftToolProps is `references` only; U7: the worker-lost notice is the lazy
  LostNotice) (U1c-3a: Compare is no workspace; it reads `plot.compare` and whether the Compare
  dock tab is seen, `useCompareResults` while either holds, passes its overlays to PlotSlot and its rows to CompareSlot,
  and keeps the shell's `hosts.dock` so an old session or link in Compare opens that tab). The shell `fft-shell` carries `data-active`, `data-n`, `data-df`,
  `data-ms`, `data-estimator`, `data-window`, `data-analysing`, `data-kind`, `data-cm`, `data-received`, `data-sends`
  (the plotter's sendfft and realfiles areas read them). Hooks are called in the order the effects ran before the split.
  X1b-1a (ux.md §6): with no dataset once `ready` (a first visit, a session with nothing left, the worker lost every
  file) or after the title bar's Start button (`asked`), the stage shows the lazy `StartScreen` over the work, which
  stays laid out in a `display: contents` box made `inert`; `data-start` `1` while it shows; Continue, Escape or any
  open (the active dataset changes, or an example's press resolves) ends `asked`; its Paste data shows Data & Setup,
  opens the Datasets section and sends `PASTE_OPEN`. At mount the start screen's chunk is fetched when localStorage
  holds no session (`hasSession`). `fft-first` ("Analysing…") shows only while a listed dataset waits for its result.
  X1b-1b: the start screen's `recent` prop (`kv`, `keep` = `referencedDatasetIds`, `onOpen` = useFftOpen
  `onOpenRecent`); a file's first result gives its recent entry a thumbnail (`useKeptFiles().thumb`).
  X1b-2 ([notes-X1b-2.md](notes-X1b-2.md)): `useOpenAnywhere(dropRef, pickRef, { onFiles: onStartFiles, onText:
  onPasteText })`; in `overlays` the drop overlay `fft-drop-all` (`styles.dropAll`, `hidden`, `aria-hidden`, words
  `fft.shell.dropAll`) and the page's hidden file input `fft-open-file` (`OPEN_ACCEPT`, Ctrl+O clicks it); the start
  screen's `onText` is `onPasteText`.
  X1c ([notes-X1c.md](notes-X1c.md)): after the start screen in the stage, the lazy `ReadErrorCard` while
  `open.readProblems` is not empty (`onDismiss` = `open.dismissProblems`): over the start screen or the plot, whichever
  way the file came; Data & Setup no longer shows read errors (one home).
- [useFftData.ts](../../components/Fft/useFftData.ts) (4.2, U1c-2c): `useFftData(store)` (X1b-1a: empty at the start): the samples by id
  (`dataRef`; the store holds metadata only) kept while `referencedDatasetIds` holds them (else `dropDataset`), `keep`,
  `bump`, `listNow`, the listed `datasets`, `activeDs`, `compareIds`; reads only the datasets slice.
  `useWorkerLost(store, listNow)`: the worker-lost notice (`lost`) and the `load` without the lost files (E37, P1b;
  X1b-1a: with none left the start screen shows, no example is opened).
- [useFftSession.ts](../../components/Fft/useFftSession.ts) (6.7, U1c-2c; U1c-3a: `onOpenCompare` for a restored session's or a link's `openCompare`; U1c-3b: `onOpenTheory` for `openTheory`, the workspace sync gone): `useFftSession(deps)`: on mount
  `restoreSession` (session note), the `#s=` link and the `?fs=&f0=&n=` bridge (one entry, then off the
  address: P51), `startAutosave` with `flush` on `pagehide` (X1b-1a: the examples' generators fetched only when the
  session or the link names an example, `loadPresetGen`; a link that opens one on an empty page is a `load`, no undo
  entry; X1b-1b: `restoreSession(storage, kv, reread)` with session.ts `rereadKept`, so a file only the worker held
  is read again from its kept copy with its wait); gives `ready`, `restored` (the promise files and sends wait
  for), `saved` (the status line's signal) and the two notes. X2c-1 ([notes-X2c-1.md](notes-X2c-1.md)): a link naming
  a file is pending (`pendingRef`, `pendingLink` state for X2c-2, `ys.fft.link.v1`): setup and plot at once, or the
  session's matching dataset selected and every part applied; `linkOpen(a, list)` (called by useFftOpen before an
  open: the file the link names ('same') opens with every part as one entry `fft.undo.linkOpen`; 'name' sets the
  differs note and `linkOffer`), `linkAnyway()` (`fft.undo.linkAnyway`), X2c-2's `forgetLink()` (the start card's ×: `hold(null)` and the note cleared), `linkFix(file)` (the link's read options for
  its file). The page-held files get their fingerprint by `await import` of data/fingerprint.ts only then.
- [useSavedSetups.ts](../../components/Fft/useSavedSetups.ts) (5.8, U1c-2c, E1e): `useSavedSetups(store, t, fixOf)`: the saved
  setups (`fft:presets`, read after mount), Copy settings link (copied only, P51; X2c-1: with the active file's
  `ReadFix` from session.ts `useKeptFiles().fixOf`), save, load (`apply`,
  `fft.undo.preset`, the E38 note) and delete. E1e (P4): it publishes them as `SetupActions` while mounted;
  `useSetupActions()` (useSyncExternalStore) is how the Setup panel's head reads them.
- [useFftOpen.ts](../../components/Fft/useFftOpen.ts) (7.7, U1c-2c; X2b-1b: lib/fft/data/open.ts through session.ts
  `loadOpen`, fetched when the page is idle and on the first file or paste, `fft.data.readerFailed` when it cannot be
  fetched): `useFftOpen(deps)` (X2c-1: `linkOpen` and `linkFix` from useFftSession; `openDatasets` is async, a file the pending link names is read with its `fix`): `parseError`, `readProblems`
  (A3, P23; X1c: `ReadProblemView` is `ReadProblem` with `fix(id)`, `source` (the File), `readRaw(raw)` when `raw` (a read
  with `{...fix, raw}`, kept with the recent file) and `pairWith(picked)` for `pair` (`pairFiles([source, picked])`),
  each through `readUnits`; `dismissProblems`), files through the readers in the worker with their wait and Cancel (session.ts `readWaited`), pasted text
  (`readPasted`, kept as a text file), X1b-1b `onOpenRecent` (a recent file's Files and fix through the same read, a
  pasted one as pasted text under its name; `remember` gets each file as a `KeptSource`), the built-in examples and
  choosing a dataset; each one undo entry (`openDataset`, `selectDataset`; X1b-1a: on an empty page the open is the
  page's start with nothing to undo, `dispatchOpen`; `onLoadPreset` is async, the generator fetched on first use, a
  failed fetch said by `fft.data.exampleFailed`); an opened dataset is a shown Compare row
  (U1c-3a: `onAddPresetToCompare` and Compare's "+ preset" chips are gone, P3).
- [useFftReceive.ts](../../components/Fft/useFftReceive.ts) (7.2, U1c-2c): `useFftReceive(deps)`: the plotter's sends
  (the stored send under `?handoff=`, then the channel; in the worker, or on the page without one or once it stopped),
  the receive wait, the byte budget's `drop` in the same entry (`dispatchOpen`); gives `received` (the status line's note) and `sends`.
- [useFftAnalysis.tsx](../../components/Fft/useFftAnalysis.tsx) (7.5, U1c-2c): `AnalysisRunner` (memo, draws nothing):
  the one reader of the setup and signal that starts the worker's jobs (`runAnalysisAsync` on panel `main`; U2a-3b: no
  plot hint, the page draws every bin; the analysis wait, newest request wins), so a setting renders it rather than the page;
  `useCompareResults(want, datasets, compareIds, activeId, result)` (U1c-3a): while `want` (the overlays on or the
  Compare dock tab seen) every listed dataset but the analysed one is analysed with its own defaults on its panel
  `compare:<id>` with its wait (`fftWaits`, the status line and the wait bar); gives `rows` (`CompareRow`: dataset,
  result or null, active, shown, colour index) and `overlays` (`CompareOverlays`: the shown others' results, panels and (U2b-2) dataset ids,
  the same object while they do not change; `NO_OVERLAYS` otherwise).
- [useCoherent.tsx](../../components/Fft/useCoherent.tsx) (3.5, U1c-2c): `useCoherent(store, result, activeDs)`: Snap
  (`onSnap(what)`: snapN, one `fft.undo.what` entry, true when N changed; U4c-1), Coherent setup as a gesture (`begin` on open, Done `commit` worded with N's change, Cancel `cancel`), the router's
  `edit.undo` and `edit.redo` actions (X2b-1a, ./useFftKeys.ts; false while it is open) and
  `useSliderGestures` (blocked while it is open; `onPointerDownCapture` for the shell); `CoherentOverlay`: the lazy
  CoherentSetup with the setup and signal read from the store.
- [FftShell.tsx](../../components/Fft/FftShell.tsx) (11.5, U1c-1, design.md §3; U5a: the phone, see modules-page-phone.md): the studio shell on the plotter's
  `useShellLayout(panels, FFT_SHELL)`: `fft-shell` (the analysis `data-*` FftTool passes as `data`, plus `data-mode`
  wide/medium/narrow/phone, `data-left-open`, `data-right-open`, `data-dock-open`), FftTitleBar, the
  notes row, the toolbar row `fft-toolbar-row` (`fft-toggle-left`, the plot's part (PlotToolbar) and the Export button (E1d-1)
  through portals, X2b-2's `.endGroup` (gap 1 px, the plotter's end group) with `UndoRedo` and the Keyboard shortcuts
  button `fft-open-shortcuts` (`.helpBtn`, `aria-keyshortcuts` and tooltip from `keyAttrs('help.shortcuts')`; on a phone
  PhoneTopBar's `help`, last in More), `fft-toggle-right`; one row of 40 px from 1280 px, U1c-2b; X2b-2: the sheet's
  state, `?` registered here (`help.shortcuts`) and lazy.tsx `KeySheet` while open), `<main id=main-content>` with
  `fft-left-pane`, `fft-splitter-left`, `fft-stage`, `fft-splitter-right`, `fft-right-pane` (`fft-results-pane` holding
  Results), `fft-splitter-dock` and `fft-dock` (`data-tab`; U1c-2b: the tab strip `DockTabStrip` and the chosen tab's
  panel `fft-dock-panel`, `role=tabpanel`, which the panels fill through portals; closed it takes no row), the status
  line `fft-status-line` (`fft-status-hint` holding the readout, `fft-status-wait`, `fft-received`,
  `fft-status-summary`, `fft-save-state` with `data-state` pending/saved/failed, while the dock is closed its tabs
  `fft-status-tab-<id>`, `fft-toggle-dock`). U1c-3b (D22): no workspaces and no `page`. U7 (D40): the shell is a grid
  of one column and six rows (title bar, notes, toolbar row, body, status line, phone bar); `theory` (TheoryView or
  null) spans rows 2 to the end (4 to the end on a phone) over the analyzer, whose parts are wrapped in
  `fft-ws-panel-analyzer` (`role=tabpanel`, `display: contents`, no name since U7c: BL319, axe's `region` counts a named
  element as content outside a landmark) and, while Theory shows, get `inert` and `data-away`
  (`visibility: hidden`; on a phone not the notes and the top bar, whose PhoneTopBar hides all but the tabs);
  `data-theory` on `fft-shell`; `WorkspaceTabs` go to the title bar (`tabs`) or on a phone to PhoneTopBar; `onTab`.
  The phone's PhoneTopBar, PhoneNav and SheetHead come from lazy.tsx, `useFftSheets` from fftSheets.ts. Exports `ShellHosts` (the toolbar, readout and exports places and `dock: DockHost`, one object while nothing in
  it changes so the memoised plot does not re-render), `Signal`, `createSignal`, `FftShellProps`, default `FftShell`;
  `regions(hosts)` gives the left, stage and right content once the places exist.
- [dock.tsx](../../components/Fft/dock.tsx) (4.9, U1c-2b, after the plotter's dockTabs.tsx; U1c-3a adds the Compare tab, U3b the Cursors tab, U3c the Markers tab): `DockHost` (`el`, `tab`,
  `shown`: open or stacked on a phone, `show(tab)`: choose and open), `DOCK_TABS` (harmonics, spurs, window, compare with
  their icons), `useDockTab()` (`ys.fft.dock.v1` read in a layout effect before the first paint, written on each choice),
  `DockTabStrip` (`role=tablist`, tabs `fft-dock-tab-<id>`, arrows, Home and End), `StatusDockTabs` (the closed dock's
  buttons `fft-status-tab-<id>`, each opening the dock at its tab).
- [ToolbarMenu.tsx](../../components/Fft/ToolbarMenu.tsx) (2.3, U1c-2b): a toolbar button with a panel under it (a
  disclosure, so its items stay buttons and checkboxes): `aria-expanded`, the panel `<testId>-panel`, closes on Escape
  (focus back on the button), a press outside, and with `closeOnPick` after an item's button; `alignEnd`. X2b-1b:
  `keyId` (until E1d-1 the Export menu's `file.export`, Mod+E; now no menu uses it) opens it with the focus on its first item, its keys in the button's
  tooltip and `aria-keyshortcuts`. X2b-1a: its
  wrap is `data-own-keys` while open, so the page's plain keys leave it alone (lib/fft/keys.ts `OWN_KEYS`).
- [FftNote.tsx](../../components/Fft/FftNote.tsx) (1.6, R1a, after the serial monitor's SerialNote): the status note
  `fft-status-note`, an `aside` named "About this tool": "New." and one line (`fft.note.lead`, `.now`, lib/ui/i18n/fftNote.ts
  on the first load; ellipsised, its whole text as the title) and "What is checked" (`fft-status-note-more`,
  `aria-expanded`, `data-own-keys` while open). FftTitleBar renders it first in `.titleRight`, so the server renders it
  and it shows before the script. From 1360 px it fills what the right group leaves (`contain: inline-size`, the tabs
  stay centred; D39 unchanged); below 1360 px it lies under the bar across its width, in the top of FftShell's
  `.noteRow`, which keeps `--fft-note-row` (25 px, 41 px on a phone; set on `.shell`) free. styles/FftNote.module.css.
- [FftNoteMore.tsx](../../components/Fft/FftNoteMore.tsx) (1.6, R1a; lazy.tsx `NoteMore`, a chunk loaded at the first
  press, "Loading…" after 150 ms): the popover `fft-status-note-detail` (role group, named "What is checked") in the
  toolbar menus' look (FftPanels `menuPanel`, `menuEnd`; styles/FftNotePop.module.css): `fft.note.checked` and
  `fft.note.limits` (lib/ui/i18n/fftNoteMore.ts and fftNoteMoreNb.ts, both registered by
  lib/ui/i18nRegister/fftNoteMore.ts in the chunk). Escape (focus back on the toggle) and a press outside the note close
  it. Checks: area `statusnote`, `onehome` (place "Status note"), `a11y` (state `status-note`, the keys), `layout`,
  `phone`, `start`.
- R1a (B-JS): [CursorReadout.tsx](../../components/Fft/CursorReadout.tsx) is a chunk of its own (lazy.tsx
  `CursorReadout`, `preloadCursorReadout` at FftTool's mount, drawn with the first result) with its words
  (lib/ui/i18nRegister/fftCursors.ts; `fft.cursor.canvas`, the plot's text alternative, moved to fftPlot.ts).
- [FftTitleBar.tsx](../../components/Fft/FftTitleBar.tsx) (4.9, U1c-1; U7, D40: the Theory button went for the tabs): `fft-title-bar`, as the plotter's: skip link
  (to the Theory's text while it shows), `.titleLeft` (home link, `h1`, the dataset name), `tabs` (the Analyzer · Theory
  WorkspaceTabs, centred: the left and right groups share the room beside them equally; none on a phone), `.titleRight`
  (theme, EN/NB, command palette, settings). X1b-1a: the Start button `fft-start-button` (`fft.shell.start`, its
  title `fft.shell.startTitle`) after the dataset's name, `onStart` from FftShell.
- [theoryTab.tsx](../../components/Fft/theoryTab.tsx) (U7, D40; first load): `useTheoryTab(store)` → `{ theory, open(at,
  opener?), close, onOpenTheory, onTab }`: the address (`#theory`, `#fft-theory-m-<id>`, replaceState) and the store's
  `ui.workspace` follow the tab (a store subscription puts it right after a restored session's load), `setKeysAway`,
  the focus back to the opener or `fft-ws-tab-analyzer` before paint, Escape (not inside a dialog, menu or list), the
  hash read on load and on `hashchange`; a session's or old link's `onOpenTheory` only before anything was chosen.
  `WorkspaceTabs` (`fft-ws-tabs`, the site's PillTabs unchanged, `size="sm"`, `idPrefix="fft-ws"`: tabs
  `fft-ws-tab-analyzer|theory`, panels `fft-ws-panel-<id>`), `theoryPartId(id)`, `theoryAt(hash)`, `Workspace`, `TheoryAt`.
- [fftSheets.ts](../../components/Fft/fftSheets.ts) (U7: out of FftPhone.tsx, first load): `useFftSheets`, `FftSheets`,
  `SheetId`, `NAV`, `KEEP` (now with `fft-ws-tabs`), `paneOf`; its Escape is off while Theory shows.
- [FftNotes.tsx](../../components/Fft/FftNotes.tsx) (3.5, U1c-1): `ReceivedNote`, `receivedText`, `ReceivedStatus`
  (`fft-received` on the status line, P24), out of FftTool.
- [LostNotice.tsx](../../components/Fft/LostNotice.tsx) (U7: out of FftNotes.tsx, lazy): default `LostNotice`
  (`fft-worker-lost`, `fft-open-again`), the notice when the worker stopped with files only it held (P1b).
- [portal.ts](../../components/Fft/portal.ts) (0.5, U1c-1): `into(host, node)`: a part into its place in the shell
  through a portal, or where it is.
- [fftStore.tsx](../../components/Fft/fftStore.tsx) (7.6, U1b): `FftStoreContext`, `useStore`, `useFft(selector)`,
  `useFftDispatch`, `usePanel(id)` (a `<details>` open in `ui.panels`), `undoText(label, t)` (keys and field names
  worded, windows by catalogue name), U7: `keysOff(el)` and `setKeysAway`: the page keys (the router's, ./useFftKeys.ts,
  and the meter's and sheets' Escape) are off while Theory shows, and with `el` in a field (lib/fft/keys.ts `typesInto`;
  X2b-1a moved `useUndoKeys` into the router and removed `isTextEntry`), `useSliderGestures` (a range's drag is one gesture), `UndoRedo` (`fft-undo`, `fft-redo`).
- [useOpenAnywhere.ts](../../components/Fft/useOpenAnywhere.ts) (4.3, X1b-2, ux.md §6): window `dragover`/`dragleave`/`drop`
  (files only; a drop zone that took the event, `defaultPrevented` or stopped, is left alone, so nothing opens twice;
  the overlay element's `hidden` is set directly, no React render, and goes 1 s after the last dragover), `paste`
  (files, or text of three lines or more with a digit, the plotter's rule; not in a field, menu or dialog, nor while
  `keysOff()`), and Ctrl+O or Cmd+O (X2b-1a: the router's `file.open` action, ./useFftKeys.ts, which always
  `preventDefault`s it; clicks the page's input unless the target is a field, menu or dialog or the keys are away).
- [slots.tsx](../../components/Fft/slots.tsx) (4.0, U1b, P48): `PlotSlot` (memo; PlotStage with the plot choices from
  the store and the shell's `hosts`, the dock among them; Undo/Redo moved to the shell's toolbar row in U1c-1; U1c-2b:
  Coherent setup is opened from Results' f₀ row; U1c-3a: `overlays` passed on while `plot.compare` is on),
  `CompareSlot` (U1c-3a: says whether the dock's Compare tab is seen and portals the lazy CompareDock into it), `Note`.
- [start/StartScreen.tsx](../../components/Fft/start/StartScreen.tsx) (7.2, X1b-1a, ux.md §6, [notes-X1b-1a.md](notes-X1b-1a.md);
  lazy): `fft-start` (`data-over` over the work) in the stage: `h2` (focused over the work, where Escape is Continue),
  Continue `fft-start-continue` (only over the work, with the work's name), the drop zone `fft-start-drop` (drop on it,
  `data-dragging`) with Open `fft-start-open` (its own hidden input `fft-start-file`, `OPEN_ACCEPT`) and Paste data
  `fft-start-paste`, X1b-1b's recent files (./RecentFiles when the prop `recent` is given), the example cards `fft-start-example-<id>`
  in `fft-start-examples` (`thumbPath(exampleThumb(id))` drawn as a line over its fill, `fft.preset.<id>` and `.tip`),
  `fft-start-formats` (the accept list in one line), `fft-start-privacy`. Props `session`, `onContinue`, `onFiles`,
  `onPaste`, `onText` (X1b-2: Paste data reads the clipboard with `readText` first; data of two lines or more with a
  digit opens through it, else, denied or missing, `onPaste`'s text box), `onExample`, `recent`, X2c-2's `link` (useFftSession's `pendingLink`: ./LinkCard above the drop zone) and `onForgetLink` (the focus then on `fft-start-open`). Words lib/ui/i18n/fftStart.ts (registered by i18nRegister/fftStart.ts with the
  chunk; NB in the tool's loader), styles styles/FftStart.module.css (no first-load CSS module).
- [start/RecentFiles.tsx](../../components/Fft/start/RecentFiles.tsx) (6.7, X1b-1b, [notes-X1b-1b.md](notes-X1b-1b.md);
  in the start chunk with lib/fft/state/recent.ts): `StartRecent` (`kv`, `keep`, `onOpen`); `fft-start-recent`
  (`data-count` once read) with `h3`, Clear all `fft-start-recent-clear` (`clearRecent`), a bad record's line
  `fft-start-recent-problem` (`fft.start.recentGone`/`recentBad`, the entry forgotten), `fft-start-recent-none`
  (`data-storage` `0` without IndexedDB), and the items newest first: open `fft-start-recent-<n>` (n from 0; thumbnail
  `thumbPath(entry.thumb)`, name, `fmtBytes`, rows or rows and channels, when) through `loadRecentFile` → `onOpen`, Remove
  `fft-start-recent-remove-<n>` (`forgetRecent`). The plotter's list look (40 px targets).
- [start/LinkCard.tsx](../../components/Fft/start/LinkCard.tsx) (5.3, X2c-2, [notes-X2c-2.md](notes-X2c-2.md); in the start
  chunk): `StartLink` (`name`, `rows`, `bytes`, `src`), `recentMatch(link, entries)` (name equal, `size` = `bytes` when
  given; none for `src`); `fft-start-link` (`data-hit`, `data-src`, accent card, `h3`) with `fft-start-link-text`
  (`fft.start.link.file` with the name in bold, `fft.start.rows` and `fmtBytes`; `fft.start.link.src` for pasted or sent
  data), `fft-start-link-recent` (when a kept file matches: `loadRecentFile` → `StartRecent.onOpen`, so `linkOpen`
  applies the link with the open), `fft-start-link-open` (the screen's file input), `fft-start-link-forget` (×),
  `fft-start-link-problem` (a record that cannot be read).
- [start/ReadErrorCard.tsx](../../components/Fft/start/ReadErrorCard.tsx) (6.9, X1c, P23, [notes-X1c.md](notes-X1c.md);
  lazy, its own chunk): the plotter's error card (styles/PlotterLoad.module.css `.dock`, `.card.error`) `fft-read-card`
  over the stage: `h2` title (`fft.start.errTitle`/`errTitleN`, focused when the card comes), × `fft-read-close`; per
  problem `fft-read-error` (`data-key`, `data-line`, `data-column`) with `fft-read-message` (`fft.data.err.<key>`; a cap's
  reason `fft.start.limit.<why>` in the page's language), `fft-read-excerpt` ("Found"), the plotter's `RawSamplesForm`
  when `raw` (`plotter-raw-*`), "Choose <need>…" `fft-read-pick` with its input `fft-read-pick-input` for `pair` and the
  fixes as `button[data-fix]`; a pressed action disables them until the read ends. × and Escape (a window capture
  listener, so the start screen's Escape is not also used) close it and give the focus back to what had it when the card
  came. Words lib/ui/i18n/fftStart.ts (i18nRegister/fftStart.ts with the chunk).
- [session.ts](../../components/Fft/session.ts) (13.4, U1b): X2b-1b: `loadOpen()` (lib/fft/data/open.ts by `await
  import`, off the first load); `presetMeta`, `loadPresetGen` (X1b-1a: the examples'
  generators, `lib/fft/data/presetGen.ts`, by `await import`), `dispatchOpen` (X1b-1a: an open on an empty page is a
  `load`, no undo entry), `restoredDoc` (kept files and examples, made by the `gen` given, into the samples map; none
  left → no dataset, the start screen), `restoredNote`, `linkDoc` (a link's example opened with its `gen`, chosen
  fields owned, the data said), `clearAddress`, `pageHolds`; X1b-1b: `loadRecentModule` (recent.ts by `await
  import`), `readWaited` (a read in the worker with its wait and Cancel), `rereadKept(kv, meta)` (a session dataset
  read again from `files` under its id, a pasted one as text; null when none or bad), `KeptSource`, `useKeptFiles`
  (`remember(list, sources)`: `saveDataset` at once when the page holds the samples, `rememberFile` for every file with
  its companion, fix, channels and fs, one write after another; `fft-not-kept` → `notKept` once per file,
  `fft-storage-full` → `storageFull`; `thumb(id, result)` sets a remembered file's thumbnail after its first result,
  recentThumb.ts fetched then).
- [setup/](../../components/Fft/setup/) (U1c-2a, design.md §3; P48, P49, P50): Data & Setup as one column of
  collapsible sections, each reading and changing the store itself (`useFft`, `useStore`), no file over 8.1 kB.
  `SetupPanel.tsx` (6.8): `fft-setup`; E1e (P4): its head `SetupHead` (`fft-setup-head`, shown with a result; FftSetup
  `.setupHead`): Copy settings link `fft-copy-link` ("Link copied", or what the link left out), the setup's name
  `fft-setup-name` with Save setup `fft-save-setup`, and the saved setups `fft-saved-setups` (load, ×), from
  useSavedSetups.ts `useSetupActions` (they were in the Results card); on a phone the Setup sheet's first row; then the notes for the whole setup (`fft-preset-note`, the resampled grid), the seven
  sections in order (the `/simsetup/main` link is in the coherence home since U4c-1); `SetupPanelProps` (only what the page has: the samples, the analysis,
  the readers' messages, open/paste/preset/select, Snap, Coherent setup, the preset note), `ReadProblemView`.
  `Section.tsx` (5.4): `SetupSection` (`fft-setup-section-<id>` with `data-collapsed`, header button
  `fft-setup-toggle-<id>` with `aria-expanded`; collapsed bodies are not rendered; the collapsed list is read once
  from `ys.fft.setup.v1` through `lib/fft/setupView.ts` with `useSyncExternalStore`, open while pre-rendered; a view
  setting, never an undo entry), `Row` (label left, control right on the section's subgrid, `data-setup-row`, a unit
  after the control), `CheckRow` (a setting in words with its checkbox inline, P6), `Hint`, `useSetupPatch` (`patch`,
  `patchConv`, `patchWin`: `setup` actions with only the given fields, D18). `NumField.tsx` (6.6): the setup's number
  field (D19: a draft committed on Enter, Tab, blur or − + and the arrow keys; `parseSiNumber`; a bad value's message
  with its limit, the last good value kept; E39's notes; `after` for what goes under it), `plain`, `shown`, `by1`,
  `byPow2`; the plotter's `SiNumberInput` is not used (it scrubs, prints SI prefixes and clamps without saying so).
  `DatasetsSection.tsx` (8.6): drop zone and file input `fft-file-input` (`OPEN_ACCEPT`, formats line), Paste data
  (X1b-1a: the window event `PASTE_OPEN` opens and focuses its text box, the start screen's Paste data),
  (X1c: a failed read is shown by start/ReadErrorCard.tsx in the stage, no longer here), the starter waveforms (`aria-pressed`, `fft-example-<id>`, the description as the tooltip; U1c-3b: the examples' one
  home, P3), the open datasets (choose, remove through the store, the one place to remove one since U4b-2, D36, P60; the last stays; U1c-3a: the
  Compare box moved to the Compare dock tab's rows) and the active one's read notes (`fft-read-note`). `SignalSection.tsx` (5.1): signal mode,
  time column, channels A/B or unit (`PlSelect` with test ids `fft-sig-mode`, `fft-time-col`, `fft-col-a`,
  `fft-col-b`, `fft-unit`), gain (not 0) and offset as `NumField`s, input gain, full scale, bits, interleave M.
  `RecordSection.tsx` (4.8): fs (Hz) with its chip `fft-chip-fs` and Auto mark, N with `fft-chip-n`, its Auto mark and the coherence home
  `CoherenceBox.tsx` under it (U4c-1, D37, P2: `fft-coherence`, state `fft-coherence-state`, `fft-snap`, `fft-open-coherent`, `fft-simsetup-link`, the note `fft-coherence-note`), Start, the resampling method (`fft-rs-method`) when the
  grid needs it; Δf in the header. `EstimatorSection.tsx` (3.8): `fft-est` with its Auto mark, Welch segments and overlap (`fft-w-ov`),
  CZT from/to. `WindowSection.tsx` (4.1): `fft-window` ("Auto (<chosen window>)", X1b-1a: plain "Auto" before a result, and the catalogue) and the
  parameter's slider (`fft-kaiser-beta`, `fft-cheb-db`, `fft-gauss-sigma`, `fft-tukey-alpha`; a drag is one entry
  through the shell's `useSliderGestures`); X2d-2: the window's Auto mark, and the lazy `AutoMark` (next/dynamic,
  nothing while it loads) the Estimator and Record sections import from here. `AutoMark.tsx` (5.3, X2d-2,
  [notes-X2d-2.md](notes-X2d-2.md), a chunk of its own with lib/fft/autoChoices.ts, autoText.ts and the words): a line
  under the field (styles/FftAuto.module.css `.markLine`, right-aligned as the D18 chips) with `fft-auto-mark-<id>`
  (`data-state` auto or own; "Auto" / "Own"; autoText.ts `markState`) for window, estimator, fs and N; a press opens
  `fft-auto-mark-menu` (`data-id`; the plotter's ClockChip menu look, under the mark): the head ("Window: Kaiser β 18.3,
  picked by Auto" or "Window: your own choice"), `fft-auto-reason` (for an owned field "Auto would pick … ."),
  `fft-auto-keep` (keepAction) and `fft-auto-back` (autoAction, only while it changes something), each one undo entry
  in the chips' words, the focus kept on the mark; role dialog instead of menu while the window waits for its analysis
  (nothing to keep). The menus' keys are lib/fft/autoText.ts `menuKey` (↑ ↓ Home End, Tab, Escape back to the opener)
  and `menuItems`, shared with AutoChips (kept in autoText.ts so neither chunk copies the other's component).
  `BandSection.tsx` (2.3): band from f1 / to f2, two-tone IMD.
  `ConventionsSection.tsx` (2.4): "Harmonics counted" with "H2 to H10 (MATLAB uses 6)", the four switches as sentences
  ("SNR leaves out H2–H10 (IEEE 1241); off, they count as noise"), reference impedance (Ω), power for FoM (W). Number
  fields keep their ids (`fft-fs`, `fft-n`, `fft-start`, `fft-w-seg`, `fft-band-lo`, …), so `#id` selectors still work;
  lists are `PlSelect` buttons with `data-value`, chosen in the harness with `pick` (ui-lib.mjs).
