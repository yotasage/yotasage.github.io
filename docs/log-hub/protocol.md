# Log hub: the link protocol, version 1

How the Log hub's tab (the lab side) talks to the receiver (at home). For whoever writes the browser side and the two
receivers (Python first, then Rust, [plan](plan.md) D56), and for the reviewers.

**Status: a draft for one last check (D75), not frozen.** Merged on 2026-12-13 from the two reviewers' third-round
specifications, Fable 5.2's as the base, with the owner's decisions D71–D74. What came from where, and what the merge
added, is listed at the end; those points are what the last check should look at first. No code exists.

It carries out: push only (D54), the token never sent (D32), `Noise_NNpsk0_25519_AESGCM_SHA256` (D59), the token kinds
and their limits (D63, D65, D73), the resume secret and its two-step commit (D69, D71), the token's form (D72), the
alerts at home (D58, D74), and the policy's C4, C7 and C8 ([policy](../connections/policy.md)).

## 1. Conventions

- Integers are big-endian. Ids and keys in JSON are lower-case hex.
- The transport is a WebSocket over `wss:` (O11: unless the reach test shows the lab drops it; the framing below is
  ordered sealed messages after a handshake, so one `POST` per message could carry it later). One binary WebSocket
  message carries one unit. A text message is an error. The receiver does not negotiate `permessage-deflate`.
- No WebSocket message is larger than 65,535 bytes.
- Nothing secret is in the address. The receiver's guard checks `Host` (the public name the operator configured) and
  `Origin` (the site) before the upgrade.
- "Close with 44xx" means: close the WebSocket with that code and do nothing else. Codes sent before the handshake
  completes are hints only: the path can forge them.

## 2. Token and keys

- **Form (D72):** 26 Crockford base32 characters (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`): 1 kind letter, 24 random
  (120 bits), 1 check. Shown in groups of 5-5-4-4-4-4, as the reach kit shows its token.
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

Because it is the prologue, any byte changed on the way (a kind `A` made `B`) makes the handshake fail.

## 4. Handshake

The tab is the initiator. Checked by Fable's reference implementation against the published vector for this protocol
name (snow's `tests/vectors/cacophony.txt`).

```
h = ck = "Noise_NNpsk0_25519_AESGCM_SHA256"        (exactly 32 bytes)
h = SHA256(h || header)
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
- The receiver checks message 1's length, magic and version, finds the key (key type 1: every token of that kind it
  has made that is still valid, 16 at most; key type 2: the session with that id) and verifies message 1's tag
  **before** it makes a key pair or does any X25519. No key verifies: close with 4401.
- Both ends reject an all-zero X25519 result (RFC 7748 §6.1).
- After the split each direction counts from 0, with empty associated data.
- Message 1 must arrive within 10 s of the WebSocket opening, and the tab's first sealed message within 10 s of
  message 2: else close with 4408.

## 5. Sealed messages

Each is one AES-256-GCM message under its direction's key and counter. The plaintext is a type byte and a body, at
most 65,519 bytes. A decrypt failure, an unknown type, a type from the wrong side or in the wrong state, or a malformed
body closes with 4400. JSON bodies are one UTF-8 object of at most 4,096 bytes with exactly the keys listed; an unknown
or missing key or a wrong type is malformed (the list is closed, C4).

