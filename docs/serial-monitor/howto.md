# Serial monitor – how to use it

The tool is at [/serial-monitor/main](https://yotasage.github.io/serial-monitor/main). It runs in your browser; what a
port sends and what you log never leave your device. This page is for a visitor: what the tool does, how to do the
main tasks, and where its limits are. The plan and the build notes are in [plan.md](plan.md).

## What it does

It reads a serial port (a COM port, a USB serial adapter, an Arduino or a Raspberry Pi Pico) line by line, with a time
on every line, and keeps millions of lines in reach. **Captures** find values in the lines, made of plain steps (no
regular expressions needed); **tiles** above the terminal show the latest of a value, and **loggers** write the lines
or the values you choose to files, each with its own rule and row. Seven simulated devices let you try all of it
without hardware.

## The first minute

1. Open the page and choose **Lab board with a temperature sensor** under **Try an example**. It prints a help text,
   then a status line every second ending in `T1 31.25 C`.
2. The example opens with a capture `temp` (the text between `T1 ` and ` C`, read as a number), a CSV logger
   `temperature` already writing it, a tile **T1** in °C and a colour rule for `not ready`. Watch the tile follow the sensor as it warms.
3. Type `help` in the send bar at the bottom and press **Enter**: the board answers.
4. Close the terminal with the **×** at the right end of its tabs to come back to the start page and open another
   device; the ports and loggers keep running meanwhile, and **Back to the terminal**, Escape, a port's row or the
   **Monitor** tab brings the terminal back. Each device is a tab above the terminal. The examples have port names
   of their own, as real ports have: **SCOM1** is the lab board, SCOM2 the weather station, up to SCOM7.

The **Captures** tab holds the capture builder beside the list of captures; the **Logs** tab lists the saved logs; the **Guide** tab explains the page section by section, in English and Norwegian. The **Ports**, **Captures** and **Loggers** headers fold their sections; folded, they still show when data comes in and when a
logger writes.

## Connecting a real port

- **Edge and Chrome** (and Opera) on a computer: **Connect a port** (or **Port ▾ → Connect a port…**) and choose the
  port in the browser's list. **Firefox 151 and later** asks you to install a small site-permission add-on the first
  time; that is how Firefox allows Web Serial. Other browsers, and phones, can run the examples only.
- The port's settings are in the **Inspector** on the right (click the port in the Ports panel or on the status line):
  baud rate, data bits, parity, stop bits, flow control, DTR and RTS, a break, the traffic and line-error counters, and
  a pause after each character or line for slow devices. A change is kept for this kind of device and can be undone.
- Each open port's row has **DTR** and **RTS** (many boards stop sending or reset when DTR changes) and **Pause**:
  the port stays open, but what it sends is dropped until **Resume**, and its loggers wait with their files open. A
  line in the terminal marks the gap. The Guide's **Pausing and signals** tells Freeze, a logger's Stop, the port's
  Pause, Close, DTR and RTS apart.
- The Inspector has a tab for each thing it can show: **Port**, **Logger**, **Tile**, **Capture**, **Colours** and
  **Macro**, each only while there is something to show. Opening a logger, a tile, a capture, the colour rules or a
  macro brings its tab forward; the others stay a click away. The panel-right button at the right end of the toolbar
  shows and hides the Inspector; on a phone it is **Inspector** in the bar at the bottom.
- When the board resets or is unplugged, the port waits and carries on when it is back, with a line showing the gap.
  A port that was open opens again after a reload, as long as the browser still allows it.
- For a Raspberry Pi board, **Reboot to BOOTSEL** opens it at 1200 baud once so it restarts as a USB drive.

## Logging

- **Log this value:** select a number in a line (or right-click it) and choose **Log this value**. It makes a capture
  of that value, a CSV logger that picks it and a tile, at once. **Capture this value** makes only the capture.
- **Record** on the toolbar logs every line of the port as text with times. Its ▾ can include the lines already shown.
- With no port open, **Record** and **New logger** open the editor and ask which port: an open port, one you connected
  before, or an example. A logger for a port that is not open says "Waiting for … to open" and starts when it opens.
  Change **Port** and Apply to move a logger to another port (its file closes and a new one starts there; Undo moves it
  back).
- **New logger** (or a logger's name) opens the editor in the Inspector's **Logger** tab: the format (CSV, text, JSON
  lines or raw bytes) and time, **Values and row** (below), the rule (lines to include or leave out), when it starts
  and stops, a new file by size, time or at midnight, and **Saves to**. Under it the file's next lines are shown as
  they will be written, from the last 200 lines; a pattern that takes too long is stopped and not saved.
- **Saves to:** every line is first kept in this browser. In Edge and Chrome you can choose a folder; the log is then
  copied there every 10 s and becomes one file when the logger stops or starts a new file. The folder is remembered;
  after a browser restart a **Reconnect folder** bar asks once, and the copy catches up. Browsers refuse system folders
  (AppData, Program Files, Windows): choose one of your own, such as one in Documents.
- **Firefox** has no folder picker: a logger keeps its lines in the browser and downloads each finished file (when it
  starts a new file and when it stops).
- The **Logs** tab in the title bar lists the logs kept in this browser, from this visit and earlier ones, by day and
  logger. A click shows a log on the right in a preview tab, which the next click replaces; a double-click or **Keep
  open** keeps it in a tab of its own, so several logs can be read side by side. In a tab, **Ctrl+F** finds,
  **Ctrl+Shift+F** filters, **Ctrl+A** and **Ctrl+C** copy; **Details** shows where it is saved and its times, with
  **Download**, **Save to folder** and **Delete** (which asks). A log still being written shows its lines up to when
  it was opened; **Reload** brings the rest. On the Monitor, the Loggers section ends with a link to the tab.
- **Several logs at once:** Ctrl-click (⌘ on a Mac) adds or takes away a log, Shift-click selects every log between,
  **Ctrl+A** every log shown; each line has a checkbox, and a day's or logger's box selects all its logs (on a phone,
  tap a checkbox, then each tap adds or takes away a log). **Delete N logs** asks once for them all and leaves out
  logs still being written; **Download** and **Save to folder** take each one. Escape ends the selection.
- While a logger runs, the screen is kept awake (the status line has a chip to let it sleep) and the page asks before
  you leave it.
- If a tab is closed or crashes while logging, the next visit offers the logs it left once: a folder logger's file is
  finished in the folder by itself, and any other log can be saved or downloaded as it was kept.

## Captures, tiles and logs

A **capture** finds a value in a port's lines and names it; a **tile** shows one value of one port; a **logger**
writes the values it picks from one port's lines to a file, a row at a time. Tiles and loggers name a value and the
list of captures says where it comes from. The Guide's chapter of the same name has figures worked out by the page.

- **Captures** are one list for the whole page, in the **Captures** section on the left, one line per capture with its
  name (click it to open the capture). The **Captures** view lists them in full: each row says in words what it does,
  each value's latest reading, a pin for a tile, and **Used by** (its tiles and loggers, each a link). A capture
  belongs to no port: tiles and loggers each choose their port and pick its value by name, so one capture serves
  every port that prints such lines.
- **A capture is a few steps**, read from the top, each keeping a part of the line: which lines (contain, start with,
  do not contain), narrow it down (text after, before or between; field N split by `,` `;` tab, space or `|`; the
  word after; the Nth number or word), and read it as (a number, a whole number, N digits, hex, binary, text, a time
  `h:mm:ss`). The lab board's `temp` is "the text between `T1 ` and ` C`, read as a number". **Ignore upper/lower
  case** on a step finds `T1` and `t1` alike. **Modifiers** change the value once found: lower or upper case, trim,
  replace, × scale and + offset, words to numbers (`ON` → 1), decimals. Two other kinds give several values at once:
  every `label=value` pair, and a regular expression of your own (each named group a value).
- **Making one:** right-click a number in the terminal › **Capture this value** (the steps are written for you), **+**
  in the Captures section or the Captures view, or an example with **Use** (each example has its own sample line). The
  builder is in Inspector › **Capture** and in the **Captures** view; both edit the same capture. It shows a sample
  line with the value marked and what each step leaves of it; the terminal marks the value in every line on screen.
  **As a regular expression** shows the pattern the steps become, with **Explain** (piece by piece in words) and
  **Edit** (to change it by hand; Undo brings the steps back). **Apply** saves it as one undo step.
- **A tile** is a port and a value: the latest value with its unit and age, the minimum, maximum and mean of a window
  and a small graph. **+ Tile** in the strip makes one for the port shown; so do the pins and Log this value.
  Inspector › Tile chooses its **Port** and **Value**; a tile made before its port opens says "Waits for …" and shows
  the value once the port opens. **Comes from** names its value, port and capture, with **Edit the capture**. A tile
  needs no logger. **+ Lines/s** adds a counter; when lines hold several values (`temp: 21.5, hum: 40`) the strip
  offers **Show them as tiles** (a capture and a tile each, no logger). A tile shows its value's name unless you
  give it one: double-click it (or press F2) and type in **Name on the tile**.
- **Meter view:** press **▣** at the strip's end to see the values as big meters, for a bench across the room; the
  ports and loggers run on underneath, and Escape, ▣ or **Back to terminal** brings the terminal back.
- **What a logger writes:** its **Values and row** ticks values from the list (**New capture…** opens the builder),
  then the row: CSV and JSON columns as chips in order, each with its header (units in square brackets, `temp [°C]`);
  **Name in the file** gives a value another name in this logger's file only (`temperature` for `temp`); for text, the time and the whole line or
  a template such as `{time}  T1 = {temp} °C` (`{port}` writes the port's name, such as SCOM1); raw is the bytes as they came. **When a row is written:** for each line
  that gives any of its values, the same with the others at their latest, only when a line gives all of them, or at
  most every few seconds with the latest values (for a device that prints its values on different lines).
- **Rename** a value in the logger editor and it changes everywhere. **×** on a capture deletes it; if tiles or
  loggers use it, it names them first, and Undo brings it all back.

## Find, filters, colour rules and macros

- **Find** (Ctrl+F) searches all the lines kept, newest first, as text or a regular expression.
- **Filter** (Ctrl+Shift+F) shows only, or hides, the lines that match; loggers still see every line. A bar in the
  terminal marks hidden lines and opens them.
- **Colours** colours lines or matches; the first rule in the list wins.
- A regular expression in any of the three that takes over a second on one line is turned off, and the page names the
  line. The lines and the loggers go on. Change it, or choose **Turn on again**.
- **Marks** (Ctrl+B) bookmarks a line; Alt+↑ and Alt+↓ jump between them.
- **Macros** in the row under the send bar send a text with one click or a key; a macro can repeat, and can be sent on
  every connect. Right-click a macro to edit it.
- The send bar reads escapes such as `\r`, `\n` and `\x0D`, keeps a history (↑ ↓, Ctrl+R to search) and picks the line
  end; **Type in terminal** sends each key as you press it (Ctrl+] stops).

## Saving and opening

**Save ▾** on the toolbar:

- **Save session…** writes a `.serial.json` file with your ports, loggers, macros, colour rules, tiles, filters and
  view settings, never the lines received. **Open session…** shows what the file holds and what would start before
  anything runs; Undo puts your earlier setup back.
- **Save the terminal** saves all the lines of the shown port, or the filtered view, with or without times.

## Keys

| Key | Does |
|---|---|
| Space | Freeze the view while lines keep arriving, and let it go |
| End | Go to the newest line and follow |
| Ctrl+C, Ctrl+A | Copy the selection, select all |
| Shift+F10 | The terminal's menu (as a right-click) |
| Ctrl+F, Ctrl+Shift+F | Find, filter |
| Ctrl+B, Alt+↑, Alt+↓ | Bookmark, previous, next |
| Enter, Ctrl+Enter | Send with the line end, without it |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo (every setting) |

## Limits

- Text only for now: a hex view, binary framing and live plots of the values come later.
- On a phone the terminal fills the screen and the side columns open as sheets from the bar at the bottom.
- Web Serial has no XON/XOFF flow control; use RTS/CTS or the send pauses.
- Long runs on real boards are still being checked: for a log that matters, try a short run first.
