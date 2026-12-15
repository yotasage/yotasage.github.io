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
3. Each instrument gets a panel with its model, serial number, state and live reading. Connecting sends only
   questions. **Disconnect** on a panel closes that instrument; **Connect** on the same panel brings it back.

While the page reads an instrument, its keys are locked (remote). **Give the front panel back** stops the reading of
that instrument so you can use its keys; **Take it back** goes on. The log has a gap in between.

## Logging

- **Start logging** on a panel, or **Start all**. **Stop logging** or **Stop all** closes the files. After
  **Start all**, an instrument that connects later starts logging by itself; one you stopped yourself stays stopped.
- Once a run has logged for 10 minutes, whatever would end it (Stop all, a panel's Stop logging or Disconnect,
  Disconnect all) asks first, right where the button is; "Keep logging" or Escape goes on. A shorter run stops at once.
- A panel's reading is dimmed and says "not updating" when the instrument is not read or the reading is over 5 s old.
- A panel shows "Rows a second" (what is written to its file) while it logs and "Readings a second" when it does not.
- A meter's file has one row per reading in the meter's own log format; the INL & DNL analyser and the plotter open
  it. A supply's file has a row per poll while any output is on; with every output off nothing is written.
- The events file says what happened and when: connects, state changes, gaps, your notes (the note field). Each
  run gets its own; it starts with what happened since the last one and with every instrument's state.
- Files are kept in the browser's private storage until you **Download** or **Delete** them. A file can be downloaded
  once it is finished. Files left by a tab that closed or crashed are listed as recovered when the page loads.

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
