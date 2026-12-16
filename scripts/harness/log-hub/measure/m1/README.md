# Log hub: measurement kit M1 (M1, M4, M5; M2, M3 and M6 with `long`)

Nothing here is Log hub code. Scratch pages and a driver for the plan's step-1 measurements on `BroadcastChannel`, a
hub in a dedicated worker, and the Web Lock `loghub-alive` (docs/log-hub/research-browser.md, "Measurements for step
1"). Results: [docs/log-hub/notes-M1.md](../../../../../docs/log-hub/notes-M1.md) (M1, M4, M5's quick cases) and
[notes-M2.md](../../../../../docs/log-hub/notes-M2.md) (the 20-minute runs M2, freezing M3, M5's freeze case, discards
M6) and [notes-M3.md](../../../../../docs/log-hub/notes-M3.md) (the points those left); the records of those runs are in `results/`.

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
                  [--sleep 30] [--memory-saver 2] [--flags "--a --b"] [--waiters 1] [--prefs '{json}'] [--local-state '{json}'] [--pin 1]
node summary.mjs <record of long> [trimmed.json]
node freeze.mjs  edge|chrome [cdp|discards|look] [seconds]
node discard.mjs edge|chrome [urgent|proactive] [notif] [nolock]
node unload.mjs [button|lru|discard|force] [nolock] [notif] [wait10]
node settings.mjs edge|chrome [--local-state '{json}'] [--prefs '{json}'] [--flags "--a --b"] [--grep "re"]
node burn.mjs <minutes> [threads]
```

One run at a time: every script uses the same server port and control ports, and a second browser window changes
what is covered.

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
  lock value: `minimized` (a window of its own, minimised; by Win32 when the browser ignores the request), `covered`
  (a window of its own that the driver puts directly below the source's larger window in the desktop's z-order and
  checks there: `cover: own window above, around it`), `hidden` (a background tab of the source's window). Every
  hub's `document.visibilityState` is checked (column `hidden`), then the driver lets go of the hubs (an attached
  DevTools session is one of Chromium's reasons not to discard a tab) and only reads what they POST. At the end the
  sources stop, then every hub is really shown again and asked for its record: its tab activated, the page brought
  to the front, its window restored and lifted above the other windows of the desktop without the focus (Win32
  through PowerShell, `winz` in `browsers.mjs`). A hub whose page target is gone (Edge keeps only the `tab` target of
  a discarded tab) is loaded again by activating that tab. Column `resumed` says for a hub that got a `freeze` event
  whether it resumed `by being shown`, `on its own, before the end` or `NOT resumed`; `end` says whether it was
  visible and answered (else its last POST is used). Each hub holding a lock uses a name of its own
  (`loghub-alive-<hub id>`), since one origin has only one `loghub-alive`. `--lock-in worker` takes the lock in the
  hub's worker instead of its page. Settings of the throwaway profile: `--sleep 30` (Edge: sleeping tabs after 30 s,
  `edge.sleeping_tabs.threshold` in the profile's Preferences), `--memory-saver 2` (Chrome: Memory Saver in the
  profile's Local State), `--flags` (more command-line switches), `--prefs '{json}'` and `--local-state '{json}'` (merged
  into the profile's Preferences and Local State before the first start: Edge's feature switches such as
  `{"edge":{"sleeping_tabs":{"enabled":false}}}`, or its "Always keep these sites active" list, which is the content
  setting `{"profile":{"content_settings":{"exceptions":{"sleeping_tabs":{"http://127.0.0.1:8800,*":{"setting":2}}}}}}`;
  `edge://settings/system/managePerformance` lists the site from it), `--pin 1` (the hidden hubs' tabs are pinned by
  the kit's own unpacked extension `pinext/`, loaded with `--load-extension`; it pins every tab whose URL has `pin=1`,
  and the driver prints the pinned tabs as the extension sees them). Chromium profiles get `internal_only_uis_enabled`
  in Local State, and at the end each Chromium browser's discard counters by reason are read from
  `edge://local-state` / `chrome://local-state` (`tab_stats.discards_urgent`, `_proactive`, `_external`, `_frozen`,
  `_suggested`, `_expired`) into the record's `tabStats`, so a discard says which mechanism made it; Edge's own counts of
  discarded or closed sleeping tabs (`edge.tab_stabs.*_without_unfreeze_*`) are added as `edge_*`. `--waiters 1` adds, per browser, a hidden tab with
  a pending request for the lock of the hidden hub that holds one (M5's freeze case); its row says whether it was
  granted the lock or frozen.
- **summary.mjs** prints a `long` record per hub and minute (latency p50, p99, max; messages; the longest period of the
  page's and the worker's 1 s timer; lifecycle events; POST silences) and writes a trimmed record.
- **freeze.mjs**: two hidden hub tabs (with and without the lock), a source at 100 messages/s and a page waiting for
  the lock; the hubs are frozen by CDP `Page.setWebLifecycleState` (`cdp`: an emulation) or by a `[Freeze]` link of
  the discards page where it has one (`discards`; `look` prints what the rows offer), shown again and counted.
- **unload.mjs**: M6 in Firefox, a hidden hub tab (holding its lock unless `nolock`; `notif` grants the permission by the
  profile) unloaded while a second page waits for the lock. Firefox is started on `about:unloads` with
  `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` (BiDi may not navigate to it nor script it otherwise), and TabUnloader's own list of
  tabs with their weights is printed before and after. `button`: the page's button, which unloads nothing here (the page
  lists the tabs it saw when it opened, before the hub). `lru`: `TabUnloader.unloadLeastRecentlyUsedTab(null)` called
  in that page, the function behind the button and Firefox's low-memory path: it unloads the hub (notes-M3.md).
  `discard` / `force`: `gBrowser.discardBrowser(tab[, true])` in the browser window's chrome scope. A tab unloaded so
  loses its BiDi context; it is shown again by selecting it in the chrome scope.
