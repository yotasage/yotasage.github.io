# Instrument control, the page in a browser: the checks (part 3)

Each check by id, continued from [checks-2.md](checks-2.md): steps C6b (Remove an instrument), C7b–C7c (the card
experiments) and G3 (the debug log's page). The names used for the page are in [checks.md](checks.md)'s head; how to
run them is in the [README](README.md), and each part's file in its "Files" table.

| Id | What must hold |
| --- | --- |
| rm1 | Step C6b (`check-c6.mjs`, after M6b's and alone with `--c6`, on `#sim`): Remove on a card's ⋯ menu (`card-more`, `remove`) opens the dialog `bench-remove` ("Remove …?", saying it is disconnected first and listed under Hidden instruments; no port option for a simulated one; Cancel focused); Escape keeps the card with the focus on ⋯; `remove-confirm` takes it out of the cards and the rail's list, the other three still connected, the focus on the Instruments tab. |
| rm2 | Settings' "Hidden instruments" (`hidden-list`) lists the hidden simulated meter with its serial, the Sim tag, "In the simulated bench" and when it was last seen; Show again (`hidden-show`) empties the list at once and Connect all brings it back. |
| rm3 | Remove from the rail's list on the folded rail: Shift+F10 opens its menu beside the rail and inside the window (Details focused), Escape gives the focus back; a right-click opens it too. |
| rm4 | Remove from the inspector (`data-own="remove"`); Forget completely (`hidden-forget`) asks "Forget … completely?" first, then drops it from the list; Connect all after it does not bring it back while the simulated bench runs. |
| rm5 | At 390 × 844 Remove's dialog is a sheet inside the screen with buttons at least 42 px high, and Settings' hidden list fits with buttons at least 36 px; nothing overflows the page. |
| rm6 | Dark and high contrast give the dialog and the hidden list a contrast of at least 4.5 (the theme changed from script while the dialog is open: a press behind a modal dialog lands on its backdrop); Bokmål has the words. |
| rm7 | Over the fake Web Serial (from `check-serial.mjs`): Remove on the logging meter 2 asks the long-run question first, then its dialog offers `remove-forget-port`, off (Edge has `SerialPort.prototype.forget`). |
| rm8 | After a reload, Connect on load and Connect all, the hidden meter 2 is not listed and its fake received only `*IDN?` and `SYST:LOC` (`__benchFake.since(0)` of the new worker); Settings lists it as plugged in; Show again and Connect all bring it back. |
| cx1 | Steps C7b–C7c (`check-c7.mjs`, after C6b's and alone with `--c7`, on `#sim` at 1366 × 768): with `?cards=trends` a card's strip (`trend-fold`) opens and its canvas gets non-blank pixels while logging; it stays open over a reload and folds again. |
| cx2 | A supply's CH1 volts lane (the canvas's upper half) and amperes lane are both drawn, in the strip and on the turned side, with their labels ("6.000 V", "10.7 mA"). |
| cx3 | A card turns to its trends (`trend-flip`, `data-turn`) and back, keeping its size. |
| cx4 | The switcher (`bench-cards-switch`, `data-cards`) changes the option at once; `?cards=fold` and `?cards=flip` open Trends. |
| cx5 | `?cards=sizes` with the size switch (`card-size`, `data-size`): four cards in each size; Compact narrower and lower with more in a row (one row at 1000 px where Standard has two, two in a row at 390 × 844); Detailed with its strip open and its figures (`trend-figures`). |
| cx6 | Detailed's min, max, mean and rate change while logging (a meter's rate in /s; a supply's volts and amperes). |
| cx7 | A reading costs no React commit: over 3 s of logging Detailed makes no more commits than As now (counted by `COMMIT_HOOK`, a stand-in for the DevTools hook installed before the page's scripts) and far fewer than its readings. |
| cx8 | Without `?cards` the page is as it was: no switcher, trend panel, size switch or trend length in Settings. |
| cx9 | Step C7c: Settings' Display card sets every trend's length (`trend-tool`: the five choices and Custom…; 2 hours typed in hours; 25 hours refused in place; kept over a reload); every card's label (`trend-length`) and time axis follow ("Last 2 h", "−2 h"). |
| cx10 | An instrument's own length in its inspector (`data-own="trend"`, "Use the tool’s setting (2 h)" first) is stored on its scope and listed in "Instruments that differ". |
| cx11 | A supply's label menu (Fable's Popover) sets 30 min at once, stays open, closes on Escape, and works on the turned side. |
| cx12 | An hour of meter 1 filled through `window.__benchTrend` (the core, on the simulated bench only) with one spike 25 min ago is drawn as min–max per pixel column (the spike in the canvas's top quarter, the line reaching the left edge), each draw under 8 ms (`DRAW_TIMES`); Detailed's max equals the strip's, the rate is 5 /s, and a minute again gives the ring's room back. |
| g1 | Step G3 (`check-g3.mjs`, last in `check.mjs` and alone with `--g3`, on `#sim` at 1280 × 900): Settings has the Debug log card (`bench-debug-log`), off: what it is and that it is never sent, eleven ticks in words (all but idle and the SCPI trace ticked; the SCPI trace marked large, idle asking the browser); nothing in OPFS (`bench/debug`), `sessionStorage` or the worker before Start. |
| g2 | The idle tick asks the browser at the click: refused, it stays off and says so; allowed, it is ticked (or, without `IdleDetector`, it stays off and says so). |
| g3 | Start: one `debugStart` with the ticks; the chip "Debug log on · <size>" (`bench-debug-chip`) whole in the run bar with the rail folded; the card on with its file, size and lines; the on-state in `sessionStorage`; the folder made at the first write. |
| g4 | The debug file in Files: the "Debug log" tag, Download and Delete off with the reason while it is written, no Save to the folder; Stop in the chip's panel; the download's header, the page's relayed lines and the summary. |
| g5 | Copy debug has the part "The debug log’s state and summary", ticked; its JSON carries the log. |
| g6 | A reload of the tab keeps it on: `debugStart` again with the same ticks, a new file (the chip and the card say it was kept across a reload), the file before the reload listed with the earlier ones. |
| g7 | At 390 × 844 the chip is whole and in sight, and the card and the Files view with its debug files are never wider than the screen. |
| g8 | A new tab starts off: no chip, no `debugStart`, nothing in `sessionStorage`, the card off; the earlier tab's files listed as earlier ones. |
| g9 | Reconnect after a reload (on by default): with two of four disconnected, the kept keys (`bench.connected`) are the two still connected; after a reload at `#sim-idle` exactly those two connect again (one `reconnect` with their keys, no `connect`) and the page says so. |
| g10 | With Connect on load on as well, a reload connects once (one `connect`, no `reconnect`). |
| g11 | "Reconnect after a reload" (`#bench-set-reconnect`) beside Connect on load, on by default; off, no keys are kept and a reload connects nothing; on again. |
| g12 | Three reloads of a tab that never turned the debug log on: it stays off (no `debugStart`, nothing in `sessionStorage`). |
