# Serial monitor: notes from S6c2 (fixes of the S6r review's shell findings; 2026-12-09)

Fixes findings 3, 4, 10, 12, 15, 16 of [notes-S6r.md](notes-S6r.md), the send-bar and macro parts of 13, and the parts
of 14 outside the loggers' and values' words. S6c1 did Record (13), the loggers' and values' words (14) and the macro
F-key (18); S6a the terminal. Decisions D295–D303 (D304–D309 unused).

## Findings

| # | Fix | Evidence (area: row) |
|---|---|---|
| 3 | The status line's right end has a chip "N loggers running" (`serial-status-loggers`, "1 logger running" for one) whenever any logger runs (`values.running`, the count useValues already keeps for keep-awake), before the keep-awake chip; it opens the Loggers panel (`L.showLeft('loggers')`: the left column, or the phone's Loggers sheet, scrolled to the Loggers section). D298. | connect: "the status line says how many loggers run …" |
| 4 | One pressed style for the toolbar, `Serial.module.css` `.tbOn` (the page's ink on the soft accent, the accent's border: D237's pair), in place of `PlotterToolbar`'s `.on` on every serial toolbar toggle: Ports panel, Freeze (SerialToolbar.tsx), Find, Filter, Colours ▾, Marks ▾ (ReadingTools.tsx). The plotter's own `.on` is unchanged (its feature freeze). D295. | connect: "pressed and open toolbar toggles … ≥ 4.5", icons measured too |
| 10 | From 1024 px the serial shell is in the wide layout (`serialModeFor`, useSerialLayout.ts): the Inspector sits beside the terminal and narrows it instead of overlaying the find bar, the send bar and the macros; it starts closed below 1280 px as before. Save ▾ is sticky at the toolbar's right end with a fade where the row goes on (`.saveGroup`), and below a 1180 px toolbar the texts of Time, View, Freeze, Copy, Clear, Find, Filter, Colours and Marks give way to their icons (`.tbText`; the names stay in `aria-label` and `title`; Filter's and Colours' counts show as a small number, `.tbCount`). D297, D301. | connect: "1024 px: the Inspector sits beside the terminal …" |
| 12 | The start screen has "Open a saved log…" under Connect, with a one-line hint; it reads the file into a read-only tab and closes the start screen. D299. | start: "the start screen offers "Open a saved log…" …" |
| 13 (send, macros) | On a saved log's tab (`rd.entry.kind === 'file'`) the send field, line end, `\n`, Echo, Send, Type in terminal, every macro and `+` are disabled, the reason ("A saved log is read-only: nothing is sent from this tab. …") in their titles and a short one in the field's placeholder; typing mode never sends there; the status line leaves out the rate on a file tab. D303. | send: "on a saved log's tab … are off, the reason in their titles" |
| 14 (status, session, files, select) | `components/Serial/counts.ts` `lineCount(t, n)` ("1 line", "2 lines"; "1 linje", "2 linjer"); messages with a count of lines take it whole as `{lines}`, and a second count is written "…: 3" so nothing has to agree with it (copyMissing, copyLost, savedLost). Singular keys for the rate (`serial.status.rate1`), the loggers chip (`serial.status.loggers1`), the session review's patterns (`review.trying1`) and the recovery note's parts (`rec.parts1`). D296. | send: "a one-line saved log: the status line says "1 line" …", "in Norwegian … "1 linje"" |
| 15 | 390 px: the status line leaves out the rate and the port's settings and shortens the port's name with an ellipsis, so the state, the lines and the loggers chip fit whole; the title bar is one row (home, the whole title, theme, language, settings; the palette and Examples give way: Port ▾ lists the same examples); Save ▾ stays in sight (finding 10's sticky group, whose fade marks the scroll edge). D302. | phone: "390 px: the title bar is one row …", "… the status line's … chips are whole …", "390 px: Save ▾ stays in sight …" |
| 16 | The phone's left sheet shows the part asked for: Ports alone under "Ports", or Loggers with Logs under "Loggers and logs" (`data-part` on the left pane, SerialPhone.module.css); the part lives in useSerialLayout (`leftPart`, `showLeft`) so the status line's chip can ask for it too; switching parts keeps the sheet open and moves the focus to the new title; closing returns the focus to the button of the part shown. The port Inspector's hide-panel icon is left out in its sheet. D300. | phone: "the bottom bar's Ports and Loggers open two sheets …", "the Inspector's sheet shows no hide-panel icon …" |

## Results

`UI_ONLY=start,phone,send,connect npm run ui` (Edge 158 headless, next start on 3050), screenshots `shell-*.png` in
`.local/serial-shots`: 78 rows, all PASS once the three new rows' own measuring was fixed (rerun of start, phone,
send: 60 of 60 PASS; connect's 17 rows passed in the first run). Session rows (requests to the site only, no page or
console error, tokens only) PASS.

| Row | Result |
|---|---|
| connect: pressed and open toggles (Ports panel, Freeze, Find, Colours ▾, icons included) | worst Light 15.89, Dark 16.26, High Contrast 16.39 (was 1.0, 1.0, 1.3) |
| connect: loggers chip | "1 logger running", then "2 loggers running"; the chip opens the Loggers panel in sight |
| connect: 1024×768 | mode wide; Inspector 724–1024, find bar and send bar 254–718 (no overlap), find × and Send on top; Save ▾ 655–715 in sight; page 1024 wide |
| start: Open a saved log | "Open a saved log…" opens `three.log` in a read-only tab; the start screen closes |
| send: one-line log | status "1 line", no rate chip, "Opened one.log: 1 line (the file has no times)"; Norwegian "1 linje" |
| send: read-only tab | field, Send, line end, `
`, Echo, Type in terminal, `+` off with the reason in the titles; placeholder "Read-only saved log: nothing is sent" |
| phone: title bar | one row (7 items, centres within 8 px), 49 px high, "Serial monitor" whole, right edge 382 |
| phone: status line | port 8–48 (name shortened), lines 60–101, loggers 159–263, keep awake 275–382; no rate |
| phone: Save ▾ | 321–381, on top while the row scrolls |
| phone: two sheets | Ports: title "Ports", ports only, Ports marked → Loggers: "Loggers and logs", loggers only, Loggers marked |
| phone: Inspector's sheet | no hide icon; page 390 wide |
| phone (existing 23 rows) | all PASS, incl. 360×740 and the accent contrast rows |

Seen on the way, not in this step's scope: the 1024 px screenshot (`shell-1024-light.png`, taken about a second
after the lab board opened) shows the status line's port chip as "closed · 0 lines · 0 lines/s" while the terminal,
the Ports panel ("open") and the Inspector (686 B received) are live; the 1440 px screenshots a moment later are right
(22 lines, 22 lines/s). The status line's reading of the mirror was not changed here; worth a look in S6 (it may be
the first read before the mirror's first batch, kept until the next 500 ms tick). At 390 px the port chip keeps only
its dot and a few letters beside "Screen kept awake" (the values' chip, S6c1's words).

