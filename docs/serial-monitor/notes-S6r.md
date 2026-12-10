# S6r: review of the phase-1 page against ux.md and design.md

Read-only review of `/serial-monitor/main` at a99c88a8 (plus the other agents' uncommitted `lib/serial` edits that
were in the worktree when it was built), 2026-12-09. Method: one `next build`, then headless Edge through the harness's
`openArea` with the fake Web Serial. The review walked the first minute, then connected the lab board (fake port slot 0), Log this value, Start,
the tile, Record, find, filter, a macro, Save ▾ (session, link, the terminal), opening a 400 000-line CSV, and the
phone sheets, at 1440×900, 1024×768 and 390×844 in Light, Dark and High Contrast, in English and Norwegian.
Throwaway scripts and the screenshots cited below are in `.local/s6r/` (git-ignored). The automated passes found a
focus ring on every one of 70 Tab stops, no text under 4.5:1 apart from finding 4, and no page wider than 390 px.

Ranks: **P1** breaks a promise or a site rule, **P2** clearly worse than promised, **P3** polish.

## P1

1. **Long lines are cut at the view's width, with no wrap and no sideways scroll, so the temperature cannot be seen or
   picked below about 1300 px.** Seen at 1024 (all themes): the lab board's status line ends at "clock locke", so
   `T1 25.14 C` is out of sight. At 390 it ends at "Internal, 25000000 samples/s, si". On a phone the "Log this value"
   click found nothing to select. ux.md "The first minute" step 4 says to select `31.25` and log it. design.md gives a
   layout at 1024 and 390 and puts **Wrap** on the toolbar. D233 left this for S6. Fix: a Wrap toggle on the toolbar
   (on by default below 768 px), or a sideways pan of the row layer. `port-1024-light.png`, `phone-lab-en.png`.
2. **The examples do not set up their loggers and tiles.** The lab board opens with "No loggers yet" and no values
   strip, and only its colour rule is added (`Colours (1)`). examples.md "Opens with" promises a `temperature` CSV logger
   and a `T1` tile in °C, "so the logging is visible within seconds"; the weather station, GPS, gadget and flaky sensor
   are in the same state. `seedExample` (useReading.ts) seeds macros, colour rules and view filters, but never
   `entry.loggers` or `entry.tiles`. Fix: on an example's first open, seed its loggers (`starts: 'open'`) and tiles as one
   undo entry. `lab-1440-light.png`.
3. **The status line never says how many loggers are running.** With `temp` and `record` both logging, the status line
   reads "Lab board… · 115200 8N1 · open · 41 lines · 1 lines/s · CRLF (auto) · Screen may sleep". ux.md "Leaving"
   (D11) says the status line shows "2 loggers running" at all times, because the browser's leave dialog cannot say
   it. design.md's status line also has "2 loggers". Fix: a "N loggers running" chip that opens the Loggers panel.
   `record-1440.png`.
4. **Pressed toolbar toggles cannot be read.** This covers Find and Filter (n) while their bars are open, the Ports
   panel toggle (it looks like an empty pill), and Marks and Colours while open. The label ratio is 1.0:1 in Light
   (white on pale lavender), 1.0:1 in Dark and 1.3:1 in High Contrast. This breaks the site's contrast rule in all three themes.
   D237 fixed the send bar and the selection, but not `PlotterToolbar`'s pressed state as the serial page uses it. Fix:
   the on-accent text and background pair of D237 for `aria-pressed`/`aria-expanded` toolbar buttons.
   `crop-toolbar-find-light.png`, `crop-toolbar-find-dark.png`, `crop-toolbar-find-hc.png`.

## P2

5. **No key map.** Pressing `?` in the terminal types "?" into the send bar, and the title bar has no help button. ux.md
   "Keys" promises a key map on `?` in the plotter's style, and design.md's title bar has "help". The shortcuts that
   exist (Ctrl+F, Ctrl+Shift+F, Ctrl+B, Alt+↑/↓, Space, End, F-keys, Ctrl+R, Ctrl+=) are only in tooltips. Fix: the
   plotter's key-map dialog with the serial keys, opened by `?` outside text fields and by a title-bar button.
   `keymap-1440.png`.
6. **Colour rules and macros have no home in the Inspector.** design.md's "One home per control" table puts them
   there: Inspector › Colour rules with no selection, and Inspector › Macro. On the page they are only popovers.
   Colours ▾ holds a cramped rule row whose × wraps onto its own line. The macro editor floats over the Loggers panel
   and the send bar. notes-S5b left this open ("move … there when it can"). Fix: move the `ColourRules` and
   `MacroEditor` bodies into the Inspector, and keep the popovers as shortcuts that open it.
   `macro-1440.png`, `menu-serial-tb-colours.png`.
7. **The "Log this value" pill stays after it has been used, and the view stays paused.** After Start, the pill sits
   on the line's end and covers `T1 25.3_ C`, and "7 new lines ↓" covers the rows under it. The visitor has to press
   End to see the new values arrive. ux.md step 4 says "Save starts it; a tile appears". Fix: hide the pill, clear
   the selection and resume following when the editor opens or the logger starts. `logger-started-1440.png`.
