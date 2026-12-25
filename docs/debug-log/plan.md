# Opt-in debug log: plan

The owner's direction (2026-12-16, after Instrument control's overnight run R3, [../bench/notes-R3.md](../bench/notes-R3.md)):
the tools offer an opt-in debug log, a record of what the browser, the computer and the tool were doing, that a
visitor can turn on, download and attach to an issue report, and that the owner uses on long runs at the lab PC.
Instrument control gets it first, to find out why its page was held up four times in 21.7 h; the core is shared so
other tools (the serial monitor next) can offer the same.

## Why now: what R3 left open

Four hold-ups of 1 to 4.4 s in a night, all four instruments at once: no timer and no reply was handled in the
bench's worker, so no timeout fired and nothing was written. The owner's notes on the setup: **the bench's tab was a
background tab** in its window, with the serial monitor's tab in front. A test on 2026-12-16 (R4: 10 minutes in
front, about 2 minutes each behind VS Code, minimised and as a background tab) gave none, as expected of something
that came once in about 5 hours. Suspects, none ruled out:

1. **Background-tab treatment:** Chrome and Edge throttle timers of hidden pages, Windows 11 runs background tabs'
   renderer processes in Efficiency mode (EcoQoS: low priority, low clock), and Edge has sleeping tabs. A dedicated
   worker's timers are not throttled as a page's are, but its thread is in the same process.
2. **Storage:** every log file is written through a synchronous OPFS handle in the worker, flushed every 100 ms
   (`lib/serial/logger/journal.ts`). A flush that Windows holds (an antivirus scan, a busy disk, the profile's
   folder synced) stops the worker, and so every instrument at once.
3. **The computer:** a CPU busy elsewhere, power saving (display off, battery), sleep, a clock step.
4. **The browser:** garbage collection of a large heap, a tab freeze or discard, a crash of the GPU or network
   process.

## Rules (owner, 2026-12-16)

- **Opt-in, never opt-out.** Off in every new tab and visit. Nothing is recorded, kept or written before the visitor
  turns it on in that tab, and it stops when they turn it off or close the tab; a reload of that tab keeps it on
  (owner, question 2), with the chip showing.
- **Never sent, never collected.** The log leaves the computer only when the visitor downloads or copies it and
  attaches it themselves. The debug log's code has no network access of any kind; `check:repo`'s bans and the
  connections policy ([../connections/policy.md](../connections/policy.md)) hold as for every tool.
- **Visible while on:** a chip in the tool's bar ("Debug log on · 2.3 MB") with Stop, the file listed with the
  run's files, and the categories it records named where it is turned on.
- **The visitor chooses what is in it:** categories ticked one by one, with a line each on what it holds; the heavy
  or personal ones off by default (the SCPI trace; anything that needs a browser permission).
- **Bounded:** a size cap (default 200 MB, the oldest part dropped first, said in the file and the chip); the log
  measures its own writes, so it cannot hide a stall it causes.
- **Readable by a person:** one text file per session in the events file's shape (time, source, kind, `key=value`
  details), with a summary at its head (what was on, the browser, the worst lags), so it can be read without a tool
  and pasted to an AI.
- It may be taken out of a tool later; the core stays small and has no effect while off.

## What it records (Instrument control)

| Category | What | Why (suspect) |
| --- | --- | --- |
| Lag | A 100 ms heartbeat in the worker and one in the page: every tick more than 50 ms late (when, how late), and a line a minute (count over 50, 250, 1000 ms, the worst) | Tells a hold-up of the worker from one of the page or of both, and its length to 100 ms, whatever the instruments do (all) |
| Page | Visibility, focus, `freeze`/`resume`, `pagehide`/`pageshow`, `document.wasDiscarded` at load, the wake lock taken, lost and taken again, the Web Lock held | Whether the tab was hidden, frozen or discarded when it happened (1, 4) |
| Clocks | `Date.now()` against `performance.now()` each minute and every jump over 50 ms | Sleep and resume, a clock set by Windows (3) |
| Storage | Every journal write, flush and manifest write over 20 ms (which file, bytes, ms), a line a minute (count, worst), the quota and whether storage is persistent each hour | A held flush (2) |
| Links | Per instrument a line a minute: replies, latency median, 95 % and worst, timeouts, bytes, the longest wait between two reads; every USB port added or removed (`navigator.serial` connect and disconnect) | A USB or driver stall on one port against all (3) |
| Computer | CPU pressure states where the browser has them (Compute Pressure, Chromium 125+), battery charging and level, the page's heap each minute (`performance.memory`, Chromium) | A busy or power-saving computer, a growing heap (3, 4) |
| Other tabs | Each minute, which of the site's Web Locks are held (names only: the serial monitor logging, another Instrument control tab) | What else of the site was running (1) |
| Environment | At start and on change: browser and version, Windows version, cores, memory class, screen, the page's commit, the tool's settings | Comparing machines and browsers |
| Errors | Uncaught errors and rejected promises in page and worker | Anything that broke |
| Idle (asks permission) | User idle and screen locked (Idle Detection; the browser asks at the click) | Whether the screen was locked (3) |
| SCPI trace (off by default) | Every line sent and received, with its time | Exact sequence around a fault; large |

