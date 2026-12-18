# Review of O11 and the reach test (Opus 5.5, 2026-12-17)

An independent review written to [review-brief.md](review-brief.md). Read only: no server, browser or test was
started, and no host of the owner's was contacted. Labels: **[M]** measured in this repository (notes file named),
**[S]** public source (URL in section 6), **[J]** my own judgement.

## 1. Summary

- **O11: WebSocket only in version 1, with protocol.md split into a transport-free core and a WebSocket binding, and a
  POST binding written into it now as a reserved appendix that needs no change to the core** (one request in flight,
  identical bytes on retry, a one-entry reply cache). Build POST only when a network that refuses WebSocket is seen;
  the hub reports that case itself.
- **Reach test, the three proposals that matter most:** (1) a **link rehearsal**: the protocol's real data path
  (Noise, `FILE`/`HAVE`/`DATA`/`ACK`, a window, durable writes, resume) carrying a deterministic busy feed whose every
  byte the receiver checks, over both bindings, hidden at the lab for 24–72 h; (2) **make the kit safe to leave public**
  (no token over the network, limits per sender, `Host`/`Origin` lists, a disk cap) and end the current idle run,
  which teaches little more; (3) **fault injection at home**: receiver crash points (including "stored, answer lost"),
  tunnel client restarts, adapter off, receiver PC asleep.
- **Foundation, the most important point:** a stranger who reads the receiver's name from Certificate Transparency
  logs can today **end an unattended run**: global handshake limits plus the 10-minute "new consent needed" rule (D71)
  let anyone turn the lab tab's resumes into rejections. Limits must be per session and per sender, and a refusal for
  load must never count toward giving up. Second: at 92 kB/s D73's 10 GiB per token runs out in about 32 hours.

## 2. O11: WebSocket or POST

### 2.1 Recommendation and switch rule

**WebSocket only, built; POST specified, not built.** No automatic switch in version 1. Instead a diagnosis: when three
WebSocket opens fail within 60 s while a `GET /ping` to the same receiver succeeds, the hub says in its banner "this
network seems to refuse WebSocket connections; the link cannot send from here" and keeps logging locally; the receiver
logs refused or failed upgrades with the sender's address. That is how evidence for a POST binding would arrive. [J]

If the POST binding is ever built, the switch rule: **to POST** after that same test (3 failed opens in 60 s, `/ping`
fine) and only for that route; **back to WebSocket** at the next reconnect after 30 minutes, or at once after a page
load (a new consent); **never** switch because an open socket was lost (that is the normal path, ~10 a day [M]
notes-D60.md); a refusal with 4429 or a close after `WELCOME` does not count. Since the core is the same, a switch is
only a reconnect with resume. [J]

### 2.2 Reasons, by weight

1. **Security of the receivers.** With WebSocket the receiver's HTTP surface is one `GET` without a body. In Python,
   D57's `websockets` enforces exactly that: its handshake parser refuses any method but `GET` ("unsupported HTTP
   method; expected GET"), and its docs say to run a separate HTTP server for anything more [S websockets FAQ, Render
   thread]. Body framing (`Content-Length`, `chunked`) is where request smuggling lives [S RFC 9112 §6.3]; a POST
   binding in Python needs a second HTTP stack, and the standard library's `http.server` is "not recommended for
   production. It only implements basic security checks." [S Python docs]. Rust (hyper) would manage both; Python is
   first (D56). One HTTP surface per receiver, smuggling-free by construction, outweighs the rest. [J]
2. **The core need not change for either transport, so choosing WebSocket now closes nothing.** Section 2.6 gives a
   POST binding that delivers sealed messages to the core exactly once and in order, as a socket does. So "the
   protocol is written around one ordered connection" is an argument for freezing the core now, not for or against
   POST. [J]
3. **Throughput for catching up, not the steady 92 kB/s, is the real rate requirement.** A 10 h outage (Funnel was
   down 10 h 40 min [M] notes-D60.md) at 92 kB/s leaves 3.3 GB. WebSocket with a window runs at the route's rate
   (Funnel measured 3–7 Mbit/s even stop-and-wait [M]): about 1–3 h to catch up. POST with one 32 KiB `DATA` per
   request at Funnel's 129–307 ms per request [M] gives roughly 100–250 kB/s, a net 15–160 kB/s over the feed: 6 h to
   2–3 days. A POST binding is viable only with batches (≥ 256 KiB a request). [J from M]
