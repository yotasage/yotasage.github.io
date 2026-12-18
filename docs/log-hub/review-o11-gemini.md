# Independent Review: Log Hub Transport (O11), Reach Test, and Foundation

Reviewer: Gemini 4 Neon (`E:\repos\yotasage-log-hub`, branch `log-hub`, 2026-12-17).
Labels: **[M]** measured in this repo (notes file named), **[S]** public primary source (URL in §6), **[J]** judgement.

## 1. Summary

- **O11:** Build **WebSocket (`wss:`) only** in v1, keep `protocol.md`'s core strict (`offset == held`, sequential Noise nonces), add a sealed idle heartbeat so the lab tab catches dead idle sockets, and reserve a transport-layer HTTP `POST` envelope in `protocol.md` without building a fallback in v1 **[J]**.
- **Top three reach-test proposals:**
  1. **Busy-feed soak** (92 kB/s steady + 20 MiB burst, Web Crypto AES-GCM, 32 KiB chunks, 2 MiB WS window vs simple no-preflight `text/plain` POST, driven from the **page** on worker ticks) to settle O11 and Funnel's sustained ceiling **[J]**.
  2. **Kit security & bug fixes** — fix `server.mjs`'s CORS-missing `429`/`400`, isolate unauthenticated scanner limits/sockets from lab tabs, cap `/results` disk writes, drop/restrict `--show-token` (`/hint` reflects any `Origin`), and move `extra.js`'s `relink`/`probe`/`autoDue` timers off the throttled page thread **[M: `server.mjs`, `extra.js`, `notes-D60.md`]**.
  3. **Fault-injection drills** (receiver `SIGKILL` mid-handshake and post-`fsync`/pre-`ACK`, `cloudflared` restart, silent blackhole proxy, local PC sleep/wake), mostly runnable on one PC **[J]**.
- **Most important Task C finding:** On `/log-hub/main`, the logging-engine `blob:` worker starts *before* consent, so per M17 it keeps wildcard `connect-src ... wss:` after consent and Stop; strip network APIs on `WorkerGlobalScope.prototype` in its `blob:` preamble, and fix three `protocol.md`/L8 mismatches (per-run `acked`, CSV newlines, `EVENT closed` ordering) before steps 2–4 **[M: `notes-M17.md`, `engine-steps.md`][J]**.

---

## 2. O11: WebSocket or HTTPS POST

### Recommendation and switch rule

**Build WebSocket (`wss:`) only in version 1.** Do not build POST or a dual-transport fallback in v1 **[J]**.

Split `protocol.md` into a transport-agnostic core (token, Noise `NNpsk0`, sealed messages, file state machine), a **WebSocket binding (§1a)**, and a **reserved HTTP POST envelope (§1b)** so adding POST later never reopens the crypto or state core **[J]**.

**Switch rule (only if POST fallback is ever built in v2+):** Never probe an unauthenticated `GET /ping` (adds a scanner fingerprint and lets a path attacker force downgrade by dropping upgrades) **[J]**. Stay on WebSocket unless **3 consecutive handshakes fail before `101 Switching Protocols` within 60 s** (never switch because an open socket dropped — Cloudflare `1001` restarts are routine **[M: `notes-D60.md`]**); then try an authenticated Noise Message 1 POST directly; retry WebSocket once on the next reconnect after ≥ 15 min **[J]**.

### Reasons ranked by weight

1. **Security surface across both receivers and policy E1/E2/C8 [Highest].**
   - *Browser:* WebSocket-only keeps `/log-hub/main`'s pre-consent CSP at `connect-src 'self' blob: data: wss:` (no arbitrary `https:`) and leaves E1's D66 ban on absolute-URL `fetch`/`XHR` **absolute** (`policy.md` E1–E2) **[M: `notes-M17.md`][J]**. Browser WebSockets enforce `redirect: "error"` by spec (no `3xx`, matching C8) **[S: WHATWG Fetch]**, whereas `fetch()` defaults to `redirect: "follow"`. WebSocket checks only `Host` + `Origin` before `101` **[S: RFC 6455 §4.2]**, needing no CORS headers.
   - *Receivers (Python & Rust):* HTTP/1.1 body framing (`Content-Length` vs `Transfer-Encoding`) on persistent proxy links is the classic request-smuggling surface **[S: RFC 9112 §6.3]**. Python's stdlib `http.server` warns *"not recommended for production. It only implements basic security checks"* **[S: Python `http.server`]**, while `uvicorn`/`aiohttp` bring compiled deps (Smart App Control risk, D57) **[M: `research-network.md`]**. With WebSocket, `websockets` (zero deps, pure-Python fallback, BSD-3 **[S: `websockets`]**) and Rust `tungstenite` (`accept_hdr_with_config`, `max_message_size` **[S: `tungstenite`]**) parse **one bodyless `GET /ws` upgrade** (rejecting `CL`/`TE`) and fixed binary frames ≤ 65,535 B without `permessage-deflate` (`protocol.md` §1) **[J]**.
