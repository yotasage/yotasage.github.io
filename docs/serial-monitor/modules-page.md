# Serial monitor: module map, the page

The page’s files (`pages/serial-monitor/main.tsx`, `components/Serial/`, `styles/Serial*.module.css`, the words). The engine, worker and harness are in [modules.md](modules.md); the loggers' parts
shared with other tools, `components/Logging/`, in [the logging map](../logging/modules.md).
From V3a (the capture builder) on: [modules-page-2.md](modules-page-2.md).

## The page — shell, start screen, terminal (S5a1)

Rules D80–D89; how to drive it in [notes-S5a1.md](notes-S5a1.md).

- [pages/serial-monitor/main.tsx](../../pages/serial-monitor/main.tsx) (1.4 kB): the route; `plotterRoot` and
  `serialRoot` tokens on the root, PageHead (`/og/home.png` until S5d), the accent, `SerialTool`.
- [components/Serial/SerialTool.tsx](../../components/Serial/SerialTool.tsx) (14 kB): the page's state: sources
  (`SourceEntry`), their states and mirrors, the active tab, the client opened on first use (D84), the settings hub
  (D80), examples and `requestPort`, close, copy, Ctrl+= / Ctrl+− / Ctrl+0 (D86), `window.__serial` (client, view,
  sources, hub); `settingsText`.
- [SerialShell.tsx](../../components/Serial/SerialShell.tsx) (3 kB): the frame with slots `titleBar`, `toolbar`,
  `left`, `stage`, `right` (null: no column), `status`, in `PlotterShell.module.css` (D81);
  [useSerialLayout.ts](../../components/Serial/useSerialLayout.ts) (6 kB): modes, panel sizes and open states under
  `serial.layout`, splitters.
