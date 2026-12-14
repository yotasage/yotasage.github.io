# M3, M5, M6 and M2 (b): the points left after notes-M2.md

Part of the [measurements](measurements.md) of the [Log hub plan](plan.md). The points [notes-M2.md](notes-M2.md) left:
Chrome's Memory Saver by itself (M3), the freeze case of M5 repeated and in Chrome, Firefox's discards and an urgent
discard with the notification permission (M6), and which Edge feature discarded background tabs on the busy PC (M2 b).

Same PC and versions as the quiet-PC rerun: Edge 159.0.4402.55, Chrome 158.0.8127.109, Firefox 162.0, headed,
throwaway profiles, Edge signed out (`--disable-sync --disable-features=msImplicitSignin`). The CPU load
(`Win32_Processor.LoadPercentage`) was 0–19 % before the runs (two checks printed nothing, noted where they belong); about 12.7 GB of 32 GB free. Kit:
`scripts/harness/log-hub/measure/m1/` (README); records in its `results/` under `m3b-*`, `m5b-*`, `m2b-*` (the M6 runs print a few lines each, quoted below).
**M** measured, **R** read from the browser's own pages.

## M3: Chrome's Memory Saver acting by itself

**The setting took (R).** `node settings.mjs chrome --local-state '{"performance_tuning":{"high_efficiency_mode":{"state":2,"aggressiveness":2,"time_before_discard_in_minutes":1}}}'`
reads it back: `chrome://local-state` holds `performance_tuning.high_efficiency_mode.state` 2 and `aggressiveness` 2
as "user_controlled", and `chrome://settings/performance` shows **Memory Saver on, "Maximum"** (the toggle bound to
`high_efficiency_mode.state`=2, the radio button "Maximum" checked). `time_before_discard_in_minutes` is stored but
the settings page offers no timer; `chrome://flags` has no Memory Saver or discard flag in Chrome 158, so nothing
shortens its wait from outside.

**20 minutes at Maximum (M, one run; the earlier 5-minute run of notes-M2.md agrees).** `long --browser chrome
--minutes 20 --notif 0 --memory-saver 2 --waiters 1` (six hubs: minimised, covered, background tab, with and without
lock; no permission): **nothing frozen, nothing discarded**, `tab_stats.discards_*` all 0; all 120,041 messages in
every hub, page and worker, latency p50 0.1–0.2 ms, at most 82 ms; hidden page timers once a minute from minute 5,
worker timers 1 s. Record `results/m3b-chrome-saver-max-20min.trimmed.json`.

So on this PC (12.7 GB free) Chrome's Memory Saver at its most aggressive leaves a hub alone for at least 20 minutes;
its discards come after a longer inactive time or under memory pressure, neither of which was reached. Whether a
Memory Saver discard queues or drops messages is then M6's discard case: a discard is a reload, the messages sent
while the tab is unloaded are not received by it (the source and a buffer must cover the gap, D10).

## M5: the freeze case, three runs in Edge and Chrome

