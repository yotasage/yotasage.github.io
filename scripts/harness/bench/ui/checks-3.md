# Instrument control, the page in a browser: the checks (part 3)

Each check by id, continued from [checks-2.md](checks-2.md): steps C6b (Remove an instrument), C7b–C7c (the card
experiments), C7e (moving the cards and fronts; BL550), C7f (Connect on a lost card; BL547), C9 (the Files view's sort, filters and search; BL548; with BL552's fl13, L3's fl14 and BL558's fl15–fl17), G3 (the debug log's page) and BL568 (the cards and fronts fitted to the stage, the zoom). The names used for the page are in [checks.md](checks.md)'s head; how to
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
| dr1 | Step C7e (`check-c7e.mjs`, after C7b's and alone with `--c7e`, on `#sim` at 1366 × 768): meter 2 dragged by its head onto the last card takes place 4 of 4: the cards' order, `bench.settings`' `cardOrder`, "… moved to place 4 of 4." in `bench-order-said`, and no card left lifted or translated. |
| dr2 | The rail's roster (`data-roster`) is in the cards' new order. |
| dr3 | The bench view's fronts keep the page's own order and `frontOrder` stays empty. |
| dr4 | At 1366 × 1100 a front dragged by its head into the next front's place takes it; `frontOrder` is kept and `cardOrder` is unchanged. |
| dr5 | A front's Move later (`front-later`) moves it one place later and Alt+ArrowUp back; the focus stays on that button, in the moved front. |
| dr6 | BL550 on a front: Pause reading (`give`) and Resume reading (`take`) have the same x, y and width (relative to the front), and Disconnect, Connect and Disconnect again too. Since BL568 at 1366 × 900, where Fit leaves the front at 1 080 px (at 768 px of height it is about 1 035 px, where its line wraps once logging stops: BL592). |
| dr7 | Both orders and the roster's are the same after a reload. |
| dr8 | Alt+ArrowLeft on a card's focused Details moves the card one place earlier ("place 3 of 4"), with the focus kept; its ⋯ menu has Move earlier and Move later on, and Move earlier moves it once more with the focus on its ⋯. |
| dr9 | In the bench view a front held near the area's lower edge scrolls it by more than 40 px in 600 ms; Escape puts the front back (no change, nothing lifted or translated, "… stays at place 1 of 4."). |
| dr10 | By touch emulation a 40 px swipe from a card's head lifts nothing and moves nothing; a press held still is not lifted at 250 ms and is at 600 ms (`data-lifted`), and the finger then moves it onto the next card. |
| dr11 | BL550 on a card, four in a row at 1366 px (the actions as icons): Pause/Resume and Disconnect/Connect keep their boxes in the Screen and the Standard look. |
| dr12 | The same at 1000 × 768 (two in a row, the labels shown, `--cols` 2, nothing of the action row past the card's edge); at 1366 px `--cols` is 4 and the labels are folded away. |
| dr13 | With `?cards=sizes`: Standard (Pause/Resume) and Detailed (both pairs) on the card, Compact in its ⋯ menu (`card-acts`, both pairs; the menu stays open on a press, so its rows keep their places too), each pair keeps one box; the cards keep the visitor's order there. |
| dr14 | With both orders cleared, the cards are in the page's own order again (meters first, each kind by serial). |
| rc1 | Step C7f (`check-c7f.mjs`, after C7e's and alone with `--c7f`, on `#sim` at 1366 × 768; meter 2 made not answering in the worker's state messages): its card has Connect in the box Disconnect had and Disconnect in the box Pause reading had (x, y, width relative to the card), "Next try 00:20" under the row, outside any live region; back, Disconnect and Pause reading in the same boxes; the other cards stay connected. |
| rc2 | "Next try" counts down (2 s later 1–3 s less), and 3 700 s ahead reads "Next try 01:01:40". |
| rc3 | While its port is tried (no `nextTry`, a `connecting` wait) Connect is disabled with `aria-busy` and "Trying to connect…" shown; two clicks in a row post one `connect`, with its key. |
| rc4 | The card comes back: connected, Disconnect in the link slot, no Disconnect elsewhere, no next try. |
| rc5 | rc1's boxes in the Standard look, in `?cards=sizes`' Detailed card and in a Compact card's ⋯ menu (Disconnect in its second row, Connect in its third). |
| rc6 | A front in the bench view: rc1's boxes in its line, and "It stopped answering questions. Next try 00:20" on its display's plate. |
| rc7 | In Bokmål "Neste forsøk 00:20" on the front and the card. |
| rc8 | At 390 × 844: the cards and the bench view (meter 2's tab) do not scroll sideways, no button sticks out of the card or the front, and both keep rc1's boxes (the front's row wraps; its link words stand under its actions). |
| fl1 | Step C9 (`check-c9.mjs`, after C7f's and alone with `--c9`, on `#sim` at 1280 × 900; a short run of every instrument and the debug log on and off make this session's files): the Files list shows the newest first by default (each group by `data-started`, the debug file at the top), the sort says Date and time and "↓ Newest first", nothing is filtered and the head counts every file. |
| fl2 | Each sort (name, size, model or instrument, date) puts each group in its order, first in its natural direction (date and size newest and largest first, name and instrument A to Z, files of no instrument last), then the other way round with the direction button. |
| fl3 | Only events files: every row an events file, the head "n of m", the kind list drawn as on, Show all offered, the kinds offered those of the files listed. |
| fl4 | Only debug files: the debug log's files only. |
| fl5 | Only HMC8012: every HMC8012 file and nothing else; one instrument (HMC8042 SIM0003): its files only. |
| fl6 | The search "sím0002" typed finds the SIM0002 files only (case and accents ignored); Escape empties it and every file is back. |
| fl7 | A kind, the last hour and a search nothing matches: "No file matches…" and "0 of m"; Show all takes back all three at once. |
| fl8 | Delete on the row of this session a search for its name leaves deletes that file and no other; a filter changed while Delete asked closes the question (it is not open when the row is shown again). |
| fl9 | The sort (size, smallest first) is kept in the settings' `filesSort` over a reload; the filters start empty after it. |
| fl10 | In Bokmål: Sorter, Dato og tid, Nyeste først, Hendelser, Vis alle, "n av m" and the search's hint. |
| fl11 | A filter that is on has its own border colour in the light and the dark theme. |
| fl12 | At 390 × 844 with the date range open: the Files view does not scroll sideways and every search, sort and filter control is inside the window. |
| fl13 | BL552: a finished data file kept compressed in the browser (When finished, the default) shows the gz mark and "plain → stored" in its line; Download gives the plain file with its listed size and every row, and ".gz" the gzip of the same bytes. |
| fl14 | L3, BL558: Data files, In the browser is When finished by default ("While written" offered to them, greyed for combined files); set to While written (batch period 2 s by `window.__benchBatchMs`), a data file being written is marked gz, its stored size grows batch by batch below its plain size, and once stopped its Download holds every row exactly once and its .gz unpacks to the same bytes. |
| fl15 | BL558: the compression table (`bench-compress`) at 1280 px has its column heads and each type on one line; at 390 × 844 one block per type (no column heads, the column's name beside each choice, the choices below the type), nothing wider than its box and no sideways scroll, every choice and Reset to defaults ≥ 44 px tall; "While written (not for this type)" greyed for combined files and files from a meter only; the greyed reasons (those options and the line below) and every text of the table have contrast ≥ 4.5 in the light and the dark theme (measured 5.39 and 5.93). G10: the debug logs' folder cell is a choice too (Not copied, Plain, Compressed (.gz)), so 11 controls. |
| fl16 | BL558: Data files set to Compressed (.gz) in the folder (an OPFS folder from a stand-in picker): while written the folder holds their plain parts (`<name>.parts/000001.csv`, not gzip) and no `.gz`; after Stop each data file of the run is `<name>.gz` there with no plain file or parts left, its Files line names the `.gz`, the `.gz` gunzipped equals the file's plain Download, and the events file (a type left Plain) is plain in the folder. |
| fl17 | BL558: six cells changed (Reset shown, stored); Reset to defaults puts every cell back (In the browser When finished, In the folder Plain, debug logs Not copied), the table says it is the defaults, the stored `compression` says so before and after a reload, and the focus lands on the words that stand in Reset's place (`[data-said="default"]`), not on the page. |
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
| g13 | G6b: with the SCPI trace ticked, Start, 5 s, Stop: the session is two files in Files, the events (`format 2, events`, no `reply`/`same`/`timeout` line, the `stop` line) and `…_trace.txt` (`format 2, trace`, `reply` lines, `# trace end:`), both downloaded. G9a: the events file's download is one text (`format 2, download`): a contents block naming the Mark now capture, the events section as above, the capture's own section. |
| fit1 | BL568, four instruments at 1366 × 768 and 1280 × 720 in Standard, Detailed and Compact: the columns as before (as many as fit at 300 or 200 px, evened out); where the first row was whole at the old widths (read in the same frame with the cap taken off) no cap and the old widths; where not, a cap and the row whole (or the card at its narrowest, 280 px). |
| fit2 | Two instruments (meter 1 and supply 1; the others removed with Remove) at both sizes in Detailed, Standard with its strips open and Compact: every card of the first row ends above the stage's visible bottom, no more than 40 px above it unless the card is at its widest, the row centred; a supply's Detailed card at 1280 × 720 cannot be whole at 280 px (BL591) and is said so. |
| fit3 | One instrument (meter 1): the same. |
| fit4 | Standard with strips open, two instruments: Settings' zoom at 70 % gives 70 % of the fitted width (never under 280 px), at 130 % 130 % (within the row); the bar's button says "130 %"; a reload keeps it (`bench.settings`' `zoom`) and the bar's slider shows it; Auto in the bar's panel brings back the fitted width and cap. |
| fit5 | Over 2 s of readings the card's width is one value in 20 samples and the grid's `style` is not written (a `MutationObserver`): no swinging. |
| fit6 | The bench view with two instruments at both sizes: One per row's first front whole and centred; Two per row's fronts, which flow under 706 px, left as before; One at 130 % is 130 % of its fitted width, Auto back. |
| fit7 | The bench view with one instrument: the same. |
| fit8 | Settings' Display card: the Zoom row (`zoom-tool`) with its range 50–150 % by 5 at 100, "Fit", Auto pressed, a label and a value text. |
| fit9 | 390 × 844 (Standard): one column at the stage's width, no cap, no sideways scroll, the bar's zoom button hidden. |
| fit10 | The three shown again and connected: four cards, no cap. |
