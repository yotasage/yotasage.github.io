# Serial monitor: module map, the page (part 2: V3a on)

Part 1, [modules-page.md](modules-page.md), has the route, the shell and every part up to V2b; this part goes on from
the capture builder (V3a), started because part 1 neared 36 kB. The engine, worker and harness are in
[modules.md](modules.md).

## The capture builder and Inspector › Capture (V3a)

Decisions D580–D589 in [decisions-build-7.md](decisions-build-7.md); notes in [notes-V3a.md](notes-V3a.md). Since step L10 of the engine's
move the builder and its parts are in `components/Logging/` ([map](../logging/modules.md#a-pages-parts-componentslogging),
[notes](../log-hub/notes-L10.md)); the test ids and words below are as they were.

- `components/Serial/SerialCaptureBuilder.tsx` (lazy, `CaptureBuilder` in lazy.tsx with its 150 ms wait, preloaded at idle): the serial
  monitor's side: the shown port's last 200 lines, Apply with the tiles as one undo entry (`applyCapture`, `commitParts`), "Used by" with
  tiles, the terminal's marker while shown, and the Guide's part for `?` (`GUIDE_ID`).
- `components/Logging/useCaptureEdit.ts` (first load): the builder's ask (`{ id | null, pick?, n }`) and draft
  (`CaptureDraft`: the capture, `isNew`, `base`, the sample, `prior` for Edit's undo) kept on the page, so a draft
  outlives its tab; `openCapture(id | null, pick?)` selects the tab. SerialTool.tsx: `cap = useCaptureEdit(...)`,
  `openCapture` (also sets `window.__serialCaptureOpened` for V2b's rows), `onCaptureValue`, the tab `capture` in
  `tabKey` while `cap.ask`, and `CaptureBuilder` as the right part; `useValues` gets `openCapture` for "Edit the
  capture" (`editCapture`: the tile's value's capture; TileInspector shows the button whenever the list has the value).
- `components/Logging/CaptureBuilder.tsx` (`serial-capture-builder` in the InspectorFrame,
  `serial-cb[data-capture][data-capture-kind][data-new]`): the ask
  turned into a draft (`suggestedCapture` for a pick), the draft following the list on undo and redo, the lines
  read every second and tried in a worker of the builder's own (`useLineTrial.ts`, BL854), the sample
  (`serial-cb-sample`, `serial-cb-mark`, the stepper `serial-cb-prev`/`-pos`/`-next`, `serial-cb-paste` with no port),
  Apply / Add to the list (`serial-cb-apply`), Revert, Cancel, Edit, Use, the Guide `?`. Props `layout` (`side` | `wide`) and `frame` for V3b's Captures view.
- `components/Logging/CaptureSteps.tsx`: `StepCards` (`serial-cb-step[data-kind]` with `serial-cb-kind`, the fields
  `serial-cb-text`/`-until`/`-n`/`-sep`/`-as`/`-digits`, `serial-cb-case`, ↑ ↓, `serial-cb-remove`, `serial-cb-help`,
  `serial-cb-step-err`, `serial-cb-leaves[data-ok][data-kept]`), "+ Add a step" `serial-cb-add`, `Marked`.
- `components/Logging/CaptureValue.tsx`: `ValueFields` (a row per value: `serial-cb-label` for pairs, `serial-cb-name`
  with `data-autofocus`, `serial-cb-name-err`, `serial-cb-unit`, `ModsList` with `serial-cb-addmod`, `serial-cb-factor`,
  whose typed text is kept while it is no value yet and replaced when the value changes from outside: `useTyped`, BL629;
  the result `serial-cb-result[data-text]`, "Used by" `serial-cb-used` with `serial-cb-used-tile` / `-logger`).
- `components/Logging/CaptureRegex.tsx`: `RegexSection` ("As a regular expression", `serial-cb-regex-head`, the regex
  `serial-cb-regex` with the pointed piece marked, `serial-cb-explain` loading lib/logging/page/explain.ts,
  `serial-cb-pieces` / `serial-cb-piece[data-key]`, `serial-cb-edit`), `RegexField` (`serial-cb-pattern`,
  `serial-cb-pattern-err`), `Examples` (`serial-cb-examples`, `[data-example]`, `serial-cb-use`).
- The terminal: `terminalView.ts` `setMarker(marks | null)` (BL854: a `LineMarks`, whose answers come from the builder's worker); `terminalRows.ts` asks it for
  drawn text rows only (`askMarks`) and draws the `serial-cap` highlight; every highlight's name carries the CSS module's prefix
  (`<hash>_serial-sel`, `-find`, `-cur`, `-cap`, D589). `Terminal.tsx`: the selection's bar `serial-pick-bar` with
  `serial-log-value` and `serial-capture-value` (placed by pickButton.ts as one element); `TermMenu.tsx`:
  `serial-menu-capture-value`.
- Styles: `styles/CaptureBuilder.module.css` (the Inspector's look, `data-wide` side by side);
  `.pickBar` in SerialSelect.module.css; `::highlight(serial-cap)` in SerialTerminal.module.css.
- Words: `serialCapture.b.*` in lib/ui/i18n/serialCapture.ts / serialCaptureNb.ts (lazy, D332); first load:
  `serial.rt.capture`, `serialPhone.loading.capture`, `serialSelect.captureValue`, `serialSelect.captureValueTitle`.
- Harness: `ui-v3a.mjs` (areas values, phone, perf), `ui-bl854.mjs` (values, perf).

## The logger's Values and row (V4)

Decisions D600–D609 in [decisions-build-7.md](decisions-build-7.md); notes in [notes-V4.md](notes-V4.md).

- `components/Serial/LoggerEditor.tsx`: Format (format, time) now before **Values and row** (`serial-le-capture`):
  `ValuesSection` or, for a logger with captures of its own (D551), `CapturesSection`, then `RowSection`; `rowOf`
  gives the row's names (`rowValues`) and V1b's check (`checkLoggerValues`, `serial-le-row-problem`). The preview's
  file lines (`serial-le-head[data-skipped]`, `serial-le-skipped`) are the header and the newest rows (D605).
- `components/Logging/LoggerCaptures.tsx`: `ValuesSection` with "New capture…" (`serial-le-new-capture`, the wait note
  `serial-le-new-waits`; D601), ticks through `pickValues`; `CapturesSection` without "Keep the last value".
- `components/Logging/LoggerRow.tsx` (lazy, with the editor): `RowSection` (`serial-le-row`); CSV and JSON chips
  (`serial-le-row-cols`, `serial-le-col[data-column][data-header]` focusable, Alt+← Alt+→ move, Delete removes, with
  `serial-le-col-left`/`-right`/`-remove` and a value's `serial-le-col-header`), "+ Add a column…"
  (`serial-le-col-add`), the shared-header note `serial-le-col-shared`; text: `serial-le-text-kind` (line | template),
  `serial-le-template`, its "+" `serial-le-template-add`, `serial-le-template-bad`, `serial-le-template-unknown`;
  `serial-le-when` with `serial-le-every` for the timed choices and `serial-le-onchange`; `columnWord`.
- `components/Serial/useLoggers.ts`: `Draft.waitFor` and `awaitCapture()` (D601), the effect that ticks the values of
  the capture the list gains while a draft waits (through `model().pickValues`).
- Words `serialLoggers.row.*` and `serialLoggers.ed.newCapture*`, `.skipped` in `lib/ui/i18n/serialLoggerEd.ts` and
  `serialLoggerEdNb.ts`; styles `.rowSec`, `.chips`, `.chip`, `.chipName`, `.chipHead`, `.chipBtn`, `.plusSel` in
  `styles/Loggers.module.css`.

## The Captures view (V3b)

- `components/Serial/CapturesView.tsx` (lazy part `CapturesView` in lazy.tsx, preloaded at idle):
  `serial-view-captures[data-pane]` (`#serial-ws-panel-captures`), the list `serial-capview-list` with
  `serial-capview-count`, `serial-capview-new` and the rows (V2b's `CaptureRows` element, cloned with `selected`,
  `toMonitor`, `bodyId="serial-capview-body"`), the builder `serial-capview-main` with `serial-capview-back` and
  `serial-capview-title`; Used by links go to the Monitor (D593). Styles `styles/SerialCapView.module.css`.
- `components/Logging/CaptureLines.tsx` (with the builder): `shownLines`, `marked`, `CaptureLines`
  (`serial-cb-lines`, `serial-cb-line[data-line][data-ok][data-selected]`, `serial-cb-line-value`,
  `serial-cb-line-mark`); CaptureBuilder.tsx wide: the lines, the examples always, Use on a listed capture starts a
  new one, the intro `serial-cb-intro` with no capture open; CaptureBuilder.module.css `.lines`, `.line`, `.lineText`,
  `.lineValue`, `.intro`, the stacked split below 1280 px.
- `CaptureRows.tsx`: `selected`, `toMonitor`, `bodyId`. SerialTool.tsx: `capB(wide?)`, the view in SerialShell's
  `view` slot, Inspector › Capture empty while the view shows, `openCaptureTab` leaves the sidebar alone there.
- lib `page/layoutExtras.ts`: `SerialView` and `SERIAL_VIEWS` with `captures`. Words: `serial.ws.captures` (first
  load), `serialCapture.v.*` (lazy).
- Harness: `ui-v3b.mjs` (`v3bValues` in area values, `v3bPhone` in area phone); ui-u1a.mjs's tab keys.

## The Guide's chapter on captures (V6a)

- `GuideFigures.tsx` (V6a): the Guide's figures F1–F5 (`FlowFigure`, `StepsFigure`, `UsesFigure`, `LatestFigure`,
  `RegexFigure`; test ids `serial-guide-fig-flow|steps|uses|latest|regex`, `serial-guide-f2-line|step|left|value`,
  `serial-guide-f3-tile`, `serial-guide-file` with `data-format`, `serial-guide-f5-regex|piece`), drawn by
  `SerialViews.tsx`'s `fig:` blocks; `h:<part>` blocks are the chapter's part headings. Words `serialGuide.captures.*`
  and `serialGuide.fig.*`; styles in `SerialGuide.module.css` ("the chapter's figures").
- Harness `ui-v6a.mjs` (`v6aGuide` in area guide, `v6aPhone` in area phone); `ui-u4b.mjs`'s section list names the
  chapter.

## The third feedback (W1)

- Selection and find colours (R33, D650): tokens `--se-sel`, `--se-sel-ink`, `--se-find`, `--se-find-ink`,
  `--se-find-cur`, `--se-find-cur-ink`, `--se-find-row` in `SerialTokens.module.css` (Light on `.serialRoot`, Dark and
  High Contrast in their theme blocks); `SerialTerminal.module.css` sets the inks for every theme but High Contrast;
  `terminalRows.ts` `highlights()` gives the selection's Highlight priority 1.
- Tiles that fit their value (R34, D651): `SerialValues.module.css` (no `max-width` on `.tile`, `.label` capped at
  150 px, `.val b` cut at 20ch); `tileBoard.ts` `put()` keeps `Rt.wide` (the most characters the value and unit parts
  showed) as their `min-width` in `ch`, and a value's whole text as its title past 20 characters.
- The compact Captures section (R35, D652): `CaptureRows.tsx` takes `compact` (one `<li data-testid=serial-capture-row>`
  per capture: `serial-capture-open` with `serial-capture-name`, and `serial-capture-delete`; no reading timer);
  `CapturesPanel.tsx` clones its `rows` with `compact: true`; the Captures view's clone is the full form. Styles
  `.line`, `.name` in `SerialCapList.module.css`. The delete question's title id comes from `useId` (D654).
- Units in square brackets (R36, D653): `LoggerCaptures.tsx` (columns and values), `TileInspector.tsx` (value list),
  `lib/logging/logger.ts` `resolveColumns` (CSV header), `lib/logging/page/loggerPreview.ts` (finds a column by
  `name [`).
- Harness `ui-w1.mjs` (`w1Select` in area select, `w1Values` in area values, `w1Phone` in area phone); `ui-v2b.mjs`
  checks the full rows in the Captures view and the Monitor's compact row for opening a capture.

## Closing the terminal (W6)

- `SerialTitleBar.tsx`: no Start (D700); takes `onMonitor`, given to the Monitor tab as `onClickCapture` through
  PillTabs' `tabProps`, so the tab shows the terminal also while it is the chosen tab (D703).
- `Terminal.tsx`: `onCloseView`; the head `serial-term-head` (`.head` in SerialTerminal.module.css) holds the tabs
  (`serial-tabs`, now from one source on) and, outside their scroll, the × `serial-term-close` (`.viewClose`, D701).
- `SerialTool.tsx`: `showStart` is the closed state (never in `serial.layout`, never undone, D705); the ×
  sets it, `backToTerminal` (Back, Escape) clears it and focuses `serial-scroller`, `onView` clears it whenever the
  Monitor is chosen (title-bar tabs, the Captures and Logs views' links); a port's row and `begin` clear it as before.
- `StartScreen.tsx`: over open ports, `.startBack` (Serial.module.css) at the top: "Back to the terminal"
  (`serial-start-close`, focused on open) and `serial.start.closeHint`; Escape through the latest `onClose` (D702).
- Words: `serial.term.closeView`, `serial.term.closeViewTitle`, `serial.start.closeHint` (serial.ts + serialNb.ts;
  `serial.shell.start*` removed); the key map's `startBack` (keyMap.ts, serialKeys*.ts, D704); the Guide's first
  minute (serialGuide*.ts `first.s1`, `first.s4`, `fig.title`) and howto.md step 4.
- Harness: `ui-w6.mjs` (areas start and phone); `ui-u1a.mjs`'s Start rows now use the ×; every other press of
  `serial-start-button` (ui-start, ui-offline, ui-u2b, ui-v2a, ui-v2b, ui-v3a, ui-v3b, ui-v4, ui-w1, ui-w2) presses
  `serial-term-close`.

## Port names of simulated devices (W2)

Decisions D660–D664; notes in [notes-W2.md](notes-W2.md). The lib lines are here because modules.md is near its 36 kB line.

- [simPorts.ts](../../lib/serial/simPorts.ts) (1 kB, W2): `SIM_PORT_NUMBERS`, `simPortName(device)` (`SCOM1`),
  `shownPort(key, kept)`, `deviceShort(t, device)`; tests `simPorts.test.ts` (names, kept forms, `{port}`) and `page/simPortsOld.test.ts` (old forms).
- logger.ts: `LoggerSet.sourceName(source, name)` (W2, D660); protocol.ts: `SourceOptions.name`; core.ts applies it.
- `usePorts.ts` opens real ports with their name and sends renames (`sent`, D660);
  `PortsPanel.tsx` row `serial-port-name` with `.devName` (D663); `PortSelect.tsx` lists examples as `SCOMn · short device name`.

## Several logs at once (W3)

Decisions D670–D677; notes in [notes-W3.md](notes-W3.md).

- W3 (R43, D670–D677): `LogsView.tsx` gains the selection of several (`kept.sel`, `kept.anchor`; TreeRow's `check`
  and `onCheck`; the checkbox `serial-log-check` / `serial-logtree-check` with `data-state`; the section's
  `data-multi`; the question's `data-n` and `serial-logdel-writing`); `LogSelection.tsx` (the panel or the phone's bar
  `serial-logsel` with `serial-logsel-count`, `-size`, `-writing`, `-busy`, `-delete`, `-download`, `-save`, `-clear`).
- lib `page/logPick.ts` (`shownFiles`, `pickRange`, `pickToggle`, `groupFiles`, `groupState`, `pickGroup`, `pickPlan`,
  `PickPlan`, `pickKeep`, `afterRemoveAll`, `KEPT_ONLY`; test `logPick.test.ts`).
- Harness `ui-w3.mjs` (`w3Logs` in area logs, `w3Phone` in area phone; joined to the areas after `AREAS` in ui.mjs).

## Own names (W5)

Decisions D690–D697; notes in [notes-W5.md](notes-W5.md).

- `components/Logging/LoggerRow.tsx`: `NamesInFile` (`serial-le-names`, label `#serial-le-names-label`, rows of
  `HeaderInput` `serial-le-col-header[data-column]`, `serial-le-col-header-bad`); the chip's `serial-le-col-head`
  (`→ header`); `TextRow` takes `headers` for `unknownNames`. Styles `.names`, `.nameLabel`, `.nameInput`, `.nameBad`
  in `Loggers.module.css`.
- `lib/logging/page/capturePlan.ts` `plannedSpec`, `loggerRow.ts` `unknownNames(template, names, headers)`,
  `loggerValues.ts` `checkEntryParts`: a template may name a value by the logger's own header (D692).
- `components/Serial/TileInspector.tsx` `NameField` (`serial-ti-name`, `serial-ti-label`), first in the body;
  `SerialValues.module.css` `.nameField`. `components/Serial/ValuesStrip.tsx`: double-click and F2 on a tile.
- `lib/serial/page/tileRename.ts` (W5): `askRename(id)`, `takeRename(id)`, `TILE_RENAME_EVENT`.
- `components/Logging/CaptureBuilder.tsx`: `serial-cb-noport` in the Value section and the intro.
- Tests `lib/serial/page/ownNames.test.ts`; harness `scripts/harness/serial/ui-w5.mjs` (`w5Loggers`, `w5Values`,
  `w5Phone`, hooked into areas loggers, values, phone); `ui-v4.mjs` fills the header by its new selector.

## The meter view (W4)

Decisions D680–D689; notes in [notes-W4.md](notes-W4.md); research in [notes-W4r.md](notes-W4r.md).

- State (first load): `lib/serial/settings.ts` `TilesSettings.meter?: true`; `lib/serial/page/tileMeter.ts` (`meterPatch`,
  `tilesPatch`: the last tile removed ends the meter in the same entry, `meterShown`: on, a tile, a port or log open);
  `components/Serial/useValues.ts` `setMeter(on)` (one undo entry, `serialValues.undo.meterOn`/`meterOff`) and
  `meter` (shown) on the API, `commit` through `tilesPatch`. Kept: `tilesCodec.ts` reads and writes `meter` (only
  when on), `model.ts` `keptParts` passes it; not in session files or links. Test `lib/serial/page/tileMeter.test.ts`.
- `components/Serial/ValuesStrip.tsx`: ▣ `serial-values-meter` (`aria-pressed=false`) at the row's end; with
  `v.meter` the section `serial-values[data-meter]` holds the lazy `TileMeter` with the same `Tile` `<li>`s.
- `components/Serial/TileMeter.tsx` (lazy, `lazy.tsx` `TileMeter`, wait `part="view"`, preloaded at idle): the box
  `serial-meter-view` (`data-cols`, `data-mf`, `data-multi`) from the strip's place down; head `serial-meter-head`,
  ▣ pressed `serial-values-meter`, `serial-meter-back`; grid `serial-meter`. `meterLayout`/`unitBelow` from
  `lib/studio/meterLayout.ts` (moved unchanged from `lib/fft/stripView.ts`, which re-exports them); widths from the value and unit parts' `min-width` (the board's, W1); a ResizeObserver and a
  MutationObserver of `style` re-fit; it sets `data-below` on long units and `data-port` on age lines (several ports).
  Escape (capture phase) and the reading keys' block are its own; it adds `.host` to the section.
- `styles/SerialMeter.module.css`: `.host ~ *` hides the stage's later children; `.meter`, `.head`, `.name`, `.toggle`,
  `.back`, `.grid`; the cards by `[data-testid=serial-tile]` and `[data-f=…]`; High Contrast's stale card.
- Words: `serialValues.meter`, `serialValues.undo.meterOn`, `meterOff` (serialValues*.ts, first load);
  `lib/ui/i18n/serialMeter.ts` + `serialMeterNb.ts` through `lib/ui/i18nRegister/serialMeter.ts` (the part's);
  `serialKeys.k.meterBack` with `keyMap.ts`'s `page.meterBack` (Esc).
- Harness `ui-w4.mjs` (`w4Values` in area values, `w4Phone` in area phone, `w4Keys` in area keys).
- B-JS (D688): the words only the find and filter bars, the macro row, Marks ▾, the macro editor and the colour rules read
  are `lib/ui/i18n/serialReadParts.ts` + `serialReadPartsNb.ts` (moved from serialSend*.ts, keys unchanged), registered
  by `lib/ui/i18nRegister/serialReadParts.ts`, which those five parts import.
