# Instrument control, step P1: the page (B1a)

The page at `/instruments/main`. Where the files are: [modules-page.md](modules-page.md). For visitors:
[howto.md](howto.md).

## Decisions

1. **Snapshots render, live numbers do not.** React state changes only when the client hands over a new
   `Snapshot`; `view.live` goes through `LiveBus` to listeners that write `textContent` into empty `data-live`
   elements (only when the text changed). A 1 s tick emits too, so "last reading … s ago" and the elapsed time count
   on when no message comes (a lost instrument).
2. **One tab at a time.** The page takes the Web Lock `bench-page` for its whole life and makes the worker only
   when it has it; a second tab shows "open in another tab … waits" (after 400 ms) and starts when the first closes.
   This closes notes-E3's open point "a second tab would open the same ports". Without `navigator.locks` the page
   starts at once.
3. **While logging:** a second lock `bench-page-logging` (shared mode; held by the page, as D38 needs), the screen
   wake lock, taken again whenever the page becomes visible, `beforeunload` asks, and a route change inside the site
   (the home link) asks with `window.confirm` and is stopped by the Pages Router's only means (an error thrown from
   `routeChangeStart`). Neither lock name starts with `serial-journal:`.
4. **Hidden time (D51).** The page cannot tell a minimised window from a background tab (both are `hidden`), so it
   counts the time it was hidden while logging and says so when it shows again, with what to check; it does not
   claim the tab was in the background.
5. **Leaving:** `pagehide` and unmount call `shutdown()` (best effort: the browser may kill the worker first; then
   the next load lists the files as recovered and the instrument may stay in remote, which the note says).
6. **`#sim`** in the URL turns the simulated bench on after `start()`. The button toggles it. Every simulated panel
   has the badge, and a line under the buttons says the readings and files are made up.
7. **Panels are sorted** by model, then serial (meters first), so the order does not depend on which port answered
   first.
8. **Meter value:** seven significant digits from `LiveView.value`, the unit from `MeterState.func`
   (`VOLT`, `VOLT:AC`, `CURR`, `CURR:AC`, `RES`, `FRES`, `CONT`, `DIOD`, `FREQ`, `CAP`, `TEMP`; another function
   shows its SCPI name and no unit). NaN is "over range". **Supply values:** the texts as sent, shown with 3 (V) and
   4 (A) decimals; a channel that is not armed or whose master is off shows "off", never 0 V; armed with the master
   on and no value yet shows "settling…".
9. **Buttons:** Start logging for `starting`, `connected`, `paused` (with a driver state), `lost`, `notAnswering`;
   Forget for `absent` and `disconnected` real instruments only; the front-panel button for `connected` ↔ `paused`.
   Download and Delete only for `ready` and `interrupted`; Delete asks in the row.
10. **A streaming meter** is only reported (port list, with what to do); no "Stop the stream" button, as this step's
    brief says nothing is sent. D34's button is left for B1b.
11. **Nothing is stored by the page** (no `localStorage`), so `storageManager.ts` has no `bench.` entry. No setting
    was invented: the protocol exposes none (poll rate, connect on load).
12. **The note's real-run sentence** is `bench.note.real` in `lib/ui/i18n/bench.ts` (EN and NB), marked `REAL-RUN`:
    today "It has not yet been run on the real instruments."
13. The file links open the INL & DNL analyser and the plotter in a new tab, so a running log is not left.

## Seen in a browser (Edge headless, dev server, `#sim`)

Edge's `--virtual-time-budget` screenshot stops at "Opening the storage…": virtual time does not wait for the
private storage. Driven over the DevTools protocol in real time instead (a throw-away Node script with Node's own
WebSocket; nothing installed, not kept in the repo):

- Four simulated panels with live numbers 9 s after load; no console error or uncaught exception.
- Start all: meters about 5 rows a second, the first supply 1.2, the second supply (master off) 0 rows and the
  "No live output yet" line; four files plus the events file "being written"; elapsed time and total size count.
- Stop logging on one supply: its file went to "finished" with Download and Delete enabled.
- Norwegian after a click on NB: title and buttons in Bokmål.
- 390 px: `scrollWidth` 390, nothing wider than the window.
- Fixed after the look: invisible link colour in the files hint, the supplies' `6.000E+00`, panel order. These
  three fixes were typechecked and built but not looked at again.

Not seen: dark and high-contrast themes, a download actually saved, delete, recovery after a reload, the
front-panel button, the was-hidden warning, a second tab, `beforeunload`, any real port.

## Missing or unclear in the worker's protocol (nothing was changed in the worker)

- **No start time of the logging session:** the elapsed time is taken from the oldest data file still being written.
- **No per-instrument "can be logged"** flag: the page guesses from status and driver state (the worker's refusal
  is shown as an error if the guess is wrong).
- **`LiveView` has no hold of the last supply mode;** CV/CC comes from the snapshot only (it changes with a
  snapshot, so this is fine as long as a mode change makes one).
- **A single disconnected instrument** can only come back through "Connect all".
- **Total size** is the sum of the instruments' `bytes` plus the events file's size as of the last snapshot.

## Checklist for the real run, from the page's side

1. Edge, `/instruments/main`: the note reads well; "Add instrument" lists only vendor 0x0AAD ports; after the
   choice the panel appears without "Connect all" (notes-E3: whether the worker's `getPorts()` sees the new port).
2. Reload: nothing is sent until "Connect all"; then four panels, in the order meters, supplies.
3. Each wait shows a line (connecting n of m, reading the state, stopping).
4. Meter panel against the meter's display: value, unit, function, range, rate, null. Supply panel: set values,
   armed, master, CV/CC; an off channel shows "off".
5. Start all; rows a second near the ADC rate; Held and Missed sensible; last-poll latency.
6. "Give the front panel back": keys free, status says so; "Take it back": polling goes on, the events file has the gap.
7. Unplug a meter: "Lost: waiting"; plug in: back by itself, Connection lost counts 1.
8. Minimise the window for 20 minutes while logging: rows keep coming; the was-hidden line shows the time.
   The same as a background tab (expected to be worse; D51).
9. Stop all: every file "finishing the file…" then "finished"; Download gives the file; it opens in the INL & DNL
   analyser and the plotter.
10. Kill the tab while logging; open again: files listed as recovered and downloadable; the meter shows remote
    until "Unlock Keys".
11. A second tab: it waits and says so.
12. Then replace `bench.note.real` (EN and NB).
