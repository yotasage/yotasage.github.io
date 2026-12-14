# Log hub: what the step-1 measurements mean for the design

Part of the [Log hub plan](plan.md). One line per consequence, by the decision it touches, with the notes that hold the
numbers; the list of measurements and what is left is in [measurements.md](measurements.md). Written 2026-12-14 by the
coordinator from the notes; a step that builds the part reads the notes named. "Edge" results of M1–M6 are from
profiles that may have been signed in (measurements.md); M2's Edge run was repeated signed out, with the same picture,
and on a quiet PC (2026-12-14), where Edge discarded nothing.

## Tab to tab (D3, D10, D38, D46)

- `BroadcastChannel` loses, doubles and reorders nothing within a source, on the page and in a worker, also behind a
  hub busy for 30 s and with over a million messages queued. Between sources the order is good to a few milliseconds
  only: the hub orders by the sources' stamps, never by arrival ([notes-M1.md](notes-M1.md)).
- A stalled hub's queue grows in the browser's memory (2 kB a small message in Chromium, 6.5 kB in Firefox) and
  nothing tells the source: a source sends its lines in batches, one message a tick, and pauses when the hub's
  heartbeat is overdue (notes-M1.md).
- The lock `loghub-alive` is released within milliseconds when the hub closes, is killed, navigates away or is
  discarded, so a source's pending request is a good "the hub is gone" signal. A **frozen** hub keeps the lock: only
  the heartbeat shows that ([notes-M2.md](notes-M2.md)).
- A frozen tab's page still receives messages, its worker does not until the resume, then all of them in order: with
  the engine in the worker, a frozen hub logs late, not wrongly (notes-M2.md).
- A hidden page's timers run once a minute or worse; worker timers and message receipt go on: timed actions on worker
  ticks (D59, D70) is confirmed (notes-M2.md).
- The hub can come back as a new load (`document.wasDiscarded` in Edge and Chrome; Firefox has no such property and
  shows a gap in the numbers): the source's buffer and the catch-up request must cover a reloaded hub (D10, D48).

## Staying loaded (R6, D22, D58; open question O18)

- The lock or the notification permission each stopped Edge's sleeping-tab freeze (at 900 s by default), **but only
  a lock held by the page**: taken in the hub's worker it was granted and the hub froze all the same (three runs of
  three). The hub takes `loghub-alive` on its page.
- On a busy PC the lock did **not** stop Edge from discarding a background-tab hub (three runs of three, after 58 s
  to 8 minutes, signed in or out); on a quiet PC the same tab lived 20 minutes, and CPU load alone (100 %, 10 minutes)
  discarded nothing, so the trigger is likely memory pressure, not proven. The permission kept every hub loaded, and
  so did a window of its own (minimised or covered) for a lock holder. Chrome and Firefox discarded nothing in 20
  minutes, busy or quiet (notes-M2.md).
- Edge's "Always keep these sites active" list (Settings, System and performance) stopped the sleeping-tab freeze for
  hubs with neither lock nor permission; pinning the tab did not. A line for the guide (D58); whether either stops a
  discard is not known.
- Hidden hubs on a quiet PC receive as fast as visible ones (0.1–0.4 ms p50, 55 ms at most). On a starved CPU the
  latency of a background hub grows to minutes while nothing is lost: show the hub's lag (newest stamp against the
  clock) rather than assume it is small.
- With the permission a proactive discard is refused in Edge and Chrome; the lock alone does not refuse it. **An
  urgent (memory-pressure) discard is refused by Edge with the permission but carried out by Chrome**, and Firefox's
  tab unloader weighs neither lock nor permission (3 runs each, [notes-M3.md](notes-M3.md)): no setting the site can
  ask for keeps a hub loaded everywhere, so a reloaded hub stays a case the buffer must cover (D10). Chrome's Memory
  Saver, confirmed at "Maximum", left hubs alone for 20 minutes.
- A source's pending request for `loghub-alive` counts as "holding Web Lock" on the discards pages of Edge and Chrome,
  and Edge's sleeping tabs did not freeze such a tab (3 runs; notes-M3.md): waiting for the hub's lock also keeps a
  hidden source from sleeping in Edge.

## Visible while on (D22)

- Banner, title marker and icon work while hidden in the three browsers: the title reaches the tab strip in under
  20 ms and the taskbar in about 0.2 s ([notes-M10.md](notes-M10.md)).
- Notifications are an extra: **Edge shows no prompt, even in a click** (a quiet request that answers `default`; the
  visitor allows them from the address bar), Firefox prompts only in a click, Chrome always. After a denial all
  answer `denied` at once. Never await `requestPermission()` without a time limit: a second request in Edge stayed
  pending.

## Storage (D39, R7)

