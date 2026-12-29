# Instrument control: how to use it

The page is at `/instruments/main`. It reads bench instruments over USB and writes what it reads to log files. It
only reads: it never changes a setting or an output. Nothing leaves your computer.

## Finding your way

The page is as high as the window and does not scroll; each view scrolls inside itself when it must.

- **The top bar** has the way home, the tool's name with **Read-only** beside it (press it for what the tool does,
  how it is checked and what is not done yet), and at its right, as in the site's other tools, light, dark or high
  contrast, EN/NB for English or Norwegian, search (Ctrl K), share and the gear for the site's settings (on a phone,
  theme and language are in those settings).
- **The rail** at the left holds the five views: **Instruments** (the cards or the bench view, and everything about
  connecting), **Files** (the log files, the copy to a folder, Combine files), **Clocks**, **Diagnostics** (with the
  count of new warnings on it) and **Settings**. The arrow keys move between them. Under the views, the list of your
  instruments shows each one's state (a green ring while it logs); press one to open its inspector, or use its ⋯
  (or a right-click) for **Details** and **Remove…**. The rail folds to a strip of icons on narrower windows (up to
  1366 px); the button at its foot opens or folds it, and choosing what the window would choose goes back to that.
- **The run bar** across the top of the view is there in every view: whether it logs, for how long and how much, how
  many instruments are connected or logging, **Start all** and **Stop all**, and three small buttons that open a
  panel each: **Stop time**, **Note** (a line for the events file) and **i** (about a run). New warnings show there
  too ("2 new warnings"), and lead to Diagnostics, where the new ones are tinted and marked NEW.
- **Details** on a card (or on a front in the bench view) opens that instrument's **inspector** at the right of the
  view: its warnings, every counter with a pin, how it logs, its name, units and look, its clock, the console and a
  meter's own files. The cards stay in sight beside it. One inspector is open at a time; its ×, Escape or **Details**
  again closes it.
- An **i** at the end of a title opens the explanation of that part.
- On a phone the views are a bar at the bottom of the window, and the page scrolls.

## What you need

- Edge or Chrome on a computer (the page uses Web Serial, which phones and Firefox do not have).
- The instruments on USB, set to their virtual COM port (VCP) interface: Rohde & Schwarz HMC8012 multimeters and
  HMC8042 power supplies.
- No instruments at hand? Press **Try with simulated instruments**, or open `/instruments/main#sim`. Everything
  simulated is marked "Simulated", also in the file names (`SIM0001` …).

## Connecting

1. **Add instrument**: pick the instrument's USB port in the browser's list. Do this once per instrument; the browser
   and the page remember it.
2. **Connect all**: opens every remembered instrument that is plugged in. An instrument that is unplugged and
   plugged in again is found by itself. One that stops answering, or whose link ends while its USB port is still
   there, is tried again by itself: five times in the first seconds, then every 5 minutes, after five of those every
   10 minutes, after five more every 15 minutes, never given up. **Connect all** tries it at once. Its log goes on in
   the same file (in a new one after a gap of over an hour).
3. Each instrument gets a card with its model, serial number, state and live reading. Connecting sends only
   questions. **Disconnect** on a panel closes that instrument; **Connect** on the same panel brings it back.
4. **Connect on load**: in **Settings**, "Connect all instruments when the page opens" does what **Connect all** does
   each time the page opens, without a click. It is off until you turn it on; when it has connected, the Instruments
   card says "Connected on load (setting)" with **Change**, which opens the setting.
5. **Reconnect after a reload** (in **Settings**, on unless you turn it off): after a reload of the tab, the
   instruments that were connected just before connect again, and only those.

A meter left **streaming** (by another program, or an earlier tab, that sent it `DATA:STREAM 1`) sends readings
without being asked, so the tool cannot identify it. Its port's line says so and offers **Stop the stream**, which
first asks: "Send "DATA:STREAM 0" to …? It is the only line sent." **Send DATA:STREAM 0** sends that one line, waits
until the meter is quiet, and then identifies and connects it as usual; **Leave it streaming** sends nothing. Nothing
is sent to a streaming meter unless you ask. It is offered only for a port with an HMC8012's USB id; another port
that looks streaming says to switch the instrument off and on. (So far checked on simulated meters only: on real
meters the button is off, "Not tried on real instruments yet", until a first test on the bench.)