4. **Measured reliability does not separate them.** Every socket loss was resumed within seconds and costs one
   resume (~100–300 ms); POST's record of no failures was measured at a duty cycle too low to show anything (2.3). [M][J]
5. **Proxies that refuse WebSocket exist** [S Squid, Socket.IO, Spring], but were not seen on any network tried
   (lab PC, university Wi-Fi, 5G, a home line [M]); the more likely block in a filtered network is the route's domain
   (tunnel names are easy to categorise), which a second transport does not fix and a second route or an own domain
   does. [J]

### 2.3 The two previous recommendations

| Claim | Verdict |
| --- | --- |
| Blind agent: "a POST has a deadline; one retry path for every failure" | Right in kind, but the protocol already has one retry path for both (reconnect, `HAVE`, send from `held`). A deadline does not remove the case "receiver stored it, answer lost"; it moves it into the binding. [J] |
| Blind: plain HTTPS passes proxies better (strongest reason) | True in general [S Socket.IO, Spring], unquantified today, and not seen at the lab [M]. Overreach for a tool whose first user's networks all passed. [J] |
| Blind: receivers need "only an ordinary HTTP server, no frame parser to fuzz" | Wrong for Python: the ordinary server is `http.server`, which its own docs advise against [S]; `websockets` is the hardened choice and D57 already takes it. A body parser is a larger attack surface than a mature frame parser. [J] |
| Blind: no preflight with a simple request | Right: `POST` with an `ArrayBuffer` body and no custom headers is CORS-safelisted [S Fetch §2.2]. The kit's 63–78 ms cross-origin POSTs came from its own preflighted headers (`x-reach-token`, `content-type: application/octet-stream`) [M notes-D60.md, `reach.js` `postTest`], so the "3× slower" is mostly the kit's doing. |
| Blind: back-pressure "for free" | Only with one request in flight, which is the throughput problem of 2.2 item 3. The WebSocket window (2 MiB) bounds memory as well. [J] |
| Informed agent: "POST never failed" proves little | **Agree, and it is quantifiable.** 1 KiB every 60 s at 30–80 ms is in flight ~0.1 % of the time; ~90 path events over three tabs and three days [M] would hit ~0.1 POSTs: zero failures was expected whatever POST's real fragility. Also, Cloudflare's restarts close sockets with 1001 [M], while HTTP/2 lets a browser retry requests a server announces as unprocessed in `GOAWAY` [S RFC 9113 §6.8]; that likely hid restarts from the POSTs. [J] |
| Informed: one ordered connection should weigh heavily | **Disagree on the reason.** It weighs little because a binding can keep the core intact (2.6); its "idempotent `DATA` below `held`" is not needed: duplicates stop at the binding's reply cache, before the core. [J][S Noise §11.4] |
| Informed: shorten the `ACK`-stall limit to ~10 s | **Not yet.** The receiver fsyncs before each `ACK`; on Windows with Defender a 10 s stall is plausible and would cause reconnect storms. Measure the `ACK` interval's tail first (P6, P1). Add instead a sealed keep-alive so an idle dead link is found (2.6). [J] |
| Informed: limits per session, CORS on refusals, a second address helps a failed route more than a second transport | Agree [M notes-D60.md]; I go further in section 4, item 1. |

### 2.4 Security, per option

