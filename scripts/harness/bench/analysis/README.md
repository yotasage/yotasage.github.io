# Instrument control: analyses of the owner's real runs

Scripts written for R4 (docs/bench/notes-R4.md), each reading the owner's files where they are, by exact path; nothing
of them is copied into the repo. Node 22 for `.mjs`; Python 3.11 with numpy (and matplotlib for the figure) for `.py`,
run with `python -I` from any folder.

| Script | Call | What it gives |
| --- | --- | --- |
| `split.mjs` | `node split.mjs <debug log> <out folder>` | Every line of a debug log but the SCPI trace into `<out>/rest.txt`; where the time jumps (a part the cap dropped). |
| `lat.mjs` | `node lat.mjs <debug log> [ms] [--json]` | Each instrument's replies at `ms` (60) or slower, and the intervals between them (a period of the instrument, or the host's hold-ups at the same instant on all). |
| `temps.py` | `python -I temps.py <run folder> [name=file…]` | T6 (the DUT board's sensor) against the two PT100 meters: minute means, hourly table, noise, fits. |
| `dut.py` | `python -I dut.py <run folder> <out folder> [name=file…]` | The DAC sawtooth (64 codes of 1 s) on A and B: steps, codes, per-cycle offset, LSB, INL, A + B, full scale; hourly table and fits against the socket, the room and T6; the figure `dut-vs-temp.png`. |
| `windows.py` | `python -I windows.py <run folder> <out folder> [name=file…] [date=… cold=… warm=… event=…]` | `dut.py`'s parameters in a cold and a warm stretch (and the 10:40–11:20 event), each change with its standard error, per °C. |

The Python scripts read the meters' and the board's data files, not the debug log. Their files default to R4's; for
another run name them: `A=… B=… socket=… room=… T6=…` (file names inside the run folder), and for `windows.py`
`date=2026-12-17 cold=02:00-05:30 warm=08:30-10:30 event=10:40-11:20`.

## The debug log's two formats

`split.mjs` and `lat.mjs` read both, told apart by each file's first line (`debugread.mjs`):

- **Format 1** (R4, before step G6b): one file, `# Instrument control debug log, format 1`, the SCPI trace as `send`,
  `reply` and `timeout` lines among the events. Give that file, as before.
- **Format 2** (from G6b): a session is two files, the events (`InstrumentControl_debug_<date>_<time>.txt`, header
  `format 2, events`) and the trace (`…_trace.txt`, or `.txt.gz` as downloaded, `format 2, trace`). Give the events
  file; its trace is found beside it by that exact name (or give it too). Capture files (G7, header `debug capture,
  format 2` or `format 2, capture`) are added after it:
  `node lat.mjs <events> [<trace>] [<capture>…] [ms]`, `node split.mjs <events> [<trace>] [<capture>…] <out folder>`.

**The download** (from G9a): the events file's Download is one text, `# … format 2, download`, with a contents block
(the session, its files and their parts and spans, what the caps dropped, each capture with its reasons), then the
events file and each capture between `# ----- begin …` and `# ----- end …` lines; the trace comes as its own
`<name>_trace.txt.gz`. Give the download as an events file (`node lat.mjs <download>`, `node split.mjs <download> <out>`):
the reader cuts the events and the captures out of it and finds the trace beside it by that exact name.

On format 2, `split.mjs` writes the events file whole to `rest.txt` with the trace's timeouts put in by time, prints
the trace's lines by kind, its exchanges (replies, of them folded, timeouts, writes, and the count format 1 would have
had as send and reply lines), the trace's jumps, the events' `dropped` lines (which file, which span) and each
capture's begin and end. `lat.mjs` counts each `same n=…` line as n replies; their own latency and time are not in the
file (only the fold's `max_ms`, and the last repeat's time), so a threshold under the trace's `slow_ms` (60) lists
only the replies written in full and says how many folds reach it. The trace writes every reply of 60 ms or more in
full, so at 60 ms and over the list is the same as format 1's. Each capture is reported on its own: every exchange of
its window, with its own latency.

## Checks

`node check.mjs` (about 10 s) makes a synthetic session (`fixture.mjs`: four meters at about 38 polls a second for 8
minutes, folds, slow replies, host stalls, timeouts, writes, a trace part dropped by the cap, a capture) as format 1
and as format 2 (the trace by lib/debuglog/trace2.ts's own writer, compiled with the repo's tsc; also gzipped), and
checks that both scripts give the same numbers from both, that `debugread.mjs` reads like the lib's `expand`, and that
every reply of the source comes back; and (G9a) that the worker's own download of that session (lib/bench/worker/
debugdownload.ts's `eventsDownload`) reads back as its events file and capture, giving both scripts' same output.
