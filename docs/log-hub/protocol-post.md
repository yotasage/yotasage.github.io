# Log hub link protocol, Appendix B: the POST binding (reserved)

Part of [protocol.md](protocol.md) (the core, version 1). **Reserved: written, not built in version 1** (D87). It is
built only when a network that passes HTTPS but refuses WebSocket is seen (Appendix A, A.5); then the core needs no
change, and a switch between the bindings is only a reconnect with resume. The rehearsal implements it, so that it is
tested before it is needed (`rx-post.mjs`, `postTransport` in `link-core.mjs`;
[README](../../scripts/harness/log-hub/rehearsal/README.md), "POST binding"). What follows is that tested reading.
**Status: as the core: corrected after the night of 2026-12-18; not frozen; waits for the lab run.**

## B.1 Requests and replies

- `POST /link` with an `ArrayBuffer` body and **no custom headers and no `Content-Type`**: a simple request, so no
  CORS preflight. Measured: no preflight from `http://localhost:p` to `http://127.0.0.1:p` in Edge and Firefox,
  Private Network Access included (notes-N3b.md). `cache: "no-store"`; `redirect: "error"` (policy C8; not set in the
  rehearsal).
- **Request:** `chan` (16 random bytes, one per connection) | `seq` (32 bits, from 0) | units. A unit is a 16-bit
  length and the bytes one WebSocket message would carry (message 1, message 2 or one sealed message). `seq` 0 carries
  message 1 alone. Every later request carries the tab's next sealed messages, at most 16 units and 512 KiB; a request
  with none is a poll.
