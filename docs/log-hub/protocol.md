# Log hub: the link protocol, version 1

How the Log hub's tab (the lab side) talks to the receiver (at home). For whoever writes the browser side and the two
receivers (Python first, then Rust, [plan](plan.md) D56), and for the reviewers.

**Status: corrected after the night of 2026-12-18; not frozen; waits for the lab run.** Checked by both reviewers on
2026-12-13 and corrected after their answers (D81); split into a core and bindings and corrected again from the
night's rehearsal, measurements and reviews (D87, D89), then by the owner's decisions D94–D99 ([protocol-changes.md](protocol-changes.md)). It is frozen only
after the lab part of the rehearsal (two hidden tabs for days) and the fault tests (D89, D93), with the test vectors
regenerated then. Merged from the two reviewers' third-round specifications, Fable 5.2's as the base, with the owner's
decisions D71–D74; section 11 says what came from where. A Node stand-in of both ends exists
([rehearsal](../../scripts/harness/log-hub/rehearsal/README.md)); the hub and the two receivers do not.

It carries out: push only (D54), the token never sent (D32), `Noise_NNpsk0_25519_AESGCM_SHA256` (D59), the token kinds
and their limits (D63, D65, D73, D91), the resume secret and its two-step commit (D69, D71), the token's form (D72),
the alerts at home (D58, D74), and the policy's C4, C7 and C8 ([policy](../connections/policy.md)).

**Parts.** This file is the transport-free core (§1–§11). The bindings carry its units over a connection:

- [protocol-ws.md](protocol-ws.md), **Appendix A: the WebSocket binding**, the only one built in version 1 (D87);
- [protocol-post.md](protocol-post.md), **Appendix B: the POST binding**, reserved: written, not built in version 1;
- [protocol-changes.md](protocol-changes.md), the table of the changes of 2026-12-18 and the history before them.

## 1. Conventions

- Integers are big-endian. Numbers in JSON are non-negative integers. Ids and keys in JSON are lower-case hex.
- **Units and bindings.** The core speaks of units: message 1, message 2, then sealed messages, each at most 65,535
  bytes. A binding carries them over one **connection** in which every unit arrives once and in order, or the
  connection ends. A binding also says how a connection ends with an outcome code (§9), what its HTTP answers and
  guards are, how long an open may take and when an open counts as failed. §2–§8 name a binding only where they point
  to those numbers.
- Nothing secret is in the address. The receiver's name is not secret either: a name in an own zone may be found by
  anyone who guesses it (D92).
- Times on the wire are durations in milliseconds, never wall-clock times: a lab PC's clock may be far off. Each end
  counts a duration down on its own clock from when the message arrived.
- "Close with 44xx" means: end the connection with that outcome code (§9) and do nothing else. Codes sent before the
  handshake completes are hints only: the path can forge them.
- Timed actions at the tab run on its worker's ticks, never on a page timer.

## 2. Token and keys