| | WebSocket (as protocol.md) | POST (binding in 2.6) |
| --- | --- | --- |
| Receiver parsers | One `GET` upgrade, no body; frames by `websockets` / tungstenite with a 65,535-byte cap. Must accept fragmented messages: intermediaries may refragment [S RFC 6455 §5.4] (the kit refuses them, `server.mjs` `parse`). | HTTP/1.1 requests with bodies behind Go proxies (cloudflared, tailscaled, Caddy), which normalise requests [J]; the receiver must still refuse `Content-Length` with `Transfer-Encoding`, repeated lengths and bodies over 1 MiB [S RFC 9112]. A second stack in Python [S]. |
| A stranger with the address | Opens sockets: costs a header check, then 1–32 key trials for message 1 (pure Python ~2 ms each [M] notes-M16.md); can fill unfinished-handshake slots and global rate limits (section 4, item 1). Reads and writes nothing without the token or `S`. | The same per request, plus body reads; no slot to hold, so less state to exhaust, but every request is parsed. |
| Replay, reordering | TCP order inside TLS; Noise counters; a replayed message 1 costs one X25519 and takes nothing over (protocol §6). | Retries carry identical bytes; the receiver answers a repeat of its last request from cache and refuses any other counter: replay by the path gets the cached answer, nothing more [S Noise §11.4 for explicit counters]. |
| Tunnel operator | Cloudflare ends TLS: sees the upgrade's headers, then frame sizes and timing. Funnel ends TLS on the owner's PC [S Tailscale Funnel]: Tailscale sees SNI, addresses, sizes, timing. Content sealed in both. | Cloudflare also sees each request's path and headers (and the binding id in clear) and counts requests. Same content protection. |
| CORS, `Origin` | No CORS. The receiver checks `Origin` and `Host` before `101` (any page may open a socket to any host [S RFC 6455 §10.2]). | Simple request: no preflight, but any page can send; the receiver checks `Origin` first and answers with `Access-Control-Allow-Origin` for the site, refusals included [M notes-D60.md]. |
| Browser policy | `connect-src … wss:`; narrowed at consent to `wss://host`. Note: by CSP3's scheme matching a `wss` source also matches `https` URLs [S CSP3 ED, WebKit 235873; read from a summary, not verbatim: measure, P5], so the hub's pre-consent policy already lets page code `fetch` any `https:` host. | The narrowing meta must allow `https://host` (implied by `wss://host` if P5 confirms). `lib/link/` gets its one `fetch` exception (policy E1 foresees it). |

**Downgrade:** with the binding of 2.6 both run the same Noise handshake and counters, so forcing POST gains an
attacker nothing; it must stay so (no weaker handshake "because POST"). [J]

### 2.5 Reliability, per option

| | WebSocket | POST |
| --- | --- | --- |
| Dead link, receiver side | Ping 20 s, close at 75 s (protocol §6); the kit saw 1006 losses noticed only by Pings [M]. | No request for 75 s ends the binding (the tab polls every 20 s when idle). |
| Dead link, tab side | No `ACK` progress for 30 s while data is unacknowledged; an idle dead socket is found only at the next data, and the banner's "last contact" goes stale. Fix: sealed `PING`/`PONG` (2.6). | Each request has a deadline (30 s). |
| Resume without loss or duplicates | `HAVE` + tail hash, `offset == held`: covers "stored, answer lost". | The same, plus the reply cache for a lost answer inside a binding. |
| Hidden tabs, workers | Both lived for days with the page's Web Lock; both die with a frozen or discarded tab [M notes-D60.md, findings.md]. A page socket died alone once while the worker's lived [M, one laptop sample]: measure (P1). | Same. |
| Back-pressure | Window of unacknowledged bytes (2 MiB). | One request in flight; batches give throughput. |
| Busy feed for days, catch-up | Route's rate. | Batched: near the route's rate; unbatched: too slow (2.2). |
| Route failure, Funnel outage | Both fail; a second route helps [M]. | Same. |
| Cloudflare restarts | 1001 closes: 4 of the 30 losses in 25 h over three tabs [M], resumed within seconds. | Likely invisible (GOAWAY retry) [J][S RFC 9113]. Cosmetic for this design. |
| Receiver's tunnel client restart (as a service on Linux or macOS, cloudflared checks for updates every 24 h and restarts with a new version; not on Windows [S Cloudflare run parameters]) | Close, resume. | Failed requests, retry. |

### 2.6 What protocol.md must change

