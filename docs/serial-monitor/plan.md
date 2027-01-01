# Serial monitor: plan

| | |
|---|---|
| Page | `/serial-monitor/main` (`pages/serial-monitor/main.tsx`), with its card on the main page (S5d2) |
| Branch | `serial-monitor`, from `main` at `b2d0858` (2026-12-09), checked out in its own folder `E:\repos\yotasage-serial` (a git worktree), so it runs beside the INL & DNL analyser's work in `E:\repos\yotasage.github.io`. One commit per step, explicit paths, no push |
| Written | 2026-12-09 by the coordinator (Claude Code, Opus 5.5) after a planning session with the owner (questions Q1–Q12, all answered the same day), a read of the owner's Pico 2 firmware and a 6 s read-only capture of the Pico 2 on COM11 ([test-files.md](test-files.md)). Modelled on `docs/inl-dnl/` and `docs/plotter/` |
| Status | Phase 1 done 2026-12-10 (S0–S6; "State at the end of phase 1" below). The owner’s first feedback (R13–R22) is built in steps U1a–U4b, done 2026-12-10 ([feedback-1.md](feedback-1.md)). The owner’s second feedback (R23–R32: the capture builder, captures shared by tiles and loggers, the logged row) is built in steps V0–V6b, done 2026-12-11 ([feedback-2.md](feedback-2.md); "State after the second feedback" below); The owner’s third feedback (R33–R43: selection colours, tiles that fit, the compact Captures section, SCOM port names, several logs deleted at once, a logger’s and a tile’s own names, the × that closes the terminal, the meter view) is built in steps W1–W7, done 2026-12-11 ([feedback-3.md](feedback-3.md); "State after the third feedback" below); phase 2 waits for the owner's trial and BL618's choice. Every step is in "Phases and status"; details in [milestones.md](milestones.md) |

