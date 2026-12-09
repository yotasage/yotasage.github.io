# Serial monitor: performance budgets

Targets set in P0 from the other studio tools' budgets and what a serial monitor must survive; S0 checks each is
measurable and changes a number only with a reason written here. Measured on the owner's workstation in Edge, median
of 5 runs, by `npm run perf` in `scripts/harness/serial/` (S6) with the Fire hose and Lab board devices through the
fake Web Serial.

| ID | Budget | Why |
|---|---|---|
| B-RATE | 1 MB/s of text (about 15 000 lines/s) for 10 min: no byte lost (sequence numbers), the page's frames ≤ 20 ms at p95, the worker's backlog under 1 s | A Pico 2's USB serial and fast UARTs reach this |
| B-RATE-LOG | B-RATE with 4 loggers (raw, text, CSV with 3 captures, filtered JSON lines): the same limits, every logger's journal complete | R3: several loggers on one fast port |
| B-LATENCY | A line appears on screen ≤ 1 frame (≤ 20 ms) after its chunk is read, at 1 line/s and at B-RATE | It must feel live |
| B-TIME | Timestamp resolution and spread against the true send time of the fake device: ≤ 1 ms resolution, ≤ 2 ms p99 added by the page (the USB and browser path is measured separately in S0 and stated) | Q2: about 1 ms is good enough |
| B-SCROLL | Scrolling and dragging through 1 M lines: frames ≤ 16 ms at p95 | The store's default limit |
| B-FIND | Find or filter over 1 M lines: the first match shown ≤ 100 ms, all ≤ 1 s, with progress after 150 ms; text keeps arriving meanwhile | Every wait shown |
| B-TYPE | Typing in the send bar or a regex field at B-RATE: input to paint ≤ 16 ms | The view must never take the keyboard's time |
| B-PREVIEW | The logger editor's preview over the last 200 lines updates ≤ 50 ms after a keystroke | Live regex feedback |
| B-MEM | 1 M lines of 80 characters held: page and worker together ≤ 400 MB above the empty page; a 24 h run at 1 line/s grows by ≤ 50 MB | Multi-day logs |
| B-JOURNAL | A journal flush per batch ≤ 2 ms at B-RATE; a killed tab loses at most the last batch (≤ 100 ms of data) | D7 |
| B-COPY | The disk copy every 10 s costs ≤ 50 ms of worker time on a 100 MB log (decides D7's method in S0) | D7 |
| B-SOAK | 2 h at B-RATE ÷ 10 (100 kB/s) and 12 h at 1 line/s (the lab board): memory flat after the store's limit, no growth in frame time, every log complete | D11 |
| B-JS | First-load JavaScript of the page (gzip) ≤ 120 kB; the logger editor, Inspector sections and examples load on first use | As the INL & DNL analyser's budget |
| B-START | Page interactive ≤ 1.5 s on the workstation; an example streams ≤ 300 ms after its card is clicked | The first minute |
