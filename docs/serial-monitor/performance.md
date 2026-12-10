# Serial monitor: performance budgets

Targets set in P0 from the other studio tools' budgets and what a serial monitor must survive; S0 checked each is
measurable and changed a number only with a reason written here ("Changes in S0" below). Measured on the owner's
workstation in Edge, median of 5 runs, by `npm run perf` in `scripts/harness/serial/` (S6) with the Fire hose and
Lab board devices through the fake Web Serial.

| ID | Budget | Why |
|---|---|---|
| B-RATE | 1 MB/s of text (about 15 000 lines/s) for 10 min: no byte lost (sequence numbers), the page's frames ≤ 20 ms at p95, the worker's backlog under 1 s. **Also with the CPU slowed 4×** (CDP `Emulation.setCPUThrottlingRate`): no byte lost, the worker's backlog under 1 s, frames ≤ 33 ms at p95 (the view may paint every second frame, D14) | A Pico 2's USB serial and fast UARTs reach this; the 4× run stands for a slow PC |
| B-RATE-LOG | B-RATE with 4 loggers (raw, text, CSV with 3 captures, filtered JSON lines): the same limits, every logger's journal complete | R3: several loggers on one fast port |
| B-LATENCY | A line appears on screen ≤ 1 frame (≤ 20 ms) after its chunk is read, at 1 line/s and at B-RATE | It must feel live |
| B-TIME | Timestamp resolution and spread against the true send time of the fake device, **while the tab is shown**: ≤ 1 ms resolution, ≤ 2 ms p99 added by the page. Hidden, stamps may be late by seconds (stated on the page, D8), never lines lost | Q2: about 1 ms is good enough |
| B-SCROLL | Scrolling and dragging through 1 M lines: frames ≤ 16 ms at p95 (17 ms counts as the 60 Hz vsync interval when no frame is missed) | The store's default limit |
| B-FIND | Find or filter over 1 M lines: the first match shown ≤ 100 ms, all ≤ 1 s, with progress after 150 ms; text keeps arriving meanwhile | Every wait shown |
| B-TYPE | Typing in the send bar or a regex field at B-RATE: input to paint ≤ 16 ms | The view must never take the keyboard's time (read as one frame, p95 ≤ 20 ms, D335) |
| B-PREVIEW | The logger editor's preview over the last 200 lines updates ≤ 50 ms after a keystroke | Live regex feedback |
| B-MEM | 1 M lines of 80 characters held: page and worker together ≤ 400 MB above the empty page; a 24 h run at 1 line/s grows by ≤ 50 MB | Multi-day logs |
| B-JOURNAL | Each batch written to the journal at once and flushed at most every 100 ms; a flush ≤ 2 ms at B-RATE; a killed tab loses at most the last batch (≤ 100 ms of data), a power loss at most 100 ms more | D7 |
| B-COPY | The disk copy every 10 s takes **≤ 150 ms of wall time per copy at any log size** (it runs in the browser process; the worker only awaits it and keeps reading), and writes no more to disk than the data plus one join; the join at stop or rotation is a wait with progress (≤ 2 s per 100 MB) | D7 |
| B-SOAK | 2 h at B-RATE ÷ 10 (100 kB/s) and 12 h at 1 line/s (the lab board): memory flat after the store's limit, no growth in frame time, every log complete | D11 (S6b: 2 h each; the 12 h is BL604) |
| B-JS | First-load JavaScript of the page (gzip) ≤ 120 kB; the logger editor, Inspector sections and examples load on first use | As the INL & DNL analyser's budget (116.2 kB after S6e, D330, D332) |
| B-START | Page interactive ≤ 1.5 s on the workstation; an example streams ≤ 300 ms after its card is clicked | The first minute |

## Changes in S0 (2026-12-09)

- **B-COPY** was "≤ 50 ms of worker time on a 100 MB log". The copy runs in the browser process, not the worker, and
  on a real folder every `close()` costs about 60 ms however small the file: the chosen part-file method measured
  65 ms median, 74 ms longest per 1 MB part on E: (research-storage-view §1.2); a 10 MB part (10 s at 1 MB/s) is
  estimated at about 95 ms. The join measured 0.74 s per 100 MB.
- **B-RATE** gained the 4× slow-down run: DOM rows at 4× measured 13.1 ms median and 18.1 ms p95 of main thread per
  frame, with 4 frames over 25 ms in 8 s (research-storage-view §2.2).
- **B-TIME** is for a shown tab: hidden, the worker was not scheduled for up to 3.7 s (research-platform §5).
- **B-JOURNAL** flushes at most every 100 ms instead of per batch: a killed renderer kept every written line without
  a flush; `flush()` guards only against an OS crash (research-storage-view §1.1).
- Measured headroom (no change): a worker reads, splits and stamps 1 MB/s with about 20× margin
  (research-platform §4); journal flush p95 0.6 ms at 15 000 lines/s.


**Measured in S6b (2026-12-10, `npm run perf`):** 13 of 15 PASS; B-LATENCY at B-RATE p95 18.5–21.4 ms (BL602) and B-TYPE p95 16.8–27.5 ms (BL605) a hair over; B-COPY 58–73 ms quiet; B-JS 116.2 kB; B-MEM 117 MB for 1 M lines; the soak and the background hour PASS. The full table is in [notes-S6b.md](notes-S6b.md) §2.