- **Form (D72):** 26 Crockford base32 characters (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`): 1 kind letter, 24 random
  (120 bits), 1 check. Shown in groups of 5-5-4-4-4-4, as the reach kit shows its token (the kit's own token has no
  kind letter: its `makeToken` is not the receiver's).
- **Kinds:** `A` one consent, `B` one run, `C` until changed (30 days at most).
- **Check:** Luhn mod 32 over the first 25 characters, as in `scripts/harness/log-hub/reach/guards.mjs`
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
(`scripts/harness/log-hub/protocol/`), and by the rehearsal's two independent implementations meeting on the wire.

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
  all with 4401. Dead tokens are tried only while key type 1 handshakes arrive below the receiver's threshold (§8,
  D98); above it no key at all closes with 4401 without them (both count as a rejection, §7).
- Both ends reject an all-zero X25519 result (RFC 7748 §6.1). In a browser a low-order point makes Web Crypto throw
  (`OperationError` in Chromium, `DataError` in Firefox): the tab treats any X25519 error as a failed handshake. The
  tab's ephemeral private key is made not extractable.
- After the split each direction counts from 0, with empty associated data.
- Message 1 must arrive within 10 s of the connection opening, and the tab's first sealed message within 10 s of
  message 2: else the receiver closes with 4408. The tab, on its worker's ticks, closes with 4000 when the connection
  has not opened within the binding's limit (15 s on WebSocket; on an address that just failed 4 s to message 2,
  every fourth try 15 s, §7), message 2 has not come within 10 s of message 1, or `WELCOME` (and, after `CONFIRM`, `COMMITTED`) within 15 s
  of `HELLO`. Each is a failed open (§7), never a rejection.

## 5. Sealed messages

Each is one AES-256-GCM message under its direction's key and counter. The plaintext is a type byte and a body, at
most 65,519 bytes. A decrypt failure, an unknown type, a type from the wrong side or in the wrong state or order, or a
malformed body closes with 4400. JSON bodies are one UTF-8 object of at most 4,096 bytes (checked before parsing)
with exactly the keys listed (the ones marked "only" present exactly then); an unknown or missing key or a wrong type
is malformed (the list is closed, C4). Text limits count UTF-8 bytes.

| Type | From | Body |
| --- | --- | --- |
| `01 HELLO` | tab | JSON `build` (the hub's build id, 64 bytes at most), `end_in` (ms until the link ends, or `null`: when the shared loggers stop) |
| `02 WELCOME` | receiver | JSON `session` (8 bytes), `run` (8 bytes: the run's folder at home), `s` (32 bytes; only after a key type 1 handshake), `kind`, `expires_in` (ms until the receiver ends the session, or `null`: no time limit), `window` (bytes, 32,768 to 16,777,216) |
| `03 CONFIRM` | tab | empty (1 byte in all) |
| `04 COMMITTED` | receiver | empty |
| `05 PING` | tab | empty (§6 "Liveness") |
| `06 PONG` | receiver | empty |
| `10 FILE` | tab | JSON `id` (16 random bytes), `name` (200 bytes at most), `format` (`text`, `csv` or `json`), `state` (`open` or `closed`), `size` (only when closed) |
| `11 HAVE` | receiver | id (16) \| held (8) \| SHA-256 of the last min(held, 4096) bytes (32): 57 bytes in all |
| `12 DATA` | tab | id (16) \| offset (8) \| 1–32,768 bytes: 26 to 32,793 bytes in all |
| `13 ACK` | receiver | id (16) \| durable bytes (8): 25 bytes in all |
| `14 EVENT` | tab | JSON `type` and its own keys only: `closed` (`id`, `size`), `abandoned` (`id`), `replaced` (`id`, `by`), `health` (`source`, 64 bytes at most; `state`: `ok`, `silent`, `gap` or `ended`) |
| `20 BYE` | either | JSON `reason`: from the tab `stop`, `end`, `rekey`; from the receiver `stop`, `expired`, `quota`, `disk`, `shutdown` |

**Order.** `HELLO` is the tab's first sealed message and `WELCOME` the receiver's. `CONFIRM` is valid only as the
tab's second sealed message. `FILE`, `DATA`, `EVENT` and `PING` are accepted only in a committed session, and the tab
waits for `COMMITTED` (or a `WELCOME` after a resume) before it sends one. The receiver answers each `PING` with one
`PONG` at once. On one connection: `DATA` for an id only after that connection's `FILE` and `HAVE` for it; a second
`FILE` for the same id is malformed; `EVENT replaced` comes before the new id's `FILE`. `EVENT closed`, `abandoned`
and `replaced` name a file of the session's run.

**`format`** uses the logging engine's names; the receiver maps them to `.txt`, `.csv` and `.jsonl`. **`health`
states:** `ok` the source feeds as expected again; `silent` nothing has come from a source whose feed is on, for longer
than the hub's limit; `gap` the hub missed data that catching up could not fill; `ended` the feed was stopped at the
lab. A `health` `source` holds a one-line summary at most; longer records travel as a file of their own.

## 6. Rules

- **Nothing before `HELLO`.** The receiver changes nothing (no state, no file, no token spent, no older connection
  closed, no "last use") until `HELLO` decrypts. Then it closes any older connection of that session with 4409: a
  recorded message 1 replayed by someone on the path costs one X25519 and takes nothing over.
- **Two counts per file.** `durable` is what the receiver has flushed to disk with its count logged (§8); `next` is
  where the next `DATA` on this connection must start. `HAVE`'s `held` is `durable`: the receiver flushes before it
  answers, or trims what is not durable. `next` starts at `held` and grows with every `DATA` accepted on the
  connection. Every number the receiver states is durable, so the tab keeps every byte above its highest `ACK`.
- **`FILE` and `HAVE`.** The tab announces each file it will send; the receiver answers with what it holds (`held` = 0
  and the hash of nothing, `e3b0c442…b855`, for a file it has not seen). The receiver names the file itself
  (`0001_<slug>.<ext>`), in the run's folder. A `FILE` that says closed with a `size` below `held` is answered with
  `HAVE` all the same, not refused, so the tab can replace it; no `DATA` for it is accepted.
- **On `HAVE`** the tab compares: if its own file is shorter than `held`, or the hash of its own bytes
  `[held − min(held, 4096), held)` differs, it sends `EVENT replaced` and starts a new id from 0 (the receiver keeps
  the old file, marked). If `held` is below an `ACK` the tab has seen for that id **in the same run**, the tab stops
  the link and asks the visitor. The tab keeps the highest `ACK` per file id and run with the file's own journal data,
  so it survives a reload; a new `run` at home starts from nothing. A `held` above the tab's highest `ACK` counts as
  an `ACK`.
- **`DATA`** is accepted only at `offset == next` for that id, and never beyond a closed file's `size`; anything else
  closes with 4400. The tab sends only flushed bytes up to the end of a whole record: one `DATA` may end anywhere (a
  record longer than 32,768 bytes takes several), but what has been sent in all never runs past the last whole,
  flushed record. A file announced closed still takes `DATA` up to its `size`.
- **`EVENT closed`** is sent only after every byte up to the `size` has gone out as `DATA`, and only once per file: not
  again when `FILE` already said closed and `held` equals the size. Its `size` must equal `next` (else 4400).
- **Flow.** The tab keeps at most `window` bytes (default 2 MiB) unacknowledged, over all files. The receiver makes
  data durable and sends `ACK` at least every second, or every 1 MiB, while there is something new. An `ACK` never
  falls and never deletes anything on the lab side; a falling `ACK` closes with 4400, and `HAVE` below an `ACK` with
  4000; in both cases the tab stops and asks. Any
  window or deletion at home keeps at least the last 4,096 bytes of each file (the tail hash of `HAVE` needs them).
- **`BYE`** is the last message of its sender, which then closes with 1000. After the tab's `stop` or `end` the
  session is over and both ends forget `S`. After `rekey` the receiver keeps `S` and the tab reconnects at once.
  After the receiver's `stop` (stopped or revoked at home), `expired`, `quota` or `disk` the tab does not retry, says
  why, and keeps logging locally. After `shutdown` the tab retries with back-off: the receiver's state is on disk. On
  every binding the sender of `BYE` lets every unit it queued leave before it ends the connection, and the recipient
  handles every unit that arrived before the end (decrypting them in order) before it handles the end, so an end never
  overtakes a `BYE` still being decrypted.
- **New keys.** Keys never change within a connection. The tab sends `BYE rekey` and reconnects when either counter
  reaches 2^31, and after 24 hours on one connection. An end whose counter would reach 2^32 closes with 4400.
- **Liveness.** The binding lets the receiver find a dead connection within 75 s (Appendix A, Appendix B). The tab
  has three rules on its worker's ticks, each closing with 4000 and reconnecting:
  - **`ACK` stall:** data unacknowledged and no `ACK` advance for 30 s, counted from when data became unacknowledged
    and restarted by every advancing `ACK` (an idle link is never stalled).
  - **Busy silence:** data unacknowledged and no sealed message from the receiver for 5 s, counted from the later of
    the last sealed message and the moment data became unacknowledged: the tab sends `PING`; if no sealed message
    arrives within 10 s, it closes. On POST any 200 reply counts as a message from the receiver (an empty one too),
    so a slow queue of requests is not taken for silence. A working link never gets there (`ACK`s come every second while
    bytes arrive); the `PING` may wait behind queued data and is sent however much the tab has buffered (a path that
    stops taking bytes fills that buffer). A silent path (a switched-off Funnel is a black hole, not a refusal) is
    found in about 15 s, not the stall's 30 s (notes-N4.md: 14.2–14.7 s).
  - **Idle:** nothing unacknowledged and no sealed message from the receiver for 30 s: `PING`; nothing within 15 s:
    close. An idle dead link is found within 45 s plus a tick.

  At most one `PING` is unanswered; any sealed message answers it. The time of the last sealed message from the
  receiver is the banner's "last contact" (C5).
- **Loop guard (D98).** Counted only after `WELCOME` (before it a portal or the path can send anything): a connection
  that ends with a protocol error (4400 from either end, or the receiver's 1002, 1008 or 1009). Its place, per file
  with data unacknowledged: the file id and the offset acknowledged, which the next `HAVE` raises to what the receiver
  held; with none, the connection. Three such ends in a row with the same error at the same place, with no `ACK` or
  `HAVE` past what had been sent between them, stop the link once every address has had one (a third on one address
  first switches): the tab shows that the receiver refuses this data, keeps logging locally and does not dial again
  until the visitor asks. Other ends neither count nor break the row; a connection that lasts 60 s ends it. The
  receiver counts per session (code, reason, file and offset of the last `DATA`; `DATA` taken past it ends the row) and
  alerts home at the third (§8). Without it a bug at either end would loop with back-off for days.

## 7. Flows

**First consent.** Message 1 (token) → message 2 → `HELLO` → `WELCOME` with `session`, `run` and `s` → `CONFIRM` →
`COMMITTED` → `FILE` / `HAVE` / `DATA` / `ACK`.

- The receiver makes the pending session (id, resume key, token, kind) durable (§8) **before** `WELCOME`, and the
  commit **before** `COMMITTED`. If it cannot, it sends neither, restores what it had and closes with 1013; the tab
  retries with back-off, and this never counts as a rejection. Home is told (§8).
- The tab wipes the typed token from its memory when `COMMITTED` arrives, not before. (The dialog's field was cleared
  at the click that confirmed, policy C7.)
- At the commit a kind `A` token is spent; with kinds `B` and `C` any earlier session of that token ends (its
  connection closed with 4409, its `S` dead) and home is alerted (D65).
- A token has at most one committed session and one pending session. A new token handshake that reaches `HELLO`
  replaces the pending one: its connection is closed with 4409 and its `S` is dead; a committed session is not touched
  until the new one commits. A pending session that is not committed within 15 minutes is dropped (its connection
  closed with 4403).

**A drop during the first consent.** Until the commit the receiver accepts the token or the pending `S`:

| The tab has | It reconnects with | Then |
| --- | --- | --- |
| no `WELCOME` yet (token only) | the token | a new pending session replaces the old one |
| `WELCOME`, but no `COMMITTED` (token and `S`) | `S`; if that is rejected, the token | `HELLO` → `WELCOME` without `s` → `CONFIRM` → `COMMITTED`; if the receiver had committed already, it answers `COMMITTED` again, without alerting again |

So `CONFIRM` is sent after any `WELCOME` for which the tab still holds the token. One loss is accepted: a reload
between the receiver's commit and `COMMITTED` spends a kind `A` token that the visitor never saw working.

**Reconnect after a drop.** Message 1 (resume key, session id) → message 2 → `HELLO` → `WELCOME` without `s` → `FILE`
for each unfinished file → `HAVE` → `DATA` from `held`. A file is unfinished while it is open, or closed and not fully
acknowledged, or closed and its `EVENT closed` not yet sent.

**Back-off,** on worker ticks. Each gap counts from the previous dial's start (after a drop of an open connection,
from the drop): 1, 2 and 4 s; then 8 s while the link has been down under 10 minutes; then the gap doubles once per
further 10 minutes down (16 s, 32 s, …) up to 5 minutes. Each gap is jittered by −10 % to 0, so the bounds hold, and
the tab dials at most 20 times in any 60 s. A `WELCOME` resets it. A path that returns is used within one gap plus
the time from the dial to the first `ACK` (about 1 s on WebSocket, 3–5 s on POST over Funnel): within about 10 s for
the first 10 minutes (P1's goal; notes-N4.md: 15 of 15 resumes within 6.4 s with both routes up).

**A rejected resume** (the receiver closes before `WELCOME`, or message 2 does not verify) looks like a network fault
and the path can forge it. Only a key rejection counts (D91's "verified rejection"): message 2 that fails to verify,
or 4401 or 4403 before `WELCOME` (in the handshake or after `HELLO`). Any other end or loss (4429, 4408, 1013, 1001,
4400, 4409, a framing code, no code) never counts and ends the run of rejections. With a pending `S` (no `COMMITTED`
yet) a rejection makes the tab fall back to the token. The tab keeps trying; after 10 minutes of nothing but
rejections it stops, shows "new consent needed" and keeps logging locally. A stranger flooding the receiver from off
the path therefore cannot end a run; one on the path can end any link anyway. At a key type 1 handshake (consent)
the tab shows a 4401 or 4403 to the visitor at once, as what the receiver says ("unknown", "spent or expired"), and
retries under the same rule.

**Failed opens and a second address.** A failed open is a connection that ends before `WELCOME` (while opening, in the
handshake or before `HELLO` is answered) other than by a close the receiver chose: 4401, 4403, 4409, 4426, 4429 and
1013 never count and end the row. They are counted in a row; a `WELCOME` or any close after it resets the count.
**Short open limits:** an address that failed an open in this outage, or whose connection the `ACK`-stall or
busy-silence rule closed, gets 4 s from the dial to message 2, and at least 2 s after the connection opened, but
every fourth try on it the full 15 s (instead of §4's limits), for the first 10 minutes down: a black hole costs
little, and a slow route that is alive is never locked out (review-N4-gemini.md 1). A path that returns while a
full try hangs on a black hole may wait up to that try's 15 s.
**A second address (D96).** The consent dialog may give a second address of the same receiver (another route to it):
both are shown in the dialog, and the visitor's one approval covers both (the consent meta lists both, A.4); the tab
uses the first and moves to the other by this rule. It switches after
the binding's number of failed opens in a row (A.5, B.3), after 20 s of them, at once after an open that hit the
tab's own open limit or the receiver's 4408 (a hung open: a black-holed path), and at once after a connection that the
`ACK`-stall, busy-silence or idle rule closed (§6; D95: a dead Funnel costs about 14.5 s, not 20 s). The receiver's own closes do not count
as failed opens, but they can be forged on the path or come from one route's own trouble, so 30 s of nothing but them
(rejections included) also switches. The first switch of an outage dials at once; once every
address has failed in the outage, the tab tries them in turn, one try each, the gap divided by the number of
addresses (each keeps the pace of one). The binding's diagnosis (A.5) counts only opens that never reached the
receiver.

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

- **The log is the point of commit.** An append-only log, fsynced at each record, holds every change of state: a
  token made, revoked, or its expiry or quota changed (revocation fail-closed: not in effect is not reported done), a
  pending session (before `WELCOME`), a commit (before `COMMITTED`: a spent `A`, an ended `B` or `C` session), a
  session's end, a file's first appearance, its durable count (one record per `ACK`, for up to 10,000 files), a
  closed size, a replacement. A record costs 0.3–0.7 ms on the owner's SATA SSD with Defender (P6). Keys are stored as
  derived (the token key, the resume key), never the token or `S` itself: a token cannot be shown again after the
  receiver restarts. A reboot at home does not end a run (D71).
- **The state file** (tokens with kind, made, expiry, last use, bytes and files used, spent; sessions with id, pending
  or committed, made) is a snapshot of the log, rewritten whole: temporary file, flushed, renamed. Windows refuses a
  rename while another program (Defender, the indexer, a backup) has the file open, for up to 1.3 s measured (P6):
  retry for 3 s, from 5 ms doubling to at most 200 ms apart, on the raw codes 5 and 32 (Win32 `ERROR_ACCESS_DENIED`
  and `ERROR_SHARING_VIOLATION`: Node's `EPERM`, `EACCES`, `EBUSY`; Python's `PermissionError` with `winerror` 5 or
  32), never on one runtime's name for them. Rename with `MoveFileExW` and
  `MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH` (`0x9`) on Windows (+0.15–0.2 ms; Python
  through `ctypes`). Windows has no folder flush (NTFS journals the rename: the name points at the old file or the
  new one, never a mix); on POSIX the folder is flushed. A snapshot that gives up loses nothing: the next change or
  the next start rewrites it from the log. `last use` and the byte and file counts are coalesced.
- **Write order.** File data flushed (a file kept in parts flushes a finished part before its count is logged), then
  the count logged and flushed, then `ACK`. Any write that fails is fail-closed: no `WELCOME`, `COMMITTED` or `ACK`
  states what is not on disk (1013, or `BYE disk` when the disk is full).
- **Compaction.** The log may be rewritten as a snapshot of itself, only from state and counts already durable and in
  memory (never stale ones), with the same rename; a refused rewrite keeps the old log and is tried again later.
- **At start-up** the receiver ignores and cuts a torn last record, never lets a count fall, trims each file's
  unsaved tail back to its logged count, and fails loudly if a file is shorter than its count.
- **Limits (D73, D91, changed only at home):** kind `B` ends 7 days after the token was made; kind `C` after 30 days
  at most; a token expires after 96 h without use (D83), counted only while none of its connections is open ("use" is
  a `HELLO` that decrypted); a token may write 10,000 files and a quota of bytes (`BYE quota`). **The quota is set by
  whoever sets up the receiver** (D91), with a default from the expected feed (D73's 10 GiB lasts about 32 hours at
  92 kB/s) and a warning near the end; the hub shows the backlog and the time left to catch up. Kind `A` has no time
  limit of its own: it ends with its one session (`expires_in` is `null` unless the tab's `end_in` or the idle rule
  sets one). A kind that runs out during a session ends it with `BYE expired`.
- **Connections:** one per session; 8 in all, of which at most 4 before `HELLO` decrypts. A fifth unfinished one
  closes (4429) the oldest existing unfinished connection of the sender holding the most, counting the newcomer (ties:
  the oldest; never the newcomer), so a sender with one never loses it to another's flood. At 8 a pending connection
  is evicted before a new one is refused (A.1, B.1 give the refusal).
- **The sender (D89 P2; [notes-N1.md](notes-N1.md)).** Headers name the visitor only when the request came from this
  PC (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`: the tunnel clients); else the sender is the peer address. From
  loopback: `cf-connecting-ip`, except on a Tailscale request (a `Tailscale-Funnel-Request` or `Tailscale-User-Login`
  header, or a `*.ts.net` `Host`: Funnel passes that header through untouched, so a visitor could forge it); else the
  **rightmost** `x-forwarded-for` entry, the one the last proxy appended (the leftmost is the visitor's own). Only a
  valid IP address counts, IPv6 in lower case. Measured on both routes (notes-N3c.md, notes-N4.md): **Funnel** sends
  one `X-Forwarded-For` entry, the visitor's, replacing any the visitor sent, and passes a forged `CF-Connecting-IP`
  through untouched; **Cloudflare** appends the visitor's address to a forged `X-Forwarded-For` (the rightmost equals
  its `cf-connecting-ip`), refuses a request with a forged `CF-Connecting-IP` (403) and passes `True-Client-IP`, which
  is ignored. A visitor on the receiver's own tailnet reaches it through Tailscale serve, not Funnel, and sends their
  tailnet identity (`Tailscale-User-*`).
