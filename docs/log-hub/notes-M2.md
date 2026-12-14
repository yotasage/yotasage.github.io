# M2, M3, M5 (freeze) and M6: a hub hidden for 20 minutes, freezing, discards

Measured 2026-12-13 (part B) with `scripts/harness/log-hub/measure/m1` (records in its `results/`).
Edge 159.0.4402.55, Chrome 158.0.8127.109, Firefox 162.0, Windows 11, a desktop PC, 32 threads, 32 GB. Headed
windows, throwaway profiles at their defaults (Edge: sleeping tabs on, `edge.sleeping_tabs.threshold` 900 s, read at
`edge://prefs-internals`); notifications granted by CDP, in Firefox by a preference. **M** measured, **R** read on the
browser's own page; nothing was emulated. **Latencies are not the browsers' own:** the CPU was at 98-100 % on all cores the one time it was sampled (after the Firefox run), and no
quiet-PC run was made.

## M2: twelve hubs per browser, 20 minutes, a source at 100 messages/s (M)

`min` minimised window, `cov` window under the kit's own window (checked in the desktop's z-order), `tab` background
tab; `L` holds the lock, `N` notifications granted. Wrong = lost + doubled + out of order, page and worker.
p50: the page's latency in the 2nd / in its worst minute. Timer: longest period of a 1 s interval, page / worker.

| Edge | Wrong | p50 ms | Longest latency | Timer s | Fate |
| --- | --- | --- | --- | --- | --- |
| min L N | 0 | 0.3 / 5.7 | 3.8 s | 60 / 3.2 | alive |
| min - N | 0 | 0.2 / 42 | 5.5 s | 60 / 1.9 | alive |
| cov L N | 0 | 0.3 / 6.2 | 2.6 s | 60 / 2.9 | alive |
| cov - N | 0 | 0.2 / 42 | 5.5 s | 120 / 3.4 | alive |
| tab L N | 0 | 0.4 / 49 | 6.5 s | 60 / 3.3 | alive |
| tab - N | 0 | 0.4 / 45 | 7.2 s | 179 / 2.2 | alive |
| min L - | 0 | 0.0 / 45 | 4.6 s | 60 / 3.5 | alive |
| min - - | 0, to 507 s | 0.2 / 0.4 | 5.5 s | 60 / 2.7 | `freeze` at 507 s, gone |
| cov L - | 0 | 0.2 / 49 | 4.4 s | 157 / 3.3 | alive |
| cov - - | 0, to 507 s | 0.1 / 0.3 | 3.3 s | 60 / 3.3 | `freeze` at 507 s, gone |
| tab L - | 0, to 502 s | 0.1 / 0.3 | 6.4 s | 105 / 1.7 | gone after 502 s, no `freeze` |
| tab - - | 0, to 507 s | 0.3 / 0.6 | 2.5 s | 60 / 2.4 | `freeze` at 507 s, gone |

"Gone": no POST afterwards and no CDP page target at the end; that run's kit could not show such a tab again, so
**whether these four were discarded was not seen** (elsewhere a discarded Edge tab had no page target, a frozen one
had). Hence a **second Edge run** (fixed kit, 10.5 min, no notifications): both
`tab` hubs were discarded (lock: 408 s, no lock: 453 s; no `freeze`; shown again: new loads, `wasDiscarded` true);
the four `min` and `cov` hubs were alive with all 63,014 messages.

Chrome and Firefox: Wrong was 0 in all 24 hubs; all stayed loaded (no `freeze`, no discard), lock or not.

