# Serial monitor: design

The plotter's studio design language (D13): its tokens (`styles/PlotterTokens.module.css`, `--pl-*`, imported as they
are), its shell, toolbar, Inspector anatomy, motion, states and phone layout ([docs/plotter/design.md](../plotter/design.md)
§2–§11). This file says how the serial monitor fills the shell. S5a screenshots it at 1440×900, 1280×800, 1024×768 and
390×844 in Light, Dark and High Contrast.

## The shell

```
+--------------------------------------------------------------------------------------------+
| title bar 36: home · "Serial monitor" · session name · [Monitor · Logs · Guide] · Start · … · theme · EN/NB · help |
+--------------------------------------------------------------------------------------------+
| toolbar 40: [+ Port ▾] [Record] | [Time ▾] [Wrap] [Marks] | [Find] [Filter ▾] [Colours] | [Clear] … [Undo][Redo][Save ▾] |
+--------------+-------------------------------------------------------------+---------------+
| Ports        | values strip 64 (collapsible): ┌U10 temp ─────┐┌ Rate ──┐  | Inspector     |
|  ● Lab board |                                 │ 31.25 °C  ⌇⌇ ││ 1.00/s │  | (the selected |
|    115200 8N1|                                 └ 2 s ago ─────┘└────────┘  |  port, logger,|
|    1.2 kB/s  +-------------------------------------------------------------+  rule, macro  |
|  ○ COM (FTDI)| terminal view (fills the rest)                              |  or tile)     |
|              | 14:03:21.512  Internal, 25000000 samples/s, … U10 31.25 C   |               |
| Loggers      | 14:03:22.515  Internal, 25000000 samples/s, … U10 31.26 C   |               |
|  ● temp.csv  | 14:03:22.871 ▸ sine 2000                                    |               |
|    812 lines |  … 312 new lines ↓                                          |               |
|  ○ all.txt   +-------------------------------------------------------------+               |
| 240–360      | send bar 40: [> type a command…        ] [CRLF ▾] [Send]    | 280–400       |
|              | macros 32: [F1 help] [F2 ctrl] [F3 sine 2000] [+]            |               |
+--------------+-------------------------------------------------------------+---------------+
| status line 24: ● Lab board 115200 8N1 · DTR on · CRLF · UTF-8 · 2 loggers · Screen kept awake · 14:03:22 |
+--------------------------------------------------------------------------------------------+
```

- **Left panel, two sections:** *Ports* (each source with a state dot: open, waiting for the device, closed, error;
  its settings in one line; bytes per second in and out; a simulated device carries a "simulated" tag) and *Loggers*
  (each with a state dot, its name, lines written, file size, the last match time, where it saves, and a stop/start
  button). The saved logs are the **Logs** tab's (U3a): the Loggers section ends with one line to it.
  Each section's header folds it (U1a, D350); folded, Ports shows RX and TX of all ports and the open count, Loggers a
  writing light and the running count (D351).
- **Logs view** (U3a, R17): over the Monitor, a compact file browser on the left (a tree by day, then logger, one line
  a file with its state and size; the folder line) and a tabbed reader on the right (U3b): several logs open at once in the Monitor terminal's tab look, a preview tab in italics that the next press replaces; each tab's head has the name, state, “N lines · size”, Details (the facts), Keep open, Download, Save to folder and Delete, then the notes (being written with Reload, the newest lines kept) and the read's progress, then the find and filter bars and the terminal; on a phone one pane at a time with “‹ All logs”, the open logs in a picker.
- **Centre:** the values strip (above), the terminal view, the send bar and the macro row. With several ports open, the
  terminal has tabs per port and an "All" tab that interleaves them by time with a coloured port mark; a split view
  (two ports side by side) is in the View menu.