- **Handshake limits (D91).** A key type 2 handshake for a **known** live session id counts only against that
  session's budget and a share of the global ceiling kept for known sessions, never against its sender's, so a flood
  from the same NAT or through Funnel cannot starve a resume. Key type 1 and unknown session ids count per sender and
  against the rest of the ceiling. Never one global count alone. The budgets are measured on the Python receiver
  (step 5, D99); the rehearsal counts per sender only, 10 handshakes a second, a stand-in's number. A refusal for load
  is never a rejection (§7). **Dead tokens (§4, D98)** are tried only while key type 1 handshakes from all senders stay
  below a threshold the person at home may set, default 5 a second over the last 10 s (each try costs about 2 ms in
  pure Python, 16 of them per handshake).
- **Guards.** `Host` and `Origin` are checked before any unit, request bodies and disk use are capped before they
  are read or written; the codes and numbers are the binding's (A.1, B.1, B.4). Strangers (wrong host, origin or path,
  refused handshakes) go to a capped log with addresses cut to /24 or /48; nothing of a refused handshake is kept.
- **Alerts at home (D74):** a desktop notification and a line in the receiver's window, and the operator's own
  command if one is set. Sent when a session is committed (every consent), a fresh consent ends an earlier session, a
  session goes silent for N minutes (N set at home), a session ends, a quota or the disk is full, a state could not be
  saved (another program holds the file open), the loop guard trips (§6), or a `health` event says a source is not well. The window always shows
  each token's last use.

