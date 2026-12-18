# Link rehearsal (Log hub, P1; step N3a)

The link protocol's real data path ([docs/log-hub/protocol.md](../../../../docs/log-hub/protocol.md), version 1)
carrying a busy synthetic feed whose every byte the receiver checks. Proposal P1 of
[review-o11-opus.md](../../../../docs/log-hub/review-o11-opus.md) §3.2, decisions D87, D89, D91–D93. Node built-ins
only; listens on `127.0.0.1` only. Results of the step: [notes-N3a.md](../../../../docs/log-hub/notes-N3a.md).

## Files

| File | What |
| --- | --- |
| `rx.mjs` | The receiver stand-in: WebSocket and POST bindings on `/link`, Noise from `../protocol/ref.mjs` (node:crypto; its published-vector check must pass at start), sessions, `FILE`/`HAVE`/`DATA`/`ACK`/`EVENT`/`BYE`, durable writes, a rolling window under a disk cap, a byte-for-byte check of the feed, the reach kit's guards (`../reach/guards.mjs`). |
| `rx-ws.mjs` | The receiver's RFC 6455 framing after the upgrade (fragmented messages, binary only, 65,535 bytes). |
| `link-core.mjs` | The lab tab's protocol logic, transport and crypto injected (plain ES module, no Node APIs): token form, header, both transports, the link (window, resend from `HAVE`, resume with `S`, fallback to the token, back-off, the 30 s `ACK`-stall rule, rekey, drain and `BYE stop`), statistics. N3b's browser worker imports it unchanged. |
| `noise-wc.mjs` | The initiator's Noise on Web Crypto (`subtle` injected); checked against the published vector. |
| `feed-gen.mjs` | The feed: 128-byte lines `offset,seq,text`, any range regenerated from (seed, offset); the schedule (rate, bursts); the file name that carries the seed (`feed-<8 hex>`). Plain ES module. |
| `tx.mjs` | The sender in Node: `link-core.mjs` fed by `feed-gen.mjs`; `startSender()` for `test.mjs`. |
| `test.mjs` | The local checks (a)–(e) below. |

Git-ignored (`.gitignore`): `results/` (summaries, strangers' logs, test runs), `data/` (the receiver's files),
`secrets/` and any `token.txt` / `*.token`.

## Run

```sh
node test.mjs                      # all checks, about 4.5 minutes; --quick shortens (a) to 20 s; --only a,c
node rx.mjs --port 8791            # makes secrets/token.txt (kind B) if missing, never prints the token
node tx.mjs --url ws://127.0.0.1:8791/link --duration 120
node tx.mjs --url http://127.0.0.1:8791/link --binding post --duration 120
```

`rx.mjs` reads `summary` (prints the state as one JSON line) and `stop` (`BYE shutdown` to every tab, then exits)
on stdin. Ctrl+C on `tx.mjs` drains: it waits until all is acknowledged (60 s at most), sends `EVENT closed` and
`BYE stop`, and writes `results/tx-<time>.json`.

### rx.mjs flags

