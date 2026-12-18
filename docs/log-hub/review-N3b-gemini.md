# Review of N3b (`5e28a267`, browser feed)

Reviewed `5e28a267` vs `protocol.md`, `review-o11-opus.md` §3.2, `notes-N3b.md`, `notes-P5.md`, `README.md`, `review-N3a-gemini.md`. Ran `ui.mjs` (Edge 159, Firefox 162, 12/12 PASS, 6.4 min, profiles removed); reproduced V8 `Math.max(...arr)` overflow at 130k.

## Findings

### Must-fix

1. **CSP `connect-src` breaks scheme-less `to`/`to2` on HTTPS** (`rx.mjs:514-527,535-545`; `feed-run.mjs:16-23`).
   `https://reachtest.yotasage.com/feed?...&to2=<funnel>.ts.net` (`notes-N3b.md:74-76`) hits `rx.mjs` via HTTP; `connectSources()` prepends `http://` -> `ws://`/`http://` (80), while `feed-run.mjs:19` dials `wss://`/`https://` (443), blocked in Edge/Firefox (`notes-P5.md:28-31,44`; `ui.mjs` tests `http://` only). Form-typed `to`/`to2` absent from query is also blocked. *Fix:* Infer `tls` from loopback `x-forwarded-proto==='https'` or non-loopback `Host`; warn on `securitypolicyviolation`.

2. **`Math.max(...arr)` crashes `report()` at ~35 h; `since()` corrupts hour 56** (`link-core.mjs:263-266,716-717`; `feed-run.mjs:25-30,120-130`).
   At ~1 ACK/s, `ackIntervals`/`latencies` hit V8's ~125k-arg limit (`RangeError` at 130k) around hour 35: `finished(report())` (L617) throws -> `link.done`/`onDone` never run, lock held, `bSave` disabled, report lost. At 200k (~55.5 h), `cap()` splices 100k -> `per.ack>arr.length` -> `since()` returns `arr.slice(0)` (28 h in hour 56, risking `spread()` overflow). *Fix:* Sorted `s[s.length-1]` (sort once) or loop; monotonic counts or per-period arrays.

3. **Plaintext token pinned in `createLink(o)`; `?token=` leaks into Save** (`link-core.mjs:255-268,426`; `feed-run.mjs:109-110`; `feed.js:18-22,101,270`).
   `feed-run.mjs:110` nulls `cfg.token`, but L109 passed `{...,token:cfg.token}` as `o`, held by closures 24-72 h; L426 nulls `L.token` without clearing `o.token` or zeroing `canonical` (`protocol.md` §7). `/feed?token=SECRET` + Start saves `location.href` in `S.cfg.base` (`bSave`). `replaceState` leaves `#token=` in `PerformanceNavigationTiming.name` & History DBs. *Fix:* `o.token=null` (L268), `canonical.fill(0)` on `COMMITTED`/`end()`, `cfg.base=location.origin`, strip `?token=`/block Start, mark `#token=` throwaway-only.

4. **`ui.mjs` preflight check blind on cross-origin runs** (`ui.mjs:58-59,111-120,168,234`; `rx.mjs:561-565,631-639`).
   Only `ws/worker` and `post/page` are cross-origin (`localhost->127.0.0.1`), both kill/restart `rx` at `killAt`. `rx.mjs:564` replies `Access-Control-Max-Age: 600` without a JSON event or `summaryLine()` count; a `t=0` preflight caches past `killAt` (99 s) & `RUN_S` (180 s), `rx #1` dies, L234 checks only `rx #2`'s `preflights===0` (false PASS). *Fix:* Emit `{ev:'preflight'}` on stdout + `summaryLine()`; assert zero in `r.rx.events`.

5. **Measurement errors in `genToAck`, `ackInterval`, `catchup`** (`link-core.mjs:514-534`; `feed-run.mjs:52-55,105-108`).
   (a) *Two-file mixing:* Co-flushing `feed`+`results` sends 2 `ACK`s in 1 ms -> ~0 ms `ackInterval` & 500-850 ms results wait in `latencies` (Edge `ws/page` P1 max 115 ms; P2-3 p99 534-848 ms from 1 results ACK). (b) *Catch-up:* `L.catchup.t` starts at *first `ACK`* while `acked` is pre-ACK `before` -> `ms:0, rate:null` on 1.09 MB (`to2 post/page`) & 598 KB (`post/page`) backlogs (`notes-N3b.md:54`), and inflates multi-ACK N3c `rate` (counts first 1-2 MiB without its time). (c) *Newest byte:* `t-timeOf(durable-1)` gives ~7 ms on Firefox WS despite 1 s fsyncs vs `prevAcked`. *Fix:* Exclude `results` (`measure:false`, no `timeOf`); start `L.catchup` at `c.openAt` (or post-first-ACK `acked`); record/document `prevAcked`.

### Should-fix