**How to read this set.** What the owner asked for is a requirement (R1–R12). A decision is **Approved** (the owner
said so), **Chosen** (the coordinator chose the recommended option so the work does not stop; the owner may overrule
it) or **Proposed** (waits for a step's research; none left after S0); all are in [decisions.md](decisions.md). Facts carry a label:
**Measured** (seen on the owner's machine on the date given), **Web** (read on a named page on 2026-12-09),
**General knowledge** (S0 confirms it before anything relies on it).

| File | What it holds |
|---|---|
| [decisions.md](decisions.md) | The plan-time decisions (D1–D34) with their status and reason |
| [decisions-build.md](decisions-build.md) | Decisions made while building (D35–D99), one block per step |
| [decisions-build-2.md](decisions-build-2.md) | Decisions made while building (D100–D164) |
| [decisions-build-3.md](decisions-build-3.md) | Decisions made while building (D165–D309) |
| [decisions-build-4.md](decisions-build-4.md) | Decisions made while building (D310–D345) |
| [decisions-build-5.md](decisions-build-5.md) | Decisions made while building (D346–D490: the steps U1a–U4b) |
| [decisions-build-6.md](decisions-build-6.md) | Decisions made while building (D500–D579, D620–D624: the steps V0–V2, V5a) |
| [decisions-build-7.md](decisions-build-7.md) | Decisions made while building (D580–D641: the steps V3–V6b) |
| [decisions-build-8.md](decisions-build-8.md) | Decisions made while building (D650 on: the steps W1–W7, and after them to D734) |
| [architecture.md](architecture.md) | Sources, the worker pipeline, the line store, loggers and storage, the device contract |
| [ux.md](ux.md) | The flow, the first minute, interaction rules, words |
| [design.md](design.md) | The studio shell applied to this tool |
| [examples.md](examples.md) | The built-in simulated devices and the loggers each opens with |
| [performance.md](performance.md) | Budgets |
| [security.md](security.md) | What the page must never do with received bytes, files and scripts |
| [milestones.md](milestones.md) | Every step's scope and "done when" |
| [test-files.md](test-files.md) | The Pico 2 on COM11, what it prints, what the harness may send, how it reaches it; the disk test folder |
| [research.md](research.md) | S0's index and main answers, with its parts `research-platform.md`, `research-storage-view.md`, `research-survey.md`, `research-reuse.md` |
| [modules.md](modules.md) | The module map: engine, worker, harness; the page in [modules-page.md](modules-page.md) and [modules-page-2.md](modules-page-2.md) (V3a on) |
| [howto.md](howto.md) | For visitors: the first minute, ports, logging, values, sessions |
| [feedback-1.md](feedback-1.md) | The owner’s first feedback after trying phase 1 (R13–R22) and the steps U1–U4 that build it |
| [feedback-2.md](feedback-2.md) | The owner’s second feedback (R23–R29): the sidebar toggle, a capture builder without regex, values shared by tiles and loggers, the logged row; steps V0–V6 with their status |
| [feedback-3.md](feedback-3.md) | The owner’s third feedback (R33–R43), after V0–V6 went live: verdicts, requirements, handover, the steps W1–W7 with their status and what the owner should look at |
| [../log-hub/plan.md](../log-hub/plan.md) | The planned Log hub (owner, 2026-12-11): built on this tool's logging engine moved into shared code (BL635), fed by this tool and the bench tab to tab, and the only tool that may send logs to a computer of the visitor's own |

## Goal

A serial monitor that an engineer keeps open all day instead of PuTTY, Tera Term, CoolTerm, RealTerm, Docklight or the
Arduino IDE's monitor, because:

1. **Logging is first class.** Any number of loggers read the same port, each with its own rule (every line, lines a
   regex includes or excludes, regex groups as CSV columns), its own format and its own file, in the browser or on
   disk, and a log that runs for days survives a crashed tab.
2. **It shows what matters.** The latest captured values are large tiles above the terminal; the terminal stays smooth
   with millions of lines, with timestamps, search, filters and colour rules.
3. **It is a polished program.** The studio look and interaction rules of the plotter, the FFT tool and the INL & DNL
   analyser; every setting undoable; every wait shown; reconnects by itself when a board reboots.
4. **It can be tried without hardware.** Built-in simulated devices stream realistic text in real time, each opening
   with loggers already set up; later, visitors describe their own device in Python.

## Owner requirements (2026-12-09)

| ID | Requirement | Planned in |
|---|---|---|
| R1 | A new tool: a serial monitor | this set |
| R2 | Logging to one or more files, in the browser or to a file on the filesystem | S3, S5c |
| R3 | Several logging sessions on the same port, each with its own criteria or regex | S3, S5c |
| R4 | The example use: log when each temperature reading was taken, from the Pico 2 firmware's status line (`…, U10 31.25 C`) | S3, S5c, S6 (the sensor is not connected: the harness's simulated device carries the temperature, the real Pico 2 the rest) |
| R5 | Most if not all features of high-end, popular serial monitors | S0 (survey), phases 1–3 |
| R6 | UI and UX matter most; shaped like the plotter, FFT and INL & DNL tools | design.md, ux.md, S5a–S5d |
| R7 | Built-in examples where data comes in over time | S1, S5a, [examples.md](examples.md) |
| R8 | Visitors describe a device's behaviour in code (Python) that writes text to the terminal, to experiment with logging | T5 (D5 designs for it from S1) |
| R9 | The work is done on its own branch | `serial-monitor` |
| R10 | Site rules: static export, files never leave the device, every wait shown, no forced modes, undo, phone width, EN and NB, Light/Dark/High Contrast | every step |
| R11 | A planning session first; no work before every question is settled (owner, 2026-12-09) | Q1–Q12 below |
| R12 | Plain human-readable ASCII text is the main use; everything else is a bonus for later (Q4) | D3 |
| R13–R22 | The owner’s first feedback (2026-12-10): Start button, loggers before connecting and moved between ports, logger settings in a sidebar tab, a Logs view and a Guide in title-bar tabs, several captures per logger, DTR/RTS and Pause on the port rows, collapsible sections with activity | [feedback-1.md](feedback-1.md), U1–U4 |

## Owner answers (2026-12-09)

| Q | Question | Answer | Where it went |
|---|---|---|---|
| Q1 | Where logs go | Every line to browser storage at once (survives a crashed tab), copied to a disk file every 10 s and on rotation | D7 |
| Q2 | Timestamps | The PC's receive time, plus an optional device time taken from the line by a named group; about 1 ms is good enough | D8 |
| Q3 | Phase 1 cut | As proposed: values strip in phase 1, live plot and full VT100 in phase 2 | Phases |
| Q4 | Binary protocols | Mainly plain ASCII text; everything else is a bonus and can come later | D3, R12 |
| Q5 | Send to plotter / INL & DNL | Yes, in phase 2, once `inl-dnl` is merged | D21, T4 |
| Q6 | A read-only capture of COM11 | Yes; done 2026-12-09 ([test-files.md](test-files.md)) | test-files.md |
| Q7 | Python devices: when | Wait, but design and build with them in mind (the Python playground and its Pyodide are already on `main`) | D5, D22 |
| Q8 | A speed control for simulated time | No: real time is good enough | D18 |
| Q9 | Hex out of phase 1 completely | Yes: only visible marks for control characters and bad bytes in phase 1 | D3 |
| Q10 | Python devices in which phase | At the end of phase 2 | D22, T5 |
| Q11 | Keep the screen awake while a logger runs, and warn on closing the tab | Yes | D11 |
| Q12 | May the harness send commands to the Pico 2 | Yes (`help`, `ctrl`, waveform commands); never 1200 baud | D23, test-files.md |

The Pico 2 on COM11 is not connected to anything (owner, 2026-12-09): it reports `RC32504A NOT configured, U10 no
answer`, so its lines carry no temperature.

## Ground rules (CLAUDE.md applied to this tool)

- **Static export, no server.** Everything runs in the browser; reading ports, splitting lines, matching and logging
  run in a Web Worker (Edge, Chrome and Firefox 151+ read ports in a worker: Measured in S0); the page core is the
  fallback.
- **Files and received data never leave the device.** No uploads, analytics or third-party requests; the harness
  checks that the page makes no request outside the site.
- **Self-hosted assets only**; a **licence check** for every new dependency, listed on `/licenses`. The harness may
  install `playwright-core` in its own `package.json` (owner, 2026-12-09, D34); anything else needs the owner's OK. The plan expects
  no new site dependency in phase 1 (xterm.js for phase 2's VT100 mode is already served by the Python playground
  through `lib/python/xtermLoader.ts`; Pyodide for T5 likewise).
- **Site rules:** `components/PageHead.tsx`, the home link, the site footer, a home card (`lib/ui/toolCatalog.ts`)
  with an icon (`components/Home/ToolIcon.tsx`), an Open Graph image in `public/og/`, EN/NB text with parity
  (`check:repo`), Light, Dark and High Contrast, phone width. The look is the plotter's studio language (D13).
- **Size.** No file over 40 kB, docs included; text split under `lib/ui/i18n/serial*.ts` before any part nears it.
- **Where things go.** `lib/serial/` (framework-free engine), `lib/serial/worker/`, `lib/serial/devices/`,
  `components/Serial/`, `styles/Serial*.module.css`, `scripts/harness/serial/` (own `package.json`, `node_modules`
  ignored), `docs/serial-monitor/`.
- **Verify** with `npm run verify` and the tool's harness (`npm run check`, later `npm run ui`) before a step is done.
- **Hardware.** The owner's Pico 2 on COM11 is used by the exact rules of [test-files.md](test-files.md): never open
  it at 1200 baud, only the commands listed there, and skip the hardware rows with a note when it is not there.
- **Ports.** Dev `3000` is the main folder's; this worktree's dev server uses **3051**, the harness's `next start`
  **3050** (3020–3049 are named by other tools' docs; both were free in S0).
- **Worktree setup.** The worktree needs its own `npm install` before its first build (S0 ran it on 2026-12-09;
  `postinstall` fills the git-ignored `public/` assets and `lib/generated/`).
- **Real folders for tests** only outside AppData (Edge refuses system folders): `.local/serial-disk-test/` in the
  worktree, emptied and removed after each check ([test-files.md](test-files.md)).
- **Commits.** One per step on `serial-monitor`, explicit paths, no push, one paragraph of tagged sentences
  (`ADDED:`, `CHANGED:`, `FIXED:`, `REMOVED:`, `UPDATED:`), ending with the Co-Authored-By line.
- **The owner does not review code.** Quality comes from tests against known answers (simulated devices with a
  known stream), the harness and measured budgets.
- **Do not stop at checkpoints** (owner, 2026-12-04): small questions are decided with the recommended option,
  recorded in decisions.md and raised in the progress message.
- **Steps by agents** per [docs/agent-workflow.md](../agent-workflow.md): under about 200k tokens of context, engine and page split, a watchdog while agents run. **Up to 3 agents at once**
  (owner, 2026-12-09) where steps do not depend on each other, by the rules for parallel agents in agent-workflow.md.

## State at the end of phase 1

**State at the end of phase 1** (2026-12-10, S6b). Steps S0–S6 are done; the tool is at `/serial-monitor/main` with
its card on the main page. **What it does:** reads serial ports through Web Serial (Edge, Chrome, Firefox 151+) in a
worker, with reconnect, reopen on load and profiles; seven simulated devices to try it without a board. A terminal of
up to 1 M lines (follow, freeze, times, wrap, exact copies, bookmarks, find and filters, colour rules, a key map); the
send bar with macros; loggers (raw, text, CSV, JSON lines; rules, captures, start, stop, rotation, "Log this value",
Record) into the browser's journal with a copy to a folder, recovery after a crash, the Logs list; values and tiles;
the session file and settings in a link; phone layout, English and Norwegian, three themes.

**What is checked and how** (`scripts/harness/serial/`, quiet machine): `npm run verify` (1 054 tests); `npm run check`,
153 rows; `npm run ui`, 257 rows in 20 areas against `next start` with a stand-in Web Serial in page and worker;
`npm run perf`, each budget from those rows plus area perf; `npm run soak`; `npm run background`. Budgets: B-RATE 10 min
in the page, 0 lines lost, frames p95 16.9 ms (4×: 17.0); B-RATE-LOG every journal complete; B-TIME 0.2 ms p99 added
shown, an hour minimised ≤ 0.75 s late with no line lost; B-SCROLL ≤ 17.0 ms; B-FIND ≤ 87 ms to the first match;
B-PREVIEW 1.5 ms; B-MEM 117 MB for 1 M lines, 23 MB a day at 1 line/s; B-JOURNAL; B-COPY 58–73 ms a part; B-SOAK 2 h
at 100 kB/s, memory flat, every log complete; B-JS 116.2 kB; B-START 0.2 s.

**Not done:** B-LATENCY at B-RATE and B-TYPE miss 20 ms by up to 7 ms on some runs (BL602, BL605); B-SOAK's 12 h of the
lab board (2 h ran, BL604); the folder area's restart row is flaky in the whole run (BL603); loggers over a saved log
(BL601); the plotter's flaky test (BL600); the real Pico 2's rows wait for the owner's one click (`pico.mjs`,
notes-S6b.md §5), and unplug and replug by hand. D233 was settled by S6d1's wrap.

**Phase 2** starts from the owner's first feedback ([feedback-1.md](feedback-1.md), R13–R22, steps U1–U4), then T1–T5;
`npm run check`, `ui` and `perf` are the bar for every later step.

## State after the second feedback

**State after the second feedback** (2026-12-11, V6b). The owner's first feedback (U1a–U4b) and second feedback
(V0–V6b, [feedback-2.md](feedback-2.md)) are built; phase 2 waits. **What it does now:** values are found by
**captures**, one list for the whole tool, each made of plain steps ("the text between `T1 ` and ` C`, read as a
number", named temp, in °C), label=value pairs or a regex of one's own, with modifiers (case, trim, replace, scale and
offset, words to numbers, decimals) run in the worker; the steps compile exactly to one regex (the lab board's gives the
owner's own `T1 (?<temp>-?\d+(?:\.\d+)?) C`). The **builder** is in Inspector › Capture and in the title bar's
Captures view (Monitor · Captures · Logs · Guide), one draft in both: "Capture this value" on a number in the terminal
writes the steps, a sample line (several in the view) shows what each step leaves, the terminal marks the value,
"As a regular expression" explains the regex piece by piece and Edit turns the steps into it, and eleven examples
start a capture with Use. The left column's **Captures** section lists them in words with each value's reading, a pin
and "Used by". A **tile** is a port and a value (+ Tile, made before its port opens, "Waits for …" until it does); a
**logger** picks values from the list for its own port and writes a row built from chips (CSV, JSON), the whole line or
a template such as `{time}  T1 = {temp} °C` (text), for each line with a value, with the others' latest, only when a
line gives all, or at most every N s. Old sessions, links and kept setups read into the list and write the same bytes.
The Guide has a chapter "Captures, tiles and logs" with five figures, four worked out by the page's own engine. The
right sidebar shows and hides from the toolbar's last button.

**What is checked and how** (quiet machine, 2026-12-11, [notes-V6b.md](notes-V6b.md)): `npm run verify` (1 454 unit
tests, 1 451 pass, 3 skipped; check:repo; the static export, 70 routes); the same unit tests on Node 22 as CI runs
them; `npm run check`, 169 rows (166 PASS, 3 SKIP for information benches); `npm run ui`, 385 rows in 20 areas against
`next start` with a stand-in Web Serial (384 PASS on the first run; the one FAIL, the storage manager naming
`serial.captures`, fixed in V6b); `npm run perf`, 15 budgets, 0 FAIL. Budgets: B-RATE in the page 0 lines lost, frames
p95 16.8 ms (4×: 16.9); B-RATE-LOG every journal complete; B-LATENCY p95 18.5 ms at B-RATE (6.5 ms max at 1 line/s);
B-TYPE p95 16.4 ms (send bar) and 18.5 ms (find field); B-SCROLL p95 ≤ 16.9 ms, also with Inspector › Capture's
marks; B-FIND 55 ms to the first match, 89 ms in all; B-PREVIEW 1.2 ms at most; B-MEM 114 MB for 1 M lines; B-JS
118.2 kB of 120; B-START 0.22 s, an example streaming 0.10 s after its click. The steps' compile is checked against the
same steps done one by one on 44 000 generated lines, every example's stated value and every simulated device's step
captures against its regex rules line by line. B-SOAK and B-TIME hidden were not run again (S6b's 2 h runs stand).

**Not done** (open backlog rows): BL618 the builder's home (the owner chooses after trying both), BL620 an old watch's
include and exclude steps, BL621 `migrate`'s notes in the session review, BL623 typed capture rows' counts, BL624 a
reading of "—" after a record without the value, BL625 the phone sheet's title with Captures, BL627 visible spaces in
step texts, BL628 pairs' marks in the terminal, BL629 modifier fields on Revert, BL630 dragging row chips, BL631 field
headers of one's own, BL632 the logger check's sentences in Norwegian, BL633 "New capture…" tied by watching the list,
BL634 each step's `?` to its own part of the Guide; from before, BL600–BL605 and BL617. The real Pico 2's rows still
wait for the owner's one click.


## State after the third feedback

**State after the third feedback** (2026-12-11, W7). The owner's third feedback (R33–R43,
[feedback-3.md](feedback-3.md)) is built in steps W1–W7 on top of the second; phase 2 still waits. **What it does
now**, beyond "State after the second feedback": the terminal's selection is a solid block in the page's accent
(6.2:1 or more against the terminal and under the text in Light and Dark), find a marker yellow or deep amber with an
orange or bright amber current match. A tile grows sideways to show its whole value (the lab board's `25000000` at
every width) and keeps that width. The Monitor's Captures section lists each capture by name with ×; the Captures view
keeps the full rows. Units are written in square brackets (`temp [°C]`) in Inspector › Tile, the logger editor and the
CSV headers new loggers write. The examples have port names of their own (SCOM1 the lab board … SCOM7 the fire hose),
shown wherever a port is named, with the device's name beside it in the Ports list and the Port fields; a template's
`{port}` writes the name the page shows (SCOMn, or a real port's name) and follows a rename. The Logs view selects
several logs (Ctrl- and Shift-click, Ctrl+A, the keys, checkboxes, taps on a phone) and deletes them after one question,
leaving out logs being written. A CSV or JSON lines logger may give a value its own name in the file (a template takes
either name); a tile has its own name, the first field of Inspector › Tile and opened by a double-click or F2 on the
tile, following the capture's name when left empty; the builder says that a capture belongs to no port. The title
bar's Start is gone: the terminal's head (now also with one port) ends in an × that shows the start page while ports
and loggers run on, and Back, Escape, a port's row or the Monitor tab bring the terminal back. ▣ at the values strip's
end shows the tiles as large meters over the stage, as in the FFT tool and the INL & DNL analyser (one undo entry each
way, kept over a reload, Escape or Back to leave). The Guide, howto.md and the status note tell all of it in English
and Norwegian.

**What is checked and how** (quiet machine, 2026-12-11, [notes-W7.md](notes-W7.md)): `npm run verify` (2 046 unit
tests over the whole site, 2 043 pass, 3 skipped; check:repo 9 checks; the static export, 70 routes); the same unit
tests on Node 22.24.0 as CI runs them; `npm run check`, 172 rows (169 PASS, 3 SKIP for information benches); `npm run
ui`, 430 rows in 21 areas against `next start` with a stand-in Web Serial, 430 PASS on the first run (the W steps'
rows in ui-w1.mjs to ui-w6.mjs among them: the measured selection contrasts, the `25000000` tile at 1440 and 390 px,
SCOM names and `{port}` on simulated and real ports with old sessions and links, three logs deleted with one question,
the meter in Light, Dark and High Contrast at both widths, the names in the file and on the tile, the × and every way
back); `npm run perf`, 15 budgets, 14 PASS on the first run and B-TYPE's find field at p95 21.5 ms over 13 keys (BL605's known edge), which passed on the rerun of the find and perf areas at 18.8 ms, so 0 FAIL. Budgets: B-RATE in the page 0 lines lost, frames p95 16.8 ms (4×: 16.9); B-RATE-LOG every journal complete, also at 4×; B-LATENCY p95 18.3 ms at B-RATE in the page (7.4 ms max at 1 line/s); B-TYPE p95 17.3 ms (send bar) and 18.8 ms (find field, rerun); B-SCROLL p95 ≤ 16.9 ms, also with Inspector › Capture's marks; B-FIND 88 ms to the first match, 105 ms in all; B-PREVIEW 1.2 ms at most; B-MEM 114 MB for 1 M lines; B-JS 119.4 kB of 120; B-START 0.20 s, an example streaming 0.10 s after its click. B-SOAK and B-TIME hidden were not run again (S6b's 2 h runs stand).

**Not done** (open backlog rows): from the third feedback BL640 SCOM names on the start cards, BL641 the device's name
in the tab's tooltip, BL645 several downloads as one ZIP, BL650 the head's 31 px with one port, BL651 the status
line's chips and the start page, BL655 a tile menu, BL656–BL658 a logger's own names in templates, text loggers and the
preview, BL660–BL664 the meter view's send bar, key, min and max since start, chosen tiles and settings, BL665 a tile's
width that never shrinks; from before, BL618 the builder's home (the owner chooses after trying both), BL620, BL621 and
BL623–BL634 (the second feedback's leftovers), BL601–BL605, BL608, BL609 and BL613–BL617 (BL612 done 2026-12-30). The real Pico 2's rows still wait for the
owner's one click.


## Phases and status

Phase 1 is the smallest version the owner can use every day; the owner tries it before phase 2 starts.

| Step | What | Status |
|---|---|---|
| P0 | This plan, after the planning session | **Done** 2026-12-09 |
| **Phase 1** | | |
| S0 | Research: Web Serial in Edge, Chrome and Firefox; file durability; background tabs; timestamps; the survey of other monitors; code to reuse; how the harness drives a port | **Done** 2026-12-09 ([research.md](research.md)) |
| S1 | Device contract (async waiting calls), the built-in simulated devices, the fake Web Serial for page and worker, the harness skeleton | **Done** 2026-12-09 ([notes-S1.md](notes-S1.md)) |
| S2 | Engine: bytes to lines (decoding, line ends, ANSI colours, `\r` overwrite, timestamps), the line store, search and filters | **Done** 2026-12-09 ([notes-S2.md](notes-S2.md)) |
| S2b | Engine: the terminal view's logic (window and capped spacer, follow, frame pacer, selection, copy and save, row model, find highlights) | **Done** 2026-12-09 ([notes-S2b.md](notes-S2b.md)) |
| S3a | Engine: loggers (rules, captures, formats, throttling, start/stop, rotation, "Log this value") | **Done** 2026-12-09 ([notes-S3a.md](notes-S3a.md)) |
| S3b | Engine: storage (browser journal, disk copy, recovery, Firefox downloads) | **Done** 2026-12-09 ([notes-S3b.md](notes-S3b.md)) |
| S4a | The port layer: settings, signals, errors and counters, send pacing, commands on connect, reconnect, reopen on load, profiles, device names | **Done** 2026-12-09 ([notes-S4a.md](notes-S4a.md)) |
| S4b | The worker: real and simulated ports in the worker, the S2/S3 pipeline, batched updates to the page, values, the watchdog, B-RATE | **Done** 2026-12-09 ([notes-S4b.md](notes-S4b.md)) |
| S4c | Engine additions: repeats in the worker, raw connect commands, the regex trial worker | Done 2026-12-09 |
| S4d | Filter and find scan the newest lines first | Done 2026-12-09 (notes-S4d.md) |
| S5a1 | Page: the route, the shell, start screen with the examples, the terminal view (DOM rows, follow, freeze, the new-lines pill, timestamps, marks, gap lines, tabs, text size, lines kept, clear separator, selection and copy), status line with waits, words; `npm run ui` areas start and terminal (S5a split in two) | **Done** 2026-12-09 ([notes-S5a1.md](notes-S5a1.md)) |
| S5p | Logic for the page steps (send escapes, keys, history, macros, colour rules, tiles, session file, link, undo) | Done 2026-12-09 |
| S5a2 | Page: the Ports panel and its Inspector section, RX/TX activity lights, 1200-baud confirmation, area connect, screenshots at 390 px | **Done** 2026-12-09 ([notes-S5a2.md](notes-S5a2.md)) |
| S5b | Page: send bar, macros, search, filters, colour rules, bookmarks | **Done** 2026-12-09 ([notes-S5b.md](notes-S5b.md)); the filter's first rows on 1 M lines were made newest-first in S4d |
| S5c0 | Signals reach the page at once (D124), D118’s "as set" gone, DTR/RTS/Break only in the Inspector (D123), filters from a paused view’s top line | **Done** 2026-12-09 ([notes-S5c0.md](notes-S5c0.md)) |
| S5c1 | The terminal's selection over the store: exact copies reaching lines not held (with or without times, a wait), the terminal's menu, keyboard from a caret, "Log this value" (button and menu, `onLogValue`), hidden-line bars that open (D140–D144) | **Done** 2026-12-09 ([notes-S5c1.md](notes-S5c1.md)) |
| S5c2 | Loggers on the page: panel, editor with live preview and the regex trial, Log this value, Record (with the lines already shown), undo, kept setup (D150–D164) | **Done** 2026-12-09 ([notes-S5c2.md](notes-S5c2.md)) |
| S5c3 | Values strip and tiles, Tile Inspector, pins, "Values in these lines", keep awake, Web Lock and leave warning; a following view stays at the end through a size change (D165–D176) | **Done** 2026-12-09 ([notes-S5c3.md](notes-S5c3.md)) |
| S5c | Page: the terminal’s selection, loggers panel and editor with live preview, Record, values strip, values without a regex, keep awake, undo; split by the coordinator into S5c1 (selection), S5c2 (loggers panel, editor, Log this value, Record) and S5c3 (values strip and tiles, values offer, keep awake, leave warning) | **Done** 2026-12-09 (S5c0–S5c3) |
| S5e1 | Page: folder picker and permissions (Reconnect folder), Saves to per logger, Logs (download, save, delete), Firefox's downloads, the delete question (D180–D191) | **Done** 2026-12-09 ([notes-S5e1.md](notes-S5e1.md)) |
| S5e2 | Page: recovery on load ("resumed", "save what was kept"), the session file (save, open with the trial and a review, one undo entry), save the terminal (D195–D209) | **Done** 2026-12-09 ([notes-S5e2.md](notes-S5e2.md)) |
| fix1 | The terminal: a right-click within a frame of a size change picks the right word (D215); a view paused just after a resize stays put (D216); a whole-harness baseline (149 rows; open: one intermittent "N lines hidden" row) | **Done** 2026-12-09 ([notes-fix1.md](notes-fix1.md)) |
| S5e | Page: folder picker and permissions, Logs, Firefox downloads, recovery, session file, save the terminal (split from S5c in S0; runs before S5d) | Split by the coordinator into S5e1 (folder, Saves to, Logs, Firefox downloads) and S5e2 (recovery, session file, save the terminal); **Done** 2026-12-09 |
| S5d2 | Page: home card, Open Graph image, howto.md, status note, Norwegian review (D220–D226) | **Done** 2026-12-09 ([notes-S5d2.md](notes-S5d2.md)) |
| S5d1 | Page: phone sheets and bottom bar, the browser without Web Serial, text on the accent, parts on first use and B-JS (D230–D238) | **Done** 2026-12-09 ([notes-S5d1.md](notes-S5d1.md)); B-JS ≤ 120 kB reached in S5d4 |
| S5d3 | Page: settings in a link (through the session's checks), the storage manager's serial keys and the browser's logs with size and clear, open a saved log (D245–D256) | **Done** 2026-12-09 ([notes-S5d3.md](notes-S5d3.md)) |
| S5d4 | Norwegian on first use for every serial word file (D236, D260), B-JS 123.0 → 111.9 kB; three Norwegian words in serialSession.ts; the status note’s "not yet" | **Done** 2026-12-09 ([notes-S5d4.md](notes-S5d4.md)) |
| S5d | Page: phone layout, Norwegian, home card, OG image, howto, status note, open a saved log, storage manager and browser logs' size, settings in a link | Split by the coordinator into S5d1 (phone sheets, no-serial message, B-JS), S5d2 (home card, OG image, howto, status note, Norwegian) and S5d3 (settings in a link, storage manager, open a saved log); **Done** 2026-12-09 (S5d1–S5d4; B-JS 111.9 kB) |
| S6a | Open items before S6b: the history slice that paused a logger under load (D265), timing tests (D266), terminalView.ts split (D267), PgUp’s page (D268), the hidden-lines bar and scroll anchoring (D269), area start in EN and NB (D270), the saved log’s editor note (D271), backlog block BL600–BL699 (D273) | **Done** 2026-12-09 ([notes-S6a.md](notes-S6a.md)) |
| S6c1 | The review’s fixes in loggers, values and the editor: examples set up their loggers and tiles, the tile’s unit, the preview’s marks, Escape, Record off on a saved log, singular counts, words after a language switch, F2 for a new macro (S6r findings 2, 7, 8, 9, 13, 14, 17–21; D280–D293) | **Done** 2026-12-09 ([notes-S6c1.md](notes-S6c1.md)) |
| S6c2 | The review’s fixes in the shell: loggers running in the status line, readable pressed toggles, the Inspector beside the terminal from 1024 px, Open a saved log on the start screen, send controls off on a saved log, singular counts, 390 px, the two phone sheets (S6r findings 3, 4, 10, 12, 13, 14, 15, 16; D295–D303) | **Done** 2026-12-09 ([notes-S6c2.md](notes-S6c2.md)) |
| S6d1 | Long lines: Wrap (on below 768 px by default, a toolbar toggle with undo), sideways scroll without it, the hidden-lines bar in a row of its own (S6r findings 1, 11; D310–D314) | **Done** 2026-12-09 ([notes-S6d1.md](notes-S6d1.md)) |
| S6d2 | The key map (`?` and Keys in the title bar), colour rules and macros at home in the Inspector, the status line’s port state at once (S6r findings 5, 6; D320–D325) | **Done** 2026-12-09 ([notes-S6d2.md](notes-S6d2.md)) |
| S6e | B-JS under 120 kB again (123.9 → 116.2 kB: the logger engine off the first load, D330; the parts' words with their parts, D332) and terminalView.ts split (input in terminalInput.ts, 39.1 → 30.5 kB, D331) | **Done** 2026-12-09 ([notes-S6e.md](notes-S6e.md)) |
| S6b | The whole harness (check 153, ui 257 rows), every budget measured by the new npm run perf (13 of 15 PASS; B-LATENCY and B-TYPE a hair over, BL602, BL605), the soak (2 h at 100 kB/s and 2 h of the lab board) and an hour minimised in Edge with no line lost; pico.mjs and the owner's steps; "State at the end of phase 1" (D335–D345) | **Done** 2026-12-10 ([notes-S6b.md](notes-S6b.md)) |
| S6 | Checks: the whole harness, budgets, a soak run, the real Pico 2; "State at the end of phase 1" | **Done** 2026-12-10 (S6a, S6r, S6c1, S6c2, S6d1, S6d2, S6e, S6b) |
| U1 | Header and sidebars: Start button, title-bar tabs Monitor · Logs · Guide, right sidebar tabs, collapsible Ports and Loggers with activity ([feedback-1.md](feedback-1.md)) | **Done** 2026-12-10: U1a (Start, the tabs with Logs and Guide as views over the Monitor, the folds with activity, the phone's two-row title bar; D346–D356, [notes-U1a.md](notes-U1a.md)); U1b (the right sidebar's tabs Port · Logger · Tile · Colours · Macro, in the phone's Inspector sheet head too, kept in serial.layout; the find bar, the filter bar and the macro row lazy for B-JS; D380–D388, [notes-U1b.md](notes-U1b.md)) |
| U2 | Loggers before connecting and moved between ports; several captures per logger | **Done** 2026-12-10: U2a (engine): `LoggerSpec.captures` with the old `capture` read as a list of one, `keepLast`, shared columns; `newEntry`/`waitingFor` for loggers without a port; `moveLogger` and the plan's remove with `reason: 'move'`; D360–D367, [notes-U2a.md](notes-U2a.md). U2b (page): capture rows with a preview per capture, the columns as the engine makes them, Keep the last value; the Port field (open ports, kept profiles, examples); New logger and Record with no port; moving a logger with Apply as one undo entry; D395–D406, [notes-U2b.md](notes-U2b.md) |
| U3 | The Logs view: file browser and tabbed viewer | **Done** 2026-12-10: U3a, the Logs tab is a file browser by day and logger with each log's details, Download, Save to folder and Delete; the Logs list left the Loggers column for one line to the tab (D420–D429, [notes-U3a.md](notes-U3a.md)). U3b, the right side is a tabbed reader: a press previews a log, a double-click keeps it; each tab has find, filters, selection, copy, Download, Save to folder, Delete and Details; a log being written opens up to then with Reload; a 100 MB log opens with its progress; on a phone one log at a time with a picker (D460–D469, [notes-U3b.md](notes-U3b.md)) |
| U4 | The Guide; DTR, RTS and Pause on the port rows | U4a **Done** 2026-12-10: DTR, RTS and Pause or Resume on each open port's row (the toggles a shortcut to Inspector › Port › Signals, which now also shows for examples, with a Reading row); Pause reads on and drops in the worker (the device notices nothing; the cut line left out at Resume), the loggers wait with their files open; the paused state on the row, the status line and the Port tab; notes with the gap hairline; not undo entries; D440–D449, [notes-U4a.md](notes-U4a.md). U4b **Done** 2026-12-10: the Guide tab (the first minute, ports, logging, tiles and their loggers, reading tools, sessions and links, keys, pausing and signals) in English and Norwegian, a part loaded on first use, with a contents list that folds at phone width; each tile names its logger and column on hover and in Inspector › Tile with Edit the logger; the Tile and Logger tabs open at once (BL607); D480–D490, [notes-U4b.md](notes-U4b.md). **U4 done.** |
| **Phase 2** (after the owner has tried phase 1) | | |
| T1 | Live plot of captured values with the plotter's engine | — |
| T2 | Triggers (beep, notification, auto-reply, start a logger), send a file, scripts | — |
| T3 | Full VT100 terminal mode (xterm.js, already on the site) | — |
| T4 | Send to plotter (with a receiver added to the plotter); Send to INL & DNL (code log and auxiliary log), after `inl-dnl` is merged | — |
| T5 | Python devices (Pyodide from the Python playground, JSPI or the async device API) and replay of a saved log as a device | — |
| **Later** (bonus, R12) | Hex and mixed view, hex send, binary framing (COBS, SLIP, length-prefixed), decoders (NMEA fields, Modbus); software flow control (XON/XOFF); Bluetooth serial ports; Android (WebUSB polyfill, or Web Serial on Android 17) | — |
| V | The owner’s second feedback: the right sidebar toggle in the toolbar (V0), captures as steps (V1a), captures shared by tiles and loggers (V1b, V2), the builder in Inspector › Capture and the Captures view (V3), the logged row (V4), examples (V5), the Guide’s figures and the whole harness (V6) ([feedback-2.md](feedback-2.md)) | **Done** 2026-12-11: V0, V1a, V1b, V2a, V2b, V3a, V3b, V4, V5a, V6a, V6b (the whole harness, [notes-V6b.md](notes-V6b.md); "State after the second feedback") |
| W | The owner’s third feedback: selection and find colours, tiles that fit, the compact Captures section and units in square brackets (W1), SCOM port names for the examples and `{port}` (W2), several logs deleted at once (W3), the meter view (W4r, W4), a logger’s and a tile’s own names and captures tied to no port (W5), the × that closes the terminal in place of Start (W6), the words and the whole harness (W7) ([feedback-3.md](feedback-3.md)) | **Done** 2026-12-11: W1, W2, W3, W4r, W5, W6, W4, W7 (the whole harness, [notes-W7.md](notes-W7.md); "State after the third feedback") |