- **Reply** (200, `application/octet-stream`, `Cache-Control: no-store`): `flags` (8 bits; bit 0: closed, bits 1–7
  zero) | `code` (16 bits, the core's code when closed, else 0) | units. The tab closes with 4400 on a reply under 3
  bytes, a reserved bit set or a cut unit (the rehearsal checks the length and the units only). The reply to `seq` 0
  carries message 2. The units of a closed reply are read before the close is taken (a receiver's `BYE`).
- **HTTP answers.** `Host` not in the operator's list 421; `Origin`, when sent, not in the site's list 403 (also
  `null`); `Access-Control-Allow-Origin` for an allowed origin on every answer, refusals included (here a page reads
  the answers, unlike a WebSocket upgrade). The body has a `Content-Length` (an integer, 20 bytes to 1 MiB: under 20
  or not an integer 400, over 1 MiB 413) or is chunked and capped as it is read (a proxy may turn HTTP/2 into chunked
  HTTP/1.1); neither 411; both 400 (RFC 9112 §6.3; Node's parser refuses it before the receiver sees it). Units cut
  off or more than 64 in one request 400. A `seq` 0 with other than one unit is answered closed with 4400. Rates over
  B.4's limits 429 and body caps 503, each with `Retry-After: 1`. No room for a new channel (64 channels, or 8
  connections all with a session) is answered closed with 4429.

## B.2 One request in flight

- The tab has one request in flight per connection. A request that fails (a network error, no reply within 15 s, a
  status other than 200) is sent again with **identical bytes** after 0.5, 1, 2 and 4 s; after that the connection is
  lost (1006 at the tab). 403, 404 and 421 are not retried: the connection is lost (1006) at once.
- **`seq` 0 (message 1) is not retried:** its failure is a failed open (core §7) and the link dials again, so a dead
  address costs one request, not 7.5 s of retries (notes-N4.md 5).
- **The receiver keeps a one-entry reply cache** per channel: the last `seq` and its reply. A repeat of that `seq` is
  answered from the cache without decrypting, also while the first is still held. Any `seq` other than the next or
  the last closes the channel with 4400. A refused handshake (`seq` 0) is not kept: nothing of it is stored (core §8).
- An unknown `chan` with `seq` > 0 is answered closed with 1001 (the receiver restarted or dropped it: open a new
  connection). A closed channel is remembered 60 s for retries.
- `seq` stops at 2^32 − 1; the core's rekey after 24 hours comes long before.

## B.3 Polls, liveness and closing

- While a connection is open the tab keeps a poll out when it has nothing to send. The receiver holds a poll until it
  has something to send (an `ACK`), at most a hold time set at home (1 s in the rehearsal; well under the 15 s request
  timeout). The tab polls again at once.
- A channel with no request for 75 s is closed (1001), as Appendix A's keep-alive. The core's `PING`/`PONG` and
  `ACK`-stall rule apply; for the busy rule any 200 reply, empty or not, counts as a message from the receiver
  (core §6), so a slow queue of requests is not taken for silence.
- A tab that closes after `BYE` still sends what it has queued (the `BYE` behind a held poll) and waits for it to
  leave, as core §6 asks of every binding.
- **The 10 s limits of core §4:** message 1 is `seq` 0's body, so the 10 s from message 2 to `HELLO` (plus the HTTP
  timeouts) is the one that matters.
- **On POST the switch to a second address follows 1 failed open** (core §7; notes-N3b.md 2): before `seq` 0 lost
  its retries a failed open cost 7.5 s or more, and the first `ACK` after a resume still takes 3–5 s over Funnel (two
  requests of up to 512 KiB), so a POST resume needs a back-off step plus that (notes-N4.md: 1.2–10.5 s after the
  path's return). N4 proposed a 6 s back-off step instead of the core's 8 s for POST (three POST resumes took 10.1 to
  10.5 s); left for if this binding is ever built (D99): until then the core's 8 s stands. The switch at once after a
  `PING` or stall close (core §7, D95) applies here as on WebSocket.

## B.4 Limits

Per sender and second in the rehearsal: 500 POSTs (counted before the body is read), 20 new channels (the channel's
first request counts as a new connection under core §8), 20 POSTs to unknown channels and 10 handshakes; per channel
400 POSTs a second. Bodies being read: 4 MiB per sender and 16 MiB in all (503 beyond), 15 s each (408). At most 64
channels and 512 TCP connections.

## B.5 What it needs from the site's policy

Before consent the page's policy must admit `https:` (it admits only `wss:` today, policy E2), the consent meta must
name `https://host:port` as well, and E1 needs its one named exception for a `POST` transport (C8's rule on
redirects; notes-P5.md 3). None of this is done while the binding is reserved.

## B.6 If it is ever built: when to switch

From review-o11-opus.md §2.1 and review-o11-gemini.md, not decided further: **to POST** only for a route where A.5's
condition holds (three WebSocket opens in 60 s that never reached the receiver); the POST open itself, an
authenticated message 1, is the check that HTTPS passes, never an unauthenticated probe; **back to WebSocket** at
the next reconnect after 30 minutes, or at once after a page load; **never** because an open socket was lost, a 4429
or a close after `WELCOME`.

## B.7 What the rehearsal measured

From [notes-N3a.md](notes-N3a.md) and [notes-N3b.md](notes-N3b.md), all with 0 lost, duplicated or corrupt bytes:
120 s at 92 kB/s with `ACK` every 988 ms (p50) and generated-to-`ACK` 989 ms (p50, against 38 ms on WebSocket: one
request in flight with a held poll puts the latency at about the hold time); receiver CPU 0.30 % of one core; restart
to the tab's next step 4.5–4.6 s; 4 cut connections, of which the link never dropped (2 retries answered from the
cache); in headless Edge and Firefox, cross-origin, no preflight, resumed within 4.1 s of a receiver restart, and the
switch to a second address after 1 failed open. Over Funnel and the named Cloudflare route
([notes-N3c.md](notes-N3c.md), [notes-N4.md](notes-N4.md)), headless Edge: 358.8 MB a tab in 65 minutes, catch-up
at 4.3–6.7× the feed rate, no preflight through either proxy, and a switched-off Funnel seen at once as `POST answered
404` on one tab (Funnel's front answered) where the WebSocket tabs saw only silence.
