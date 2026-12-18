# N4: reconnect and route rules, faults over the public routes (2026-12-18, 05:30–07:10 local)

Step N4 (D93). Harness only; protocol*.md untouched. **Funnel switched off after each run and checked: "No serve
config".** cloudflared never touched (the owner started it at 06:10, so run 2 had both routes).

## The fix (link-core.mjs; rx.mjs answers `PING`)

From N3c and review-N3c-gemini.md #2–#3 (WS tabs sat in their third 15 s black-holed open on Funnel itself; POST
retried message 1 for 7.5 s; one shared 10 s back-off):

1. **Gaps from the previous dial's start** (after a drop of an open connection, from the drop): 1, 2, 4 s, then 8 s
   under 10 min down, then 16, 32 … 300 s. Jitter −10 %…0, so bounds hold. **At most 20 dials in any 60 s.**
2. **Short open limit 4 s** (dial to message 2) for an address that failed an open in this outage or whose connection
   the stall or `PING` rule closed (first 10 min); else the binding's limits.
3. **Switch** after the binding's failed opens in a row (WS 3, POST 1), or 20 s of them, or **at once after a 4408**.
   Receiver closes (4401, 4403, 4409, 4426, 4429, 1013) never count. First switch of an outage dials at once; **once
   both failed, one try each**, gap halved (each address every 8 s).
4. **POST: message 1 is not retried** (a failed open; the link redials).
5. **Busy `PING`:** data unacknowledged, nothing sealed from rx for **5 s** → `PING`; nothing within **10 s** → close
   4000 (rx `ACK`s every second while bytes arrive; the `PING` may wait behind queued data). Idle rule as §6. A first
   version skipped the `PING` with over 64 KiB buffered: a path that stops taking bytes fills that buffer, so it never
   fired (check (h)); dropped.

Resume bound: dial every 8 s + open to first `ACK` (WS ~1 s, POST over Funnel 3–5 s).

## Local checks (all pass)

test.mjs (0), (a)–(h) **ALL PASS in 590 s** (Node 26; (g)+(h) also on Node 22); ui.mjs **14 of 14** (6.4 min).
(g), 72 fake hours, two dead addresses: switch after the first 15 s timeout, then one try each, same address ≤ 12 s
apart on 1 s ticks, ≤ 10 dials a minute, gaps ≥ 136 s after an hour. New (h), `route-proxy.mjs` in front of one rx,
WS and POST at once, 0 lost/dup/corrupt, ≤ 16 failed dials a minute:

| Case | Cut found | Resume after return |
| --- | --- | --- |
| h1 A black-holed 60 s (connections silent), B 530 | 14.7 s by `PING` | WS 6.8 s, POST 8.6 s |
| h2 A reset 60 s, B black-holed | WS at once, POST 7.5 s | WS 7.4 s, POST 6.3 s |
| h3 both black-holed 3 min, only B back | 14.7 s by `PING` | WS 0.3 s, POST 5.5 s |

## Public run 1: Funnel only (05:42–06:24; `to2` the named route, dead until 06:10)

`node public.mjs --plan n4`: 4 Edge tabs as N3c, 40 min. rx killed 60 s at 6 min, restarted armed with `--crash-at
durable:150` (**fired** 2.5 min later: "stored, answer lost"), down 30 s; Funnel off 65 s (timed from the switch-off);
rx stopped 3 min. Resume = first `ACK` after the `path-back` mark (rx listening / first `/ping` 200; 0 = before it).

| Outage | ws/worker | ws/page | post/worker | post/page |
| --- | --- | --- | --- | --- |
| rx killed 60 s | 7.9 s, 16× | **25.0 s**, 23× | 10.2 s, 5.6× | 10.5 s, 5.6× |
| crash at `durable`, 30 s | 4.2 s, 28× | 4.8 s, 17× | 10.1 s, 5.2× | 9.7 s, 4.9× |
| Funnel off 65 s | 0, 14× | 0, 14× | 4.9 s, 10× | 1.2 s, 9× |
| rx stopped 3 min | 0.8 s, 217× | 1.5 s, 195× | 6.3 s, 6.7× | 5.8 s, 6.6× |

