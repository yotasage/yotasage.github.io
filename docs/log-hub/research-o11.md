# O11: WebSocket or POST, two independent recommendations (2026-12-17)

The owner asked for two research agents on O11 after the reach test (D60): one **without** the project's findings
(only the requirements and public sources; it opened no file in the repository) and one **with** them (plan.md,
protocol.md, reviews.md, notes-D60.md, findings.md, measurements.md, the reach kit's code). Each had to recommend
WebSocket, POST or both, and the fallback if both. Their answers are summarised here; labels: [M] measured in this
repository, [S] public source, [J] the agent's own judgement.

## Without the findings: POST only

**One `fetch` POST per sealed chunk from the hub's worker, no WebSocket in version 1, not even as a fallback.** One
request in flight (up to 4 if round trips limit the rate), chunks of 64–256 kB or a flush every 1–2 s.

1. [S] Cloudflare closes idle WebSockets and ends them when it restarts its servers; [S] page code cannot send
   WebSocket Pings, so a half-open socket can look open for minutes. [J] A POST has a deadline, and a missing
   acknowledgement just means "send again from the receiver's count": one retry path for every failure.
2. [J] Acknowledgement and resume are request and answer; back-pressure comes for free (the browser's WebSocket
   `send()` never blocks; `WebSocketStream` is Chromium-only).
3. [S] Chrome's intensive throttling of hidden pages after 5 minutes exempts only WebRTC and audio; [J] a WebSocket
   heartbeat on a page timer can be stretched to 60 s (a worker avoids most of this either way).
4. [J] Plain HTTPS passes university and company proxies more reliably than a WebSocket upgrade: the strongest single
   reason if only one transport is built.
5. [J] Both receivers (Rust, Python) need only an ordinary HTTP server: no frame parser to fuzz. Reject requests with
   both `Content-Length` and `Transfer-Encoding`, cap bodies before reading, check `Origin` as defence in depth.
6. [S] **No preflight at all** if the body is sent as `text/plain` with no custom headers (session id and sequence
   inside the sealed body), so the `Access-Control-Max-Age` caps (Chromium 2 h, Firefox 24 h) stop mattering.
7. [J] Rate is no argument: one 128 kB chunk per 100 ms round trip is over 1 MB/s against a 92 kB/s peak.

Risks it names: a lost answer after the receiver stored the chunk (an idempotent count acknowledgement makes the
retry harmless; write before acknowledging), Cloudflare's 100 s answer limit (answer at once, never hold a request),
`keepalive`'s 64 KiB quota (do not rely on it), retry storms (back-off with jitter, retry on `online`), Funnel's
unpublished bandwidth limits. What would change it: a lab network that passes WebSocket while POST shows a measured
problem (5xx errors, round trips over about 500 ms at 921,600 baud), or hidden-worker POSTs delayed by tens of
seconds.

## With the findings: WebSocket only, POST reserved

**WebSocket as the only transport built in version 1; POST written into protocol.md as a reserved binding**, built only
once a network that refuses WebSockets is seen. If a fallback is wanted from the start: go to POST only after 3 failed
WebSocket opens within about 60 s while `GET /ping` to the same receiver succeeds; back to WebSocket at the next
reconnect after about 15 minutes; never switch because an open socket was lost.

1. [M] Losing a socket costs nothing in correctness: 9–12 losses a day per tab, each reopened within seconds (often
   64–125 ms), [S] as Cloudflare documents. [J] Resume (`HAVE`, durable `ACK`s) is needed either way, about 100–300 ms
   per drop, and ten drops a day keep that path exercised.
2. [J] **"POST never failed" is weaker evidence than it looks**: the reach test's POSTs were small, one every 30–60 s,
   in flight about 0.1–0.2 % of the time, so few failures were expected even with the paths' incidents. Under a busy
   feed a POST in flight at such a moment fails too. [M] Where the route failed (Funnel, 10 h 40 min), the kit's
   POSTs failed too: a second receiver address helps there, not another transport.
3. [M] WebSocket was faster on every route (Cloudflare about 19 against 6–14 Mbit/s; Funnel 3–7 against 1.6–4.1),
   [J] both measured stop-and-wait at 64 KiB, so the gap is per-request cost. POST through Funnel with protocol.md's
   32 KiB `DATA` and one request in flight comes close to the 92 kB/s peak; it would need several `DATA` per request.
4. [J] **protocol.md assumes one ordered, two-way connection** (Noise counters, `HAVE`, `ACK`, `BYE`, Ping liveness).
   POST needs a session id and sequence in clear, in-order handling, idempotent `DATA` below `held` (today a close
   with 4400) and a rule for an answer lost after the receiver advanced its counter: new edge cases in two
   receivers and in the test vectors of a spec that took four review rounds.
5. [M] Cross-origin POSTs paid preflights, refusals need CORS headers, and `keepalive` hit the 64 KiB quota; a
   WebSocket needs only the `Origin`/`Host` check protocol.md already has.
6. [M] Hidden tabs and workers do not decide it: both transports lived for hours with the Web Lock, both stop on a
   phone off screen.
7. [J] Failure detection favours POST, but the gap closes by shortening the `ACK`-stall limit from 30 s to about 10 s
   (the receiver acknowledges at least every second) and reconnecting on any `close`.
8. [S] Telemetry SDKs (OTLP/HTTP, Sentry) POST, accepting loss or duplicates; real-time frameworks (Socket.IO, SignalR,
   SockJS) use WebSocket with an HTTP fallback for proxies that break the upgrade, which was not seen at the lab.

Changes it implies for protocol.md: WebSocket as version 1's transport with a short "transport binding" section;
the `ACK`-stall limit about 10 s; optionally idempotent `DATA` now so a POST binding needs no change to the core;
refusals and rate limits counted per session, not per address (everything arrives from 127.0.0.1 behind a tunnel),
every HTTP answer with CORS headers; the POST binding and switch rule reserved. What would change it: a busy feed
in which POST stays near failure-free while WebSocket stalls often, or networks that block WebSockets.

## Where they agree and where they part

- **Agree:** either transport is fast enough for the hub; resume by the receiver's byte count is needed either way;
  neither survives a frozen or discarded tab or a failed route (the Web Lock, D85 and perhaps a second receiver
  address handle those); `keepalive` is not to be relied on; the receiver must answer refusals with CORS headers.
- **Part on:** how much the reach test's POST record proves (the informed agent shows it was measured at a low duty
  cycle); how much a protocol already written for a connection should weigh; proxies that block WebSocket
  (the blind agent's strongest reason, not observed at the lab).
- **Both name the same decisive gap: a busy feed** (up to 92 kB/s for hours) over each transport, with POST sent as
  a simple request without a preflight and WebSocket with protocol.md's window rather than stop-and-wait.
