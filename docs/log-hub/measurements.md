# Log hub: the measurements of step 1 (M1–M21)

Part of the [Log hub plan](plan.md); the list was in [research-browser.md](research-browser.md) until 2026-12-13,
whose sections Q1–Q9 say what was expected and why. Each measured item names its notes file; the kits are in
`scripts/harness/log-hub/measure/` on the branch `log-hub`.

**State 2026-12-14:** measured M1, M4, M8, M10, M11, M12 (Safari left), M15, M17, M18, M21; M2, M3, M5, M6 measured, their points left
answered in [notes-M3.md](notes-M3.md) except what needs memory pressure (the cause of Edge's busy-PC discards, likely
an urgent discard; discards by Memory Saver after hours); M16 (Safari and a slow machine left); skipped M19 (owner,
2026-12-14); M20 not measurable here (Smart App Control is off on the owner's PC).

**Edge and the owner's account.** A new Edge profile signs in to the Windows user's Microsoft account by itself and
starts syncing (seen 2026-12-14, [notes-M10.md](notes-M10.md)). Every kit now starts Edge with `--disable-sync
--disable-features=msImplicitSignin`. The headed Edge runs of M1–M6 were made **before** that guard: their profiles
may have been signed in, so "Edge at its defaults" there may have carried synced settings. M2's Edge run was
repeated signed out on 2026-12-14 (see M2).

Rewritten 2026-12-13 (plan D77) after the three review rounds. Numbers are never reused. Dropped: **M7** (SharedWorker:
`BroadcastChannel` only, D38), **M9** (the `webrtc` directive) and **M13**, **M14** (peer mode, cut by D62). The reach
test at the lab (D60) answers part of M2 for the lab's own browser.

Edge started directly (research-platform.md's harness note), Chrome, Firefox; scratch pages only; record versions.

- **M1** One source posts 10 000 numbered messages (1 kB, 100 kB, 1 MB) to a hub in a worker and one on the page; then
  two sources: order breaks, losses, time.
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md); Edge 159, Chrome 158, Firefox 162, headed): 10,000 × 1 kB,
  2,000 × 100 kB, 200 × 1 MB from one source, and two sources at once: nothing lost, doubled or out of order within a
  source, in a worker and on the page alike; 10,000 × 1 kB arrive within 0.2 to 0.4 s. Between sources the order holds
  to a few milliseconds, the clocks' own uncertainty.