`npm run verify` (typecheck both configs, unit tests, check:repo with the EN/NB parity, build:export of 69 routes):
**rc=0**. `next build` rewrote AGENTS.md; restored with `git checkout -- AGENTS.md`.

## Files

- Changed: `components/Serial/SerialStatusLine.tsx`, `SerialToolbar.tsx`, `ReadingTools.tsx`, `StartScreen.tsx`,
  `PhoneSheets.tsx`, `SerialShell.tsx`, `useSerialLayout.ts`, `SendBar.tsx`, `MacroRow.tsx` (disabled state only),
  `SessionUi.tsx` (sticky Save group, counts), `SerialTitleBar.tsx` (the phone class), `SessionReview.tsx` (one count),
  `copySelection.ts`, `saveTerminal.ts`, `useLogFile.ts` (the `{lines}` messages), `SerialTool.tsx` (two props: the
  start screen's `onOpenLog`, the status line's `loggers`/`onLoggers`); `styles/Serial.module.css`,
  `styles/SerialPhone.module.css`; words in `serial.ts`, `serialSelect.ts`, `serialSession.ts`, `serialFiles.ts`,
  `serialPhone.ts` and their `Nb` files (`serial.status.lines` and `serialPhone.leftTitle` removed).
- New: `components/Serial/counts.ts`; `scripts/harness/serial/ui-shellfix.mjs` (the rows, run after their areas
  through `also()` in ui.mjs).