| Hub | Chrome p50 ms | Longest | Timer s | Firefox p50 s | Longest | Timer s |
| --- | --- | --- | --- | --- | --- | --- |
| min L N | 0.3 / 13 s | 30 s | 242 / 7.2 | 9.7 / 202 | 235 s | 37 / 25 |
| min - N | 0.4 / 11 s | 24 s | 181 / 11 | 5.3 / 143 | 168 s | 41 / 13 |
| cov L N | 0.3 / 11 s | 26 s | 187 / 16 | 9.7 / 240 | 267 s | 69 / 12 |
| cov - N | 0.3 / 11 s | 24 s | 62 / 9.7 | 4.9 / 131 | 157 s | 23 / 15 |
| tab L N | 0.4 / 13 s | 30 s | 248 / 6.1 | 5.3 / 143 | 168 s | 41 / 11 |
| tab - N | 0.4 / 12 s | 30 s | 256 / 6.0 | 5.3 / 185 | 267 s | 69 / 11 |
| min L - | 0.3 / 8.9 s | 22 s | 601 / 8.2 | 5.3 / 312 | 367 s | 56 / 12 |
| min - - | 0.3 / 4.1 s | 15 s | 88 / 5.4 | 5.3 / 262 | 299 s | 41 / 10 |
| cov L - | 0.3 / 3.4 s | 15 s | 623 / 8.2 | 5.3 / 262 | 287 s | 35 / 11 |
| cov - - | 0.4 / 8.2 s | 16 s | 321 / 3.6 | 4.9 / 120 | 135 s | 24 / 13 |
| tab L - | 0.5 / 8.2 s | 22 s | 797 / 9.2 | 5.3 / 262 | 299 s | 41 / 13 |
| tab - - | 0.4 / 12 s | 22 s | 576 / 9.4 | 5.3 / 262 | 287 s | 35 / 10 |

- **No hub that stayed loaded lost, doubled or reordered a message** (120,005 in Edge, 120,004 and 120,006 in Chrome).
  Firefox's sources did not answer their stop in 30 s and posted on: its hubs were read at 130,063 to 141,834
  messages with no gap in any; the sources' own counts are missing.
- **Latency did not rise at 1 or 5 minutes hidden**: Edge's p50 was under 0.6 ms in each of the first eight minutes,
  Chrome's 0.3-0.5 ms in the 2nd minute and 0.2-0.5 ms in the last two. In between it rose to seconds (Chrome) and
  minutes (Firefox, from the first minute). **The cause was not separated**: the sources' timers stalled too (to
  4.9 s in Chrome), Firefox's 1 s timers got half their ticks on page and worker, and the PC was busy.
- **Page timers:** Edge and Chrome ran a hidden page's 1 s interval once a minute from about 5 minutes on, with gaps
  to 3 minutes (Edge) and 13 minutes (Chrome); its POSTs stopped as long. Receipt on the page went on (Edge: 6,000
  messages in each such minute). **Worker timers** kept ticking.

## M3: freezing with the lock released