2. **Protocol correctness and audit cost [High].**
   - `protocol.md` survived four reviews and M16 verification across four implementations by using one ordered stream: sequential 64-bit Noise nonces, connection-scoped `FILE`/`HAVE`, strict `offset == held` (`4400` catches desync bugs), batched 1 s/1 MiB `fsync` + `ACK`, and immediate receiver `BYE` **[M: `reviews.md`, `notes-M16.md`]**.
   - Over POST, a lost HTTP `200` after decryption desyncs Noise's implicit nonce counter unless you add explicit nonces + replay window **[S: Noise §11.4]** and idempotent `CONFIRM`/`FILE`/`DATA`/`EVENT`/`BYE` (weakening `offset == held`), or build a transport-level `(conn_id, req_seq)` envelope, server handshake table, and 1-slot reply cache in **three** codebases **[J]**.
3. **Busy-feed headroom and Funnel latency [Medium-High].**
   - Stop-and-wait 64 KiB WS beat POST on every route in D60: 18.7–19.8 vs 6.4–13.8 Mbit/s (named CF), 2.9–7.1 vs 1.6–4.1 Mbit/s (Funnel) **[M: `notes-D60.md`]**. A 2 MiB window decouples RTT and `fsync` from sending **[J]**.
   - Over Funnel (129–307 ms POST median, 2 s post-pause spikes **[M: `notes-D60.md`]**, unpublished relay caps **[S: Tailscale Funnel]**), stop-and-wait 32 KiB `DATA` POSTs yield ~106 kB/s *before* per-POST `fsync` — almost no headroom above 92 kB/s or for outage catch-up. Batching 128–256 KiB adds framing/retry cost; pipelining 4 POSTs breaks Noise order under H2/H3 reordering **[J]**.
4. **Cloudflare restarts vs route outages [Medium].**
   - Cloudflare dropped idle WebSockets 9–12×/day/tab (`1001` "CloudFlare WebSocket proxy restarting" + silent `1006`), reopening in 64–125 ms (~20 s during NIC failover) **[M: `notes-D60.md`][S: Cloudflare WebSockets]**. Because `HAVE` resume is mandatory anyway, ~10 resumes/day cost 1–3 s/day and keep recovery exercised **[J]**. During Funnel's 10 h 40 min outage (I225-V NIC fault), POSTs failed 21/21 times too **[M: `notes-D60.md`]**; only a backup URL survives a dead route **[J]**.
5. **Corporate/university WS-blocking risk [Low for owner, Medium for corporate users].**
   - Non-MITM proxies tunnel `CONNECT host:443` opaquely and **cannot tell `wss:` from `https:` POST** **[S: RFC 6455 §1.1, RFC 9110 §9.3.6]**. Selective WS blocking requires a **TLS-inspecting (MITM) proxy** rejecting `Upgrade: websocket` or breaking HTTP/2 Extended `CONNECT` **[S: RFC 8441]**. University labs rarely MITM TLS (NTNU passed all 3 routes **[M: `notes-D60.md`]**); corporate MITM networks often also block `*.trycloudflare.com`, `*.ts.net`, personal domains, and Web Serial/WebUSB **[J]**. Per `CLAUDE.md`, v1 should not pay a permanent security tax for an unobserved proxy **[J]**.

### Verdict on the two previous agents

- **Agent 1 (without findings — POST only):**
  - *Right:* `Content-Type: text/plain` with no custom headers is a CORS simple request (**0 preflights**), bypassing `Access-Control-Max-Age` caps (Chromium 2 h, Firefox 24 h) **[S: MDN CORS, MDN `Access-Control-Max-Age`]**; per-POST `AbortController` timeouts catch dead paths; corporate MITM proxies break WS more often than POST **[J]**.
  - *Wrong/overreach:* Put `fetch` in the **worker** (breaks D33/M17 **[M: `notes-M17.md`]**); called HTTP server "no frame parser to fuzz" (backwards: HTTP/1.1 smuggling is worse and Python `http.server` is unfit **[S: Python `http.server`, RFC 9112 §6.3]**); "up to 4 in flight" breaks Noise nonces & `offset == held` **[S: Noise §11.4]**; ignored Funnel's 307 ms RTT + `fsync` + 32 KiB chunks; ignored receiver `BYE` and D58 silence detection while idle **[J]**.
- **Agent 2 (with findings — WebSocket only, POST reserved):**
  - *Right:* Showed **"3,200 POSTs never failed" proves little** — 1 KiB/60 s (`reach.html:136`, `reach.js:9`) is **17 B/s** (**5,400× below** 92 kB/s) and in flight **~0.08%** of the time (~50 ms/60 s), missing 20 s failovers by luck while failing 21/21 times during Funnel's outage **[M: `notes-D60.md`][J]**. Right on audit cost, CORS/CSP cleanliness, and cheap reconnects.
  - *Wrong/overreach:* (1) **Cutting `ACK`-stall to ~10 s is unsafe:** Funnel wake spikes (2 s **[M: `notes-D60.md`]**) + pure-Python decrypt (~1.1 MB/s Ryzen 9, ~0.35 MB/s slow laptop → 2–6 s/2 MiB **[M: `notes-M16.md`]**) + 1 s `fsync` + busy-PC jitter **[M: `notes-M2.md`]** risk reconnect loops; keep **30 s** **[J]**. (2) **Missed idle half-open tab blind spot:** browsers answer RFC 6455 Pings invisibly with no JS event **[S: WHATWG WebSockets]**, so on an idle dead socket the receiver closes at 75 s while the lab banner stays green indefinitely **[J]**. (3) **Idempotent `DATA` in core weakens v1** and misses lost replies to `CONFIRM`/`FILE`/`EVENT`/`BYE` **[J]**. (4) **Fallback probed unauthenticated `GET /ping`**, adding a scanner fingerprint and downgrade vector **[J]**.

