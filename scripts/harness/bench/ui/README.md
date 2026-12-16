# Instrument control: the page in a browser

`check.mjs` drives `/instruments/main#sim` (the simulated bench: two HMC8012 meters, two HMC8042 supplies, the second
with its master output off) in the installed Edge, headless, over the DevTools protocol. Nothing is installed: Node's
own `WebSocket`, `fetch` and `child_process` (Node 22 or newer). No real port is opened and nothing is sent to an
instrument.

**After the UI redesign (branch `ui-fable`):** the checks were brought in line with the redesigned page (five views as tabs, a run bar, one inspector at a time); [notes-redesign.md](notes-redesign.md) lists every check that changed and why. The tables below and in `checks.md` / `checks-2.md` still describe the page before it where they name a place on the page; `--og` was not brought in line.

## Run

Serve the site first, then run the check (about 8 minutes on the owner's laptop; `--deck` runs a1, a2 and the bench view's d1–d13, r1–r13, step X4's x1–x10 and step X5's y1–y14 alone, about 4 minutes; `--k3` runs a1, a2 and step K3's q1–q6 alone, about 1 minute; `--k4` runs a1, a2 and step K4's p1–p8 alone, about 2 minutes; `--m2` runs a1, a2 and step M2's t1–t8 alone, about 2.5 minutes; `--m6a` runs a1, a2 and step M6a's z1–z8 alone, about 1.5 minutes; `--m6b` runs a1, a2 and step M6b's mf1–mf8 alone, about 1.5 minutes; `--c6` runs a1, a2 and step C6b's rm1–rm6 alone, about 1 minute; `--c7` runs a1, a2 and step C7b's cx1–cx8 alone, about 2.5 minutes; `--c7 --cost` measures each card option's cost instead, about 4 minutes, and checks nothing):