8. **The tile has no unit, and the editor does not propose one.** The line says `T1 25.63 C`, but the tile shows
   "temp 25.63" and "Unit of temp" is left empty. ux.md's strip shows "31.25 °C", and examples.md names the tile `T1`
   in °C. Fix: `suggestRule` takes the word after the number as the unit (C → °C, V, mA, %) and fills the capture's unit.
   `tile-click-1440.png`.
9. **The editor's preview does not mark matches and groups in the last 200 lines.** It shows the count, the first rows of
   the output file and a CSV sample. ux.md "Logger editor" asks for the lines themselves with matches and groups in
   colour. The count meets ux.md's "matches 200 of 200; temp: …". Fix: a short list of the last lines with the match and
   each group tinted in the logger's colour, above the file sample. `editor-1440-hc.png`.
10. **At 1024 px the Inspector covers the terminal's controls, and Save ▾ falls off the toolbar.** The logger editor
    (x 724–1024) covers the find bar's count, the next/previous buttons and × (only "Find in the lines" stays
    visible). It also covers the send bar's Send button. The toolbar is cut at "Sav" once Filter (1) and Colours (1)
    have their counts. Fix: at 1024, narrow the centre instead of overlaying it, or move the toolbar's overflow into a
    "…" menu that always holds Save ▾. `editor-1024.png`.
11. **The "N lines hidden" bar sits on the shown line.** At 1024 its label "2 lines hidden" is drawn over "show this
    text". With "Show only help", 45 lines are hidden but only the 2 below the line get a bar; the 43 above have none.
    design.md says filtered-out lines leave a thin bar, and the bars should take their own row height. Fix: give hidden
    bars their own row and add the one above the first shown line. `editor-1024.png`, `filter-1440.png`.
12. **"Open a saved log" is missing from the start screen.** ux.md "The first minute" step 1 lists it beside Connect,
    the examples and the privacy line. It is only in Save ▾. Fix: a third action under "Connect a port".
    `start-1440-light.png`.
13. **A read-only saved-log tab keeps the live controls.** On `temperature.csv` ("Saved log · read-only"), these stay
    enabled: the send bar's field and history, the macro `+`, "Type in terminal", Record, Clear and Freeze. Record makes
    a logger that, by the status note, cannot run over an opened saved log. While the file is read, the status line says "0 lines" even though
    100 000 rows are drawn, and it says "0 lines/s" afterwards. Fix: disable or hide the send bar, macros and Record on
    file tabs, show the lines read so far during the wait, and leave out the rate. `openlog-1440.png`,
    `openlog-wait-1440.png`.

## P3

14. **Singular counts.** "1 lines/s", "The filtered view (1 lines)", and in Norwegian "1 linjer/s". Fix: the `…1`
    singular keys used elsewhere (`serial.term.newLine`).
15. **390 px.** "1 lines/s" runs off the status line (right edge at 430 px). The title is cut to "Serial ...". The
    toolbar is cut at "Cop" with no sign that it scrolls. The title bar's two rows and the status note leave the
    terminal about 470 px. Fix: drop the rate from the phone status line, add a fade at the toolbar's scroll edge, and
    put the title in one row. `phone-lab-en.png`.
16. **Phone sheets.** "Ports" and "Loggers" in the bottom bar open the same sheet ("Porter og loggere"), so two of
    three buttons look alike. The Inspector sheet has a panel-hide icon beside its own size and close buttons. Fix: let
    Loggers scroll the sheet to the Loggers section and mark that button as current, and hide the panel icon in sheets.
    `phone-loggers-nb.png`, `phone-inspector-en.png`.
17. **English on the Norwegian page after a switch.** The editor's Port field keeps the source name in English ("Lab
    board with a temperature sensor"), while the title bar shows it in Norwegian. The status message "Undone: Macro
    status: text" stays English. Fix: name example sources by device id when drawn, and phrase the status message when it
    is shown. `lab-1440-light-nb.png`.
18. **The first macro made with `+` gets F1**, while its own editor says "F1 opens the browser's help outside this page".
    Seeded macros start at F2 (D130). Fix: start `+` at the first free key from F2. `macro-1440.png`.
19. **Truncated choices in the Tile Inspector:** "The last minute (or the l", "Automatic (3 × the usua". Fix: shorter
    option words, or the field across the full width. `tile-click-1440.png`.
20. **The editor head repeats itself:** "New logger · logger" and "temp · logger". Fix: drop the kind word when the
    name already says it. `editor-1440-light.png`.
21. **Escape does not close the logger editor** while the focus is in the terminal (it stays open; Cancel and × work).
    Minor, since × is one click.

## Checked and fine (no action)

- The first-minute start screen in both languages, and the no-Web-Serial sentence with working examples.
- Every Tab stop has a visible ring.
- The open-a-saved-log wait shows its file name and percentage on the status line.
- Undo labels are in words ("Undo: Logger temp added and started").
- The filter bar collapses to a summary with Edit and Clear filters, so it is not a trap.
- The status note is honest and kind.
- Decimal commas in Norwegian tiles.