- [SerialTitleBar.tsx](../../components/Serial/SerialTitleBar.tsx) (5 kB), [SerialToolbar.tsx](../../components/Serial/SerialToolbar.tsx)
  (7 kB: Ports panel, Port ▾, Time ▾, View ▾, Freeze, Copy, Clear; `DEVICE_IDS`, `viewLabel`, `setView`),
  [StartScreen.tsx](../../components/Serial/StartScreen.tsx) (3 kB; while it shows, `SerialTool.tsx` makes what lies
  under it inert in the box `serial-under-start`: tiles, find and filter bars, terminal, send bar, macro row; BL721),
  [PortsPanel.tsx](../../components/Serial/PortsPanel.tsx)
  (2.5 kB, S5a1's short Ports list and the rail), [SerialStatusLine.tsx](../../components/Serial/SerialStatusLine.tsx)
  (4.5 kB, read twice a second), [SerialWait.tsx](../../components/Serial/SerialWait.tsx) (2.5 kB),
  [icons.tsx](../../components/Serial/icons.tsx) (2.4 kB), [types.ts](../../components/Serial/types.ts) (`SourceEntry`).
- [Terminal.tsx](../../components/Serial/Terminal.tsx) (6 kB): tabs per port, the view's elements, the pill, Frozen,
  the empty note, the `copy` event; [terminalView.ts](../../components/Serial/terminalView.ts) (26 kB):
- [terminalRows.ts](../../components/Serial/terminalRows.ts) (10.8 kB, S6a, D267): `RowPainter` (the row elements and what is written into them: spans with colour rules, the open line, the hidden-line bars, the selection, find and capture highlights; `askMarks`), `TermWords`, `RowEl`; terminalView.ts is 33 kB after BL854: `setMarker` takes a `LineMarks`, and while it follows, a paint with new lines waits for their marks (`holds`, at most 60 ms). BL856: `askMarks` asks three, the capture's, `found` (a find's) and `coloured` (the rules'), and a row drawn before its colours came is drawn again (`late`). The logger editor shows the saved-log note `serial-le-filenote` (D271).
- [terminalInput.ts](../../components/Serial/terminalInput.ts) (11.0 kB, S6e, D331): `TermInput`, the view’s input: the scroll (sideways without wrap, the echo of the view’s write, a resize’s scroll while following), the wheel, touch, the press and drag that selects, the right-click, the keys; `InputHost` (the view’s state it reads); it owns `wrote`, `resizedAt`, `touchPan` and the drag. terminalView.ts keeps the frame, the bars’ clicks and the hit test and exports the type `SrcState`.
- S6e (D332): the words read only by a part loaded on first use are that part’s: `serialLoggerEd.ts` (LoggerEditor.tsx), `serialReview.ts` (SessionReview.tsx), `serialTile.ts` (TileInspector.tsx), `serialMacro.ts` (MacroEditor.tsx), `serialRules.ts` (RulesInspector.tsx), each + `<stem>Nb.ts`, registered by `lib/ui/i18nRegister/<stem>.ts`, which the part imports; the keys keep their names. The example seeding takes `fromPreset` from lib/serial/logger/preset.ts (D330).
  `TerminalView` (D82, D83): `setSource`, `forget`, `setFont`, `setTime`, `setWords`, `setFind`, `setFrozen`,
  `follow`, `selectAll`, `clearSelection`, `copy`, `schedule`, `hit`, `stats`; callbacks `onFreezeKey`,
  `onCopyKey`, `onSelect`.
- [lib/serial/settings.ts](../../lib/serial/settings.ts) (5.5 kB): `SettingsHub`, `ViewSettings`, `parseView`,
  `stepFont`, `FONT_SIZES`, `SCROLLBACK`, `scrollbackBytes` (D80, D86, D87); test `settings.test.ts`.
  [components/Serial/waits.ts](../../components/Serial/waits.ts): the page's `WaitRegistry` (kinds engine, open, lines).
- Words: [lib/ui/i18n/serial.ts](../../lib/ui/i18n/serial.ts) (English; its Norwegian is serialNb.ts), registered by [lib/ui/i18nRegister/serial.ts](../../lib/ui/i18nRegister/serial.ts), which registers every serial word file’s English at once and loads their `<stem>Nb.ts` files when Norwegian is chosen (D236, S5d4); serialFilesStore.ts stays together and is registered with the Data tab (D260). Styles:
  [Serial.module.css](../../styles/Serial.module.css) (start screen, Ports, status items),
  [SerialTerminal.module.css](../../styles/SerialTerminal.module.css) (the view, row and style tokens, highlights),
  [SerialTokens.module.css](../../styles/SerialTokens.module.css) (`--se-*`, the ANSI palettes; the only raw colours).
- Harness: [ui.mjs](../../scripts/harness/serial/ui.mjs) (`npm run ui [base URL]`, `UI_ONLY=start,terminal`; `UI_LOCALE=nb-NO`: the browser's language, D725; `UI_FOLDER=standin`: area folder without the native dialog, D724),
  [ui-lib.mjs](../../scripts/harness/serial/ui-lib.mjs) (site, areas, frames, shots),
  [ui-start.mjs](../../scripts/harness/serial/ui-start.mjs), [ui-terminal.mjs](../../scripts/harness/serial/ui-terminal.mjs).
- S5a2, the Ports panel: `usePorts.ts`, `PortsPanel.tsx` (rewritten), `PortInspector.tsx` (with the 1200-baud dialog), `styles/SerialPorts.module.css`, `lib/ui/i18n/serialPorts.ts` + `serialPortsNb.ts`; harness `ui-connect.mjs` (area `connect`). `usePorts.reopen` always closes first (D723, BL615: the mirror hears of an open later than the open's answer); the row that holds the worker's batches back checks it. `usePorts.retune` (D726, BL669): a profile changed while the port waits for its device goes to the worker's link (`SerialClient.retune`), so it opens with it; area connect's row counts the opens by baud rate (fakeSerial.js `opened`).
- S5b, sending and reading: `useReading.ts` (find, filters, bookmarks, undo joined to the hub, page keys, D127–D134); `SendBar.tsx` (send bar, history, Type in terminal, D125, D126; DTR, RTS and Break moved to the Inspector in S5c0, D123); `MacroRow.tsx` (macros, repeat; the editor is Inspector › Macro since S6d2,, D130–D132); `FindBar.tsx` (find and filter bars); `ReadingTools.tsx` (toolbar group: find, filter, Colours, Marks ▾, undo); `Popover.tsx`; `styles/SerialSend.module.css`; `lib/ui/i18n/serialSend.ts` + `serialSendNb.ts`. lib: `page/readingSettings.ts` (hub parts), `page/rulesCodec.ts`, `page/ruleTypes.ts`; `LineList.dropped` in find.ts. Harness: `ui-send.mjs`, `ui-find.mjs`, `ui-rules.mjs` (areas send, find, rules).
- S5c0: D124 in core.ts (`touchKept`, `Source.sendBreak(ms, onSet)` in sources.ts and `SerialLink.sendBreak` in port.ts); `usePorts` without `outs` (D118 dropped); SendBar without signals (D123); useReading’s filters start at a paused view’s top line (D135, D138). Harness rows in ui-connect.mjs (D124) and ui-send.mjs (D123, the send row at 1440 and 390 px).
- S5c1, the selection: `copySelection.ts` (Ctrl+C and the menu's copies, the copy wait, `window.__serialCopy`), `TermMenu.tsx` (the terminal's menu), `pickButton.ts` ("Log this value" button); `terminalView.ts` gains `copySpec`, `valuePick`, `logged`, `picks`, `onContext`, `timesShown`, the bars' buttons; `Terminal.tsx` `onLogValue`; `SerialClient.rowsFor`; `styles/SerialSelect.module.css`; `lib/ui/i18n/serialSelect.ts` + `serialSelectNb.ts`. Harness: `ui-select.mjs` (area select).
- S5c2, loggers: `useLoggers.ts` (entries ↔ worker plan, live counters `LoggerLive`, the editor's draft and preview with the trial, Log this value, Record, `window.__serialLoggers`; D150–D164); `loggerHost.tsx` (since L5b: `useLoggerHost`, what the shared list and editor get; `portLabel`; `LoggersHead`, the section's fold with its light; `RecordTools` on the toolbar); `SerialLoggerEditor.tsx` (Inspector › Logger: the shared editor with the Port field, the saved-log note, pins and the names kept for watches; loaded on first use). The list and the editor themselves, `LoggersPanel.tsx` and `LoggerEditor.tsx`, are in `components/Logging/`; `styles/Loggers.module.css`; `lib/ui/i18n/serialLoggers.ts` + `serialLoggersNb.ts`. lib: `loggers.ts` and `loggerPreview.ts` in `lib/logging/page/` ([map](../logging/modules.md)); test `logger/history.test.ts`. Harness `ui-loggers.mjs` (area `loggers`).
- S5c3, values (and `terminalView.ts`'s follow through a resize, D176): `useValues.ts` (the tiles part with undo, pins and their join to a logger's save, the offer and
  "Values in these lines", keep awake, the Web Lock and the leave warning, `window.__serialValues`; D165–D175);
  `tileBoard.ts` (`TileBoard`: values events → `TileStats`, paints at 4 Hz outside React, `view(id)` for the harness);
  `ValuesStrip.tsx` (the strip, the offer, `TilePin`, `AwakeChip`); `TileInspector.tsx` (Inspector › Tile);
  `styles/SerialValues.module.css`; `lib/ui/i18n/serialValues.ts` + `serialValuesNb.ts`. lib: `page/values.ts` (`valuesSpec`, `valuesEntry`,
  `pinsFor`, `pinOf`, `renamedTiles`, `hasValuesLogger`, `activeLoggers`, `moved`), `page/tilesCodec.ts`
  (`TILES_CODEC` for `serial.tiles`); `tiles.ts` gains `windowMs`, `hide`, `WINDOWS`, `TILE_STATS`, `windowOf`,
  `countOf`; `undo.ts` gains `UndoHistory.join`; `settings.ts` gains the parts `tiles` and `awake`; test
  `page/values.test.ts`. Harness `ui-values.mjs` (area `values`).
- S5e1, storage: `useLogs.ts` (the folder kept in IndexedDB and posted to the worker while granted, Reconnect, the
  copy's waits, Firefox's downloads, the Logs list, `window.__serialLogs`; D180–D191; used by `useLoggers` as
  `lo.logs`); the Logs list, since U3a the Logs view (LogsView.tsx, LogDetails.tsx); the folder's controls and the editor's Saves to are
  in `components/Logging/` since L5a ([map](../logging/modules.md)); `lib/ui/i18n/serialLogs.ts` + `serialLogsNb.ts`. The folder's
  handle, the list's rows and the offers are in [lib/logging/page/](../logging/modules.md#its-saved-logs) since L6, handed `SERIAL_ROOT`. Engine:
  `Journal.destOf`, `entry`, `forget`; protocol `logger add … dest`, `loggerDest`, `entry`; `SerialClient.addLogger(spec,
  dest)`, `loggerDest`, `entryDone`, `forgetEntry`. Test `worker/dest.test.ts`. Harness
  `ui-logs.mjs` (area `logs`), `ui-folder.mjs` (area `folder`, Edge by path; storage.mjs exports `launch`, `dialog`,
  `close`, `DISK`, `MARKER`; folder-dialog.ps1 gains mode `front` and lists the buttons it saw on NO_BUTTON).
- S5e2, sessions and recovery: `useSession.ts` (Save session, Open session with the trial and the review, `confirm` as
  one undo entry, Save the terminal, the recovery offer on load, `window.__serialSession`; D195–D209);
  `SessionUi.tsx` (`SaveMenu` on the toolbar, `RecoverBar`, `SessionReview`); `saveTerminal.ts` (`saveTerminal`,
  `pickSave`, `writeOut`, `terminalFileName`, `window.__serialSave`); `styles/SerialSession.module.css`;
  `lib/ui/i18n/serialSession.ts` + `serialSessionNb.ts`. `usePorts` gains `reopenProfiles` (D27's path as a function), `useLogs` `checked`,
  `useReading` `filterHandle()`. lib: `page/sessionApply.ts` (`sessionOf`, `sessionPatterns`, `STRESS_LINES`,
  `withoutRunaways`, `sessionSummary`, `planOpen`, `portKeyOfProfile`, `normalSession`, `exampleSourceId`),
  the offer's rules in `lib/logging/page/recoverOffer.ts` (L6; the key `serial.recoverSeen` is in `useSession.ts`); `page/session.ts`'s
  `SessionLogger` gains `port`, `portName`, `colour`, `dest` and `FilterSpec` `on`. Test `page/sessionApply.test.ts`.
  Harness `ui-recover.mjs` (area `recover`), `ui-session.mjs` (area `session`).
- S5d2, publishing: `components/Serial/SerialNote.tsx` (the status note under the title bar, `data-testid`
  `serial-note`, `serial-note-more`; D220), `styles/SerialNote.module.css`, `lib/ui/i18n/serialNote.ts` + `serialNoteNb.ts`;
  `public/og/serial-monitor.png` (D222); the home card in `lib/ui/toolCatalog.ts` and `home.tool.serial.*` in
  `lib/ui/i18n/home.ts` (D221); the visitors' guide `docs/serial-monitor/howto.md`. In the route's line, replace
  "PageHead (`/og/home.png` until S5d)" with "PageHead (`/og/serial-monitor.png`)".
- [PhoneSheets.tsx](../../components/Serial/PhoneSheets.tsx) (8 kB, S5d1): below 768 px, `useSerialSheets({ phone,
  leftOpen, rightOpen, setOpen })` → `{ open, size, part, setSize, close, toggle(id, part?) }` (one sheet at a time,
  focus to `[data-sheet-title]` and back, Escape), `SheetHead` (`serial-sheet-head|size|close-<left|right>`,
  `sheetAfterSwipe`), `PhoneNav` (`serial-phone-nav`, `serial-nav-ports|loggers|inspector`); SerialShell sets
  `data-sheet`, `data-sheet-size` and `data-mode="phone"` and wraps the left slot in `.sheetBody`
  ([SerialPhone.module.css](../../styles/SerialPhone.module.css), also the lazy parts' note).
- [lazy.tsx](../../components/Serial/lazy.tsx) (5 kB, S5d1, D234): `next/dynamic` parts — `PortInspector`,
  `LoggerEditor`, `TileInspector` (note `serial-lazy-loading[data-part]` after 150 ms), `TermMenu`, `SessionReview`,
  `MacroEditor`, `ColoursPop`, `MarksPop` — and `usePreloadParts()` (idle fetch). New files split out for it:
  [SessionReview.tsx](../../components/Serial/SessionReview.tsx) (from SessionUi.tsx; mounted while `ss.review`),
  [MacroEditor.tsx](../../components/Serial/MacroEditor.tsx) (from MacroRow.tsx),
  [ReadingPops.tsx](../../components/Serial/ReadingPops.tsx) (`ColoursPop`, `MarksPop`, from ReadingTools.tsx). U1b adds `FindBar`, `FilterBar` (FindBar.tsx) and `MacroRow` (D388).
- Words: lib/ui/i18n/serialPhone.ts + serialPhoneNb.ts (`serialPhone.*`), the Norwegian by `registerI18nNbLoader`.
- Harness: [ui-phone.mjs](../../scripts/harness/serial/ui-phone.mjs) (area `phone`),
  [ui-offline.mjs](../../scripts/harness/serial/ui-offline.mjs) (area `offline`),
  [check-bjs.mjs](../../scripts/harness/serial/check-bjs.mjs) (area `bjs`, `measureBjs`, `checkBjs`, `B_JS_KB`).
- S5d3, links, storage and saved logs: `useSession.ts` gains `openLink`, `copyLink`, `trialReview` (a file and a link
  share the session's checks), the `#cfg=` hash on load and on `hashchange`, cleared when the review closes;
  `SessionUi.tsx`'s `SaveMenu` gains Copy settings link and Open a saved log…; `useLogFile.ts` (`useLogFile().open`; since U3b the reading is `logRead.ts`); `useLogs.ts` gains `openInTab` (since U3b `kept`) and registers the storage manager's hook (`setKeptHook`);
  `LogsPanel.tsx` rows gain Open; `types.ts` `SourceEntry.kind` `'file'`; `SerialWait.tsx` `files.read`;
  `components/UI/StorageExtras.tsx` in `SettingsModal.tsx`'s Data tab; `lib/ui/storageExtras.ts` (`EXTRA_STORES`,
  `ExtraStore`, `ExtraStoreView`); `lib/ui/storageManager.ts` groups `serial.`; words `lib/ui/i18n/serialFiles.ts` + `serialFilesNb.ts` and
  `serialFilesStore.ts` (registered by `i18nRegister/serialFilesStore.ts`, imported by keptStore.ts).
  lib: `page/linkApply.ts` (`linkOf`, `sessionOfLink`, `LinkShown`), `page/logStore.ts` (`store`, `SERIAL_KEYS`: the Data
  tab's entry, made by the shared `keptStore` since L6), `logfile.ts` (`LogTimes`,
  `logKindOf`, `splitFields`, `LOG_EXTENSIONS`), `worker/fileSource.ts` (`FileSource`, `FILE_SLICE`); protocol
  `SourceSpec` `file`; `readingSettings.portKey` `file:`; `view/time.ts` NaN times blank. Tests
  `page/linkApply.test.ts`, `logfile.test.ts`. Harness `ui-link.mjs` (area `link`),
  `ui-files.mjs` (area `files`).


## Review fixes (S6c1, S6c2)

- Under the shell: `useSerialLayout.ts` also exports `serialModeFor` (1024 px and up is 'wide', D301), `LeftPart`, and
  returns `leftPart`, `setLeftPart`, `showLeft(part)` (D300). `SerialStatusLine.tsx` takes `loggers` and `onLoggers`
  (the "N loggers running" chip, D298). `StartScreen.tsx` takes `onOpenLog` (D299). `counts.ts` (S6c2): `lineCount(t, n)`
  for every "N lines" message (D296).
- Under S5d1's phone part: `PhoneSheets.tsx`'s `useSerialSheets` takes `part`/`setPart` from the layout; the left pane
  carries `data-part`, and SerialPhone.module.css hides the other part and the Inspector's hide icon below 768 px, and
  puts the title bar in one row (D300, D302; two rows since U1a, D348).
- Styles: `Serial.module.css` `.tbOn` (pressed toolbar toggles, D295), `.tbText`/`.tbCount` (toolbar texts that give
  way below a 1180 px toolbar), `.saveGroup` (sticky Save ▾, D297), `.startOpen`, `.rateChip`, `.portChip`,
  `.statusName`, `.statusSettings`, `.runDot`.
- Harness: `ui-shellfix.mjs` (S6c2's rows in areas start, send, connect and phone).
- S6c1, review fixes (D280–D293): `useReading.ts` `seedExample` sets up an example's loggers and tiles on its first
  open, one undo entry with its colour rules (lib `page/exampleSeed.ts`: `exampleSetup`, `presetSpec`, `readSeen`,
  `writeSeen`, `EXAMPLES_SEEN_KEY` = `serial.examplesSeen`, test `exampleSeed.test.ts`); `LoggerEditor.tsx` marks the
  preview's last lines (`MarkedRow`; `lib/logging/page/loggerPreview.ts` `markLines`, `MarkedLine`), closes on Escape, drops the
  kind word the name says; `portLabel`, `countText`, Record off on a saved log's tab
  (`useLoggers.isFile`); `SerialTool.tsx` clears the selection and follows after "Log this value" and drops a
  message on a language switch; `suggest.ts` `unitOf` and `RuleSuggestion.unit` (`suggestedEntry` puts it on the
  capture); `macros.ts` `freeKey` from F2; `values.ts` `hasValuesLogger` takes regex loggers; `keptStore.ts` lists
  `serial.examplesSeen`. Harness: `openArea({ examples })`, `runLoggersS6c1` in `ui-loggers.mjs`, two rows in
  `ui-values.mjs`.

## Long lines and the key map (S6d1, S6d2)

- [terminalLayout.ts](../../components/Serial/terminalLayout.ts) (5.5 kB, S6d1): `TermLayout` (a source's map: bounds, visual bounds, `toV`/`toBase`, k of a row with its bar, the open line's rows, `check`, `relayout`), `LayoutState`. terminalView.ts gains `setWrap`, `wrapping`, the sideways scroll (`--se-sx`, `--se-vw`, `--se-vh`, `.content`), the map in the frame, the hit test and the pill; `RowEl.k`; `pickButton.ts` places by the part row. Toolbar `serial-wrap`, View ▾ `serial-wrap-auto`. Harness: `ui-wrap.mjs` (area wrap).

Key map and the Inspector’s reading sections (S6d2):

- `lib/serial/page/keyMap.ts` (`KeyGroup`, `KeyEntry`, `KEY_GROUPS`, `KEY_TABLE`, `keyName`, `opensKeyMap`; test
  `keyMap.test.ts`): every key of the page, the one list the key map shows (D320). `components/Serial/KeyMap.tsx` (the
  dialog, lazy part `KeyMap`; `styles/SerialKeys.module.css`; the plotter's `useDialogFocus`), `useKeyMap.ts`
  (`useKeyMap(typingTerminal)` → `{ open, show, close }`, `takesText(el)`; `?` on the window's capture phase, D321).
  `SerialTitleBar.tsx` takes `keys: { open, onOpen }` (the Keys button, `serial-keys-button`). Words
  `lib/ui/i18n/serialKeys.ts` + `serialKeysNb.ts`, registered by `lib/ui/i18nRegister/serialKeys.ts`, imported by
  KeyMap.tsx (the part); `keyMapKey.ts` holds
  `opensKeyMap` apart from the table, for the first load.
- `InspectorFrame.tsx` (head, ×, Escape, focus in and back; D323; in `components/Logging/` since L10), `RulesInspector.tsx` (Inspector › Colour
  rules, lazy part `RulesInspector`, `serial-rules`; D727: a rule turned off as too slow says so there, `serial-rule-slow`, with Turn on again, `serial-rule-resume`; useReading.ts holds the one `ruleSet` of both terminals, `slowRules` and `resumeRule`), `MacroEditor.tsx` (Inspector › Macro, lazy part `MacroEditor`,
  `serial-macro-editor`); `styles/SerialInspect.module.css`. `useReading.ts` returns `rulesOpen`, `setRulesOpen`,
  `inspectTick`; `ReadingTools.tsx` takes `rulesShown`; SerialTool.tsx's Inspector tabs since U1b: Port, Logger, Tile, Colours, Macro (D380).
- `SerialStatusLine.tsx` takes `state` (D324).
- Harness: `ui-keys.mjs` (area `keys`).
- S5d1’s lazy parts: `ColoursPop` is gone (ReadingPops.tsx holds `MarksPop` only); `RulesInspector` and `KeyMap` are lazy parts too.

## The title bar's tabs, Start and the folds (U1a)

- `SerialTitleBar.tsx` takes `start: { shown, onStart }`, `view`, `onView` (PillTabs `serial-ws-*`; Start `serial-start-button`, D354); `SerialViews.tsx` (the Guide since U4b); SerialShell takes `view` (the other tab's view over the Monitor, `#serial-ws-panel-monitor` inert and hidden, D347), sets `data-view`, closes the phone's sheets on another tab and stops Escape there (D349, D353).
- `useSerialLayout.ts` returns `view`, `setView`, `folded`, `setFold`; `showLeft` unfolds; exports `monitorShown()` (D349). lib `page/layoutExtras.ts` (`SerialView`, `SERIAL_VIEWS`, `FoldPart`, `LayoutExtras`, `DEFAULT_EXTRAS`, `parseExtras`, `withExtras`; test `layoutExtras.test.ts`, D356).
- `SectionFold.tsx` (`FoldHead`, `PortsLights`, D350, D351; `LoggersLight` in `loggerHost.tsx`); `lightTimer.ts` (`onLightTick`, `LIGHT_MS`, `LIT_MS`, D352); `PortsPanel.tsx` and `LoggersHead` take `folded`, `onFold`; `PhoneSheets.tsx`'s `useSerialSheets` takes `onShowPart` (D353).
- Styles: Serial.module.css `.views`, `.monitorView`, `.wsView`, `.wsHead`, `.wsNote`, `.startBtn`, `.foldable`, `.foldBtn`, `.foldCaret`, `.foldTitle`, `.foldSummary`, `.foldCount`; SerialPhone.module.css's title-bar rule (two rows, D348). Words `serial.shell.start*`, `serial.ws.*`, `serial.fold.*` in serial.ts + serialNb.ts (`serial.shell.examples*` gone).
- Harness: `ui-u1a.mjs` (rows in areas start, connect, loggers, keys and phone).

## Loggers without a port and several captures (U2a, engine)

- lib: the entries and their plan are in `lib/logging/page/loggers.ts` (L9a), `waitingFor` in `page/modelPlan.ts`; tests `loggerPorts.test.ts`, `oldForms.test.ts` with `oldFormsFixture.ts` (HEAD f1a4ff0e's sessions, links and kept setups). useLoggers.ts and useValues.ts read the list; the editor's capture rows are U2b's.

## The right sidebar's tabs (U1b)

- `RightTabs.tsx` (`RightTabBar`: the site's PillTabs `serial-rt-*` in the studio's panel tabs look, tabs `serial-rt-<port|logger|tile|colours|macro>`, `data-sheet-title` on the shown tab in the phone's sheet head; `RightPane`: the column `serial-right-tabs` with `data-tab`, the head `serial-rt-head`, the panel `serial-rt-panel-<tab>`, the focus moved to the tab shown in a closed part's place; D380, D382, D385). `SerialTool.tsx` lists the tabs with content, `shownTab` picks the shown one, mounts only its part (`rightPart`), selects a tab on each opening (`openLogger`, `openTile` as useLoggers' and useValues' `openInspector`; ports' `openInspector`, a port row, the status line's port chip; `rd.inspectTick` with `rd.inspectWhat` during render) and brings back a kept Colours on load (D381, D383, D387).
- lib `page/layoutExtras.ts` gains `RightTab`, `RIGHT_TABS`, `shownTab`, `LayoutExtras.rightTab` (tests in layoutExtras.test.ts); `useSerialLayout.ts` returns `rightTab`, `setRightTab` and writes nothing until the kept layout is read into the state (`ready`).
- `useReading.ts`: Colours and a macro's section open at once; `inspectWhat` ('colours' | 'macro'); `setRulesOpen(on, show = true)`. `InspectorFrame.tsx` moves the focus into its section only when an opener outside the tab list has it (D384). `PhoneSheets.tsx`'s `SheetHead` takes `tabs` (in the title's place) and `SerialShell.tsx` takes `rightTabs` (D386).
- `lazy.tsx` gains the parts `FindBar`, `FilterBar` (FindBar.tsx) and `MacroRow` (D388); SerialTool mounts the find bar only while open, the filter bar only while shown, the macro row with a source.
- Styles: Serial.module.css `.rtPane`, `.rtBody`, `.rtHead`, `.rtSheet`, `.rtList`, `.rtTab`. Words `serial.rt.*` in serial.ts + serialNb.ts.
- Harness: `ui-u1b.mjs` (rows in areas loggers, keys and phone; `tabsOf`); ui.mjs's `also` runs every part of an area even after a throw; ui-phone.mjs's drag row starts on the sheet's grip strip.

## The editor's captures and Port field (U2b)

- `LoggerCaptures.tsx` (in `components/Logging/` since L5a; the Captures section: rows, each capture's preview, the columns list with pins, Keep the last value; also the editor's `Section`, `Field`, `MarkedRow`, `whereText`), loaded with the editor; `SerialLoggerEditor.tsx` has the Port field (`PortField`) and picks a port for a logger made with no port shown (D395–D406).
- lib `captureEdit.ts` and `loggerPreview.ts` (`previewCaptures`, `LoggerPreview.caps`) in `lib/logging/page/`, `lib/serial/page/portChoices.ts` (`portChoices`, `profileKey`, `defaultChoice`; test `portChoices.test.ts`).
- `useLoggers.ts`: `Draft.ask`, New logger and Record with no port, the move in `saveDraft` (one undo entry, `serialLoggers.undo.move`), `sources` and `profiles` on its API. + and Record are on with no port.
- Harness `ui-u2b.mjs` (`u2bLoggers`, area `loggers`).

## The Logs view (U3a, U3b)

- `LogsView.tsx` (lazy part `LogsView`: the browser with the folder line and the tree `serial-logs-list` of `TreeRow`s, `serial-logtree-day`, `serial-logtree-logger`, `serial-log-row` with `data-row` = `<session>/<journal id>`; the delete question `serial-logdel-*`; module memory `kept`, D425) and `LogDetails.tsx` (`LogFacts`, `LogFileActions`, `rowName`, `LiveCounts`, `useRowCounts`, `stampText`); D420–D429.
- The tree as data is `lib/logging/page/logTree.ts` ([map](../logging/modules.md#its-saved-logs)) since L6.
- `LoggersPanel.tsx` takes `onLogs` (the line `serial-logs-open`) and shows `ReconnectBar` under its section; `LogsPanel.tsx` is gone; `SerialViews.tsx` is the Guide's only.
- Words `serialLogView.ts` + `serialLogViewNb.ts` (`lib/ui/i18nRegister/serialLogView.ts`); `serialLogs.open*` in serialLogs.ts. Styles `SerialLogView.module.css`; Loggers.module.css `.logsLink`.
- Harness `ui-u3a.mjs` (`u3aLogs` in area logs, `u3aPhone` in area phone; `openLogs`, `toMonitor`, `pickLog`, `logAct`, `seedFive`).
- U3b, the tabbed reader (D460–D469): `LogTabs.tsx` (the tab strip `serial-logtab` / `serial-logtab-close`, the panel `serial-logtab-body` with the head `serial-logview-details` (`data-key`, `data-status`, `data-phase`), the phone's picker `serial-logtab-pick`, Details `serial-logtab-facts`, Keep open, the notes `serial-logtab-writing` / `-stopped` / `-cut` / `-failed` / `-note`, Reload `serial-logtab-reload`, the progress `serial-logtab-progress`, the Monitor's FindBar, FilterBar and Terminal), `logViewer.ts` (the tabs' store outside React: `viewer`, `openLog`, `reloadLog`, `keepLog`, `showLog`, `closeLog`, `stopLog`, `setFilters`, `setTop`, `setDetails`, `TabRun`; sources `log-<n>-<t>`), `useLogReading.ts` (find and filters of the shown tab as `FindHost & FilterHost`), `logRead.ts` (`readLog`, `openFile`: S5d3's reader, loaded on first use by `useLogFile.ts`, which keeps `logReader` and `open`).
- lib `page/logTabs.ts` (`openTab`, `keepTab`, `showTab`, `sizeTab`, `closeTab`, `tabMove`, `MAX_TABS`, `MAX_BYTES`; test `logTabs.test.ts`); a log being written is read by the client's `readOpen` (`canReadOpen`), which `logViewer.ts` gets through `useLogs`' `client` (L3b, BL612).
- `useLogs.ts` `kept(row)` (was `openInTab`); `FindBar.tsx` exports `FindHost`, `FilterHost`; `Terminal.tsx`'s menu offers "Log this value" only where the view's `picks` is on; `LogsView.tsx` takes `rd`, `wrap`.
- Harness `ui-u3b.mjs` (`u3bLogs` in area logs, `u3bPhone` in area phone).

## DTR, RTS and Pause on the port rows (U4a)

- `PortsPanel.tsx`: the row's DTR and RTS toggles (state from the light tick, `sig`) and Pause/Resume, the paused row (`data-paused`, `pp.pausedDot`). `PortInspector.tsx`: Signals for examples, the Reading row. `usePorts.ts`: `paused`, `pause`. `SerialStatusLine.tsx`: `paused`. `useLoggers.ts`: `paused` in `sourceFor` (D442).
- Harness `ui-u4a.mjs` (`u4aConnect`, `u4aLoggers`, `u4aKeys`, `u4aPhone`).

## The Guide and the tiles' loggers (U4b)

- `SerialViews.tsx` (lazy part `SerialViewPanel`: the Guide, `GUIDE` sections, `rich` markup, `ShellSketch`, `TileSketch`, `SignalsTable`, `KeyTable`; prop `onKeys`; test ids `serial-guide-toc`, `-toc-btn`, `-toc-link`, `-section`, `-signals`, `-keys`, `-keymap`, `-fig-shell`, `-fig-tile`; D480–D490). Words `serialGuide.ts` + `serialGuideNb.ts` (`lib/ui/i18nRegister/serialGuide.ts`; serialViews words removed). Styles `SerialGuide.module.css`.
- `ValuesStrip.tsx`: a value tile's title `serialValues.tileOf`, prop `tileShown` (D487). `TileInspector.tsx`: Comes from first (`serial-ti-from`), `serialValues.ins.loggerGone`. `useValues.ts`: `select` and `editLogger` leave the other tab open (BL607, D486).
- Harness `ui-u4b.mjs` (`u4bGuide` in area guide, `u4bValues` in values, `u4bLoggers` in loggers).

## The right sidebar's toggle (V0)

- Under "The right sidebar's tabs (U1b)" or a new section "The right sidebar's toggle (V0)": `SerialToolbar.tsx`
  takes `save` (Save ▾, SessionUi's `SaveMenu`) and `right` (`{ shown, has, onToggle }`, left out on a phone) and
  draws `PanelToggle` (`side` Left: `serial-toggle-left`; Right: `serial-toggle-right`, after Save ▾ in the sticky end
  part `serial-tb-end`); `icons.tsx` has `IconPanelSide` (no `IconPanel`); PortInspector, LoggerEditor, TileInspector and InspectorFrame
  render nothing while hidden and take no `onOpen` (InspectorFrame no `t`); `SerialShell.tsx` gives a hidden sidebar
  no column or splitter (`rightGone`, `rightHidden`). Styles: Serial.module.css `.tbEnd` (was `.saveGroup`);
  SerialPorts.module.css `.railRight` gone. Words `serial.shell.showRight`/`hideRight`. Harness: `ui-v0.mjs` (areas
  loggers and phone), `ui-lib.mjs` `showRight`.
- `SerialToolbar.tsx`'s `TbBtn` draws Wrap, Freeze, Copy and Clear; the words `serial.ports.close`/`remove` (unused) are gone.
- In "Review fixes (S6c1, S6c2)": SerialPhone.module.css no longer hides the Inspector's hide icon (there is none);
  `.saveGroup` is now `.tbEnd`.

## The page on the captures model (V2a)

- `modelLoad.ts` (`loadModel`, `model`, `modelHub`, `Model`: lib/serial/page/model.ts loaded once the page is up, the
  hub's `adopt` done before the promise resolves; wait kind `model`, D560). `SerialTool.tsx` makes the hub without the
  tiles codec, binds it (`modelHub`), loads the model on mount and hands `seedExample` the model; `LoggerEditor` takes
  `captures`, `TileInspector` takes `lo`, `ValuesStrip` takes `canAdd`.
- `useLoggers.ts`: `reconcile` plans through the model (`planned`, `feeds`, `blocked`); `commit` puts loggers with
  captures of their own in the model (D562); `Draft.add`; the preview runs `draftSpec`; `saveDraft` commits
  `savedParts` (captures, logger, pinned tiles: one undo entry); `logValue` through `logValueDraft` (D563);
  `renameValue`; API `tileFeed(tileId)`, `blocked`, `renameValue`; `__serialLoggers.planned()`/`feeds()`.
- `useValues.ts`: tiles of a port and a value (`StripTileSpec`); the board reads `lo.tileFeed` and `noteOf` (waits for
  its port, no such value, no match yet); `setPort`, `setValue`, `addTile`, `editCapture`, `togglePin`/`pinned` by value
  and the logger's port, `take` (the offer: `offerParts`, D569), `captures` on the API. `tileBoard.ts` keeps a tile's
  statistics while its port and value stay; `noteOf` replaces `hasLogger`.
- `ValuesStrip.tsx`: "+ Tile" (`serial-values-tile`, D565), the title names value and port, colour from a logger of the
  port picking the value. `TileInspector.tsx`: `TileFrom` (Comes from `serial-ti-from[data-port][data-value][data-capture]`, D730's note `serial-ti-every` when a logger of the port with steps picks the value, and `serial-le-pin-every` in LoggerEditor.tsx at the pin,
  `serial-ti-waits`, Port `serial-ti-port`, Value `serial-ti-pick`, "Edit the capture" `serial-ti-logger`).
  `PortSelect.tsx` (the Port field's grouped list, for the logger editor's PortField too). `captureText.ts` and `LoggerCaptures.tsx` are in
  `components/Logging/` since L5a: `ValuesSection` (`serial-le-values`,
  `serial-le-value[data-value]`, `serial-le-rename`, `serial-le-rename-input`, `serial-le-everyline`) and
  `CapturesSection`'s `adding`/`offset`; `stateText(…, missing)` (state `blocked`, D567).
- `useReading.ts`: `seedExample(id, dev, model)` (captures, loggers, tiles and rules one undo entry);
  `useSession.ts`: the part `captures`, Open awaits the model.
- Words: `serialValues.waits`, `noValue`, `addTile`, `addTileTitle`, `undo.tile`, `undo.port`, `undo.value` (first
  load); `serialValues.ins.from`, `noValue`, `portField`, `portOther`, `value`, `editCapture` (serialTile);
  `serialLoggers.state.blocked`, `undo.rename`; `serialLoggers.ed.secValues`, `noValues`, `noPicks`, `addCapture`,
  `addCaptureHint`, `rename`, `renameTitle` (serialLoggerEd).
- Harness: `ui-v2a.mjs` (`v2aValues` in area values, `v2aSession` in area session); rows in ui-loggers.mjs,
  ui-values.mjs and ui-u4b.mjs read tiles by port and value; `lib.mjs`'s `compileDevices` compiles with lib/serial
  as its root; bench-loggers.mjs row "V2a: ten tiles on one port, a watch per capture".

## The Captures section and "Used by" (V2b)

- `CapturesPanel.tsx` (first load: the section `serial-captures[data-folded]` between Ports and Loggers, its fold
  `serial-captures-fold` with the count `serial-captures-count`, "+" `serial-capture-new` calling `openCapture(null)`,
  the empty line; D570). `CaptureRows.tsx` (lazy, `CaptureRows` in lazy.tsx, preloaded at idle): rows
  `serial-capture-row[data-id][data-kind]` with `serial-capture-open` (`openCapture(id)`), `serial-capture-text`,
  `serial-capture-delete`; values `serial-capture-value[data-value]` with `serial-capture-reading` (`latestReading`:
  tile watches, then loggers of the port shown, every 250 ms into the DOM, D576), the unit and `serial-capture-pin`;
  `serial-capture-usedby` with links `serial-capture-use[data-kind=tile|logger][data-id]` (`v.select`, `lo.edit`); the
  question `serial-capture-remove-dialog` (`-text`, `-cancel`, `-go`; D575). Styles `styles/SerialCapList.module.css`,
  `.capsPanel` in Loggers.module.css, the Ports sheet hides it in SerialPhone.module.css (D576).
- `SerialTool.tsx`: `openCapture(id | null)` (V3a: opens Inspector › Capture, modules-page-2.md; it also sets
  `window.__serialCaptureOpened`, D571), passed to the rows, `TileInspector` (`FromText`: "Comes from" with
  `serial-ti-capture`) and `LoggerEditor` → `ValuesSection` (`serial-le-capture[data-capture]`). `layoutExtras.ts`:
  `FoldPart` `captures`.
- Model (lib/serial/page): `exampleSeed.ts` `exampleModel` (the presets' step captures, D572) used by model.ts
  `exampleParts`; model.ts `deleteCapture` (D574). Tests: exampleModel.test.ts (bytes against the rules on each
  device's own output, the GPS without a fix, shared and renamed values, the delete).
- Words: `serial.caps.*`, `serial.fold.captures`, `serial.fold.captures1` (first load, serial.ts); `serialCaps.*` in
  `lib/ui/i18n/serialCapsList.ts` / `serialCapsListNb.ts`, registered by `lib/ui/i18nRegister/serialCapsList.ts`.
- Harness: `ui-v2b.mjs` (`v2bValues` in area values, `v2bPhone` in area phone).
- BL856 to BL858 (D732–D734, [notes-BL856.md](notes-BL856.md)): [patternFind.ts](../../components/Serial/patternFind.ts) (2 kB): `PatternFind`, a find's marks from a worker, loaded on the
  first pattern that could run away; `useReading.ts` and `useLogReading.ts` have one each; their `RanAway`, `findAgain` and `filterAgain` are for `FindBar.tsx`'s `Stopped` (`serial-find-stuck`,
  `serial-filter-stuck`, each with `-again`). `feedRules` gives `ColorRuleSet` its `PatternMarks`. `seedExample`'s body is `openExample` in `lib/serial/page/model.ts` (B-JS).
  Harness: `ui-bl856.mjs` (areas find, rules, perf).
