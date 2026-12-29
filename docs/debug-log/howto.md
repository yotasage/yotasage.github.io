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
starts a new file; the earlier file stays in Files.

## The SCPI trace's mode

Under the card's buttons, **The SCPI trace** says how the trace is kept while its tick is on:

- **Off:** no trace and no captures.
- **Around faults only:** no rolling trace; only the time around each fault, as captures (below).
- **Folded + around faults** (the default): a rolling trace in which a reply that repeats the one before is folded
  into one `same` line, and the captures. A status question (is its own log on, its settings, its errors) whose answer
  does not change is folded on its own, a line a minute. About six days of four voltage meters fit in 200 MB, and about
  ten days when two of the four measure temperature.
- **Every exchange:** every command and every reply on a line of its own, and the captures. It fills its cap about
  six times faster.

## How much it keeps

A debug log is two files and its captures, each with a cap of its own, counted as they are stored (a part kept
compressed counts at its compressed size): **events** 1 GB (every kind of line but the trace: it rarely gets near
that, so the whole run is kept), **SCPI trace** 200 MB, **captures** 500 MB. Past a cap the oldest part goes (the
trace's or the events' first part stays), and the file says what went and the time span it covered. While the log is
on, each cap says how long it holds at the current rate ("Holds about 10 h at the current rate"), once the first
minute is over. You can change each cap; a change applies at once, also while it records.

If the browser's free space runs low, the tool holds the three caps lower for now (together within a quarter of the
space left), says so in the chip's panel and in each cap's line, and puts them back when there is room. On a full
disk the trace goes first, then captures, never the events; each step is a line in the events.

## Captures

While the SCPI trace is ticked (in any mode but Off), the trace of the last minutes is held in memory. When something
goes wrong (a trigger), the 30 seconds before it and the 30 seconds after it are written to a **capture**: a small
file of its own, kept apart from the rolling trace, so it stays when the trace's cap removes older parts. A fault
while a capture is open makes it longer. The first capture of each kind and source is always kept; past the
captures' cap the least serious go first, and past a limit an hour per kind and source the rest are only counted.

**Mark now** (in the chip's panel) writes the last 5 minutes as a capture, to point at something you just saw. It
says "Writing the last 5 min…" while it writes and the capture's name when done.

**Advanced** (closed to begin with) has every trigger with its tick and, where it has one, its threshold: the worker
250 ms or more late or held up, a link fault, a timeout or a receive error, a storage operation or the log's own
write over 200 ms or a write that failed, the clock jumping over 1 s, an error, a USB port added or removed, the
page frozen or discarded, or over 1 s late while it is visible. It also has the windows (before, after, Mark now's
length) and the episodes' timings. **Reset to defaults** puts the mode, the caps and Advanced back.

## Long faults (episodes)

A fault that keeps going (a meter unplugged and timing out every second) is one **episode**, not a capture after a
capture: its first 10 minutes in full, then a line a minute per kind and source in the events with a 10-second sample
of the trace every 10 minutes for the first hour and every hour after, a new capture when the fault changes (another
kind, another instrument, a value twice as large), and, once 60 seconds pass without it, its last 2 minutes in full.
The chip's panel says while one is going ("A fault going since 02:14: link-timeout …"). Episodes can be turned off in
Advanced; each fault is then a capture of its own.

## The chip

While it is on, the bar at the top reads like **Debug log on · 41 MB · 12 captures** (what it takes in storage; the
captures while they run). Its panel has the file's name, what is kept ("events: whole run · trace: last 9 d ·
12 captures (3 dropped)"), Mark now, an open episode, the lower caps when the free space is low, the way to the card,
and Stop.

## Attach it to an issue

1. Press **Stop** (on the card or in the bar's Debug log panel). A file can be downloaded once it is stopped.
2. Open **Files**. A debug session is two rows: **Debug log: events**, named `InstrumentControl_debug_<date>_<time>.txt`,
   with what the session keeps ("events: whole run · trace: last 9 d · 12 captures (3 dropped)"), and, when the SCPI
   trace wrote, **Debug log: SCPI trace** (`…_trace.txt`). The events row's **Download** gives one text file: a
   contents block first (the session, its files and parts with their time spans, what the caps removed, each capture
   with its reasons), then the events file whole, then each capture whole, each between its own `# ----- begin` and
   `# ----- end` lines. The trace row's **Download** gives the trace compressed (`.gz`: 7-Zip, or `gzip -d`, opens
   it); **Plain** gives it as text, which may be large.
3. Open the file in any text editor if you want to see what is in it. Each line has the time, where it came from,
   what happened and its details; the summary at the end lists the worst hold-ups.
4. Use **Report an issue** at the foot of the page, describe what happened, and attach the file. Issues on GitHub are
   public, so only attach it if you are happy for others to see it.

**Copy debug** (in Settings, About this tool) also offers the debug log's summary as one of its parts, for a quick
look without the whole file.

## Copy it to a folder (long runs)

For runs of weeks, the debug log can be copied to the folder you pick in Files, as the measurement logs are. In
Settings, Logging, the compression table's **In the folder** cell for debug logs says how:

- **Not copied** (the default): the debug log stays in the browser only.
- **Plain:** each part, once it is closed, and each capture, once it ended, is copied as text into a folder named
  after the session. While the folder is set, the parts close every 10 minutes so the copy keeps up.
- **Compressed (.gz):** the same, each file compressed.

The folder keeps parts the browser's cap later removes, so the disk, not the cap, decides how much history you have.
The part being written is never copied; at Stop the rest follow. Files shows the debug rows going to the folder and
"in the folder" once every part is there.

## Delete it

In Files, press **Delete** on the debug log's row. A file that is still being written cannot be deleted: stop the
debug log first.
