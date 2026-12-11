# X2 research: the key table, the palette, the shortcut sheet, the settings link, automatic choices as chips

Research for the coordinator's briefs of the X2 code steps (milestones-2.md "X2"; ux.md §1, §3, §8; findings P27, P28,
P43; decisions D17, D18, R7). Written 2026-12-10 on `fft` at b018aa7d. **V** = read in the code (file:line), **G** = a
guess or a proposal. Line numbers are from b018aa7d; grep the named anchors once a step has moved them.

## 0. In short

- **Keys today** are seven separate `keydown` listeners with three different guards (V, §1). Ctrl+K is the site's
  palette (`lib/ui/commandPalette.tsx`), and the FFT adds **no commands** to it. The plotter has the model to copy:
  one table in `lib/plotter/keys.ts`, one window handler in `components/Plotter/usePlotKeys.ts` with an action registry,
  the palette group in `usePlotterCommands.ts`, and a lazy `ShortcutsModal.tsx` (V). The INL tool has a key sheet
  (`components/Inl/KeyMap.tsx`, `?`) but no palette commands (V, inl-dnl-2).
- **The link** already carries the setup diff, signal (columns, gain, offset, unit), every plot choice (the tab
  included), the shown tab's limits, the markers and cursors, and the data's name and rows (U1a, V §3). P27 still fails
  because the data comes **after** the link. Opening the named file runs `activate` (lib/fft/state/store.ts:137-148),
  which resets the signal to the file's defaults and Start to 0, and gives fs and N back to the file with a chip. Also,
  the link is applied to whatever dataset the restored session has active, even when that is another file (V).
- **Automatic choices**: the Auto window, Welch for records over 65 536 samples, fs from the file (or 1 MHz assumed),
  N = rows, the unit, full scale, bits, two-tone, channels, band, f₀ and the CZT span all come from the data. Only fs
  and N have chips today, and only when the visitor's own value differs (V, §4). "Remembered once chosen" already exists:
  it is D18's `owned` list. A chip is therefore "this field is not owned, and here is what the data gave", with **Keep**
  (owned) and **Auto** (no longer owned) (G).
- **B-JS** 250.7 of 251.5 kB. Only the key router and a table of ids and keys go on the first load (about +0.5 to
  +0.7 kB gzip, partly paid back by removing four handlers). The sheet, the palette's builder and its words, the chips,
  and the link's matching code are lazy (G, §5).
- **Split** (§7): X2a engine; X2b-1 the key router; X2b-2 the sheet and the palette; X2c the link that reproduces;
  X2d the chips.

## 1. Keys today (Q1)

### 1.1 Every keydown handler in components/Fft and lib/fft (V)