- **M2** Hub hidden, minimised, covered for 20 min, with and without the Web Lock and notification permission, sources at
  100 messages/s: loss, latency, `freeze`/`resume` events; main-thread against worker receipt; the worker's own timers
  in a hidden tab (Chromium's dedicated-worker throttling is an experiment).
  **Measured 2026-12-13 on a busy PC** ([notes-M2.md](notes-M2.md); twelve hubs per browser, 20 min): no loss,
  doubling or reordering in any hub that stayed loaded, in the three browsers; a hidden page's timers ran once a
  minute or worse in Edge and Chrome (gaps to 13 min), worker timers and message receipt did not stop. **Edge at its
  defaults froze the hubs without lock and without notification permission at 507 s and discarded background-tab
  hubs after 7 to 8 min, lock or not**; hubs with the permission, and lock holders in a window of their own, lived.
  Chrome and Firefox froze and discarded nothing. **Rerun 2026-12-14 with Edge signed out** (notes-M2.md, last
  section): the same picture, with the freeze at Edge's default 900 s and the lock-holding background tab discarded
  after 58 s; in three runs of three such a tab was discarded. **Quiet-PC rerun 2026-12-14** (notes-M2.md, "Quiet-PC
  rerun"; CPU 0–7 %): nothing lost in 36 hubs; a hidden hub's latency 0.1–0.4 ms p50 in Edge and Chrome, under 2 ms in
  Firefox, 55 ms at most; hidden page timers once a minute after 5 min (Edge, Chrome), worker timers 1 s; **Edge
  discarded nothing**, the lock-holding background tab lived 20 min, the hubs without lock and permission froze at
  900 s. At 100 % CPU made on purpose (Edge, 10 min) latency grew to 6 minutes with nothing lost and no discard: the
  busy-PC latencies were CPU starvation. With sleeping tabs at 30 s: a lock taken in the **worker** did not stop the
  freeze (3 runs of 3; on the page it does), pinning did not (4 of 4), Edge's "Always keep these sites active" list did
  (2 of 2; it is the `sleeping_tabs` content setting). **Point (b), 2026-12-14** ([notes-M3.md](notes-M3.md)): Edge's
  sleeping tabs at 30 s with their auto discard on (the default) let hubs sleep 9.6 minutes without a discard (3 runs,
  every discard counter 0, Edge's own sleeping-tab discard counters too), and the busy-PC discards hit lock holders,
  which never sleep: neither CPU load nor the auto discard explains them, which leaves Chromium's urgent discard under
  memory pressure as the likely cause. Left: proving that on a PC short of memory (the owner's RAM was not filled), and
  whether pinning or the keep-active list stop a discard.
- **M3** Edge sleeping at 900 s, lock released: messages to the frozen hub queued or dropped? Same in Chrome Memory Saver.
  **Measured 2026-12-13** ([notes-M2.md](notes-M2.md)): frozen by Edge's sleeping tabs (set to 30 s) and by
  `[Freeze]` on the discards pages of Edge and Chrome, the messages queue and reach the hub's worker at the resume,
  none lost; the frozen tab's page receives them meanwhile. The lock or the permission alone stopped the sleeping-tab
  freeze. **2026-12-14** ([notes-M3.md](notes-M3.md)): Chrome's Memory Saver confirmed on at "Maximum" (read back from
  Local State and `chrome://settings/performance`); in 20 minutes it froze and discarded nothing (six hubs, discard
  counters 0, every message delivered). Chrome 158 has no timer setting or flag to make it act sooner; its discard is a
  reload (M6). Left: a Memory Saver discard after hours or under memory pressure (not provoked).
- **M4** Hub busy 30 s while a source posts: how many messages and bytes queue before loss, and how the memory grows?
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md)): a receiving thread busy for 30 s loses nothing and keeps the
  order, with 3,000 messages queued (100/s) and with 1,050,000 (no limit at a million). The cost is memory: about 2 kB
  per queued small message in Chromium, 6.5 kB in Firefox, partly in the browser's main process; the source notices
  nothing. The worker keeps receiving while the page is busy.
- **M5** Pending exclusive `loghub-alive` request in a source: granted on close, renderer kill, discard, freeze? Does it keep
  the source unfrozen?
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md)) for close, renderer kill and navigation in the three browsers,
  and an urgent discard in Edge and Chrome: the pending request is granted within 2 to 25 ms. `ifAvailable` returned
  `null` while the hub lived. The freeze case ([notes-M2.md](notes-M2.md)): a frozen holder keeps the lock, the
  waiting request is not granted; a tab with a pending request was not frozen (Edge, one run). **Repeated 2026-12-14**
  ([notes-M3.md](notes-M3.md)): `[Freeze]` three times each in Edge and Chrome: the frozen holder kept the lock, the
  waiter was never granted, every message reached the hubs (the worker's at the resume); Edge's sleeping tabs at 30 s
  never froze the waiting tab (3 of 3) while its lock-free neighbour froze at 28 s; both browsers' discards pages list
  a page with only a pending request as "holding Web Lock". Chrome freezes nothing by itself, so its answer rests on
  that list.
- **M6** Force a discard (`chrome://discards`, `edge://discards`) with the lock held; `document.wasDiscarded`.
  **Measured 2026-12-13** ([notes-M1.md](notes-M1.md), [notes-M2.md](notes-M2.md)): urgent and proactive discards
  release the lock; the reload has `wasDiscarded` true in Edge and Chrome, and Firefox 162 has no such property. With
  the notification permission a proactive discard was refused in both; the lock did not refuse it. **2026-12-14**
  ([notes-M3.md](notes-M3.md)): Firefox's own tab unloader (`TabUnloader.unloadLeastRecentlyUsedTab`, called from the
  privileged `about:unloads` over BiDi; the page's button unloaded nothing) unloaded a background hub holding the lock,
  with and without the permission (3 runs each): neither counts in its weights, the waiter got the lock in 6–7 ms, the
  reload is only a new load. Urgent discard with the permission: **Edge refused** it (3 of 3, "Origin is in user
  blocklist"), **Chrome discarded** (3 of 3, lock released in 7–8 ms, `wasDiscarded` true). Left: discards by memory
  pressure itself (not provoked).
- **M8** Meta policy and workers. **Measured 2026-12-13** in headless Edge 159, Chrome 158 and Firefox 162 over
  `http://127.0.0.1` (reviews.md "Third round"; `scripts/harness/log-hub/csp/run.mjs`): the page and `blob:` workers are
  blocked, a worker from a URL is not; a meta policy added later narrows, and `blob:` workers started after it inherit
  it. **The rest measured 2026-12-13**, see [notes-M17.md](notes-M17.md) (also over `https://127.0.0.1`): a `blob:`
  worker started before the narrowing is not reached; a `data:` worker is refused by `worker-src 'self' blob:` and
  inherits the page's policy where it may start; a script before the meta runs unbound until the meta is read;
  `form-action`, `base-uri` and `img-src` are enforced; `'self'` matches `ws:`/`wss:` to the own host and port.
  Left: Safari.
- **M10** Fresh-profile notification prompt, denied then re-asked, hidden-tab title and icon updates (repaint, delay),
  Windows 11 Focus Assist on and off.
  **Measured 2026-12-14**, see [notes-M10.md](notes-M10.md): Chrome and Firefox prompt in a click (Chrome also without
  one); Edge never prompts (a quiet request that answers `default`); after a denial all three answer `denied` without
  a prompt; a hidden page's title reaches the tab strip in under 20 ms and the taskbar in about 0.2 s, its icon is
  fetched within 0.1 s (Chrome irregular on a busy PC); `show` fires from a hidden tab without a service worker.
  Left: a visible toast, Focus Assist on, Safari.
- **M11** `wss://` from the live site to `127.0.0.1`, `localhost`, a LAN IP, a name at a LAN IP, a tunnel name, a Tailscale
  name, in Chrome 147+ and Firefox 149+: prompt or failure; does the bench's fetch to the helper prompt?
  **Measured 2026-12-14**, see [notes-M11.md](notes-M11.md) (headed Chrome 158, Edge 159, Firefox 162; pages on
  example.com and the live site, same results, no policy bypassed): all three prompt at their defaults for `wss://`
  to loopback and to every local address, **also for names that resolve to one** (nip.io to the LAN address, the
  Tailscale MagicDNS name, `tailscale serve`: 100.64.0.0/10 counts as local network); a Cloudflare quick tunnel
  connects with no prompt, also with the permission denied. Loopback and local network are separate permissions. The
  bench's `fetch()` to `127.0.0.1` (http or https) prompts in all three. The TCP connection is made before the answer,
  nothing more. Left: Safari, Funnel and named tunnels (expected as the quick tunnel), how long an answer lasts.
- **M12** `ws://127.0.0.1` and `ws://localhost` from https in Chrome, Edge, Firefox, Safari (untested if no Apple device).
  **Measured 2026-12-14** (notes-M11.md): not mixed content in any of the three, but the loopback prompt as for
  `wss://`; connects once allowed. `ws://` to a name is refused as mixed content in all three; to a LAN or Tailscale IP
  literal Chrome and Edge prompt, Firefox refuses it even with the permission granted. Left: Safari (no Apple device).
- **M15** `persist()` and `estimate()` in a fresh Edge and Chrome profile with and without notification permission, and in
  guest and private windows.
  **Measured 2026-12-14** ([notes-M10.md](notes-M10.md)): Chromium's `persist()` is `false` in a fresh profile and
  `true` once notifications are allowed; Firefox prompts; `estimate()` shows usage + 10 GiB in Chromium whatever the
  disk; OPFS takes 50 MB everywhere but Firefox private windows (`SecurityError`); guest and private files are gone at
  close.
- **M16** The handshake of [protocol.md](protocol.md) (X25519, AES-256-GCM, SHA-256; P-256 is out, D59) in all three
  browsers against the shared vectors, the Python receiver on `cryptography` and on its pure fallback, later Rust;
  encryption throughput at 32 KiB messages on the page and in a worker, and the pure fallback's.
  **Partly measured 2026-12-13** (Fable 5.2, `scripts/harness/log-hub/protocol/wc.mjs`, over `http://127.0.0.1`): the
  handshake in Web Crypto reproduces the published Noise vector and the first token row in headless Edge 159, Chrome
  158 and Firefox 162; sealing 32 KiB messages ran at about 700 MB/s in Edge and Chrome and 85 MB/s in Firefox. A
  low-order point makes X25519 throw (`OperationError` in Chromium, `DataError` in Firefox).
  **Rest measured 2026-12-14** (Opus 5.5, [notes-M16.md](notes-M16.md)): one `vectors.json` made from `ref.mjs`
  (all §10.1 token rows and rejects, the published vector, two own transcripts with 3 sealed messages each way,
  handshake negatives, 14 low-order points, RFC 7748/4231 and GCM-spec primitives) passes byte for byte in Python 3.14
  with `cryptography` 51.0.1 and in pure Python (123/123 each), in Rust with x25519-dalek 3 and aes-gcm 0.11
  (123/123), and in Web Crypto in Edge, Chrome and Firefox (53/53). Low-order points are refused on every path
  (`cryptography` raises, pure Python and Rust see an all-zero result). 32 KiB seal/open: `cryptography` about 9.9
  GB/s, Rust 3.0 GB/s, a dedicated worker 1.4–1.5 GB/s in Edge and Chrome and 1.0 GB/s in Firefox, pure Python
  1.1 MB/s. Firefox on the page also runs at about 0.9 GB/s now (85 MB/s on 2026-12-13; cause unknown). Left: Safari,
  the pure path on a slow machine and on Python 3.11, the frozen §10 vector file. The Rust harness's build pulls in
  `unicode-ident` (Unicode-3.0, build time only, not in the binary): a licence for the owner to decide before the Rust
  receiver (D56).
- **M17** Client-side navigation: a `next/link` from a page with one meta policy to a page with another: which policies
  are in force afterwards (expected: the first page's stay and only add up); a full page load in and out; the hub's
  check that its own strict policy is in the document.
  **Measured 2026-12-13**, see [notes-M17.md](notes-M17.md): as expected in the three browsers; `next/head` replaces
  its meta element while the policy stays, and leaves other metas alone; the hub's check is an inline-script probe
  with the event's `originalPolicy`. Left: Safari, back/forward cache.
- **M18** Edge's spell check: with `spellcheck="false"` and `autocomplete="off"` on the token field and Microsoft Editor
  switched on, does typed text leave the machine? Read the browser's own network log.
  **Measured 2026-12-14** ([notes-M10.md](notes-M10.md)): at Edge's defaults nothing typed is sent; with Microsoft
  Editor (Edge) or enhanced spell check (Chrome) on, a plain input and a textarea are sent while typed, a field with
  `spellcheck="false"` is not.
- **M19** Clocks after sleep: two tabs' `timeOrigin + now()` against the wall clock before and after the PC sleeps and
  wakes; how far a source and the hub drift apart, and whether the hub's per-source offset recovers.
  **Skipped 2026-12-14** (owner's choice): left for later.
- **M20** Smart App Control with `cryptography`: on a PC that has it on, if one is at hand, does the Python receiver's
  `cryptography` load its unsigned `.pyd`, and how fast is the fallback there?
  **Not measurable on the owner's PC** (2026-12-14): Smart App Control is off there (`VerifiedAndReputablePolicyState`
  0). The fallback's speed on a fast PC is in M16.
- **M21** The build (plan D76, D80): which inline scripts each exported page has under Turbopack, with
  `_document.tsx`'s theme script moved to a file; how it emits workers, and whether a worker started from a `blob:`
  URL can load its chunks. Webpack is measured only if that fails.
  **Measured 2026-12-13**, see [notes-M21.md](notes-M21.md) (headless Edge 159, Chrome 158, Firefox 162 over
  `http://127.0.0.1`): one chunk-list script per page (70 distinct hashes), the theme script one constant hash, one
  shared classic entry file with the chunk list in the address's fragment; a `blob:` start works with a five-line
  wrapper in the three browsers. Left: Safari, an `https:` origin, the other 11 Turbopack workers, vendor workers
  beyond occt's start, the strict hash policy on a real page.
