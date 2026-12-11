# Notes from S6b: the whole harness, every budget, the soak, the background hour, the Pico's steps

Step S6b (2026-12-09/10), the last step of phase 1. Decisions D335–D345. The machine was quiet (no other agent; other
Claude sessions may have run now and then). Worktree at c6f682f7 plus this step's changes.

## 1. The whole harness, once, on the settled code

| Run | Result |
|---|---|
| `npm run verify` | **PASS**: typecheck; `npm test` 1054 tests, 1051 pass, 3 skipped, 0 fail; check:repo 9 of 9; build:export 69 routes |
| `npm run check` | **153 rows, 153 PASS** in 379 s (devices 11, engine 15, bench 20, logger 16, page 13, worker 43, ports 21, storage 4, s4c 10) |
| `npm run bench` | **all PASS** (ingest 66–240 MB/s, B-MEM worker 97.9 MB, B-FIND ≤ 93 ms all, B-RATE-LOG 816 k lines/s in Node) |
| `npm run ui` (every area) | **257 rows, 254 PASS, 3 FAIL** in 796 s; the three rerun alone: see below |

| Area | Rows | PASS | FAIL | Notes |
|---|---|---|---|---|
| start | 13 | 13 | 0 | |
| connect | 18 | 18 | 0 | |
| terminal | 13 | 13 | 0 | B-LATENCY at B-RATE p95 18.6 ms |
| send | 19 | 19 | 0 | |
| find | 12 | 12 | 0 | |
| rules | 7 | 7 | 0 | |
| select | 15 | 15 | 0 | fix1's intermittent "N lines hidden" row passed |
| loggers | 19 | 19 | 0 | |
| values | 16 | 15 | 1 | `B-LATENCY at B-RATE (fire hose) with four tiles`: p95 21.4 ms (the hose alone in the same area 21.5); alone again 20.1 (hose alone 20.2): FAIL both times by 0.1–1.5 ms. **BL602** |
| logs | 13 | 13 | 0 | |
| folder | 6 | 5 | 1 | `after a browser restart the page asks once…`: "logger running false, 0 file waiting" in the whole run; **PASS alone** (copy resumed at once). Intermittent, as in S5e1 (4 of 6 runs then). **BL603** |
| recover | 6 | 6 | 0 | |
| session | 11 | 11 | 0 | no page or console error, every request to the site itself, tokens only |
| phone | 24 | 24 | 0 | |
| offline | 7 | 6 | 1 | `area ran to the end`: the 390 px part clicked Examples in the title bar, which S6c2 (D302) hides below 768 px. **Fixed** (harness, D343): the start screen comes back by the button's handler; PASS alone |
| link | 6 | 6 | 0 | |
| files | 7 | 7 | 0 | |
| keys | 10 | 10 | 0 | |
| wrap | 34 | 34 | 0 | |
| bjs | 1 | 1 | 0 | B-JS 116.2 kB |

The disk test folder `.local/serial-disk-test/` (areas folder, storage): created, used and removed by every run; not
present after the runs (checked).

## 2. Budgets: `npm run perf`

New in the harness (D336, D337): `npm run perf` (perf.mjs) runs the checks that already measure each budget (the
benches, `check.mjs --worker`, `--storage`, `--s4c`, `ui.mjs` with areas bjs, terminal, find, wrap and the new **perf**)
and prints every budget of performance.md with its limit, its rows, PASS/FAIL; `--collect` prints the table from the
rows the last runs left (every `printSummary` now saves its rows in `.local/serial-results/<run>.json`); `--long` gives
B-RATE its 10 minutes. Area **perf** (ui-perf.mjs, run only when named) measures what no area did: B-START, B-RATE in
the real page at 1× and 4×, B-TYPE, B-MEM for page and worker, B-TIME shown.

`node perf.mjs --long` ran once (1 928 s, 2026-12-10 01:52–02:24, after the soak); area perf alone again with
`PERF_SECONDS=600` (02:58–03:19). Final table: `node perf.mjs --collect` (`.local/s6b-perf-table.log`).

