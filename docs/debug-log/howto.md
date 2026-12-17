# The debug log: how to use it

Instrument control can keep a **debug log**: a plain text record of what the browser, the computer and the tool
were doing while it ran. It helps find out why something went wrong, for example a page that was held up for a few
seconds during a long run, or a link to an instrument that was lost. It is off until you turn it on.

## Nothing is sent

The debug log stays on your computer, in the browser's private storage, like the tool's log files. The tool never
sends it anywhere and has no way to. It leaves your computer only if you download it and attach it to something
yourself.

## What it holds

You choose, with a tick per kind of line (Settings → Debug log). Ticked to begin with:

- **Hold-ups:** a heartbeat every 100 ms in the page and in its worker; every beat that came more than 50 ms late,
  and a summary line each minute.
- **The page:** when it was shown or hidden, had the focus, was frozen and resumed by the browser.
- **Clocks:** the computer's clock against the steady clock each minute, and every jump (sleep, a clock being set).
- **Storage:** writes of the log files that took more than 20 ms, a line a minute, the space left each hour.
- **Links:** for each instrument a line a minute (replies, answer times, timeouts, bytes), and USB ports added or
  removed.
- **The computer:** how busy the processor is, the battery and the page's memory, where the browser tells.
- **Other tabs:** each minute, which of the site's other tools are busy in other tabs (names only).
- **The environment:** browser and version, operating system, number of cores, memory class, screen, language and
  time zone.
- **Errors:** errors in the page and the worker (the message and where).

Not ticked to begin with:

- **Idle:** whether you are away and the screen is locked. The browser asks you for permission when you tick it; if
  you say no, it stays off.
- **SCPI trace:** every command sent to an instrument and every reply, with its time. This one grows large.

The file also has the instruments' models and serial numbers, and the page's settings. Have a look at it before you
share it.

## Turn it on

1. Open **Settings** (the last tab on the left, or at the bottom on a phone) and find the **Debug log** card.
2. Tick what you want recorded (the defaults are fine for most problems).
3. Press **Start the debug log**.

While it is on, the bar at the top says **Debug log on** with its size. Press it to see the file's name, to go to its
card, or to stop it. You can change the ticks while it runs; the file notes the change.

The debug log is off in every new tab and every new visit. If you reload the tab while it is on, it stays on and
starts a new file; the earlier file stays in Files. It keeps at most 200 MB: past that, the oldest lines go, and the
file says so.

## Attach it to an issue

1. Press **Stop** (on the card or in the bar's Debug log panel). A file can be downloaded once it is stopped.
2. Open **Files**. The debug log is listed with the tag **Debug log**, named
   `InstrumentControl_debug_<date>_<time>.txt`. Press **Download**.
3. Open the file in any text editor if you want to see what is in it. Each line has the time, where it came from,
   what happened and its details; the summary at the end lists the worst hold-ups.
4. Use **Report an issue** at the foot of the page, describe what happened, and attach the file. Issues on GitHub are
   public, so only attach it if you are happy for others to see it.

**Copy debug** (in Settings, About this tool) also offers the debug log's summary as one of its parts, for a quick
look without the whole file.

## Delete it

In Files, press **Delete** on the debug log's row. A file that is still being written cannot be deleted: stop the
debug log first.
