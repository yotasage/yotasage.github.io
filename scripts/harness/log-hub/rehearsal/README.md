# Link rehearsal (Log hub, P1; step N3a)

The link protocol's real data path ([docs/log-hub/protocol.md](../../../../docs/log-hub/protocol.md), version 1)
carrying a busy synthetic feed whose every byte the receiver checks, from Node (`tx.mjs`) or from a browser tab
(`feed.html`, step N3b). Proposal P1 of
[review-o11-opus.md](../../../../docs/log-hub/review-o11-opus.md) §3.2, decisions D87, D89, D91–D93. Node built-ins
only; listens on `127.0.0.1` only. Results: [notes-N3a.md](../../../../docs/log-hub/notes-N3a.md) (Node side), [notes-N3b.md](../../../../docs/log-hub/notes-N3b.md) (browser feed), [notes-N3c.md](../../../../docs/log-hub/notes-N3c.md) (public run).

## Files

| File | What |
| --- | --- |
| `rx.mjs` | The receiver stand-in: `/link` over both bindings, Noise from `../protocol/ref.mjs` (node:crypto; its published-vector check must pass at start), sessions (pending ones dropped after 15 min), `FILE`/`HAVE`/`DATA`/`ACK`/`EVENT`/`BYE` with protocol.md §5's checks, a byte-for-byte check of the feed, the reach kit's guards (`../reach/guards.mjs`). |
| `rx-store.mjs` | Its files on disk: the append-only log `files.log`, fsynced at each record, the point of commit (D94; torn last lines ignored, counts never fall, compaction only from what memory already holds, with P6's rename retry for 3 s; a refused compaction keeps the old log), segments with the rolling window, the start-up trim, `HAVE`'s tail hash; the snapshot's rewrite with its retries on timers. |
| `rx-state.mjs` | Its tokens and sessions as log records (step O1, D94): a token made, spent (kind `A`) or revoked, a pending session before `WELCOME`, the commit before `COMMITTED`, a session's end; memory changes only after the record is durable; `state.json` is a snapshot of them, written after the fact and never waited on. |
| `rx-post.mjs` | Its POST binding (below). |
| `rx-ws.mjs` | Its RFC 6455 framing after the upgrade (fragmented messages, 64 fragments at most, binary only, 65,535 bytes). |
| `link-core.mjs` | The lab tab's protocol logic, transport and crypto injected (plain ES module, no Node APIs): token form, header, both transports, the link (window, resend from `HAVE`, resume with `S`, fallback to the token, back-off, the route rules for two addresses (the other address at once after a `PING` or stall close, D95), the 30 s `ACK`-stall rule, `PING`, the loop guard after `WELCOME`, every address first (D98, protocol.md §6), rekey, drain and `BYE stop`; its own closes 4000, a protocol error 4400), statistics. N3b's browser worker imports it unchanged. |
| `noise-wc.mjs` | The initiator's Noise on Web Crypto (`subtle` injected); checked against the published vector. |
| `feed-gen.mjs` | The feed: 128-byte lines `offset,seq,text`, any range regenerated from (seed, offset); the schedule (rate, bursts, a daily window); the file name that carries the seed (`feed-<8 hex>`). Plain ES module. |
| `test-o1.mjs` | `test.mjs` (o): step O1's checks (below). |
| `tx.mjs` | The sender in Node: `link-core.mjs` fed by `feed-gen.mjs`; `startSender()` for `test.mjs`. |
| `test.mjs` | The local checks (0), (a)–(h) below. |
| `route-proxy.mjs` | Check (h)'s TCP proxy in front of rx, one per address: `pass`, `blackhole` (open connections go silent, new ones hang, as Funnel switched off), `http530` (a dead route behind a proxy), `reset` (nothing behind it). |
| `test-feed.mjs` | Check (g): the browser feed's pieces in Node, on fake time. |
| `rx-child.mjs` | `rx.mjs` as a child process for the checks (its JSON lines, summary, kill, restart) and `verifyDisk`, which reads a file's segments back against the feed. |
| `feed.html`, `feed.js` | The browser feed's page, served by `rx.mjs` at `/feed` (below). |
| `feed-run.mjs` | The browser's link driver: `link-core.mjs` with the feed and a results file, `to`/`to2`, the records a period. Runs on the page (context=page) or in the worker (context=worker). |
| `feed-worker.mjs` | The worker, started from a `blob:` URL: the feed's generator (context=page) or the whole link (context=worker). |
| `ui.mjs` | The browser feed's headless check in Edge and Firefox, and in Chrome when named (below). |
| `public.mjs` | The public run (step N3c, below): rx on 8787 behind the named tunnel and Tailscale Funnel, fed by headless Edge, with outages. |
| `rx-headers.mjs` | `rx.mjs --header-log`: which headers each route's proxy adds (names; address headers only described). |

Git-ignored (`.gitignore`): `results/` (summaries, strangers' logs, test runs), `data/` (the receiver's files),
`secrets/` and any `token.txt` / `*.token`.

## Run

```sh
node test.mjs                      # all checks, about 6 minutes; --quick shortens (a) to 20 s; --only a,c
node rx.mjs --port 8791            # makes secrets/token.txt (kind B) if missing, never prints the token
node tx.mjs --url ws://127.0.0.1:8791/link --duration 120
node tx.mjs --url http://127.0.0.1:8791/link --binding post --duration 120
```

`rx.mjs` reads on stdin: `summary` (the state as one JSON line), `stop` (`BYE shutdown` to every tab, then exits),
`bye <stop|expired|quota|disk|shutdown>` (that `BYE` to every open tab), `mute` (no more `ACK`s on the open
connections, for the stall check) and `revoke <n>` (the n-th token: its `V` record logged before `revoked` is
printed, then its sessions closed with 4403; a revoked or spent token gets 4403 instead of 4401 while consent
handshakes are few, at most 5 in 10 s, D98). `tx.mjs --lenient` goes on when `HAVE` is below an `ACK` (by default the tab stops
there, protocol.md §6). Ctrl+C on `tx.mjs` drains: it waits until all is acknowledged (60 s at most), sends `EVENT closed` and
`BYE stop`, and writes `results/tx-<time>.json`.

### rx.mjs flags

| Flag | Default | |
| --- | --- | --- |
| `--port n` | (needed) | Refuses 8787 (the port the named tunnel publishes) unless `--public` is given too. |
| `--dir d` | `data/<port>` | `files.log` (append-only, the point of commit: `G` segment size, `T` token made, `A` spent, `V` revoked, `P` pending session, `M` commit, `E` session end, `F` file, `D` durable count, `C` closed, `R` replaced, `X` first segment kept; derived keys only; compacted at 1 MiB), `state.json` (a snapshot of the tokens and sessions for reading; an older folder's is moved into the log once), `<run>/<nnnn>_<slug>.<segment>.<ext>`. |
| `--results d` | `results/` | `rx-<time>-p<port>.jsonl` (one summary line a minute and one at the stop), `strangers-<time>-p<port>.jsonl`. |
| `--token-file f` | `$REHEARSAL_TOKEN_FILE` or `secrets/token.txt` | Made (26 characters, protocol.md §2) when missing, mode 600. |
| `--kind A\|B\|C` | `B` | Kind of a token it makes. Kinds have no limits in the stand-in. |
| `--tokens n` | 1 | One token is one session at a time (a newer commit ends the older), so n tabs on one receiver need n tokens: `<token-file>.2.token` … `<token-file>.n.token` besides the first. |
| `--header-log` | | `results/headers-<time>-p<port>.jsonl`: per route (Host), kind and set of header names one line with a count; address headers only as entry counts and whether each is an IP; a few fixed proxy values (`x-forwarded-proto`, `tailscale-funnel-request`, `x-forwarded-host`, `cf-visitor`, `via`). |
| `--cap bytes` | `2e9` | Everything in `--dir`; 64 KiB of it kept for the state and log rewrites. |
| `--segment bytes` | cap / 16, 64 KiB to 64 MiB | Fixed in the log's `G` record at the first start; at least 4096. |
| `--compact-bytes` | 1 MiB | The log is rewritten whole when it has grown this much since the last rewrite (also after a refused rewrite). |
| `--window bytes` | 2 MiB | Sent in `WELCOME`. |
| `--fsync-ms`, `--fsync-bytes` | 1000, 1 MiB | Durable (fsync data, then the log line, then `ACK`) at least this often. |
| `--hold-ms` | 1000 | How long a POST poll is held when there is nothing to answer. |
| `--hosts a,b`, `--origins a,b` | | Added to the `Host` list (`127.0.0.1:<port>`, `localhost:<port>`, `reachtest.yotasage.com`) and the `Origin` list (`https://reachtest.yotasage.com`, `https://yotasage.github.io`, `http://localhost:3000`, `http://localhost:<port>`, `http://127.0.0.1:<port>`). A Funnel name goes here; a host loses a scheme and a trailing `/`, an origin a trailing `/` (and gets `https://` without a scheme), so the name as Funnel prints it works. |
| `--summary-ms` | 60000 | |
| `--json` | | JSON lines on stdout (for `test.mjs`). |
| `--crash-at point:n` | | Kills itself (SIGKILL) the n-th time it reaches `pending-before` / `commit-before` / `end-before` / `revoke-before` (before that record is written), `pending` / `commit` / `end` / `revoke` (record fsynced, nothing said or sent yet), `welcome` (before any `WELCOME`), `committed` (before any `COMMITTED`, a repeated one too), `compact-tmp` (compaction's temporary file written, not renamed; the start-up compaction counts), `compact-renamed`, `durable` (data and count flushed, `ACK` not sent), `data-written` (written, not flushed) or `have` (on `FILE`, before `HAVE`). |
| `--fault-data-at n` | | Every `DATA` at or beyond offset n is answered with 4400 (the loop guard's check). |

### Guards (from the reach kit, P2)

Senders from `senderOf` (`cf-connecting-ip`, or the rightmost `x-forwarded-for` on Tailscale, believed only from
this PC); per-sender counts from `makeLimiter`: 20 upgrades, 500 POSTs (before the body is read), 20 new POST
channels, 20 POSTs to unknown channels, 10 handshakes and 400 POSTs on a channel a second. POST bodies being read:
4 MiB per sender and 16 MiB in all (503 beyond), 15 s each (408); 64 channels; 512 TCP connections. `Host` not in the list: 421; `Origin` sent and not in the list: 403 (CORS headers only for allowed
origins, on every answer). At most 8 connections, 4 of them before `HELLO`; a fifth closes (4429) the oldest of the
sender holding the most. Before message 1 a socket may send only message 1 (64 bytes): a Ping or Pong closes 1008, a
text message 4400, a message over 65,535 bytes or in more than 64 fragments 1009. At 8 connections a pending one is
evicted before a new one is refused. Strangers (wrong host, origin or path, preflights, refused
handshakes) go to the capped strangers' log with addresses cut to /24 or /48.

## POST binding (D87's reserved appendix, as built here)

- `POST /link`, body only, no custom headers and no `Content-Type` (an `ArrayBuffer` body), so no CORS preflight.
- Request: `chan` (16 random bytes, one per connection) | `seq` (u32, from 0) | units. Reply (200,
  `application/octet-stream`): `flags` (bit 0: closed) | `code` (u16, the close code when closed) | units. A unit is a
  u16 length and the bytes one WebSocket message would carry (message 1, message 2 or a sealed message).
- `seq` 0 carries message 1 alone; its reply carries message 2. Every later request carries the tab's next sealed
  messages (at most 16 units, 512 KiB); a request with none is a poll, held up to `--hold-ms` until the receiver
  has something to send (an `ACK`).
- One request in flight (`seq` stops at 2^32 − 1). A request that fails (network, timeout, a status other than 200) is sent again with
  identical bytes after 0.5, 1, 2 and 4 s; then the tab treats the connection as lost (1006).
- The receiver answers a repeated `seq` from its one-entry reply cache (also while the first is still held); any other
  `seq` than the next one closes the channel with 4400; a refused handshake (`seq` 0) is not kept; an unknown `chan` with `seq` > 0 is answered closed 1001 (the receiver
  restarted or dropped it: open a new one). A closed channel is remembered 60 s for retries; a channel with no
  request for 75 s is closed (the WebSocket keep-alive's limit).
- A tab that closes still sends what it has queued (a `BYE` behind a held poll) before it stops, and waits for it to
  leave; units in a closed reply are read before the close (a receiver's `BYE`).
- The body has a `Content-Length` (an integer, 20 bytes to 1 MiB) or is chunked (capped as it is read): a proxy may
  turn HTTP/2 into chunked HTTP/1.1.
- Rate and caps as above: the channel's first request counts as a new connection, later ones per sender.

## The browser feed (`/feed`, step N3b)

`rx.mjs` serves `/feed` and its modules (`/feed.js`, `/feed-run.mjs`, `/feed-worker.mjs`, `/link-core.mjs`,
`/noise-wc.mjs`, `/feed-gen.mjs`): public, no token in any of them, `no-store`, 50 GETs a second per sender. `/feed` has
its own CSP: `script-src 'self' blob:`, `worker-src 'self' blob:`, `connect-src 'self'` plus exactly the addresses of
its query's `to` and `to2` in the query's binding's scheme only (`ws`/`wss` or `http`/`https`), as the hub's consent
meta will (notes-P5.md). An address without a scheme takes the page's: https when the request came through a tunnel
(`X-Forwarded-Proto: https` from this PC, or any `Host` that is not a loopback name), else http. A different binding or
address chosen in the form reloads the page with it in the query (type the token again), so the CSP always names what
the link dials; a refused connection shows on the page (`securitypolicyviolation`). An `OPTIONS` request (a preflight)
is counted in `counts.preflights` and in the minute lines, and printed as `{"ev":"preflight"}` with `--json`.

Open `http://127.0.0.1:<port>/feed`, type the token from rx's token file, pick the options and press Start. Options
(the form, or the query to fill it in):

| Option | | |
| --- | --- | --- |
| `binding` | `ws` \| `post` | WebSocket or the POST binding. |
| `context` | `worker` \| `page` | D33's B: the link in a `blob:` module worker, the page does nothing while hidden (status only while visible); or D33's A: the link on the page, fed and clocked by the generator worker's messages every 100 ms (a worker timer is not throttled in a hidden tab), lines kept from the lowest unacknowledged byte up (64 MiB at most; older ranges regenerated). |
| `rate` | bytes/s, default 92000 | The full rate (all day, or inside the window below). |
| `from`, `until`, `light` | `HH:MM`, `HH:MM`, bytes/s (default 2) | The daily window of the lab run (2026-12-18): `rate` only from `from` until `until` in the computer's local time (across midnight when `until` is earlier), `light` otherwise (2 B/s is a 128-byte line a minute). Both times empty or equal: no window. The page shows the plan and its bytes a day before Start, and `rate now` in **Now**. The window follows the monotonic clock from Start, so a later change of the computer's zone or clock is not followed. |
| `to` | address, default the page's own | `host:port`, or with a scheme (`https://`, `wss://`); the scheme follows the page's when left out. |
| `to2` | address | P4: after `fails` failed opens in a row (closed before `WELCOME`) the tab switches to the other address, and back. |
| `fails` | default 3 on `ws`, 1 on `post` | The link's route rules (step N4, `link-core.mjs`, notes-N4.md): switch after `fails` failed opens in a row or 20 s of them; the first switch of an outage dials at once, and a `PING` or stall close switches at once (D95); once both addresses failed, one try each; an address that failed in this outage gets a 4 s open limit, every fourth try 15 s; 30 s of the receiver's own closes also switch. |
| `run` | seconds, 0 = until stopped | Then it stops and drains: everything acknowledged, `EVENT closed`, `BYE stop`. |
| `test=1` | | A record a minute instead of an hour. |
| `auto=1` | | Starts at once when the token came in the fragment. |

The token: typed (a password field, `autocomplete="new-password"`, cleared at Start), or `#token=` in the fragment for
headless runs with throwaway profiles only (the page removes it from the address at once, but the browser's
navigation timing entry and history database may keep the first address). `?token=` has reached the server: the page
strips it, says so and keeps Start off (make a new token). The token goes to the worker by `postMessage`, is never
logged and not kept: link-core keeps only its parsed bytes, zeroed once `COMMITTED` arrives or the link ends. Saved
results carry the page's origin only. The page holds a Web Lock (`rehearsal-feed-<tab>`) for the whole run.

Timing: every deadline of the link and its transports (the handshake and `ACK`-stall limits, POST timeouts and
retries, drains, back-off) runs from `tick()` on a monotonic clock (`performance.timeOrigin + performance.now()`,
link-core's `tickClock`), ticked every 100 ms by a worker timer (context=worker) or by the generator worker's messages
(context=page), so no deadline waits on a throttled page timer in a hidden tab and a wall-clock step fakes nothing.
The generator sends at most 4 MiB a message and, after a long sleep, skips to the newest 32 MiB (the page regenerates
any skipped range the link reads); the page keeps at most 64 MiB. Statistics stay bounded over days: link-core's
samplers keep p50/p99 of the last 65,536 values with the maximum and count over all, the lists of drops, resumes and
catch-ups the last 1000.

Records, one a period (and a final one at the stop): bytes durable and their increase, made, backlog, bytes the tab
learnt were lost, drops with their close codes and reasons, resume times (drop to the first `ACK` after reopening),
bytes sent twice and per drop of an open connection, `ACK` interval and made-to-`ACK` latency p50/p99/max (the newest
byte an `ACK` covers, `genToAck`, and the oldest, `genToAckOldest`: the longest any byte waited), catch-up rates
(bytes acknowledged after reopening over the time from the connection's opening until the backlog is under 256 KiB),
route, switches, hidden time; the final record also the reason it stopped. `ACK` intervals and latencies count the
feed only (the results file is `measure: false` in link-core). Each is appended to a second file on the same link (`results-<binding>-<context>-<tab>.jsonl`, not a feed,
so the receiver counts its bytes as unverifiable) and sent as an `EVENT health` (`source`: a 64-byte summary; `state`
`ok`, `gap` when the period had drops, `ended` for the last). The lost, duplicated and corrupt counts are the
receiver's (`rx.mjs`'s minute lines and summary). `window.feedState` holds the state for `ui.mjs`; Save results
downloads it. When a run ends, Start and the form are enabled again (not after a refused `?token=`): a new run, with
the token typed again, starts a fresh table and makes new files at home.

## ui.mjs

`node ui.mjs [--quick] [--only edge,firefox,chrome]` (Chrome only when named; ports 47880-47893): about 7 minutes (about 2.5 with `--quick`). One `rx.mjs` per run on
`127.0.0.1` (Edge 47831–47839 with TLS fronts on 47841–47842, Firefox 47860–47865, nothing on 47838 and 47867;
debugging sockets 47850 and 47851), headless Edge (`--disable-sync --disable-features=msImplicitSignin
--ignore-certificate-errors`) and Firefox (when at its usual path) with throwaway profiles
in the system temp folder, removed afterwards, driven with `../measure/m1/browsers.mjs` (CDP, WebDriver BiDi; Node
built-ins). Per browser, all runs at once, 180 s at 92 kB/s (45 s with `--quick`):

- `ws/page` and `post/worker` from `127.0.0.1` to the page's own address; `ws/worker` and `post/page` loaded from
  `localhost` and sending to `127.0.0.1` (cross-origin; no preflight may reach rx), each with the receiver killed and
  restarted once (resume within 10 s);
- `to2 ws/worker` (`fails=3`) and `to2 post/page` (`fails=1`), 60 s: `to` is a dead port, the tab must switch to `to2`
  after exactly that many failed opens;
- Edge only, 60 s: `https ws/worker` and `https post/page` through a local TLS front (`https`/`wss`, X-Forwarded-Proto
  set as the tunnels do, a throwaway self-signed certificate made with Git for Windows' `openssl`), page at
  `https://localhost:<front>` with `to=127.0.0.1:<front>` without a scheme: the CSP must name `wss`/`https`.
- `window ws/page` and `window post/worker`: the daily window set to the next whole minute that begins at least 40 s
  away, 2 B/s around it, the run ending 20 s after it: exactly a minute at the full rate arrives (at most 3 % more),
  nothing lost, duplicated or corrupt.

Each must end `stopped` with 0 lost, duplicated and corrupt bytes (the receiver's files read back against the feed),
at least 98 % of the scheduled bytes, every record in the results file at home with the final one last, an
`EVENT health` per record, `EVENT closed` for both files, the session gone, the Web Lock granted, no preflight in any
of the receiver's processes (counted from its lines, so a kill cannot hide one), no error on the page, and no token in
the address, the page's state or the results file at home. A browser that cannot start is a failure; Firefox missing
is reported as skipped. Prints a table; `results/ui-<time>.json`.

## test.mjs

Ports 47811–47843 and 47870–47889 on `127.0.0.1`. Each check stops the sender (drain), then compares the sender's sizes with the
receiver's durable counts and reads the receiver's files back against the feed: lost, duplicated and corrupt bytes
must all be 0, every file's `EVENT closed` must have arrived, the session must be gone at home after `BYE stop`, no
byte may be unverifiable and no file replaced (unless the check replaces one).

- (0) `noise-wc.mjs` against the published Noise vector.

- (a) 120 s at 92 kB/s over WS and over POST (two receivers).
- (b) the receiver crashed at `welcome`, `commit`, `durable` ("stored, answer lost": the tab must learn the bytes from
  `HAVE`), `data-written` (trimmed at start-up), `have`, and killed twice from outside; then over POST at `durable`
  and once from outside. Each restart must lead to the tab's next `WELCOME` / `COMMITTED` / first `ACK` within 10 s.
- (c) a proxy cuts the TCP connection mid-message four times each way, for WS and POST (POST must use the reply
  cache); raw frames: message 1 in three fragments, half a frame then a cut, a text message, a 70,000-byte message,
  a Ping before message 1.
- (d) a wrong token, and a live session's id with a wrong `S`, and an unknown session id, over both bindings: 4401.
- (e) a 3 MB cap with 256 KiB segments at 1 MB/s for 14 s with one kill: the folder never over the cap, the window on
  disk correct.
- (f) the log compacted about every second with a kill in between; the receiver's `BYE stop` over both bindings (the
  tab ends, no reconnect); idle gaps longer than a 3 s stall limit (no false stall), then a muted receiver (left after
  the limit, resumed); rekey every 2.5 s over both bindings; a receiver copy whose last bytes differ (`EVENT replaced`,
  the new id sent whole).
- (g) the browser feed's pieces (`test-feed.mjs`, a few seconds): the sampler over 300,000 values; no array spread into a
  call in the feed's modules; `pageBuffer` under 200 MiB of pushes, a skip, an overlap and a 40 MiB chunk; a POST
  transport closed with an error aborts its request and retries no more; 72 fake hours of `startRun` against addresses
  that never open (72 hourly records on fixed boundaries, bounded lists, N4's route rules: the first switch within 3
  failed opens, then one try each, each address dialled at least every 24 s on 1 s ticks (a 15 s try one in four), at most 20 dials in any
  60 s, longer gaps after 10 minutes; `stop()` ending by its own clock-driven drain timeout).
- (h) N4's route rules and `PING` (about 4.5 minutes; ports 47830–47843): two receivers of six links each and a
  third that knows no token, `route-proxy.mjs` addresses in front, each case over WS and POST at once: h1 A
  black-holed 60 s with B answering 530 (the busy `PING` must find the silent connection within 17 s), h2 A reset 60 s
  with B black-holed, h3 both black-holed 3 min and only B back (resume within 20 s of the return, 25 s for h3; 10 s
  unless it falls into a black hole's 15 s try); h4 A alive but slow (2 s each way) cut 20 s (resume within 60 s: no
  lock-out); h5 receiver-to-tab bytes held 7 s three times (`PING` answered by `PONG`, no drop); h6 A refuses the
  token (4401), B live (the tab must carry the feed over B). Each link never dials over 20 times in 60 s and loses,
  duplicates and corrupts nothing; the receiver must have answered `PING`s.
- (o) step O1 (`test-o1.mjs`, about 3.5 minutes; ports 47870–47889): o1 the receiver killed before and after the
  pending and commit records, during a compaction (temporary file written; renamed) and after a `BYE stop`'s end
  record: the tab resumes its pending session with `S`, gets `COMMITTED` again without a second commit, no
  rejection, one committed session, the ended one refused with 4401; o2 a kind `B` token's newer commit killed after
  its record: the older session stays ended (4401); o3 kind `A` spent at the commit (a new consent gets 4403), two
  tabs racing on one kind `A` token (one commits), the spent token after 6 consents in 10 s (4401) and when quiet
  (4403), a kind `B` token revoked live (`revoked`, its connection 4403) and killed after its record (token 4403,
  session 4401); o4 (Windows) `state.json` held open without delete sharing for 6 s: `COMMITTED` within 1.5 s of the
  dial, the snapshot catches up; o5 route 0 black-holed under a busy link over WS and POST: `PING` closes it and the
  tab switches to route 1 at once (D95), resumed within 17 s (WS) or 19 s (POST) of the cut; o5b a muted receiver:
  the `ACK`-stall close switches at once too; o6 a receiver answering the same `DATA` with 4400 every time: the tab
  ends with `loop guard: ...` after exactly three and dials no more, the receiver prints one `alert` per session
  (D98); o7 start-up with an older folder's `state.json` and no log (migrated), a torn last record, a corrupt
  `state.json`.

## public.mjs (step N3c)

`node public.mjs [--minutes 70] [--quick] [--plan n4]` (D93: public runs only on the owner's word). Checks that Funnel is off,
starts `rx.mjs --public --port 8787 --header-log --tokens 5` in `results/public-<time>/` (fresh tokens, never
printed), switches Funnel on for 8787, pings `/ping` through both names (looked up at 1.1.1.1 over HTTPS), and opens
headless Edge (throwaway profile, removed after) with one tab and one token per run: `{ws, post} × {named, funnel}` in
workers, `to2` the other route, plus a cross-route tab; with one route down, both bindings in both contexts over the
route that answers. This PC is the Funnel node, so Edge is given the Funnel name's public address
(`--host-resolver-rules`): through MagicDNS it would reach rx over the tailnet (Tailscale serve, `tailscale-user-*`
headers), not through the public Funnel. Outages at 12, 27 and 42 min of 70 (scaled): rx killed for 60 s and
restarted on the same state, Funnel off for 60 s, rx killed again. `timeline.jsonl`, `status.jsonl` (every tab each
minute), `summary.json` (per tab: bytes, lost/dup/corrupt read back from disk, drops, resumes, catch-ups, `ACK`
intervals, latencies, switches; rx's 5 s lines, closes, events). At the end (also on Ctrl+C, an error or
`results/public.stop`): rx stopped, Edge closed, Funnel off and checked ("No serve config"), with a loud warning and a
`FUNNEL-STILL-ON` file when it is not. Never touches cloudflared. Hidden tabs cannot be measured headless.

`--plan n4` (step N4, P3's faults; 40 min): rx killed for 60 s at 6 min and restarted armed with `--crash-at
durable:150` (it kills itself after a flush, before its `ACK`s: "stored, answer lost"), then down 30 s; Funnel off
60 s at 17 min; rx stopped (`stop` on stdin) for 3 min at 27 min. Every outage writes `cut` and `path-back` to the
timeline, and `summary.json`'s `outageTable` gives each tab's first `ACK` after the return and its catch-up.

Since N4 (review-N3c-gemini.md #1, #4, #6): SIGINT, SIGTERM, SIGHUP and SIGBREAK all clean up; tailscale calls still
running are killed before Funnel is switched off; it refuses to start over any serve config or without the Funnel
name's public address; exit 0 only when every tab passed (rx's own corrupt counts and the results file included) and
Funnel is confirmed off, 2 when Funnel may still be on, 1 otherwise.
