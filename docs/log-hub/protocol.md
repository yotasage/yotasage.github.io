# Log hub: the link protocol, version 1

How the Log hub's tab (the lab side) talks to the receiver (at home). For whoever writes the browser side and the two
receivers (Python first, then Rust, [plan](plan.md) D56), and for the reviewers.

**Status: checked by both reviewers on 2026-12-13 and corrected after their answers (D81); not frozen yet.** It is
frozen in step 0 of the plan, when the reach test has settled O11 and the shared test vectors are generated. Merged from
the two reviewers' third-round specifications, Fable 5.2's as the base, with the owner's decisions D71–D74; section 11
says what came from where and what the last check changed. No code exists.

It carries out: push only (D54), the token never sent (D32), `Noise_NNpsk0_25519_AESGCM_SHA256` (D59), the token kinds
and their limits (D63, D65, D73), the resume secret and its two-step commit (D69, D71), the token's form (D72), the
alerts at home (D58, D74), and the policy's C4, C7 and C8 ([policy](../connections/policy.md)).

## 1. Conventions

- Integers are big-endian. Numbers in JSON are non-negative integers. Ids and keys in JSON are lower-case hex.
- The transport is a WebSocket over `wss:` (O11: unless the reach test shows the lab drops it; the framing below is
  ordered sealed messages after a handshake, so one `POST` per message could carry it later). One binary WebSocket
  message carries one unit. A text message is an error. The receiver does not negotiate `permessage-deflate`.
- No WebSocket message is larger than 65,535 bytes.
- Nothing secret is in the address. The receiver's guard checks `Host` (the public name the operator configured) and
  `Origin` (the site) before the upgrade.
- Times on the wire are durations in milliseconds, never wall-clock times: a lab PC's clock may be far off. Each end
  counts a duration down on its own clock from when the message arrived.
- "Close with 44xx" means: close the WebSocket with that code and do nothing else. Codes sent before the handshake
  completes are hints only: the path can forge them.

## 2. Token and keys