- Not touched: `PlotterShell.module.css`, `PlotterToolbar.module.css` (the plotter's harness is unaffected),
  `terminalView.ts` (nothing needed there).

## For the coordinator to merge

### modules-page.md

- Under the shell: `useSerialLayout.ts` also exports `serialModeFor` (1024 px and up is 'wide', D301), `LeftPart`, and
  returns `leftPart`, `setLeftPart`, `showLeft(part)` (D300). `SerialStatusLine.tsx` takes `loggers` and `onLoggers`
  (the "N loggers running" chip, D298). `StartScreen.tsx` takes `onOpenLog` (D299). `counts.ts` (S6c2): `lineCount(t, n)`
  for every "N lines" message (D296).
- Under S5d1's phone part: `PhoneSheets.tsx`'s `useSerialSheets` takes `part`/`setPart` from the layout; the left pane
  carries `data-part`, and SerialPhone.module.css hides the other part and the Inspector's hide icon below 768 px, and
  puts the title bar in one row (D300, D302).
- Styles: `Serial.module.css` `.tbOn` (pressed toolbar toggles, D295), `.tbText`/`.tbCount` (toolbar texts that give
  way below a 1180 px toolbar), `.saveGroup` (sticky Save ▾, D297), `.startOpen`, `.rateChip`, `.portChip`,
  `.statusName`, `.statusSettings`, `.runDot`.
- Harness: `ui-shellfix.mjs` (S6c2's rows in areas start, send, connect and phone).

### decisions-build-3.md

| D295 | **Pressed toolbar toggles** use the page's ink on the soft accent with the accent's border (`Serial.module.css` `.tbOn`, D237's pair), for every serial toolbar toggle and open popover button, in place of `PlotterToolbar`'s `.on` (white on the soft accent, 1.0–1.3 : 1); the plotter's `.on` stays as it is under its freeze | Chosen 2026-12-09 (S6c2) | S6r finding 4; measured in area connect |
| D296 | **Counts in words:** `lineCount(t, n)` gives "1 line"/"N lines" ("1 linje"/"N linjer"); a message with a count of lines takes it whole as `{lines}`; a second count is written "…: N" so no verb or noun agrees with it; other singulars are `…1` keys | Chosen 2026-12-09 (S6c2) | S6r finding 14; the `serial.term.newLine` pattern |
| D297 | **The toolbar at 1024 px:** Save ▾ is sticky at the row's right end with a fade where the row goes on; below a 1180 px toolbar the texts of Time, View, Freeze, Copy, Clear, Find, Filter, Colours and Marks give way to their icons (names kept in `aria-label` and `title`, counts as a small number). Chosen over a "…" overflow menu, which would hide controls behind one more click | Chosen 2026-12-09 (S6c2) | S6r finding 10 |
| D298 | **The loggers chip:** the status line says "N loggers running" ("1 logger running") whenever any logger runs, before the keep-awake chip; it opens the Loggers panel (the phone's Loggers sheet) | Chosen 2026-12-09 (S6c2) | ux.md "Leaving", D11; S6r finding 3 |
| D299 | **Open a saved log on the start screen:** a secondary button under Connect with a one-line hint; the file opens in a read-only tab and the start screen closes | Chosen 2026-12-09 (S6c2) | ux.md "The first minute" step 1; S6r finding 12 |
| D300 | **Two left sheets on a phone:** the bottom bar's Ports shows the Ports panel alone ("Ports"), Loggers shows Loggers with Logs ("Loggers and logs"); the part lives in the layout (`leftPart`), so the status line's chip asks for it too; replaces D231's one shared sheet. The Inspector's hide-panel icon is left out in its sheet | Chosen 2026-12-09 (S6c2) | S6r finding 16 |
| D301 | **From 1024 px the panels sit beside the terminal** (the serial shell's 'wide' from 1024, not 1280): the Inspector narrows the terminal instead of covering the find bar, the send bar and the macros; it starts closed below 1280 px as before | Chosen 2026-12-09 (S6c2) | S6r finding 10; the find and send bars fit at 360 px, so a 460 px centre holds them |
| D302 | **390 px:** the status line leaves out the rate and the port's settings, the port's name shortens with an ellipsis; the title bar is one row with the whole title, the command palette and Examples giving way below 768 px (Port ▾ lists the examples; Ctrl+K stays for a keyboard) | Chosen 2026-12-09 (S6c2) | S6r finding 15 |
| D303 | **A saved log's tab sends nothing:** the send bar's controls, Type in terminal, the macros and `+` are disabled with the reason in their titles (the field's placeholder says it short); the status line leaves out the rate there | Chosen 2026-12-09 (S6c2) | S6r finding 13; Record is S6c1's |

### plan.md

- S6c2 done: S6r findings 3, 4, 10, 12, 15, 16 and the shell's parts of 13 and 14 fixed (D295–D303), notes-S6c2.md.
