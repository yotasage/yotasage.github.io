# Log hub link protocol: the changes of 2026-12-18

Part of [protocol.md](protocol.md) (the core, version 1), moved here to keep the core under the repo's 40 kB budget.
One row per correction made after the night of 2026-12-18 (D87, D89, D91, D93): what changed, why (the source note),
and whether the rehearsal (`scripts/harness/log-hub/rehearsal/`) already does it. Rows 28–30 and the wording of rows
9, 14, 18 and 19 come from the review of the first version, [notes-N5.md](notes-N5.md).

| # | What changed | Why (source) | Rehearsal |
| --- | --- | --- | --- |
| 1 | Split into this core, Appendix A (WebSocket) and Appendix B (POST, reserved); outcomes as codes shared by both | D87; review-o11-opus.md §2.6 | yes, both bindings |
| 2 | `05 PING` and `06 PONG`, the idle rule (§6 "Liveness") | D87; notes-N3a.md 4 | no |
| 3 | `durable` and `next` named; `HAVE` states only durable bytes; `DATA` at `next` | notes-N3a.md 1 | yes (flush before `HAVE`) |
| 4 | Back-off 1, 2, 4, 8 s, then 10 s for 10 minutes, then doubling per 10 minutes to 5 min, ±10 % (was "1 s to 5 min") | notes-N3a.md 2; review-N3a-gemini.md | yes |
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
| 21 | Failed open defined; second-address switch after 3 (WebSocket) or 1 (POST) | notes-N3b.md 1, 2 | yes (`to2`) |
| 22 | D87's diagnosis is a link the visitor clicks, not a page fetch (Appendix A) | notes-P5.md 1 | no |
| 23 | The consent meta is `connect-src 'self' blob: data: wss://host:port`, exact (Appendix A) | notes-P5.md 2 | yes (`/feed`'s CSP) |
| 24 | POST needs `https:` before consent, `https://host:port` at consent and an E1 exception (Appendix B) | notes-P5.md 3 | reserved |
| 25 | Appendix B as built: bad `seq` closes, refused `seq` 0 not kept, chunked bodies, `BYE` drained, `seq` 32-bit | notes-N3a.md 5 | yes |
| 26 | A `health` `source` is a one-line summary; records travel as a file | notes-N3b.md 3 | yes |
| 27 | Message 1 within 10 s "of the connection opening" (was "of the WebSocket"); tab's ephemeral key not extractable | the split; notes-N3a.md 16–18 | yes |
| 28 | The tab's own limits on an open, message 2, `WELCOME` and `COMMITTED`, closing with 4000 | review-N5-gemini.md | yes, but closes with 4408 |
| 29 | The log also holds token changes; revocation fail-closed | review-N5-gemini.md | no |
| 30 | Every end is handled after the units that came before it, on every binding | notes-N3a.md fix 3; review-N5-gemini.md | yes |