The page only asks questions. It cannot read whether an instrument is in Local or Remote, so it says neither: a
display shows the link, "Reading", "Paused" or "No link". **Pause reading** stops the page's questions to that instrument (for example while you
change a setting at it); **Resume reading** goes on. The log has a gap in between.

What the page shows of an instrument's own state:

- **Log** on a display (Screen look and the Bench view) is the meter's own log, the one it writes to its USB stick,
  read again every 2 s. The page's own logging has its own signs: the green outline, "Logging" and the file.
- **HOLD** pressed at a meter: no question is known yet that tells the tool, so it does not know HOLD and never
  guesses it from a reading that stands still. The held reading is written as the meter shows it, one row per
  reading, until HOLD is released. (The tests of the second run look for a question that tells HOLD.)
- A supply's **CV or CC** is shown only as its status register reports it. When the register reports neither (one
  of the owner's supplies does), no mode is shown: the page does not guess it from the current.
- A supply's own **Log** is not read: its display shows "Log?" (not dark as if off), and hovering or focusing it says
  so.
- A supply's display shows its **total power** (the channels' volts times amperes summed), as its own status line does.
- A link that ended says so once ("Lost: waiting for it to come back") with why in plain words (unplugged, the link
  broke, it stopped answering, its port is stuck). The browser's own words are under **Details** ("Last text from
  the link").
- A lost or not-answering instrument is tried again by itself, and never given up while its USB port is there: under
  its actions (on a front, across its display) **Next try 04:20** counts down to the next try. **Connect**, where
  Disconnect was, tries it at once ("Trying to connect…" while it does); **Disconnect** beside it, where Pause reading
  was, ends its log and stops the tries. The other instruments go on logging meanwhile.

## Names and the console

In an instrument's inspector (**Details** on its card, or on its front in the Bench view), every instrument has two more parts:

- **Your name for it**: up to 24 characters, such as "Left meter", shown beside the model and serial number on the
  card, the front, the tab, the diagnostics and Copy debug, and written in the events file. It is never put in a data
  file's name or header. Clear the field and press **Save name** to take it away. Real instruments keep their names
  from visit to visit; a simulated one keeps it in this tab only (also after a reload).
- **Console**: type one read-only query, such as `*IDN?` or `SYST:ERR?`, and press **Ask** (or Enter). The answer
  appears under it with its time and how long it took; after 1 s without an answer, the meter's error queue is shown
  instead. Up and Down bring back the last 50 queries. A line with `;`, a line that is not a query (does not end in
  `?`), and the `MEAS`, `READ`, `DATA`, `HCOP` and `LOG` queries are never sent: the page says why and keeps the line
  so you can change it. A query that is not on the instrument's list of read-only queries is refused the same way. A
  query goes ahead of the tool's own questions, so it can be asked while logging. Each query and answer is in the
  events file and the diagnostics. **Which queries?** under the field lists the instrument's read-only queries; a
  query picked from it goes into the field, and Ask sends it.

## Warnings

