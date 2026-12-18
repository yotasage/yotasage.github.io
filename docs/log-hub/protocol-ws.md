# Log hub link protocol, Appendix A: the WebSocket binding

Part of [protocol.md](protocol.md) (the core, version 1). The only binding built in version 1 (D87). **Status: as the
core: corrected after the night of 2026-12-18; not frozen; waits for the lab run.** The rehearsal's `rx-ws.mjs` and
`link-core.mjs` ([README](../../scripts/harness/log-hub/rehearsal/README.md)) implement it; the reach test ran a
simpler WebSocket over both routes for 76 hours ([notes-D60.md](notes-D60.md)).

## A.1 The connection

- `wss://host[:port]/link`, an HTTP/1.1 upgrade (`GET`, no body). The receiver checks `Host` (421) and `Origin`
  (403) before `101`, as §8 of the core says, and refuses an upgrade that carries `Content-Length`,
  `Transfer-Encoding` or a body (400). Paths other than `/link` and A.5's `/reach` answer a bare 404.
- The receiver does not negotiate `permessage-deflate`.
- **One binary WebSocket message carries one unit** (message 1, message 2 or one sealed message). A message may
  arrive in fragments; the receiver joins at most 64 of them and refuses a message over 65,535 bytes (1009). A text
  message closes with 4400.
- **Before message 1** a socket may send only message 1 (64 bytes): a Ping or Pong then closes with 1008, a frame
  with bad masking or reserved bits with 1002. The 10 s for message 1 count from the `101`.
- A connection is opened per handshake; rekey (§6) and every resume open a new one.

## A.2 Closing and codes

- An end closes with the core's code (§9) in the WebSocket close frame. The tab, being a browser, sends only 1000
  (after `BYE`), 4400 (a protocol error from the receiver) and 4000 (its own closes). The receiver's framing errors are
  1002, 1008 and 1009, its keep-alive and shutdown close 1001, an unsaved state 1013.
- A socket that ends without a close frame is reported to the tab as 1006, which never goes on the wire.
- An end that closes after `BYE` lets the `BYE` leave first; the receiver runs its close in the same queue as its
  sealed messages, so the close never overtakes a `BYE` (notes-N3a.md, review fix 3).

## A.3 Keep-alive

The receiver sends a WebSocket protocol Ping every 20 s and closes with 1001 a connection that has sent nothing (no
message and no Pong) for 75 s. The browser answers Pings without the page, so these Pings tell the receiver nothing
about the tab's worker; the core's `PING`/`PONG` and `ACK`-stall rule (§6 "Liveness") are what the tab uses. The
reach test saw 9 to 12 lost sockets per tab a day, each replaced within seconds (notes-D60.md); a lost open socket is
the normal path and never a reason to change binding.

## A.4 Content Security Policy

Measured in Edge, Chrome and Firefox on `http:` and `https:` pages and their `blob:` workers ([notes-P5.md](notes-P5.md)):

- `connect-src wss:` before consent (policy E2) does not admit `https:` fetches. Safari is not measured; E1's ban on
  absolute-address `fetch` and `XHR` stays the guard there.
- **The consent meta** narrows to exactly the receiver and repeats what the page still needs:
  `connect-src 'self' blob: data: wss://host:port` (not `'self' wss://host`). The port is exact; no port means 443.
  Chromium does not let `ws://host:port` admit `wss://host:port` (Firefox does), so the address is written with the
  scheme it is used with.
- A `blob:` worker started before the meta keeps the earlier policy (M17); the hub starts any `blob:` worker of its own
  after the meta is in, and the engine's worker strips its network functions in its preamble (decisions-2.md).

## A.5 A network that refuses WebSockets (D87)

The hub does not switch binding in version 1. When three opens fail within 60 s (§7 "Failed opens"), its banner says
the link cannot reach the receiver from here and shows a link to `https://host:port/reach` that the visitor may click.
It opens in a new tab: a navigation, which `connect-src` does not govern, and which the visitor sees. The receiver
answers that path with a plain page, "the receiver is reachable over HTTPS, so this network refuses WebSocket
connections": no token, no CORS, rate-limited per sender. A page `fetch` cannot do this check: the page's policy
admits no `https:` (A.4), and adding `https:` before consent would let page code fetch any `https:` host in Chromium
and Firefox (notes-P5.md, correction 1). The receiver logs refused or failed upgrades with the sender's address cut
to /24 or /48. That is how evidence for Appendix B would arrive.

## A.6 What the rehearsal measured on this binding

From [notes-N3a.md](notes-N3a.md) and [notes-N3b.md](notes-N3b.md), all with 0 lost, duplicated or corrupt bytes:
120 s at 92 kB/s with `ACK` every 988 ms (p50) and generated-to-`ACK` 38 ms (p50) in Node; 7 receiver crashes and
kills with the next step within 10 s each; 4 cut connections resumed about 2 s after each cut; raw frames (message 1
in three fragments, half a frame and a cut, a text message, a 70,000-byte message, a Ping before message 1) closed
as above; in headless Edge and Firefox, from a page and from a `blob:` worker, made-to-`ACK` about 7 ms (Firefox) and
50–65 ms (Edge), the receiver killed and restarted with resume within 2.0 s. Windows refuses a connect to a closed
local port only after about 2 s, so three failed opens took 8–11 s there.