| Means | Hub without lock or permission | With lock | With permission |
| --- | --- | --- | --- |
| Edge sleeping tabs at 30 s (`edge.sleeping_tabs.threshold`; the browser's own decision), 4 min, M | `min`, `cov`, `tab`: `freeze` at 27-28 s, resumed by being shown 233-245 s later. The worker then got all 24,002 messages, in order, none doubled (about 21,000 had waited). The **page had received them while frozen** (longest latency 55 ms); its timers and POSTs stood still | not frozen (3 hubs) | not frozen (6 hubs) |
| `[Freeze]` on `edge://discards`, `chrome://discards` (forced by hand), 125 s, M | frozen, resumed by being shown; all 14,116 (Edge) and 14,759 (Chrome) delivered, the worker's after the resume | frozen all the same; all delivered | not tried |
| Chrome, Memory Saver with a 1-minute timer written to `Local State`, 5 min | nothing frozen or discarded; whether Chrome took the setting was not checked | same | same |

Edge at its defaults: see M2. Chrome's `[Freeze]` was run three times: the first run's
output was lost (my mistake), the second counted 342 short in one worker 3 s after the resume, while it still worked
through its queue (the script now waits), the third had all. A first Edge sleeping run
with a wrong preference key froze nothing.

## M5: the freeze case (M)

| Question | Result |
| --- | --- |
| The lock holder is frozen while a page waits for the lock | Edge's sleeping tabs froze no lock holder. Forced with `[Freeze]` (Edge once, Chrome twice): not granted in 125 s of freeze nor in the seconds after the resume; the frozen hub keeps its lock |
| Does the pending request keep the asking page from freezing? | Edge, sleeping tabs at 30 s: the waiting tab (hidden, no permission) was not frozen in 4 min; the hub without a lock beside it froze at 28 s. One run; the waiter also has no worker or channel, so the request is the likely reason, not a proven one. Chrome: not measured |
| The hub is discarded | granted at once (Edge 8-10 ms; in the second Edge run at 410 s, when Edge discarded the hub) |

## M6: discards with the lock held (M)

| Case | Edge | Chrome |
| --- | --- | --- |
| `[Urgent Discard]` | lock released (8-10 ms); the reload has `wasDiscarded` true | part A: the same |
| `[Proactive Discard]`, notifications default | discarded, lock released (10 ms), `wasDiscarded` true | discarded, `wasDiscarded` true; lock released after 7 s (why so late was not looked into) |
| `[Proactive Discard]`, notifications granted | refused: stays loaded, keeps the lock; "Origin is in user blocklist" | refused; "Notification permission is granted" |

Each case once or twice. Both pages list "holding Web Lock" and "has notification permission" among their reasons
against freezing the tab (R). The link discarded although "recently visible" was listed: it skips some checks.

## Surprises

- **Edge discarded background-tab hubs within minutes at its defaults, lock or not** (after 6.8
  to 8.4 min). The six hubs with the permission lived 20 minutes (one run), the lock holders in windows of their own
  through both runs. Which Edge feature did it was not found.
- **A frozen tab's page still receives `BroadcastChannel` messages; its worker receives nothing until the resume**,
  then everything. With the engine in the worker, a frozen hub would log nothing meanwhile.
- Edge keeps only a `tab` CDP target of a discarded tab; Firefox 162 has no `document.wasDiscarded`.

## Not measured

- Firefox `about:unloads`: its button unloaded nothing ("no unloadable tabs") in three tries (`unload.mjs`).
- Latency on a quiet PC; Chrome freezing or discarding by itself; an urgent discard with the
  permission; pinned tabs and the "keep these sites active" lists; the lock taken in the worker.

## For the coordinator to merge

**research-browser.md.** M2: "Measured: no loss, doubling or reordering in any hub that stayed loaded,
20 min, three browsers; hidden page timers once a minute or worse in Edge and Chrome, worker timers and message
receipt not; latencies taken on a busy PC only." M3: "Frozen (Edge sleeping tabs; `[Freeze]` in Edge and
Chrome): messages queue and reach the worker at the resume, none lost; the page receives meanwhile." M5: "A frozen
holder keeps the lock; a tab with a pending request was not frozen (Edge, one run)." M6: "Discards release the lock;
`wasDiscarded` is true in Edge and Chrome, absent in Firefox; the permission refused a proactive discard, the lock
not." Q1's and Q4's Unsure (frozen tab; message events are not timer tasks): as above. Q3's "separate
window": in Edge a lock holder in its own window outlived the background tabs (two runs).

**plan.md.** R6: measured for Edge's sleeping tabs (lock and permission each stopped the freeze, 4 min); for Chrome
only read. Add: **the lock did not stop Edge from discarding a background tab within minutes;
the permission did** (one run). D38: the lock shows liveness and stops freezing; it does not keep the hub loaded.
D46: unchanged. D58 and the guide, as far as two Edge runs carry: the hub in a window of its own
(minimised or covered), not a background tab, and notifications allowed; pinning and the "keep active" lists are
unmeasured. D10: the buffer must cover a reloaded hub (`wasDiscarded`; Firefox: a gap in the numbers).

## Rerun with Edge signed out (coordinator, 2026-12-14)

The runs above were made before the kit kept Edge from signing in to the Windows user's account (notes-M10.md), so
their profiles may have carried synced settings. One more 20-minute Edge run with the guard
(`node run.mjs long --browser edge --minutes 20`; record `results/long3-edge-signedout.trimmed.json`; the PC still
busy), all **M**:

- Notifications granted: all 6 hubs alive, 120,102 of 120,102 messages, no `freeze`.
- No permission, lock held: the minimised and the covered hub alive with all 120,196; the **background tab was
  discarded 58 s into the run** (its POSTs stop there; shown again at the end it was a new load, `wasDiscarded` true).
- No permission, no lock: all three hubs got `freeze` at 897–898 s (sleeping tabs' 900 s) and resumed when shown,
  332–347 s later; page and worker then had all 120,196, none doubled or out of order.

So signed out, the freeze comes at the default 900 s, not at 507 s as in the first run, and in three runs of three a
lock-holding background tab without the permission was discarded (502 s, 408 s, 58 s) while its neighbour without the
lock was frozen or discarded later. Why Edge discards the lock holder, and so early, was not looked into.

## Quiet-PC rerun (2026-12-14)

The points the runs above left: latency on a quiet PC, which Edge feature discards, pinned tabs, Edge's keep-active
list, the lock taken in the worker. Same PC and versions (Edge 159.0.4402.55, Chrome 158.0.8127.109, Firefox 162.0),
Edge signed out (the kit's guard). The CPU load (`Win32_Processor.LoadPercentage`) was 0–7 % before every run except
the one kept busy on purpose. All **M**; records `results/long4-*` and `results/long5-edge-*` (trimmed). The kit gained
`--prefs`, `--local-state`, `--pin 1`, the discard counters by reason and `burn.mjs` (README).

### Latency and timers, 20 minutes at the defaults, twelve hubs per browser

Wrong (lost, doubled, out of order) was 0 in all 36 hubs, page and worker (Edge 120,040 + 120,074, Chrome 120,042 +
120,076, Firefox 120,041 + 120,078). The sources' longest timer gap was 14–23 ms (busy PC: to 4.9 s).

| Browser | p50 ms, every minute | Longest latency | Page 1 s timer | Worker timer | Fate |
| --- | --- | --- | --- | --- | --- |
| Edge | 0.1–0.3 | 47–55 ms | once a minute from minute 5, exactly 60 s | 1.0 s | three hubs `freeze` at 898 s, the rest alive |
| Chrome | 0.1–0.4 | 13–19 ms | once a minute from minute 5, exactly 60 s | 1.0 s | all alive, nothing frozen |
| Firefox | 0–2 (1 ms steps) | 2–6 ms | 1.0–2.0 s, never throttled | 1.0 s | all alive, nothing frozen |

- Busy PC for comparison: Edge's worst minute 42–49 ms p50 and 2.5–7.2 s longest; Chrome seconds (to 13 s p50, 30 s
  longest); Firefox minutes. **On a quiet PC a hidden hub's latency is that of a visible one**; Edge's 47–55 ms peaks
  came in the same minutes in every hub at once, worker too (the browser, not the hiding).
- The page timer's gaps of 3 to 13 minutes were the busy PC's; quiet, Edge and Chrome throttle a hidden page to
  exactly one tick a minute after 5 minutes (intensive throttling), in every state, lock and permission or not.
- **Edge, quiet: no discard.** The three hubs with neither lock nor permission (minimised, covered, background tab)
  got `freeze` at 898 s (sleeping tabs, 900 s) and resumed when shown 323–335 s later with all messages; the
  **lock-holding background tab without the permission lived 20 minutes** (on the busy PC it was discarded in three
  runs of three).

### The busy PC made on purpose (Edge, 10 minutes)

`node burn.mjs 11` (32 threads, normal priority, load 100 %), then `long --notif 0 --states hidden` (two background
tabs, lock and none, no permission). Nothing lost, doubled or out of order (60,397 of 60,397, page and worker); no
`freeze`, **no discard** (one load each, `wasDiscarded` false). Latency grew all the time: page p50 per minute 3.2 s
in the first minute, 36–101 s in the fourth, 240–371 s in the tenth, longest 392 s; worker p50 1.2 s to 340 s; the
worker's 1 s timer to 46 s. The source (a visible window) kept its 100/s (longest gap 21 ms). So **the busy-PC
latencies are background renderers starved of CPU**, and the messages wait in the browser until they are read; the
discards of the first runs are **not** caused by CPU load alone (the discard counters were not read in this run: the
page `edge://local-state` did not answer under the load; no hub reloaded).

### Which Edge feature discards (not found)

Nothing discarded on the quiet PC nor at 100 % CPU, so there was nothing to switch off in turn. A throwaway
profile's defaults (read on `edge://prefs-internals` and `edge://local-state`): sleeping tabs on, 900 s,
`edge.sleeping_tabs.auto_discard_enabled` true, `edge.perf_center.performance_detector` true, efficiency mode and
energy saver off, memory saver (`performance_tuning.high_efficiency_mode.enabled`) false, tab freezing on. Left as
suspects: Chromium's urgent discard under memory pressure (the busy PC's memory was not recorded; filling the owner's
RAM was not tried) and the sleeping tabs' auto discard. The kit now reads `tab_stats.discards_<reason>` from
Local State at the end of every Chromium run (`tabStats` in the record: urgent, proactive, external, frozen,
suggested, expired), so the next discard names its mechanism; all were 0 in the runs below.

### Pinned tabs, the keep-active list, the lock in the worker (Edge, sleeping tabs at 30 s)

`--sleep 30`, 2–3 minutes, no permission. The control: a hub with neither lock nor protection gets `freeze` at 28–29 s.

| Case | Runs | Result |
| --- | --- | --- |
| Lock taken in the worker (`--lock-in worker`; minimised, covered, background tab) | 3 | lock granted (50–220 ms after the request in run 1), and **all three froze at 28 s** with their lock-free neighbours, in each run; resumed when shown, every message delivered. M3's lock on the page stopped the freeze: **only a lock held by the page counts** |
| Pinned background tab (`--pin 1`), no lock | 4 | **frozen at 29 s** each time (pinned as the extension saw it in runs 3–4; in runs 1–2 its check failed, a probe showed it pins) |
| Pinned background tab with the lock (page) | 1 | not frozen; as unpinned |
| "Always keep these sites active" with `http://127.0.0.1:8800` (minimised, covered, background tab), no lock | 2 | **never frozen** (5 hubs; all 12,036–12,040 messages, longest latency 8 ms) |
| Chromium's memory-saver list (`performance_tuning.tab_discarding.exceptions`) only | 1 | both hubs frozen at 29 s |

Edge's settings page (System and performance, Performance) has one list, "Always keep these sites active: Sites on
this list are excluded from settings under discarded tabs, energy saver, and any other performance optimizations".
It is the content setting `sleeping_tabs` (`profile.content_settings.exceptions.sleeping_tabs`, setting 2): the page
lists a site written there and does not list one written to the memory-saver list. Whether the list or pinning also
stops a discard could not be seen, since nothing discarded.

### For the coordinator to merge

**research-browser.md**, M2: "Quiet PC: hidden hubs' latency under 0.5 ms p50 and 55 ms at most in the three
browsers; hidden page timers once a minute after 5 minutes (Edge, Chrome), worker timers 1 s; the busy-PC seconds to
minutes were CPU starvation (repeated at 100 % CPU, nothing lost)." **plan.md**, R6/D38/D58: the `loghub-alive` lock
must be held by the page, not the worker; Edge's "Always keep these sites active" list stops sleeping tabs for the
site (a step for the guide, D58); pinning does not.
