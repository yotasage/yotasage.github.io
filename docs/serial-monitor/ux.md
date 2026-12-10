# Serial monitor: UX

The monitor follows the plotter's interaction rules ([docs/plotter/ux.md](../plotter/ux.md): principles, keys, undo,
the start screen, touch, accessibility) inside the shell of [design.md](design.md). This file adds what is specific
to a serial monitor.

## The first minute

1. **The start screen** (plotter ux.md §6): "Connect a port" (the browser's port chooser), "Try an example" with the
   built-in devices as cards ([examples.md](examples.md)), "Open a saved log", and "Nothing you receive or log leaves
   this device". In a browser without Web Serial, "Connect a port" is replaced by one sentence on why and which
   browsers have it; the examples work the same. Start in the title bar brings it back at any time, also with ports open and from the Logs and Guide tabs (R13, D354).
2. **Connect:** the chooser lists the ports the browser offers. The page shows the chosen port with its device name
   ("Raspberry Pi Pico (USB serial)") and opens it with the last profile used for that device, or 115200 8N1 with
   DTR and RTS on. For a USB CDC device (the Pico) the baud rate does not matter and the Inspector says so.
3. **Text appears** within one frame of its arrival. The line-end chip says what was found ("CRLF (auto)").
4. **Log the temperature:** select a number in a line (`31.25`), choose "Log this value" from the menu that appears.
   The page proposes a rule from the line around it (`U10 (?<temp>-?\d+(?:\.\d+)?) C`, the number generalised,
   the words kept), opens the logger editor with a live preview over the last 200 lines ("matches 200 of 200; temp:
   31.25 … 31.31"), and a CSV preview of the first rows. Save starts it; a tile appears in the values strip.
5. **Record everything:** Record on the toolbar starts a logger of every line as timestamped text, saved in the
   browser; "Save to a folder…" on it adds the disk copy.

## Interaction rules

- **Autoscroll** follows the newest line while the view is at the bottom. Scrolling up, selecting text or a find
  pauses it; a pill shows "312 new lines ↓" and End or a click on it resumes. Pausing the view never pauses ports or
  loggers. A separate **Freeze** (Space when the terminal has focus) holds the view still while text keeps arriving.
- **Selection** copies plain text (Ctrl+C) and, from the menu, with timestamps or as the raw bytes' escapes.
- **Find** (Ctrl+F): plain text or regex, case switch, next/previous (Enter, Shift+Enter), the count of matches;
  matches in new lines are added as they come.
- **Filter** (Ctrl+Shift+F): show only lines that match, or hide lines that match; several filters combine; the bar
  says how many lines are hidden. Filters change the view only, never what loggers see.
- **Colour rules:** a regex and a colour (text or background); built-in suggestions (`error|fail` red, `warn` amber,
  `ok|pass` green) off by default, one click to add.
- **Bookmarks:** Ctrl+B marks the line at the cursor (or the newest line); Alt+↓ and Alt+↑ jump between them (F1–F12 are the macros'); they are
  listed in the Inspector with their time and can carry a note; bookmarks go into text logs as note lines.
- **Send bar:** Enter sends with the chosen line end (none, LF, CR, CRLF; default from the line ends seen, CRLF for
  the Pico); Up and Down walk the history (kept per port, 200 entries, searchable with Ctrl+R); escapes `\r \n \t \\
  \xHH` are read when "Escapes" is on (the default); local echo shows sent text as a `▸` line (on by default; a device
  that echoes, such as the Pico's `> sine 2000`, still shows both, which is right). Ctrl+Enter sends without a line
  end.
- **Macros:** a row of buttons; each has a name, text (with escapes), an optional line end, and F1–F12; a macro can
  repeat every N ms until clicked again (its button shows the count). Macros are kept per profile.
- **Signals** (their home is the port Inspector’s Signals section; the port's row has DTR and RTS toggles as a shortcut, D445): DTR and RTS buttons show their state; Break (hold or for N ms); CTS, DSR, DCD and RI as small lights
  that blink on change. For devices that report none (most USB CDC), the lights say "not reported".
- **Pause** (on the port's row; D440–D443): the port stays open and is read, but what it sends is dropped until
  Resume; its loggers keep their files and wait; a line at Pause and one at Resume (with the gap hairline) say how long
  and how many bytes; the row, the status line and the Port tab say "paused"; not an undo entry. Freeze holds only the
  view.
- **Reconnect** (D16): when the device goes away, its row says "Waiting for Raspberry Pi Pico…", the terminal shows
  the gap line, loggers keep their files open; when it is back, everything continues. When two granted devices of the
  same kind could match, it asks which; when the browser forgot the grant (a device without a serial number), the
  row shows **Reconnect**, one click to the chooser filtered to that device. "Stop waiting" closes it.
- **Waits:** opening a port (> 150 ms), searching or filtering a large store, saving a log, copying journals to disk,
  opening a saved log: each shows what runs, progress and time left on the status line and at its place.
- **Undo** (D20): every setting change is one entry with words ("Undo: logger temp: rule `U10 …`").
- **The Inspector's tabs** (R16): Port, Logger, Tile, Colours and Macro, each only while it has something to show; ←, →,
  Home and End move between them, one Tab stop. Opening a logger, a tile, the colour rules or a macro selects its tab;
  the others stay one click away. Escape and × close the shown one, and the next tab with content shows. The chosen
  tab is kept per visit (D380–D387).
- **Keys:** a key map (`?`) in the plotter's style. The terminal takes printable keys only when "Type in terminal"
  is on (PuTTY-like: each key is sent as typed, Ctrl+C sends 0x03); otherwise typing anywhere focuses the send bar.
- **Leaving** (D11): closing the tab with a logger running asks first; the browser's own dialog is all a page may
  show, so the status line also says "2 loggers running" at all times.

## Logger editor

- **Rule** rows: Include / Exclude, a regex field with live validation (the error in words under the field), case
  switch. The preview under it marks matches and groups in the last 200 lines in colour.
- **Captures:** one row per capture (a pattern whose named groups are columns, or values `label=value`), added, moved
  and removed; each row with its columns' units and its own preview (how many of the last 200 lines it matches, its last
  lines marked). Under them the logger's columns as the engine makes them (a name two captures share is one column),
  each with a pin that puts it on the values strip, and **Keep the last value** (off: a column whose capture did not
  match stays empty) (U2b).
- **Port:** the open ports, the kept ports and the examples; a logger for a port that is not open waits for it.
  Changing a saved logger's port with Apply moves it (one undo entry; while it runs, its file closes and a new one
  starts there, said before Apply). With no port shown, New logger and Record open the editor on a port to check (U2b).
- **Format** with a sample of the output; **Throttle** (at most one line per … / only on change of …); **Start and
  stop** (by hand, at a line matching…, after N lines, after a time, at a clock time); **Rotation** (none, size, time,
  midnight); **Saves to** (browser only; browser and a folder; browser and one file; in Firefox, which has no folder
  picker: browser only, or browser and downloads, D12). After a browser restart the folder needs one click on
  "Reconnect folder" (D10); lines wait in the journal meanwhile.
- A logger can be duplicated, paused, renamed; deleting one with unsaved lines asks.
- **The Logs tab** (U3a, D423): a tree (one Tab stop; ↑ ↓ Home End move, → ← open, enter and close, Enter or a click
  selects, Delete asks); a press shows the log in the reader (U3b); after a delete the next file shows; on a
  phone the list, then the log alone with “‹ All logs”.
- **The Logs view's tabs** (U3b, D460, D461): a press in the tree previews a log in one reused tab, a double-click (or
  Enter on the tab, Keep open, a find or a filter) keeps it; the tab list is one Tab stop (← → Home End show a tab,
  Delete closes it, Enter keeps it), × and a middle-click close; Ctrl+F finds and Ctrl+Shift+F filters in the shown
  tab, Escape closes them; Ctrl+W stays the browser's. A log being written shows its lines up to when it was opened,
  with Reload (D465). At most 8 tabs and 512 MB; past them the tabs shown longest ago close, said in a note (D464).

## Words

Plain words first, the term next to it: "Line end (EOL)", "Flow control (RTS/CTS)", "Data bits", "Device time",
"Saved in this browser (private storage)", "Copied to the folder every 10 s". Rates in bytes and lines per second.
The Guide (U4b) uses the same words as the controls, names each control as it is labelled, and explains a term the
first time (DTR, RTS).
