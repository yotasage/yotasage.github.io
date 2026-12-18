# Review of O1 (`bcba1e38`, rehearsal)

Reviewed `bcba1e38` (`rx-state/store.mjs`, `rx.mjs`, `link-core.mjs`, `test-o1.mjs`, `test.mjs`, `notes-O1.md`) vs `decisions-2.md` (D91,D94-D98), `protocol.md` (§4,§6-§9), `review-N3a/N4-gemini.md`. Ran `test.mjs --only o`: **PASS 105 s** (0/0/0; `o5` WS 15.0 s / POST 17.0 s; `o6` 4 closes, 2 alerts).

## Findings

### Must-fix

1. **TOCTOU lets a spent kind `A` or revoked token commit a live session** (`rx.mjs:362-409,748-759`; `rx-state.mjs:29-37`).
   (a) `c1,c2` pass `handshake()` (keyType 1) on one kind `A` token (`phase='hello'`). `c1` commits (spends it); `c2` sends `HELLO`->`CONFIRM`: neither checks `st.dead(tok)`, so `c2` logs `P`+`M`, ends `c1` (`4409`), and commits on the spent token. (b) `c` sits in `hello` (`c.session=null`); `revoke <n>` logs `V`, prints `ev:'revoked'`, closes only `sessionConn`. Within 10 s `c` commits on the revoked token; `apply('P')` ignores `revoked`, so it survives restart/compaction. *Fix:* Reject `4403` in `onHello` (`keyType===1`)/`onConfirm` if `!tok||st.dead(tok)`; close `conns` with `c.token===key` in `revoke`; ignore `P` for `revoked` in `apply()` (keep `spent` for compacted live kind `A` sessions).

2. **Pre-`WELCOME`/forged `4400`s and unreset idle `4400`s kill the run (D91)** (`link-core.mjs:165,285,346,751-757`).
   (a) Guard counts `4400` in every phase. Before `WELCOME` (`open-wait`/`hs`, unauthenticated), a portal/proxy/attacker on Route 0 sending WS `4400`, text (`L165`), or HTTP 200 HTML on POST (`L285`->`'unit cut'`->`4400`) matches `receiver | no data unacknowledged (hs)`. On WS (`switchAfter=3`, `4400` not in `RX_CODES`), 3 tries (~3 s) end the run **without trying Route 1**. (b) `L.loop` never resets on `WELCOME`/`ACK`, so 3 isolated `hs`/idle `4400`s days apart kill the link. *Fix:* Guard only post-`WELCOME` closes; clear `L.loop=null` on advancing `ACK`; set `local:true` at `L165`/`L285`.

### Should-fix

3. **"Four not three" is a `HAVE`-lag bug; multi-file & `1002/1008/1009` gaps** (`link-core.mjs:639-646,751-757`; `rx.mjs:219,264-272`; `notes-O1.md:58-63`).
   (a) Close #1 (`DATA @ 401536`): `rx` accepted dirty bytes to `401536` (`n=1`) while `tx`'s `f.acked` is `307200`. Reconnect #2 gets `HAVE(401536)`, so Close #2 resets `L.loop.n=1`; at Close #3 `rx` alerts *"the tab should stop"* while `tx` dials a 4th time. (b) `L.files.find(...)` always picks file 0; if file 0 advances while file 1 hits `4400`, `key` changes and the guard never trips. (c) Both ends omit `1002/1008/1009` (`protocol.md:197-198`); `rx` `loops` never clears on accepted `DATA`/session end. *Fix:* Track `{fileId,acked,sent}` (or last `DATA`/file); in `onHave`, if `held>acked && held<sent`, update `L.loop` offset to `held` so both stop/alert at **3**. Add `1002/1008/1009`; clear `rx` `loops` on accepted `DATA`/session end.

