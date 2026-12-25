# Review of N4 (`1f219c7b`: route rules, `PING`/`PONG`, `public.mjs`)

Reviewed `1f219c7b` (`rehearsal/`, `notes-N4.md`, `notes-N3c.md`, `review-N3c-gemini.md`) vs `protocol.md` (`1f219c7b`) and `results/`. Ran `test.mjs --only g,h` (PASS, 239 s; 0/0/0; black-hole 15.0 s, resume 1.1-9.3 s).

## Findings

### Must-fix

1. **4 s `shortOpenMs` starves slow-but-alive routes for 10 min** (`link-core.mjs:423,813-816`; `notes-N4.md:13-14,53,94-96`).
   Any failed open or `PING`/stall close adds the route to `L.failedRoutes`, capping opens at 4 s (`open-wait`+`hs` from `openedAt`) for all 10 min (`flatFor`), even with `nRoutes===1` or `open-wait` ending at 3.9 s (`msg1` in flight). WS needs 3-4 RTTs to `msg2`; Funnel POST saw 3-5 s RTTs. Bit Run 1 (`ws/page`: three 4 s `4408`s around `rx-kill`, two started after `path-back` -> `25.0 s`); any >4 s route locks out 10 min. *Fix:* Escalate `openLimit` (`4->8->15 s` or 4/15 s), skip if `nRoutes===1`, give `hs` >=2 s after `onopen`.

2. **`public.mjs` `cleanUp()` lets `main()` call `funnelOn()` mid-cleanup** (`public.mjs:53-61,132-167,183-184,293-297`).
   `cleanUp()` kills `tsChildren` once (`L136`), then awaits `rx.stop()`, `br.quit()`, `sleep(500)` (1-7 s) before `funnelOff()`. `main()` stays live: a signal (`SIGINT`/`SIGTERM`/`SIGHUP`/`SIGBREAK`/`hard`) near `L296` sleep end or `L295` `ping` lets `main()` call `L297` `funnelOn()` during/after `funnelOff()`, leaving Funnel ON; a signal at `L181` lets `L184` run after `cleanUp()` saw `funnelTouched===false`. `exitAfter()` (`L156`) ignores `!c.funnelOff` (vs `L406` exit `2`). *Fix:* Throw in `funnelOn()`/non-cleanup `run()` if `cleaning`; check `cleaning` in `main()`; await `tsChildren` before `funnelOff()`; exit `2` in `exitAfter()` if `!c.funnelOff`.

3. **"Refusals never switch" (`RX_CODES`) can strand/kill a tab** (`link-core.mjs:345,720,728-736,742-769`; `notes-N4.md:16,98`; `protocol.md:225,329`).
   `failedOpen` excludes `rejected` (bad `msg2`, `4401`/`4403` before `WELCOME`) and `RX_CODES` (`4401,4403,4409,4426,4429,1013`). Pre-handshake codes can be forged (§7/§9), and one route can fail like a refusal (`cloudflared` on stale/old rx -> `4401`/`4426`/`1013`; flood on one ingress -> `4429`). `4426`/`4429`/`1013`/`4409` strand forever on Route 0; `4401`/`4403`/bad `msg2` end at 10 min (`L731`) without trying Route 1. *Fix:* With `nRoutes>1`, probe Route 1 after 20-30 s and before 10-min exit.

### Should-fix

4. **Busy `PING` fires after >5 s idle and risks false closes on slow POST** (`link-core.mjs:259-296,828-844`; `rx-post.mjs:95-99`; `notes-N4.md:19-20,89-90`).
   (a) `L838` checks `t - c.lastInAt > 5000` without `c.unackedSince`: bursty feeds (6-29 s gaps) `PING` 0.1 s after each record (10 s window). (b) First `512 KiB` POST after flush (`<1 MiB`) returns HTTP 200 with 0 sealed units (`rx-post.mjs:97`; `lastInAt` unchanged) while `PING` queues behind <=1.5 MiB; two slow POSTs (>7.5 s each, or 5 s + retry) close a live link with `4000` (`c.silent=true` -> 4 s `shortOpenMs`). *Fix:* Gate on `t - Math.max(c.lastInAt, c.unackedSince) > ping.busy`; on POST count 200 replies as liveness or prioritize `PING`.

5. **Tab sends `4408` on local timeouts, contradicting §4/§9** (`link-core.mjs:464,753,815-818`; `notes-N4.md:15,98`; `protocol.md:101,323,327`).
   `L815-818` pass `4408` to `fail()`, sending wire `4408` (`L464`), while §4/§9 reserves `4408` for receiver timeouts and `4000` for tab timeouts. *Fix:* Close with `4000` + `c.timedOut`; switch on `c.timedOut || e.code===4408`.