| Type | From | Body |
| --- | --- | --- |
| `01 HELLO` | tab | JSON `build` (the hub's build id), `end` (when the link ends, ms since 1970, or `null`: when the shared loggers stop) |
| `02 WELCOME` | receiver | JSON `session` (8 bytes), `s` (32 bytes; only after a token handshake), `kind`, `expires` (ms since 1970), `window` (bytes) |
| `03 CONFIRM` | tab | empty |
| `04 COMMITTED` | receiver | empty |
| `10 FILE` | tab | JSON `id` (16 random bytes), `name` (at most 200 characters), `format` (a closed list, fixed at the freeze), `state` (`open` or `closed`), and `size` when closed |
| `11 HAVE` | receiver | id (16) \| held (8) \| SHA-256 of the last min(held, 4096) bytes (32) |
| `12 DATA` | tab | id (16) \| offset (8) \| 1–32,768 bytes |
| `13 ACK` | receiver | id (16) \| durable bytes (8) |
| `14 EVENT` | tab | JSON `type`: `closed` (`id`, `size`), `abandoned` (`id`), `replaced` (`id`, `by`), `health` (`source`, `state`) |
| `20 BYE` | either | JSON `reason`: from the tab `stop`, `end`, `rekey`; from the receiver `stop`, `quota`, `disk`, `shutdown` |

`HELLO` is the tab's first sealed message and `WELCOME` the receiver's. `FILE`, `DATA` and `EVENT` are accepted only in
a committed session.

## 6. Rules

- **Nothing before `HELLO`.** The receiver changes nothing (no state, no file, no token spent, no older connection
  closed) until `HELLO` decrypts. Then it closes any older connection of that session with 4409: a recorded message 1
  replayed by someone on the path cannot take a session over.
- **`FILE` and `HAVE`.** The tab announces each file it will send; the receiver answers with what it holds (`held` = 0
  and the hash of nothing for a file it has not seen). The receiver names the file itself (`0001_<slug>.<ext>`, the
  extension from its own list by `format`), in the run's folder.
- **On `HAVE`** the tab compares: if its own file is shorter than `held`, or the hash of its own bytes
  `[held − min(held, 4096), held)` differs, it sends `EVENT replaced` and starts a new id from 0 (the receiver keeps
  the old file, marked). If `held` is below an `ACK` the tab has seen for that id, the tab stops the link and asks the
  visitor.
- **`DATA`** is accepted only at `offset == held` for that id; anything else closes with 4400. The tab sends only
  flushed, whole records, and nothing beyond a closed file's `size`.
- **Flow.** The tab keeps at most `window` bytes (default 2 MiB) unacknowledged, over all files. The receiver makes
  data durable and sends `ACK` at least every second, or every 1 MiB, while there is something new. An `ACK` never
  falls and never deletes anything on the lab side.
- **`BYE`** is the last message of its sender, which then closes with 1000. After the tab's `stop` or `end` the
  session is over and both ends forget `S`. After `rekey` the tab reconnects at once. After the receiver's `stop`
  (stopped or revoked at home), `quota` or `disk` the tab does not retry, says why, and keeps logging locally. After
  `shutdown` the tab retries with back-off: the receiver's state is on disk.
- **New keys.** Keys never change within a connection. The tab sends `BYE rekey` and reconnects when either counter
  reaches 2^31, and after 24 hours on one connection. An end whose counter would reach 2^32 closes with 4400.
- **Keep-alive.** The receiver sends a WebSocket protocol Ping every 20 s and closes a connection after 75 s without a
  Pong or a message. The browser answers Pings without the page. The tab runs no timer on the page: on its worker's
  ticks it closes and reconnects when data has waited 30 s for an `ACK`.

## 7. Flows

**First consent.** Message 1 (token) → message 2 → `HELLO` → `WELCOME` with `session` and `s` → `CONFIRM` →
`COMMITTED` → `FILE` / `HAVE` / `DATA` / `ACK`.

- The receiver saves the pending session (id, resume key, token, kind) to disk **before** `WELCOME`, and the commit
  **before** `COMMITTED`.
- The tab wipes the typed token from its memory when `COMMITTED` arrives, not before. (The dialog's field was cleared
  at the click that confirmed, policy C7.)
- At the commit a kind `A` token is spent; with kinds `B` and `C` any earlier session of that token ends (its
  connection closed with 4409, its `S` dead) and home is alerted (D65).
- A token has one pending session at most. A new token handshake that reaches `HELLO` replaces it.

**A drop during the first consent.** Until the commit the receiver accepts the token or the pending `S`:

| The tab has | It reconnects with | Then |
| --- | --- | --- |
| no `WELCOME` yet (token only) | the token | a new pending session replaces the old one |
| `WELCOME`, but no `COMMITTED` (token and `S`) | `S` | `HELLO` → `WELCOME` without `s` → `CONFIRM` → `COMMITTED`; if the receiver had committed already, it answers `COMMITTED` again |

So `CONFIRM` is sent after any `WELCOME` for which the tab still holds the token.

**Reconnect after a drop.** Message 1 (resume key, session id) → message 2 → `HELLO` → `WELCOME` without `s` → `FILE`
for each unfinished file → `HAVE` → `DATA` from `held`. Back-off from 1 s to 5 min, on worker ticks.

**A rejected resume** (the receiver closes before `WELCOME`, or message 2 does not verify) looks like a network fault
and the path can forge it. The tab keeps trying; after about 10 minutes of nothing but rejections it stops, shows "new
consent needed" and keeps logging locally.

**Fresh consent after a reload.** `S` is gone with the page, so the visitor clicks and types again (C1):

- kind `A`: the token is spent (4403); a new one from home is needed;
- kinds `B` and `C`: the same token while it is valid; at the commit the old session ends and home is alerted.

In every case files continue by id in the run's folder, checked by `HAVE`.

**How long `S` lasts:** until the earliest of the link's end (`HELLO`'s `end`), Stop (`BYE stop`), the kind's expiry, a
newer commit for the same token, or revocation at home. It is never rotated.

## 8. The receiver's state and limits

- **On disk, in one state file** written whole (temporary file, flush to disk, rename): the tokens (kind, made, expiry,
  last use, bytes and files used, spent), the sessions (id, pending or committed, made), and the files (id, name on
  disk, durable count, complete). Keys are stored as derived (the token key, the resume key), never the token or `S`
  as typed or sent. A file's durable count is saved no later than the `ACK` that reports it. A reboot at home does not
  end a run (D71).
- **At start-up** the receiver trims an unsaved tail back to the saved count and fails loudly if a file is shorter.
- **Limits (D73, changed only at home):** kind `B` ends 7 days after the token was made; kind `C` after 30 days at
  most; a token unused for 48 h (no authenticated connection) expires; a token may write 10 GiB and 10,000 files
  (`BYE quota`). Kind `A` ends with its one session. `WELCOME`'s `expires` is the earliest of these the receiver knows.