### Security and reliability by option

| Axis | WebSocket only (recommended) | POST only | Both (WS + POST) |
|---|---|---|---|
| **CSP (E2) & E1** | `wss:` only; zero `fetch` exceptions; `redirect: "error"` built in **[S: WHATWG Fetch]** | Opens `https:` pre-consent + E1 `fetch` hole; must enforce `redirect: 'error'` **[J]** | Opens both + E1 hole |
| **Receivers (Py/Rust)** | Bodyless `GET /ws` (forbid `CL`/`TE`) + RFC 6455 (`websockets`/`tungstenite`) **[S: RFC 6455, 9112]** | HTTP/1.1 body framing every chunk; Python `http.server` unfit **[S: Python `http.server`]** | Must harden/fuzz both |
| **Scanners (`notes-D60.md`)** | Reject bad `Origin` before `101`; 4 unauth slots (evict oldest), 10 s timeout, 64 B tag before X25519 | H2 streams push bodies; needs pre-read `Origin`/`Host`/cap + capped handshake table | Both surfaces + probe surface |
| **CORS & `Origin`** | Exact `Origin` + `Host` on `/ws`; no CORS headers needed | `Origin`/`Host` + CORS on **all** statuses (`4xx/429/5xx`) **[M: `notes-D60.md`]**; `text/plain` skips preflight **[S: MDN CORS]** | Maintain both paths |
| **Replay & order** | Stream order + sequential Noise nonces; replayed Msg 1 changes nothing before `HELLO` | Lost `200` desyncs Noise unless wrapped in `(conn_id, req_seq)` + reply cache or explicit nonces **[S: Noise §11.4]** | Cross-transport races |
| **Tunnel visibility** | Host, timing, frame sizes; CF ends TLS **[M: `research-network.md`]**, Funnel ends on home PC **[S: Tailscale]** | Same + HTTP status codes, cleartext `conn_id`/`req_seq`, more requests | Same + switch signal |
| **Dead-link detect** | Rx: 20 s Ping / 75 s close. Tab: 30 s `ACK`-stall + **60 s idle heartbeat / 30 s reply** **[J]** | Tab: 15–30 s `AbortController`. Rx: needs idle polling POSTs to detect dead tab or send `BYE` **[J]** | Two liveness machines |
| **Hidden & 92 kB/s** | Proven days w/ Web Lock; 2 MiB window + batched `fsync`; 9–12 CF drops/day resume in 64–125 ms **[M: `notes-D60.md`]** | Only 17 B/s worker POST tested **[M: `notes-D60.md`]**; Funnel 307 ms caps 32 KiB stop-and-wait at ~106 kB/s; needs batching **[J]** | 2× work; neither survives discard, phone off-screen, or dead route |

### Changes to `protocol.md` (section by section)

- **§1 → §1 Core, §1a WebSocket (v1), §1b Reserved POST (not in v1):**
  - *§1 Core:* Abstract transport contract — ordered, reliable delivery of 1–65,535 B binary units both ways.
  - *§1a WebSocket:* `wss:` at `/ws`, binary frames only (text = error), no `permessage-deflate`, exact `Host` + `Origin` before `101`, **reject upgrades carrying `Content-Length`, `Transfer-Encoding`, or body (`400`, `Connection: close`)** **[S: RFC 9112 §6.3]**, bare `404` on all other paths (no `/ping`).
  - *§1b Reserved POST:* Strictly 1 POST in flight/connection, `Content-Type: text/plain`, `redirect: 'error'`, CORS on all statuses. Body = `"LHP1" || conn_id(8) || req_seq(4)` + `0..N` `uint16_be`-prefixed core units (≤ 256 KiB; optional base64). Receiver returns `200` with `0..M` length-prefixed units and **caches the exact last reply for `(conn_id, req_seq)`** so retries replay without re-entering Noise or relaxing `offset == held` **[J]**.
- **§4 Handshake:** Mark `4401/4403/4408/4426/4429` as §1a transport hints. Rate limits **never key on peer IP** (`127.0.0.1` behind tunnels **[M: `notes-D60.md`]**); set defaults (e.g., global 20/min burst 10 + 4 unfinished slots evicting oldest).
- **§5 & §6:** Add **`05 PING`** (tab → rx, empty) and **`06 PONG`** (rx → tab, empty). On worker ticks, after **60 s** with nothing received, tab sends `05 PING` and reconnects if no sealed message arrives in **30 s** (closes idle blind spot and refreshes proxies that ignore RFC 6455 control frames). Keep `ACK`-stall **30 s** (not 10 s), receiver Ping 20 s / 75 s close, strict `offset == held` **[J]**. Clarify `EVENT closed` is sent after `released` and all `DATA` up to `size` (while `FILE state:"closed", size:N` on reconnect still accepts `DATA` up to `N`). Rate-limit `EVENT health` (1/source/5 s; `reviews.md:379`).
- **§8 State & limits:** Add CRC32/record framing to the append-only durable-count log (truncate a torn last line at startup); log sanitized `CF-Connecting-IP`/`X-Forwarded-For` on `404`/auth fails for diagnostics only **[M: `notes-D60.md`][J]**.
- **§9 Close codes:** Define logical reasons first (`normal`, `protocol`, `unknown_key`, `spent_or_expired`, `timeout`, `superseded`, `version`, `rate_limit`), mapped to `44xx` in §1a.

