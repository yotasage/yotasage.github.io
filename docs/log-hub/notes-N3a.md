# N3a: the link rehearsal, Node side (2026-12-18, unattended night, D93)

P1 of [review-o11-opus.md](review-o11-opus.md) §3.2, Node part. Code and how to run it:
[scripts/harness/log-hub/rehearsal/](../../scripts/harness/log-hub/rehearsal/README.md). The browser feed is N3b, the
public runs N3c. Reviewed by Gemini 4 Neon ([review-N3a-gemini.md](review-N3a-gemini.md)); "Review round" below.

## What was built

- `rx.mjs` with `rx-store.mjs`, `rx-post.mjs`, `rx-ws.mjs`: the receiver stand-in. WebSocket (RFC 6455, fragmented
  messages) and POST bindings on `/link`; Noise from `protocol/ref.mjs` on node:crypto; token (key type 1) from a
  git-ignored file, never printed; sessions with `S` (key type 2) and the two-step commit; `FILE`, `HAVE`, `DATA`,
  `ACK`, `EVENT`, `BYE` with §5's checks; data fsynced, then the count logged and fsynced, then `ACK`, at least every
  1 s or 1 MiB; `state.json` atomic with P6's rename retry, failing closed; trim to the saved count at start (fails
  loudly if short); a rolling window under a disk cap (D91); every byte checked against the feed; a summary line a
  minute in `results/`; the reach kit's guards; crash points and stdin commands for the tests.
- `link-core.mjs` + `noise-wc.mjs`: the tab's protocol logic and its Noise on Web Crypto, plain ES modules with
  `subtle`, `WebSocket` and `fetch` injected (N3b imports them unchanged). Two independent Noise implementations meet
  on the wire. `feed-gen.mjs`: 128-byte lines `offset,seq,text` from (seed, offset); `tx.mjs`: the sender in Node.
