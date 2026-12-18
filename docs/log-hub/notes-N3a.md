# N3a: the link rehearsal, Node side (2026-12-18, unattended night, D93)

P1 of [review-o11-opus.md](review-o11-opus.md) §3.2, Node part. Code and how to run it:
[scripts/harness/log-hub/rehearsal/](../../scripts/harness/log-hub/rehearsal/README.md). The browser feed is N3b, the
public runs N3c.

## What was built

- `rx.mjs` (+ `rx-ws.mjs`): the receiver stand-in. WebSocket (RFC 6455 with fragmented messages) and the POST binding
  on `/link`; Noise from `protocol/ref.mjs` on node:crypto; token (key type 1) from a git-ignored file, never
  printed; sessions with `S` (key type 2) and the two-step commit (cheap, so it is in, unlike P1's sketch); `FILE`,
  `HAVE`, `DATA`, `ACK`, `EVENT`, `BYE`; data fsynced, then the count logged and fsynced, then `ACK`, at least every
  1 s or 1 MiB; `state.json` written atomically with P6's rename retry; trim to the saved count at start (fails loudly
  if short); a disk cap (2 GB) with a rolling window (D91); every byte checked against the feed; one summary line a
  minute in `results/`; the reach kit's guards imported from `reach/guards.mjs`; crash points for the tests.
- `link-core.mjs` + `noise-wc.mjs`: the tab's protocol logic and its Noise on Web Crypto, plain ES modules with
  `subtle`, `WebSocket` and `fetch` injected (N3b imports them unchanged). Two independent Noise implementations meet
  on the wire; `noise-wc.mjs` reproduces the published vector.
- `feed-gen.mjs`: 128-byte lines `offset,seq,text`, any range from (seed, offset); `tx.mjs`: the sender in Node.
- `test.mjs`: checks (a)–(e), 260 s in all. Passes on Node 26 and on Node 22 (CI's).

## Test numbers (final run, `results/test-20261218-004050.json`, all PASS)

| Check | Bytes | Lost / dup / corrupt | `ACK` interval p50 / p99 / max | Generated → `ACK` p50 / p99 |
| --- | --- | --- | --- | --- |
| (a) WS, 120 s at 92 kB/s | 11,041,664 | 0 / 0 / 0 | 986 / 1,054 / 1,059 ms | 19 / 57 ms |
| (a) POST, 120 s at 92 kB/s | 11,132,160 | 0 / 0 / 0 | 986 / 998 / 998 ms | 987 / 1,052 ms |
| (b) WS, 7 crashes and kills | 3,788,672 | 0 / 0 / 0 | | 99 / 856 ms |
| (b) POST, 2 | 2,350,848 | 0 / 0 / 0 | | |
| (c) WS, 4 cuts mid-message | 2,121,088 | 0 / 0 / 0 | | |
| (c) POST, 4 cuts | 1,751,936 | 0 / 0 / 0 | | |
| (d) live tab beside 6 wrong-key probes | 144,640 | 0 / 0 / 0 | | |
| (e) 3 MB cap, 1 MB/s, one kill | 16,374,912 | 0 / 0 / 0 | | |

- Receiver CPU at 92 kB/s: 0.19 % (WS), 0.34 % (POST) of one core.
- Restart to the tab's next step (limit 10 s): `welcome` 24 ms, `commit` 2,169, `durable` 3,056, `have` 986, two kills
  3,172 and 994; POST 4,500 and 4,696 ms. "Stored, answer lost": the tab learnt 90,752 B (WS) and 10,240 B (POST)
  from `HAVE` instead of an `ACK`, and sent nothing twice for them; 130,816 B written but not flushed were trimmed at
  start-up and sent again. Bytes sent twice per drop are the unacknowledged ones only.
- (c): WS drops and resumes about 2 s after each cut; the POST link never dropped (retried requests, 2 answered from
  the reply cache). Raw frames: 5 of 5 (fragmented message 1 gets a valid message 2; half a frame then a cut is
  released; text 4400; 70,000 bytes 1009; Ping before message 1 1008).
- (d): wrong token, the live session's id with a wrong `S`, an unknown id: 4401 over both bindings, 6 of 6.
- (e): the folder peaked at 2,927,655 B under the 3,000,000 B cap, the last 2,743,424 B on disk correct.

Bugs found by the checks and fixed: a POST tab closing during a held poll dropped its queued `BYE` (the session
stayed open at home); the receiver ignored a WebSocket half-close (`end` without `close`: HTTP server sockets allow
half-open), so cut connections lingered; the cap was passed by up to 1 MiB between flushes (now: flush first, drop
only segments wholly below the durable count, 64 KiB kept for metadata).

## Corrections for the freeze

1. **`DATA` "at `offset == held`"**: `held` is `HAVE`'s value; afterwards the receiver expects the end of what it
   has received on that connection (`next`). Say so. **`HAVE`'s `held`** should be the durable count: the stand-in
   flushes the file before it answers, so `held` = written = durable.
2. **Back-off "1 s to 5 min"** cannot meet P1's "resume within 10 s of the path returning". Built: 1, 2, 4, 8 s, then
   10 s while the outage is under 10 minutes, then doubling to 5 min.
3. **Close codes not named:** the receiver's keep-alive close (75 s silent; used 1001); the tab's own closes (`ACK`
   stall, errors; a browser may send only 1000 or 3000–4999; used 4000); framing errors (used RFC 6455's 1002, 1008,
   1009); a POST channel the receiver does not know (used 1001: open a new one).
4. **The sealed `PING`/`PONG` of D87** is not in protocol.md yet (type numbers, who sends, how often); not built.
5. **Appendix B (POST)** is not written; the rules as built and measured are in the rehearsal's README "POST
   binding". One request in flight with a held poll puts the `ACK` latency at about the hold time (p50 987 ms against
   19 ms on WS) but loses nothing and keeps up; the cache answered both retried requests. A tab that closes must
   still send its queued `BYE`.