## 9. Outcomes and codes

The same numbers on every binding (Appendix A: the WebSocket close code; Appendix B: the closed reply's code). A
browser may send only 1000 and 3000–4999.

| Code | Sent by | Meaning | The tab then |
| --- | --- | --- | --- |
| 1000 | either | after `BYE` | as `BYE` says (§6) |
| 1001 | receiver | gone: nothing for 75 s, shutting down, an unknown POST channel | retries with back-off |
| 1002, 1008, 1009 | receiver | the binding's framing broken, a control frame before message 1, a message too big (Appendix A) | retries; a repeat is a bug (loop guard, §6) |
| 1013 | receiver | try later: state could not be saved | retries with back-off |
| 4000 | tab | its own close: `ACK` stall, no answer to `PING`, an open, message 2, `WELCOME` or `COMMITTED` too late (§4), message 2 did not verify, `HAVE` below an `ACK`, a local error | (its own) |
| 4400 | either | protocol error | retries; a falling `ACK`, or the third at one point (loop guard), stops the link (§6) |
| 4401 | receiver | no key verifies | counts as a rejection before `WELCOME` (§7) |
| 4403 | receiver | spent or expired token; pending session dropped | counts as a rejection before `WELCOME` |
| 4408 | receiver | handshake timeout | retries |
| 4409 | receiver | superseded by a newer connection or commit | retries; a fresh consent may have ended the session |
| 4426 | receiver | version | retries with back-off and says the receiver may run another version (a hint: the path can forge it) |
| 4429 | receiver | rate limit, or evicted from the unfinished handshakes | retries with back-off; never a rejection |

1005, 1006 and 1015 never go on the wire; a connection lost without a code is reported as 1006 at the tab.

## 10. Shared test vectors

One file (`helper/spec/vectors.json`) that the browser side (Web Crypto), the Python receiver with `cryptography`, the
Python receiver's pure fallback, and the Rust receiver must all pass. **Regenerated at the freeze from the rehearsal's
code** with `scripts/harness/log-hub/protocol/gen-vectors.mjs` (D79); not regenerated after the corrections of
2026-12-18, so the codec rows for `PING`/`PONG` and the binding rows do not exist yet.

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
   the sealed messages at n = 0, 1, 2 each way.
4. **Handshake negatives**, each expected as "rejected", never as a named error: a wrong key; any header byte changed
   (kind `A` to `B`; byte 7 non-zero); wrong lengths; a non-empty payload; low-order X25519 points; one bit flipped in
   a ciphertext or tag. And one positive: a public key with its top bit set gives the same result as with it cleared
   (the browsers ignore that bit; the Python fallback must too).
5. **Sealed-message negatives:** replayed, reordered and dropped messages; `CONFIRM` not as the second message;
   `PING` before the commit.
6. **Primitives for the Python fallback:** RFC 7748, RFC 4231, AES-256-GCM including the empty plaintext.
7. **Codecs:** golden bytes for each message type, `PING` and `PONG` included; offsets above 2^32; rejects for an
   unknown type, an oversize message, bad JSON, an unknown key, a `name` over 200 bytes that is under 200 characters,
   a `window` out of range and a wrong direction. Per binding: Appendix A's framing (a fragmented message, a text
   message, a control frame before message 1); Appendix B's request and reply bytes, if it is ever built.
