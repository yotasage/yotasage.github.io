# Log hub link protocol, Appendix A: the WebSocket binding

Part of [protocol.md](protocol.md) (the core, version 1). The only binding built in version 1 (D87). **Status: as the
core: corrected after the night of 2026-12-18; not frozen; waits for the lab run.** The rehearsal's `rx-ws.mjs` and
`link-core.mjs` ([README](../../scripts/harness/log-hub/rehearsal/README.md)) implement it; the reach test ran a
simpler WebSocket over both routes for 76 hours ([notes-D60.md](notes-D60.md)).

## A.1 The connection

- `wss://host[:port]/link`, an HTTP/1.1 upgrade (`GET`, no body). Before `101`, in this order: `Host` must be in the
  operator's list (421) and `Origin`, when sent, in the site's list (403, also for `null`); paths other than `/link`
  and A.5's `/reach` answer a bare 404; more than 20 upgrades a second from one sender 429; an upgrade that is not a
  `GET`, carries `Content-Length`, `Transfer-Encoding` or a body, or lacks the WebSocket headers 400; no room (8
  connections, all with a session, core §8) 503. Refused upgrades get no CORS headers (a browser shows a script
  nothing of a failed upgrade) and go to the strangers' log.
- The tab closes with 4000 a connection that has not opened within 15 s (core §4).
- The receiver does not negotiate `permessage-deflate`.
- **One binary WebSocket message carries one unit** (message 1, message 2 or one sealed message). A message may
  arrive in fragments; the receiver joins at most 64 of them and refuses a message over 65,535 bytes (1009). A text
  message closes with 4400.
- A frame with bad masking or reserved bits, or a continuation without a start, closes with 1002 at any time; a
  message in more than 64 fragments with 1009.
- **Before message 1** a socket may send only message 1 (64 bytes): a Ping or Pong then closes with 1008. The 10 s
  for message 1 count from the `101`.
- A connection is opened per handshake; rekey (§6) and every resume open a new one.

## A.2 Closing and codes

- An end closes with the core's code (§9) in the WebSocket close frame. The tab, being a browser, sends only 1000
  (after `BYE`), 4400 (a protocol error from the receiver) and 4000 (its own closes). The receiver's framing errors are
  1002, 1008 and 1009, its keep-alive and shutdown close 1001, an unsaved state 1013.
- A socket that ends without a close frame is reported to the tab as 1006, which never goes on the wire.
- The core's rule on ends and `BYE` (§6) matters here at the tab: a browser fires the socket's close event while a
  `BYE` that came just before it may still be in `subtle.decrypt`, so the tab runs the close in the same queue as the
  units it received (notes-N3a.md, review fix 3, where the close had overtaken the receiver's `BYE`).

## A.3 Keep-alive

The receiver sends a WebSocket protocol Ping every 20 s and closes with 1001 a connection that has sent nothing (no
message and no Pong) for 75 s. The browser answers Pings without the page, so these Pings tell the receiver nothing
about the tab's worker; the core's `PING`/`PONG` (idle and busy) and `ACK`-stall rule (§6 "Liveness") are what the
tab uses. A browser cannot see whether its socket's bytes arrive: over a black-holed path `send` keeps buffering, so
the busy `PING` goes out regardless of `bufferedAmount`. The
reach test saw 9 to 12 lost sockets per tab a day, each replaced within seconds (notes-D60.md); a lost open socket is
the normal path and never a reason to change binding.

## A.4 Content Security Policy

Measured in Edge, Chrome and Firefox on `http:` and `https:` pages and their `blob:` workers ([notes-P5.md](notes-P5.md)):

- `connect-src wss:` before consent (policy E2) does not admit `https:` fetches. Safari is not measured; E1's ban on
  absolute-address `fetch` and `XHR` stays the guard there.
- **The consent meta** narrows to exactly the receiver and repeats what the page still needs:
  `connect-src 'self' blob: data: wss://host:port` (not `'self' wss://host`). The port is exact; no port means 443.
  Chromium does not let `ws://host:port` admit `wss://host:port` (Firefox does), so the address is written with the
  scheme it is used with. With a second address (core §7, D96) the meta lists both, each exact, and nothing else.
- A `blob:` worker started before the meta keeps the earlier policy (M17); the hub starts any `blob:` worker of its own
  after the meta is in, and the engine's worker strips its network functions in its preamble (decisions-2.md).

## A.5 Failed opens, and a network that refuses WebSockets (D87)

A second receiver address (core §7, D96) is tried after **3 failed opens in a row**, after 20 s of them, at once after
an open that hit the tab's open limit or after a connection the `ACK`-stall, busy-silence or idle rule closed (D95),
or after 30 s of nothing but the receiver's own closes. Windows refuses a connect to a closed local port only after about 2 s, so
three took 8–11 s in the rehearsal. A switched-off Funnel answers nothing: an open hangs until the limit (15 s, or 4 s
on an address that just failed, every fourth try there 15 s), which is why a hung open switches at once (notes-N3c.md, notes-N4.md).

The hub does not switch binding in version 1. When three opens within 60 s never reach the receiver (no `101`, or
the socket lost with 1006 before message 2; a close with a receiver's code, such as 4401, 4403, 4426, 4429 or 1013,
does not count), its banner says the link cannot reach the receiver from here and shows a link to
`https://host:port/reach` that the visitor may click (D97; one per address). It opens in a new tab: a navigation, which `connect-src` does
not govern, and which the visitor sees. The receiver answers a bodyless `GET` of that path, after its `Host` check,
with a plain page, "the receiver is reachable over HTTPS, so this network refuses WebSocket connections": `text/plain`,
`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, no token, no CORS, rate-limited per sender. The hub
never fetches it itself: its policy admits **no `https:` before consent** (A.4), nor at consent, where it lists only
the `wss:` addresses. Adding `https:` before consent would let page code fetch any `https:` host in Chromium and
Firefox (notes-P5.md, correction 1). The receiver logs refused or failed upgrades with the sender's address cut
to /24 or /48. That is how evidence for Appendix B would arrive.

## A.6 What the rehearsal measured on this binding

From [notes-N3a.md](notes-N3a.md) and [notes-N3b.md](notes-N3b.md), all with 0 lost, duplicated or corrupt bytes:
120 s at 92 kB/s with `ACK` every 988 ms (p50) and generated-to-`ACK` 38 ms (p50) in Node; 7 receiver crashes and
kills with the next step within 10 s each; 4 cut connections resumed about 2 s after each cut; raw frames (message 1
in three fragments, half a frame and a cut, a text message, a 70,000-byte message, a Ping before message 1) closed
as above; in headless Edge and Firefox, from a page and from a `blob:` worker, made-to-`ACK` about 7 ms (Firefox) and
50–65 ms (Edge), the receiver killed and restarted with resume within 2.0 s.

Over the public routes, headless Edge on the owner's PC, 92 kB/s a tab ([notes-N3c.md](notes-N3c.md),
[notes-N4.md](notes-N4.md)): 65 minutes over Funnel with 358.8 MB a tab and catch-up at 11–21× the feed rate; with
N4's rules, resume after a receiver kill or stop within 0.3–7.9 s of the path's return (one 25.0 s, three opens timing
out at 4 s just after it), a switched-off Funnel found by the busy `PING` in about 15 s and, with both routes up, the
tab carried on over the named route from about 20 s after the switch-off. Cloudflare and Funnel both hand the
receiver HTTP/1.1 upgrades.