- `persist()` is quiet only in Chromium (`false` in a fresh profile, `true` once notifications are allowed). Firefox
  shows a prompt: call it in the start click with a line saying why, and never wait for its answer before the
  journal starts (notes-M10.md).
- Show `usage`, never a share of the quota: `estimate()` reports usage + 10 GiB in Chromium whatever the disk. The
  limit is found by a failed write (`QuotaExceededError`).
- Guest and private windows lose everything at close: warn at the start. Firefox private windows have no OPFS: say so
  and keep the journal in memory.

## The token field (D50, D72, C7)

- `spellcheck="false"` is required, with `autocomplete="off"`: without it Edge's Microsoft Editor and Chrome's
  enhanced spell check, when a visitor has them on, send what is typed to Microsoft or Google; with it nothing was
  sent (notes-M10.md).

## Reaching the receiver, and the bench's helper (D17, C3; bench D2, D5)

- A receiver at a **public address** gets no browser prompt: a Cloudflare quick tunnel connected from https in Chrome,
  Edge and Firefox with no prompt, even with local network access denied. D17's routes stand (Funnel and an own
  domain with a public address are expected the same, not measured) ([notes-M11.md](notes-M11.md)).
- **Measured from the lab on 2026-12-14 (D60, [notes-D60.md](notes-D60.md))**: a named Cloudflare tunnel on the
  owner's domain, Tailscale Funnel and a quick tunnel all connected from Edge, Chrome and Firefox with no prompt, from
  a page at another origin too, with WebSocket and with POST. Through Cloudflare a WebSocket round trip took 27 ms at
  about 19 Mbit/s, cross-origin or not; a cross-origin POST took 63–78 ms at 6–8 Mbit/s (the preflight) against
  35–42 ms same origin. Funnel was three to five times slower (70–170 ms, 3–7 Mbit/s), still enough for live logs.
- **Hidden for 32 minutes over a real route**, both sockets stayed open and no POST failed in Chrome and Firefox,
  with or without the lock, and in Edge with the page's lock. **Edge without the lock froze the tab 900 s after it
  was hidden, its worker included**, and both sockets were dead at the resume; the server noticed nothing until then.
  Chrome and Edge slow a hidden page's timer to once a minute, never the worker's.
- For the receiver: a refusal (rate limit, bad token) must carry the CORS headers, or a cross-origin page sees only
  "Failed to fetch"; and a limit per remote address means nothing behind a tunnel, where every request comes from
  `127.0.0.1`.
- A receiver on the **LAN or the tailnet always prompts** ("Access other devices on your local network"), in all
  three, by IP, by a name that resolves to it (the check is on the connected address) and through `tailscale serve`
  (100.64.0.0/10 is local network). Where the guide mentions them it says a browser prompt follows, separate from the
  hub's own consent (C3), and that a denial makes the connection fail at once with no further prompt.
- Only **`wss://`** for a receiver: `ws://` to a name is mixed content everywhere, and Firefox refuses `ws://` to a LAN
  address even with the permission.
- Bench helper on `127.0.0.1`: **Firefox prompts too** ("Access other apps and services on this device"), not only
  Chrome and Edge; plain `ws://127.0.0.1` and `http://127.0.0.1` from https are allowed after that prompt in all three
  (no certificate needed). Loopback and local network are separate permissions, so a page that uses both asks twice.

## The receiver's crypto (D56, D59; M16)

- Every path gives the same bytes on the shared vectors: Python with `cryptography`, pure Python, Rust and Web Crypto
  on the page and in a worker ([notes-M16.md](notes-M16.md)). With `cryptography`, in Rust and in a worker the crypto
  is never the limit (1–10 GB/s at 32 KiB).
- The pure-Python fallback carries about 1.1 MB/s of `DATA` on a fast PC (a slow laptop maybe a third), costs 5.8 ms
  per handshake and about 2 ms per key tried in the §4 search, and is not constant-time: enough for live logs, slow for
  catching up megabytes after an outage. The receiver should say when it runs on the fallback and suggest
  `pip install cryptography`.
- `cryptography`'s X25519 raises `ValueError` on a low-order point rather than returning zeros; the receiver maps any
  X25519 error to "rejected", as the tab does.

## The security policy (D64, D70, D76, D80; policy E1, E2)

- Already taken into the plan's rows and [../connections/policy.md](../connections/policy.md): the hub's probe for
  its strict policy, the post-build meta that is never edited, `blob:` workers of the hub started only after the
  consent's narrowing, full page loads into and out of the hub ([notes-M17.md](notes-M17.md)); the start helper for
  `blob:` workers under Turbopack, occt and the FDTD worker as URL workers, the theme script inline
  ([notes-M21.md](notes-M21.md)).