| Flag | Default | |
| --- | --- | --- |
| `--port n` | (needed) | Refuses 8787 (the port the named tunnel publishes) unless `--public` is given too. |
| `--dir d` | `data/<port>` | `state.json` (tokens and sessions, derived keys only), `files.log` (append-only: `F` file, `D` durable count, `C` closed, `R` replaced, `X` first segment kept; compacted at 1 MiB), `<run>/<nnnn>_<slug>.<segment>.<ext>`. |
| `--results d` | `results/` | `rx-<time>-p<port>.jsonl` (one summary line a minute and one at the stop), `strangers-<time>-p<port>.jsonl`. |
| `--token-file f` | `$REHEARSAL_TOKEN_FILE` or `secrets/token.txt` | Made (26 characters, protocol.md §2) when missing, mode 600. |
| `--kind A\|B\|C` | `B` | Kind of a token it makes. Kinds have no limits in the stand-in. |
| `--cap bytes` | `2e9` | Everything in `--dir`; 64 KiB of it kept for the state and log rewrites. |
| `--segment bytes` | cap / 16, 64 KiB to 64 MiB | Fixed in `state.json` at the first start. |
| `--window bytes` | 2 MiB | Sent in `WELCOME`. |
| `--fsync-ms`, `--fsync-bytes` | 1000, 1 MiB | Durable (fsync data, then the log line, then `ACK`) at least this often. |
| `--hold-ms` | 1000 | How long a POST poll is held when there is nothing to answer. |
| `--hosts a,b`, `--origins a,b` | | Added to the `Host` list (`127.0.0.1:<port>`, `localhost:<port>`, `reachtest.yotasage.com`) and the `Origin` list (`https://reachtest.yotasage.com`, `https://yotasage.github.io`, `http://localhost:3000`, `http://localhost:<port>`, `http://127.0.0.1:<port>`). A Funnel name goes here. |
| `--summary-ms` | 60000 | |
| `--json` | | JSON lines on stdout (for `test.mjs`). |
| `--crash-at point:n` | | Kills itself (SIGKILL) the n-th time it reaches `welcome` (pending session saved, `WELCOME` not sent), `commit` (commit saved, `COMMITTED` not sent), `durable` (data and count flushed, `ACK` not sent), `data-written` (written, not flushed) or `have` (on `FILE`, before `HAVE`). |

### Guards (from the reach kit, P2)

Senders from `senderOf` (`cf-connecting-ip`, or the rightmost `x-forwarded-for` on Tailscale, believed only from
this PC); per-sender counts from `makeLimiter`: 20 upgrades, 20 new POST channels, 10 handshakes and 400 POSTs on a
channel a second. `Host` not in the list: 421; `Origin` sent and not in the list: 403 (CORS headers only for allowed
origins, on every answer). At most 8 connections, 4 of them before `HELLO`; a fifth closes (4429) the oldest of the
sender holding the most. Before message 1 a socket may send only message 1 (64 bytes): a Ping or Pong closes 1008, a
text message 4400, a message over 65,535 bytes 1009. Strangers (wrong host, origin or path, preflights, refused
handshakes) go to the capped strangers' log with addresses cut to /24 or /48.

## POST binding (D87's reserved appendix, as built here)

- `POST /link`, body only, no custom headers and no `Content-Type` (an `ArrayBuffer` body), so no CORS preflight.
- Request: `chan` (16 random bytes, one per connection) | `seq` (u32, from 0) | units. Reply (200,
  `application/octet-stream`): `flags` (bit 0: closed) | `code` (u16, the close code when closed) | units. A unit is a
  u16 length and the bytes one WebSocket message would carry (message 1, message 2 or a sealed message).
- `seq` 0 carries message 1 alone; its reply carries message 2. Every later request carries the tab's next sealed
  messages (at most 16 units, 512 KiB); a request with none is a poll, held up to `--hold-ms` until the receiver
  has something to send (an `ACK`).
- One request in flight. A request that fails (network, timeout, a status other than 200) is sent again with
  identical bytes after 0.5, 1, 2 and 4 s; then the tab treats the connection as lost (1006).
- The receiver answers a repeated `seq` from its one-entry reply cache (also while the first is still held); any other
  `seq` than the next one closes 4400; an unknown `chan` with `seq` > 0 is answered closed 1001 (the receiver
  restarted or dropped it: open a new one). A closed channel is remembered 60 s for retries; a channel with no
  request for 75 s is closed (the WebSocket keep-alive's limit).
- A tab that closes still sends what it has queued (a `BYE` behind a held poll) before it stops.
- Rate and caps as above: the channel's first request counts as a new connection, later ones per sender.

## test.mjs

Ports 47811–47818 on `127.0.0.1`. Each check stops the sender (drain), then compares the sender's sizes with the
receiver's durable counts and reads the receiver's files back against the feed: lost, duplicated and corrupt bytes
must all be 0.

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
