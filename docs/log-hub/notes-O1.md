# Log hub, step O1: the last untested rules in the rehearsal (2026-12-18)

The owner's D94, D95 and D98 ([decisions-2.md](decisions-2.md)), built into the link rehearsal before the lab run.
Code in `scripts/harness/log-hub/rehearsal/` (`rx-state.mjs` new, `rx-store.mjs`, `rx.mjs`, `link-core.mjs`; checks
in `test-o1.mjs`, `test.mjs` (o)). protocol*.md is not edited here: the rule text below is for the freeze.

## What was built

- **D94, the log as the point of commit.** Tokens and sessions are records in the receiver's fsynced append-only log
  (`files.log`): `T` token made, `A` spent, `V` revoked, `P` pending session (before `WELCOME`), `M` commit (before
  `COMMITTED`), `E` session end (`BYE stop`/`end`, pending expired), `G` segment size, beside the old file records.
  Memory changes after the record is durable, then the answer goes out. `state.json` is a snapshot, written after
  the answer with its rename retries on timers (3 s, §8's numbers), so a held state file never holds up `WELCOME`,
  `COMMITTED` or `ACK`. Start-up reads only the log (an older folder's `state.json` is moved into the log once).
  Kind `A` is now spent at the commit and a revocation exists (`revoke <n>` on rx's stdin).
- **Close codes (§9).** A text frame from the receiver is now closed with 4400 (was 4000); the POST channel's own
  sequence limit is reported as 4000 (was 4400). A failed disk write in a session now closes 1013, not 4400.
- **D95.** A connection closed by the busy or idle `PING` rule or the `ACK` stall, with a second address: the tab
  switches and dials the other at once (it is always the outage's first switch); the closed address keeps the short
  open limit.
- **D98, loop guard.** Tab: the same 4400 three times in a row stops the link, `Ended (loop guard: ...)` on the page
  and in the report; no further dial. Receiver: an `ALERT` line (JSON `ev: alert, kind: loop`) at the third.
  **Dead tokens:** applicable once spent and revoked tokens exist: a consent handshake tries the live tokens first and
  the dead ones only while at most 5 consent handshakes came in 10 s; a dead one that verifies gets 4403, else 4401.

## Checks

Node 26: `test.mjs` (0), (a)–(h) and (o) **ALL PASS in 760 s**, every link lost 0, dup 0, corrupt 0. Node 22.24:
(a) and (o) ALL PASS in 229 s. `ui.mjs` (Edge and Firefox, 16 runs): all PASS in 6.4 min, 0 lost/dup/corrupt.

| Check | Result |
| --- | --- |
| o1 kill before and after the `P` and `M` records, mid-compaction (temporary file written; renamed) | pending session resumed with `S`, `COMMITTED` again without a second commit, 0 rejections, one committed session; lost/dup/corrupt 0 |
| o1 kill after a `BYE stop`'s `E` record | 0 sessions after the restart, its `S` gets 4401 |
| o2 kind `B`: newer commit, killed after `M` | the older session stays ended (4401), one committed session |
| o3 kind `A` commit killed after `M`; `revoke` killed after `V` | `COMMITTED` again, spent token 4403; revoked token 4403, its session 4401 |
| o4 `state.json` held 6 s without delete sharing (PowerShell, as P6) | `COMMITTED` 12–19 ms after the dial; snapshot retried, caught up after the hold |
| o5 route 0 black-holed under 92 kB/s (`route-proxy.mjs`) | `PING` close at 14.9–15.0 s, switch in the same tick; resumed on route 1 **15.0–15.2 s** (WS), **17.0–17.2 s** (POST: open and first `ACK` about 2 s) after the cut; N4 without D95: about 20 s |
| o6 receiver answers `DATA` at ≥ 400,000 with 4400 every time | WS and POST: stopped after 4 closes, no dial in the next 10 s; 2 alert lines |

(h) passes with D95; (b)'s points keep their meaning (`commit` is now right after the `M` record; the old point
before `COMMITTED` is `committed`).

## Rule text for the freeze (where the code chose)

1. **§8 order:** "A change of state is a record appended to the log and fsynced; then memory changes; then the
   answer. A record that cannot be written: no answer, close 1013. The state file is rewritten after the answer, its
   retries on timers, never waited on; one that gives up is rewritten at the next change or start. Start-up reads the
   log only." **A compaction runs only after the record that triggered it is in memory** (between a record's fsync
   and its application it would drop the record).
2. **Records:** pending replaces the token's other pending session; commit ends the token's other committed session
   and spends a kind `A` token (no record of their own); revocation ends all its sessions in the same record. A
   compaction writes committed sessions before pending ones.
3. **Revocation:** "reported done only once its record is durable; its connections are then closed with 4403."
4. **Dead tokens (D98):** "Live tokens are tried first; spent, revoked and expired ones only while consent handshakes
   are few (the stand-in: at most 5 in 10 s, counted over all senders); a dead token that verifies is answered 4403,
   otherwise 4401." The Python receiver measures its own number (D99).
5. **Loop guard (D98), tab:** "A protocol error is a close with 4400 from either side. Its place is the oldest data
   unacknowledged on that connection (file id, acknowledged offset), or none. The same error (the tab's own reason,
   or the receiver's 4400) at the same place three times in a row stops the link and says why; ends of any other kind
   in between neither count nor break the row." Measured: four closes (the first one's place is the tab's last `ACK`,
   which `HAVE` then raises). **Receiver:** "the same reason and last `DATA`
   (file id, offset) three times in a row for one session: one alert home."
6. **D95:** "A connection closed by the `PING` or `ACK`-stall rule switches to the other address and dials at once;
   the closed address gets the short open limit (§7)." Expected after a silent route: about 15 s on WS, 17 s on POST.
7. **§9:** the tab never sends 4408; its own timeouts and local errors close with 4000, protocol errors with 4400.