Missed answers, faults, error-queue entries, trips, lost links and a stuck port are warnings. A card (left of
**Details**) and a front in the Bench view (beside the model's name) show how many are **new since you last
acknowledged** them; the mark opens the details, where **Warnings** says how many are new and how many in all since
the instrument connected, by kind, and **Acknowledge** takes the mark away until something new happens. Nothing is
deleted. A missed answer is a warning, also when the meter misses a question while it starts or stops its own log (it does);
the entry then says so ("It came 1.2 s after the meter's own logging started."). After a missed answer the readings the meter made meanwhile still get their rows, with the value it showed
before (their own values are not known).

## Diagnostics and Copy debug

The **Diagnostics** view (its tab carries the count of new warnings; the run bar's warnings and **Show the history**
under an instrument's warnings lead there too) has everything each instrument reported since it connected in this visit, newest first: the
time to the millisecond, the instrument, the kind, the message, the question that was asked and the raw text the
browser or the instrument gave. The connected (and recently connected) instruments are listed at the top with their
state and new warnings; one click shows one of them, or all. Filter by kind (each with its count) or by text, and
press a row's time to see the entry in full. **Acknowledge** (this instrument) and **Acknowledge all** take the marks
away; a new warning brings them back, also while the view is open. Each instrument keeps its newest 2 000 entries.
The Missed counter in an instrument's details can be higher than its missed answers here: it also counts the tool's
own follow-up questions after a timeout.

**Copy debug** (in the Diagnostics view, and under Settings → About this tool) takes the state of everything at that moment: the
instruments' state and readings, counters and latency, the diagnostic entries (the newest 200 of each, or as many as
you choose), the session and its files (names and sizes, never their contents), and the page's settings and
environment (browser, the page's commit, screen size). Untick what you do not want; the size is shown. **Copy to
clipboard** copies it as JSON, to paste to someone helping you or to an AI; **Download JSON** and **Download CSV**
save it (the CSV has the state as key,value rows, then the entries as rows). If the browser does not allow the
clipboard, the text is shown selected to copy by hand.

For a problem that is hard to catch, Settings has a **Debug log** that you start and stop yourself: a record kept on
this computer, to download from Files and attach to an issue. While it is on, the run bar says so. How it works:
[the debug log's guide](../debug-log/howto.md).

## Logging

- **Start logging** on a panel, or **Start all**. **Stop logging** or **Stop all** closes the files. After
  **Start all**, an instrument that connects later starts logging by itself; one you stopped yourself stays stopped.
- Once a run has logged for 10 minutes, whatever would end it (Stop all, a card's Stop logging or Disconnect,
  Disconnect all) asks first, right where the button is, and says that the files so far are kept; "Keep logging"
  or Escape goes on. A shorter run stops at once. **Settings** has the switch and the minutes.
- A panel's reading is dimmed and says "not updating" when the instrument is not read or the reading is over 5 s old.
- A panel shows "Rows a second" (what is written to its file) while it logs and "Readings a second" when it does not.
- A meter's file has one row per reading in the meter's own log format; the INL & DNL analyser and the plotter open
  it. A supply's file has a row per poll while any output is on; with every output off nothing is written.
- The events file says what happened and when: connects, state changes, gaps, your notes (the note field). Each
  run gets its own; it starts with what happened since the last one and with every instrument's state. If the tab
  closes or crashes before the next run, what happened since the last one is not lost: the next visit puts it in an
  events file of its own.
- Files are kept in the browser's private storage until you **Download** or **Delete** them. A file can be downloaded
  once it is finished. Files left by a tab that closed or crashed are listed as recovered when the page loads.
- The list shows the **newest first**. Above it, **Sort** orders it by date and time, name, size or model or
  instrument, and the button beside it turns the order round (the sort is kept for your next visit). The search box
  finds files by name, model, serial number or nickname (case and accents do not matter), and the three lists keep
  only one kind (data, events, combined, from a meter, debug logs), one model or one instrument, and a time (the
  last hour, today, the last 7 or 30 days, or between two dates). A filter that is on is drawn in blue, the list's
  head says how many files it shows ("3 of 12"), and **Show all** brings every file back; the filters last until
  the page is reloaded. They only change what the list shows: Combine files and the folder copy still see every file.
- **Save logs to a folder** (top of the Files view; Edge or Chrome on a computer, not Firefox or a phone) copies every log file
  started from then on to a folder you pick, a part every 10 s while it is written, joined into one file under the
  same name when its log stops (`-2` if the name is taken there). The files stay in the browser too, until you
  delete them. Files started before the folder was chosen stay in the browser; **Save to the folder** on a finished
  or recovered file copies it whole. **Change folder** picks another, **Stop copying** stops (with **Undo**). When
  the browser takes the permission away (after it restarts, or as you allow it) the page says so and offers
  **Reconnect folder**: one click, and what is missing is copied. Nothing is lost meanwhile.
- **Compressing files** (Settings, Logging) is a small table: a row for each type of file as Files names them (data
  files, events, combined, from a meter, debug logs), a column for the browser and one for the folder (on a phone,
  a block per type). **Reset to defaults** gives back the defaults: every type compressed when finished in the
  browser, plain in the folder. Types already compressed stay so when you set one back to Plain.
  - **In the browser: When finished** (the default) keeps a finished file compressed (gzip): a log once it is
    stopped, a combined file, a file read from a meter, each closed part of a debug log (also while it is still
    written). A night's log files then take about a seventh of the room. In Files such a file has a small **gz** mark
    and both sizes ("4.3 MB → 612 kB"), and "Compressing…" while it is done (a second or two for a large file;
    readings go on meanwhile). **Download** still gives the plain file, the same bytes as before; **.gz** beside it
    gives the compressed file, which most programs and `gzip -d` open. Sorting by size goes by the room a file takes.
  - **While written** (data files, events and debug logs only: a combined file and a file from a meter are written
    in one go) also compresses a file as it grows: every 5 minutes, what it gained since the last time is compressed
    once and kept beside it, and only the last minutes stay plain, so a long night takes a seventh of the room as it
    goes. A crash or a closed tab loses nothing: the plain minutes are kept as before. Files shows the **gz** mark
    while it grows, its plain size and what it takes now. Compressing in 5-minute pieces takes almost no more room
    than the whole file at once (0.1–0.3 % more, measured). **Plain** keeps that type as it is written.
  - A file on its way to a folder stays plain in the browser until it is whole there (the copy reads it as it grows).
  - **In the folder: Compressed (.gz)** (Plain is the default): the copy is written plain while the file grows, as
    before, so a crash leaves its rows readable there; once the file is whole in the folder (its log stopped, or Save
    to the folder, or a combined file made), it becomes `<name>.gz` there. The plain copy is deleted only after the
    `.gz` was read back and found to hold the same bytes, so a crash meanwhile leaves the plain file whole. A name
    already taken by another `.gz` gets `-2`. Debug logs are not copied to the folder.

### Rate, format and size

- **Logging mode** (in an instrument's inspector) and **Logs of every instrument** / **Logs of every
  HMC8012** (Settings) choose how a log is written; an instrument takes its model's choice, the model the tool's,
  and **As …** goes back to the level above. **Instruments that differ** in Settings lists the ones with their own.
  Pick a mode, then set what it needs under it:
  - **Every reading** (the default): one row per reading the instrument makes. The INL & DNL analyser needs these
    files, in the HMC format.
  - **One reading every x s** (0.5 to 3600 s in steps of 0.5; 10 s at first): the instrument is asked for one
    reading every x seconds, an instantaneous value and not a mean, so far less flows over the link and the files are
    smaller. While it logs, its card's value updates as often, and the card says so. A plain CSV file is named
    `…_every10s.csv`; an HMC file keeps `.CSV` and says the interval in its header.
  - **Mean over x s** (1, 2, 5, 10, 30 or 60 s): one row for each interval of this computer's clock that had a
    reading, stamped at its start, with the mean, min, max and the count of readings in it (a supply: the mean,
    min and max of each channel's voltage and current, a channel that is off left blank). An interval without a
    reading writes no row. Always plain CSV (the HMC format has no room for min, max and count), named
    `HMC8012_<serial>_<n>_avg10s.csv`; the plotter opens it, the INL & DNL analyser does not.
  - **Format**, for every reading and one reading every x s: **HMC format** (the instrument's own log format) or
    **Plain CSV** (comma-separated text with a line of names and units and the local time of each row,
    `HMC8012_<serial>_<n>.csv`).
  - **Only when it changes**, with any mode: a row only when the reading (or a mean's mean, min and max) differs from
    the row before (a meter's value or its flag such as Overrange; a supply's voltage or current of either channel,
    or an output switched on or off), and one at least every minute while it stays the same. Between two rows the
    reading stood as the row before; no row for more than a minute means the link was lost (the events file says
    when). The first reading after a start, a new file or a lost link is always written, and so is the last one
    before a stop. The file's header says it was written this way, and **Combine files** lets each row stand until
    the next. The size beside Start then says "at most", since a reading that changes every time writes every row.
    Under the box, a **Tolerance** lets a noisy but steady reading write rows only on a real change: for a meter
    **Absolute** (in the reading's own unit: V, A, Ω, °C …, as the meter's function), for a supply **Voltage** (V)
    and **Current** (A) apart, and **Relative** (in % of the last row's value) for both. Under **Settings** the
    tool's own plan, which reaches every instrument, shows all three absolute fields (**Meter**, **Supply,
    voltage**, **Supply, current**) with a line saying which applies to which. A reading counts as changed when it is beyond the tolerance, as numpy's
    `isclose` decides it: |new − last row| > absolute + relative × |last row| (so with both set, their sum is the
    allowance). Both 0, the default, writes every change of the reading as sent. A flag such as Overrange, or an
    output switched on or off, always counts; a supply compares each channel's voltage and current, a mean its mean,
    min and max. A reading left out is the one written when the file closes, as it was taken. The file's header and
    a combined file's say the tolerance.
- Beside **Start logging** and **Start all**, "≈ 1.6 MB an hour" says how fast the files will grow with the choice
  made (a supply with every output off writes nothing, so none is shown for it).
- A change while a log runs applies at its next start; its card says so.

### Stop by itself

- **Stop time** in the run bar: **Stop after** h:mm (such as 1:30) or **Stop at** a time of day (the next time the
  clock shows it, with the date when it is not today), then **Set**; the button then says "Stops in 1:29:10". The
  same is in each instrument's inspector for that instrument alone. Chosen before a start it is used at the start ("Stops 1:30 after Start all."); during a run it
  is set at once and the time left is shown, ticking. **Cancel** takes it back.
- While a stop time is set, the time left is also on the line above a logging instrument in the bench view (its own
  time, or the run's when that comes first) and, on a phone, in the strip at the bottom (a timer mark and the time of
  the stop that comes first).
- At its time the logs stop exactly as Stop does, without the question, and the events file has a `scheduled-stop`
  line. The time is kept by the page's worker, so a hidden window does not delay it. At most 7 days ahead.
- Reloading or closing the page ends the logs and drops the stop time; after a reload the page says so.

### Combine files

- In the Files view, beside the log files, **Combine files** lists every data file with a tick box; this session's finished files of
  every reading are ticked, earlier sessions' are not. A file still being written, a file of means or one of another
  instrument is shown with the reason and cannot be ticked.
- Choose **A row every** 0.2, 0.5, 1 (the default), 2, 5, 10 or 60 s and press **Make a combined file**. The result,
  `Combined_<date>_<time>.csv`, is plain CSV with a row at every whole multiple of that interval of this computer's
  clock, a column for each meter and four for a supply (U1, I1, U2, I2), and `#` lines that say the rule and each
  column's instrument, reading period and files.
- Each cell is that instrument's latest reading at or before the row's time, as the instrument sent it, never
  interpolated. It is blank when that reading is older than the interval or 1.5 of the instrument's reading periods,
  after its file ends (until its next file starts), for an off channel or an over-range reading. A row where every
  cell is blank is left out.
- **Download** beside the sentence on what was made gives the combined file, and **.gz** gives it compressed.
- The file is listed with the others ("Combined file"), to download, save to the folder or delete; the line under
  the button says how many rows and columns it has and from when to when (or that it has no rows, when none of the
  files had a reading near any row's time). A night of four instruments combines in about a second; a longer wait
  shows its progress and the time left. The files it reads cannot be deleted until it is done.
- While it is made, **Cancel** beside the button stops it; nothing of it is kept.
- Checked on simulated instruments and hand-made files only so far.

## Clocks

- The **Clocks** view lists each HMC8012's and HMC8042's clock against this computer's: "6.116 s behind this
  computer, ± 4 ms · measured 2 min ago", and draws each as a mark on one axis with this computer's clock in the
  middle (behind to the left, ahead to the right). It is measured with queries only (`SYST:TIME?`, `SYST:DATE?`) once after
  the instrument connects (a wait of 1–2.5 s, shown in the section) and when you press **Check clocks**; a card's
  back and the bench view's details have the same line with **Check clock** for that one instrument. Only what was
  measured is shown; nothing is guessed between measurements.
- What it means: the tool's own files always take this computer's time, so the offset does not change them. (Their rows
  keep the scale they start with, which leaves this computer's clock by about a second a day; the events file's hourly
  `# clock pair` lines say by how much.) The
  instruments' own log files (on their USB sticks) and their screens take their own clocks. Instrument clocks
  drift (two HMC8012s can move apart by several seconds a day), so a measurement is right when it was made and drifts
  after.
- **Set clocks from this computer…** opens a dialog of the connected instruments with their offsets and a tick box:
  - a meter is ticked when its own log is known to be off; a meter whose own log runs cannot be ticked (its log's
    times would jump; stop that log at the meter first), and the tool asks the meter again right before setting it;
  - a supply is never ticked by default: the tool cannot tell whether a supply logs on its own (its Log is not
    read), so tick it only if it does not.
  **Set the ticked clocks…** says exactly what is sent and to which instruments; **Set the clocks** sends this
  computer's date and time (`SYST:DATE`, then `SYST:TIME` timed to the start of a second), `*OPC?`, `SYST:ERR?` and
  `SYST:LOC` (which gives the keys back), measures each again, and shows each one's offset before and after, or why it
  was not set. The events file has a `clock-set` line for each.
- When to set: before a run whose instruments' own logs you want to line up with the tool's files, with the
  instruments' own logs stopped. Setting clocks has so far been checked on simulated instruments only and has not
  been tried on the real ones yet: until then a real instrument cannot be ticked ("Not tried on real instruments
  yet"), and only the simulated ones can be set. Measuring works on all.

## Files on the meter

- An HMC8012's inspector (**Details** on its card or its front; the Files view has a button to it for each meter) has **Files on the meter**: **List its USB stick**
  shows the log files the meter wrote there itself, each with its rows as the meter says and the size and read time
  estimated from them; **List its internal memory** does the same for its own memory (the meter can take a few
  seconds to answer). Nothing on the meter is changed or deleted.
- **Read to this computer** reads one file over the USB cable at about 30 kB a second: a day's log of 3 MB takes
  about 100 s. The wait shows the bytes so far, the rate and about how long is left. The file is saved byte for byte
  under the meter's own name (`A0-2.CSV` when that name is taken) and listed in **Files** as a stick file, with
  Download and the folder like any other file; the INL & DNL analyser reads it as it reads the meter's stick on a PC.
- While a file is listed or read, the meter's readings pause (the log has a gap there, as with Pause reading), and its
  **Start logging**, **Pause reading** and **Disconnect** wait until it is done; so do **Start all** and
  **Disconnect all**.
- **Cancel** keeps nothing, but the meter goes on sending to the end of the file (up to about 100 s for 3 MB): the
  tool sends it nothing until it has finished, as a line sent into its answer would cut it short.
- It is refused, with the reason, while the tool logs that meter (its rows would stop for minutes: stop its log
  first), while the meter's own log runs (stop it at the meter; the tool asks again right before), while it is left
  to its front panel, and for a file the meter did not list on this connection (list again after a reconnect).
- A supply's files are not read: read its stick on a computer, or put it in a meter.
- Reading a meter's files has so far been checked on simulated meters only: on a real meter the List buttons are
  off ("Not tried on real instruments yet") until a first test on the bench. Once allowed, read a file a while after
  its log stopped (the meter may still be writing the end of it to the stick).
- With a folder set, a file read from the meter goes to the folder once it is whole; a cancelled or failed read
  leaves nothing there.

## Cards, details and pins

- A card has, from the top: the state's mark (a green dot: connected; a breathing green dot: logging; two amber
  bars: held up or paused; a triangle: lost or stuck), your name for it or its model, the serial number and SIM for
  a simulated one; the display; one line that says whether it logs, with the rows and the file; the pinned items;
  and the buttons: **Start logging** or **Stop logging**, **Pause reading** and **Disconnect** (as icons with their
  names on hover where the card is narrow). The card's top edge is green while it logs and amber when it needs a
  look. Every card in a row has the same height.
- **Details** in the card's head opens the instrument's inspector at the right: rows, size, counters, answer times,
  firmware and the rest of what was read from the instrument. The page remembers which instrument's inspector is open.
- If an instrument missed an answer, gave one that could not be read, or lost its connection, the card's head shows
  a small mark with the count; press it for the details.
- **⋯** beside **Details** opens the card's menu with **Move earlier**, **Move later** and **Remove…**.
- In the inspector, the pin beside an item puts it on the card too. Unpin it with its × on the card, or with the pin.
  **Use these on every HMC8012** makes one card's pins the choice for that model; **As HMC8012** takes the model's
  choice again.

## Arranging the cards

Drag a card by its head (its name, not its buttons) to where it should stand; the other cards make room, and the
order is kept for your next visit. By touch, hold the head still for a moment until the card lifts, then move it.
Escape while dragging puts it back. Without a mouse: **Move earlier** and **Move later** in the card's **⋯** menu, or
Alt+← and Alt+→ while something on the card has the focus. The rail's list of instruments follows the cards. The bench
view's fronts have an order of their own, moved the same way (Alt+↑ and Alt+↓, or the two arrows on a front's line).
A new instrument goes last; a removed one keeps its place for when it is shown again. On a card, **Connect** and
**Disconnect** stand in the same place, and so do **Pause reading** and **Resume reading**.

## Removing an instrument

**Remove…** (in the card's ⋯ menu, at the end of the inspector, or in the rail's list) hides an instrument from the
page: it is no longer listed or connected, also not by **Connect all** or on load, until you show it again. A
connected one is disconnected first (while it logs a long run, the page asks first); its files are kept. The dialog
has an option for an instrument taken away for good: forget it completely, with the browser's permission for its
port. The serial monitor on this site then loses that port too, and the instrument comes back only through **Add
instrument**.

**Settings → Hidden instruments** lists every hidden instrument, also one that is not plugged in, with whether its port
is here and when it was last seen. **Show again** brings it back at the next **Connect all**; **Forget completely**
drops it from the page's lists (and gives up the port's permission). After a reload the page may open a hidden
instrument's port for a moment to ask who it is (`*IDN?`), then closes it again at once, with nothing shown or logged.

## The cards' trends and sizes

Every card shows its instrument's recent readings as a trend. On a **Standard** card the row under the display
(**Last minute**) unfolds a strip, and the trend button before **Details** turns the display to a second side with a
longer trend, and back. **Size** beside **Look**: Compact (the reading and a small line, the actions behind ⋯),
Standard, or Detailed (the strip always open, with the lowest, highest and mean reading and the rate). The trend under
the display shows the last minute and the turned side the last 15 minutes by default; each label's menu, the inspector
and Settings' Display card choose either from 1 to 60 minutes or a length of your own up to 24 hours. A trend is not
kept over a reload.

**Zoom** after Size (and in Settings' Display card): with **Fit**, the default, the cards, and the bench view's
fronts in One and Two per row, are no wider than lets their first row be seen whole; the slider makes them 50 % to
150 % of that width, and **Auto** goes back to Fit.

## The bench view

**View: Cards / Bench** at the right of the Instruments view's bar. **Bench** replaces the cards with each instrument's whole front
panel, drawn in the site's own style: the display where it is on the instrument (live, with the soft-key labels at
its right edge), the soft keys beside it, the keys with their own legends, the knob and arrows, the power key and
the terminals. **Cards** goes back; the page remembers the choice.

- **Panels: Two per row / One per row / One at a time.** Until you choose, the window's width chooses (one at a
  time on a phone, one per row up to 1500 px, two on a wider window); **Fit the window** hands the choice back.
  No legend or screen text on a front is smaller than 10.5 px: a front that is too narrow to keep the instrument's
  proportions at that size (under 680 px of its own width, as two per row on a laptop or any front on a phone)
  flows instead, the display over the keys.
- **One at a time** has a tab per instrument, each with a mark (a dot: logging; two bars: logging held up; a ring:
  not logging; a triangle: lost), the model, the end of the serial number and the live reading, so the others can
  be watched. Arrow keys, Home and End move between the tabs. The instruments that are not shown keep logging.
  The front is the largest of the three.
- **Colour says a key's state, shape its kind** (the legend is behind **The keys** in the view's bar). A key that is filled, with a
  long light at its top, is on or active: a meter's function and NULL, the MEAS menu, HELP, a supply's selected
  channel, an armed channel (amber; green once the master is on) and MASTER. A key with a mark in its corner is a
  *view key*: it changes this page only. On a meter, **PAGE** flips the soft keys, **MEAS** opens Stats, Limit,
  Logging and Power on them (the arrow key under the soft keys goes back), **Stats** shows minimum, maximum, mean,
  standard deviation, peak to peak and count *of the readings that reach the page* (at most about ten a second, so
  not the instrument's own statistics) and **Reset** starts them again. On a supply **CH1** and **CH2** choose
  which channel the soft keys show. A plain key is a *control key*: it would change the instrument, which the tool
  does not do yet, so a press answers shortly under the front, for example "DC I: measures DC current. Not sent
  (read-only)." A supply's **CH1 ON/OFF**, **CH2 ON/OFF** and **MASTER ON/OFF** are rounder: the output keys. Keys
  with a broken edge (POWER, SETUP, SHIFT, a meter's up and down arrows) work at the instrument only; a press says
  what they do there.
- **The answer under a front** has room for two lines, kept whether it says something or not, so nothing moves
  when a key is pressed; **more** opens a longer answer over what is under it, **Clear** removes it.
- **HELP** is a switch: while it is on (the key is filled and the strip says so), every key only says what it does.
- **The knob turns**, on the page only: drag it round, hold Ctrl and turn the mouse wheel over it, or with the
  keyboard press Enter on it and use the arrow keys (Escape ends that). It moves in steps of 15°, and the strip
  says once per turn that nothing was sent. A wheel without Ctrl scrolls the page as always.
- **Keyboard:** a front's keys are one tab stop; the arrow keys move among them by where they are drawn, Home and
  End go to the first and the last. **Skip the instruments** (it shows when Tab reaches it, before the first
  front) goes to the files.
- **What works from a front today:** the soft key **Pause Read** on the second soft-key page pauses the page's
  reading (the same as the button above the front) and **Resume Read** goes on; Start and Stop logging, Pause
  reading, Connect or Disconnect and **Details** are in the line above each front. **Details** opens that instrument's
  inspector at the right, at any density (pinned items first); pressed again, it closes it.
- **While an instrument is not read** its front is grey and its lights are dark. Paused, the line above it says so
  and its display says "Paused"; lost, the display says "No link" and why across it.
- **What is drawn on an instrument is in English** in both languages of the site (the display's words, the
  soft-key labels, the legends), as the instrument prints it; everything round it is translated.
- **All outputs off (not yet)** in the view's bar is where the one-press stop for every supply will be. It is
  drawn muted because it does nothing yet; a press says so.
- **On a phone** a view's bar is one row that is pushed sideways, and while a log runs a thin strip above the views'
  bar has the time and Stop all.

## Looks

A card has two looks. **Screen** (the default) lays the card out like the instrument's
own display: a dark screen with a status line (rate, trigger, Reading, Paused or No link, Log while the meter writes its own
log, Hold, USB VCP; on a supply Output on or off), the range and null lines, the reading in large, and on a supply a
row per channel with volts, amperes, the set values and the power (volts times amperes), and the total power.
**Standard** is the tool's own readout on the page's own paper: the reading in large with function, range, rate and
null as a labelled row under it, a supply as two channel columns with their set values. Both looks have one shape,
so they can stand in one row. Nothing on a card is a control; the whole
front of an instrument, with its keys, is in the Bench view. (An earlier third look, Front panel, is gone: where it
was chosen, the cards now show Screen.)

**Look** in the Instruments view's bar changes every card at once. **Settings** has the look for the whole tool and for
each model; an instrument's inspector has it for that one instrument, with a button back to what it inherits. When some
cards have a look of their own, the bar offers **Use it on all cards**. **Settings** also lists, under
**Instruments that differ**, every instrument that has units, a look or pins of its own, also one that is not
connected now: the button on a line (**As HMC8012**, **As the tool**) makes that instrument follow its model or the
tool again, and **Reset all** does so for every line after asking, as it cannot be undone. A channel that is off says "off", never
0 V; a reading that is not live turns grey and says "not updating" in every look.

## Units

Readings are shown with SI prefixes (10.7 mA, 400 mV). A meter with a known range uses the range's prefix, as the
meter itself does: on its 40 V range it reads volts, on 400 mV millivolts. **Settings** has the choice between SI
prefixes and base units (0.0107 A) for the whole tool and for each model; an instrument's inspector has it for that one
instrument, with a button back to what it inherits. Only the page changes: the log files stay in base units, as
the instruments write them. The settings are kept in this browser.

## Long runs

Keep Instrument control in a window of its own. Minimised or covered is fine. A background tab is not: the browser
may pause or drop it. The page keeps the screen awake while it logs and asks before you leave.

## Limits

- A meter set to FAST gives at most about 10 readings a second.
- Two meters are paired by the PC clock: their readings of one instant can be up to about 100 ms plus the poll
  interval apart.
- If the tab crashes, nothing is left to undo at an instrument: the page only asks questions.
- A supply whose USB has frozen must be power-cycled; then reload the page.
- One tab at a time: a second tab of the page waits until the first is closed.