6. **Unfinished handshakes "a fifth drops the oldest"** lets a stranger evict the owner's handshake; built P2's rule
   (the oldest of the sender holding the most).
7. **"Rejected" before `WELCOME`:** D91 counts only verified rejections, but a 4401/4403 close cannot be verified.
   Built: 4401/4403 before `WELCOME` and a message 2 that fails both count for the 10 minutes and switch a pending
   `S` to the token. Say which.
8. **"`FILE` for each unfinished file"**: unfinished = not closed, or closed but not fully acknowledged, or whose
   `EVENT closed` was not yet sent.
9. **§8's durable-count log** grows a line per file per second (about 4 MB a day): allow compaction (built: an atomic
   rewrite at 1 MiB). A file in parts must fsync a finished part before its count is logged.
10. **Any window or deletion at home** must keep at least the last 4,096 bytes of each file for `HAVE`'s tail hash.
11. **The 10 s limits** for message 1 and the first sealed message apply per POST channel too (no "opening" there).

## For N3b and N3c

- N3b's worker imports `feed-gen.mjs`, `noise-wc.mjs` and `link-core.mjs` unchanged:
  `createLink({ subtle: crypto.subtle, rand: n => crypto.getRandomValues(new Uint8Array(n)), makeTransport, files,
  token, onEvent })` and calls `tick()` on its own timer; `wsTransport(WebSocket, url)` or `postTransport(fetch, url,
  rand)`. X25519 in Web Crypto: Edge 159, Chrome, Firefox 162 (M16). The token must reach the page without a URL or
  a server answer (C7; e.g. typed, or set over CDP in headless runs). The page needs a server of its own or a route
  on `rx.mjs`; its CSP needs `wss://host` and `https://host` for POST (P5).
- Ports: `test.mjs` 47811–47818. N3c runs `rx.mjs --public --port 8787` behind the named tunnel
  (`reachtest.yotasage.com` is in the `Host` list) and adds Funnel's `*.ts.net` name with `--hosts` and its origin
  with `--origins`; Funnel off again after each run (D93).
- Not measured here: real routes, hidden tabs, hours-long runs, bursts (the schedule supports them), receiver CPU
  during catch-up.