### What would change my answer

1. Proposal 1 shows `wss:` stalling, dropping frequently under 92 kB/s, or failing catch-up while simple `text/plain` POST stays clean **[J]**.
2. The owner needs regular unattended logging behind a TLS-inspecting proxy that blocks `wss:` while passing `https:` POST **[J]**.

---

## 3. The Reach Test: Proposals

### Summary table (ordered by value)

| # | Proposal | Question answered | Decision fed | Effort | Owner's part | Risk |
|---|---|---|---|---|---|---|
| **1** | **Busy-feed soak (windowed WS vs simple POST)** | Sustained 92 kB/s + 20 MiB burst from hidden **page** w/ AES-GCM, `fsync`, resume? | **O11**, `window`, `ACK`-stall, Funnel cap | Medium | 2 lab tabs 2–4 h (CF) + 30–60 min (Funnel); no `--show-token` | ~330 MB/h per feed; disk capped 64 MiB |
| **2** | **Kit security & bug-fix pass** | Closes live CORS/DoS/disk/token bugs & timer distortions | `protocol.md` §8; protects home PC | Small | Local `test.mjs`/`ui.mjs` after live run | **Reduces risk** |
| **3** | **Fault-injection drills** | Zero-loss resume across kill, lost-ACK, blackhole, tunnel restart, PC sleep? | `protocol.md` §6–§8, D71, backup URL | Medium | 30–60 min local + optional 15 min lab via AnyDesk | **Never** sleep/NIC-toggle via AnyDesk |
| **4** | **POST preflight diagnosis + simple-POST row** | Why +30 ms cross-origin POST (`notes-D60.md`), and is `text/plain` 0-preflight & intact? | O11 POST dispute; `protocol.md` §1b | Small | 2 min lab quick test | Negligible |
| **5** | **Other networks, proxy & Safari matrix** | Does `wss:` pass eduroam/5G/company proxy, and does Safari pass X25519/OPFS/CSP/WS? | Non-owner fallback; Safari notes (D85) | Small | 2 min extra nets + 25 min Mac/iPhone | No `--show-token`; random test bytes only |
| **6** | **Trim telemetry & fix multi-day verdicts** | Stops `auto-<tab>.json` bloat & false FAILs on routine CF `1001` | Clean soak data & 48–72 h gate | Small | None | None |

### Detailed proposals

#### 1. Busy-feed protocol-shaped soak (windowed WebSocket vs simple POST)
- **Question & decision fed:** Today's long test keeps WS idle and sends 17 B/s worker POSTs (`reach.html:136,195-216`). Measures real protocol traffic (92 kB/s steady, 20 MiB burst, 10 min idle) from the **page** (D33), paced by worker ticks (D59), with Web Crypto AES-256-GCM, `fsync`, and `HAVE` resume. **Settles O11, `ACK`-stall = 30 s, and Funnel's sustained cap (`research-network.md` §2).**
- **How it works:**
  - *`feed.js`* (new script in `reach.html`; keeps `reach.js` at 39.4 kB < 40 kB): controls for transport (`ws` | `post-simple`), rate (`92 kB/s`, `20 MiB burst`, `100 B/s + 10 min idle`), and `text/plain` mode (`raw` | `base64`).
  - *Page + worker:* `blob:` worker posts 100 ms `tick`s; the **page** runs WS/fetch, seals deterministic 32 KiB chunks via Web Crypto `AES-256-GCM` (token-derived key, 96-bit counter), and checks an end-to-end SHA-256.
  - *`/feed-ws` (`server.mjs`):* Auth `{ token, role:'feed', tab, streamId, lock }` → `HAVE { held, tailHash }` (SHA-256 of last `min(held, 4096)` B); page streams 32 KiB binary frames (`offset(8) || ct`) within a 2 MiB window (`bufferedAmount < 512 KiB`). Server writes `results/feed-<streamId>.bin` (recycled at 64 MiB while tracking logical `held` + 4 KiB tail ring), `fs.fsyncSync` every 1 s or 1 MiB (`--no-fsync`), replies binary `ACK(held)`. On close, 30 s `ACK`-stall, or 60 s idle + 30 s heartbeat timeout, page reconnects on worker ticks (1 s → 5 min backoff) and resumes via `HAVE`.
  - *`/feed-post` (`server.mjs`):* `fetch(T.url('/feed-post'), { method:'POST', mode:'cors', credentials:'omit', redirect:'error', headers:{'content-type':'text/plain'}, body, signal })` with **no custom headers** (body prefix: `streamId`, `reqSeq`, `offset`, auth tag + 1–4 sealed 32 KiB chunks = 32–128 KiB, 1 in flight, 15 s timeout). Server checks `Origin`, caches last reply for `(streamId, reqSeq)`, writes + `fsync`s, returns `{ held, preflights }`.