## Shape

- `lib/debuglog/`: the shared core, framework-free: categories, a recorder that is a no-op until started, a memory
  ring, a file sink (OPFS, in batches every few seconds, its own writes timed), the summary, and the generic probes
  (lag, page, clocks, computer, other tabs, environment, errors). Unit tests on a fake clock.
- Instrument control adds its probes in the worker (storage: timing hooks in the journal's write and flush, behind
  a flag that costs nothing while off; links: from the sessions and drivers it already has) and a heartbeat there.
- The page: where it is turned on (Settings, a "Debug log" card, the categories and their lines), the chip in the run
  bar, the file in the Files view and in Download all, and Copy debug offering the summary.
- `docs/debug-log/howto.md` for visitors (what it holds, how to attach it to an issue); the issue template
  ([../../.github/ISSUE_TEMPLATE/feedback.md](../../.github/ISSUE_TEMPLATE/feedback.md)) mentions it.

## Keeping faults on long runs (owner, 2026-12-18)

The 200 MB cap deletes the oldest parts but the first, and counts plain bytes; with the SCPI trace (about 87 MB/h in
R4) the middle of a night is gone, a fault in it too, and the deletions themselves came before four of R4's five slow
writes. Two agents (Gemini 4 Neon and Opus 5.5) studied it; findings, options and the owner's answers in
[retention.md](retention.md). Decided:

- **Caps in stored bytes:** events 1 GB, trace 200 MB, captures 500 MB by default, each set in Settings and shown as
  hours or days at the current rate.
- **Events apart from the trace:** every category but the SCPI trace goes to the events file, kept whole all run long.
- **Capture windows:** the trace is held in a ring in memory; a trigger writes the 30 s before and the 30 s after to a
  capture of its own; Mark now writes the last 5 minutes. Default triggers: worker 250 ms or more late, held up; a link
  fault, timeout or receive error; a storage operation or the log's own write over 200 ms, a write that failed; a clock
  jump over 1 s; an error; a port added or removed; the page frozen or discarded, or late over 1 s while visible. Each
  can be turned off and its threshold changed. A budget keeps the first capture of each kind and source, drops the
  lowest severity first, and limits captures per kind and source an hour (the rest counted in the events).
- **Long faults as episodes:** opening in full (up to 10 min), a folded middle (a line a minute per kind and source, a
  10 s sample every 10 minutes for the first hour and then hourly, a new capture when the fault changes character),
  and the last 2 minutes in full when 60 s pass without a trigger.
- **Trace modes:** Off / Around faults only / Folded + around faults (default when ticked) / Every exchange. Format 2:
  one line per exchange, repeated replies folded.
- **Download:** one text file (a contents block, the events, the captures) and the trace as its own `.gz`.
- **Folder copy** of the debug files offered, as the other types; a quota guard; dropped spans said in the file, the
  chip and the Files view.

## Steps (one agent at a time, docs/agent-workflow.md)