- **settings.mjs**: reads back what a throwaway Chromium profile took of the kit's settings: matching keys of
  `local-state` and `prefs-internals`, the toggles and radio buttons of the performance settings page (Chrome:
  `chrome://settings/performance`; Edge's settings page does not open over CDP), and matching `chrome://flags` entries.
  With `--memory-saver 2`'s values it shows Memory Saver on at "Maximum" (notes-M3.md).

`long` prints, per hub, whether the page reported `hidden` and what the browser says about its window
(`minimized ...`), and repeats a minimise request that did not take. A 20-minute run needs about 25 minutes with
its start and end: run it in the background or with a time limit above that, never under a shorter `timeout`
(a killed driver leaves windows and profile folders behind).

`node discard.mjs edge|chrome [urgent|proactive] [notif] [nolock]` is a recipe for M6: a hidden hub tab holding its
lock is discarded through `edge://discards` / `chrome://discards`, driven over CDP (the link `[Urgent Discard]` or
`[Proactive Discard]` in the hub's row, inside shadow roots), with a second page waiting for the lock; `notif` grants
the notification permission first, `nolock` leaves the lock out. Afterwards the tab is shown again (in Edge through
its `tab` target, the only one a discarded tab keeps) and `document.wasDiscarded` is read. Chrome needs `internal_only_uis_enabled` in the profile's
`Local State` (`launch({ localState })` writes it), or the page only says that internal debugging pages are disabled.

## Records (`results/`)

Of notes-M2.md: `long-edge.json`, `long-chrome.json`, `long-firefox.json` (the 20-minute runs, whole records without
indentation; `node summary.mjs results/long-edge.json` prints one per hub and minute), and trimmed records of the
short runs: `long2-edge-nonotif-10min` (Edge at its defaults again, no notifications), `m3-edge-sleep30` (`--sleep 30
--waiters 1`), `m3-chrome-memory-saver` (`--memory-saver 2 --waiters 1`); the output of `freeze.mjs ... discards` for
Edge and Chrome as text. Of the quiet-PC rerun (notes-M2.md, 2026-12-14): `long4-<browser>-quiet.trimmed.json` (20
minutes at the defaults, CPU at 0-7 %), `long5-edge-*.trimmed.json` (the short Edge runs: lock in the worker, the keep
list, pinned tabs, the CPU kept at 100 %). Of notes-M3.md: `m3b-chrome-saver-max-20min` (Memory Saver at Maximum,
20 minutes), `m5b-freeze-edge-chrome-x3.txt` (`freeze.mjs ... discards 90`, three runs each),
`m5b-edge-sleep30-waiter-<n>` (the waiter under sleeping tabs at 30 s), `m2b-edge-sleep30-10min-<n>` (sleeping tabs
at 30 s for 10 minutes, watching for their auto discard).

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
  and the worker each POST their snapshot to `/report` every 5 s, the page also at `freeze` (keepalive) and at
  `resume`, so a frozen page that never answers again has still said that it froze; the server keeps the silences.
  `__hub.full()` gives both records, `__hub.busy(ms, 'page'|'worker')` starts a synchronous loop.
- `waiter.html?id=&lockName=&post=`: asks for the lock with `ifAvailable`, then leaves an exclusive request pending;
  records `freeze` and `resume` and, with `post`, POSTs its state every `post` ms.
- `node server.mjs` alone serves the pages for plainly opened windows; `GET /reports` shows what was POSTed.

## Known limits

- Latency compares clocks of two processes: differences under about 2 ms (Firefox: 1 ms steps) mean nothing.
- Windows created through CDP are shown without being activated where the browser allows; a window can still take
  the focus. A window under one of the owner's own windows counts as hidden (occlusion), which is why `vis` is recorded.
- The covered state relies on the source's window lying over the covered hubs: do not move those windows during a
  run. The source's window itself may end up under other windows (its page then says `hidden`; its worker's timer
  keeps posting, and its own timer gaps are in the record).
- The first latencies of notes-M2.md were taken on a PC whose cores were busy; the quiet-PC rerun of 2026-12-14 has
  the latencies of an idle PC, and one Edge run with every core kept busy on purpose (`node burn.mjs <minutes>
  [threads]`, worker threads at normal priority, started beside `run.mjs`; the PC is slow meanwhile).
- `--memory-saver 2` writes Chrome's Memory Saver state and a 1-minute timer to `Local State`: Chrome takes the state
  (on, "Maximum", read back by `settings.mjs`) but has no timer setting any more; nothing was frozen or discarded in
  20 minutes. `--sleep` is checked: Edge froze hubs at 27 s.
- `freeze.mjs` prints the row of the waiting page too (its reasons: a pending lock request shows as "holding Web Lock").