- **§1 Conventions → "core" and "§1a WebSocket binding".** The core speaks of units, an ordered exactly-once channel,
  and abstract outcomes (protocol error, unknown key, spent, timeout, superseded, version, rate limit). The binding
  maps them to close codes; says a binary message may arrive fragmented and is reassembled to at most 65,535 bytes; a
  text message is a protocol error; `Host` and `Origin` are checked before `101`; no `permessage-deflate`.
- **§6 Keep-alive.** WebSocket Pings move to §1a. Add to the core `05 PING` (tab, empty) and `06 PONG` (receiver,
  empty): the tab sends `PING` on worker ticks after 30 s with nothing unacknowledged and closes if no `PONG` comes in
  15 s. It finds an idle dead link and keeps C5's "last contact" true.
- **§6 `held`.** Name the two counts: `next` (end of what this connection accepted) and `durable` (what `ACK` reports).
  `DATA` must start at `next`. `HAVE` reports `durable` only (flush before answering), so every number the receiver
  states is durable and the tab keeps every byte above its highest `ACK`.
- **§6 Rules, a loop guard.** The same protocol error at the same (id, offset) three times in a row: the tab stops the
  link, says so, keeps logging; home is alerted. Otherwise a receiver bug loops with back-off for days.
- **§7 Rejected resume (D71).** Count toward the 10 minutes only a message 2 that fails to verify or a 4401/4403;
  never a 4429, a 4408 or a close without a code. Keep retrying on those with back-off until the link's end.
- **§8 Limits.** "A handshake rate limit" becomes: per session id for key type 2 (the id is in the clear header, so a
  live session has its own budget a stranger cannot spend), per sender for key type 1 (the tunnel's
  `cf-connecting-ip` or `x-forwarded-for`, trusted only from loopback), and a global ceiling last, with a share
  reserved for known sessions. Dead tokens are tried only while the handshake rate is low (each try costs ~2 ms in pure
  Python [M]).
- **§9** adds the abstract names; **§10** adds a fragmented message, `PING`/`PONG`, the loop guard, a 4429 storm that
  must not end a session, and a stranger's flood during a resume.
- **New appendix B, POST binding (reserved, not built).** First request: the 16-byte header + message 1; answer:
  message 2 + a 16-byte binding id. Then each request: binding id (16) | first counter (8) | sealed units, each
  length-prefixed (2 bytes), at most 1 MiB; the answer: the receiver's sealed units in the same shape. One request in
  flight per binding; a retry sends identical bytes; the receiver keeps its last request's (first counter, length,
  answer) and answers a repeat from that cache without decrypting; any other counter is a protocol error. Idle poll
  every 20 s; the binding ends 75 s after the last request. Request: `POST /link`, `ArrayBuffer` body, no custom
  headers, `redirect: "error"` (C8); answer: `Access-Control-Allow-Origin` for the site, always. Status codes map to
  the abstract outcomes. The core and the vectors of §10 items 1–9 are unchanged. [J; S Noise §11.4]

### 2.7 What would change my answer

- A network the hub must serve that passes HTTPS but refuses WebSocket upgrades (the diagnosis of 2.1, or P7): build
  appendix B, in Rust first if Python cannot get a vetted HTTP parser.
- P1 showing WebSocket `ACK` stalls over 30 s while connected more than about once a day per tab, or losses that resume
  slowly, while batched POST shows none over the same days and route.
