# Instrument control: the page in a browser

`check.mjs` drives `/instruments/main#sim` (the simulated bench: two HMC8012 meters, two HMC8042 supplies, the second
with its master output off) in the installed Edge, headless, over the DevTools protocol. Nothing is installed: Node's
own `WebSocket`, `fetch` and `child_process` (Node 22 or newer). No real port is opened and nothing is sent to an
instrument.

## Run

Serve the site first, then run the check (about 100 s):

```
npx next dev -p 3061 -H 127.0.0.1          # in the repo root; 3060 is the owner's dev port
node scripts/harness/bench/ui/check.mjs    # [base URL] [--shots <folder>] [--dump]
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
limit and the whole run stops after 4 minutes.

## Files

| File | What it does |
| --- | --- |
| `check.mjs` | The run: the checks below, in the order they happen. |
| `cdp.mjs` | Edge and the DevTools protocol: `launch(workDir)` gives `newPage`, `closePage`, `downloads`, `close`; a `Page` has `eval`, `click` (a real mouse click, so downloads have a user gesture), `type`, `size`, `screenshot`, and collects console errors, failed requests and uncaught exceptions of the tab and its workers. |
| `files.mjs` | What a downloaded log must look like, by patterns of its own (nothing imported from the site): `checkMeterFile`, `checkSupplyFile`, `largestGap`. |

## The checks

| Id | What must hold |
| --- | --- |
| a1 | Four connected panels with a live value within 10 s of opening the page. |
| a2 | Each panel has a model and a serial; meters first, then supplies, each kind by serial. |
| a3 | Both meters' values change within 1.5 s. |
| m1 | Before a start every panel says "Readings a second" (meters 4 to 6) and none "Rows a second". |
| m2 | While logging every panel says "Rows a second": meters 4 to 6, the supply with its master off 0.0. |
| m3 | "Logging for" shows the time since Start all within 2.5 s (the worker's `logSince`), and the line that instruments which connect join the run is there. |
| a4 | No console error, failed request or uncaught exception in any tab or worker during the whole run. |
| b1 | 20 s after Start all, each meter has 4 to 6 rows a second (the simulated SLOW rate is 5). |
| b2 | Supply 1 has 0.9 to 2 rows a second. |
| b3 | Supply 2 (master off) has 0 rows, shows "off" and the "No live output yet" line. |
| b4 | Supply values are plain numbers with units (`6.000 V`, `0.0107 A`) and the set values hold no exponent. |
| b5 | Four files are listed as being written (three data files and the events file; supply 2 has none), Download and Delete off. |
| u1 | At 1280 px both meter readings are at least 44 px tall and their boxes keep one width over 3 s of changing values (step U1). |
| u2 | A meter whose front panel was given back shows its reading dimmed with "not updating" and the pill "Logging paused"; the other meter says "just now" and "Logging". |
| u3 | With the page's clock set 11 minutes on, Stop all asks "Logging for 0:1x:xx. Stop it?" with "Keep logging" focused; Escape keeps all four logging and puts the focus back on Stop all. |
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
| s1 | The words for a meter left streaming say that nothing was sent, that the tool does not stop a stream, and what to do at the meter, in English and Norwegian (read from `lib/ui/i18n/bench.ts`: the simulated bench has no streaming meter). |
| k1 | In Norwegian none of 39 English labels is left in the instruments section, the session bar, the panels and the files list, and 10 Norwegian ones are there. |

Not covered: real Web Serial and real instruments, the high-contrast theme, a route change inside the site while
logging, a wait of hours, Firefox and Safari.