4 × 220.8 MB read back from disk: **0 lost/dup/corrupt**, results whole, all `stopped`. Funnel off found by `PING`
after 15 s (N3c: 30 s). **Misses:** ws/page (three Funnel opens hit the 4 s limit just after rx returned) and POST
at ~10 s (8 s dial step + 3–5 s to the first `ACK`). The counted "preflights" were the lab's old reach page.

## Public run 2: both routes (06:25–07:07)

5 tabs: ws/post on named (`to2` Funnel), ws/post on Funnel (`to2` named), `ws cross` (page named, `to` Funnel).

| Outage | ws named | post named | ws funnel | post funnel | ws cross |
| --- | --- | --- | --- | --- | --- |
| rx killed 60 s | 3.1 s, 6× | 6.4 s, 5× | 3.2 s, 104× | 4.6 s, 22× | 3.1 s, 187× |
| crash at `durable` (fired), 30 s | 0.5 s, 26× | 3.6 s, 13× | 1.5 s, 8× | 6.0 s, 4.3× | 2.6 s, 9× |
| Funnel off 63 s | untouched | untouched | on named +19.7 s | +21.9 s | +19.8 s |
| rx stopped 3 min | 5.1 s, 277× | 2.8 s, 41× | 2.3 s, 16× | 2.8 s, 40× | 1.9 s, 18× |

5 × 220.8 MB: **0 lost/dup/corrupt**, results whole, all `stopped`, `fsync` ≤ 65 ms. **Funnel off is a real
switch now:** `PING` closed at +14.2 s, the next Funnel open hit 4 s (+19.3 s), the 4408 switched at once, and the
tabs carried on over the named route while Funnel was off (and stayed: a switch back needs a failure).

**Cloudflare's headers** (`--header-log`): HTTP/1.1 from loopback, `cf-connecting-ip`, `cf-ipcountry`, `cf-ray`,
`cf-visitor`, `cf-warp-tag-id`, `cdn-loop`, `x-forwarded-proto: https`, `X-Forwarded-For` one entry =
`cf-connecting-ip`; no `Via`. Probes (GET `/ping`): a forged `X-Forwarded-For: a, b` is **appended to** (rightmost
= the real one); a forged `CF-Connecting-IP` is **refused by Cloudflare (403)**; a forged `True-Client-IP` passes.
Strangers: the lab's old reach page (111 `OPTIONS /upload`, 5 `POST /results`, 23 `GET /ws`); none on `/link`/`/feed`.

## Against P3 (review-o11-opus.md §3.4)

| Criterion | Funnel only | Both routes |
| --- | --- | --- |
| lost, duplicated, corrupt = 0 | **Pass** | **Pass** |
| "stored, answer lost" crash | **Pass** (fired, nothing lost) | **Pass** |
| resume ≤ 10 s after return | 12 of 16 (25.0, 10.5, 10.2, 10.1 s missed) | **15 of 15** (≤ 6.4 s); 3 switched, 2 untouched |
| catch-up ≥ 3× | **Pass** (≥ 4.9×) | **Pass** (≥ 4.3×) |
| silent path found | 15 s by `PING` (was 30 s) | 14.2 s; on the live route ~20 s |

## Corrections for the freeze (rule text for protocol.md)

1. **§6, a third rule:** "**Busy silence:** data unacknowledged and no sealed message from the receiver for 5 s: the
   tab sends `PING`; if no sealed message arrives within 10 s, it closes with 4000."
2. **§7 Back-off:** "from the previous dial's start (after a drop of an open connection, from the drop): 1, 2 and
   4 s; then every 8 s while down under 10 minutes; … jittered by −10 % to 0. At most 20 dials in any 60 s."
   Proposed, not built: a 6 s step (POST over Funnel needs 3–5 s to its first `ACK`).
3. **§4/§7 open limit:** "An address that failed an open in this outage, or whose connection the `ACK`-stall or `PING`
   rule closed, gets 4 s from the dial to message 2 for the first 10 minutes." Watch: run 1's three Funnel timeouts
   just after rx returned; if the lab sees more, 4 s then 8 s.
