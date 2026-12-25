# Review of `bb29fce8` (N1 / P2)

Reviewed `bb29fce8` vs `notes-N1.md`, `review-o11-opus.md` §3.3, D92. Paths: `scripts/harness/log-hub/reach/`. `test.mjs`: 72/72.

## Findings

1. **[must-fix] Unauthenticated main-log, CPU, and disk exhaustion via WS frames & `OPTIONS`** — `server.mjs:334-349, 595-598, 600-640, 716-744`
   - **Scenario:** (a) `onFrame` runs `op === 10` (Pong, 731-744) without checking `this.authed`, calling `log()` (`appendFileSync` to `reach-<run>.jsonl`). Pipelining tens of thousands of 6-byte Pongs on one unauthenticated socket stalls the event loop (timing out owner tabs) and writes MB/s to `reach-<run>.jsonl`, bypassing `STRANGER_LINES_PER_MIN` and `RESULTS_MAX_BYTES`. Unauthenticated `op === 9` queues unbounded Pongs, `op === 8`/`fail()` write to `log()`, and 1 MiB frames allow quadratic `Buffer.concat` in `onData`. (b) Unauthenticated `OPTIONS` (334-340) logs untruncated `access-control-request-headers` (~15 KiB) to `log()`; 40 req/s (~600 KiB/s) pushes `results/` past 500 MB in ~14 min (`507` on owner `/results`) and fills disk.
   - **Fix:** Close (`1008`) on `op === 9`/`10` or frames > 4 KiB before auth; cap unauthenticated `buf` at 4 KiB; route unauthenticated `fail()`/`close-frame` to `strange()`; start `pingTimer` after auth. Truncate `OPTIONS` `wants` (`short(..., 200)`) and rate-limit `log()` only when `origin` is set (excess to `strange()`).

2. **[must-fix] Sender spoofing on Funnel / `X-Forwarded-For` + shared limiter exhaustion** — `guards.mjs:79-116`
   - **Scenario:** (a) `cloudflared` and Funnel both connect from `127.0.0.1`, so `senderOf()` trusts `cf-connecting-ip` on Funnel even though Funnel doesn't strip it. Without it, `xff.split(',')[0]` takes the spoofable leftmost IP instead of the proxy-appended rightmost one; `IP_TEXT` accepts non-IPs (`:::`, `999.999.999.999`) instead of `net.isIP()`. (b) `makeLimiter(20000)` shares one `buckets` Map across all kinds (keeping keys up to 2 s via `v.sec < sec - 1`); 20,000 spoofed Funnel IPs (or a botnet) fill `buckets`, returning `429` to `allow(owner, 'auth', 100)` and `'upgrade'`.
   - **Fix:** Ignore `cf-connecting-ip` when `tailscale-funnel-request`/`tailscale-user-login` is set or `Host` ends in `.ts.net`; take rightmost `x-forwarded-for`; validate via `net.isIP()` and lowercase IPv6. Give `'auth'` its own Map; prune `v.sec < sec`.

3. **[must-fix] Two senders can evict the owner's WebSocket before auth completes** — `server.mjs:837-848`
   - **Scenario:** `MAX_PENDING = 16`, `MAX_PENDING_PER_SENDER = 8`, `RATE_UPGRADE = 20`/s. Two senders `S1`, `S2` (IPv4+IPv6 or one Funnel spoofer) fill `pending` (8 each). Owner `O` upgrades (`[S1×7, S2×8, O]`). Now `mine(S1) = 7 < 8`, so `S1` opens 8 sockets (`[S2×7, O, S1×8]`); `S2` opens 8 sockets, whose 8th hits `evict(pending.values().next().value, 'all')` and evicts `O` (`4429`) in < 50 ms—faster than a lab-to-home RTT.
   - **Fix:** On `pending.size >= MAX_PENDING`, evict the oldest socket from the sender holding the most pending sockets (tie-break oldest), never a 1-socket sender while another holds > 1.

4. **[must-fix] Funnel switch-off treats failed status checks as "off" and hides stop failure** — `live.mjs:35-41, 59-76, 192-214, 274-278, 321-395`
   - **Scenario:** (a) `funnelStatus()` returns `{ known: true, on: false }` on any error except `ENOENT`/"not recognized" (timeout, busy daemon, non-zero exit), so `funnelOff()` skips disabling Funnel or exits retries on try 1, logs `"off"`, omits the warning, and leaves Funnel ON. (b) Even when `st.on` stays `true`, `stop()` deletes `live.json` and exits `0`, so `live.mjs stop` prints `"The session stopped."` and exits `0` (silent failure in D93). (c) `live.json` is written at 355 (after Funnel starts at 321) and `STOP` polling starts at 390 (after pinging): crashing before 355 makes `live.mjs stop` ignore Funnel; stopping while pinging force-kills `server.mjs` at 10 s.
   - **Fix:** Return `known: false` on `!r.ok`; treat non-`ENOENT` `!st.known` as potentially ON (retry, warn); exit non-zero unless Funnel is confirmed off; write `live.json` before enabling Funnel, start `STOP` polling before pinging, and check `funnelStatus` in `live.mjs stop` even without `live.json`.