- Browsers starting to close or throttle sockets of hidden pages that hold a Web Lock (watch Chromium's release notes).

## 3. The reach test

### 3.1 Proposals, by value

| # | Question | Decision fed | Effort | Owner's part | Risk |
| --- | --- | --- | --- | --- | --- |
| P1 | Does the real data path deliver a busy feed byte-exact for days, over each binding and route, and how fast does it catch up? | O11, window and `ACK` numbers, the stall limit, D33, freeze of protocol.md | Large | Two tabs at the lab, hidden 24–72 h | Low with P2's fixes; data synthetic |
| P2 | Can the kit sit on a public address without exposing the owner or misleading the results? | The receiver's guard design; now: the owner's exposure | Small | End the current run; one restart | Lowers risk |
| P3 | Does resume hold through crashes, tunnel restarts, adapter loss, sleep at home? | Resume rules, state file, alerts, back-off | Medium | 2–3 evenings at home, admin PowerShell | Sleep and adapter tests cut remote access: home only |
| P4 | Do two routes fail independently, and does switching save a run? | A second address in the dialog (C3, E2) | Small | Part of P1's lab run | Two public names |
| P5 | Does `connect-src wss:` allow `https:` fetches? | E2's text, the narrowing meta, appendix B | Small | None (one PC, headless) | None |
| P6 | What do fsync and the state file's rename cost on Windows with Defender? | `ACK` cadence and stall limit, rename retries | Small | None (one PC) | None |
| P7 | Do other networks (company TLS inspection, another university, hotels, Safari) pass WebSocket, simple POST and the routes' domains? | Whether appendix B is ever built; the guide | Small kit, owner's time | Find people and networks | One guest token each |

### 3.2 P1: the link rehearsal (busy feed over the real data path)

**Answers** what neither transport test measured: the protocol under load, with durable `ACK`s and resume after
real drops. **Feeds** O11, the window and `ACK` cadence, the `ACK`-stall limit, D33, and the freeze.

**How.** A new folder `scripts/harness/log-hub/rehearsal/`, zero dependencies, reusing the Noise code of
`protocol/ref.mjs` (Node) and `protocol/wc.mjs` (Web Crypto):

- `rx.mjs`, the receiver stand-in: the kit's RFC 6455 code extended to accept fragmented messages, and appendix B's
  POST binding (`POST /link`). Key type 1 with a token typed at the lab, key type 2 with `S` (no kinds, no two-step
  commit, no alerts). `FILE`/`HAVE`/`DATA`/`ACK` with `next` and `durable`; append, `fsync` at least every second or
  1 MiB, then `ACK`; a disk cap (2 GB) in its own folder; P2's guards. It **verifies every byte**: the feed's content
  is a pure function of (seed, offset), so it recomputes each received range and counts lost, duplicated and corrupt
  bytes, and writes a one-line summary per minute.
- `feed.html` + `feed.js`: a worker generates lines (`offset, seq, text`) at a chosen rate (92 kB/s steady; or bursts)
  without storing them: any range above the highest `ACK` is regenerated on demand, so resume after any outage needs
  no journal. Options: `binding=ws|post`, `context=page|worker` (D33's A/B: the link on the page fed by the worker, or a
  `blob:` worker), the receiver address, and a second address (P4). The page holds the Web Lock and sends its results
  through the binding itself as `EVENT`s plus a final file.
- Recorded per hour: bytes durable; lost, duplicated, corrupt (must be 0); drops and why; resume time (close to first
  `ACK` after reopening); bytes sent twice per drop; `ACK` interval p50/p99/max; generation-to-`ACK` latency
  p50/p99/max on the page's own clock; catch-up rate after each outage; receiver CPU.

**Run.** One hour at home from a second device over the named tunnel; then at the lab two tabs (`ws`, `post`) hidden
with the lock, 24 h over the named Cloudflare route, 24 h over Funnel; ideally 72 h for "unattended runs supported"
(reviews.md). **Criteria:** zero lost, duplicated or corrupt bytes (hard); every drop resumed within 10 s of the path
returning; `ACK` stalls over 30 s while connected under one a day; catch-up at least 3× the feed rate on each route.
**Effort:** large (about 1,000–1,500 lines; it becomes the conformance suite's black-box driver). **Risk:** the stand-in
is public while it runs; the data are synthetic; token typed, never shown; disk capped.

### 3.3 P2: the kit's own security, and ending the idle run

What the scanners could reach [M notes-D60.md; `server.mjs`]: the page, `/ping`, and the limits. Without the token
they could not upload, but **they could break the experiment**: the rate limit is one count for the whole server
(`allowRequest`, 60 a second) and the socket cap is global (16, an unauthenticated socket holds a slot 10 s), so a
stranger at 60 requests a second, or 2 sockets a second, would make the owner's POSTs get 429 and reconnects get 503,
recorded as network failures. With the token (shown at `/hint` for the first 2 h with `--show-token`), `/results`
writes 16 MiB a request with no total cap: the owner's disk. `tailscale funnel --bg` (`live.mjs`) keeps Funnel on
across restarts until switched off, so any later program on port 8787 would be public if a session is not stopped
cleanly. The Funnel name is published for good in Certificate Transparency [S Tailscale HTTPS], which explains the
scanners within a day; the Cloudflare name, covered by the zone's certificate for first-level names [S Universal SSL],
drew about one bot a day [M]. The log keeps strangers' addresses and user agents without a limit.

**Change** (in `server.mjs`, `live.mjs`, checked by `test.mjs`): no token over the network (drop `/hint`'s token;
the owner reads it from the PC or a phone); rate and socket limits per sender (`cf-connecting-ip`, `x-forwarded-for`,
trusted only from `127.0.0.1`) with a reserved pool for authenticated sockets and 2 s to authenticate; `Host` limited
to the routes and `localhost` (421 otherwise); `Origin` limited to the routes; `/results` capped (500 MB, 1,000
files); strangers' addresses cut to /24 and the log of them deleted after 30 days; `tailscale funnel status` checked
at start and stop; a random subdomain instead of `reachtest`. Keep a per-path count of what scanners asked: the 316
WordPress and 272 secrets requests [M] become inputs for the receivers' guard tests. **End the current run** after its
next reading: its rates are known (about 10 socket losses a day per tab, POSTs too sparse to fail), and each day adds
only exposure. [J] **Criterion:** `test.mjs` shows a stranger at 200 requests a second and 16 silent sockets do not
stop an authenticated tab, and the token is in no answer.

### 3.4 P3: fault injection at home

**Answers** whether resume and the state rules hold when things break on the receiver's side; **feeds** §6–§8, the
back-off, the alerts. A `faults.mjs` beside P1's receiver runs a schedule and logs exact times:

- **Crash points** in `rx.mjs` (`RX_CRASH=after-write|after-fsync|after-log|before-ack` with a probability; a runner
  restarts it): the case "stored, answer lost" and the start-up trim of §8.
- `Restart-Service cloudflared`; kill and restart a quick tunnel (a new address: the second-address case);
  `tailscale funnel --https=443 off` then on.
- `Disable-NetAdapter` for 30 s, 5 min and 30 min, then `Enable-NetAdapter` (admin).
- Receiver PC asleep 2 and 20 minutes (a wake timer from a scheduled task).

The tab runs P1's feed from a second device at home (a laptop on a phone hotspot, toggled for path loss). **Criteria:**
zero loss or duplication; resume within 10 s of the path returning (within the back-off's step after sleep); no
session stranded; the tab gives up only by §7's rules. **Effort:** medium. **Owner:** admin PowerShell, 2–3 evenings.
**Risk:** adapter and sleep tests cut AnyDesk: never from the lab.

### 3.5 P4: a second route

Both routes to one receiver (named Cloudflare and Funnel, or two Cloudflare names); P1's page switches after three
failed opens in 60 s and back after 30 minutes. Over P1's days it shows whether outages overlap (the Funnel outage of
10 h 40 min while Cloudflare recovered in seconds [M]). **Feeds** whether the consent dialog may name a second address
(C3 shows both; the narrowing meta names both) and the guide's advice. Effort small; risk: two public names.

### 3.6 P5: does `wss:` admit `https:`?

The pattern of `csp/run.mjs`, headless, three browsers, `https://127.0.0.1` on two ports: with `connect-src 'self'
wss:`, does `fetch` to the other port's `https:` pass? With a narrowing `wss://127.0.0.1:<p>`, does `https://…:<p>`
pass, and does an `https:` source admit `wss:`? **Feeds** E2's wording (policy.md says the hub "adds `wss:` only"),
the narrowing meta, appendix B. Minutes; no risk.

### 3.7 P6: durability costs on the receiver's PCs

Append 32 KiB and fsync, at 92 kB/s and flat out, 10 minutes each, in Node and Python; the state file's temporary file
and rename 10,000 times with Defender on, counting refused renames and retries. Record p50/p99/max. **Feeds** the
`ACK` cadence, the `ACK`-stall limit, §8's retry. One PC, no install, no risk.

### 3.8 P7: other networks and Safari

A two-minute "reach check" mode of the kit: WebSocket, a simple POST (no custom headers), a preflighted POST and
`/ping` on each route, and the protocol each request used (Resource Timing's `nextHopProtocol`, which `extra.js`
already collects: HTTP/1.1 towards a Cloudflare name hints at an intercepting proxy [J]). `live.mjs --guest <name>`
prints a token valid one day with its own small quota. Networks: a company with TLS inspection, another university,
a hotel, other mobile carriers, and Safari on the planned iPhone. **Criterion:** any network that passes HTTPS but not
WebSocket is the trigger of 2.7. Risk: one guest token each, limited.

### 3.9 Where each lesson can be learnt

- **One PC:** P5, P6, P3's crash points, P1's correctness (byte checks, resume), the guards of P2.
- **The lab:** hidden tabs on the lab PC under its own policies, the lab path's events over days, P1's long run, P4.
- **Other networks:** proxies, TLS inspection, domain categories, Safari (P7).

### 3.10 What the kit records that misleads or goes unused

- "POSTs never failed": true and nearly uninformative (2.3).
- Throughput: both tests stop-and-wait at 64 KiB, POST with preflights caused by the kit's own headers (`reach.js`
  `postTest`, `wsTest`). Neither is the protocol's mode (a window, or batched simple requests).
- Pong gaps of idle sockets say nothing about sockets carrying data; the kit acknowledges on receipt, not after a
  durable write, so its round trips leave out fsync.
- The global limits make a stranger's flood look like a network failure (3.3).
- README's "Limits" says 20 requests a second; the code allows 60.
- More days of the same idle run.

## 4. The foundation

1. **A stranger can end an unattended run.** The receiver's name is public (CT for Funnel [S]; DNS for any name), and
   scanners came within a day [M]. Protocol §8's handshake limit is unspecified and behind a tunnel cannot be per
   address [M]; §7 gives up after 10 minutes of rejections (D71), and a 4429 before `WELCOME` counts as one. Flood the
   receiver for ten minutes and the lab tab shows "new consent needed" until someone at the lab clicks. Fix in 2.6
   (§7, §8). [J]
2. **The receiver's front door.** Use a random subdomain of the own domain (covered by the zone's certificate, so not
   published in CT [S]) on the named tunnel, plus a Cloudflare WAF custom rule that lets only `Origin:
   https://yotasage.github.io` and the link's path through [S WAF custom rules], so scanners stop at Cloudflare. The
   guide says Funnel publishes the machine's name for good [S]. The receiver serves nothing but its fixed paths [M].
