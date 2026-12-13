# M1, M4 and the quick cases of M5: BroadcastChannel loss and order, a busy hub, the lock when the hub goes away

Measured 2026-12-13 with `scripts/harness/log-hub/measure/m1/` (part A; part B runs M2, M3, M6 and
M5's freeze case with the same kit). Headed windows with throwaway profiles, started directly:
**Edge 159.0.4402.55, Chrome 158.0.8127.109** (raw CDP), **Firefox 162.0** (WebDriver BiDi), scratch pages
on `http://127.0.0.1:8800`. The PC was in use and loaded: **times are rough**; counts (lost, doubled, out of
order), lock grants and lifecycle events are the facts. All **measured** unless marked; each case ran
once per browser (M5's `close` twice); nothing contradicted Q1 or Q3 of research-browser.md.

## M1: loss, order, time

One source (posting from its worker, full speed) to two hubs at once: one receiving in a dedicated worker, one on
the page. The two receivers gave the same figures every time, so one row per case.

| Case | Lost / doubled / out of order | Edge: posted in, all received after | Chrome | Firefox |
| --- | --- | --- | --- | --- |
| 10,000 × 1 kB | 0 / 0 / 0 in all three | 38 ms, 160 ms | 70 ms, 265 ms | 57 ms, 345 ms |
| 2,000 × 100 kB | 0 / 0 / 0 | 149 ms, 481 ms | 209 ms, 634 ms | 242 ms, 757 ms |
| 200 × 1 MB | 0 / 0 / 0 | 150 ms, 394 ms | 177 ms, 480 ms | 178 ms, 620 ms |
| two sources, 10,000 × 1 kB each, full speed | 0 / 0 / 0 within each | 475 ms | 830 ms | 1.05 s |
| two sources, 5,000 × 1 kB each at 1000/s | 0 / 0 / 0 within each | on time (p99 under 1 ms) | under 1.2 ms | under 8 ms |

- Memory of all the browser's processes (private bytes twice a second, so short peaks can be missed): about +100 MB
  for 10,000 × 1 kB, +110 to +160 MB for 2,000 × 100 kB, +10 to +100 MB for 200 × 1 MB.
- **Between two sources** the receipt order follows the send stamps only to within 2 ms (Edge), 5 ms (Chrome, Firefox)
  at full speed and 0.3 to 2 ms at 1000/s: the size of the clock difference between two processes, so no real
  reordering between sources was shown, and none is ruled out below a few milliseconds.

## M4: the hub's receiving thread busy for 30 s

A synchronous 30 s loop on the receiving thread (page, then worker) while the source posts.
**Nothing was lost, doubled or reordered in any run**; `postMessage` never threw in the source.

| Source during the loop | Queued | Edge | Chrome | Firefox |
| --- | --- | --- | --- | --- |
| 100/s × 1 kB | 3,000 messages, 2.9 MB | handled 28 to 37 ms after the loop; memory +10 to +40 MB | 18 to 30 ms; no growth seen | 8 to 10 ms; +15 to +100 MB |
| full speed, 100,000 × 1 kB | 95 MB | 0.8 to 1.0 s; +335 to +415 MB (receiving renderer +325 to +365) | 0.7 to 1.0 s; +245 to +375 MB | 0.3 s; +365 to +390 MB |
| full speed, 300,000 × 100 B (worker) | 29 MB | 1.8 s; +370 MB | 1.4 s; +390 MB | 0.7 s; **+1.8 GB** |
| full speed, 1,050,000 × 100 B (page) | 100 MB | 8.4 s; **+2.2 GB** (peaks: receiving renderer 1.6 GB, browser process 1.6 GB) | 24 s; **+2.0 GB** | 3.1 s; **+7.0 GB** (browser process 4.9, hub 3.4, source 1.8) |

- **No limit at a million messages**: 1,050,000 queued messages all arrived in order in the three browsers (Edge also
  1,200,000 in a first try). The "1 million" remark quoted in Q1 does not hold for these versions.
- **The cost is memory, per message more than per byte**: a queued 1 kB message costs about 3.5 to 4 kB, a queued
  100 B message about 2 kB over all processes in Edge and Chrome and about 6.5 kB in Firefox. At 100 messages/s a
  30 s stall costs a few megabytes; a source that posts each line as its own message at full speed to a stalled hub
  costs gigabytes within seconds, part of it in the browser's main process.
- The other thread keeps running: while the page looped, the worker's 1 s timer kept its period (1.8 s at worst),
  and the other way round. A hub whose engine receives in the worker is not held up by a busy page.
- What the source sees: nothing. Its timer gaps stayed under 20 ms and its longest `postMessage` under 1 ms in Edge
  and Firefox. Chrome's source stalled once in three of six runs (0.1 s, 0.3 s, 1.1 s), most likely machine load (the
  looping renderer got 16 to 20 s of CPU in 30 s). A source cannot tell a busy hub from a healthy one without its answer.
- `performance.memory` showed none of it (1 to 11 MB); the figures are the processes' private bytes, once a second.

## M5, quick cases: a pending exclusive request for `loghub-alive`

The hub holds the lock; a second page asks with `ifAvailable` (got `null`: "the hub is alive"), then leaves an
exclusive request pending (`locks.query()`: 1 held, 1 pending).

| The hub... | Edge | Chrome | Firefox |
| --- | --- | --- | --- |
| tab is closed | granted, 16 ms (first run 146) | granted, 21 ms (23) | granted, 25 ms (35) |
| renderer process is ended (by its process id) | granted, 2 ms | granted, 2 ms | granted, 2 ms |
| navigates to another page of the origin | granted, 12 ms | granted, 8 ms | granted, 7 ms |
| hidden tab is discarded (`[Urgent Discard]`, `discard.mjs`, once) | granted, 13 ms | granted, 9 ms | not tried |

Times run from just before the command to the grant. After the navigation, `history.back()` loaded the hub anew
in all three (no `pageshow` with `persisted`), and its new lock request waited behind the second page's. The process
ended was the one CDP lists as `renderer` (Firefox: a `tab` process), found by its CPU use while the hub looped 2 s.
In Chrome the discarded hub, shown again, was a new load with `document.wasDiscarded === true`.

## Surprises

- Firefox needs about three times Chromium's memory per queued small message (7 GB for a million).
- A new Chrome profile says "Internal debugging pages are currently disabled" at `chrome://discards`; Edge does not.
- An urgent discard is not stopped by the held lock (as Q3 read) and releases it at once.

## Not measured

- M5's freeze case, M2, M3, M6 as such: part B. A proactive discard; a discard in Firefox (`about:unloads`).
- Posting from the source's page instead of its worker (`from: 'page'` in the kit); binary payloads; a quiet machine.

## For part B

- In `scripts/harness/log-hub/measure/m1`, in the background with output to a file:
  `node run.mjs long --browser edge --minutes 20 --out <file.json>` (then `chrome`, `firefox`; one at a time).
  It starts two browsers (notifications granted / default), each with one source at 100 messages/s of 200 B and
  six hubs: minimised, covered, hidden tab × lock held / not. It needs about 25 minutes;
  never under a shorter `timeout` (a killed driver leaves windows and `%TEMP%\m1-*` behind; one Firefox run ended
  so here, its folders were removed by hand). Options (`--lock-in worker`, `--states`, `--notif`): README.md.
- **Smoke test, 72 s, all three browsers: works.** 12 of 12 hubs reported `hidden` in Chrome and Firefox (BiDi's
  window state, bounds and the notification preference all worked), 11 of 12 in Edge: one stayed on screen, its
  minimise ignored, so the driver now asks up to three times and prints each window's state. Every hub received all
  7,201 to 7,203 messages, none doubled or late, on the page and in the worker; no `freeze`; POSTs every 5 s.
- Weak spots: (1) Windows opened through CDP with `background: true` lie under those already there, so "covered" is
  true for the page (`hidden`), but the cover may be one of the owner's windows, not the source's. (2) At the end the driver activates each hub, and minimises and restores it when that does not
  show it; in Firefox no hub became `visible` (its windows stayed under the owner's) and in one Chrome run half did
  not. A hidden page still answers, a **frozen** Chromium page will not: its row then says "no answer" and uses its
  last POST (CDP `Page.setWebLifecycleState` could resume it). (3) The end takes 3 to
  15 s per hub. (4) The driver lets go of the hubs' CDP sessions during the run (an attached DevTools session blocks
  discards) and reads only their POSTs. (5) In a 12 s Chrome run the two hubs without the lock had one latency peak
  of 3 s, the others 0.4 s: watch it.
- Discards: `node discard.mjs chrome` shows the whole path (README.md). `edge://discards` is clicked the same way,
  but afterwards Edge lists no CDP page target with the hub's URL, also after the tab in front is closed: unsolved.

## For the coordinator to merge

**research-browser.md, M1:** "**Measured 2026-12-13** (notes-M1.md; Edge 159, Chrome 158, Firefox 162, headed):
10,000 × 1 kB, 2,000 × 100 kB, 200 × 1 MB from one source, and two sources at once: nothing lost, doubled or out of
order within a source, in a worker and on the page alike; 10,000 × 1 kB arrive within 0.2 to 0.4 s. Between sources
the order holds to a few milliseconds, the clocks' own uncertainty."

**M4:** "**Measured 2026-12-13**: a receiving thread busy for 30 s loses nothing and keeps the order, with 3,000
messages queued (100/s) and with 1,050,000 (no limit at a million). The cost is memory: about 2 kB per queued small
message in Chromium, 6.5 kB in Firefox, partly in the browser's main process; the source notices nothing. The worker keeps receiving while the page is busy."

**M5:** "**Measured 2026-12-13** for close, renderer kill and navigation in the three browsers, and an urgent discard
in Edge and Chrome: the pending request is granted within 2 to 25 ms. `ifAvailable` returned `null` while the hub
lived. Freeze: part B." Q1's "Release on crash is not specified: **Unsure** (M5)" becomes "released within
milliseconds when the renderer is killed (**Measured**)", and its "limit of 1 million messages:
**Unsure** (M4)" becomes "not found (**Measured**)".

**plan.md:** D10 and D38 stand; no decision changes. To consider under D10 (a suggestion, not measured as a design):
a source batches its lines into one message per tick and pauses posting when the hub's heartbeat is overdue, since a
stalled hub's queue grows in the browser's memory, not in the source's buffer, and nothing tells the source.
