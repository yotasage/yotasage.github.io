# Log hub: decisions after the transport reviews (owner, 2026-12-18)

Part of [plan.md](plan.md) (D1–D86 are there; plan.md is near the 40 kB budget, so decisions from D87 on are here).
The evidence: [notes-D60.md](notes-D60.md) (the reach test), [research-o11.md](research-o11.md) (four
recommendations on O11 compared), [review-o11-gemini.md](review-o11-gemini.md) and
[review-o11-opus.md](review-o11-opus.md) (the two independent reviews, with the proposals P1–P7 named below).

| # | Decision |
| --- | --- |
| D87 | **O11 is answered: WebSocket only in version 1** (as both reviews recommended). protocol.md is split into a transport-free core and a WebSocket binding, and gets a **POST binding as a reserved appendix, written but not built** (one request in flight, identical bytes on retry, a one-entry reply cache at the receiver, a plain body with no custom headers so no preflight), so a later POST needs no change to the core. Built only when a network that passes HTTPS but refuses WebSocket is seen; until then the hub diagnoses that case and says so (three failed opens within 60 s while the receiver answers over HTTPS). Also from the reviews, both agreeing: the `ACK`-stall limit stays 30 s, and a sealed `PING`/`PONG` lets the tab find an idle dead link. |
| D88 | **The long reach run is ended** (2026-12-18 00:05; 76 hours) and its token retired: the kit's `/hint` gave the token to anyone during a `--show-token` session's first two hours (two unknown addresses loaded the page then on 2026-12-14; none ever opened a socket or sent results). |
| D89 | **The freeze of protocol.md waits for measured behaviour**, in this order: (1) **the kit's own security** (P2: no token over the network, limits per sender with a share kept for authenticated tabs, `Host` and `Origin` lists, CORS on every answer, caps on disk and request bodies, strangers' addresses kept short); (2) **the link rehearsal** (P1: the protocol's real data path, Noise, a window, durable writes and resume, carrying a busy feed whose every byte the receiver checks, hidden at the lab for days, over both routes and both bindings); (3) **fault injection at home** (P3: receiver crashes including "stored, answer lost", tunnel client restarts, the network adapter off, the receiver PC asleep; never started over AnyDesk); with them the small checks P5 (does CSP's `wss:` admit `https:`) and P6 (fsync and rename costs with Defender). Then the corrections go into protocol.md and it is frozen. |
| D90 | **Both routes stay under test** (owner): the named Cloudflare tunnel and **Tailscale Funnel** are both measured in the rehearsal and the fault tests, so the guide can give visitors the facts to choose how they log remotely: each route's rate, outages and recovery (Funnel stayed down 10 h 40 min while Cloudflare recovered in seconds, notes-D60.md), and that a Funnel name is published for good in Certificate Transparency logs and drew scanners within a day, while a Cloudflare subdomain of an own zone is not listed there. The owner's own receiver uses a random subdomain of `yotasage.com` on the named tunnel with a Cloudflare WAF rule that lets only the site's origin and the link's path through. A **second receiver address** in the consent dialog (P4) is decided after the rehearsal shows whether the two routes' outages overlap. |
| D91 | **Giving up and quotas.** Only a verified rejection (message 2 that fails to verify, an unknown or spent key) counts toward the 10 minutes after which the tab asks for new consent (D71); a refusal for load, a timeout or a close without a code never does, so a stranger flooding the receiver cannot end a run. Handshake limits are per session and per sender, never one global count. **The quota per token (D73's 10 GiB) is set by the person who sets up the receiver**, with a default from the expected feed and a warning near the end; the hub shows the backlog and the time left to catch up. **The test runs of the coming weeks have no quota**; their receiver stand-in checks every byte against the feed and keeps only a capped rolling window on disk. |

## Points from the reviews kept for their step

- Before the hub (step 3): the engine's `blob:` worker starts before consent while the page allows `wss:`, and (M17)
  keeps that after consent and Stop: strip the network functions in its `blob:` preamble (review-o11-gemini.md §4.1).
- Before L8: the journal's link state needs the receiver's `run` with `acked`; CSV fields must not carry raw line
  breaks (the tail hash relies on `\n` ending a record); `EVENT closed` only after all `DATA` up to the size.
- Before L0: the serial monitor's JS budget has 0.6 kB left (engine-steps.md §5).
- Before step 5: the receiver's count log needs torn-write recovery; OPFS full during a long outage needs a defined
  pause and banner; the Rust build's `Unicode-3.0` licence (`unicode-ident`) needs the owner's decision.
- The guide states unverified points as risks with their outcome for the visitor (D85).
- The named tunnel's route `reachtest.yotasage.com` → `http://localhost:8787` is **kept for now** (owner, 2026-12-18):
  anything that listens on port 8787 on the owner's PC is public through it, so no other program is started on that
  port; the random subdomain of D90 is made when the rehearsal runs.
