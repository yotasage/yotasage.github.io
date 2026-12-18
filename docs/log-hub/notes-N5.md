# N5: protocol.md prepared for its freeze (2026-12-18, unattended night, D93)

Step N5 split [protocol.md](protocol.md) into the transport-free core, [protocol-ws.md](protocol-ws.md) (Appendix A,
the WebSocket binding) and [protocol-post.md](protocol-post.md) (Appendix B, the POST binding, reserved), added the
sealed `PING`/`PONG` and took in the night's corrections (`6454766b`). It is **not frozen**: D89 waits for the lab run
and the fault tests. Gemini 4 Neon reviewed that commit ([review-N5-gemini.md](review-N5-gemini.md)). Docs only; no
code was run or changed.

To keep the core under 40 kB after the fixes, the table of changes moved to
[protocol-changes.md](protocol-changes.md) (rows 28–30 added there); the HTTP answers and guards of each binding moved
from the core's §8 into A.1 and B.1.

## Review round

Each finding was checked against the spec, its source notes, the rehearsal README and, for a detail, the code.

| # | Finding | Outcome |
| --- | --- | --- |
| 1 | §8 left out how the sender is found (Funnel strangers could forge `cf-connecting-ip`) | Right. Applied as `guards.mjs` does it: headers only from loopback, `cf-connecting-ip` ignored on a Tailscale request, else the rightmost `x-forwarded-for`, valid IPs only, IPv6 lower-cased. |
| 2 | "per sender, and for key type 2 also per session id" reads as both, so a same-NAT or Funnel flood starves resumes | Right. Applied: a handshake for a known live session id counts only against that session's budget and a share kept for known sessions; key type 1 and unknown ids per sender. The rehearsal counts per sender only (row 18). |
| 3 | No tab limits before the session is open; the rehearsal closes such a wait with 4408, which §9 gives the receiver | Right. Applied in §4: 15 s to open (WebSocket), 10 s for message 2, 15 s for `WELCOME`/`COMMITTED` after `HELLO`; the tab closes with 4000, a failed open, never a rejection. Row 28 records the rehearsal's 4408. |
| 4 | Token changes not in the log, so a refused snapshot plus a restart could bring back a revoked token; compaction wording | Right. Applied: the log also holds token made, revoked, expiry or quota changed, revocation fail-closed; compaction "from state and counts already durable". Not in the rehearsal (row 29). |
| 5 | Every failed open counts toward A.5's "this network refuses WebSockets", including 4429s and 4401s that reached the receiver; B.6 assumed an automatic probe | Right. A.5's diagnosis now counts only opens that never reached the receiver (no `101`, or 1006 before message 2); the second-address switch keeps the wider definition as built; B.6 uses the POST open itself as the check. |
| 6 | A.2 said the receiver queues its close; notes-N3a fix 3 was the tab's | Right. The rule is now in core §6 for every binding (sender drains, recipient handles units before the end); A.2 says why it matters at the tab. Row 30. |
| 7 | Transport details in §4, §7 and §8 against §1's "nothing depends on the binding"; §8's CORS on refusals against A.5's "no CORS" | Right in part. §1 now says the core names a binding only to point at its numbers; §7's thresholds moved to A.5 and B.3; CORS and body caps moved to B.1 (WebSocket upgrades send none). `/reach` is a navigation, so its "no CORS" was not a contradiction. |
| 8 | "Verified rejection" while the path can forge it; which codes reset the run; what the visitor sees at a consent | Right. "Key rejection" (D91's term kept in brackets), the claim narrowed to strangers off the path; any other end or loss resets the run; at a key type 1 handshake the tab shows 4401 or 4403 at once and retries under the same rule. |
| 9 | Missing HTTP and close codes, the CL+TE guard, eviction ties, the refusal at 8, the code for `HAVE` below an `ACK` | Applied: A.1 (421, 403, 404, 429, 400, 503 in the rehearsal's order; 1002 at any time; 1009 over 64 fragments), B.1 (411, 413, 400 for both headers, bad units, 4400 for `seq` 0 with other than one unit, `no-store`, 429/503 with `Retry-After`), B.2 (403/404/421 lost at once), §8 ties (oldest existing, never the newcomer). Not changed: `HAVE` below an `ACK` closes with **4000**, not 4400: it is the tab's own stop on the receiver's lost data, not a malformed message, and the rehearsal does so. |
| 10 | `/reach` presented as settled; no open point for the receivers' budgets or for testing the new rules; rows 9 and 14 overstate the rehearsal | Right. Open points 6–8 added; A.5's `/reach` gets `text/plain`, `nosniff`, `no-store`, a bodyless `GET` and the `Host` check; row 9 says a second `EVENT closed` is still sent after a resume (`link-core.mjs` never marks it sent then), row 14 says the rehearsal retries for 5 s, not 3. |
| 11 | `checkValue` is in `reach/guards.mjs` now | Right. Fixed. |
| 12 | Wording of the stall rule, `HAVE` above an `ACK`, `EVENT closed`'s size | Applied: the stall restarts at every advancing `ACK`; a `held` above the highest `ACK` counts as one; `EVENT closed`'s `size` must equal `next` (the rehearsal refuses only a size below `next`). |
| 13 | `MoveFileExW` flags; B.3's drain scope | Applied: `MOVEFILE_REPLACE_EXISTING \| MOVEFILE_WRITE_THROUGH` (`0x9`); B.3 speaks of a tab that closes after `BYE`. |
| 14 | Headings of the end parts; POST reply's reserved bits | Applied: "Open at the freeze" and "Changes" are `###` under §11; `flags` bits 1–7 and `code` are zero when open, else the tab closes with 4400 (the rehearsal checks only the length). |

## For the rehearsal (not done here: docs only)

The rows of [protocol-changes.md](protocol-changes.md) marked "no" or qualified: `PING`/`PONG`, the log as the point
of commit with token changes, the tab's open limits closing with 4000 instead of 4408, handshake budgets per known
session, no second `EVENT closed` after a resume, `EVENT closed` with a size above `next` refused, the POST reply's
reserved bits, the rename budget of 3 s. Whether they go in before the lab run is open point 8 of the core.