8. **Tail hash** at held = 0, 1, 100, 4095, 4096, 4097, 10000.
9. **File names:** the receiver's sanitiser against `..`, `CON`, `NUL`, control characters, NUL bytes and names over
   200 bytes.
10. **Black-box scenarios**, run against both receivers (the rehearsal's `test.mjs` (b)–(f) do most of them against
    the stand-in): a drop before `WELCOME`, before `CONFIRM` and before `COMMITTED`; a receiver restart at each of
    those and mid-session, including "stored, answer lost" after a flush; a pending session replaced, and one that
    expires; a resume with a dead pending `S` falling back to the token; a replayed message 1 that must not take over;
    a spent token (4403), an expired one, an unknown one (4401); `DATA` before `FILE`, a second `FILE` for one id,
    `offset` not equal to `next`; a closed `FILE` shorter than `held`; an `ACK` that falls; a fresh consent with a
    `B` token ending the old session; five connections that never finish the handshake, from one sender and from
    several; a 4429 storm and a stranger's flood during a resume, neither of which may end the session; an idle and a
    busy dead link found by `PING`; a black-holed first address beside a second one (the rehearsal's check (h)); a
    state file whose rename is refused; the same 4400 at one point three times (loop guard); a dead token above the
    dead-token threshold (4401).

## 11. Where it came from

**Before 2026-12-18:** what came from Fable's and Gemini's specifications, what Claude added in the merge and
what the last check of 2026-12-13 changed (D81): [protocol-changes.md](protocol-changes.md), moved there to keep this
file under 40 kB.

**Changed after the night of 2026-12-18 (D87, D89, D91, D93).** O11 was answered with WebSocket only (D87, from the
two reviews [review-o11-opus.md](review-o11-opus.md) and [review-o11-gemini.md](review-o11-gemini.md)), so the
specification was split into this core and two bindings, and the sealed `PING`/`PONG` was added. A Node stand-in of
both ends then carried a checked feed over both bindings, through receiver crashes, cut connections and browsers
([notes-N3a.md](notes-N3a.md), [notes-N3b.md](notes-N3b.md), the review [review-N3a-gemini.md](review-N3a-gemini.md));
the reach kit's guards were rebuilt ([notes-N1.md](notes-N1.md)); CSP's `wss:` was measured against `https:`
([notes-P5.md](notes-P5.md)) and the state file's rename and fsync on Windows with Defender
([notes-P6.md](notes-P6.md)). Two public runs over Tailscale Funnel and the named Cloudflare route
([notes-N3c.md](notes-N3c.md), [notes-N4.md](notes-N4.md)) then set the reconnect and route rules of §7, the busy
`PING` of §6 and the routes' headers in §8. Each correction is a row of [protocol-changes.md](protocol-changes.md).
None changes the handshake's steps or the bytes of an existing message.

### Open at the freeze

The status stays **not frozen; it waits for the lab run** (D89). Still open:

- **The idle rule's 30 s and 15 s** and the `ACK` stall's 30 s: kept until the lab run shows the network's own
  pauses (P6 found no disk reason to change them). The busy-silence rule's 5 s and 10 s are settled by notes-N4.md (a
  silent path found in 14.2–14.7 s on the public routes and in check (h)).
- **The second address (D96)** is confirmed again after the lab run's days of both routes.

Closed on 2026-12-18 by the owner's decisions ([decisions-2.md](decisions-2.md)): the second address (D96, §7), the
loop guard and dead tokens tried only while quiet (D98, §4, §6, §8), the `/reach` page (D97, A.5), the log as the
point of commit with token changes and the tab's own close code in the rehearsal (D94, being built in O1), the switch
at once after a `PING` or stall close (D95, §7), POST's 6 s step left for if POST is ever built (D99, B.3) and the
receivers' handshake budgets measured on the Python receiver (D99, §8); before that, the routes' address headers
(§8). The items as they stood: [protocol-changes.md](protocol-changes.md), rows 39–45.

### Changes of 2026-12-18

One row per correction, with its source and whether the rehearsal already does it: [protocol-changes.md](protocol-changes.md).

The review of these changes, finding by finding: [notes-N5.md](notes-N5.md).