- **Form (D72):** 26 Crockford base32 characters (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`): 1 kind letter, 24 random
  (120 bits), 1 check. Shown in groups of 5-5-4-4-4-4, as the reach kit shows its token (the kit's own token has no
  kind letter: its `makeToken` is not the receiver's).
- **Kinds:** `A` one consent, `B` one run, `C` until changed (30 days at most).
- **Check:** Luhn mod 32 over the first 25 characters, as in `scripts/harness/log-hub/reach/server.mjs`
  (`checkValue`). It catches every single wrong character and every swap of two neighbours except `0` with `Z`.
- **Normalise what was typed:** upper-case; drop spaces and hyphens; `O` to `0`; `I` and `L` to `1`. Reject a wrong
  length, a character outside the alphabet, a kind other than `A`, `B`, `C`, or a wrong check, before any connection.
- **Canonical bytes:** the first 25 characters as ASCII (the check character is not part of the key).
- **Token key:** `SHA-256("loghub-link/1 psk token" || 0x00 || canonical)`.
- **Resume key:** `SHA-256("loghub-link/1 psk resume" || 0x00 || S)`, where `S` is 32 random bytes made by the receiver.

## 3. Header

16 bytes, sent in clear at the start of message 1, and also the Noise prologue:

| Bytes | Field |
| --- | --- |
| 0–3 | `"LHL1"` |
| 4 | version = 1 |
| 5 | key type: 1 token, 2 resume |
| 6 | kind: ASCII `A`, `B` or `C` with a token; 0 with a resume key |
| 7 | 0 |
| 8–15 | session id with a resume key; zero with a token |

Because it is the prologue, any byte changed on the way (a kind `A` made `B`) makes the handshake fail. The receiver
rejects, before anything else: a wrong magic or length (4400), another version (4426), a key type other than 1 or 2, a
kind that does not fit the key type, a non-zero byte 7, a non-zero session id with a token (4400).

## 4. Handshake

The tab is the initiator. Checked against the published vector for this protocol name (snow's
`tests/vectors/cacophony.txt`) by Fable's reference in Node and in Web Crypto in Edge 159, Chrome 158 and Firefox 162
(`scripts/harness/log-hub/protocol/`).

```
h = ck = "Noise_NNpsk0_25519_AESGCM_SHA256"        (exactly 32 bytes)
h = SHA256(h || header)
HMAC is HMAC-SHA256
HKDF(ck, x): t = HMAC(ck, x); o1 = HMAC(t, 01); o2 = HMAC(t, o1||02); o3 = HMAC(t, o2||03)
psk:      ck, th, k = HKDF(ck, psk);  h = SHA256(h || th);  n = 0
e (key E): h = SHA256(h || E);  ck, k = HKDF(ck, E);  n = 0
payload:  c = AES-256-GCM(k, nonce(n++), ad = h, "");  h = SHA256(h || c)
ee:       ck, k = HKDF(ck, X25519(own e, their E));  n = 0
split:    k_tab_to_rx, k_rx_to_tab = HKDF(ck, "")
nonce(n) = 00 00 00 00 || n as 8 bytes
```

- **Message 1** (tab): header, then `psk`, `e`, empty payload: 16 + 32 + 16 = 64 bytes.
- **Message 2** (receiver): `e`, `ee`, empty payload: 32 + 16 = 48 bytes.
- The receiver finds the key and verifies message 1's tag **before** it makes a key pair or does any X25519.
  Key type 2: the session with that id. Key type 1: every live token of that kind (16 at most); if none verifies, also
  the last 16 dead tokens (spent or expired), only to choose the close code: a dead token closes with 4403, no key at
  all with 4401.
- Both ends reject an all-zero X25519 result (RFC 7748 §6.1). In a browser a low-order point makes Web Crypto throw
  (`OperationError` in Chromium, `DataError` in Firefox): the tab treats any X25519 error as a failed handshake.
- After the split each direction counts from 0, with empty associated data.
- Message 1 must arrive within 10 s of the WebSocket opening, and the tab's first sealed message within 10 s of
  message 2: else close with 4408.

## 5. Sealed messages

Each is one AES-256-GCM message under its direction's key and counter. The plaintext is a type byte and a body, at
most 65,519 bytes. A decrypt failure, an unknown type, a type from the wrong side or in the wrong state or order, or a
malformed body closes with 4400. JSON bodies are one UTF-8 object of at most 4,096 bytes with exactly the keys listed
(the ones marked "only" present exactly then); an unknown or missing key or a wrong type is malformed (the list is
closed, C4). Text limits count UTF-8 bytes.

| Type | From | Body |
| --- | --- | --- |
| `01 HELLO` | tab | JSON `build` (the hub's build id, 64 bytes at most), `end_in` (ms until the link ends, or `null`: when the shared loggers stop) |
| `02 WELCOME` | receiver | JSON `session` (8 bytes), `run` (8 bytes: the run's folder at home), `s` (32 bytes; only after a key type 1 handshake), `kind`, `expires_in` (ms until the receiver ends the session, or `null`: no time limit), `window` (bytes, 32,768 to 16,777,216) |
| `03 CONFIRM` | tab | empty (1 byte in all) |
| `04 COMMITTED` | receiver | empty |
| `10 FILE` | tab | JSON `id` (16 random bytes), `name` (200 bytes at most), `format` (`text`, `csv` or `json`), `state` (`open` or `closed`), `size` (only when closed) |
| `11 HAVE` | receiver | id (16) \| held (8) \| SHA-256 of the last min(held, 4096) bytes (32): 57 bytes in all |
| `12 DATA` | tab | id (16) \| offset (8) \| 1–32,768 bytes: 26 to 32,793 bytes in all |
| `13 ACK` | receiver | id (16) \| durable bytes (8): 25 bytes in all |
| `14 EVENT` | tab | JSON `type` and its own keys only: `closed` (`id`, `size`), `abandoned` (`id`), `replaced` (`id`, `by`), `health` (`source`, 64 bytes at most; `state`: `ok`, `silent`, `gap` or `ended`) |
| `20 BYE` | either | JSON `reason`: from the tab `stop`, `end`, `rekey`; from the receiver `stop`, `expired`, `quota`, `disk`, `shutdown` |

**Order.** `HELLO` is the tab's first sealed message and `WELCOME` the receiver's. `CONFIRM` is valid only as the
tab's second sealed message. `FILE`, `DATA` and `EVENT` are accepted only in a committed session, and the tab waits
for `COMMITTED` before it sends one. On one connection: `DATA` for an id only after that connection's `FILE` and
`HAVE` for it; a second `FILE` for the same id is malformed; `EVENT replaced` comes before the new id's `FILE`.

**`format`** uses the logging engine's names; the receiver maps them to `.txt`, `.csv` and `.jsonl`. **`health`
states:** `ok` the source feeds as expected again; `silent` nothing has come from a source whose feed is on, for longer
than the hub's limit; `gap` the hub missed data that catching up could not fill; `ended` the feed was stopped at the
lab.

## 6. Rules

- **Nothing before `HELLO`.** The receiver changes nothing (no state, no file, no token spent, no older connection
  closed, no "last use") until `HELLO` decrypts. Then it closes any older connection of that session with 4409: a
  recorded message 1 replayed by someone on the path costs one X25519 and takes nothing over.
- **`FILE` and `HAVE`.** The tab announces each file it will send; the receiver answers with what it holds (`held` = 0
  and the hash of nothing, `e3b0c442…b855`, for a file it has not seen). The receiver names the file itself
  (`0001_<slug>.<ext>`), in the run's folder.
- **On `HAVE`** the tab compares: if its own file is shorter than `held`, or the hash of its own bytes
  `[held − min(held, 4096), held)` differs, it sends `EVENT replaced` and starts a new id from 0 (the receiver keeps
  the old file, marked). If `held` is below an `ACK` the tab has seen for that id **in the same run**, the tab stops
  the link and asks the visitor. The tab keeps the highest `ACK` per file id and run with the file's own journal data,
  so it survives a reload; a new `run` at home starts from nothing.
- **`DATA`** is accepted only at `offset == held` for that id, and never beyond a closed file's `size`; anything else
  closes with 4400. The tab sends only flushed bytes up to the end of a whole record: one `DATA` may end anywhere (a
  record longer than 32,768 bytes takes several), but what has been sent in all never runs past the last whole,
  flushed record.
- **Flow.** The tab keeps at most `window` bytes (default 2 MiB) unacknowledged, over all files. The receiver makes
  data durable and sends `ACK` at least every second, or every 1 MiB, while there is something new. An `ACK` never
  falls and never deletes anything on the lab side; a falling `ACK` closes with 4400 and the tab stops and asks.
- **`BYE`** is the last message of its sender, which then closes with 1000. After the tab's `stop` or `end` the
  session is over and both ends forget `S`. After `rekey` the receiver keeps `S` and the tab reconnects at once.
  After the receiver's `stop` (stopped or revoked at home), `expired`, `quota` or `disk` the tab does not retry, says
  why, and keeps logging locally. After `shutdown` the tab retries with back-off: the receiver's state is on disk.
- **New keys.** Keys never change within a connection. The tab sends `BYE rekey` and reconnects when either counter
  reaches 2^31, and after 24 hours on one connection. An end whose counter would reach 2^32 closes with 4400.
- **Keep-alive.** The receiver sends a WebSocket protocol Ping every 20 s and closes a connection after 75 s without a
  Pong or a message. The browser answers Pings without the page. The tab runs no timer on the page: on its worker's
  ticks it closes and reconnects when no `ACK` has advanced for 30 s while data is unacknowledged. (An idle connection
  that died unseen is therefore found within 30 s of the next data.)

## 7. Flows

**First consent.** Message 1 (token) → message 2 → `HELLO` → `WELCOME` with `session`, `run` and `s` → `CONFIRM` →
`COMMITTED` → `FILE` / `HAVE` / `DATA` / `ACK`.

- The receiver saves the pending session (id, resume key, token, kind) to disk **before** `WELCOME`, and the commit
  **before** `COMMITTED`.
- The tab wipes the typed token from its memory when `COMMITTED` arrives, not before. (The dialog's field was cleared
  at the click that confirmed, policy C7.)
- At the commit a kind `A` token is spent; with kinds `B` and `C` any earlier session of that token ends (its
  connection closed with 4409, its `S` dead) and home is alerted (D65).
- A token has at most one committed session and one pending session. A new token handshake that reaches `HELLO`
  replaces the pending one: its connection is closed with 4409 and its `S` is dead; a committed session is not touched
  until the new one commits. A pending session that is not committed within 15 minutes is dropped.

**A drop during the first consent.** Until the commit the receiver accepts the token or the pending `S`:

| The tab has | It reconnects with | Then |
| --- | --- | --- |
| no `WELCOME` yet (token only) | the token | a new pending session replaces the old one |
| `WELCOME`, but no `COMMITTED` (token and `S`) | `S`; if that is rejected, the token | `HELLO` → `WELCOME` without `s` → `CONFIRM` → `COMMITTED`; if the receiver had committed already, it answers `COMMITTED` again, without alerting again |

So `CONFIRM` is sent after any `WELCOME` for which the tab still holds the token. One loss is accepted: a reload
between the receiver's commit and `COMMITTED` spends a kind `A` token that the visitor never saw working.

**Reconnect after a drop.** Message 1 (resume key, session id) → message 2 → `HELLO` → `WELCOME` without `s` → `FILE`
for each unfinished file → `HAVE` → `DATA` from `held`. Back-off from 1 s to 5 min, on worker ticks.

**A rejected resume** (the receiver closes before `WELCOME`, or message 2 does not verify) looks like a network fault
and the path can forge it. The tab keeps trying; after about 10 minutes of nothing but rejections it stops, shows "new
consent needed" and keeps logging locally.

**Fresh consent after a reload.** `S` is gone with the page, so the visitor clicks and types again (C1):

- kind `A`: the token is spent (4403); a new one from home is needed;
- kinds `B` and `C`: the same token while it is valid; at the commit the old session ends and home is alerted. Whoever
  holds such a token can end the real session this way at any time; the alert at home is the answer to that (D65).

In every case files continue by id in the run's folder, checked by `HAVE`.

**Someone else has the token.** The first commit wins. With kind `A` the visitor then sees "spent"; the other party can
write junk within the quota and can read nothing unless they also sit on the path. Home is alerted at every commit.

**How long `S` lasts:** until the earliest of the link's end (`HELLO`'s `end_in`), Stop (`BYE stop`), the kind's
expiry, a newer commit for the same token, or revocation at home. It is never rotated.

## 8. The receiver's state and limits

- **On disk.** A state file written whole (temporary file, flush to disk, rename, with a short retry when Windows
  refuses the rename; on POSIX the folder is flushed too) holds the tokens (kind, made, expiry, last use, bytes and
  files used, spent) and the sessions (id, pending or committed, made). The files' durable counts go to an
  append-only log beside it, not into the state file (one write per `ACK`, for up to 10,000 files). Order: file data
  flushed, then the count logged and flushed, then `ACK`. Keys are stored as derived (the token key, the resume key),
  never the token or `S` itself: a token cannot be shown again after the receiver restarts. A reboot at home does not
  end a run (D71).
- **At start-up** the receiver trims an unsaved tail back to the saved count and fails loudly if a file is shorter.
- **Limits (D73, changed only at home):** kind `B` ends 7 days after the token was made; kind `C` after 30 days at
  most; a token expires after 96 h without use (D83), counted only while none of its connections is open ("use" is a
  `HELLO` that decrypted); a token may write 10 GiB and 10,000 files (`BYE quota`). Kind `A` has no time limit of its
  own: it ends with its one session (`expires_in` is `null` unless the tab's `end_in` or the idle rule sets one). A
  kind that runs out during a session ends it with `BYE expired`.
- **Connections:** one per session; 8 in all, of which at most 4 that have not finished the handshake (a fifth drops
  the oldest of those); a handshake rate limit.
- **Alerts at home (D74):** a desktop notification and a line in the receiver's window, and the operator's own
  command if one is set. Sent when a session is committed (every consent), a fresh consent ends an earlier session, a
  session goes silent for N minutes (N set at home), a session ends, a quota or the disk is full, or a `health` event
  says a source is not well. The window always shows each token's last use.

## 9. Close codes

1000 after `BYE`; 4400 protocol; 4401 unknown key; 4403 spent or expired; 4408 handshake timeout; 4409 superseded;
4426 version; 4429 rate limit.

## 10. Shared test vectors

One file (`helper/spec/vectors.json`) that the browser side (Web Crypto), the Python receiver with `cryptography`, the
Python receiver's pure fallback, and the Rust receiver must all pass.

1. **Token** (computed 2026-12-13 in Node; Fable recomputed all rows in Python and got the same):

   | Typed | Canonical | Token key |
   | --- | --- | --- |
   | `a0123-45678-9abc-defg-hjkm-npq4` | `A0123456789ABCDEFGHJKMNPQ` | `7701ba3c6e2f6d96f7333c45cef515b506c71588ca95559bd913d7740961dc6c` |
   | `a o123-4567 8-9abc defg-hjkm npq4` | the same | the same |
   | `B0123-45678-9ABC-DEFG-HJKM-NPQ2` | `B0123456789ABCDEFGHJKMNPQ` | `ef4891c2cbe3db0c046d679dadc25d8cf2066c6b15582eab3d9c14c9f74e6e08` |
   | `CZYXW-VTSRQ-PNMK-JHGF-EDCB-A988` | `CZYXWVTSRQPNMKJHGFEDCBA98` | `3e589f68f1046d01fba5d2a2b3bf8d245f4abe53f505ac86a2c42025e5f88dcc` |
   | `A0000-00000-0000-0000-0000-000C` | `A000000000000000000000000` | `4146eb2e31fa8b514fa687a5cece21d6de7760ab5e9443682c1a518e3286b74c` |
   | `A0Z23-45678-9ABC-DEFG-HJKM-NPQ7` | `A0Z23456789ABCDEFGHJKMNPQ` | `4840b1a4dcc5aa5e91599052e423f71ae4da1ef8b34a027975aaf338c57dabef` |
   | `AZ023-45678-9ABC-DEFG-HJKM-NPQ7` | `AZ023456789ABCDEFGHJKMNPQ` | `b0ebbb7f7159f190a14c63a8ac4733d86b117c859334493ffe82cad6ac52e701` |

   The last two differ by a swap of `0` and `Z` and both pass the check: the one swap Luhn mod 32 cannot see. That is
   known and stays (a mistyped token fails the handshake; nothing is lost).
   Rejects: `A0123-45678-9ABC-DEFG-HJKM-NPQ5` (check), 25 and 27 characters, a `U`, and
   `D0123-45678-9ABC-DEFG-HJKM-NPQY` (kind `D` with a valid check).
   Resume key for `S` = `00 01 … 1f`: `cefe0ff661ca6192ad1b4603a46bff9ea0a4e35ec2bad747d2acc175db333ae5`.
2. **The published Noise vector** for this exact protocol name.
3. **Own transcripts** with fixed ephemeral keys, one per key type: both messages, the handshake hash, both keys, and
   the sealed messages at n = 0, 1, 2 each way. To be generated at the freeze.
4. **Handshake negatives**, each expected as "rejected", never as a named error: a wrong key; any header byte changed
   (kind `A` to `B`; byte 7 non-zero); wrong lengths; a non-empty payload; low-order X25519 points; one bit flipped in
   a ciphertext or tag. And one positive: a public key with its top bit set gives the same result as with it cleared
   (the browsers ignore that bit; the Python fallback must too).
5. **Sealed-message negatives:** replayed, reordered and dropped messages; `CONFIRM` not as the second message.
6. **Primitives for the Python fallback:** RFC 7748, RFC 4231, AES-256-GCM including the empty plaintext.
7. **Codecs:** golden bytes for each message type; offsets above 2^32; rejects for an unknown type, a text message, an
   oversize message, bad JSON, an unknown key, a `name` over 200 bytes that is under 200 characters, a `window` out of
   range and a wrong direction.
8. **Tail hash** at held = 0, 1, 100, 4095, 4096, 4097, 10000.
9. **File names:** the receiver's sanitiser against `..`, `CON`, `NUL`, control characters, NUL bytes and names over
   200 bytes.
10. **Black-box scenarios**, run against both receivers: a drop before `WELCOME`, before `CONFIRM` and before
    `COMMITTED`; a receiver restart at each of those and mid-session; a pending session replaced, and one that
    expires; a resume with a dead pending `S` falling back to the token; a replayed message 1 that must not take over;
    a spent token (4403), an expired one, an unknown one (4401); `DATA` before `FILE`, a second `FILE` for one id,
    `offset` not equal to `held`; an `ACK` that falls; a fresh consent with a `B` token ending the old session; five
    connections that never finish the handshake.

## 11. Where it came from

**From Fable's specification:** the header on the wire as the prologue, the key labels, the handshake steps, the
message set (`FILE` and `HAVE` per file), 32 KiB data, the window and `ACK` rules, the flows, the close codes, the
vector list, and the fixes to D69 (two-step commit, saved state, take-over after `HELLO`, the life of `S`, no
rotation, giving up after ten minutes of rejections).

**From Gemini's specification:** no `permessage-deflate`; the size caps on JSON bodies; `HELLO` and `WELCOME` as each
side's first message; rekeying at 2^31 rather than close to 2^32; the vectors for file names, large offsets, flipped
bits and non-empty handshake payloads; four implementations passing one vector file. Not taken: the kind packed into
the first character's bits and 16 canonical bytes (D72 chose a kind letter and ASCII); a prologue that is not sent
(the receiver could not tell a resume from a consent); the raw secret as the key; `consent_id` with a grace window
(the two-step commit covers that case); Damm's check in place of Luhn's.

**Added in the merge by Claude:** `CONFIRM` after a resume handshake too; one pending session per token; `FILE`,
`DATA` and `EVENT` only once committed; strict JSON; the tab's own liveness rule; the numbers; who may send which
`BYE`; the state on disk.

**Changed by the last check (2026-12-13, D81).** Both reviewers walked the two-step commit and found no stranded end
and no wrongly accepted key once these were in:

- from both: `CONFIRM` only as the second sealed message; a pending session's expiry, and its connection closed when
  replaced; dead tokens tried so that 4403 can be sent; the liveness rule on `ACK` progress (the first wording made a
  slow uplink reconnect forever); `BYE expired`; `expires_in` may be `null` for kind `A`; the idle rule not ending a
  live session; the `format` and `health` lists closed now; a limit on connections that have not finished the
  handshake; the order of `FILE`, `HAVE` and `DATA` on a connection;
- from Fable: `run` in `WELCOME` and `ACK`s remembered per run; the fallback to the token when a pending `S` is
  rejected; `name` limited in bytes; any X25519 error as a failed handshake, and the top-bit vector; durable counts in
  an append-only log; an alert at every commit; the `0`/`Z` and kind `D` rows;
- from Gemini: durations instead of wall-clock times; strict header checks; exact message lengths and the `window`
  bounds; the write order on disk.

Neither reviewer has seen the `health` states' meanings, the 15 minutes for a pending session (they proposed 10 and
15), or the limit of 4 unfinished handshakes with the oldest dropped (they proposed a split and a drop; this is both).