- **One connection per session**, 8 connections in all, a handshake rate limit.
- **Alerts at home (D74):** a desktop notification and a line in the receiver's window, and the operator's own
  command if one is set. Sent when a session goes silent for N minutes (N set at home), a fresh consent ends an
  earlier session, a session ends, a quota or the disk is full, or a `health` event says a source is not well. The
  window always shows each token's last use.

## 9. Close codes

1000 after `BYE`; 4400 protocol; 4401 unknown key; 4403 spent or expired; 4408 handshake timeout; 4409 superseded;
4426 version; 4429 rate limit.

## 10. Shared test vectors

One file (`helper/spec/vectors.json`) that the browser side (Web Crypto), the Python receiver with `cryptography`, the
Python receiver's pure fallback, and the Rust receiver must all pass.

1. **Token** (computed 2026-12-13; the label and separator reproduce Fable's 27-character vector):

   | Typed | Canonical | Token key |
   | --- | --- | --- |
   | `a0123-45678-9abc-defg-hjkm-npq4` | `A0123456789ABCDEFGHJKMNPQ` | `7701ba3c6e2f6d96f7333c45cef515b506c71588ca95559bd913d7740961dc6c` |
   | `a o123-4567 8-9abc defg-hjkm npq4` | the same | the same |
   | `B0123-45678-9ABC-DEFG-HJKM-NPQ2` | `B0123456789ABCDEFGHJKMNPQ` | `ef4891c2cbe3db0c046d679dadc25d8cf2066c6b15582eab3d9c14c9f74e6e08` |
   | `CZYXW-VTSRQ-PNMK-JHGF-EDCB-A988` | `CZYXWVTSRQPNMKJHGFEDCBA98` | `3e589f68f1046d01fba5d2a2b3bf8d245f4abe53f505ac86a2c42025e5f88dcc` |
   | `A0000-00000-0000-0000-0000-000C` | `A000000000000000000000000` | `4146eb2e31fa8b514fa687a5cece21d6de7760ab5e9443682c1a518e3286b74c` |

   Rejects: `A0123-45678-9ABC-DEFG-HJKM-NPQ5` (check), 25 and 27 characters, a `U`, kind `D`.
   Resume key for `S` = `00 01 … 1f`: `cefe0ff661ca6192ad1b4603a46bff9ea0a4e35ec2bad747d2acc175db333ae5`.
2. **The published Noise vector** for this exact protocol name.
3. **Own transcripts** with fixed ephemeral keys, one per key type: both messages, the handshake hash, both keys, and
   the sealed messages at n = 0, 1, 2 each way. To be generated at the freeze.
4. **Handshake negatives:** a wrong key; any header byte changed (kind `A` to `B` must fail); wrong lengths; a
   non-empty payload; low-order X25519 points (an all-zero result); one bit flipped in a ciphertext or tag.
5. **Sealed-message negatives:** replayed, reordered and dropped messages.
6. **Primitives for the Python fallback:** RFC 7748, RFC 4231, AES-256-GCM including the empty plaintext.
7. **Codecs:** golden bytes for each message type; offsets above 2^32; rejects for an unknown type, a text message, an
   oversize message, bad JSON, an unknown key and a wrong direction.
8. **Tail hash** at held = 0, 1, 100, 4095, 4096, 4097, 10000.
9. **File names:** the receiver's sanitiser against `..`, `CON`, `NUL`, control characters, NUL bytes and names over
   200 characters.
10. **Black-box scenarios**, run against both receivers: a drop before `WELCOME`, before `CONFIRM` and before
    `COMMITTED`; a receiver restart mid-session; a replayed message 1 that must not take over; a spent and an expired
    token; `offset` not equal to `held`; an `ACK` that falls; a fresh consent with a `B` token ending the old session.

## 11. Where it came from, and what the last check should look at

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

**Added in the merge by Claude, so neither reviewer has seen them:**

1. `CONFIRM` after a resume handshake too, while the tab still holds the token, and `COMMITTED` answered again by a
   receiver that had already committed (section 7's table).
2. One pending session per token, replaced by a new token handshake that reaches `HELLO`.
3. `FILE`, `DATA` and `EVENT` only in a committed session.
4. JSON bodies with exactly the listed keys, 4,096 bytes at most.
5. The tab's own liveness rule (data unacknowledged for 30 s), since the page cannot see protocol Pings.
6. The numbers: 10 s handshake timeouts, Ping every 20 s, 75 s of silence, 16 live tokens tried, 8 connections.
7. Who may send which `BYE` reason and what the tab does after each; the receiver's `stop` for a revocation at home.
8. `size` on a closed file; the `health` event's fields; the `format` list left to the freeze.
9. The state file: one file written whole, derived keys only.
10. Kind `B`'s 7 days counted from when the token was made, and kind `A` ending with its one session.