```
npx next dev -p 3061 -H 127.0.0.1          # in the repo root; 3060 is the owner's dev port
node scripts/harness/bench/ui/check.mjs    # [base URL] [--shots <folder>] [--dump] [--deck] [--k3] [--k4] [--m2] [--m6a] [--m6b] [--c6] [--c7 [--cost]]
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

`--og` draws `#sim` at 1600 × 840 at three quarters' scale (step C5): the rail, the run bar while the four
instruments log, the four cards in a row in the Screen look, and saves the 1200 × 630 picture `public/og/instruments.png`
that PageHead names (D54); look at it before committing.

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
limit and the whole run stops after 25 minutes.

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
| `check-m2.mjs` | The checks of step M2 (t1–t8), called by `check.mjs` after K4's (and alone with `--m2`): a log's rate and format, the size an hour beside Start, Stop after / Stop at. One run of a minute: meter 1 at a 10 s mean as plain CSV, a run stop time of 0:01 chosen before Start all; then the mean file's rows, the events file's `scheduled-stop` line and the every-reading files' growth against the size shown. Fields and selects are set through the native value setter and an `input`/`change` event (as typing or picking). |
| `check-m6a.mjs` | The checks of step M6a (z1–z8), called by `check.mjs` after M2's (and alone with `--m6a`): the clocks (D74, D75) and the combined file (D73), on `#sim-ownlog` (the page's test form of the simulated bench with the second meter's own log running; the simulated clocks start at the owner's four offsets, copied into the check). Its own recorder (`window.__m6`) keeps the `clocks` and `combine` commands posted and can hold a `combine` back (`delay`) so the page's state while one runs can be read; `hook.mjs`'s `__patch` adds a made-up wait or file, or shows meter 2's own log as off. The combined file's every cell is computed again from the instruments' own files (the latest row at or before the row's time, blank when older than the larger of the rate and 1.5 reading periods as the combined file's `#` lines state them, after a file's last row or before its first). With `--shots`, `m6a-set-done.png` and `m6a-set-phone.png`. |
| `check-m6b.mjs` | The checks of step M6b (mf1–mf8), called by `check.mjs` after M6a's (and alone with `--m6b`): "Files on the meter" (D76, D77) and what waits for a read (BL527), on `#sim-ownlog` (meter 2's own log runs; the simulated meters hold `lib/bench/sim/files.ts`'s files, sent at about 30 kB/s). Its own recorder (`window.__mf`) keeps the `stick`, `log`, `panel` and `disconnect` commands posted. The downloaded stick files are read by patterns of the check (the meter's own log format), not the site's. With `--shots`, `m6b-card.png` and `m6b-phone.png`. Check mf9 is in `check-serial.mjs` (`--serial`): meter 2's fake holds `B0.CSV` (4 200 rows), read and compared byte for byte with `__benchFake.fileText`. |
| `hook.mjs` | `MESSAGE_HOOK`, installed before the page's scripts: `window.__patch` changes the worker's messages on their way in (what the simulated bench, inside the worker, cannot be made to do from the page), `window.__replay()` delivers the last state again through it, `window.__acks` records the page's `ackDiagnostics`. Used by v6 and x1–x10. |
| `check-view.mjs` | The checks of step U2 (v1–v10, u4), called by `check.mjs`: a card's faces, the trouble mark, pins, units, the stop question's setting; `choose` and `fill` change a select and an input as a visitor would. |
| `cdp.mjs` | Edge and the DevTools protocol: `launch(workDir)` gives `newPage`, `closePage`, `downloads`, `close`; a `Page` has `eval`, `click` (a real mouse click, so downloads have a user gesture), `type`, `size`, `screenshot`, and collects console errors, failed requests and uncaught exceptions of the tab and its workers. |
| `check-serial.mjs` | The checks of step K5 (w1–w12), run by `check.mjs --serial`: two tabs over the fake Web Serial. It pulls every line the fake devices received from the worker (`self.__benchFake.since`) and judges them by the site's own allow-lists, compiled. After w12 it calls `check-c6.mjs`'s rm7–rm8 in a third tab. |
| `check-c6.mjs` | The checks of step C6b, Remove an instrument. `c6Checks` (rm1–rm6, called by `check.mjs` after M6b's and alone with `--c6`, on `#sim`): Remove on a card's menu (`card-more`, `remove`, the dialog `bench-remove` with `remove-confirm`; Escape gives the focus back to ⋯), in the roster's menu on the folded rail (Shift+F10 and a right-click) and in the inspector; Settings' list (`hidden-list`, `hidden-show`, `hidden-forget` with its question); 390 × 844, dark, high contrast and Bokmål. Simulated clicks behind the modal dialog land on its backdrop, so the theme is changed from script while it is open. With `--shots`, `c6-dialog-*.png` and `c6-settings-*.png`. `c6SerialChecks` (rm7–rm8, from `check-serial.mjs`): four granted fake ports; the logging meter 2 removed behind the long-run question, its dialog's `remove-forget-port` (off; Edge has `SerialPort.prototype.forget`); after a reload, Connect on load and Connect all, meter 2's fake received only `*IDN?` and `SYST:LOC` (`__benchFake.since(0)` of the new worker); Show again and Connect all bring it back. |
| `check-c7.mjs` | The checks of step C7b, the card experiments (`c7Checks`, cx1–cx8, called by `check.mjs` after C6b's and alone with `--c7`, on `#sim` at 1366 × 768): `?cards=trends` (Fold and Flip on every card; `?cards=fold` and `?cards=flip` are Trends): a strip (`trend-fold`) opens, its canvas gets non-blank pixels while logging, it stays open over a reload and folds; a supply's CH1 volts lane (the canvas's upper half) and amperes lane are drawn in the strip and on the turned side; a card turns (`trend-flip`, `data-turn`) and back keeping its size; the switcher (`bench-cards-switch`, `data-cards`) changes the option at once; `?cards=sizes` with the size switch (`card-size`, `data-size`): four cards in each size, Compact narrower and lower with room for more in a row (one row at 1000 px where Standard has two, two in a row at 390 × 844), Detailed with `trend-figures` whose min, max, mean and rate change while logging; over 3 s of logging Detailed makes no more React commits than As now (counted by a stand-in for the DevTools hook, `COMMIT_HOOK`, installed before the page's scripts) and far fewer than its readings; without `?cards` no switcher, trend panel or size. With `--shots`, `c7-*.png`. `c7Cost` (`--c7 --cost`): main-thread task and script time over 20 s for As now, every strip open, every card turned, Compact and Detailed, two rounds, four instruments logging. |
| `fake/devices.mjs` | Compiles `lib/serial/devices/run.ts`, `clock.ts` (the fake's `run` and `realClock`), `lib/bench/sim/hmc8012.ts`, `hmc8042.ts`, `lib/bench/scpi/policy.ts` and the two drivers' lists with the worktree's TypeScript into one classic script: `globalThis.__serialDevices` with the five ports' programs (each line received goes to the simulator, its reply 2–3 ms later; a new line first cancels it and the meter queues -410, as `transport/sim.ts`), and `globalThis.__benchFake` (`lines`, `since`, `conversions(name)`, `wire(map)`: which simulator is on which cable, read at each open). `globalThis.__benchFakeOptions.streaming` starts meter 2 streaming. The policy goes to Node. |
| `fake/inject.mjs` | `interceptWorker(conn, getScript)`: `Fetch.enable` on the browser's own session for `_next/static` scripts at the response stage, the chunk with `__BENCH_WORKER__` prefixed, every other one handed on; `fakeTab(browser, url, script)`: a tab with the script added before navigating and the cache off. |
| `files.mjs` | What a downloaded log must look like, by patterns of its own (nothing imported from the site): `checkMeterFile`, `checkSupplyFile`, `largestGap`. |

## The checks

The table of every check (one line each: its id and what must hold) is in two parts, so neither grows past 36 kB:
[checks.md](checks.md) (a, v, o, m, b, u, c, d, e, f, g, h, i, j, n, l, r, s and k: steps V1 to U5 and K3's s1) and
[checks-2.md](checks-2.md) (x, y, q, p, t, z, mf, w and og: steps X4, X5, K3, K4, M2, M6a, M6b and K5, then what is not
covered).
