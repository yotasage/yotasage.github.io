# Log hub link protocol: the changes of 2026-12-18, and where it came from

Part of [protocol.md](protocol.md) (the core, version 1), moved here to keep the core under the repo's 40 kB budget.
One row per correction made after the night of 2026-12-18 (D87, D89, D91, D93): what changed, why (the source note),
and whether the rehearsal (`scripts/harness/log-hub/rehearsal/`) already does it. Rows 28–30 and the wording of rows
9, 14, 18 and 19 come from the review of the first version, [notes-N5.md](notes-N5.md); rows 31–37 from the two public
runs, [notes-N3c.md](notes-N3c.md) and [notes-N4.md](notes-N4.md), with N4's rule text; rows 39–45 from the owner's
decisions D94–D99 ([decisions-2.md](decisions-2.md)), each with the core's "Open at the freeze" item it closes, as it
stood. The core's history before
that night is at the end ("Before 2026-12-18").

| # | What changed | Why (source) | Rehearsal |
| --- | --- | --- | --- |
| 1 | Split into this core, Appendix A (WebSocket) and Appendix B (POST, reserved); outcomes as codes shared by both | D87; review-o11-opus.md §2.6 | yes, both bindings |
| 2 | `05 PING` and `06 PONG`, the idle rule (§6 "Liveness") | D87; notes-N3a.md 4 | yes since N4 (rx answers `PONG`) |
| 3 | `durable` and `next` named; `HAVE` states only durable bytes; `DATA` at `next` | notes-N3a.md 1 | yes (flush before `HAVE`) |
| 4 | Back-off 1, 2, 4, 8 s, then 10 s for 10 minutes, then doubling per 10 minutes to 5 min, ±10 % (was "1 s to 5 min"); replaced by row 32 | notes-N3a.md 2; review-N3a-gemini.md | replaced |
| 5 | Codes: 4000 for the tab's own closes, 1001, 1002, 1008, 1009, 1013; 1005, 1006, 1015 never on the wire; §9 as a table | notes-N3a.md 3 | yes |
| 6 | A fifth unfinished handshake evicts the oldest of the sender holding the most (was "the oldest") | notes-N3a.md 6; notes-N1.md | yes |
| 7 | At 8 connections a pending one is evicted before a new one is refused | notes-N3a.md 13 | yes |
| 8 | Only verified rejections count toward the 10 minutes, in an unbroken run; 4429, 4408, 1013, lost connections never | D91; notes-N3a.md 7 | yes |
| 9 | "Unfinished file" defined; no second `EVENT closed` | notes-N3a.md 8 | unfinished yes; a second `EVENT closed` is still sent after a resume |
| 10 | `EVENT closed` only after all `DATA` up to the size; a closed file takes `DATA` up to its size | decisions-2.md, points kept; review-o11-gemini.md | yes |
| 11 | A closed `FILE` shorter than `held` is answered with `HAVE`, no `DATA` taken | notes-N3a.md 12 | yes |
| 12 | Pending sessions and commits are records in the fsynced log; the state file is a snapshot | notes-P6.md 1 | no: commits go through `state.json` |
| 13 | A state not saved is fail-closed: no `WELCOME`/`COMMITTED`/`ACK`, close 1013, home told | notes-P6.md 2; notes-N3a.md 9 | yes |
| 14 | Rename retry: 3 s, 5 ms doubling to 200 ms, raw codes 5 and 32; `MOVEFILE_WRITE_THROUGH`; no folder flush on Windows | notes-P6.md | retry yes, for 5 s, not 3; write-through no (Node cannot ask for it) |
| 15 | Log compaction only from durable counts in memory; torn last record cut; counts never fall; parts fsynced before their count | notes-N3a.md 9; decisions-2.md, points kept | yes |
| 16 | Any window or deletion at home keeps each file's last 4,096 bytes | notes-N3a.md 10 | yes (segments ≥ 4 KiB) |
| 17 | The byte quota set at home, with a default and a warning | D91 | no (the stand-in has none, D91) |
| 18 | Handshake limits: known sessions by session id only, others per sender, a global ceiling with a share for known sessions | D91; review-o11-opus.md §2.6; review-N5-gemini.md | per sender only |
| 19 | Guards: the sender (rightmost `x-forwarded-for`, `cf-connecting-ip` ignored on Tailscale), `Host` and `Origin`, caps, strangers' log | D89 P2; notes-N1.md; review-N5-gemini.md | yes |
| 20 | 10 s limits on POST: message 1 is the first request's body | notes-N3a.md 11 | yes |
| 21 | Failed open defined; second-address switch after 3 (WebSocket) or 1 (POST); refined by rows 33–34 | notes-N3b.md 1, 2 | yes (`to2`) |
| 22 | D87's diagnosis is a link the visitor clicks, not a page fetch (Appendix A) | notes-P5.md 1 | no |
| 23 | The consent meta is `connect-src 'self' blob: data: wss://host:port`, exact (Appendix A) | notes-P5.md 2 | yes (`/feed`'s CSP) |
| 24 | POST needs `https:` before consent, `https://host:port` at consent and an E1 exception (Appendix B) | notes-P5.md 3 | reserved |
| 25 | Appendix B as built: bad `seq` closes, refused `seq` 0 not kept, chunked bodies, `BYE` drained, `seq` 32-bit | notes-N3a.md 5 | yes |
| 26 | A `health` `source` is a one-line summary; records travel as a file | notes-N3b.md 3 | yes |
| 27 | Message 1 within 10 s "of the connection opening" (was "of the WebSocket"); tab's ephemeral key not extractable | the split; notes-N3a.md 16–18 | yes |
| 28 | The tab's own limits on an open, message 2, `WELCOME` and `COMMITTED`, closing with 4000 | review-N5-gemini.md | yes, but closes with 4408 |
| 29 | The log also holds token changes; revocation fail-closed | review-N5-gemini.md | no |
| 30 | Every end is handled after the units that came before it, on every binding | notes-N3a.md fix 3; review-N5-gemini.md | yes |
| 31 | §6 busy silence: data unacknowledged and nothing sealed from the receiver for 5 s, `PING`; nothing within 10 s, close 4000; sent however much is buffered | notes-N4.md 1, 5; review-N3c-gemini.md #3 | yes (a silent path found in 14.2–14.7 s) |
| 32 | §7 back-off from each dial's start (from the drop after an open connection): 1, 2, 4 s, 8 s under 10 minutes, then doubling per 10 minutes to 5 min; jitter −10 % to 0; at most 20 dials in 60 s | notes-N4.md 2; review-N3c-gemini.md #3 | yes |
| 33 | §4/§7 short open limit: 4 s to message 2 for an address that failed an open in this outage or whose connection the stall or busy rule closed, first 10 minutes | notes-N4.md 3 | yes |
| 34 | §7 switch after the binding's failed opens, 20 s of them, or at once after a hung open; receiver's closes (4401, 4403, 4409, 4426, 4429, 1013) never count; first switch dials at once; all failed: one try each, gap divided | notes-N4.md 4; notes-N3c.md 2–3 (replaced) | yes (the hung open is the tab's 4408, row 28) |
| 35 | B.2: `seq` 0 (message 1) is not retried; its failure is a failed open | notes-N4.md 5 | yes |
| 36 | §8: Funnel's one `X-Forwarded-For` entry replaces the visitor's; Cloudflare appends, refuses a forged `CF-Connecting-IP` (403), passes `True-Client-IP` (ignored); the tailnet path | notes-N3c.md 1; notes-N4.md 6 | yes (`guards.mjs`) |
| 37 | "Open at the freeze": item 5 closed, item 2's busy timings settled, item 8 narrowed, item 9 (N4's unbuilt proposals) added | notes-N4.md | n/a |
| 38 | Review of N4: §4/§7 short limit 4 s with every fourth try 15 s and ≥ 2 s after the open; the tab's timeouts close with 4000, a hung open or the receiver's 4408 switches; 30 s of the receiver's own closes also switches; busy silence counted from when data became unacknowledged, a POST 200 reply counts as contact (and the rehearsal's tab now lets a queued `BYE` leave on a slow POST route, as §5 asks) | review-N4-gemini.md 1, 3–5; notes-N4.md "Review round" | yes (check (h): h4–h6) |
| 39 | §7 a second address (D96): both shown in the consent dialog and approved at once, the consent meta lists both (A.4), §7's switch rule applies; confirmed again after the lab run. Item 1: the routes' outages had not overlapped (Funnel down 10 h 40 min while Cloudflare was fine, notes-D60.md; the named route down 00:21–06:10 on 2026-12-18 while Funnel worked), and the switch took about 20 s with nothing lost | D96; P4; notes-N4.md | yes (check (h), public run 2) |
| 40 | §7, A.5: after a connection the `ACK`-stall, busy-silence or idle rule closed, the tab dials the other address at once, not after the back-off (D95). Item 9, second half: a switched-off Funnel then costs about 14.5 s, not about 20 s | D95; notes-N4.md | yes (O1: checks o5, o5b) |
| 41 | §6 loop guard: three ends in a row after `WELCOME` with the same protocol error (4400, 1002, 1008, 1009) at the same place (per file the acknowledged offset, raised by `HAVE`), no `ACK` or `HAVE` past what was sent between them, stop the link until the visitor asks, once every address has had one; the receiver alerts home at its third (§8, §9). Item 3: without it a receiver bug loops with back-off for days. Counting only after `WELCOME`, the `HAVE` correction and every address first: review-O1-gemini.md 2–3 | D98; review-o11-opus.md §2.6 | yes (O1: check o6, three ends) |
| 42 | §4, §8: dead tokens are tried only while key type 1 handshakes stay below a threshold set at home, default 5 a second over 10 s; above it 4401. Item 4: each try costs about 2 ms in pure Python | D98; review-o11-opus.md §2.6 | yes (O1, check o3; the stand-in's threshold is 5 in 10 s) |
| 43 | A.4, A.5: the `/reach` page is decided, a link the visitor clicks; the hub's policy has no `https:` before consent, and only the `wss:` addresses at it. Item 6: it was notes-P5.md's recommendation | D97; notes-P5.md | no (the hub's part) |
| 44 | The log as the point of commit (with token changes, rows 12 and 29) and the tab's own close code (4000, not 4408, row 28) go into the rehearsal before the lab run, so the freeze rests on tested rules. Item 8 | D94 | yes (O1: checks o1–o4, o7; notes-O1.md) |
| 45 | B.3: N4's 6 s back-off step for POST is left for if POST is ever built; 8 s stands. §8: the receivers' handshake budgets (per session, per sender, global) are measured on the Python receiver (step 5); the rehearsal's are a stand-in's. Items 9, first half, and 7 | D99; notes-N4.md | n/a |

## Before 2026-12-18 (moved from the core's §11)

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
