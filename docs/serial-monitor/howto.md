# Serial monitor – how to use it

The tool is at [/serial-monitor/main](https://yotasage.github.io/serial-monitor/main). It runs in your browser; what a
port sends and what you log never leave your device. This page is for a visitor: what the tool does, how to do the
main tasks, and where its limits are. The plan and the build notes are in [plan.md](plan.md).

## What it does

It reads a serial port (a COM port, a USB serial adapter, an Arduino or a Raspberry Pi Pico) line by line, with a time
on every line, and keeps millions of lines in reach. **Loggers** write the lines you choose to files, each with its own
rule and format; the latest values they catch show as large **tiles** above the terminal. Seven simulated devices let
you try all of it without hardware.

## The first minute

1. Open the page and choose **Lab board with a temperature sensor** under **Try an example**. It prints a help text,
   then a status line every second ending in `T1 31.25 C`.
2. The example opens with a CSV logger `temperature` already running, a tile **T1** in °C and a colour rule for
   `not ready`. Watch the tile follow the sensor as it warms.
3. Type `help` in the send bar at the bottom and press **Enter**: the board answers.
4. Choose **Start** in the title bar to come back to the start screen and open another device; each one is a tab
   above the terminal.

The **Logs** tab lists the saved logs; the **Guide** tab explains the page section by section, in English and Norwegian. The **Ports** and **Loggers** headers fold their sections; folded, they still show when data comes in and when a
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
- The Inspector has a tab for each thing it can show: **Port**, **Logger**, **Tile**, **Colours** and **Macro**, each
  only while there is something to show. Opening a logger, a tile, the colour rules or a macro brings its tab forward;
  the others stay a click away.
- When the board resets or is unplugged, the port waits and carries on when it is back, with a line showing the gap.
  A port that was open opens again after a reload, as long as the browser still allows it.
- For a Raspberry Pi board, **Reboot to BOOTSEL** opens it at 1200 baud once so it restarts as a USB drive.

## Logging

- **Log this value:** select a number in a line (or right-click it) and choose **Log this value**. A logger that
  catches that value from every line like it starts at once, with a tile for it.
- **Record** on the toolbar logs every line of the port as text with times. Its ▾ can include the lines already shown.
- With no port open, **Record** and **New logger** open the editor and ask which port: an open port, one you connected
  before, or an example. A logger for a port that is not open says "Waiting for … to open" and starts when it opens.
  Change **Port** and Apply to move a logger to another port (its file closes and a new one starts there; Undo moves it
  back).
- **New logger** (or a logger's name) opens the editor in the Inspector's **Logger** tab: the rule (lines to include or leave out),
  captures (one or more: a regular expression whose named groups `(?<name>…)` become CSV columns, with units, or
  values `label=value`; a line matching any of them makes a row, each capture shows its own matches, and **Keep the
  last value** fills the columns a line does not give with their last value), the columns with a pin for a tile,
  the format (CSV, text, JSON lines or raw bytes) and time, when it starts and stops, a new file by size, time or at
  midnight, and **Saves to**. The preview runs the rule on the last 200 lines as you type; a pattern that takes too
  long is stopped and not saved.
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
- While a logger runs, the screen is kept awake (the status line has a chip to let it sleep) and the page asks before
  you leave it.
- If a tab is closed or crashes while logging, the next visit offers the logs it left once: a folder logger's file is
  finished in the folder by itself, and any other log can be saved or downloaded as it was kept.

## Values strip

Each pinned capture is a tile: the latest value with its unit and age, the minimum, maximum and mean of a window and a
small graph, in its logger's colour. Click a tile for its settings (its logger and column come first, with **Edit the logger**; the Tile tab stays open beside the logger's) (label, decimals, SI prefixes, window, statistics).
**+ Lines/s** adds a counter. When lines hold several values (`temp: 21.5, hum: 40`), the strip offers **Show them as
tiles**: one click starts a CSV logger with a tile for each.

## Find, filters, colour rules and macros

- **Find** (Ctrl+F) searches all the lines kept, newest first, as text or a regular expression.
- **Filter** (Ctrl+Shift+F) shows only, or hides, the lines that match; loggers still see every line. A bar in the
  terminal marks hidden lines and opens them.
- **Colours** colours lines or matches; the first rule in the list wins.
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
- The layout is made for a computer; on a phone the examples run, but the side panels are not yet laid out for it.
- Web Serial has no XON/XOFF flow control; use RTS/CTS or the send pauses.
- Long runs on real boards are still being checked: for a log that matters, try a short run first.