3. **Busy feeds against D73.** 10 GiB per token at 92 kB/s lasts 32 h; the receiver writes about 8 GB a day; the
   lab's OPFS holds the backlog of any outage (a weekend at 92 kB/s is 21 GB). Decide quotas from the feed (3.1's
   question for the owner), and let the hub show backlog and time left to catch up (the owner's rule that every wait
   is shown). [J]
4. **Python's HTTP surface stays "`GET` only, no bodies"** as a written rule of the receiver (2.2). [J]
5. **Dead-token trials as CPU load.** Up to 16 live + 16 dead keys at ~2 ms each in pure Python [M notes-M16.md]: a
   garbage message 1 can cost 64 ms. Cap the dead list's tries under load (2.6). [J]
6. **D33 is unproven where it matters.** One laptop lost its page socket while the worker's lived [M]. A `blob:` worker
   started after the narrowing meta keeps E2's guarantee (M17 [M]); P1's A/B settles it. [J]
7. **Lab PCs' own policies** (logout after idle, profile cleanup at logout, limits on AppData) can end a run before any
   browser does; record them per PC in `lab-setup`-style notes, and keep "unattended runs supported" gated on P1's
   72 h run, as reviews.md already says. [J]

## 5. Open questions for the owner

1. **O11:** WebSocket only, with the POST binding written as appendix B and not built? *Recommended: yes.*
2. **Freeze after the rehearsal:** build P1 (with P2 first), take its corrections into protocol.md, then freeze?
   *Recommended: yes; the freeze waits about two weeks more but is made on measured behaviour.*
