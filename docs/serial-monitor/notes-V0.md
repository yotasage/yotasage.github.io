# Notes from V0: the right sidebar's toggle in the toolbar (R23)

Step V0 of [feedback-2.md](feedback-2.md) ("The right sidebar's toggle (R23)"). Decisions D510–D515 (in "For the
coordinator to merge" below), no backlog items.

## What was built

- **The toolbar** also draws Wrap, Freeze, Copy and Clear through one helper `TbBtn` (words `serial.tb.<k>` and
  `<k>Title`, test id `serial-<k>`), for B-JS; their look and behaviour are unchanged.
- **The toggle** (`SerialToolbar.tsx`, `PanelToggle side="Right"`, `serial-toggle-right`, `aria-controls="serial-right-pane"`;
  the left toggle is the same component with `side="Left"`):
  the toolbar's last control, at its right end (no group of its own, as in the plotter and the INL & DNL analyser), the
  panel-right icon,
  `aria-pressed` and the `.tbOn` look while the sidebar shows, title and aria-label "Hide the Inspector" / "Show the
  Inspector" (`serial.shell.hideRight` / `serial.shell.showRight`, EN and NB). It flips `L.setOpen('right', …)`, the
  same open state as before, kept in `serial.layout` by `useSerialLayout.ts` (wide mode only, restored from 1280 px,
  as before); not an undo entry. Disabled (and not pressed) while no tab has anything to show.
- **The row's end** (`Serial.module.css` `.tbEnd`, which replaces `.saveGroup`): Save ▾ and the toggle in one sticky
  part (`serial-tb-end`) that grows into the row's free room; Save ▾ stays beside the reading tools and the toggle sits
  at the very end (`.tbEnd > button { margin-left: auto }`). When the row scrolls sideways both stay in sight with
  the fade, as Save ▾ alone did (D297). SaveMenu (`SessionUi.tsx`) is now a plain `tb.group`, passed to the toolbar
  as its own `save` prop instead of inside `reading`.
- **Icons** (`icons.tsx`): `IconPanelSide` (`x` 6: the plotter's IconPanelLeft, `x` 10: its IconPanelRight;
  PlotterIcons.tsx's 24 px shapes redrawn on the serial set's 16 px grid at the same size and stroke); `IconPanel` is
  gone. The left toggle and the Ports panel's rail use the left shape.
- **Gone:** the Port Inspector's hide button (`serial-insp-hide`), the closed rail with its show button
  (`serial-insp-show`) in PortInspector, LoggerEditor, TileInspector and InspectorFrame (Colours, Macro): a hidden part
  renders nothing. Their `onOpen` props went too (RulesInspector, MacroEditor, InspectorFrame's `t` and `onOpen`);
  `SerialTool.tsx`'s `onRight`; the words `serial.port.showInspector` / `hideInspector` (serialPorts*.ts); the CSS
  `SerialPorts.module.css` `.railRight` and SerialPhone.module.css's rule hiding `serial-insp-hide` below 768 px.
- **No room when hidden** (`SerialShell.tsx`): a hidden sidebar (or none) takes no column and no splitter (`NO_RIGHT`
  columns, the splitter not rendered, the pane `hidden`), so the terminal reaches the row's end; from 768 to 1023 px the
  column is always 0 and the shown sidebar lays over the terminal from the right edge as before. Phones keep their
  sheets (not in the grid).
- **Openers unchanged:** a tile click, a logger's Edit, New logger, Colours, a macro, the status line's port chip and
  a newly opened port (wide only) still show the sidebar on their tab.

## Harness

- `ui-lib.mjs`: `showRight(page)` (presses the toggle when the sidebar is hidden and has a tab); ui-u1b.mjs's
  `showInspector` and ui-connect.mjs's reopen row use it in place of `serial-insp-show`.
- `ui-v0.mjs`: `v0Loggers` (area `loggers`: last control at the end, disabled with nothing; hide and show from Port,
  Logger and Tile with pressed state and words following and the terminal at the row's end; a tile click and a
  logger's Edit show a hidden sidebar; Tab from Save ▾ reaches it and Space presses it; the hidden state survives a
  reload with Colours waiting behind it; 900 px overlay) and `v0Phone` (area `phone`: no toolbar toggle at 390 px,
  the bottom bar's Inspector opens the sheet on Port, × closes it, no hide or show button).

## For the coordinator to merge

### decisions-build-6.md

| ID | Decision | Status | Reason |
|---|---|---|---|
| D510 | **The right sidebar's toggle is the toolbar's last control** (`serial-toggle-right`) at the row's right end, with no group hairline of its own, sharing the sticky end part with Save ▾ (`.tbEnd`, was `.saveGroup`), which stays beside the reading tools | Chosen 2026-12-11 (V0) | R23: as the plotter's and the INL & DNL analyser's; both stay in sight when the row scrolls (D297) |
| D511 | **A hidden sidebar takes no room:** no rail, no column, no splitter; from 768 to 1023 px it overlays from the right edge as before | Chosen 2026-12-11 (V0) | The rail's only use was its show button, which the toolbar now holds |
| D512 | **The toggle is disabled while no tab has anything to show** (no port, logger, tile, colours or macro), and not pressed | Chosen 2026-12-11 (V0) | Pressing it would show nothing; the sidebar has no empty state |
| D513 | **No toolbar toggle below 768 px:** the bottom bar's Inspector and the sheet's × show and hide the Inspector there | Chosen 2026-12-11 (V0) | The phone already hid the Inspector's own hide icon (D300); the INL & DNL analyser does the same; the phone's toolbar scrolls and needs every pixel |
| D514 | **Icons and code:** the plotter's IconPanelLeft and IconPanelRight redrawn in the serial set as one `IconPanelSide` (16 px grid, same size and stroke) rather than imported; both toolbar toggles are one `PanelToggle` | Chosen 2026-12-11 (V0) | icons.tsx keeps the plotter's icon module out of the first load; B-JS stood at 119.8 of 120 kB and the first version measured 120.01 |
| D515 | **Words:** `serial.shell.showRight` / `hideRight` ("Show the Inspector" / "Hide the Inspector") beside the left toggle's; `serial.port.showInspector` / `hideInspector` removed | Chosen 2026-12-11 (V0) | The toolbar is in the first load; serialPorts words belong to the lazy Port part |

No key in the Key map showed or hid the Inspector, so none was kept or added.

### modules-page.md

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

### howto.md

howto.md and the Guide never said how to hide or show the Inspector, so neither needed a change. V6 may add a line
to howto.md's Inspector paragraph (line 39): the panel-right button at the toolbar's right end shows and hides it; on
a phone the bottom bar's Inspector.

## Verification (2026-12-11)

- `npm run verify`'s parts: both typechecks clean, `npm test` 1404 of 1407 pass (3 skipped, 0 fail), `check:repo`
  passed (9 checks), `build:export` 70 routes. (One whole `npm run verify` passed earlier at 1382 tests; the later run
  stopped once on V1a's unfinished `stepsCompile.ts`, so the parts were run again after it was fixed.)
- `UI_ONLY=start,connect,loggers,values,phone,keys,guide,bjs npm run ui`: 168 of 169 pass, the 7 V0 rows among them.
  Earlier runs had flaky rows outside V0 (connect's two quick changes, 1200 baud, RX/TX rates; phone's U3a row focus
  read straight after "All logs"), each passing in another run.
- **B-JS:** the one failing row, 121.5 kB, is V1a's work in progress in the same worktree (the chunk with the logger
  engine and the words grew 11.84 → 13.41 kB). Measured with only V0's files swapped back to HEAD (V1a's files as
  they were): 121.423 kB without V0, 121.538 with it, so **V0 adds 0.115 kB**; HEAD alone is about 119.85 kB (U4b
  measured 119.8), HEAD + V0 about 119.97 kB, under 120. V0's first version added 0.16 kB; one helper for Wrap,
  Freeze, Copy and Clear (`TbBtn`), one `PanelToggle` and one `IconPanelSide` for both side toggles, no wrapper group
  for the right toggle and two dead words (`serial.ports.close`, `serial.ports.remove`) brought it down.
