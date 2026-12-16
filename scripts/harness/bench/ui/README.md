# Instrument control: the page in a browser

`check.mjs` drives `/instruments/main#sim` (the simulated bench: two HMC8012 meters, two HMC8042 supplies, the second
with its master output off) in the installed Edge, headless, over the DevTools protocol. Nothing is installed: Node's
own `WebSocket`, `fetch` and `child_process` (Node 22 or newer). No real port is opened and nothing is sent to an
instrument.

## Run

Serve the site first, then run the check (about 10 minutes; `--deck` runs a1, a2 and the bench view's d1–d13, r1–r13, step X4's x1–x10 and step X5's y1–y14 alone, about 4 minutes; `--k3` runs a1, a2 and step K3's q1–q6 alone, about 1 minute; `--k4` runs a1, a2 and step K4's p1–p8 alone, about 2 minutes):

```
npx next dev -p 3061 -H 127.0.0.1          # in the repo root; 3060 is the owner's dev port
node scripts/harness/bench/ui/check.mjs    # [base URL] [--shots <folder>] [--dump] [--deck] [--k3] [--k4]
node scripts/harness/bench/ui/check.mjs --serial [--minutes <n>]   # step K5: over the fake Web Serial, about 2 minutes
node scripts/harness/bench/ui/check.mjs --og                       # writes public/og/instruments.png
```

`--serial` (step K5, D28, D62) runs w1–w12 and a4 alone: the page **without `#sim`**, over the same Web Serial
transport a real instrument uses, with the serial monitor's fake Web Serial (`scripts/harness/serial/fakeSerial.js`
and `lib.mjs`'s `fakeSerialScript`, both unchanged) in the tab and in the bench worker. Its five ports are cables: four
of the instruments' vendor (0x0AAD; product 0x00FF for the two HMC8012, 0x0135 for the two HMC8042) driven by the
bench's simulators, compiled unchanged, and one board of another vendor (0x1209) granted to the site, which must never
get a byte. The meters log for `--minutes` (default 0.5; 10 is D45's ten-minute run, about 13 minutes in all).
Nothing is installed (no Playwright): the fake reaches the tab by `Page.addScriptToEvaluateOnNewDocument` and the
worker by the browser's `Fetch` interception of the chunk holding `__BENCH_WORKER__`, prefixed with the same script.
The fake replaces `navigator.serial` before any of the page's or the worker's code runs (w1), so no real port is
listed or opened.

`--og` draws `#sim` at 2400 × 1260 at half scale in the bench view, two per row, the note folded, and saves the
1200 × 630 picture `public/og/instruments.png` that PageHead names (D54); look at it before committing.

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
limit and the whole run stops after 15 minutes.

## Files

| File | What it does |
| --- | --- |
| `check.mjs` | The run: the checks below, in the order they happen; the parts below are called from it. |
| `dom.mjs` | What the checks read from the page, as expressions for `Page.eval` (`PANELS`, `READ_PANELS`, `READ_FILES`, `OVERFLOW`, `OPFS`, `button`, `SESSION`, `LANGUAGE`, `THEME_GROUP`, `fileRow`) and `count`, `rowsOf`, `numberOf`. |
| `check-late.mjs` | `themeAndWords` (j6, j7, k1) and `againChecks` (n1–n5, s1): the checks on the tab left by the reload and crash checks. Moved out of `check.mjs` unchanged in step U3 (no file over 40 kB). |
| `check-looks.mjs` | The checks of step U3 (l1–l8): the card looks (two since step U5: Standard and Screen). |
| `check-deck.mjs` | The checks of step U4 (d1–d13): the bench view. It records every message the page posts to a worker (`Worker.prototype.postMessage` wrapped before the page's scripts run). |
| `check-u5.mjs` | The checks of step U5 (r1–r13): the fixes from the review of the bench view and the knob that turns; `idleChecks` runs before anything logs, `reviewChecks` between d5 and d6. |
| `check-x4.mjs` | The checks of step X4 (x1–x10), called by `check-deck.mjs` between d10 and d8 (two per row, four logging): never Remote, the meter's own Log, HOLD, a mode told from the readback, warnings acknowledged on the cards and the fronts, a front's way to its details, a supply's total power, a lost link in the site's words. |
| `check-x5.mjs` | The checks of step X5 (y1–y14), called by `check-deck.mjs` right after x4: the diagnostics view and Copy debug. Its own message filter (`window.__x5`, on `hook.mjs`) adds made-up entries, numbered from 2 000 000, to the state's `diag` and to every `diagnostics` reply that asks for entries (it records each request's `since` and `limit`); it grants the clipboard (`Browser.grantPermissions`) and reads it back. `check-x4.mjs` exports `CONTRAST` for it. |
| `check-k3.mjs` | The checks of step K3 (q1–q6), called by `check.mjs` after the bench view's (and alone with `--k3`): the console, nicknames, Stop the stream and Connect on load. Its own recorder (`window.__k3`, `Worker.prototype.postMessage` wrapped before the page's scripts) keeps the `console`, `nickname`, `streamStop`, `connect` and `simulate` commands posted, so "never posted" is read. It uses the page's two test forms of the simulated bench: `#sim-stream` (the second meter left streaming, as a dead tab's `DATA:STREAM 1` leaves it) and `#sim-idle` (added, not connected). With `--shots`, `k3-stream-phone.png` and `k3-console-phone.png`. |
| `check-k4.mjs` | The checks of step K4 (p1–p8), called by `check.mjs` after K3's (and alone with `--k4`): the copy to a folder. The folder is the OPFS directory `k4-folder`, handed over by a hook installed before the page's scripts that replaces `showDirectoryPicker` and records its options (D63); sessionStorage `k4.perm` = `prompt` stands for a browser restart (queryPermission says `prompt` until requestPermission, in a click, grants it) and `k4.nopicker` takes the picker away. A refused folder is made in the worker over its own DevTools session (`cdp.mjs` keeps a page's workers in `page.workers`): its directory handles reject with NotAllowedError for `k4-folder` and its `.parts` folders. The copied files are read back from OPFS and compared with the Downloads. With `--shots`, `k4-folder-phone.png`. |
| `hook.mjs` | `MESSAGE_HOOK`, installed before the page's scripts: `window.__patch` changes the worker's messages on their way in (what the simulated bench, inside the worker, cannot be made to do from the page), `window.__replay()` delivers the last state again through it, `window.__acks` records the page's `ackDiagnostics`. Used by v6 and x1–x10. |
| `check-view.mjs` | The checks of step U2 (v1–v10, u4), called by `check.mjs`: a card's faces, the trouble mark, pins, units, the stop question's setting; `choose` and `fill` change a select and an input as a visitor would. |
| `cdp.mjs` | Edge and the DevTools protocol: `launch(workDir)` gives `newPage`, `closePage`, `downloads`, `close`; a `Page` has `eval`, `click` (a real mouse click, so downloads have a user gesture), `type`, `size`, `screenshot`, and collects console errors, failed requests and uncaught exceptions of the tab and its workers. |
| `check-serial.mjs` | The checks of step K5 (w1–w12), run by `check.mjs --serial`: two tabs over the fake Web Serial. It pulls every line the fake devices received from the worker (`self.__benchFake.since`) and judges them by the site's own allow-lists, compiled. |
| `fake/devices.mjs` | Compiles `lib/serial/devices/run.ts`, `clock.ts` (the fake's `run` and `realClock`), `lib/bench/sim/hmc8012.ts`, `hmc8042.ts`, `lib/bench/scpi/policy.ts` and the two drivers' lists with the worktree's TypeScript into one classic script: `globalThis.__serialDevices` with the five ports' programs (each line received goes to the simulator, its reply 2–3 ms later; a new line first cancels it and the meter queues -410, as `transport/sim.ts`), and `globalThis.__benchFake` (`lines`, `since`, `conversions(name)`, `wire(map)`: which simulator is on which cable, read at each open). `globalThis.__benchFakeOptions.streaming` starts meter 2 streaming. The policy goes to Node. |
| `fake/inject.mjs` | `interceptWorker(conn, getScript)`: `Fetch.enable` on the browser's own session for `_next/static` scripts at the response stage, the chunk with `__BENCH_WORKER__` prefixed, every other one handed on; `fakeTab(browser, url, script)`: a tab with the script added before navigating and the cache off. |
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
| v6 | With meter 2 made to miss 3 answers and given 3 new warnings (the worker's messages changed on their way into the page through `hook.mjs`: the simulated bench cannot miss one), its front shows a mark "3 new warnings since you last acknowledged. Show the details." and the others none; the mark turns the card (Missed 3, focus on the flip button); with the messages as the worker sends them the mark is gone. |
| v7 | A pin pressed with Enter on meter 1's back shows "Readings a second" with its number on that front only, the large reading's box where it was; it survives a reload; its × on the front unpins it. |
| v8 | "Use these on every HMC8012" gives both meters the pins; one meter's own choice differs and "As HMC8012" takes the model's again; the same for the supplies; the settings panel lists each model's pins. |
| v9 | Units: supply 1 shows `10.7 mA` and "6 V · 500 mA" by default; `0.0107 A` and "6 V · 0.5 A" with the tool in base units; prefixes again with the HMC8042 set to them; base units with that one supply set to them (its choice offers "As HMC8042: SI prefixes"); and back at each level. A meter on its 40 V range reads volts either way and goes on reading with the settings open; the panel says the log files stay in base units; one key, version 1. |
| o1 | Step U5, "Instruments that differ" in the settings panel (o1–o3 run after v9). None at first: a line says so and there is no "Reset all". After base units and the Screen look chosen on meter 2's back and one more pin on supply 1's back, three lines: "<model> <serial> Units: base units", "Look: Screen" (button "As the tool") and "Pins: Rows, Readings a second, Last poll" (button "As HMC8042", named "As HMC8042: Pins on <instrument>"), none marked "not connected". With a fourth instrument written into the stored settings and a reload: four lines, that one "(not connected)", the others not. At 390 px no sideways scroll and every line's button at least 40 px high. |
| o2 | "As HMC8042" on supply 1's line removes that line only; its card shows the model's pins at once and its level is gone from the stored settings; the focus is on a line that is left. Enter on the button of meter 2's look clears that one: two lines left, the card in the Standard look and still in base units. |
| o3 | "Reset all" asks in place "Clear all 2 own settings of the instruments listed? This cannot be undone." with "Clear 2" and "Keep them", the keeping answer focused; Escape keeps both lines and the panel open, the focus back on "Reset all"; "Clear 2" leaves no line (the quiet line again, focus on the section's title), the cards as before the check and the models' settings (`m:HMC8012`, `m:HMC8042`) kept. |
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
| u2 | A meter whose reading was paused ("Pause reading") shows its reading dimmed with "not updating" and the pill "Logging paused"; the other meter says "just now" and "Logging". |
| u3 | With the page's clock set 11 minutes on, Stop all asks "Logging has run for 0:1x:xx. Stop logging on every instrument? The files so far are kept." / "Stop logging" / "Keep logging", with "Keep logging" focused; Escape keeps all four logging and puts the focus back on Stop all. |
| u4 | The settings say "Ask before stopping a log that has run for [10] minutes", on; 11 minutes in, supply 2's own Stop asks in its own words; with the setting off it stops at once; the setting is then put on at 30 minutes. |
| u5 | With 30 minutes set and the clock 11 minutes on, Stop all asks nothing. |
| c1 | Within 3 s of Stop all every file, the events file too, is "finished" with Download and Delete enabled. |
| c2 | Each downloaded data file: header with `#` lines and the column line, every row in the instrument's shape with an `hh:mm:ss:mmm` time, times strictly rising, lines ending CR LF, and as many rows as the panel and the list showed. Supply 2 has no file. |
| c3 | The events file has a `start` line and a `stop` line. |
| d1 | Cards are the default. With four instruments logging, View: Bench shows four fronts and no card, with the cards' value texts (the same decimals and units), the session bar and the files list still there; at 1280 px the density is one per row. |
| e1 | After "Pause reading" on meter 1 its rows stand still for 2.5 s while meter 2 gains at least 8, and the panel says "Reading paused". |
| e2 | After "Resume reading" meter 1 gains rows again, in the same file. |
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
| l1 | With four instruments logging, each look (Standard, Screen; chosen with the bar's switch) shows the four cards with the same value texts as Standard (the same decimals and units, in SI prefixes and in base units): a screen in 0 / 4 cards, a drawn front in none; supply 1's power is V·I in mW (W in base units) and Standard has none. |
| l2 | A channel that is off says "off" in every look, with no current and no power, and no "0 V", "0 A" or "0 W" is on those cards' faces. |
| l3 | A meter whose reading was paused looks stale in every look beside one that is read: "not updating", a dimmer value colour, and on the screens "Local" (`data-link` local) against "Remote". |
| l4 | In each look `scrollWidth` is no wider than the window at 1280 px and 390 px, no screen is wider than its box, and the meters' reading boxes keep their widths over 2 s. |
| l5 | In the Screen look, in the dark and the light theme: the screen surface is dark (luminance under 0.05), and every text on it (annunciators that are off left out) has a contrast of at least 4.5, the readings too. |
| l6 | The Front panel look of step U3 is gone (step U5; run after l7): the bar's switch offers Standard and Screen only, the look selects of the settings panel and of the four cards' backs offer `standard` and `screen` only, and the page has no drawn front, no light, no option, button or mention of it, and nothing to focus inside a screen. Settings stored with `"look":"panel"` show the Screen look, with no error (a4): at the tool all four cards, at `m:HMC8012` the two meters, at one meter's `i:` scope that meter; the next change writes `screen` in its place. Then the key is removed and the page is Standard again. |
| l7 | The look at three levels through the page's own controls: the bar's switch (tool: Screen), "Look of every HMC8042" in the settings (Standard), "Look of this card" on meter 2's back (Standard; it offers "As the tool: Screen"); one key, version 1; the same after a reload; the card's "As …" button and the bar's "Use it on all cards (2 set their own)" go back. |
| l8 | 10 s per look while four instruments log (`Performance.getMetrics`): script, layout and style time under 3 % of a core; layouts and style recalculations a second are printed. |
| d1 | Cards are the default. With four instruments logging, View: Bench shows four fronts and no card, with the cards' value texts (the same decimals and units), the session bar and the files list still there; at 1280 px the density is two per row. |
| d1b | Each front is 222 : 88 wide to high (within 0.03). |
| d2 | Per front 28 keys, every one a `<button>` with a name; every control and view key is described as its kind (`aria-describedby`); the local keys (POWER, SETUP, SHIFT, a meter's up and down arrows) are `aria-disabled`, not `disabled`, and say they work at the instrument only; the supply's three output keys are marked; nothing else in a front can take focus, no drawing is read out, and a front's keys are one tab stop. |
| d3 | Every control key of the four fronts pressed (182 presses: block, menu, arrows, knob, the soft keys of both pages and of a meter's MEAS menu), MASTER and "All outputs off": each answers in place "Not sent (read-only)." and the list of messages posted to the worker is the same before and after. |
| d4 | View keys: PAGE flips the soft-key labels; MEAS shows its menu and lights; Stats shows count, min ≤ mean ≤ max and PktoPk = max − min, labelled "of the readings shown here", counting on, Reset starts again; back leaves the menu; with HELP lit a control key only explains itself; a supply's CH2 moves the soft keys to channel 2 and says the instrument's own channel is unchanged. Nothing is posted to the worker. |
| d5 | The soft key "Pause Read" pauses the tool's reading of a meter (`panel` posted once each way): its front is grey, its display says "Local" and "not updating" with no plate, the soft key becomes "Resume Read", the meter beside it is unchanged and also says "Local" (D57); "Resume Read" reads it again. |
| d6 | Two per row (two columns), one per row (one column, wider fronts), one at a time (one front, wider still, four tabs, the details closed under it); "Fit the window" gives two at 1600 px, one at 1280 px and 1000 px, single at 390 px. |
| d7 | Single mode: four tabs named with model, serial and state; Arrow right, End and Home move selection and focus and change the front; one front in the page; the tabs of the instruments not shown go on reading; both meters' files gain 4 to 6 rows a second meanwhile; the details beside the front and the files list say the same row count (within one update). |
| d8 | View, density and the instrument shown are in `bench.settings` (version 1) and hold after a reload. |
| d9 | No sideways scroll at 1280 px and 390 px in any density, and no front wider than its box. |
| d10 | Dark and light theme, with a control key and an output key pressed, a front given back and "All outputs off" pressed: key legends (local keys too), the display's texts and soft-key labels, the strips' messages and the bars have a contrast of at least 4.5; the display is dark in both. |
| d11 | At 390 px every button of the bench that can be pressed is at least 44 px in both directions (the pins of the details and the "Clear" links left out), in each density. |
| d12 | 10 s per density while four instruments log: script, layout and style time under 3 % of a core. |
| d13 | Opened without `#sim` the bench is empty and says so, with Add instrument and Try with simulated instruments; the latter brings four fronts; View: Cards shows the cards and the Look switch again. |
| r1 | "All outputs off (not yet)": `aria-disabled` and focusable, a solid border that is not red, no icon; its reason opens over the page on a press (the bench as high as before) and closes on Escape or on leaving it. |
| r2 | No text on a front is under 10 px on the page (a drawing's text by its scale) at 1280 px in each density, two per row at 1600 px and one per row at 1024 px; a meter's reading takes at least 80 % of its display's width without overflowing and is at least 2.5 times the next largest text on it. |
| r3 | Unlit view keys (MEAS, HELP, CH2) have the plain cap's colour and a corner tick; lit keys (DC V, CH1, CH1 ON/OFF, MASTER) are filled and their light is more than twice as long; output keys are rounder; a local key has a broken edge. |
| r4 | The legend of the kinds stands once, in the bench's bar, and in no front; before a press the strips are empty without a background; DC I answers "Control key DC I: measures DC current. Not sent (read-only)." |
| r5 | Two per row: the four fronts' heights are the same before and after a control key, a view key, Stats on (its answer held to two lines with "more"), "more" opened (laid over what is under it), a front given back, and taken again. |
| r6 | Reading paused: "Reading paused" stands once in the front's text (the banner), the display says "Local" with no plate, and no paragraph stands under the front. |
| r7 | One tab stop among the keys of each front; from DC V the arrow keys, End and Home go to AC V, AC I, DC I, soft key 3, soft key 2, the knob, soft key 1; the key last reached is the tab stop; "Skip the instruments" shows on focus and Enter puts the focus on the files list. |
| r8 | SETUP (`aria-disabled`, not `disabled`) answers Enter with what it does and "Works at the instrument only."; HELP has `aria-pressed`, and while it is on the strip says "Help is on: press any key…"; POWER then explains itself. |
| r9 | At 390 × 844 while logging: the first front's reading ends within 700 px; the Instruments bar shows only "Manage" and the session bar its note and advice on a button (both open); a sticky strip at the window's bottom has the time and a 44 px Stop all, and a focused key stops above it; at 1280 px there is no strip and no Manage button. |
| r10 | Before anything logs the session bar says "Nothing is being logged." without "Written this session", and the session's events file reads "open" with the line that it is finished when logging stops or the page closes. |
| r11 | At 1280 px one at a time is the widest front, then one per row, then two per row. |
| r12 | In Bokmål the display (Slow, Trig: Auto, Local and no Remote, Log, Range, Null: off, Output on, Set), the soft-key labels and the plate are English, and the bar, the state, the strip's answer and the knob's name are Norwegian. |
| r13 | The knob: a quarter circle dragged round it turns its mark 90° in steps of 15° and the strip answers once; a plain wheel over it scrolls the page and does not turn it; three notches with Ctrl turn it 45° and the page stays; Enter on the focused knob starts turning, two Left turn it −30° with the focus on the knob, Escape ends it and Left then moves to the left arrow; it is a named button with no slider role; the fronts keep their height and nothing is posted to the worker. |
| s1 | The words for a meter left streaming say that nothing is sent to it unless the visitor presses **Stop the stream** (step K3; the button itself is q5's, on `#sim-stream`), and what to do at the meter otherwise, in English and Norwegian (read from `lib/ui/i18n/bench.ts`). |
| k1 | In Norwegian none of 48 English labels is left in the instruments section with its settings, the session bar, the cards (fronts, then backs) and the files list, and 16 Norwegian ones are there. |
| x1 | Step X4 (D57): with four logging in the Bench view every display says "Local" (`data-link` local) and no "Remote" is on the page; "Pause reading" (its help saying the instrument stays in Local) makes meter 1's display "Local" (`data-link` paused) and its state "Reading paused…", with "Resume reading"; no word in `lib/ui/i18n/bench*.ts` claims remote or locked keys. |
| x2 | D58: "Log" on a display is the meter's own log: off on all four while the tool logs them; meter 1 made to log on its own (the state's `meter.logging`) lights it there only, with "The meter is writing a log of its own." on hover and the hint under the front; the tool's own signs (outline, "Logging", the file) stay. |
| x3 | F6: meter 1 made held (`meter.held`): its HOLD key lit, "Hold" lit on its display's status line, the reading still shown with a "Hold" tag, its state "Held on the instrument No rows are written while it is held…", the pill "Logging paused"; meter 2's HOLD dark. |
| x4 | F5: supply 1's channel 1 made `modeInferred`: its display's badge reads "CV≈" with a dashed edge, is read out "CV (told from the readback)" and gives the reason on hover. |
| x5 | W4, W5: meter 2 given 3 new warnings (2 missed, 1 fault) and 2 entries that are not warnings (busy, HOLD): its front shows "3 new warnings since you last acknowledged. Show the details." beside the model's name, its tab a "!", the others nothing; the mark opens its details (focus in them) with "3 new since you last acknowledged · 3 in all since it connected", the counts per kind and "Not warnings: Busy… 1 · HOLD at its panel 1"; "Acknowledge" posts `ackDiagnostics` for meter 2 up to its newest entry, after which the mark and the tab's "!" are gone and the block says "Nothing new…"; one new warning brings "1 new warning…" back. |
| x6 | W6: every front's line has "Details" in two and one per row; on meter 2 it shows that meter one at a time with its details open, the focus in them, their warnings block, and "Fit the window" offered to go back. |
| x7 | W7: supply 1's display says "Total <P> mW" equal to the channels' powers summed (within 0.15 mW); supply 2 (master off) shows no total. |
| x8 | X2's link messages: meter 2 made lost (reason `unplugged`, Chrome's "An unknown system error has occurred." as `raw`): its state says "Lost: waiting for it to come back" once, its display "No link" with the reason "Its USB port went away…" across it once, the browser's text nowhere on the front and only in the details ("Last text from the link"). |
| x9 | The cards: meter 2's mark "1 new warning since you last acknowledged…" turns it to its back, whose warnings block acknowledges it (the focus back on "Back to reading", the mark gone on the front); meter 1 held says "Held on the instrument" with a "Held" tag on its reading and "Logging paused"; supply 1's ≈ after CV is reached by Tab and shows the reason, and the back's mode reads "CV, told from the readback". |
| x10 | Bokmål: "Holdt på instrumentet" and "1 ny advarsel siden du sist kvitterte…"; at 390 px no sideways scroll in the cards, two per row and one at a time with the marks shown, and the marks, Details and Acknowledge at least 44 px; in the dark and light themes the warnings blocks, marks, states, held tags and the displays' annunciators and badges have a contrast of at least 4.5. |
| y1 | Step X5 (W1): **Diagnostics** in the Instruments bar opens a modal dialog labelled "Diagnostics" with the focus on "All instruments", the four instruments listed as Connected, every entry so far and the counts per kind; 30 Tabs never leave it; Escape closes it and the focus is back on the bar's button. |
| y2 | With the view open, meter 1's reading paused and resumed (real worker entries): the "Reading paused" entry is in the view within 2 s and "Reading resumed" is the newest row. |
| y3 | The kind chip "Reading paused" shows only those rows, as many as its count; the text "SIM0002" only meter 2's; a text no entry has "No entry matches…"; cleared, the counts per kind sum to "All" and to the rows. |
| y4 | One click on meter 2, on supply 1 and on "All instruments" shows that instrument's rows only, then all four. |
| y5 | Three made-up warnings of meter 2: three rows marked new, "3 new" on meter 2, 3 on the bar's button; **Acknowledge** posts `ackDiagnostics` for meter 2 up to its newest entry and every mark goes; one more warning comes in while the view is open as the newest row, marked new, "1 new" and 1 on the bar; **Acknowledge all** posts it with no key and the marks go. y5b: a row's time opens it in full (date and time with ms, "Link lost (Warning)", the raw text). |
| y6 | 2 000 made-up entries of each of the four instruments: the view opens with all 8 000 in under 1.5 s drawing at most 60 rows, scrolls to the oldest (row 8 001) in under 0.8 s and filters by text in under 0.8 s. |
| y7 | 10 s with the view open on those 8 000 entries while four instruments log (`Performance.getMetrics`): script, layout and style time under 3 % of a core, as d12 and l8. |
| y8 | W2: **Copy debug** in the bar opens a modal dialog with the focus on Copy to clipboard and every part ticked; the copied JSON (read back from the clipboard) has all five parts, the page's user agent, window and commit and at most 200 entries per instrument; without page and session and with 5 entries: no `page`, `session`, `ports` or `clock`, at most 5 entries; nothing ticked: only the top (kind, format, protocol, t, iso, included); no file's contents. |
| y9 | A refused clipboard (`writeText` rejected): "The browser did not allow the clipboard…" and the JSON in a text field, focused and all selected; "Copied" not said. |
| y10 | **Download JSON** and **Download CSV** give `bench-debug-<yyyymmdd>-<hhmmss>.json` and `.csv` of the same time: the JSON parses with five parts; the CSV (parsed with quotes) starts `key,value`, has only two-field rows up to an empty line, then the entry header and one eight-field row per entry of the JSON. |
| y11 | Escape closes Copy debug opened from the bar with the focus back on its button; opened from inside the view it is on top with the focus in it, Escape closes it alone (focus on the view's Copy debug) and Escape again the view (focus on the bar's Diagnostics). |
| y12 | **Show the history** in meter 2's warnings in the Bench view's details and in meter 1's on its card's back opens the view on that instrument only; Escape and Close give the focus back to that button. |
| y13 | At 390 px both dialogs are 390 px wide with no sideways scroll (page and dialog), the column heads are hidden, a row is a 104 px card, the instruments a strip that scrolls on its own, and every button, field and tick box at least 44 px (a row's time button covers its card). |
| y14 | Dark and light theme: every text in both dialogs (rows marked new, an entry opened in full) and the bar's button with its count has a contrast of at least 4.5; Bokmål: "Diagnostikk", "Kopier feilsøking". |
| q1 | The console on meter 1's and supply 1's backs: `*IDN?` answers `HAMEG,HMC8012,SIM0001,…` and ` *idn? ` `Rohde&Schwarz,HMC8042,SIM0003,…`, each with its time to the ms and its round trip; the field empties; exactly two `console` commands were posted. |
| q2 | `MEAS:VOLT?`, `*RST;*IDN?` and `SYST:TIME 1,2,3` are refused in words ("Not sent. MEAS queries are never sent…", "One query per line…", "… is not a query…"), kept in the field, and none is posted; `FOO:BAR?` is posted and the worker's refusal is shown in words ("… is not on this instrument's list of read-only queries."); one answer shown; Up ×3 and Down ×3 from "SYST:" give FOO:BAR?, *IDN?, *IDN?, FOO:BAR?, SYST:, SYST:. |
| q3 | The name "x;y" is refused in words and not posted; "  Left meter " is saved and shows on meter 1's card ("Left meter (HMC8012 SIM0001)", no other card named), in the diagnostics, on its front, on its tab ("Left meter", its label starting "Left meter, HMC8012, serial SIM0001") and in the details (the name field and the console's answer kept); it is there after a reload; cleared and saved, it is gone (and gone from the tab's `bench.simNames`). |
| q4 | Connect on load is off by default (box and storage); `#sim-idle` then shows no panel and posts no `connect` in 4 s; ticked, a reload of `#sim-idle` connects the four with one `connect` and no key, and says "Connected on load (setting)."; its **Change** opens the settings with the box focused; unticked again. |
| q5 | `#sim-stream`: three connected and one port streaming, the only one offering **Stop the stream**; it asks "Send "DATA:STREAM 0" to simulated HMC8012 (2)? It is the only line sent…" with the focus on **Leave it streaming**, which posts nothing and gives the focus back; at 390 px with the question open no sideways scroll; **Send DATA:STREAM 0** posts one `streamStop` for `sim2` and the four end connected, the offer gone. |
| q6 | At 390 px, meter 1's back with a console answer and the name field: no sideways scroll, nothing past the edge, the query field, **Ask**, the name field and **Save name** 44 px high. |
| p1 | Without a folder picker (as Firefox) the files section has one line saying why, no button, and no `folder` command is posted. |
| p2 | By default no folder (nothing posted, nothing kept); "Save logs to a folder" opens the picker with id `bench-logs` and mode `readwrite`, posts the folder, keeps it in IndexedDB `yotasage_bench_v1`, and the bar names it with Change folder and Stop copying. |
| p3 | While Start all logs, every data file has parts in the folder and its line says "copying to the folder, … there"; the bar says when it last copied; the session's events file, made before the folder, is not copied. |
| p4 | With the folder refused in the worker, the bar becomes an alert (contrast ≥ 4.5) with Reconnect folder and Stop copying; the click asks the browser once, posts the same folder, and a copy follows. |
| p5 | After Stop all every data file is joined in the folder under its own name, byte-equal to its Download, with no `.parts` folder left and no "Save to the folder" on it. |
| p6 | After a reload standing for a browser restart the kept folder asks (Reconnect folder, nothing posted until the click); the run's files are listed as recovered "in the folder as …"; "Save to the folder" on the recovered events file writes it byte-equal to its Download (one `folderSave` posted). |
| p7 | A copy wait (added to the state through `hook.mjs`) shows "Copying to the folder… 1.00 MB of 4.00 MB · N s so far · about N s left" with a progress bar; a new one is not shown at 60 ms and is at 560 ms. |
| p8 | Stop copying posts no folder and forgets the kept one, with Undo bringing it back; at 390 px the files section fits with 42 px targets; in dark the bar's text has contrast ≥ 4.5; in Bokmål it says "Kopierer nye loggfiler til mappen". |
| w1 | Step K5 (`--serial`): in the tab `navigator.serial` is the fake (`FakeSerial`, from the init script) and in the bench worker too, its chunk prefixed once by the interception and no interception failed. |
| w2 | **Add instrument** asks `requestPort` with the instruments' vendor only: with the other vendor's board chosen the browser's list has nothing to offer (no panel, no alert, nothing granted); with meter 1's port chosen it is granted, opened and bound by its `*IDN?`: one HMC8012 WS0001, connected, no port listed with a problem. |
| w3 | Three more ports granted, supply 2's held open by the tab itself (the fake's hub: in use elsewhere): **Connect all** binds meter 2 and supply 1, and supply 2's port says "could not be opened (in use by another program or tab?)"; let go and Connect all again, four panels in order (HMC8012 WS0001, WS0002, HMC8042 WS0003, WS0004). |
| w4 | The first line each instrument port received is `*IDN?`; the other vendor's board received nothing. |
| w5 | Start all over Web Serial: over `--minutes` (at least 20 s) the meters' files grow by 4 to 6 rows a second, supply 1's by 0.9 to 2, supply 2 (master off) has no file; all four panels logging. |
| w6 | Meter 1's cable pulled (`unplug`): its panel says lost within 5 s while the other three log on (meter 2 gains at least 12 rows in 4 s); plugged in again it is connected and logging, in `HMC8012_WS0001_1.CSV` still (no second file). |
| w7 | Both meters' cables pulled, the simulators swapped between the two cables (`wire`), plugged in again in swapped order: the received lines show each cable now holds the other meter, both panels are back by serial and logging, and the meter files are still `HMC8012_WS0001_1.CSV` and `HMC8012_WS0002_1.CSV`, writing (D47). |
| w8 | After Stop all (and its question if asked) the files are downloaded: each meter file passes the row checks and every row's value is a conversion its own meter's simulator made (`convText`), none the other's (D45, D47), its largest gap 3 to 20 s; supply 1's file passes; supply 2 has none; the events file has two `gap` lines of meter 1, each followed by its `connect`, and one `file` line (D26). |
| w9 | Second tab, four ports granted (as on a later visit), meter 2 left streaming, Connect on load ticked in tab 1's settings: without a click three are bound (WS0001, WS0003, WS0004), "Connected on load (setting)." is shown, meter 2's port says it is streaming by itself, and it received no line. |
| w10 | **Stop the stream** asks first, the focus on **Leave it streaming**, which sends nothing; **Send DATA:STREAM 0** sends `DATA:STREAM 0` as the port's first line, then `*IDN?`, and the meter is bound (four connected); one line with STREAM in all; the fake's own `received` byte count on that port equals the lines kept. |
| w11 | The console on meter 1's back asks `*IDN?` over Web Serial and shows `HAMEG,HMC8012,WS0001,01.207`. |
| w12 | Over both tabs (more than 500 lines) every line any fake device received has every part on its driver's allow-list or its console list (`HMC8012_POLICY`, `HMC8042_PROBE_POLICY`, compiled from the site); `DATA:STREAM 0` once, only to the streaming meter after the Send; nothing to the other vendor's board. |
| og | `--og`: `public/og/instruments.png` is 1200 × 630. |

Not covered: real instruments (`--serial` covers the page's Web Serial path over a fake), a browser without Web Serial, the drawn terminals' texts (SVG), hover and pressed looks, the high-contrast theme, a route change inside the site while
logging, a wait of hours, Firefox and Safari.
