# Log hub: measurement kit M1 (M1, M4, M5; M2, M3 and M6 with `long`)

Nothing here is Log hub code. Scratch pages and a driver for the plan's step-1 measurements on `BroadcastChannel`, a
hub in a dedicated worker, and the Web Lock `loghub-alive` (docs/log-hub/research-browser.md, "Measurements for step
1"). Results of the first run: [docs/log-hub/notes-M1.md](../../../../../docs/log-hub/notes-M1.md).

Node built-ins only (Node 22 or later: the global `WebSocket`). Nothing to install, no site build. The kit's server
listens on `127.0.0.1:8800`, the browsers' control ports are `127.0.0.1:8802` and `8803`.

**Real windows appear on the screen**: headed Edge, Chrome or Firefox with throwaway profiles under the system temp
folder (`m1-<browser>-*`), never headless and never Playwright, since both keep pages visible or unthrottled. Edge and
Chrome are driven over the raw browser-level CDP socket, Firefox over WebDriver BiDi. When a run ends, also on a
failure or Ctrl+C, every window is closed and every profile folder removed; the driver stops only processes it started
(its own process ids, and processes whose command line names its profile folder). If the driver itself is killed, the
windows stay: close them by hand and delete `%TEMP%\m1-*`.

## Commands

```
node run.mjs versions
node run.mjs m1   --browser edge|chrome|firefox [--n1 10000 --n2 2000 --n3 200]
node run.mjs m4   --browser ... [--recv page,worker] [--modes paced,full1k,full100] [--busy 30000] [--full1k 100000] [--full100 300000]
node run.mjs m5   --browser ... [--cases close,kill,navigate]
node run.mjs long --browser ... [--minutes 20] [--rate 100] [--size 200] [--states hidden,minimized,covered] [--locks 1,0] [--notif 1,0] [--recv both] [--lock-in page|worker]
```

Common options: `--out file.json` (the full record; default a file in the system temp folder, its path is printed),
`--pos x,y` (top left corner of the windows, default `20,20`). Each command prints one table at the end.

- **m1**: one source at full speed to a hub that receives in a worker and a hub that receives on the page: 10,000
  messages of 1 kB, `n2` of 100 kB, `n3` of 1 MB; then two sources at once (full speed, and 1000 messages/s each).
  Columns: `missing`, `dup`, `late` (a number that arrived after a higher one of the same source), `time_ms` (from
  the source's first post to the hub's last receipt), `cross` (messages stamped earlier than one already received
  from the other source) with the largest such difference, and the memory of all the browser's processes (private
  bytes, sampled twice a second).
- **m4**: the receiving thread (page, then worker) in a synchronous loop of `--busy` ms while the source posts at
  100 messages/s, then `full1k` messages of 1 kB and `full100` of 100 B at full speed. `queued` counts the messages
  stamped inside the loop's time. **`--full100 1050000` (the run past a million queued messages) takes about 2.5 GB of memory for half a minute in Edge and Chrome and 8 GB in Firefox.**
- **m5**: a second page leaves an exclusive request for `loghub-alive` pending while the hub holds it; the hub's
  tab is closed, its renderer process is ended (found as the one process of this browser that used the CPU while the
  page looped for 2 s, checked against CDP's process list) or it navigates to another page of the same origin.
  `delay_ms` runs from just before the command to the grant.
- **long**: for part B. One browser per `--notif` value (permission granted by CDP `Browser.grantPermissions`, in
  Firefox by the profile's `permissions.default.desktop-notification`); in each, one source and a hub per state and
  lock value: `minimized` (a window of its own, minimised), `covered` (a window of its own under the source's
  window), `hidden` (a background tab of the source's window). Every hub's `document.visibilityState` is checked
  (column `hidden`), then the driver lets go of the hubs (an attached DevTools session is one of Chromium's reasons
  not to discard a tab) and only reads what they POST. At the end the sources stop, every hub is shown again and
  asked for its record. Each hub holding a lock uses a name of its own (`loghub-alive-<hub id>`), since one origin
  has only one `loghub-alive`. `--lock-in worker` takes the lock in the hub's worker instead of its page.

`long` prints, per hub, whether the page reported `hidden` and what the browser says about its window
(`minimized ...`), and repeats a minimise request that did not take. A 20-minute run needs about 25 minutes with
its start and end: run it in the background or with a time limit above that, never under a shorter `timeout`
(a killed driver leaves windows and profile folders behind).

`node discard.mjs edge|chrome [urgent|proactive]` is a recipe for M6: a hidden hub tab holding its lock is discarded
through `edge://discards` / `chrome://discards`, driven over CDP (the link `[Urgent Discard]` in the hub's row, inside
shadow roots), with a second page waiting for the lock. Chrome needs `internal_only_uis_enabled` in the profile's
`Local State` (`launch({ localState })` writes it), or the page only says that internal debugging pages are disabled.

## Pages (`pages/`)

- `source.html?id=&chan=`: `__src.start({ label, rate, size, count, startAt, from })`, `stop()`, `stats()`. A timer
  in a dedicated worker posts `{ t: 'd', src, seq, ts, pad }` with `ts = performance.timeOrigin + performance.now()`;
  `rate: 0` is full speed. It holds the lock `loghub-source-<id>` and records its own timer gaps (`gapMax`, `over50`,
  `over1000`, per minute), so a stalled source is told from a hub that lost messages. `auto=1&rate=&size=&count=`
  starts it without a driver.
- `hub.html?id=&chan=&recv=page|worker|both&lock=0|page|worker&lockName=`: per source and receiver the count,
  missing, duplicates, order breaks, latency (p50, p99, max: over all and per minute), the longest pause between
  two messages; the real period of a 1 s interval on the page and in the worker; every `visibilitychange`, `freeze`,
  `resume`, `pagehide`, `pageshow`; `document.wasDiscarded` and `Notification.permission` (never asked for). The page
  and the worker each POST their snapshot to `/report` every 5 s; the server keeps the longest silence of each.
  `__hub.full()` gives both records, `__hub.busy(ms, 'page'|'worker')` starts a synchronous loop.
- `waiter.html?id=&lockName=`: asks for the lock with `ifAvailable`, then leaves an exclusive request pending.
- `node server.mjs` alone serves the pages for plainly opened windows; `GET /reports` shows what was POSTed.

## Known limits

- Latency compares clocks of two processes: differences under about 2 ms (Firefox: 1 ms steps) mean nothing.
- Windows created through CDP are shown without being activated where the browser allows; a window can still take
  the focus. A window under one of the owner's own windows counts as hidden (occlusion), which is why `vis` is recorded.
- The covered state relies on the source's window lying over the covered hubs: do not move those windows during a run.