**A frozen holder keeps the lock (M, 3 runs each).** `node freeze.mjs edge|chrome discards 90`: two background hub
tabs (lock and none) frozen by `[Freeze]` on the discards page, a source at 100 messages/s, a second page waiting for
the lock. In all six runs: both hubs got `freeze` 3.1 s after the click and `resume` only when shown (96–104 s);
**the waiting page was never granted the lock**, neither during the freeze nor after the resume; the frozen pages
received every message meanwhile (longest latency 38–52 ms) and their workers nothing until the resume, then all of
them (worker latency to 101 s). Every count was complete except one: in Chrome's third run the lock-free hub's worker
was 2 messages short of 10,312 when counted (its page had all; most likely counted while the last ones were still on
their way, as in notes-M2.md's 342; not chased). Record `results/m5b-freeze-edge-chrome-x3.txt`.

**A pending request counts as "holding Web Lock" (R, 6 runs).** The discards pages of both browsers list, for the
waiting page (which holds no lock, only an exclusive request queued behind the hub's), "holding Web Lock" among the
reasons in its row, as for the hub itself (the rows' reason lists, read as text: "visible,holding Web Lock"). So
Chromium's tab policy treats a page with a queued lock request like a holder.

**And Edge's sleeping tabs leave it alone (M, 3 runs; 4 with notes-M2.md's).** `long --browser edge --minutes 3
--notif 0 --states hidden --sleep 30 --waiters 1`: the hidden waiting tab (no permission, no worker, no channel) was
never frozen in 3 minutes, while the lock-free hub beside it froze at 28 s and resumed when shown (every message
delivered, 18,038–18,039 in each hub); the lock-holding hub was not frozen. Discard counters all 0. CPU 5, 19 and
(not read: the check printed nothing) before the runs. Records `results/m5b-edge-sleep30-waiter-<n>.trimmed.json`.
Chrome freezes nothing by itself (M2, M3 above), so its "does the request keep the page unfrozen" rests on the
discards page's reason list.

## M6: discards in Firefox, and an urgent discard with the permission

**Firefox can be made to unload, by its own tab unloader (M, 3 + 3 runs).** `about:unloads` lists the tabs it saw
when the page was opened (the kit opens it first, before the hub), and its button unloaded nothing again
("There are no unloadable tabs"). Calling the function behind it, `TabUnloader.unloadLeastRecentlyUsedTab(null)`
(module `moz-src:///browser/components/tabbrowser/TabUnloader.sys.mjs`; the same call Firefox's low-memory path
makes), from the privileged `about:unloads` page over WebDriver BiDi (`MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`) unloads the
hub's background tab: `node unload.mjs lru [notif] [nolock]`.

| Case | Runs | Result |
| --- | --- | --- |
| Hub holds the lock, no permission | 3 | TabUnloader's weight for the hub tab 0 (unloadable; the selected tabs 100,000), unloaded; **the waiting page granted the lock 6–7 ms later**; the hub's BiDi context disappears; shown again (selected in the browser window's own scope) it is a new load, which asks for the lock and waits behind the waiter |
| Hub holds the lock, notification permission granted (profile preference; `Notification.permission` "granted") | 3 | the same: weight 0, unloaded, lock granted to the waiter after 6 ms. **Firefox's unloader weighs neither the lock nor the permission** |
| Hub without lock | 1 | weight 0, unloaded |

Firefox 162 has no `document.wasDiscarded` (the reloaded hub reports none); a reloaded hub is seen only as a new load
(D10: a gap in the numbers). The kit also has `discard` / `force` (`gBrowser.discardBrowser` in the window's chrome
scope), not needed after the unloader worked. Firefox unloads by itself only under low memory
(`browser.tabs.unloadOnLowMemory`), which was not provoked.

**Urgent discard with the notification permission (M, 3 runs each).** `node discard.mjs edge|chrome urgent notif`:

| Browser | Result |
| --- | --- |
| Edge | **refused** in 3 of 3: the tab stays loaded, keeps its lock, the waiter is not granted in 15 s; the row says "Origin is in user blocklist" (as for the proactive discard), shown again `wasDiscarded` false, one load |
| Chrome | **discarded** in 3 of 3: "discarded (urgent)", the waiter granted 7–8 ms later, the reload has `wasDiscarded` true, although the row listed "Notification permission is granted" before the click |

So in Chrome the permission protects against proactive discards (Memory Saver) but not against an urgent
(memory-pressure) discard; in Edge it kept the tab in both. Whether Edge's own memory-pressure path honours the same
list as the discards page's link was not provoked (no filling of the owner's RAM).

## M2 (b): which Edge feature discarded on the busy PC

**Edge's settings in a throwaway profile (R, `node settings.mjs edge`).** Preferences: `edge.sleeping_tabs.enabled`
true, `threshold` 900, `auto_discard_enabled` true, `fade_tabs` true, `edge.perf_center.performance_detector` true;
Local State: efficiency mode off, Chromium's Memory Saver off (`high_efficiency_mode.state` 0, timer 120 min), tab
freezing on, and Edge's own counters `edge.tab_stabs.discard_without_unfreeze_never_unfrozen` /
`_previously_unfrozen` (and `closed_without_unfreeze_*`): Edge counts sleeping tabs it discards. The kit now reads
these with Chromium's `tab_stats.discards_*`. Edge's settings page and `edge://flags` did not open over CDP
(`Target.createTarget` refused), so no flag list.

**Sleeping tabs' auto discard, short timeout (M, 3 runs).** `long --browser edge --minutes 10 --notif 0 --states
hidden,minimized --sleep 30`: the two lock-free hubs (minimised, background tab) went to sleep (`freeze`) at about
28 s and **slept 9.6 minutes without being discarded**, resumed when shown, one load each; the lock holders were
neither frozen nor discarded; every hub had all messages (60,035–60,041), page and worker; every discard counter 0,
Edge's sleeping-tab counters too. CPU 2 %, not read, 7 % before the runs. Records
`results/m2b-edge-sleep30-10min-<n>.trimmed.json`. No setting for the auto discard's own delay was found among the
profile's preferences, so it could not be shortened further.

**What is left.** The busy-PC discards (58 s to 8 minutes, lock holders in background tabs, three runs of three) are
not explained by CPU load (notes-M2.md), nor by the sleeping tabs' auto discard within 10 minutes of sleep, and they hit
tabs that were **not** asleep (a lock holder is never frozen). That leaves Chromium's urgent discard under memory
pressure as the likely cause, in which the lock gives no protection (M6) and the permission does in Edge. Proving it
needs a PC with little free memory; filling the owner's RAM was not done. On such a PC the kit's `tabStats` would
show `urgent` above 0.

## For the coordinator to merge

**research-browser.md**: M3 "Chrome's Memory Saver at Maximum (confirmed) froze and discarded nothing in 20 min";
M5 "frozen holder keeps the lock, waiter never granted (3+3 runs); a pending request counts as holding a lock and kept
the tab awake under Edge's sleeping tabs (3 runs)"; M6 "Firefox's tab unloader ignores lock and permission; an urgent
discard with the permission: Edge refuses, Chrome discards". **plan.md** R6/D58: the permission is not a guarantee
in Chrome (urgent discards) nor in Firefox; the hub must expect to be reloaded (D10) in every browser.