| Step | Scope | Done when |
| --- | --- | --- |
| G0 | The owner's answers below | Answers recorded here |
| G1 | `lib/debuglog/` core and generic probes, unit tests | Off records nothing and writes nothing (tests); lag, clocks and the cap checked on a fake clock. **Done 2026-12-17** ([notes-G1.md](notes-G1.md), [modules.md](modules.md)) |
| G2 | Instrument control's probes (worker heartbeat, storage timing, links) and its file | A stalled fake flush and a held fake event loop are found to 100 ms; off costs nothing measurable in the bench's perf checks. **Done 2026-12-17** ([notes-G2.md](notes-G2.md); off is one null or boolean check per path, by its tests; the perf harness was not run, as asked) |
| G3 | The page: the card, the chip, the file, Copy debug; harness checks. **After the UI session's current C7 step is merged with `bench-ui`, and before C8 and C7e (owner, 2026-12-16: reordering waits; tell that session before touching `components/Bench` or `styles/`)** | Off at load (also after a reload with it on), nothing in OPFS before the click, the chip while on; full harness and `--serial` pass. **Done 2026-12-17** ([notes-G3.md](notes-G3.md), [howto.md](howto.md); on across a reload of the same tab as answered; with Reconnect after a reload; `check.mjs --g3` g1–g12 and `--c6` pass on the static export; the full harness and `--serial` are the coordinator's run) |
| G4 | Lab PC runs: overnight with the bench in a background tab (as R3), and overnight with it in a window of its own | Each hold-up in the log with its cause, or ruled out |
| G5 | Caps counted in stored bytes (BL560); `dropped` lines with the time span lost (each part's first and last time); a `summary-hour` checkpoint in the events | A compressed part frees its plain size from the cap on a fake clock; a crash leaves the last hour's summary. **Done 2026-12-18** ([notes-G5.md](notes-G5.md); the cap counts stored bytes through `PartsSink.packed`, each part records its number, plain and stored size and first and last line time; `dropped` lines say `from`, `to`, `total_from`; the view adds `stored` and `droppedSpan`; caps named `TRACE_CAP_BYTES`, `EVENTS_CAP_BYTES`, `CAPTURES_CAP_BYTES`) |
| G6 | Format 2: events and trace in their own files and sinks; one line per exchange; repeats folded | The split, the fold and its flush on change, slow reply, command change and timeout checked against a raw trace (nothing but repeats' own latencies lost). **Done 2026-12-18** (G6a: [notes-G6a.md](notes-G6a.md), `trace2.ts`; G6b: [notes-G6.md](notes-G6.md): two files per session, events `…txt` (cap 1 GB, every `dropped` line) and trace `…_trace.txt` (cap 200 MB, format 2), the taps' tuples on one `TraceBus`, trace modes in the engine (`debugStart`'s `trace`; Around faults only writes no trace until G7), the Files view lists both; `--g3` g13) |
| G7 | Capture windows: the ring of raw tuples, the trigger table, 30 s before and after, Mark now (5 min), budget with severity eviction and a rate limit per kind and source | Every trigger kind found on a fake clock with its window; a storm keeps the first capture of each kind and counts the rest; formatting a window holds no poll more than a few ms. **Done 2026-12-18** (G7a: [notes-G7a.md](notes-G7a.md), the engine `capture.ts`; G7b: [notes-G7.md](notes-G7.md): wired into the debug log while the SCPI trace is ticked in any mode but `off` (also `every`), every trigger kind reported by its probe's own line (`captureLog.ts` `observationOf`; the triggers' probes run even unticked), captures as files of their own in the session's folder, compressed when finished, counted with the events file and in the view, found after a crash, deleted with the session; `debugMark` (PROTOCOL 20); on the worker rig a 5-minute Mark now of 31 808 exchanges in 16 slices held no timer more than its slowest slice, 5.3 ms; `--g3` g14) |
| G8 | Episodes for long faults: opening, folded middle (events and samples), recapture on change, closing ring, end at Stop | A simulated week-long timeout stays within ~4 MB gz with its opening, samples, changes and recovery. **Done 2026-12-18** ([notes-G8.md](notes-G8.md); `episode.ts`, made by the capture engine: the opening through G7's windows, then `episode-begin`, a line a minute per kind and source, samples at 20–60 min and hourly, a capture on a new kind or source or a value doubling, the last 2 min and `episode-end` after 60 s quiet, `still_going` at Stop; one episode at a time, a second fault joins it; a week of one meter's timeouts with three others at 38/s: 1.49 MB gzip, 177 captures) **BL585 and BL586 done 2026-12-19** ([notes-G8b.md](notes-G8b.md)): a fault that ends inside a long episode has its own recovery capture; an episode a crash left open ends `cut=yes` at the next load; a week 1.60 MB gzip. |
| G9 | The page: the trace mode, the three caps shown as hours or days at the current rate, Advanced (triggers, thresholds, windows, episode timings), the chip ("· 12 captures"), the Files text, the download (contents block, events with captures, trace `.gz`), EN and NB, howto.md | Browser checks at 1280 and 390 px; a download read back equals what was written **Part a (engine) done 2026-12-19** ([notes-G9a.md](notes-G9a.md)): `DebugSettings` (lib/debuglog/settings.ts) sent with `debugStart` and changed while on (PROTOCOL 21), `DebugLogView.retention` (each store's rate and how long its cap holds, what was dropped, captures, the episode, the quota's caps), the events file's download as one text with a contents block and its captures (the trace `.gz` beside it), read back equal; the analysis scripts read it. **Part b (the page) done 2026-12-19, so G9 is done** ([notes-G9b.md](notes-G9b.md)): the card's trace mode, caps with how long each holds at the current rate, Advanced (triggers and thresholds, windows, episodes), kept in `BenchSettings.debug` and sent while on; the chip "Debug log on · 41 MB · 12 captures" with Mark now (its wait shown), the open episode and the guard's lower caps; Files rows "Debug log: events" / "Debug log: SCPI trace" with what they keep, the trace downloading as `.gz`; howto.md; `--g9` g9a–g9k at 1280 and 390 px with the download and the debug folder copy read back byte for byte |
| G10 | Debug logs copied to the folder (closed compressed parts), a quota guard (caps within a share of the free quota; trace first, then captures, never the events), an index file so a load does not touch every part | A full fake quota drops the trace and says so; the folder copy reads back byte for byte **Done 2026-12-19** ([notes-G10.md](notes-G10.md)): debug folder cell Not copied / Plain / Compressed (.gz), closed parts and captures copied to `<picked>/<session folder>/`, read back byte for byte; caps within a quarter of free quota + held, on a full disk the trace then captures, never the events (`quota` lines); `<session>_index.json` so a load opens no part (rebuilt when missing or stale). |
| G11 | Lab PC run over several days with the new log; R4's analysis scripts adapted to format 2 | Each fault of the run in a capture or episode, with its context. **Part a done 2026-12-18** ([notes-G11a.md](notes-G11a.md)): the analysis scripts read format 1 and 2 (`node split.mjs <events> <out>`, `node lat.mjs <events>`), checked on synthetic sessions written both ways and on R4's own files (byte-identical output); if G9's download puts the captures inside the events file, the reader must cut them out (done in G9a: `debugread.mjs` lists a download's events and captures as files of their own) **Part b 2026-12-19** ([notes-G11b.md](notes-G11b.md)): the owner's guide [G11-GUIDE.md](G11-GUIDE.md) (the version by merging `debug-log`; settings: the defaults with the SCPI trace and Idle, Folded + around faults, the default caps and Advanced, folder copy Compressed; Mark now; the download and `lat.mjs`/`split.mjs`; the bar read from the contents block and the `episode-*` lines; a freeze, a full disk, a crash). The run itself waits for the owner: the merge, then the lab PC. |

## Questions for the owner

Answered 2026-12-16: 1 merge `bench-ui` into `main` and push once G3 passes; 3 yes, its own tick; 4 offer it (off by
default); 5 shared from the start; 2 **on across a reload of the same tab** (a new tab or visit starts off; the chip
says so).

**Also in G3 (owner, 2026-12-16): reconnect after a reload.** The instruments connected in a tab before it reloads
(F5, the browser, a crash) connect again after it, the same tab only (`sessionStorage`), read only as every connect;
a setting "Reconnect after a reload" beside "Connect on load" in Settings, on by default, to turn off if it causes
problems. "Connect on load" (D66, every load, every granted instrument, off by default) is unchanged.


1. **How it reaches the lab PC.** The lab PC runs the live site, which is `main`; `bench-ui` (C1–C6 and these fixes)
   is not merged. Merge `bench-ui` into `main` once G3 passes (recommended), or something else?
2. **Off at every load**, also after a reload while it was on (recommended, the strict reading of "opt-in"), or may
   a tab that turned it on keep it on across a reload of that tab, with the chip saying so?
3. **Idle detection** needs the browser's permission prompt at the click: offer it as its own tick (recommended), or
   leave it out?
4. **The SCPI trace:** offer it, off by default (recommended), or leave it out?
5. **Shared from the start** (`lib/debuglog/`, Instrument control first, the serial monitor next; recommended), or
   Instrument control only for now?
