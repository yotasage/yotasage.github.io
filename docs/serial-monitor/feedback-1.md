# Serial monitor: the owner's first feedback (2026-12-10)

The owner tried the phase-1 page on the dev server while S6b measured it, and asked for the changes below. They are
requirements (R13–R22). The steps U1–U4 build them **after S6b**, before phase 2. Each step leaves its
`notes-U<n>.md`, as the S-steps did. The decisions in the last column are the coordinator's recommendations,
**Chosen** so the work does not stop; the owner may overrule any of them.

## Requirements and how they are met

| ID | The owner asked | How (Chosen) | Step |
|---|---|---|---|
| R13 | The header should have an Examples button as the other tools, or a better name for the page it opens: "landing" or "start" | A **Start** button in the title bar (the page holds Connect, the examples and Open a saved log, so "Examples" undersells it); always there, also with a port open | U1 |
| R14 | Configure a logger or a recording before connecting to a port | The logger editor opens without a port: its **Port** field lists the open ports, the kept port profiles and the examples; a logger for a port that is not open waits ("Waits for <port>", D153's armed state) and starts when it opens. Record without a port asks which port | U2 |
| R15 | Change which port a logger listens to | The editor's Port field is editable for an existing logger; applying it is one undo entry and, while running, closes its file and starts a new one on the new port (as D159) | U2 |
| R16 | The logger "inspector" opens in a tab of the right sidebar, not over it | The right sidebar gets **tabs** (Port, Logger, Tile, Colours, Macro: only those with something to show); opening a logger selects its tab, and the others stay one click away. The phone's Inspector sheet shows the same tabs | U1 |
| R17 | Logs do not belong in the Ports list; a **Logs** button in the header opens a view in the main area: a compact file browser on the left, the selected log on the right, several logs open in tabs | Title-bar tabs **Monitor · Logs · Guide** (as the INL & DNL analyser's "Analyser · Theory", by the site's PillTabs). Logs: a tree by date and logger with size and state; the right side opens logs read-only in tabs, reusing S5d3's saved-log reader (find, filters, select, copy); Download, Save to folder, Delete stay with the file. The Logs section leaves the left column | U3 |
| R18 | It is not clear how a tile is tied to its logger; a **Guide** tab in the header explains how to use the page | The Guide tab (R17's tabs): the first minute, ports, logging (Log this value, the editor, captures, Record, where files go), tiles and their loggers, reading tools, sessions and links, keys, and R20's signals. Each tile also names its logger and column on hover and in Inspector › Tile, with "Edit the logger" | U4 |
| R19 | More than one capture per logger, each with its own regex (the owner asked whether this overcomplicates) | **Yes** (coordinator's answer, 2026-12-10): a logger holds several captures, each a regex with named groups; a line matching any capture makes a row; a column whose capture did not match stays empty, or keeps its last value when "Keep the last value" is on (off by default). Columns, tiles and pins work per column as now. Values in different lines of one device no longer need two loggers | U2 |
| R20 | How to pause the communication with a port is unclear; DTR may do it but that is not clear to anyone; the guide explains DTR and RTS; DTR (and RTS) toggleable from the Ports list | Each port row gets **DTR** and **RTS** toggles (title: what each may do: "Many boards stop sending or reset when DTR changes"), and a **Pause** that stops reading while keeping the port's slot and its loggers waiting, with **Resume** (device-independent; a reopen may reset some boards, which the title says). The Guide's "Pausing and signals" tells Freeze (the view only), a logger's Pause (its file only), the port's Pause, Close, DTR and RTS apart. D123 ("signals have one home") becomes: the Inspector's Signals section is their home, and the row's toggles are a shortcut, as design.md allows | U4 |
| R21 | The Ports and Loggers sections are collapsible; folded, their headers show activity as the port rows' RX and TX lights | Each section header folds its section (kept in `serial.layout`); folded, Ports shows RX and TX lights for all ports together and the open count, and Loggers a writing light and the running count, on the same 100 ms timer as the rows' lights (D119) | U1 |
| R22 | (from R17) The log files are not in the Ports column | Covered by R17 | U3 |

## Steps (after S6b)

| Step | What | Done when |
|---|---|---|
| U1 | Header and sidebars: Start button (R13); title-bar tabs Monitor · Logs · Guide, with Logs and Guide as empty views U3 and U4 fill; right sidebar tabs (R16); collapsible Ports and Loggers with activity in their headers (R21); phone sheets follow | Areas start, connect, loggers, phone and keys pass with new rows; every control still has one home or a named shortcut |
| U2 | Loggers without a port and moved between ports (R14, R15); several captures per logger (R19: engine `CaptureSpec[]` with the old single capture read as a list of one, so sessions, links and kept setups from before open unchanged; editor rows; preview per capture) | The lab board's temperature and the weather station's humidity in one logger from two regexes (lines in order, empty cells, "keep the last value"); a logger made before connecting starts when the port opens; moving a running logger to another port is one undo entry and a new file; old sessions and links read the same |
| U3 | The Logs view (R17): file browser and tabbed viewer; the Logs section leaves the left column | Five logs open in tabs; each tab's find, filter, copy and Download work; Delete asks as before; 390 px works |
| U4 | The Guide (R18, R20 words) and the port row's DTR, RTS and Pause (R20) | The Guide covers every section named in R18 in EN and NB; DTR off on the lab board from the row stops its lines and the Inspector shows the same state; Pause stops reading, the logger waits, Resume continues with no line lost that the port sent after Resume |

U1 and U2 touch different files and may run side by side; U3 needs U1's tabs; U4 needs U1 and U3.

**Done 2026-12-10** in eight steps, each with its notes: U1a, U1b, U2a, U2b, U3a, U3b, U4a and U4b (the rows of [plan.md](plan.md) "Phases and status"; decisions D346–D490 in [decisions-build-5.md](decisions-build-5.md)).

**After U4b (owner, 2026-12-10):** DTR and Pause work as expected on the owner's test. The setup of captures and how they connect to the tiles can be better (BL616); the owner will use the tool for a while before that is changed and before phase 2 starts.