4. **Corrupt/locked `state.json` crashes start-up; `writeAtomicAsync` can crash `rx.mjs`** (`rx.mjs:122-123`; `rx-store.mjs:70-92`; `rx-state.mjs:58-70`).
   `rx.mjs:122` parses `state.json` outside `try/catch` on every start (vs `notes-O1.md:14,48`), failing on corrupt/locked snapshots. `writeTmp()` (`L73`) is outside `try/catch` and `setImmediate(snapshot)` lacks `.catch()`, so `ENOSPC`/AV lock on `state.json.tmp` throws an unhandled rejection killing `rx.mjs` (and sticks `snapBusy=true`). *Fix:* Read `state.json` in `try/catch` only if `files.log` lacks `G`/state; catch `writeTmp` (`false`); clear `snapBusy` in `finally`.

5. **`migrate()` drops state on torn write/order & omits `spent`/`revoked`** (`rx-state.mjs:96-108`; `rx-store.mjs:202`; `rx.mjs:159-161`).
   `openStore()` compacts before `st.migrate()` (non-atomic `logAppend()`): a crash after the first `T` sets `sawRecords=true` on restart, skipping `migrate()` and losing the rest. Omits committed-first sort (pending before committed deleted on `P`) and `spent`/`revoked`. *Fix:* Migrate before initial `compactLog()`, sort committed first, preserve `spent`/`revoked` (or require `old.v===1`).

6. **Test (`o`) gaps & `o3` false positive** (`test-o1.mjs:138-153,220-233`).
   `o3` revokes kind `A` token 2 after `spent:true`, so `pt.code===4403` passes without proving `V` gives `4403`; `revoke:1` kills `rx` before `ev:'revoked'`/`closeConn(c,4403)` (`rx.mjs:752-756` untested; `b` ended manually at L141). `o6` `L225` snapshots `post` `connects` after the 10 s sleep (0 ms check). Untested: `migrate()`, torn log tail, `DEAD_QUIET=5`, `crash('pending')`, `ACK`-stall switch. *Fix:* Test live `revoke` on unspent kind `B` (`ev:'revoked'`+`4403`), snapshot both `o6` `connects` before one 10 s sleep (`===3` after #3), add migration/torn-log/`DEAD_QUIET` tests.

### Nit

7. **Stale `logFd` & sync `maybeCompact()`** (`rx-store.mjs:43-44,190-200,216-220`): Set `logFd=undefined` after `closeSync` (L190); defer `maybeCompact()` (`setImmediate`) so 3 s retries don't stall answers.
8. **Expiry close outside `try`** (`rx.mjs:664-671`; cf. `L746`): Move `closeConn(c,4403)` inside `try`.
9. **Validation & rows** (`rx-store.mjs:131`; `rx-state.mjs:24-37`; `test-o1.mjs:75-76`): Check `isInteger` on `G`, validate `kind`/`made` in `apply()`, `rows.pop()` duplicate rows in `o1`-`o4`.

## Checked and found correct

- **Point-of-commit (`rx-state.mjs:41-55,73-86`, `rx-store.mjs:216-220`, `rx.mjs:372,399,750-759`):** `files.log` fsyncs before `apply()`/answers; `maybeCompact()` runs post-apply; `lines()` writes `T`/`A`/`V` then committed-before-pending `P`/`M`; `ELOG`/syscall->`1013`.
- **Snapshot (`rx-store.mjs:70-92`, `o4`):** Timer retries (5-200 ms, 3 s) keep `COMMITTED` ~17 ms during 6 s hold and catch up.
- **D95 switch (`link-core.mjs:784-787,799-812`, `o5`):** `c.silent` fires only post-`WELCOME`, dialing Route 1 at 0 ms (WS 15 s/POST 17 s); dual outage uses `L.alternate`+back-off+20/min; dual stall stays bounded by 15-45 s probes (no flapping).
- **Codes (§9) (`link-core.mjs:166,262`, `rx.mjs:305`):** Text->`4400`, POST seq->`4000`, disk error->`1013`.
