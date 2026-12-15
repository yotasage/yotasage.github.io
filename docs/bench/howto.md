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
  time on a phone, one per row on a narrow window, two on a wide one); **Fit the window** hands the choice back.
  On a phone two per row stand one over the other, and a front flows: the display over the keys.
- **One at a time** has a tab per instrument, each with a mark (a dot: logging; two bars: logging held up; a ring:
  not logging; a triangle: lost), the model, the end of the serial number and the live reading, so the others can
  be watched. Arrow keys, Home and End move between the tabs. The instruments that are not shown keep logging.
  On a wide window the details of the instrument (what a card's back has, pinned items first) are beside its front.
- **The keys are of three kinds.** A key in the accent colour is a *view key*: it changes this page only. On a
  meter, **PAGE** flips the soft keys, **MEAS** opens Stats, Limit, Logging and Power on them (the arrow key under
  the soft keys goes back), **Stats** shows minimum, maximum, mean, standard deviation, peak to peak and count *of
  the readings that reach the page* (at most about ten a second, so not the instrument's own statistics) and
  **Reset** starts them again. On a supply **CH1** and **CH2** choose which channel the soft keys show. **HELP**,
  then any key, says what that key does. Every other key is a *control key*: it would change the instrument, and
  the tool does not do that yet, so a press says what the key does on the instrument and that nothing was sent. A
  supply's **CH1 ON/OFF**, **CH2 ON/OFF** and **MASTER ON/OFF** are drawn rounder with a second edge: the output
  keys. Keys with a broken edge (POWER, SETUP, SHIFT, a meter's up and down arrows) work at the instrument only.
- **What works from a front today:** the soft key **Unlock Keys** on the second soft-key page gives the front
  panel back (the same as the button above the front) and **Take remote** takes it again; Start and Stop logging,
  Give the front panel back and Connect or Disconnect are in the line above each front.
- **Lights.** A meter's function key and NULL, a supply's selected channel, armed channels (amber, green once the
  master is on) and MASTER are lit from what was read. While an instrument is not read (given back, lost,
  disconnected) its front is grey, its lights are dark and its display says why.
- **All outputs off** in the bench's bar is where the one-press stop for every supply will be. It does nothing yet
  and says so.

## Looks

A card's front has three looks. **Standard** is the tool's own. **Screen** lays the card out like the instrument's
own display: a dark screen with a status line (rate, trigger, Remote or Local, Log while the page logs it, USB VCP;
on a supply Output on or off), the range and null lines, the reading in large, and on a supply a row per channel
with volts, amperes, the set values and the power (volts times amperes). **Front panel** sets that screen in a
drawing of the instrument's front, with lights for what is on: the function in use and Remote on a meter; Master,
each channel's output, CV and CC on a supply. Nothing in a look is a control: the page only reads.

**Look** in the Instruments bar changes every card at once. **Settings** has the look for the whole tool and for
each model; the back of a card has it for that one instrument, with a button back to what it inherits. When some
cards have a look of their own, the bar offers **Use it on all cards**. A channel that is off says "off", never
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