6. **Hidden `post/page` uses main-thread `setTimeout`; `close()` leaks retries** (`link-core.mjs:27-32,163-185,235-247,637-643`).
   N3c runs `post/page` hidden 24-72 h (`notes-N3b.md:74`). `attempt()` (retries/15 s abort) & `pollUntil()` (`rekey`/`stop`) use main-thread `setTimeout`; without WS, hidden throttling (1 s Firefox; <=60 s Chromium) pushes retries past 30 s `ACK`-stall & 75 s channel timeout. `fail(c,4408/4000)` calls `close()`, leaving `done=false` without aborting `AbortController` (retries <=82.5 s). *Fix:* If `code!==1000`, set `done=true` & abort `AbortController`/retry; drive POST deadlines via `tick()`.

7. **`pageBuffer.push()` crashes `context=page` on >32 MiB chunks; `startGen` OOMs** (`feed.js:139-154,175-181`; `feed-worker.mjs:22-28`).
   After >6 min sleep (`want-sent>32 MiB`), `startGen` allocates the whole gap (660 MiB/2 h -> OOM). At 38 MiB, `push()` computes `cut=(end-start)-32 MiB` (negative if `end-start<32 MiB`, corrupting `buf`/`start`), caps `nb` at 64 MiB, throws `RangeError` in `buf.set()`; no `try/catch` in `onWorker` -> `end` stalls, later chunks hit `off!==end` (`B.gap++`), halting feed. *Fix:* Cap `startGen` chunks (or jump `sent=want` if gap>CAP; `read()` regenerates); in `push()`, keep `bytes.subarray(-CAP)` if `>=CAP`, clamp `cut=Math.max(0,end+bytes.length-start-keep)`.

8. **`to2` switch keeps old backoff** (`feed-run.mjs:93-101`; `link-core.mjs:598-603`).
   After `fails=3` mid-run on route 0, `L.attempts=3` sleeps 8 s (<=5 min if `downFor>10 min`) before dialing `to2`. Even at start-up, 4 s backoff pushed Firefox `to2 ws/worker` to ~11 s (>10 s P1 target); POST `fails=3` takes ~40-60 s. *Fix:* Reset `L.nextAt=now()`, `L.attempts=0` on first switch (keep backoff if both fail); default POST `fails=1` or skip `seq===0` retries.

9. **Wall-clock `Date.now()` drives intervals/stalls/schedule** (`link-core.mjs:257`; `feed-run.mjs:66,70,175`; `feed-worker.mjs:23`; `feed.js:36,100`).
   Backward NTP steps over 24-72 h yield negative metrics & stall `sched.bytesBy`; forward steps >30 s trigger false `ACK`-stall drops. *Fix:* Monotonic `performance.now()` (`timeOrigin+performance.now()` across threads) for durations; `Date.now()` for ISO only.

10. **Other `ui.mjs` false-pass gaps** (`ui.mjs:96-100,158,237-245,258-261,272,283`).
    Launch failure (L96) or missing Firefox (L259) leaves `failures=0` -> `all PASS`, exit 0. Unchecked: `location.hash===''`, token absent from `feedState`/`results`, `S.error` when `S.done` set, `to2` route-0 drops `===r.fails` (L244 tautological). *Fix:* Count skipped/failed browsers; add assertions.

### Nit

11. **`resentPerDrop` & missing `why` at receiver** (`feed-run.mjs:153,188-189`).
    Divides by all drops (incl. failed opens & 24 h `rekey`); `R.final.why=why` runs after `results.append()` (L161), omitting `.why` from `results`. *Fix:* Divide by non-failed-open drops/resumes; pass `why` into `record()`.

12. **Cleanups**: `feed.html:41` `autocomplete="new-password"`; `feed.js:19-21` `replaceState` before `decodeURIComponent` (`try/catch`); `feed.js:61,108-121` release lock & `fail()` on startup errors; `feed-run.mjs:169-170` keep `per.from=t` off boundary; `link-core.mjs:287,523,532,580` cap `drops`/`resumes`/`catchups`; `rx.mjs:514-527` narrow `connectSources` on `--public`/by `binding`.

## Checked and found correct

- **Static routes, guards & CSP** (`rx.mjs:503-566`; `feed.js:55-70`): `/feed` + 6 modules static, token-free, `no-store`/`nosniff`/`no-referrer`/COOP, behind `guard()` (421/403/CORS) & 50/s cap; `default-src/base-uri/form-action/frame-ancestors 'none'`, no `unsafe-eval`/inline script, `u.host` regex blocks injection; `blob:` worker inherits CSP/`no-referrer`.
- **Token hygiene & drain** (`link-core.mjs:48-55,650-688`; `feed-run.mjs:137-191`; `ui.mjs:108`): `parseToken()` omits chars; `link.health()` caps `<=64` B & checks states; `ui.mjs` omits `#token=` in logs; final record + `EVENT health` (`ended`) queued before `closedSize` freeze & `EVENT closed`/`BYE stop`.
- **Hidden silence, cap & refactor** (`feed-worker.mjs:37-70`; `feed.js:183-217`; `rx-store.mjs:246`; `rx-child.mjs`, `test.mjs`): `worker` silent hidden, dedupes on reveal; `page` skips hidden repaints; `rx-store.mjs` keeps 2 segs/file (`--cap` spares `results`); `rx-child.mjs` clean.