3. **Quotas for busy feeds:** keep D73's 10 GiB per token, or set it at home with a default from the feed (for
   example 100 GiB for kinds `B` and `C`, a warning at 80 %)? *Recommended: the latter.*
4. **A second receiver address** in the consent dialog, both named and narrowed? *Recommended: decide after P4; build
   it if outages do not overlap.*
5. **End the current public run** after its next reading? *Recommended: yes.*
6. **The receiver's name:** a random subdomain on `yotasage.com` with a WAF rule, Funnel only as a second route?
   *Recommended: yes.*
7. **Giving up (D71):** count only verified rejections toward the 10 minutes? *Recommended: yes.*

## 6. Sources and files read

**Public sources** (read 2026-12-17 through search and a fetch agent; the RFCs are cited from their text as I know it,
not re-read today; the CSP rule was read from a summary of the draft and a WebKit bug's quote, not verbatim):

- CSP Level 3, Editor's Draft (scheme-part matching; §1.3 on insecure schemes matching secure ones):
  https://w3c.github.io/webappsec-csp/ ; WebKit bug 235873 quoting the rule: https://bugs.webkit.org/show_bug.cgi?id=235873
- Fetch Standard, CORS-safelisted methods and request headers: https://fetch.spec.whatwg.org/
- RFC 6455 (§5.4 fragmentation by intermediaries, §10.2 Origin): https://www.rfc-editor.org/rfc/rfc6455
- RFC 9112 §6.3 (`Content-Length` with `Transfer-Encoding`): https://www.rfc-editor.org/rfc/rfc9112#section-6.3
- RFC 9113 §6.8 (GOAWAY, unprocessed streams may be retried): https://www.rfc-editor.org/rfc/rfc9113#section-6.8
- Noise Protocol Framework, §11.4 out-of-order transport messages: https://noiseprotocol.org/noise.html
- Python `http.server` warning: https://docs.python.org/3/library/http.server.html
- `websockets` FAQ (minimal HTTP; run a separate server for more): https://websockets.readthedocs.io/en/16.0/faq/server.html ;
  the "unsupported HTTP method; expected GET" error in practice: https://community.render.com/t/python-websocket-server-failing-to-start/38214
- Cloudflare WebSockets (restarts terminate sockets; idle timeout unstated): https://developers.cloudflare.com/network/websockets/
- Cloudflare Universal SSL (apex and first-level subdomains): https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/
- Cloudflare Tunnel run parameters (autoupdate, not on Windows): https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/
- Cloudflare WAF custom rules: https://developers.cloudflare.com/waf/custom-rules/ (not read today; check the Free
  plan's rule count)
- Tailscale Funnel (ports 443, 8443, 10000; bandwidth limits; TLS ends on the device): https://tailscale.com/kb/1223/funnel
- Tailscale HTTPS (machine names in the public CT ledger): https://tailscale.com/kb/1153/enabling-https
- Squid `http_upgrade_request_protocols`: https://www.squid-cache.org/Doc/config/http_upgrade_request_protocols/
- Socket.IO, how it works (long-polling fallback): https://socket.io/docs/v4/how-it-works/ ; Spring, SockJS fallback:
  https://docs.spring.io/spring-framework/reference/web/websocket/fallback.html

**Repository files read** (worktree `E:\repos\yotasage-log-hub`, branch `log-hub`): `CLAUDE.md` (the sections named in
the brief); `docs/log-hub/review-brief.md`, `plan.md` (whole, by ranges), `protocol.md`, `research-o11.md`,
`notes-D60.md`, `findings.md`, `reviews.md` (§ accepted block, O11, second-round O11, what still blocks, fourth round),
`research-network.md` (Cloudflare, §7), `measurements.md` (headings), `notes-M16.md` and `notes-M17.md` (searched);
`docs/connections/policy.md`; `scripts/harness/log-hub/reach/README.md`, `GUIDE.md`, `server.mjs` (lines 100–780),
`reach.js` (`postTest`, `wsTest`, outline), `extra.js` and `live.mjs` (searched); `scripts/harness/log-hub/protocol/`
(listing and outline).