| Budget | Status | Measured (quiet machine) |
|---|---|---|
| B-RATE | **PASS** | the page following the fire hose **600 s**: 9.0 M lines at 1.0 MB/s, the 1 M kept each equal to the hose's line, backlog 25.6 ms (220.7 ms in the first 10-min run), frames p95 16.9, max 20.9 ms; the worker check 60 s: 0 lost, backlog 32 ms, apply p95 0.10 ms |
| B-RATE 4× | **PASS** | the page slowed 4.2× (CDP, a calibrating loop) for 600 s: 9.0 M lines, none lost, backlog 19.2 ms, frames p95 17.0, max 150 ms; lines on screen behind their stamps p50 23.5, p95 39.9 ms (no budget); the worker spun 4.2×: 0 lost, backlog 39 ms |
| B-RATE-LOG | **PASS** | 1× and 4×, 60 s: every journal complete (raw 60.3 MB, text, CSV, JSON every fifth), backlog ≤ 93 ms, writes p95 ≤ 0.6 ms; Node 410–1 406 k lines/s |
| B-LATENCY | **FAIL by a hair** | 1 line/s: max 6.6 ms (page), 14.1 ms (worker part). At B-RATE p95 over 8 runs: 18.5, 18.6, 19.3 (600 s), 17.3 (390 px, wrap) PASS; 20.1, 20.1, 20.2, 21.4 FAIL. **BL602** |
| B-TIME | **PASS** | shown: 0.1 ms resolution (39 of 45 stamps with fractions), stamp − hand-over p50 0.1, p99 0.2 ms; hidden 60 min: p50 8.6, p99 22.4, max 743 ms late, no line lost |
| B-SCROLL | **PASS** | 1 M lines, wheel and thumb, 1440 and 390 px with wrap: p95 16.8–17.0 ms, max ≤ 18.8 |
| B-FIND | **PASS** | page: first match 73.8–86.5 ms, all 102.9–140.3 ms, filter rows 62.6–77.7 ms; Node all ≤ 297 ms |
| B-TYPE | **FAIL by a hair** (D335's reading) | send bar p95 16.8, 17.3 PASS, 20.4 FAIL; find field 18.5, 19.6 PASS, 23.8, 27.5 FAIL (13 keys, so p95 is the worst). **BL605** |
| B-PREVIEW | **PASS** | 200 lines: cold 14.0 ms, keystrokes p50 1.0, max 1.5 ms |
| B-MEM | **PASS** | page + worker with 1 M lines: 117.0 MB above the empty page (page 30.1, worker 86.9; about 130 MB for 80-character lines); worker in Node 97.9 MB; a day at 1 line/s 22.7 MB (soak) |
| B-JOURNAL | **PASS** | 11 renderers killed: journal intact to the last batch; flush p95 0.6 ms, writes p95 0.1 ms |
| B-COPY | **PASS, quiet** | a part per copy 58–73 ms at 1, 10 and 100 MB (was 210 ms under load, S4b); the join 622–783 ms per 100 MB |
| B-SOAK | **PASS for what ran** | §3: 2 h at 100 kB/s and 2 h of the lab board; the 12 h of the lab board not run (**BL604**) |
| B-JS | **PASS** | 116.2 kB (248.8 kB with the shared chunks) |
| B-START | **PASS** | interactive median 158–218 ms (first cold load of a run up to 570 ms); an example streams 95–110 ms after the click |

B-LATENCY and B-TYPE sit on the same edge: at B-RATE the view's frame work and the worker's batch cadence leave a line
or a key 0–5 ms past one 60 Hz frame in 5 % of frames on some runs. Not a few-line fix (the batch cadence and the
frame pacer, D14), so listed for the coordinator. In area perf's first run the 4× lag measured 16.6 s p50 once
(no calibration then; three later runs 19–24 ms p50): not reproduced, the calibration row now tells a throttle that did
not take.

## 3. Soak (B-SOAK)

`npm run soak -- <base URL>` (soak.mjs, new): headless Edge, two contexts side by side for 120 min (2026-12-10
00:52–02:52), `next start` of the current build on 3056; memory, 5 s of frames and the counts every 5 minutes, saved
in `.local/serial-soak.json`. The background hour (§4) ran beside it for its first hour.

| Row | Result |
|---|---|
| hose: 120 min at 100 kB/s (fake port, `clockScale` 0.1), four loggers | **PASS**: 10 816 207 lines (724.7 MB), the 1 M kept each equal to the hose's line; backlog 170.9 ms; raw 724 685 869 of 724 685 869 bytes, text 10 816 207 and CSV 10 816 207 records, JSON 2 163 242 of 2 163 242 (every fifth) |
| hose: memory flat after the store's limit | **PASS**: 124.5 MB at 15 min (store full) → 124.7 MB at 115 min (+0.2 MB); peak 125.7 MB (page + worker heaps with array buffers) |
| hose: no growth in frame time | **PASS**: p95 16.9/17.0/16.9 ms at the start, 16.9/17.0/17.0 at the end; worst frame 20.5 ms |
| lab: 120 min at 1 line/s, four loggers | **PASS**: 7 231 lines; raw 649 660 of 649 660 bytes, text 7 231, temperature CSV 7 173 of 7 173, "not ready" JSON 37 of 37 |
| lab: growth at 1 line/s (B-MEM's day) | **PASS**: 15.1 MB at 5 min → 16.8 MB at 115 min: 22.7 MB a day extrapolated (≤ 50) |

Not run: B-SOAK's 12 h of the lab board (2 h of it ran; BL604).

## 4. The background hour

`npm run background -- <base URL> --minutes 60` (background.mjs, new): Edge 158 started by path with
`--remote-debugging-port=9363` and a profile `.local/serial-bg-edge-<time>/` (removed at the end), driven by a CDP
WebSocket of its own; the lab board example in a window of its own (D339) with its temperature logger running (its
first open sets it up, D280), 60 s shown, then minimised by `Browser.setWindowBounds` `windowState: 'minimized'` for
60 min (2026-12-09 23:54 to 2026-12-10 00:54) and restored. Headless was not used: a headless window has nothing to
minimise.

| Row | Result |
|---|---|
| the lab board opens with its logger running | PASS |
| hidden 60 min, no frames meanwhile, never frozen | **PASS**: hidden 60.0 min, 0 frames while hidden, no `freeze`/`resume` (a running logger holds the page's Web Lock, D11) |
| no line lost | **PASS**: 3 665 status lines over 3 664.0 s; the lines after the restore on time again (11.3 ms) |
| B-TIME hidden: late by at most a few seconds | **PASS**: 3 600 hidden lines late p50 8.6, p99 22.4, max 743 ms (shown: max 8.7 ms) |
| the logger kept every temperature line | **PASS**: 3 647 records of 3 647 temperature lines |

Seen on the way (trials): the startup tab after a navigation, or a tab made in the startup window, stayed `visible`
while minimised, and a window covered by others turns `hidden` before any minimise (Windows' occlusion); hence D339
and a row that only asks for the hidden span. The page's stamps hidden were far better than S0's 3.7 s (that was the
Pico through a real port in a page without the tool).

## 5. The real Pico 2: skipped, the owner's steps

Skipped in S6b: the hardware rows need the owner's one click on Connect in Edge's chooser (nothing can answer it,
research-platform §6). `scripts/harness/serial/pico.mjs` (new, D344) holds the rows of test-files.md "What to check on
it"; run here on its skip path only, so its first run with the board may need small fixes.

**The owner's steps (once, about 2 minutes):**
1. Plug the Pico 2 in (COM11 on the workstation). Close any program that has the port open (a terminal, Thonny, the
   Arduino IDE, another tab of the serial monitor).
2. In `E:\repos\yotasage-serial` build and serve the site: `npx next build`, then `npx next start -p 3057`.
3. In `scripts\harness\serial`: `node pico.mjs http://localhost:3057 --grant`. Edge opens on the serial monitor with
   the profile `scripts\harness\serial\.edge-profile\` and presses "Connect a port"; in Edge's port list choose the
   Pico (it reads "Pico" or "USB Serial Device (COM11)") and press **Connect**. The harness waits up to 5 minutes, sees
   the port open (PASS row) and closes Edge. Nothing is sent in this run.
4. Stop `next start` (Ctrl+C). The grant stays in that profile; it is git-ignored.

**The hardware rows afterwards** (headless, no window, no click; about 30 s; skips itself when the board is absent or
busy), with a `next start` serving the current build on a free port:
`cd scripts/harness/serial && node pico.mjs http://localhost:3057` (rows: help on open; status lines 1 s apart with
CRLF found; `help` echoed; an unknown word answered "Unknown command"; a waveform logger following `sine 2000` within a
line, then `sine 1000` sent to leave it as found; a temperature logger matching nothing; close and open again with the
help text again). Unplug and replug by hand stays the owner's check (D16's events were never measured on a replug).

## 6. Fixes made

- Harness, area offline (D343): see the table. No page code changed in S6b besides the status note.
- `lib/ui/i18n/serialNote.ts` and `serialNoteNb.ts`: "checked" says what the runs showed (every limit measured, two
  hours with four loggers and an hour minimised without a lost line, a real board not yet through the tests).

## 7. Decisions (rows for decisions-build-4.md)

| D335 | **B-TYPE is read as B-LATENCY reads "≤ 1 frame (≤ 20 ms)":** keydown's timeStamp to the task after the next frame, p95 ≤ 20 ms, for keys typed into the send bar and the find field while the fire hose streams; Event Timing's entries of 16 ms and more are counted beside it | Chosen 2026-12-10 (S6b) | A key at a random point of a 16.7 ms frame cannot be painted sooner than the frame after it, so p95 ≤ 16 could never pass; 20 ms is the budgets' "one frame" elsewhere |
| D336 | **Area perf (ui-perf.mjs) runs only when named** (`npm run perf`, `UI_ONLY=perf`): B-START (5 cold loads), B-RATE in the page at 1× and 4×, B-TYPE, B-MEM for page and worker, B-TIME shown | Chosen 2026-12-10 (S6b) | About 5 minutes (25 with `--long`); `npm run ui` stays the behaviour check |
| D337 | **`npm run perf` measures nothing of its own:** every `printSummary` saves its rows in .local/serial-results/<run>.json; perf.mjs runs the benches, check --worker/--storage/--s4c and ui with bjs, terminal, find, wrap and perf, then prints each budget with its limit and the newest of its rows (numbers in a row's name ignored); `--collect` only prints, `--long` gives B-RATE its 10 minutes | Chosen 2026-12-10 (S6b) | The brief: reuse the areas' and benches' measurements rather than duplicate them |
| D338 | **B-SOAK as run in S6b:** 2 h of the fire hose at a tenth (the fake port's `clockScale` 0.1: 1 500 lines/s, 100 kB/s) with B-RATE-LOG's four loggers, beside 2 h of the lab board with four loggers (the first 2 of B-SOAK's 12 h, its growth extrapolated to a day for B-MEM); the 12 h run is BL604 | Chosen 2026-12-10 (S6b) | The brief allows the fire hose or the lab board; 12 h would hold the harness lock overnight |
| D339 | **The background check opens its page in a window of its own** (Target.createTarget `newWindow`) in Edge started by path, driven by a CDP WebSocket of the harness's own (no Playwright), minimised by Browser.setWindowBounds `windowState: 'minimized'` | Chosen 2026-12-10 (S6b) | Measured: a tab made in the startup window, and the startup tab after a navigation, stayed `visible` with frames while minimised; a window of its own turned `hidden` with no frames, as research-platform §5 had it |
| D340 | **B-TIME shown is measured against the fake port's hand-over:** with `sentLog` the fake records when each chunk is given to the reader (epoch ms, the worker's clock) and the status lines are paired in order; hidden, the lab board's lines against its 1 s schedule | Chosen 2026-12-10 (S6b) | The stamp minus the hand-over is exactly what the page adds |
| D341 | **B-MEM in the page** is CDP Runtime.getHeapUsage (used + embedder + array buffers) of the page and its worker after a GC on each, with 1 M fire hose lines held, above the same page on its start screen; the hose's 66-character lines are counted up to 80 by 14 B a line | Chosen 2026-12-10 (S6b) | measureUserAgentSpecificMemory needs cross-origin isolation |
| D342 | **B-RATE 4× in the page slows the page only** (CDP cannot slow a worker: "only supported for pages"); the worker's 4× stays check-worker's spin; a fixed loop timed at 1× and 4× shows the slow-down took | Chosen 2026-12-10 (S6b) | The first run's 4× numbers were unlike every later run's; the calibration row tells a throttle that did not take |
| D343 | **Area offline at 390 px brings the start screen back through Examples' handler,** as the button gives way below 768 px since S6c2 (D302) | Chosen 2026-12-10 (S6b) | The row had clicked a hidden button since S6c2 and timed out |
| D344 | **The Pico's rows are pico.mjs in the dedicated profile scripts/harness/serial/.edge-profile/:** `--grant` (headed, the owner's one click, the port left open so the next load reopens it) and the rows (headless; SKIP without the grant or when the port is busy) | Chosen 2026-12-10 (S6b) | test-files.md; the harness never answers a chooser |
| D345 | **B-SOAK's measures:** memory flat = at most 25 MB more from the first sample with the store full to the last; frames steady = the last samples' p95 at most the first's + 2 ms (or ≤ 20 ms); every log complete = each logger's records (raw: bytes) equal to what the lines since it started give | Chosen 2026-12-10 (S6b) | performance.md names no numbers for "flat" and "no growth" |

## 8. State at the end of phase 1 (for plan.md)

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

## 9. For the coordinator to merge

- **plan.md**: the S6b row: `| S6b | The whole harness (check 153, ui 257 rows), every budget measured by the new npm run perf (13 of 15 PASS; B-LATENCY and B-TYPE a hair over, BL602, BL605), the soak (2 h at 100 kB/s and 2 h of the lab board) and an hour minimised in Edge with no line lost; pico.mjs and the owner's steps; "State at the end of phase 1" (D335–D345) | **Done** 2026-12-10 ([notes-S6b.md](notes-S6b.md)) |`; mark S6 Done; add §8 above under "Phases and status"; the Status cell: "Phase 1 done 2026-12-10 (S6b)".
- **decisions-build-4.md**: the rows D335–D345 of §7.
- **performance.md**: after the table, "Measured in S6b (2026-12-10, `npm run perf`)": the budget table of §2 (short form: one line each); in B-TYPE's row "(read as one frame, p95 ≤ 20 ms, D335)"; in B-SOAK's row "(S6b: 2 h each; the 12 h is BL604)".
- **modules.md** (harness part): perf.mjs (D337), ui-perf.mjs (D336, area perf), soak.mjs (D338, D345), background.mjs (D339), pico.mjs (D344); lib.mjs `saveResults`/`RESULTS_DIR` and `installFakeSerial`'s `sentLog`; fakeSerial.js `sentLog` with `control.sent(slot)` (D340) and the slot option `clockScale`; ui-lib.mjs `openArea`'s `fake` option; package.json scripts perf, soak, background, pico.
- **test-files.md**, "How the harness reaches it": "`pico.mjs` (S6b) holds the rows; the worktree has no `.edge-profile` yet (S0's was in the main folder): the owner's steps are in notes-S6b.md §5."
- **Backlog** (`docs/backlog/other.md`; BACKLOG.md header: next BL606):
  - `| BL602 | Serial monitor | B-LATENCY at B-RATE: p95 18.5–21.4 ms over 8 runs against 20 ms (S6b), the line waiting up to one batch plus one frame; e.g. a batch posted right after the worker's read in the frame's first half, or the view taking the newest rows in rAF without waiting for the next batch | S6b's runs: 4 of 8 a hair over |`
  - `| BL603 | Serial monitor | Area folder's "after a browser restart the page asks once…" fails now and then in the whole npm run ui (logger not running yet, 0 files waiting, 8 s after the restart) and passes alone; give the restart's wait a reason to end (the logger's own state event) instead of 8 s | S6b whole run; S5e1 4 of 6 |`
  - `| BL604 | Serial monitor | B-SOAK's 12 h of the lab board at 1 line/s: run npm run soak -- <base> --hose-min 0 --lab-min 720 overnight on the owner's PC (2 h ran in S6b: complete, 22.7 MB a day) | performance.md B-SOAK |`
  - `| BL605 | Serial monitor | B-TYPE at B-RATE: input to the end of the next frame p95 16.8–27.5 ms over 4 runs (send bar and find field) against 20 ms (D335); the same frame budget as BL602; the find field's p95 is its worst of 13 keys | S6b area perf |`
- **lib/ui/i18n/serialNote.ts + serialNoteNb.ts**: changed in this step (the "checked" text); nothing to merge.
- After merging: the harness changes and notes are uncommitted in the worktree (S6b did not commit).