- **Run & owner's part:** 2–4 h hidden at lab on named CF (1 WS + 1 simple-POST tab, Web Lock on) + 30–60 min on Funnel; `live.mjs --named reachtest.yotasage.com --funnel` (no `--show-token`).
- **Pass/fail:** Exact SHA-256, 0 loss/dup, steady ≥ 92 kB/s, burst ≥ 184 kB/s, p99 `ACK` < 15 s, drops recovered < 60 s, 0 preflights on simple-POST. Freeze WS-only if WS passes; reopen POST only if WS stalls/fails while simple-POST passes cleanly.
- **Effort:** Medium (~350–450 lines: `feed.js`, `server.mjs`, `test.mjs`, `ui.mjs`). **Risk:** ~330 MB/h per active feed; scratch disk capped 64 MiB and deleted on stop.

#### 2. Kit security and measurement bug-fix pass
- **Question & decision fed:** Fixes live exposure and measurement bugs in `scripts/harness/log-hub/reach/` before longer runs and validates `protocol.md` §8 **[M: `server.mjs`, `extra.js`, `notes-D60.md`]**.
- **Audited kit bugs (what scanners could/couldn't reach):**
  - *Scanner reach (`notes-D60.md`):* Bots hit `GET /`, `/ping`, and 588 `404`s (`/.git/config`, `/.env`, `xmlrpc.php`) on Funnel + ~1/day on CF. Without the token uploads are blocked — **except during `--show-token`'s 2 h window**, when `GET /hint` (`server.mjs:362`) exposes the live token + all routes AND reflects any `Origin` (`server.mjs:318-321`)!
  - *CORS-missing `429`/`400` (`server.mjs:298-321`):* `allowRequest()`/`badPath()` return *before* setting `Access-Control-Allow-Origin` (still unfixed from `notes-D60.md:35`).
  - *Unauth DoS:* 60 req/s of `404`s exhaust the single `allowRequest()` bucket (`server.mjs:147`), `429`-ing lab tabs; 16 unauth `/ws` opens exhaust `MAX_SOCKETS = 16` (`server.mjs:770`), `503`-ing lab reconnects.
  - *Disk/CPU/token helpers (`server.mjs:114,258,399-428`):* With a token, `/results` permits unlimited 16 MiB `page-*.json` files and writes `auto-<tab>.json` *before* checking `MAX_TABS`; `readBody()` has no timeout; `JSON.stringify(..., null, 2)` blocks the loop on 16 MiB; `hasToken()` strips `-` only (misses spaces/`O`/`I`/`L`).
  - *Hidden-tab timers (`extra.js:139,178,248`):* `probe()`, `relinkOpen()`, and the 10 s `clock`/`autoDue` timer run on the **page** thread (throttled to 60 s hidden **[M: `notes-M2.md`]**), delaying 5 s relinks up to 60 s and filling `X.clock` (2,000 cap) with fake late ticks. `autoSend` (`extra.js:161`) posts only to `location.origin` (21× fail during Funnel outage **[M: `notes-D60.md`]**). `hint()` (`extra.js:297`) uses `innerHTML`.
  - *Dead sockets never closed (`server.mjs:531-543`):* Stays open up to 17 min **[M: `notes-D60.md`]** instead of closing at 75 s (`protocol.md` §6).
- **How it works:** `server.mjs`: set CORS first (scoped to `ROUTES`; **none** on `/hint`); split unauth limits (10 req/s, 4 unauth WS slots evicting oldest) from auth (60 req/s, 16 WS); cap `/results` at 100 MiB / 50 manual files and check `MAX_TABS` first; 30 s `readBody()` timeout + `Content-Length` pre-check; compact JSON; normalize in `hasToken()`; log `who(req)` on `404`/auth fail (capped 100/min); close silent WS at 75 s (`REACH_CLOSE_SILENT=1` default); shrink `--show-token` to 10 min (refuse with public flags unless `--i-know`). `extra.js` + `reach.html`: drive `relinkOpen`/`probe`/`autoDue` from worker `beat`s; log `X.clock` only on `|wallAheadOfPageClockMs| > 500`; fall back `autoSend` to `T.url('/results')`; replace `innerHTML` with DOM nodes.
- **Run & pass/fail:** 1 min local (`test.mjs` + `ui.mjs`): 100 req/s unauth `404` flood never `429`s auth traffic, 16 unauth WS never block auth WS, cross-origin `429` has CORS, `/hint` has no CORS, disk cap holds, silent WS closes at `3.75 * PING_MS`.
- **Effort:** Small. **Risk:** Reduces PC/disk/token exposure.

#### 3. Controlled fault-injection drills (mostly single-PC)
- **Question & decision fed:** Verifies zero-loss resume, lost-ACK, silent-blackhole detection, backoff, and tunnel/PC wake recovery. **Feeds `protocol.md` §6–§8, crash recovery, and the backup-URL decision.**
- **How it works:** Add `fault-proxy.mjs` (~100 lines, `127.0.0.1` TCP proxy) and `live.mjs fault <mode>` paired with Proposal 1:
  1. *Receiver `SIGKILL` & lost-ACK (`REACH_DROP_BEFORE_ACK=1`):* kill `server.mjs` mid-stream and post-`fsync`/pre-`ACK`; restart with persisted stream state; assert `HAVE` + tail hash resumes with 0 loss/dup.
  2. *Silent blackhole:* `fault-proxy.mjs` drops bytes without FIN/RST while (a) streaming 92 kB/s (tab reconnects ~30 s, server closes ~75 s) and (b) idle (tab reconnects ~90 s via 60 s + 30 s heartbeat).
  3. *Tunnel kill/restart:* kill/respawn `cloudflared` mid-stream; record outage and catch-up.
  4. *Receiver PC sleep/wake (local only):* stream from laptop/phone (5G/Wi-Fi), sleep receiver PC 5 min, wake; record whether `cloudflared` and Funnel recover automatically.
  5. *Second receiver URL (optional):* add `?to2=` in `target.js`; run `tailscale funnel off` and verify failover + `HAVE` resume on `reachtest.yotasage.com`.
- **Run & pass/fail:** 30–60 min at home PC (1–3 automated; 4–5 manual) + optional 15 min lab verify via AnyDesk (1 & 3 only). Pass: 100% SHA-256 match, 0 wedged sockets (> 90 s), clean backlog drain.
- **Effort:** Medium. **Risk:** **Never** disable a NIC or sleep the home PC over AnyDesk; run faults 4–5 locally only.

#### 4. Cross-origin POST preflight diagnosis + simple-POST quick row
- **Question & decision fed:** Explains why cross-origin POST took **63–78 ms** vs **35–42 ms** same-origin despite `Max-Age: 600` (`notes-D60.md`; likely `cache: 'no-store'` bypassing preflight cache **[S: Fetch/Chromium]** or H2 setup) and checks `text/plain` binary integrity through CF/Funnel. **Feeds O11 and `protocol.md` §1b.**
- **How it works:** Add `POST /upload-simple` (`server.mjs`: `Content-Type: text/plain`, 26 B token prefix + 64 KiB random binary verified by SHA-256, returns `{ bytes, preflights }`). Add `"POST simple: 20 x 64 KiB"` (`cache: 'default'`, no custom headers) in `reach.js`/`target.js` and log `preflights` delta in `"Routes compared"`.
- **Run & pass/fail:** 2 min lab (1 min local); 0 preflights, intact SHA-256, true cross-origin RTT. **Effort:** Small. **Risk:** Negligible.

#### 5. Other networks, corporate proxy, and Safari/macOS matrix
- **Question & decision fed:** All measurements are NTNU wired + home Wi-Fi/5G on Windows Edge/Chrome/Firefox (`notes-D60.md`, `measurements.md`). Safari is untested on X25519 low-order points, OPFS `createSyncAccessHandle`, `blob:` CSP, App Nap on hidden WS, and macOS Sequoia Local Network Privacy **[S: WebKit, Apple LNA]**. **Decides non-owner fallback and Safari caveats (D85).**
- **How it works:** Add a 60 s `"Compatibility probe"` button in `target.js` (X25519 + 1 low-order point, OPFS sync handle in worker, `navigator.locks`, simple-POST vs WS over CF & Funnel). On macOS Safari (planned late Dec per `notes-D60.md`), run a 20-min hidden long test (lock on/off) for App Nap.
- **Run & pass/fail:** 2 min on extra networks (eduroam, 5G hotspot, office) + 25 min on Mac/iPhone; log WS/POST pass and Safari caveats per D85. **Effort:** Small. **Risk:** No `--show-token` externally; random test bytes only.

#### 6. Trim noisy telemetry and fix multi-day verdicts
- **Question & decision fed:** Stops multi-day `auto-<tab>.json` bloat and false FAILs for the 48–72 h soak gate (`reviews.md:196`).
- **Misleading/unused:** `reach.js:200-207` (`RTCPeerConnection` cut by D62, `WebTransport`); `extra.js` (`focus`/`blur`/`pointerdown`/`keydown`/`wheel`/`touchstart`/`pdfViewer`/`cookieEnabled`/`historyLength` + hidden 60 s ticks in `X.clock`); unbounded `gapMain`/`gapWorker` and `L.posts`; `judge()` permanently FAILing multi-day tabs on the first Cloudflare `1001` close despite 100 ms `relinkOpen` recovery.
- **How it works:** Drop dead probes/input spam; roll up `gapMain`/`gapWorker`/`posts` hourly + keep anomaly records (gaps > 2 s, drops, errors, clock jumps > 500 ms); split `judge()` into 20-min hidden survival vs multi-day continuity (PASS if all drops recovered < 60 s, 0 loss). Update `GUIDE.md` to separate **one-PC** (resume, faults, security, preflights, crypto), **lab-only** (campus network, lab OS/Edge discards, multi-day drops), and **other-network/Safari** tests.
- **Effort:** Small. **Risk:** None.

---

## 4. The Foundation: Fix Before Steps 2–4

1. **Pre-consent `blob:` worker keeps wildcard `connect-src ... wss:` forever (Security — Steps 3–4).**
   - M17 proved consent-time meta narrowing does **not** bind an already-running `blob:` worker **[M: `notes-M17.md` §4–§5]**. `plan.md` D70 (*"start any `blob:` worker of the hub after that meta is in"*) conflicts with the hub's local-first engine worker (D10, D35), which starts *before* consent while `/log-hub/main` still allows `wss:` — leaving that raw-log/OPFS worker with un-narrowed `wss:` even after consent and Stop (C6) **[M: `notes-M17.md`][J]**.
   - **Fix:** In M21's `blob:` bootstrap preamble for the engine worker (and all non-link workers), delete/wrap `WebSocket`, `WebSocketStream`, `WebTransport`, `EventSource`, `fetch`, and `XMLHttpRequest` on `globalThis` and `WorkerGlobalScope.prototype` before `importScripts` loads chunks (matching D76 Tier 3); update D70 and `policy.md` E2 **[J]**.

2. **Three `protocol.md` ↔ `engine-steps.md` L8 mismatches (Reliability — Step 2 / L8).**
   - *Missing `run` ID in `JournalEntry.link`:* `protocol.md` §6 remembers highest `ACK` **per file ID and `run`**, while `engine-steps.md` §4 has only `{ awaiting, acked }` (misfiring "receiver lost data" on a new home `run`). Store `{ awaiting, ackedRun, acked }` (or recent `run -> acked` map) in L8 **[M: `protocol.md`, `engine-steps.md`][J]**.
   - *CSV newlines vs `recordEnd`:* `format.ts` quotes CR/LF inside CSV fields (`engine-steps.md` §2.4), so "last LF" (`keptLength`) can split mid-record and diverge from `flushed()`, causing a `HAVE` tail-hash mismatch and full re-upload via `EVENT replaced`. Strip/escape CR/LF inside fields across text/CSV/JSON in L0/L8 so `\n` is strictly a record delimiter **[M: `engine-steps.md`][J]**.
   - *`EVENT closed` vs remaining `DATA`:* Clarify in `protocol.md` §5–§6 that `EVENT closed` is sent only after `released` and all `DATA` up to `size`, while `FILE state:"closed", size:N` on reconnect still accepts `DATA` up to `N` **[M: `protocol.md`, `engine-steps.md`][J]**.

3. **No backup receiver URL despite a 10 h 40 min Funnel outage (Reliability — Steps 4–5).**
   - D60 proved one route can die > 10 h while another recovers in 20 s **[M: `notes-D60.md`]**. Allowing an **optional backup URL** in the same C3 dialog and narrowed E2 CSP (same Noise session & `S`) survives single-tunnel outages without weakening C1–C8 **[J]**.

4. **Append-only durable-count log lacks torn-write recovery (Reliability — `protocol.md` §8 before Step 5).**
   - `protocol.md` §8 appends one flushed record per `ACK` (~260k lines over 3 busy days) with no record CRC/framing. Require fixed records with CRC32 (truncating any torn final line on startup) plus compaction on clean restart **[J]**.

5. **OPFS `QuotaExceededError` deadlock during a long outage (Reliability — Step 3).**
   - L8 blocks pruning `awaiting` files (`engine-steps.md` §4), and Chromium `storage.estimate()` always reports `usage + 10 GiB` **[M: `notes-M10.md`]**. At 92 kB/s, a 10 h outage queues 3.5 GB. Specify clean write pause without manifest corruption, a banner alert, and `health: gap` on reconnect **[J]**.

6. **Turbopack worker hook fragility, `next/link` check, and `B-JS` 0.6 kB margin (Steps 2 & 4).**
   - M21's `blob:` worker helper wraps `globalThis.Worker` around Turbopack's loader and relies on its internal `#params=` format **[M: `notes-M21.md` §5–§6]**. Add an `npm run verify` test on `out/` guarding that contract across Next.js patches, ban `next/link`/`router.push` to `/log-hub/main` in `check-repo`, and normalize directive tokens in M17's `window.__probe` instead of exact `originalPolicy` string equality **[M: `notes-M17.md`, `notes-M21.md`][J]**.
   - Serial monitor `B-JS` sits at **119.4 / 120 kB** (0.6 kB left) before L0–L10 (`engine-steps.md` §5); resolve headroom first **[M: `engine-steps.md`]**.

7. **Small pre-step items:**
   - *Pure-Python §4 search:* 1.1 of 2.1 ms per failed token try builds 16×256 GHASH tables to hash 3 blocks of Noise Msg 1 **[M: `notes-M16.md`]**; a 10-line shift-and-XOR `gf128_mul` halves CPU cost under scanner floods **[J]**.
   - *Skipped M19 (clocks after sleep):* Run a 5-min check before Step 3 or re-anchor source offsets whenever `Date.now() - (timeOrigin + now)` jumps > 50 ms **[M: `measurements.md`][J]**.
   - *Rust `Unicode-3.0` (`unicode-ident` via `serde_derive`, `notes-M16.md` §4)* needs licence approval or hand-written JSON codecs; *Safari* remains unmeasured everywhere **[M: `measurements.md`, `notes-D60.md`]**.

---

## 5. Open Questions for the Owner

1. **O11 (v1 transport):** Freeze **WebSocket (`wss:`) only** for v1 (reserved POST envelope in `protocol.md`, no fallback unless Proposal 1 fails or a WS-blocking network is needed)? *Rec:* **Yes — WS only in v1**, gated by Proposal 1.
2. **Optional backup receiver URL (C3/E2):** Allow approving an optional second receiver URL in the same consent dialog and narrowed CSP (e.g., Cloudflare Named + Funnel)? *Rec:* **Yes** — directly addresses the 10 h 40 min Funnel outage.
3. **Reach kit `--show-token` (`GET /hint`):** Remove `--show-token` on public tunnels (use AnyDesk/phone note per `GUIDE.md`), or cap at 10 min with no CORS? *Rec:* **Remove on public routes**; scanners hit public names from day one.
4. **Serial monitor `B-JS` budget (119.4 / 120 kB) before L0:** Reclaim 3–5 kB first, or raise the cap (e.g., 124 kB)? *Rec:* **Reclaim room first or set a deliberate 124 kB cap before L0** so L0–L5 don't stall on 0.6 kB.
5. **Rust `Unicode-3.0` build-time licence (`unicode-ident`):** Approve `Unicode-3.0` in `CLAUDE.md`, or forbid `serde_derive` in `helper/`? *Rec:* **Approve `Unicode-3.0`** (permissive build-time data licence), or hand-write the small closed JSON codecs.

---

## 6. Sources

### Public primary sources
- WHATWG Fetch (simple requests, WS `redirect: "error"`, `keepalive` 64 KiB, preflight cache): https://fetch.spec.whatwg.org/
- WHATWG WebSockets (no JS Ping/Pong API, `bufferedAmount`): https://websockets.spec.whatwg.org/
- RFC 6455 (WebSocket: §1.1 port 443/CONNECT, §4.2 `Origin`, §5.2 framing, §5.5.2 Ping/Pong): https://www.rfc-editor.org/rfc/rfc6455
- RFC 8441 (WebSockets over HTTP/2 Extended `CONNECT`): https://www.rfc-editor.org/rfc/rfc8441
- RFC 9110 (§9.3.6 `CONNECT`) & RFC 9112 (§6.3 `TE` + `CL` smuggling): https://www.rfc-editor.org/rfc/rfc9110 , https://www.rfc-editor.org/rfc/rfc9112
- Noise Protocol Framework rev 34 (§5.1, §9.2 `NNpsk0`, §11.4 out-of-order & `SetNonce`): https://noiseprotocol.org/noise.html
- MDN CORS (`text/plain` simple request) & `Access-Control-Max-Age` (Chromium 2 h, Firefox 24 h): https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS , https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Max-Age
- MDN `WebSocketStream` (Chromium-only): https://developer.mozilla.org/en-US/docs/Web/API/WebSocketStream
- Chrome Developers — Timer throttling in Chrome 88 (1/min intensive throttling): https://developer.chrome.com/blog/timer-throttling-in-chrome-88
- Cloudflare Docs — WebSockets (`1001` restarts, idle timeout, heartbeats), Connection Limits (125 s / `524`), Tunnel: https://developers.cloudflare.com/network/websockets/ , https://developers.cloudflare.com/fundamentals/reference/connection-limits/ , https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/
- Tailscale Docs — Funnel (client TLS, ports 443/8443/10000, non-configurable bandwidth limits, beta): https://tailscale.com/kb/1223/funnel
- Python 3 Docs — `http.server` (*"not recommended for production"*): https://docs.python.org/3/library/http.server.html
- Python `websockets` Docs (pure-Python fallback, `origins`, `max_size`, `ping_interval`): https://websockets.readthedocs.io/
- Rust `tungstenite` Docs (`WebSocketConfig`, `accept_hdr_with_config`): https://docs.rs/tungstenite/
- WebKit & Apple Local Network Privacy (Safari X25519, background throttling, macOS Sequoia LNA): https://webkit.org/ , https://support.apple.com/en-us/102229 *(Safari behavior on this stack is unmeasured; `cache: 'no-store'` vs CORS preflight cache varies across browser versions — verify in Proposal 4)*.

### Repository files read (`E:\repos\yotasage-log-hub`, branch `log-hub`)
- `CLAUDE.md`, `docs/connections/policy.md`, `docs/log-hub/review-brief.md`
- `docs/log-hub/`: `plan.md` (by range), `protocol.md`, `research-o11.md`, `notes-D60.md`, `findings.md`, `reviews.md`, `measurements.md`, `proposals.md`, `remote-link.md`, `research-network.md`, `research-browser.md`, `engine-steps.md`, `notes-M1.md`, `notes-M2.md`, `notes-M3.md`, `notes-M10.md`, `notes-M11.md`, `notes-M16.md`, `notes-M17.md`, `notes-M21.md`
- `scripts/harness/log-hub/reach/`: `README.md`, `GUIDE.md`, `reach.html`, `target.js`, `extra.js`, `live.mjs`, `test.mjs`, `ui.mjs`, `server.mjs` (by range), `reach.js` (by range)