6. **Test (h) gaps: `PING->PONG` untested, `perMin` counts drops, slow routes untested** (`test.mjs:106,633-635,660-668`; `rx.mjs:477-482`).
   `L633-635` leaves `dialTimes` unused; `L660` counts `drop` times (shifted by open time, +1 initial drop). Across `test.mjs` `(a)-(h)` and both public runs (`rxCounts.pings===0`), `rx.mjs:477-482` (`PING->PONG`) and `link-core.mjs:508-511` (`PONG`) have zero runtime coverage (`(h)` only `PING`s dead routes; `(f)` has `stallMs:3000`). `(h)` is 0 ms loopback (misses #1/#4b); `L106` checks shared `closedEvents>=1`. *Fix:* Record dial starts; test muted-rx (~8 s)/short-idle `PING`/`PONG` (`C.pings>0`, stays up, `ACK`-stall fires); add 4.5 s proxy & per-link `closedEvents`.

7. **`notes-N4.md` Run 1 count error & unapplied N3c #4/#6 items** (`notes-N4.md:48,83`; `public.mjs:214-219,348-355,361-362,383,388`).
   (a) `notes-N4.md:83` claims Run 1 had `13 of 16` resumes <=10 s (`25.0, 10.2, 10.5 s` missed), missing `rx-crash` `post/worker` = `10121 ms` (`10.1 s`, `L48`/`044204/summary.json`) -> **`12 of 16`** (Run 2 `20 of 20` mixes 15 post-return <=6.4 s, 3 live switches +19.7-21.9 s, 2 untouched). (b) Missing from N3c review: #6 `location`/`hash`, failing `runOk` on `L383` masking, `DATA at` closes; #4 `AAAA`/IP reuse and mapping/blocking `FUN` when `namedUp && !funnelUp && !funIp`. *Fix:* Fix `notes-N4.md:83` (`12 of 16`; Run 2 `15+3+2`); add #4/#6 checks.

### Nit

8. **Scaling & polish** (`link-core.mjs:772,923-927`; `notes-N4.md:93,99-100`; `route-proxy.mjs:61-62`; `public.mjs:147-151`).
   `nRoutes>=3` or 6 s step on 2 routes (`2.7 s` -> 22.2/min) hits 20/min cap (floor `d>=3200 ms`); `retryNow()` unused; `route-proxy.mjs` leaks closed sockets in `held`; `public.mjs:147-151` writes `FUNNEL-STILL-ON`/exits `2` on `!st0.noConfig` abort; `rx-headers.mjs` untested.

## Rule text (`notes-N4.md:87-103`)

Core design is sound. **Revise before freeze:** (1) §6 busy silence: add "counted from when data became unacknowledged" (#4a), cover POST 200/queue-head `PING` (#4b); (2) §7 back-off: "after failed open, from dial start; else from close", state what resets 10-min clock (`ACK` vs `WELCOME`), reconcile 6 s with 20/min (#8); (3) §4/§7 open limit: escalate `4->8->15 s` (multi-route only, #1); (4) §7 switch: "tab 4000 timeout or receiver 4408" (#5), fallback for `RX_CODES` (#3), switch on `PING`/stall; (5) B.2 & §8 ready.

## Checked and found correct

- **`PING`/`PONG` & `ACK`-stall:** Sealed with monotonic nonces, empty bodies enforced, `PING` refused before commit (`rx.mjs:268-275,477-482`), `PONG` updates `lastInAt` not `unackedSince` (`link-core.mjs:504-511,655,822-826`).
- **Cap & asymmetry:** `connect()` only via `L810` (`L.dials` kept on `WELCOME`), <=20/60 s; fast-fail + 4 s alternate (~7.8 s/route).
- **Logs:** `044204`/`052514`: `off/noServeConfig/profileGone:true`, 0/0/0 on 4x/5x220.8 MB (`firstSeg:0`, `corruptEv:0`, `sessions:[]`, `results` whole, `fsync<=40/65 ms`), `durable:150` fired, Run 2 switched +19.7/+21.9/+19.8 s (`PING` +14.2 s, `4408` +19.3 s), CF probes (`entries:3`, `rightmostIsCf:true`, `true-client-ip`) & strangers (`111/5/23`; Run 1 `40 /upload`), `test-044206` (590 s, 24/24) & `ui-045408` (6.4 m, 14/14) match.
- **N3c applied:** #2 (`notes-N3c.md`, `offAt`), #3 (POST `seq 0`, 1-try-each, 8 s), #5 (`rx-headers.mjs`), #7 (`--tokens 1..32`, 1 `saveState()`), #6 (`st0.noConfig`/`rf.corrupt`/`corruptEv`/`resultsHeld`).