- `test.mjs`: (0), (a)–(f), 347 s; passes on Node 26 and on Node 22 (CI's).

## Test numbers (after the review round, `results/test-20261218-011423.json`, all PASS)

| Check | Bytes | Lost / dup / corrupt | `ACK` interval p50 / p99 / max | Generated → `ACK` p50 / p99 |
| --- | --- | --- | --- | --- |
| (a) WS, 120 s at 92 kB/s | 11,042,560 | 0 / 0 / 0 | 988 / 998 / 1,000 ms | 38 / 42 ms |
| (a) POST, 120 s at 92 kB/s | 11,103,360 | 0 / 0 / 0 | 988 / 996 / 997 ms | 989 / 1,089 ms |
| (b) WS, 7 crashes and kills | 4,324,352 | 0 / 0 / 0 | | 114 / 859 ms |
| (b) POST, 2 | 2,342,272 | 0 / 0 / 0 | | |
| (c) WS / POST, 4 cuts each | 2,120,576 / 1,752,320 | 0 / 0 / 0 | | |
| (d) live tab beside 6 wrong-key probes | 144,000 | 0 / 0 / 0 | | |
| (e) 3 MB cap, 1 MB/s, one kill | 16,022,912 | 0 / 0 / 0 | | |
| (f) compaction, stall, rekey ×2, replaced | 4,641,152 | 0 / 0 / 0 | | |

- Receiver CPU at 92 kB/s: 0.44 % (WS), 0.30 % (POST) of one core.
- Restart to the tab's next step (limit 10 s): `welcome` 2,117 ms, `commit` 1,967, `durable` 2,847, `have` 992, kills
  3,073 and 2,937; POST 4,507 and 4,612. "Stored, answer lost": 91,008 B (WS) and 99,456 B (POST) learnt from `HAVE`,
  not sent again; 141,184 B written but not flushed trimmed at start-up and sent again.
- (c) WS resumes about 2 s after each cut; the POST link never dropped (2 retries answered from the cache). Raw frames
  5 of 5. (d) 6 of 6 refused with 4401. (e) folder at most 2,929,839 B under 3,000,000 B, last 2,915,712 B correct.
- (f) 7 of 7: compactions before and after a kill (4 each), the receiver's `BYE stop` ends the tab over both
  bindings, no false stall over 4.5 s idle gaps with a 3 s limit and a muted receiver left and resumed, 3 and 4
  rekeys, `EVENT replaced` with the new id sent whole.

## Review round (Gemini 4 Neon on `98563d2c`)

Every finding was checked against the code; all were right. Fixed:

1. Compaction wrote stale counts: compaction now runs only after `held`/`firstSeg`/`closedSize` are in memory
   (`rx-store.mjs`), tested in (f).
2. A refused rename went on as saved: `writeAtomic` throws; `HELLO`/`CONFIRM` restore the old state and close 1013
   (try later) before `WELCOME`/`COMMITTED`; a refused compaction keeps the old log and waits another
   `--compact-bytes`.
3. The close overtook a receiver's `BYE`: the close now runs in the same queue as the units; (f) checks `BYE stop`.
4. POST shutdown and rekey dropped `EVENT closed`/`BYE`: `closing` phase, then the transport's `drain()` before the
   close; `finish()` now asserts `EVENT closed` and the session gone (a-post had `"events":{}` before).
5. False `ACK` stall after idle: counted from when data became unacknowledged (`unackedSince`); tested in (f).
6. `MAX_CONNS` refused before evicting pending ones: at 8, a pending connection is evicted first.
7. Pre-auth DoS: 500 POSTs/s per sender before the body, 4 MiB per sender and 16 MiB of bodies in all, 15 s,
   `maxConnections` 512, unknown-channel POSTs rate-limited, refused handshakes not kept, 64 channels, 64 fragments.
8. Catch-up rate: the snapshot is taken before `acked` moves.
9. Writes past a full cap: `writeData` refuses and the tab gets `BYE disk`; counts change only after an unlink
   works, refused unlinks are retried.
10. `sealSend` errors close the connection instead of going unhandled.
11. A bad POST `seq` closes the channel; chunked bodies are read (capped).
12. `rejectSince` resets on any other close, and 4401/4403 in `hello` count.
13. Done: §5 checks on `EVENT` (`health` 64 bytes and states, `abandoned`/`replaced`/`closed` for a known file of the
    run), JSON capped before parsing on both sides, `WELCOME` `kind`/`expires_in`/`session` checked, the receiver's
    `BYE` reasons checked, a closed `FILE` shorter than what is held is answered with `HAVE` (no `DATA` accepted),
    pending sessions dropped after 15 minutes (closed 4403), the tab stops on `HAVE` below an `ACK` by default
    (`--lenient` to go on). None contradicted protocol.md.
14. Torn log lines ignored (and cut off), counts must not fall, `--segment` at least 4096.
15. Assertions added (`EVENT closed`, session gone, no replacement, nothing unverifiable, `trimmed` > 0, POST
    `HAVE` > 0, `firstSeg` > 0, the cap polled through the drain) and the targeted tests (0) and (f).
16–18. Nits: 1005/1006/1015 never sent (1000 instead); `Content-Length` must be an integer, under 20 is 400; the
    ephemeral private key is not extractable, bytes sent twice are counted in `pump()`, the alphabet is 64 characters.

## Corrections for the freeze (amended after the review)

1. **`DATA` "at `offset == held`"**: `held` is `HAVE`'s value; afterwards the receiver expects the end of what it
   received on that connection (`next`). **`HAVE`'s `held`** is the durable count: flush before answering, or trim
   to the durable count.
2. **Back-off "1 s to 5 min"** cannot meet P1's "resume within 10 s". Built: 1, 2, 4, 8 s, then 10 s while the
   outage is under 10 minutes, then doubling once per further 10 minutes up to 5 min; each delay ±10 % jitter.
3. **Close codes:** a protocol error from the tab is 4400; its own closes (`ACK` stall, local errors) 4000 (a browser
   may send only 1000 or 3000–4999); the receiver's keep-alive close 1001; framing errors 1002, 1008, 1009; a POST
   channel the receiver does not know 1001; a state that could not be saved 1013. 1005, 1006 and 1015 never on the
   wire.
4. **The sealed `PING`/`PONG` of D87** is not in protocol.md: type numbers, empty bodies, who sends and how often,
   and how it meets the 30 s `ACK`-stall rule and the 75 s keep-alive. Not built.
5. **Appendix B (POST)**: as built in the README: a bad `seq` closes the channel; a refused `seq` 0 is not cached;
   chunked bodies accepted; a closing tab drains its `BYE`, and reads a closed reply's units before the close;
   `seq` is 32-bit. One request in flight with a held poll puts the `ACK` latency at about the hold time (p50 989 ms
   against 38 ms on WS) but loses nothing.
6. **Unfinished handshakes:** "a fifth drops the oldest" lets a stranger evict the owner's; built P2's rule (the
   oldest of the sender holding the most), and at the 8-connection limit a pending one is evicted before refusing.
7. **Rejections before `WELCOME`** (D91): 4401/4403 in `hs` or `hello` and a message 2 that fails count, and switch
   a pending `S` to the token, only while no other kind of close comes between; say so.
8. **"`FILE` for each unfinished file"**: not closed, or closed and not fully acknowledged, or its `EVENT closed`
   unsent; no second `EVENT closed` when `FILE` said closed and `held` equals the size.
9. **§8's log**: compaction allowed, but only from counts already made durable (never stale); torn last lines are
   ignored and counts never fall at start-up; a rename that gives up after the retries fails closed (no `WELCOME` or
   `COMMITTED` without the state on disk; the receiver tells the person at home). A file in parts fsyncs a finished
   part before its count is logged.
10. **Any window or deletion at home** keeps at least the last 4,096 bytes of each file (segments ≥ 4 KiB).
11. **The 10 s limits**: per POST channel, message 1 is `seq` 0's body, so the 10 s from message 2 to `HELLO`
    (plus the HTTP timeouts) is the one that matters.
12. **New: a closed file shorter than what is held** (`FILE` closed with `size` < `held`) must be answered with
    `HAVE`, not refused, so the tab can replace it (§6); no `DATA` for it is accepted.
13. **New: the receiver at its connection limit** evicts a pending connection before it refuses a new one.

## For N3b and N3c

- N3b's worker imports `feed-gen.mjs`, `noise-wc.mjs` and `link-core.mjs` unchanged:
  `createLink({ subtle: crypto.subtle, rand: n => crypto.getRandomValues(new Uint8Array(n)), makeTransport, files,
  token, onEvent })` and calls `tick()` on its own timer; `wsTransport(WebSocket, url)` or `postTransport(fetch, url,
  rand)`. X25519 in Web Crypto: Edge 159, Chrome, Firefox 162 (M16). The token must reach the page without a URL or
  a server answer (C7; e.g. typed, or set over CDP in headless runs). The page needs a server of its own or a route
  on `rx.mjs`; its CSP needs `wss://host` and `https://host` for POST (P5).
- Ports: `test.mjs` 47811–47823. N3c runs `rx.mjs --public --port 8787` behind the named tunnel
  (`reachtest.yotasage.com` is in the `Host` list) and adds Funnel's `*.ts.net` name with `--hosts` and its origin
  with `--origins`; Funnel off again after each run (D93).
- Not measured here: real routes, hidden tabs, hours-long runs, bursts at high rates, receiver CPU during catch-up.
