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