- **Inspector:** the selected item's settings in the plotter's anatomy: header with the item's colour dot, sections
  in a fixed order (a logger: Rule, Captures, Format, Start and stop, Rotation, Saves to; a port: Connection, Signals,
  Line ends and text, Reconnect; a tile: Value, Unit, Limits, Stale after).
  Tabs Port · Logger · Tile · Colours · Macro head the column, each only while it has something to show; an opening
  selects its tab and the others stay one click away; closing the shown part shows the next tab with content (U1b,
  D380–D382).
- **Status line:** assumption chips (D15, D8, D11); each opens its setting's one home.
- **No dock** in phase 1: the terminal is the main content. Phase 2's live plot (T1) opens as a dock under the
  terminal, so the shell keeps the plotter's regions.

## One home per control

| Control | Its one home | Shortcut elsewhere |
|---|---|---|
| Port settings (baud, bits, parity, stop, flow, DTR/RTS at open, line ends, encoding) | Inspector › Port tab | status-line chip opens it |
| DTR, RTS, break while open | Inspector › Port tab › Signals (examples too) | the port row's DTR and RTS toggles, always shown while open (D445) |
| Pause and Resume of a port's reading | the port's row in Ports | — (Signals' Reading row and the status line show the state) |
| Logger rule, captures, format, start/stop, rotation, destination | Inspector › Logger tab | Record on the toolbar makes a logger and selects it |
| Values tile | Inspector › Tile tab | pin on a capture in the logger editor; the tile's title names its logger and column (U4b) |
| Colour rules | Inspector › Colours tab (no selection) | Colours on the toolbar opens the tab |
| Macros | Inspector › Macro tab | the macro row's `+` and right-click |
| The Inspector's tabs (which part shows) | the tab list at the right column's head (phone: the Inspector sheet's head) | each opening selects its tab: Connect, a port row, the status line's port chip (Port); the Loggers list, Log this value, Record, New logger, a tile's Edit the logger (Logger); a tile (Tile); Colours (Colours); the macro row's + and right-click (Macro) |
| A saved log's lines, find, filters, copy, Download, Save to folder, Delete | Logs tab › the log's tab | the tree's Delete key asks; "N logs · Open Logs" under Loggers opens the tab; a file from disk (Save ▾ › Open a saved log…) still opens as a read-only Monitor tab (D467) |
| Timestamps shown | Toolbar Time ▾ | — |

The Guide tab names each control by its label and place; it is no home of any control (D484).

## Terminal look

- Monospace from the site's self-hosted JetBrains Mono; 13 px default, Ctrl+= / Ctrl+- change it.
- Columns: time (dim, fixed width; hidden when off), a direction mark (`▸` sent, `·` note, nothing for received),
  then the text with its ANSI colours mapped to the theme's 16-colour palette (one palette per theme, readable in
  High Contrast).
- Marks for control characters and bad bytes (D3) use a dim chip style so they never look like received text.
- A gap after a reconnect or a dropped chunk is a full-width hairline with its words ("Device back after 3.2 s").
- Matches of the find box get a highlight; filtered-out lines leave a thin "12 lines hidden" bar that expands.
- Colour rules tint a line's background or text (the theme's semantic colours: error, warning, success, info, and
  any picked colour through the plotter's `ColorSwatchPicker`).

## Values strip

Tiles as the FFT tool's and the INL & DNL analyser's headline strip: the value in large type, its unit, a sparkline
of the last minute (or the last 100 values), min and max since the logger started, and the age ("2 s ago"), dimmed and
marked stale when older than the tile's limit (default 3 × the median interval). "No match yet" until the first
match. Collapse keeps one line of chips. A click on a tile opens Inspector › Tile, which names its logger and column with Edit the logger; the Tile and Logger tabs can be open at once (D485–D487).

## Phone layout (S5d)

The terminal first, full width, with the values strip as one row swiped sideways and the send bar fixed at the
bottom above the keyboard; Ports, Loggers and the Inspector open as sheets from a bottom bar (plotter design.md §9);
40 px targets; no hover-only controls.
- The title bar is in two rows: home, title, theme, language; then the tabs, Start and settings (D348).
- The Inspector sheet's head holds the Inspector's tabs in its title's place (D386).