5. **[should-fix] `readBody()` destroys socket before `sendJson()` sends `408`/`413`** — `server.mjs:246-256, 466`
   - **Scenario:** On timeout (`408`) or streaming overflow (`413`), `readBody()` calls `req.destroy()` before `catch (e)` runs `sendJson()`, resetting TCP so clients see `ECONNRESET` without status or CORS headers.
   - **Fix:** Pause/unlisten `req` instead of `req.destroy()`; destroy `req.socket` on `res` `'finish'` (with fallback timer); clear `timer` on `'end'`/`'error'`/`'aborted'`.

6. **[should-fix] Bad-token/evicted sockets leak `pending` and fire duplicate `authFail`; owner WS counted as stranger** — `server.mjs:516-541, 581-593, 707-712, 837-842`
   - **Scenario:** Failed `checkAuth()` keeps the socket in `pending` up to 2 s; neither failure nor `evict()` clears `authTimer`, firing duplicate `AUTH FAIL` timeouts on half-open sockets. `Conn` also logs/counts every socket (including owner's) as stranger before auth (17 for 16+1 in `test.mjs`).
   - **Fix:** Remove from `pending` and clear `authTimer` in `sendClose()`, guard `authTimer` with `!this.dead`, and record stranger sockets only on unauthenticated fail/evict/close.

7. **[should-fix] Shared `seen` cap (400) and `door.via` order corrupt diagnostics** — `server.mjs:174-177, 183-208`
   - **Scenario:** 400 stranger `User-Agent`s fill `seen`, suppressing owner `ev: 'client'` logs. Checking `cf-ray` before `tailscale-funnel-request` lets Funnel visitors forge `CF-Ray` and relabel `door.via` as `cloudflare`.
   - **Fix:** Split `seen` into authed/stranger sets; check `tailscale-funnel-request`/`tailscale-user-login` before `cf-ray`.

8. **[should-fix] Test gaps in `test.mjs` hide broken N1 properties** — `test.mjs:264-266, 365-452`
   - **Scenario:** Untested: `X-Forwarded-For` chains, `cf-connecting-ip` on Funnel, non-IP headers, `makeLimiter` `maxKeys`; 2-sender WS churn during ~100 ms auth RTT (415 passes vacuously if `got101 === 0` and closes are `'dropped'`); `OPTIONS`/WS `Pong` floods vs `reach-*.jsonl`; `REACH_RESULTS_MAX_BYTES`, `/results` `Content-Length`, streaming `413`, `408` (427 accepts `status === 0`); `live.mjs` Funnel via `REACH_TAILSCALE` stub; `hasToken` `O`/`I`/`L`/space forms.
   - **Fix:** Add regression tests for each; assert `got101 === 16` (415) and `status === 413` + CORS (427).

9. **[nit] Edge cases in `cleanOldLogs`, `hasToken`, and standalone banner** — `guards.mjs:65, 205`; `server.mjs:431, 442, 450, 906-908`
   - **Scenario:** `cleanOldLogs` (205) re-cuts already-cut `e.remote` to `'?'` on restart; `cutIp` (65) misses `::FFFF:`. `/results` checks `hasToken(bodyText)` before `JSON.parse` (missing `\uXXXX`-escaped tokens in `textOut`, 442) and (450) treats replacing a 0-byte `auto-<tab>.json` as new. Standalone banner (906-908) suggests a quick tunnel without `REACH_ROUTES` (`421`).
   - **Fix:** Guard `e.remote` with `/\/(24|48)$/`, lowercase before `::ffff:`; check `hasToken(textOut)` and file existence; note `live.mjs`/`REACH_ROUTES` in banner.

## Checked and found correct

- **Token secrecy:** `/hint` and `extra.js` caller removed; 125-bit `randomInt(32)` token checked via `timingSafeEqual`; `tokenChecksumOk` leaks 0 bits; `REACH_TOKEN_FILE` suppresses stdout.
- **Host/Origin/CORS:** Lowercased allowlists; foreign/`null` origins get `403` without ACAO even with token (HTTP/WS); allowed origins get CORS on `401`/`404`/`429`/`507`; WS upgrades refuse `Content-Length`/`Transfer-Encoding` (`400`) and validate `Origin`.
- **Authed pools & caps:** `authedSocks` (24) and `tabs` (64) require `tokenValid()`; final `/results` check+write is synchronous; `askedPaths` (2,000), `strangerTotals.senders` (10,000), and `strangers-*.jsonl` (100/min, 30 d) are bounded.
