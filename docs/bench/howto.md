# Instrument control: how to use it

The page is at `/instruments/main`. It reads bench instruments over USB and writes what it reads to log files. It
only reads: it never changes a setting or an output. Nothing leaves your computer.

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
   plugged in again is found by itself.
3. Each instrument gets a card with its model, serial number, state and live reading. Connecting sends only
   questions. **Disconnect** on a panel closes that instrument; **Connect** on the same panel brings it back.

While the page reads an instrument, its keys are locked (remote). **Give the front panel back** stops the reading of
that instrument so you can use its keys; **Take it back** goes on. The log has a gap in between.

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
  run gets its own; it starts with what happened since the last one and with every instrument's state.
- Files are kept in the browser's private storage until you **Download** or **Delete** them. A file can be downloaded
  once it is finished. Files left by a tab that closed or crashed are listed as recovered when the page loads.

## Cards, details and pins

- A card's front has the reading, what it means (function, range, rate, null), the file with its rows, and the
  buttons. **Details** in the card's head turns it to its back: rows, size, counters, answer times, firmware and
  the rest of what was read from the instrument. **Back to reading** turns it again. The page remembers which
  side each instrument shows; **Show details on all cards** / **Hide details on all cards** turns them all.
- If an instrument missed an answer, gave one that could not be read, or lost its connection, the front shows a
  small mark with the count; press it for the details.
- On the back, the pin beside an item puts it on the front too. Unpin it with its × on the front, or with the pin.
  **Use these on every HMC8012** makes one card's pins the choice for that model; **As HMC8012** takes the model's
  choice again.

## The bench view

**View: Cards / Bench** in the Instruments bar. **Bench** replaces the cards with each instrument's whole front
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
  The front is the largest of the three; **Details** under it opens what a card's back has (pinned items first),
  beside the front from 1700 px. Open or closed is remembered.
- **Colour says a key's state, shape its kind** (the legend is in the bench's bar). A key that is filled, with a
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
- **What works from a front today:** the soft key **Unlock Keys** on the second soft-key page gives the front
  panel back (the same as the button above the front) and **Take remote** takes it again; Start and Stop logging,
  Give the front panel back and Connect or Disconnect are in the line above each front.
- **While an instrument is not read** its front is grey and its lights are dark. Given back, the line above it
  says so and its display says "Local", as the instrument's does; lost or disconnected, the display says why.
- **What is drawn on an instrument is in English** in both languages of the site (the display's words, the
  soft-key labels, the legends), as the instrument prints it; everything round it is translated.
- **All outputs off (not yet)** in the bench's bar is where the one-press stop for every supply will be. It is
  drawn muted because it does nothing yet; a press says so.
- **On a phone** the Instruments bar's buttons are on **Manage**, the session bar's note field and advice on
  **Note and advice**, and while a log runs a thin strip at the bottom of the window has the time and Stop all.

## Looks

A card's front has two looks. **Standard** is the tool's own. **Screen** lays the card out like the instrument's
own display: a dark screen with a status line (rate, trigger, Remote or Local, Log while the page logs it, USB VCP;
on a supply Output on or off), the range and null lines, the reading in large, and on a supply a row per channel
with volts, amperes, the set values and the power (volts times amperes). Nothing on a card is a control; the whole
front of an instrument, with its keys, is in the Bench view. (An earlier third look, Front panel, is gone: where it
was chosen, the cards now show Screen.)

**Look** in the Instruments bar changes every card at once. **Settings** has the look for the whole tool and for
each model; the back of a card has it for that one instrument, with a button back to what it inherits. When some
cards have a look of their own, the bar offers **Use it on all cards**. **Settings** also lists, under
**Instruments that differ**, every instrument that has units, a look or pins of its own, also one that is not
connected now: the button on a line (**As HMC8012**, **As the tool**) makes that instrument follow its model or the
tool again, and **Reset all** does so for every line after asking, as it cannot be undone. A channel that is off says "off", never
0 V; a reading that is not live turns grey and says "not updating" in every look.

## Units

Readings are shown with SI prefixes (10.7 mA, 400 mV). A meter with a known range uses the range's prefix, as the
meter itself does: on its 40 V range it reads volts, on 400 mV millivolts. **Settings** has the choice between SI
prefixes and base units (0.0107 A) for the whole tool and for each model; the back of a card has it for that one
instrument, with a button back to what it inherits. Only the page changes: the log files stay in base units, as
the instruments write them. The settings are kept in this browser.

## Long runs

Keep Instrument control in a window of its own. Minimised or covered is fine. A background tab is not: the browser
may pause or drop it. The page keeps the screen awake while it logs and asks before you leave.

## Limits

- A meter set to FAST gives at most about 10 readings a second.
- Two meters are paired by the PC clock: their readings of one instant can be up to about 100 ms plus the poll
  interval apart.
- If the tab crashes, an instrument stays in remote: press "Unlock Keys" (local) on it.
- A supply whose USB has frozen must be power-cycled; then reload the page.
- One tab at a time: a second tab of the page waits until the first is closed.