4. **§7 switch** (replaces N3c's proposals 2–3): "after the binding's failed opens in a row (WS 3, POST 1), after
   20 s of them, or at once after an open that timed out (4408); 4401, 4403, 4409, 4426, 4429 and 1013 never count.
   The first switch of an outage dials at once; once every address has failed, one try each, the delay divided by
   the number of addresses." Proposed, not built: a `PING`/stall close switches at once (Funnel off: ~14.5 s).
5. **B.2:** "`seq` 0 (message 1) is not retried: its failure is a failed open."
6. **§8:** Cloudflare appends to a forged `X-Forwarded-For` and refuses a forged `CF-Connecting-IP`;
   `True-Client-IP` passes and is ignored. Open item 5's switch pointer belongs under item 1 (review #8).

## Left for the owner (P3 at home)

Network adapter off, the PC asleep and woken, a cloudflared restart under load (admin rights), hidden tabs for hours
(BL506), the lab run (P1). Close the old reach-kit tab at the lab PC.

## Review round (Gemini 4 Neon, [review-N4-gemini.md](review-N4-gemini.md): 3 must-fix, 4 should-fix, 1 nit)

1. **Open limit (must):** a flat 4 s for 10 min could lock a slow live route out. Now 4 s with **every fourth try on
   that address the full 15 s** (each address starts at another point of the cycle), and at least 2 s after the
   connection opened. Cost: a return that falls into a black hole's 15 s try waits up to ~15 s more (check (h)'s
   bounds are now 20 s, 25 s for h3; h3 POST took 21.4 s). A 4/8/15 cycle was tried first and cost more.
2. **public.mjs race (must):** `funnelOn` refuses once the clean-up began; the clean-up kills **and awaits** every
   tailscale child before switching Funnel off; the run loop stops on clean-up; every exit is 2 when Funnel is not
   confirmed off; a refused start over another serve config no longer warns.
3. **Refusals (must):** 30 s of nothing but the receiver's own closes (rejections included) switches address.
4. **Busy `PING` (should):** counted from the later of the last sealed message and the moment data became
   unacknowledged; on POST any 200 reply counts as contact.
5. **4408 (should):** the tab's own timeouts close with 4000 (`timedOut`); a timed-out open or the receiver's 4408
   switches.
6. **Tests (should):** (h) records dial starts, checks `EVENT closed` per link (the receiver holds each file closed at
   its size) and adds h4 (a live route 2 s each way, cut 20 s: resumed after 46.4 s WS / 30.2 s POST, no lock-out),
   h5 (receiver bytes held 7 s three times: 3 `PING`s each answered, no drop; rx answered 6) and h6 (A refuses the
   token, B live: carried over B after 30–37 s). **h4 found a bug:** the link's own close with 1000 was followed by a
   hard 4000 that threw away a POST `BYE` and `EVENT closed` still queued behind a held poll on a slow route; fixed.
7. **Counts and N3c leftovers (should):** run 1 had **12 of 16** within 10 s (the crash's post/worker 10.1 s was
   missed above); run 2 is 15 of 15 returns plus 3 switches and 2 untouched tabs. public.mjs now also fails a run on a
   token in a tab's address or in summary.json. Not done: the Funnel name's AAAA lookup (the PC has an A record).
8. **Nits:** `retryNow` removed; route-proxy no longer keeps closed sockets. The 20-dial cap with three addresses or
   a 6 s step stays a note for the freeze.

Protocol text updated (§4, §6, §7 in protocol.md; protocol-ws.md, protocol-post.md; protocol-changes.md row 38).
After the round: test.mjs (a)–(g) **ALL PASS** (348 s) and (h) **ALL PASS** (307 s; h1–h3 resumes 1.9–8.6 s WS,
4.5–21.4 s POST); ui.mjs **14 of 14** (6.4 min). No new public run was needed for the rules; public.mjs's clean-up was checked by a
10-minute run over both routes (08:26–08:37 local, same faults): 5 × 55.2 MB, 0 lost/dup/corrupt, every return
resumed within 5.9 s where the outage table found it (it missed three tabs' resumes after the crash, which are in
their resume lists), Funnel off moved the Funnel tabs to the named route, Funnel off and checked at the end, exit 0. A
4-minute `--quick` run before it failed only because the two Funnel-served pages did not start their workers within
10 s of Funnel coming on; its clean-up also left Funnel off and exited 1, as it should.
