# Log hub, step O1: the last untested rules in the rehearsal (2026-12-18)

The owner's D94, D95 and D98 ([decisions-2.md](decisions-2.md)), built into the link rehearsal before the lab run.
Code in `scripts/harness/log-hub/rehearsal/` (`rx-state.mjs` new, `rx-store.mjs`, `rx.mjs`, `link-core.mjs`; checks
in `test-o1.mjs`, `test.mjs` (o)). Reviewed by Gemini 4 Neon ([review-O1-gemini.md](review-O1-gemini.md)).

## What was built

- **D94, the log as the point of commit.** Tokens and sessions are records in the receiver's fsynced append-only log
  (`files.log`): `T` token made, `A` spent, `V` revoked, `P` pending session (before `WELCOME`), `M` commit (before
  `COMMITTED`), `E` session end, `G` segment size, beside the file records. Memory changes after the record is
  durable, then the answer goes out. `state.json` is a snapshot written after the answer, its rename retries (3 s) on
  timers. Start-up reads the log; an older folder's `state.json` is moved in by the first compaction. Kind `A` is spent
  at the commit; `revoke <n>` on rx's stdin revokes.
- **Close codes (§9).** A text frame from the receiver: 4400 (was 4000); POST's own sequence limit: 4000 (was 4400); a
  failed disk write in a session: 1013 (was 4400).
- **D95.** A connection closed by the `PING` or `ACK`-stall rule, with a second address: the other one at once.
- **D98.** The loop guard (rule 5) on both ends; dead tokens tried only while consent handshakes are few (rule 4).
- **notes-O3.md's proposals.** rx takes `--hosts`/`--origins` with a scheme and a trailing `/` (as Funnel prints the
  name); the feed page enables Start again when a run ends (`ui.mjs` checks it), so GUIDE.md's reload steps are gone.

## Checks

After the review round: Node 26 `test.mjs` (0), (a)–(h), (o) ALL PASS in 764 s; Node 22.24 (a) and (o) ALL PASS in 254 s;
`ui.mjs` (Edge and Firefox, 16 runs, Start enabled again after each) all PASS in 6.4 min. Every link lost 0, dup 0, corrupt 0.

| Check | Result |
| --- | --- |
| o1 kill before and after the `P` and `M` records, mid-compaction (temporary file written; renamed), after a `BYE stop`'s `E` | pending session resumed with `S`, `COMMITTED` again without a second commit, 0 rejections; the ended session stays ended (4401) |
| o2 kind `B`: newer commit, killed after `M` | the older session stays ended (4401) |
| o3 kind `A` commit killed after `M`; two tabs racing on one kind `A` token; 6 consents in 10 s | `COMMITTED` again; one of the two commits (the other 4409, 4401, 4403); the spent token 4401 while busy, 4403 when quiet |
| o3 kind `B` revoked live, and killed after `V` | "revoked" printed, the tab's connection 4403; token 4403, session 4401 after the restart |
| o4 `state.json` held 6 s without delete sharing | `COMMITTED` 12–19 ms after the dial; snapshot caught up |
| o5 route 0 black-holed under 92 kB/s; o5b a muted receiver (8 s stall limit) | `PING` close at 14.8–15.0 s, switch in the same tick, resumed on route 1 **14.9–15.2 s** (WS), **16.9–17.2 s** (POST) after the cut (without D95: about 20 s); stall close at 8.0 s, resumed 1.1 s later |
| o6 receiver answers `DATA` at ≥ 400,000 with 4400 every time | WS and POST: stopped after exactly 3 closes and 3 dials; 2 alert lines |
| o7 an older folder (`state.json`, no log), a torn last record, a corrupt `state.json` | migrated (session resumes, revoked token 4403); torn record cut; corrupt snapshot ignored |

## Rule text for the freeze (where the code chose)

1. **§8 order:** "A change of state is a record appended to the log and fsynced; then memory changes; then the
   answer. A record that cannot be written: no answer, close 1013. The state file is rewritten after the answer, its
   retries on timers; one that gives up is rewritten at the next change or start." A compaction runs only once the
   record that triggered it is in memory (deferred to the next turn: its rename never holds up an answer).
2. **Records:** pending replaces the token's other pending session; commit ends the token's other committed session
   and spends a kind `A` token; revocation ends all its sessions in the same record. Committed sessions before pending.
3. **Consent re-checked:** at `HELLO` and `CONFIRM` a consent whose token was spent or revoked since message 1 gets
   4403; a resume is not refused for a spent token. A revocation is reported done once its record is durable; then
   every connection of the token, in the handshake too, is closed with 4403.
4. **Dead tokens:** live tokens first; dead ones only while consent handshakes are few (protocol.md: default 5 a
   second over 10 s; the stand-in: at most 5 in 10 s); a dead token that verifies gets 4403, otherwise 4401.
5. **Loop guard:** as protocol.md §6 now says (updated in this round): counted after `WELCOME` only; place per file
   = acknowledged offset, raised by the next `HAVE`; three in a row, once every address has had one; `ACK` or `HAVE`
   past what was sent, or 60 s connected, ends the row. Receiver: same code, reason and last `DATA` three times per
   session, cleared by `DATA` taken past it or the session's end.
6. **D95:** "A connection closed by the `PING` or `ACK`-stall rule switches to the other address and dials at once."

## Review round (review-O1-gemini.md)

1. Spent/revoked token could still commit (TOCTOU): **right**, fixed (rule 3); the replay ignores `P` of a revoked
   token. The fix first refused resumes of the session that spent its kind `A` token; check o3 caught it.
2. Loop guard on unauthenticated or idle 4400s: **right**, fixed (rule 5; a text frame or bad POST reply is the tab's
   own reason).
3. Four closes, not three; file 0 only; framing codes: **right**, fixed (the `HAVE` correction, one row per file, 1002,
   1008, 1009 on both ends; the receiver's row clears on progress).
4. `state.json` parse and snapshot errors could stop rx: **right**, fixed (read in try/catch, write errors caught).
5. Migration not atomic, lost spent/revoked: **right**, fixed (into memory before the first compaction, appended if that
   is refused).
6. Test gaps: **right**: o3 split (revocation on an unspent token, live and killed), o6 exact, o5b, o7 added; the
   in-handshake close on revoke is in the code but not timed by a check.
7–9. Nits: done (`logFd` cleared, compaction deferred, expiry close after its record, `G`/`T`/`P` checked, one row
   per check).
