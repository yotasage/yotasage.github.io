# Instrument control: the page in a browser

`check.mjs` drives `/instruments/main#sim` (the simulated bench: two HMC8012 meters, two HMC8042 supplies, the second
with its master output off) in the installed Edge, headless, over the DevTools protocol. Nothing is installed: Node's
own `WebSocket`, `fetch` and `child_process` (Node 22 or newer). No real port is opened and nothing is sent to an
instrument.

## Run

Serve the site first, then run the check (about 8 minutes; `--deck` runs a1, a2 and the bench view's d1–d13 alone, about 2 minutes):

```
npx next dev -p 3061 -H 127.0.0.1          # in the repo root; 3060 is the owner's dev port
node scripts/harness/bench/ui/check.mjs    # [base URL] [--shots <folder>] [--dump] [--deck]
```

- The base URL defaults to `http://127.0.0.1:3061`; a static export served from `out/` works too, and is the way
  when a `next dev` already runs in this folder (Next refuses a second one): `npm run build:export`, then any static
  server on 3061 that also answers `/instruments/main` with `main.html`.
- `--shots <folder>` saves `phone.png`, `desktop-light.png` and `desktop-dark.png` to look at.
- `--dump` prints the first lines of every file downloaded after the first stop.
- Exit code 0 when every check passed. One line per check: `PASS`/`FAIL`/`SKIP`, its id, the measured values.

Edge is started from `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` with a fresh profile and a
download folder under `.local/bench-ui/` (git-ignored), `--remote-debugging-port=0` (the port is read from the
profile's `DevToolsActivePort`), `--disable-sync --disable-features=msImplicitSignin` (docs/agent-workflow.md, "Test
harness"). The script ends that Edge by pid and removes both folders, also when a check throws; every wait has a time
limit and the whole run stops after 13 minutes.

## Files

| File | What it does |
| --- | --- |
| `check.mjs` | The run: the checks below, in the order they happen; the parts below are called from it. |
| `dom.mjs` | What the checks read from the page, as expressions for `Page.eval` (`PANELS`, `READ_PANELS`, `READ_FILES`, `OVERFLOW`, `OPFS`, `button`, `SESSION`, `LANGUAGE`, `THEME_GROUP`, `fileRow`) and `count`, `rowsOf`, `numberOf`. |
| `check-late.mjs` | `themeAndWords` (j6, j7, k1) and `againChecks` (n1–n5, s1): the checks on the tab left by the reload and crash checks. Moved out of `check.mjs` unchanged in step U3 (no file over 40 kB). |
| `check-looks.mjs` | The checks of step U3 (l1–l8): the card looks. |
| `check-deck.mjs` | The checks of step U4 (d1–d13): the bench view. It records every message the page posts to a worker (`Worker.prototype.postMessage` wrapped before the page's scripts run). |
| `check-view.mjs` | The checks of step U2 (v1–v10, u4), called by `check.mjs`: a card's faces, the trouble mark, pins, units, the stop question's setting; `choose` and `fill` change a select and an input as a visitor would. |
| `cdp.mjs` | Edge and the DevTools protocol: `launch(workDir)` gives `newPage`, `closePage`, `downloads`, `close`; a `Page` has `eval`, `click` (a real mouse click, so downloads have a user gesture), `type`, `size`, `screenshot`, and collects console errors, failed requests and uncaught exceptions of the tab and its workers. |
| `files.mjs` | What a downloaded log must look like, by patterns of its own (nothing imported from the site): `checkMeterFile`, `checkSupplyFile`, `largestGap`. |

## The checks

| Id | What must hold |
| --- | --- |
| a1 | Four connected panels with a live value within 10 s of opening the page. |
| a2 | Each panel has a model and a serial; meters first, then supplies, each kind by serial. |
| a3 | Both meters' values change within 1.5 s. |
| v1 | By default every card shows its front: "Details" with `aria-expanded` false and `aria-controls` naming the back, no counter, firmware or latency in sight, nothing pinned, no trouble mark, the back `display: none`. |
| v2 | "Details" on meter 1 turns that card only: "Back to reading", `aria-expanded` true, counters, latency, firmware and its own units in sight, a pin per item, the card no shorter than before. |
| v3 | The front under a back is hidden and `inert`, and its reading is not written to for 1.5 s while meter 2's changes. |
| v4 | Enter on the focused button turns the card; after a reload meter 1 still shows its back and the others their fronts. |
| v5 | "Show details on all cards" turns all four and becomes "Hide details on all cards", which turns them back. |
| v6 | With meter 2 made to miss 3 answers (the worker's message changed on its way into the page: the simulated bench cannot miss one), its front shows a mark "3" and the others none; the mark turns the card (Missed 3, focus on the flip button); with the count at 0 again the mark is gone. |
| v7 | A pin pressed with Enter on meter 1's back shows "Readings a second" with its number on that front only, the large reading's box where it was; it survives a reload; its × on the front unpins it. |
| v8 | "Use these on every HMC8012" gives both meters the pins; one meter's own choice differs and "As HMC8012" takes the model's again; the same for the supplies; the settings panel lists each model's pins. |
| v9 | Units: supply 1 shows `10.7 mA` and "6 V · 500 mA" by default; `0.0107 A` and "6 V · 0.5 A" with the tool in base units; prefixes again with the HMC8042 set to them; base units with that one supply set to them (its choice offers "As HMC8042: SI prefixes"); and back at each level. A meter on its 40 V range reads volts either way and goes on reading with the settings open; the panel says the log files stay in base units; one key, version 1. |
| v10 | With text that is no JSON under `bench.settings` the page opens with the defaults and no error; with the settings put back the pins are there. (Then the origin's private files are emptied: each reload above left an events file.) |
| m1 | Before a start every panel says "Readings a second" (meters 4 to 6) and none "Rows a second". |
| m2 | While logging every panel says "Rows a second": meters 4 to 6, the supply with its master off 0.0. |
| m3 | "Logging for" shows the time since Start all within 2.5 s (the worker's `logSince`), and the line that instruments which connect join the run is there. |
| a4 | No console error, failed request or uncaught exception in any tab or worker during the whole run. |
| b1 | 20 s after Start all, each meter has 4 to 6 rows a second (the simulated SLOW rate is 5). |
| b2 | Supply 1 has 0.9 to 2 rows a second. |
| b3 | Supply 2 (master off) has 0 rows, shows "off" and the "No live output yet" line. |
| b4 | Supply values are plain numbers with units (`6.000 V`, `10.7 mA`) and the set values on the back ("6 V · 500 mA") hold no exponent. |
| b5 | Four files are listed as being written (three data files and the events file; supply 2 has none), Download and Delete off. |
| u1 | At 1280 px both meter readings are at least 44 px tall and their boxes keep one width over 3 s of changing values (step U1). |
| u2 | A meter whose front panel was given back shows its reading dimmed with "not updating" and the pill "Logging paused"; the other meter says "just now" and "Logging". |
| u3 | With the page's clock set 11 minutes on, Stop all asks "Logging has run for 0:1x:xx. Stop logging on every instrument? The files so far are kept." / "Stop logging" / "Keep logging", with "Keep logging" focused; Escape keeps all four logging and puts the focus back on Stop all. |
| u4 | The settings say "Ask before stopping a log that has run for [10] minutes", on; 11 minutes in, supply 2's own Stop asks in its own words; with the setting off it stops at once; the setting is then put on at 30 minutes. |
| u5 | With 30 minutes set and the clock 11 minutes on, Stop all asks nothing. |
| c1 | Within 3 s of Stop all every file, the events file too, is "finished" with Download and Delete enabled. |
| c2 | Each downloaded data file: header with `#` lines and the column line, every row in the instrument's shape with an `hh:mm:ss:mmm` time, times strictly rising, lines ending CR LF, and as many rows as the panel and the list showed. Supply 2 has no file. |
| c3 | The events file has a `start` line and a `stop` line. |
| d1 | The note typed into the note field is in a `note` line of the events file. |
| e1 | After "Give the front panel back" on meter 1 its rows stand still for 2.5 s while meter 2 gains at least 8, and the panel says the front panel is the visitor's. |
| e2 | After "Take it back" meter 1 gains rows again, in the same file. |
| e3 | Meter 1's file has one step of 2.5 to 6 s between rows. |
| e4 | The events file has `panel-pause` then `panel-resume` for meter 1. |
| f1 | A second Start all writes files numbered `_2`. |
| f2 | After a reload while logging (the page asks before leaving; the harness answers yes) the four files are listed under "Recovered from earlier sessions" with a size, download, pass the row checks, and the meter files hold at most 6 rows fewer than the list last showed. |
| f3 | Start all after the reload writes files numbered `_3`; no two listed files have the same name. |
| f4 | After the renderer is killed while logging (`Page.crash`), a new tab lists the files as recovered; same row checks and limit. |
| g1 | Delete asks "Delete this file for good?"; "Keep" keeps the file; "Yes, delete" removes it from the list and one file leaves the browser's private storage. |
| h1 | A second tab on the same URL shows no panel and says the tool is open in another tab; the first tab logs on. |
| i1 | With the window minimised for about 3.3 s while logging, the was-hidden warning's time grows by 2 to 5 s and the meter keeps gaining rows. Skipped, and said so, if Edge keeps the page "visible". |
| j1–j5 | `scrollWidth` is no wider than the window at 1280 px and 390 px: while logging, with the files list filled, and with recovered files. |
| j6 | Dark theme: dark page background; the files-hint link, a meter value and a panel title have a contrast of at least 4.5. |
| j7 | Light theme: the files-hint link has a contrast of at least 4.5. |
| n1 | Meter 2 disconnected by hand offers "Connect" and a disabled "Start logging"; its Connect brings it back and the other three stay connected. |
| n2 | Connected during a Start all run, meter 2 logs by itself. |
| n3 | Meter 1 stopped by hand, disconnected and connected again stays stopped, its Start offered; the run's time counts on from the run's start. |
| n4 | The run's events file has one `auto-start` line, naming meter 2. |
| n5 | The front panel of supply 1 given back and taken again between two runs opens no events file; the next run's events file has the clock pair on line 3, the kept `panel-pause` and `panel-resume` before its `start` line, then four `present` and four `state` lines; no two events files have the same name. |
| l1 | With four instruments logging, each look (Standard, Screen, Front panel; chosen with the bar's switch) shows the four cards with the same value texts as Standard (the same decimals and units, in SI prefixes and in base units): a screen in 0 / 4 / 4 cards, a drawn front in 0 / 0 / 4; supply 1's power is V·I in mW (W in base units) and Standard has none. |
| l2 | A channel that is off says "off" in every look, with no current and no power, and no "0 V", "0 A" or "0 W" is on those cards' faces. |
| l3 | A meter whose front panel was given back looks stale in every look beside one that is read: "not updating", a dimmer value colour, and on the screens "Local" (`data-link` local) against "Remote". |
| l4 | In each look `scrollWidth` is no wider than the window at 1280 px and 390 px, no screen is wider than its box, and the meters' reading boxes keep their widths over 2 s. |
| l5 | In the Screen and Front panel looks, in the dark and the light theme: the screen surface is dark (luminance under 0.05), and every text on it (annunciators that are off left out) has a contrast of at least 4.5, the readings too. |
| l6 | The drawn front: eight strips, all `aria-hidden`, with no focusable element and no pointer cursor, none in the screens either; the function, Remote, Master, Output and CV are lit; each card has a sentence for a screen reader. |
| l7 | The look at three levels through the page's own controls: the bar's switch (tool), "Look of every HMC8042" in the settings, "Look of this card" on meter 2's back (it offers "As the tool: Screen"); one key, version 1; the same after a reload; the card's "As …" button and the bar's "Use it on all cards (2 set their own)" go back. |
| l8 | 10 s per look while four instruments log (`Performance.getMetrics`): script, layout and style time under 3 % of a core; layouts and style recalculations a second are printed. |
| d1 | Cards are the default. With four instruments logging, View: Bench shows four fronts and no card, with the cards' value texts (the same decimals and units), the session bar and the files list still there; at 1280 px the density is two per row. |
| d1b | Each front is 222 : 88 wide to high (within 0.03). |
| d2 | Per front 28 keys, every one a `<button>` with a name; every control and view key is described as its kind (`aria-describedby`); the local keys (POWER, SETUP, SHIFT, a meter's up and down arrows) are disabled and say they are the instrument's own; the supply's three output keys are marked; nothing else in a front can take focus and no drawing is read out. |
| d3 | Every control key of the four fronts pressed (182 presses: block, menu, arrows, knob, the soft keys of both pages and of a meter's MEAS menu), MASTER and "All outputs off": each answers in place that the tool is read-only and nothing was sent, and the list of messages posted to the worker is the same before and after. |
| d4 | View keys: PAGE flips the soft-key labels; MEAS shows its menu and lights; Stats shows count, min ≤ mean ≤ max and PktoPk = max − min, labelled "of the readings shown here", counting on, Reset starts again; back leaves the menu; with HELP lit a control key only explains itself; a supply's CH2 moves the soft keys to channel 2 and says the instrument's own channel is unchanged. Nothing is posted to the worker. |
| d5 | The soft key "Unlock Keys" gives a meter's front panel back (`panel` posted once each way): its front is grey with the reason across its display and "not updating", the soft key becomes "Take remote", the meter beside it is unchanged; "Take remote" reads it again. |
| d6 | Two per row (two columns), one per row (one column, wider fronts), one at a time (one front, four tabs, the details beside it); "Fit the window" gives two at 1280 px, one at 1000 px, single at 390 px. |
| d7 | Single mode: four tabs named with model, serial and state; Arrow right, End and Home move selection and focus and change the front; one front in the page; the tabs of the instruments not shown go on reading; both meters' files gain 4 to 6 rows a second meanwhile; the details beside the front and the files list say the same row count (within one update). |
| d8 | View, density and the instrument shown are in `bench.settings` (version 1) and hold after a reload. |
| d9 | No sideways scroll at 1280 px and 390 px in any density, and no front wider than its box. |
| d10 | Dark and light theme, with a control key and an output key pressed, a front given back and "All outputs off" pressed: key legends (local keys too), the display's texts and soft-key labels, the strips' messages and the bars have a contrast of at least 4.5; the display is dark in both. |
| d11 | At 390 px every button of the bench that can be pressed is at least 44 px in both directions (the pins of the details and the "Clear" links left out), in each density. |
| d12 | 10 s per density while four instruments log: script, layout and style time under 3 % of a core. |
| d13 | Opened without `#sim` the bench is empty and says so, with Add instrument and Try with simulated instruments; the latter brings four fronts; View: Cards shows the cards and the Look switch again. |
| s1 | The words for a meter left streaming say that nothing was sent, that the tool does not stop a stream, and what to do at the meter, in English and Norwegian (read from `lib/ui/i18n/bench.ts`: the simulated bench has no streaming meter). |
| k1 | In Norwegian none of 48 English labels is left in the instruments section with its settings, the session bar, the cards (fronts, then backs) and the files list, and 16 Norwegian ones are there. |

Not covered: real Web Serial and real instruments, a browser without Web Serial, the drawn terminals' texts (SVG), hover and pressed looks, the high-contrast theme, a route change inside the site while
logging, a wait of hours, Firefox and Safari.