| File:line | Keys | Guard |
|---|---|---|
| components/Fft/usePlotKeys.ts:33-52 (document) | Space held over the plot; R Fit; B / Shift+B back/forward; T / Shift+T tone/band; V H Z A tools | no Ctrl/Meta/Alt, `keysOff(target)`, `ready()`, `!repeat` |
| components/Fft/fftStore.tsx:128-142 `useUndoKeys` (document) | Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y | `keysOff(target)`, `blocked` (a modal gesture) |
| components/Fft/usePlotCursors.ts:196-230 (document) | ←/→ (Shift ×10) only when the canvas has the focus; C / Shift+C; P; N / Shift+N; Delete (clears the active cursor unless a marker is selected) | no Ctrl/Meta, `keysOff`, `s.on`/scene |
| components/Fft/usePlotMarkers.ts:87-96 (document) | Delete (selected marker); M (pin) | no Ctrl/Meta, `keysOff`, no Shift for M |
| components/Fft/notes/NotesLayer.tsx:212-232 (document, **capture**) | Escape ends a drag; Delete (selected note), Enter/F2 (edit, canvas focused); Escape: Arrow/Text tool → Pointer, or deselect | own `typing(target)`, `editRef`, `canvas.closest('[inert]')`; `stopImmediatePropagation` so cursors and markers do not also see Delete |
| components/Fft/useOpenAnywhere.ts:68-73 (window) | Ctrl+O (always `preventDefault`, then the hidden input unless `theirs`) | `theirs` = `keysOff` or inside dialog/alertdialog/menu/listbox (:17-18) |
| components/Fft/usePlotHover.ts:234-246 (window, keydown+keyup) | Alt (exact bin, not the browser menu) | over the plot only |
| Escape only | HeadlineStrip.tsx:158-163 (meter view; skips dialog/menu/listbox/`[data-sheet]` and `keysOff`), FftPhone.tsx:131, fftSheets.ts:76, theoryTab.tsx:105, start/StartScreen.tsx:62, start/ReadErrorCard.tsx:82 (capture), lib/fft/plot/labelMarks.ts:174 (capture, label drag), StripPopover, NoteStyle, ToolbarMenu, useDialogFocus, CoherentSetup | local |
| Local widgets | dock.tsx:55 and PlotToolbar.tsx:75 (tablists' arrows), MarkersTable.tsx:246, NotesList.tsx:227, NumField.tsx:97, DatasetsSection.tsx:73, PlotLegend.tsx:167 | element's own |

`keysOff(el)` (fftStore.tsx:117) = the Theory tab is shown (`setKeysAway`) or `isTextEntry(el)` (:120-126: textarea,
contentEditable, text-like inputs). It does **not** skip plain letters inside an open menu, dialog or listbox, unlike
the plotter's `OWN_KEYS`. So R pressed in an open toolbar menu fits the plot, and V in the Coherent setup dialog picks
Pointer (V). Plot keys do not check the meter view's `inert` (HeadlineStrip.tsx:152-157) either (V).

Missing compared with ux.md §8 (V: no handler found): 1–5 views, E export, `?` sheet, the palette's commands, the
meter view (notes-U4d-2b.md:18-19), Shift+T is in the code but not in ux.md's table, and Backspace is not an alias of
Delete.

### 1.2 The site palette (V)

- `lib/ui/commandPalette.tsx`: `CommandPaletteProvider` (Ctrl+K toggles, window listener :62-70) in pages/_app.tsx.
  `PageCommand {id, title, keys?, keywords?, run}` and `PageCommandGroup {label, items}` (:4-17). `usePageCommands(get)`
  (:88-93) registers a getter that is read when the palette opens and again on every query change
  (components/UI/CommandPalette.tsx:206-241, `getPageCommands()` at :223). One page group at a time.
- The FFT uses only `useCommandPalette` for its title-bar button (components/Fft/FftTitleBar.tsx:24, :78-82). It has
  **no `usePageCommands`** (grep: none in components/Fft).

### 1.3 The plotter's key table (V, lib/plotter/keys.ts)

`KEY_TABLE` :45-101 (`{id, keys[], label (i18n key), group, match?: false}`), `KEY_GROUPS` :104-113, `keyHint`/`withKeys`
:123-131, `keyName` :148-157 (Cmd = Ctrl; printed characters without Shift; Alt+letter read by `code`), `keyAction`
:163-166 (brackets by `code`), `PALETTE_GROUPS` :169 (tools, view, cursors, edit, file), `TOOL_HINTS` :175-183.
Its rows: tools V/1 Pointer(cursors), Z/2 zoom, H/3 pan, M/4 marker tool, T/5 text, A/6 arrow, X/7 span, Space,
Shift+V/Shift+H cursor at the pointer, Shift+M marker at the pointer; view R fit, Y/Shift+Y/Alt+Y/Shift+Alt+Y fit Y,
B/Shift+B, +/-, F fullscreen; C cursors on/off, G grid, S snap; Ctrl+Z, Ctrl+Shift+Z/Ctrl+Y, Delete/Backspace, Esc;
Ctrl+O, Ctrl+S save, Ctrl+E export, Ctrl+V (match false), Ctrl+Shift+C copy PNG, Q/Shift+Q send to FFT, Ctrl+K
(match false), `?`; `[` `]` and Shift+`[` `]` marker to peak/pit; the canvas and mouse rows are listed only.

The handler, components/Plotter/usePlotKeys.ts:41-71, runs on window in the bubble phase. It skips `defaultPrevented`,
text entry and SELECT. Space is skipped on buttons and inside `OWN_SPACE`, and plain keys inside `OWN_KEYS` =
dialog/menu/listbox/open combobox (:29-31). It then runs `ref.current[act](e)`, and `preventDefault` unless the action
returns `false`. Registry: `usePlotActionsRef`/`useRegisterActions` (:17-27). The palette group,
usePlotterCommands.ts:21-29, has every table row of `PALETTE_GROUPS` except `NOT_LISTED`, run through the same
registry, then its own extra commands (modes, themes, examples, the O4 auto-choice ways back). The sheet is
ShortcutsModal.tsx (lazy, lazy.tsx:233; a toolbar button `plotter-open-shortcuts` at the toolbar's end,
PlotStageToolbar.tsx:392, next to Undo/Redo/Export/Fullscreen).

INL (inl-dnl-2): `components/Inl/KeyMap.tsx` `KEY_ROWS` is the INL's own sheet: page Ctrl+O, Ctrl+V, Ctrl+Z, redo, Esc,
`?`, Ctrl+K, Tab; views V H Z R Y B/Shift+B +/- T A M; Delete/Backspace; F fullscreen. Its handlers are separate
(InlTool.tsx:~260-287, plotViews.ts `installViewKeys`). It has no palette commands (V).

## 2. The key table (Q2, G)

### 2.1 Shape

`lib/fft/keys.ts` on the first load holds only `KEYS: readonly {id, keys, match?: false}[]`. The label is derived as
`fft.keys.<id>` and the group from the id's prefix, so the table carries no label strings. It also holds `keyName`
(a copy of the plotter's :148-157, about 15 lines; a unit test imports the plotter's and compares them on a list of
events, as D41's `dragZoomAxes` test does), `keyAction`, and `keyHint`/`withKeys` for tooltips and
`aria-keyshortcuts`. The groups' order, the palette's groups and the words are in a lazy `lib/fft/keySheet.ts`. Do not
import lib/plotter/keys.ts on the first load: its `BY_KEY` loop is a side effect, so the whole table (12.9 kB raw)
would come along.

Router (`components/Fft/useFftKeys.ts`, replacing usePlotKeys.ts's listener). There is one window `keydown` listener
in the bubble phase. Guards, in order: `defaultPrevented`; `keysOff()` (Theory); text entry or SELECT; plain keys
inside dialog/menu/listbox/open combobox/`[data-sheet]` (the plotter's `OWN_KEYS`, plus the phone sheets); Space as
the plotter's `OWN_SPACE`. Each action is registered by the hook that owns it (`useRegisterFftActions`). It returns
`false` when it did nothing, for example when there is no result, the plot is inert under the meter view or the start
screen covers the work. In that case the browser keeps the key. NotesLayer's capture listener stays for Escape during
a drag, and labelMarks' capture listener for its label drag. Delete becomes one action that tries the selected note,
then the selected marker, then the active cursor. That order is what the capture phase and
`stopImmediatePropagation` do today, now written in one place. The arrows stay on the focused canvas
(usePlotCursors.ts:203-216), as the plotter's `canvas.*` rows are `match: false`.

### 2.2 Rows (G; ⚠ = differs from the plotter, with the reason)

| id | Keys | Action | Owner today |
|---|---|---|---|
| file.open | Ctrl+O | Open (the page's input) | useOpenAnywhere.ts:68 |
| file.paste | Ctrl+V | paste (match false: the paste event) | useOpenAnywhere.ts:58 |
| file.export | Ctrl+E | the Export menu (`fft-export-menu`, PlotExports.tsx:59) until E1's dialog. ⚠ ux.md §8 says E; use the plotter's Ctrl+E | new |
| edit.undo / edit.redo | Ctrl+Z / Ctrl+Shift+Z, Ctrl+Y | undo, redo | fftStore.tsx:128 |
| edit.delete | Delete, Backspace | note → marker → cursor (Backspace new, as plotter and INL) | 3 handlers |
| edit.escape | Esc (match false) | listed only; the local handlers stay | many |
| tool.pointer / tool.pan / tool.zoom / tool.arrow | V / H / Z / A | tools (D41, D43) | usePlotKeys.ts:48 |
| tool.spacePan | Space (match false) | held over the plot | usePlotKeys.ts:35 |
| view.fit | R | Fit | usePlotKeys.ts:45 |
| view.back / view.forward | B / Shift+B | zoom history | :46 |
| view.tone / view.band | T / Shift+T | Zoom to tone / band. ⚠ the plotter's T is Text; the FFT's Text has no key (U8d-2a) | :47 |
| view.fitY | Y | Fit Y in the X range shown (new: as the plotter and INL; a small function in usePlotView.ts) | new |
| view.zoomIn / view.zoomOut | + / - | zoom about the centre, one history entry (new: as the plotter and INL) | new |
| tab.spectrum … tab.intnoise | 1 2 3 4 5 | the views (ux.md §8). ⚠ the plotter's digits are alternates of its tool letters; the FFT keeps the letters and uses the digits for views | new |
| strip.meter | 6 | meter view on/off (`fft-strip-meter`, HeadlineStrip.tsx:182 `showMeter`); "view 6" of the stage | new |
| cursor.a / cursor.b | C / Shift+C | place A / B at the pointer or the tone. ⚠ the plotter's C toggles cursors and Shift+V places one; the FFT has two cursors that are always available | usePlotCursors.ts:220 |
| peak.top / peak.lower / peak.higher | P / N / Shift+N | peak walk | :222-223 |
| marker.pin | M, Shift+M | pin at the active cursor or hovered peak. ⚠ the plotter's M is its Marker tool, so Shift+M (the plotter's "marker at the pointer") is the alias that works the same in both | usePlotMarkers.ts:93 |
| note.edit | Enter, F2 (match false, canvas) | edit the selected note | NotesLayer.tsx:220 |
| help.shortcuts | ? | the sheet | new |
| help.palette | Ctrl+K (match false) | the site palette | commandPalette.tsx:62 |
| canvas.* / mouse.* | arrows, Tab, the wheel, drags (match false) | listed in the sheet as the plotter's | — |

Left out on purpose: F (the plotter's and INL's fullscreen; the FFT has none, so keep F free), G, S, Ctrl+S,
Ctrl+Shift+C, Q, and `[` `]` (the FFT's P/N do the peak walk). The sheet's mouse group copies the plotter's wheel rows
(R8/D41 are the same).

**Browser keys:** Ctrl+O, Ctrl+E (address bar in Chrome/Edge) and Ctrl+K need `preventDefault` (the plotter's
handler does it). Ctrl+Y is free in Chrome and Edge. Plain digits, `?` and letters have no browser action (Firefox's
quick find is `/` and `'`, not `?`). Alt stays the snap over the plot only (usePlotHover.ts:239). Never Ctrl+digits
(tab switching).

### 2.3 Palette commands (G)

Every row of the groups tools, view, tabs, cursors, edit and file except `NOT_LISTED` (Space, Ctrl+K, Ctrl+V), run
through the same registry. Then, as usePlotterCommands.ts:84-103: Y unit and scale choices, X log/linear, plot themes,
the examples (`onLoadPreset`), Copy settings link (`onCopySettingsLink`, useSavedSetups.ts:27), Start screen (the
title bar's Start), Customize headline…, the Theory tab, and for each automatic choice "Keep …" or "Back to Auto"
(§4.3). The group label is "FFT & Spectrum Analyzer".

## 3. The settings link (Q3)

### 3.1 Today (V)

- Decoder: lib/fft/state/link.ts `decodeLink` :62-127 (v1 and v2; 4 KiB cap from settings.ts `MAX_HASH_BYTES`;
  `parseGuardedJson`; allow-lists through `checkSetup`, `sanitizePlot`, `sanitizeSignal`, `checkLimits`,
  `checkBinGrid`, `sanitizeMarkers`/`Cursors`; `data` = `{preset}` or `{name (≤120), rows}` :36, :96-102),
  `docFromLink` :134-150. It is loaded lazily, only when the address has `s=` (useFftSession.ts:63-67).
- Encoder: lib/fft/state/linkEncode.ts `encodeLink` :20-67 (setup as a diff from `createDefaultSetup()` :11-17,
  signal, the whole `plot`, data, the shown tab's limits, marks). When over 4 KiB it halves the markers, then drops
  the cursors, halves the name, then drops the view, and reports `dropped`. Loaded when idle and by "Copy settings
  link" (useSavedSetups.ts:24-38; the button is ResultsAndChecks.tsx:111).
- Reading (useFftSession.ts:68-89): the session is restored first. Then `linkDoc` (session.ts:84-100) opens a named
  example, or only adds a note naming the file ("fft.link.file"). It applies setup, signal, plot and marks over the
  **current** document, sets `owned` = `chosenKeys(link.setup)` (session.ts:41-45, the fields that differ from the
  defaults) and `followed: {}`, and makes one entry `fft.undo.link` (or `load` on an empty page with an example). The
  address is then cleared (`clearAddress`).
- Hostile links: check-misc.mjs:248-267 feeds **only v1** (`decodeSettingsHash`) the hostile cases. v2 is covered by
  lib/fft/state/link.test.ts (unit) and ui-compare.mjs:212 (the legacy workspace). ui-labels.mjs:221-226 and
  ui-notes.mjs:251 check that the link holds no callouts and no notes.

### 3.2 Why "same file → same numbers" fails (V)

1. **The file comes after the link.** With no session, the link sets setup and signal on an empty page. The visitor
   then opens the named file. `openDataset` → `activate` (store.ts:137-148) sets `signal: defaultSignalFor(meta)`
   (doc.ts:359-362: columns from the file, gain 1, offset 0), which loses the link's columns, gain, offset and unit.
   `carrySetup` (doc.ts:385-399) sets Start to 0 (`start` is never kept) and uses the file's own fs and N, with the
   link's values only as `followed` chips. Markers and cursors keep their bins only if the new grid matches.
2. **The wrong data.** In a tab where the session holds another file, `linkDoc` applies the link's signal and marks to
   that file. Its columns may not exist, and nothing checks the name.
3. **Identity** is name and rows only. A file that was renamed or edited is not detected. The read options
   (`ReadFix`: raw samples, delimiter, decimal comma; lib/fft/state/recent.ts:35-48 keeps them per stored file) are
   not in the link. A file read as raw int16 by the sender is read with the sniffed format by the receiver.
4. **Auto versus chosen** is not carried. `chosenKeys` marks every field that differs from the defaults as owned. A
   long record's automatic Welch (doc.ts:366-371) therefore arrives as a choice the visitor made, so its chip
   (§4) would be wrong.
5. Received data (Send to FFT) and pasted text have no file to name. The note should say so (`source` 'received';
   pasted = `pasted.txt`, useFftOpen.ts:138).

### 3.3 Proposal (G)

- **Link v3** (v1 and v2 still decode). `data` gains `bytes` (File.size), `fp`, and `fix` (the `ReadFix`, through the
  same checks as recent.ts's `checkStoredFile`). `fp` is a fingerprint: FNV-1a 32 over the rows, the column count and
  1 024 evenly spaced samples of the signal columns, as base36. It is computed where the samples are: the worker's read
  result for worker-held files, `metaOf` (doc.ts:333) for page-held ones. It costs about 0 ms and is not a hash of the
  file, only "is this the same data". `bytes` and `fp` are also stored in `DatasetMeta` (optional, `checkDatasetMeta`
  doc.ts:540 extended). The link also gains `owned` (a list of Setup keys from the allow-list), so automatic stays
  automatic, and optionally `strip` (the headline's preset and tiles) when there is room. These are about 60 to 120
  more bytes of base64. Today's typical link is about 1.5 kB of the 4 KiB.
- **A pending link.** If the link names a file that is not the active dataset, the page keeps the decoded link in a ref
  (and in the session, so a reload before the file arrives keeps it). Setup and plot are applied at once, as now. The
  signal, Start, fs, N and marks wait. When a file whose name and rows match (and `bytes`/`fp` when the link has them)
  is opened (useFftOpen.ts:50-54 `openDatasets`), the open and the link's parts are **one entry**, "Open X with the
  link's settings". The link's fs, N and Start win over the file's, with no followed chip. If the session already has
  the matching dataset, it is selected first. If only the name matches, the note says what differs (rows or size) and
  offers "Use the link's settings anyway".
- **Opened without the file.** The start screen (X1) gets a card above Open: "This link was made with **name**
  (rows, size). Open it to see the same numbers." It has Open… and, when a recent file matches by name and size (recent.ts
  `RecentFile.size`, `lastModified`), "Open from recent files" as one click. For an example, it opens it (as today).
  For received or pasted data, the card says the data was not a file.
- **Hostile links:** every new field has the allow-list checks (security.md §1 row 1). Add check-misc rows: v2 and v3
  oversize, `__proto__` in `data`, `fix` and `owned`, `bytes` −1/1e300/NaN/string, `fp` too long or not base36,
  `owned` with unknown keys, and a `fix` naming an unknown format.
- The address stays as now: read once, then cleared (P51).

## 4. Automatic choices as chips (Q4)

### 4.1 Every automatic choice (V unless marked)

| Choice | Resolved | Shown today |
|---|---|---|
| Window Auto → Kaiser β or rectangular | lib/fft/metrics/spectrumStage.ts:116-150 (D7, D8, D46), reason `{id: 'auto-kaiser' \| 'auto-coherent', …}` types.ts:274-278 | option text "Auto (Kaiser β…)" WindowSection.tsx:41; Results conditions resultsWords.ts:35. No way to keep the pick |
| Welch for records over 65 536 samples, segments = clamp(round(2·rows/65536 − 1), 2, 64) | doc.ts:366-371 `defaultSetupFor` | only the Estimator select's value (EstimatorSection.tsx:37); no reason |
| fs from the file; **1 MHz assumed** when the file has none | doc.ts:368 (`d.fs ?? 1e6`); analyze.ts:232 | chip only when the visitor's own fs differs (RecordSection.tsx:64, `followed.fs`); the 1 MHz assumption is shown nowhere (grep "assum": no word) |
| N = rows | doc.ts:369 | chip only when the own N differs (RecordSection.tsx:76) |
| Start = 0 on every open | doc.ts:387-390 | nothing |
| Full scale, bits, band, two-tone, channels from the file or the example | doc.ts:372-375; store.ts:130 `EXAMPLE_OWN` | the fields' values |
| f₀ found (hint empty) | tone.ts:63 | the field's placeholder |
| Band empty → 0…fs/2 | analyze.ts:110 | the band's field |
| CZT f1/f2 empty → auto span | spectrumStage.ts:157 | placeholder "Auto" (EstimatorSection.tsx:81, :92) |
| Signal: columns, unit, differential pair | doc.ts:359-362; SignalSection.tsx:40 (`fft.data.autoPaired`) | a hint for the pair |
| Plot theme Auto (follows the site) | defaultPlot | the theme menu (not an automatic choice in R7's sense) |

"Remembered once chosen" is D18: a Setup patch adds its keys to `owned` (store.ts:162-177), and `carrySetup` keeps owned
fields on every open or switch. It is saved in the session, so it already holds per session and across datasets and
reloads (V). P28's "undone on every dataset switch" is fixed for a visitor who touched the estimator. The untouched
default still flips between FFT and Welch with the record length (V: doc.ts:366, by design).

### 4.2 The plotter's equivalent (V)

O4a/O4b in the plotter: components/Plotter/LayoutChip.tsx and ClockChip.tsx. A chip at the **lower right of the plot
area** names the choice, and a click opens a small menu with the alternatives (each one undo entry, useLayoutChoice.ts,
useClockTime.ts). Its styles are in styles/PlotterClock.module.css. The same ways back are in the palette
(usePlotterCommands.ts:63-74), and plotter ux.md §1.5 says the choice is "remembered, and the plotter never switches
back on its own". The FFT's band chips sit lower **left** (PlotChips.tsx header), so the lower right is free.

### 4.3 Design (G)

- `lib/fft/autoChoices.ts` (pure, tested) has `autoChoices(doc, meta, result)`. It returns one entry for each choice
  that is automatic now (the field is not in `owned`, or `window === 'auto'`):
  `{ id: 'window' | 'estimator' | 'fs' | 'n' | 'fullScale' | …, value, reason: {key, params}, keep: Partial<Setup> }`.
  For the window, `keep` is `{window: kind, windowParams: {kaiserBeta: β}}`. A fixed Kaiser with the picked β gives
  the same spectrum, because the probe only chooses β (spectrumStage.ts:117-123 versus the auto path). This needs a
  test.
- The actions: **Keep** = `setup` patch `keep` (owned is added by the reducer); **Back to Auto** = a new DocAction
  `{type: 'auto', fields}` that removes them from `owned` and sets the active dataset's default
  (`defaultSetupFor(meta)[k]`, window `'auto'`). Each is one entry with a label ("Window: Auto → Kaiser β 18.3",
  "Estimator: back to Auto (Welch, 31 segments)").
- **Where:** a lazy `AutoChips` at the plot's lower right with the plotter's chip look (copy the class rules, as
  W4a copied the rail's). It shows at most three chips, picked by effect on the numbers: window, estimator, then fs
  when assumed. With more, the third becomes "+2". A click opens a menu: the reason sentence, Keep …, Back to Auto,
  Show in Setup (focuses the field; D35: a chip is a pointer, Setup stays the home). Next to each Setup field that is
  automatic, a small "Auto" mark with the reason as its tooltip and the same two actions. The existing fs/N
  "Use own" chips stay where they are. On the phone the plot chips fold into one "Auto · n" chip. In the coming side
  panel layout (D57–D64, inl-dnl-2 notes-W0.md), the plot chips stay on the plot. The Setup marks move with Setup,
  wherever the adoption step puts it.
- The fs assumption (1 MHz) and Welch get a chip **even when nothing else differs**, because that is the case R7 is
  about.
- `owned` goes into the link (§3.3), so a receiver sees the same chips.

## 5. B-JS (Q5)

Room: 0.8 kB (250.7 / 251.5; notes-X1b-2.md:37-40, notes-X1c.md:36, notes-X1d.md:25, V).

| On the first load (G estimates, gzip) | Lazy (G) |
|---|---|
| `lib/fft/keys.ts` table of ids and keys, about 35 rows: about 0.4 to 0.5 kB | the sheet `components/Fft/KeySheet.tsx` and its words (dynamic, as Plotter lazy.tsx:233) |
| `keyName`/`keyAction` and the router: about 0.35 kB | the palette's builder `components/Fft/fftCommands.ts` and the `fft.keys.*` words (`lib/ui/i18nRegister/fftKeys.ts`), loaded with `whenIdle` (lazy.tsx:167), as linkEncode; the first-load getter returns null until then. The palette re-reads on typing, so a late load still shows |
| `usePageCommands` call: about 0.05 kB (the module is already loaded through FftTitleBar) | AutoChips, `autoChoices.ts`, its words, the `auto` DocAction's label words |
| minus the letter code of usePlotKeys, usePlotCursors, usePlotMarkers, useUndoKeys and Ctrl+O: about −0.2 to −0.3 kB | the link's pending-link matching and v3 fields (link.ts and linkEncode.ts are lazy already); the start screen's link card (start chunk) |
| **Net about +0.5 to +0.7 kB** | `fp` in the worker (not in B-JS) |

If X2b-1 goes over: the `auto` DocAction could live in a lazy reducer part (as `edit` actions do, store.ts:196-197
`a.edit(doc)`), and the tooltips could keep their written keys.

## 6. The harness (Q6, G)

- New area **`keys`** (`ui-keys.mjs`). For every row with `match !== false`, press the key with the focus in five
  places (body, a toolbar button, a dock tab, a Results row, the strip) and check the effect. Then check that nothing
  happens in a text field, in an open menu (plain letters), in the Coherent dialog, with the Theory tab shown, and with
  the meter view on (plot keys). `?` opens the sheet: each `data-key-id` equals the table, Escape returns the focus.
  Ctrl+K lists the FFT group, every palette row is present, and running Fit, view 3 and Undo from it equals the key.
  Every `aria-keyshortcuts` equals `keyHint`. NB words. Axe on the sheet (add to `a11y`'s states).
- New area **`link`** (`ui-link.mjs`), the done-when. On a fixture file, with a typed fs, N, Start, column B, gain,
  offset, Welch with typed segments, a fixed window, the Harmonics tab, a band, cursors and two markers: copy the link.
  (a) Open it in a new context with no session: the start screen names the file, Open it, and the whole Results list,
  the strip's values and the Cursors tab equal the sender's text. (b) Open it in a new tab of the same context (session
  restored): the same equality. (c) A different file with the same name: a note, the signal not applied. (d) A recent
  file match is one click. (e) A raw-samples read (`fix`) is reproduced. (f) Undo removes the link's entry in one step.
- New area **`auto`** (`ui-auto.mjs`), or rows in `setup`. Each chip appears on its record (long WAV → Welch;
  `tone-coh-ideal.wav` → rectangular; a file without fs → 1 MHz). Check the reason text, Keep (owned, one entry, the
  chip goes, the numbers are unchanged for the window), Back to Auto (undo), the choice remembered across a dataset
  switch and a reload, the palette commands, NB, and 390 px.
- check-misc SEC rows for v2/v3 links (§3.3). Unit tests: keys.test.ts (no duplicate key, every id has EN and NB
  words, parity with the plotter's `keyName`), linkV3 tests, autoChoices tests (fixed Kaiser β equals Auto's spectrum
  bit for bit on a fixture). Update `onehome`'s inventory (the chips are pointers, D35) and `shots-states` (the sheet,
  the link card, the chips).

## 7. Proposed code steps (Q7)

Each brief: run only the touched areas while working, the whole `npm run ui` once at the end (coordinator.md "Cost").

**X2a: engine (~100k).** New: lib/fft/keys.ts (+ test), lib/fft/autoChoices.ts (+ test), the fingerprint
(lib/fft/data/fingerprint.ts + test; worker read result and `metaOf` doc.ts:333), link v3 in link.ts and
linkEncode.ts (`bytes`, `fp`, `fix`, `owned`, optional `strip`; a matcher `linkMatches(link, meta)`), a DocAction
`auto` in store.ts, `DatasetMeta.bytes?/fp?` in doc.ts with `checkDatasetMeta`. check-misc SEC rows. Out: any page
change. Bar: `npm test`, typecheck, FFT `npm run check`, `npm run verify`.

**X2b-1: the key router (page, ~150k).** New: components/Fft/useFftKeys.ts (registry and one window listener).
Change: usePlotKeys.ts (actions only; Space stays), usePlotCursors.ts:196-230, usePlotMarkers.ts:87-96,
fftStore.tsx:128-142, useOpenAnywhere.ts:68-73 (Ctrl+O registered), NotesLayer.tsx:218-224 (Delete, Enter, F2 into the
one Delete action and note.edit; the capture listener keeps only the drag's Escape), usePlotView.ts (fitY, zoom
step), PlotToolbar (views 1–5), HeadlineStrip (6), PlotExports (Ctrl+E opens the menu), PlotViewBar.tsx:37-52 and
fftStore.tsx:179/191 tooltips from `keyHint`. Harness: area `keys` (the key rows). Bar: B-JS ≤ 251.5 kB, `keys`,
`cursors`, `markers`, `notes`, `zoom`, `undo`, `start`, `a11y` green, the whole ui once, verify. Out: the sheet,
the palette.

**X2b-2: sheet and palette (page, ~100k).** New: components/Fft/KeySheet.tsx (lazy, the plotter's sheet look; FFT's
own small CSS module), the toolbar button at the end group as PlotStageToolbar.tsx:392, components/Fft/fftCommands.ts
(lazy builder) with `usePageCommands` in FftTool, lib/ui/i18nRegister/fftKeys.ts and the EN/NB words. ux.md §8
rewritten from the table. Harness: `keys` rows for the sheet and the palette; `a11y` states. Bar: B-JS, the whole ui
once, verify.

**X2c: the link reproduces (page, ~130k).** Change: useFftSession.ts:68-89 and session.ts:84-100 (pending link,
dataset match, no wrong-data apply), useFftOpen.ts:50-54 (open with the link's parts as one entry),
useSavedSetups.ts:27-38 (v3 fields; the `dropped` words), the start screen's link card (start chunk) with the recent
file match, the session keeping the pending link. Harness: area `link` (§6), check-misc SEC. Bar: the done-when row
(a) and (b) equal to the last digit shown, B-JS, verify.

**X2d: automatic choices as chips (page, ~140k).** New: components/Fft/AutoChips.tsx (lazy, lower right of the plot),
the Setup "Auto" marks in WindowSection, EstimatorSection and RecordSection (the fs and N chips kept), palette
commands, words. Harness: area `auto`, `onehome` inventory, `phone`, `layout`, shots. Bar: B-JS, the whole ui once,
verify. P51's leftover (TheoryPanel.tsx:40 builds a `Bibliography` each render: harmless, its numbering needs a fresh
one per render) can be closed as "won't fix" here.

## 8. Open questions for the owner (Q8)

1. **Digits pick the FFT's views** (1–5 Spectrum, Time, Harmonics, Window, Integrated noise; 6 the meter view). In the
   plotter, digits are a second key for its tools. Default: yes. The FFT keeps the plotter's tool letters V, H, Z, A.
2. **Keys that differ from the plotter's because the FFT has other tools:** T is Zoom to tone (the plotter's Text), C
   and Shift+C are cursors A and B (the plotter's C turns cursors on and off), and M pins a marker (the plotter's
   Marker tool; Shift+M works in both). Default: keep them, since they have been in use since U2b–U3c, and the sheet
   names them.
3. **Export is Ctrl+E** as in the plotter (ux.md said E). Default: Ctrl+E.
4. **The link names the file more precisely:** its name, size, rows, how it was read and a short fingerprint of a
   few samples (never the data). Default: yes. The name is already in the link today.
5. **Automatic choices as chips on the plot's lower right** (as the plotter's layout and clock chips), plus an "Auto"
   mark beside each Setup field. Keep fixes the pick and Back to Auto undoes that, both remembered for the session.
   Default: yes.
