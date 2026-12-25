# Review of N3a (`98563d2c`, link rehearsal Node side)

Reviewed `98563d2c` vs `protocol.md`, `review-o11-opus.md` 3.2, `decisions-2.md` (D87-D93), `notes-N3a.md`. Ran `test.mjs --quick` (Node 26.12.1, PASS 160 s) and checked `noise-wc.mjs` vs the cacophony vector.

## Findings

### Must-fix

1. **Compaction writes stale state** (`rx.mjs:234-256,295-301,327-328,555-556,604-605`).
   `flush()` calls `logAppend(['D ... '+f.next])` (L295) before `f.held=f.next` (L301). At `logBytes>1 MiB` (~6-8 h at 1/s), `compactLog()` (L241) rewrites `files.log` with old `f.held`, erasing the new `D`; L301 sends `ACK`, so restart trims acknowledged bytes. Same in `enforceCap()` (L327-328): stale `firstSeg=k` written, L331 unlinks seg `k`, restart exits 4. Same drops `C` (L555-556,L604-605). *Fix:* Update `f.held`/`f.firstSeg`/`f.closedSize` before `maybeCompact()` (outside `logAppend`; keep `crash('durable')` before `ACK`).

2. **`writeAtomic` ignores `renameRetry` failure** (`rx.mjs:109-138,245-248,499,529`).
   If AV locks `state.json`/`files.log` >5 s, `renameRetry` returns `false` and `writeAtomic` returns normally, so `rx` sends `WELCOME`/`COMMITTED` without disk state (sec 7). Failed `compactLog()` keeps `logBytes>1 MiB`, blocking 5 s (`Atomics.wait`) on every `logAppend()`. *Fix:* Throw on failure; abort before `WELCOME`/`COMMITTED`/`ACK`; back off compaction.

3. **Sync `onclose` races async `c.rq`, dropping receiver `BYE`** (`link-core.mjs:204-205,281-285,326,538`).
   `rx.mjs:386-389` sends `BYE` (`stop`/`expired`/`quota`/`disk`) + close `1000` (POST `BYE disk`: one 200). `onunit` chains on `c.rq` (`await subtle.decrypt`), while `onclose` runs `onClosed()` synchronously (`c.closed=true`, `byeReason=undefined`); `onUnit` drops `BYE` at L326 and the tab retries forever (sec 6). *Fix:* `onclose:(e)=>{c.rq=c.rq.then(()=>onClosed(c,e));}`.

4. **POST shutdown drops `EVENT closed`/`BYE stop`; `rekey` races `BYE`** (`link-core.mjs:224-230,588-593,599-614`).
   `drainStep` waits `c.q`+200 ms then calls `fail(c,1000)` + `end('stopped')`. Behind a 1 s held poll, `tx.stop()` resolves ~800 ms before `EVENT closed`/`BYE stop` send (confirmed in `results/test-20261218-004050/a-post/res/rx-*.jsonl`: `"events":{}` vs `a-ws` `"events":{"closed":1}`). In `rekey` (L588-593), `c.phase` stays `'open'`, letting `DATA` or a 2nd `BYE` follow `BYE rekey` and reconnecting before POST sends it. *Fix:* Await bounded transport `drain()`/`close()` before `end('stopped')`/rekey; set `c.phase='closing'` on `BYE`.

5. **30 s `ACK`-stall kills healthy links after >30 s idle** (`link-core.mjs:584-587`).
   After an `ACK` at `t=1 s` + 35 s idle (`unacked=0`), 1 line at `t=36 s` gives `t-Math.max(L.lastAckAt,c.openAt)=35.1 s>30 s` next tick, closing (`4000`). Same on a new link idle >30 s before its first byte. *Fix:* Track `c.unackedSince` (set `0->positive`, reset on advancing `ACK` while `unacked>0`, null at `0`).

6. **`MAX_CONNS` precedes pending eviction (4-socket lockout)** (`rx.mjs:73-74,352-361,757,805`).
   With 4 active (or 75 s-lingering) sessions and 4 stranger sockets in `pending` (`conns.size===8`), reconnects hit `conns.size>=MAX_CONNS` (L757/L805) and get `503`/`4429` before `newConn()` evicts; renewing 1/9 s locks out tabs. *Fix:* Refuse at `MAX_CONNS` only if `pending.length===0`; else evict oldest pending of worst sender.

7. **Pre-auth stranger DoS** (`rx.mjs:686-706,755-771`; `rx-ws.mjs:66-74`).
   (a) L686-706 buffers <=1 MiB/POST for 30 s before `allow()` or concurrency caps; one IP can pin hundreds of MiB or flood 1 MiB `seq>0` unknown-channel POSTs (L755 skips `allow()`/`stranger()`). (b) Refused `seq=0` POSTs stay in uncapped `channels` 60 s (L759-770) and hit `'auth'` on retries (L771). (c) `rx-ws.mjs:66-74` appends unlimited 0-byte continuations (`frag.size===0`) to `frag.parts` for 10 s (OOM). *Fix:* Pre-body rate limit, global POST byte/count cap, `server.maxConnections`; don't retain refused `seq=0` channels (cap `channels.size`); cap `frag.parts.length` (<=64).

### Should-fix

8. **Inflated catch-up rate** (`link-core.mjs:484,489`).
   `acked: totalAcked()-(durable-0)` subtracts cumulative `durable` (not `durable-prevAcked`), giving `0` on 1 file so L489 counts all historical bytes (breaks P1 >=3x). *Fix:* Snapshot `totalAcked()` before updating `f.acked`.

9. **Disk cap writes past `CAP`; `unlinkSync` leak** (`rx.mjs:264-285,320-341`).
   After `enforceCap` sets `diskFull` + `BYE disk`, `writeData` still writes (L268-285) and later writes skip `BYE disk`. L330-333 subtracts `diskBytes` before `unlinkSync` and swallows errors. *Fix:* Skip write + `BYE disk` when full; update counts after `unlinkSync`.

10. **`sealSend` `c.q` lacks `.catch()`** (`link-core.mjs:300-307`).
    `N.seal` rejection or `ws.send()` throw causes unhandled rejection (crashing `tx.mjs`) and deadlocks sends/`rekey`/`drainStep`. *Fix:* `.catch(onErr)` on `c.q`, closing `c`.

11. **POST bad `seq` leaves channel open; chunked POSTs get `411`** (`rx.mjs:686-688,780`).
    L780 returns `closedReply(4400)` without `closeConn`. L687 rejects `Transfer-Encoding: chunked` (`411`), risking breakage behind HTTP/2->1.1 proxies (`cloudflared`/Funnel). *Fix:* `closeConn` before replying; stream chunked bodies capped at `MAX_POST`.

12. **`L.rejectSince` ignores non-rejection gaps & `hello` 4401/4403** (`link-core.mjs:532,539-547`).
    One forged `4401`, 10 min outage/`4429`/`503`, then one `4401` ends the run (violates D91, sec 7). L532 misses `4401` in `hello` (`rx.mjs:503`). *Fix:* Reset `L.rejectSince=null` on non-rejection closes; include `c.phase==='hello'`.

13. **Unlisted `protocol.md` deviations** (`rx.mjs:498,539,554,595-614`; `link-core.mjs:316-323,356-364,441-446,496-503`).
    `rx.mjs` skips `EVENT` checks (`health.source`<=64 B/`state`, `abandoned.id`, bad `replaced`, `closed` run/size); parses JSON before 4 KiB cap; rejects `FILE {state:'closed',size<f.next}` (L554) before `HAVE` (breaks sec 6 replacement of shorter closed file); omits 15-min pending expiry (sec 7). `link-core.mjs` skips 4 KiB cap, `WELCOME` `kind`/`expires_in`/resume-`session`, `BYE` reasons, and defaults `strict` off on `held<acked` (sec 6). *Fix:* Enforce sec 5 checks, expire pending at 15 min, defer `size<f.next` past `HAVE`, default `strict` on.

14. **`files.log` torn writes & `--segment<4096`** (`rx.mjs:143,184-195`).
    Truncated trailing `D <id> ` or `D <id> 12` (no `\n`) sets `f.held` to `0`/`12`/`NaN`, trimming acknowledged data on restart. `--segment 2048` leaves <4 KiB across last two segs (`tailHash` `ENOENT`). *Fix:* Ignore unterminated line, require `isCount(n)&&n>=f.held`, reject `--segment<4096`.

15. **Test blind spots** (`test.mjs:180-225,310-314,325,580-590`).
    `finish()` skips `events.closed`, empty `s.sessions` after `BYE stop` (missed #4 in `a/post`), `r.replaced===0`, `unverified===0`. `testB` omits `trimmed>0` (L310) and POST `viaHaveOk>0` (L325). `testE` checks tautological `segDeleted>=0` (L590) and stops cap polling before drain (L586). Untested: compaction, receiver `BYE`, idle `ACK`-stall, `rekey`, `EVENT replaced`, `noise-wc.mjs` vector. *Fix:* Add assertions + targeted tests (small compaction flag).

### Nit

16. **Wire `1005`** (`rx-ws.mjs:16,55`): Empty Close echoes forbidden `1005`; exclude `1005`/`1015` with `1006` (RFC 6455 7.4.1).
17. **POST `Content-Length`** (`rx.mjs:686-688`): `400` (not `413`) for `len<20`; require `Number.isInteger(len)` (`20.5` hangs).
18. **Cleanups**: `noise-wc.mjs:48` `extractable:false` on X25519; `link-core.mjs:452` count `resent` in `pump()`; `feed-gen.mjs:10-12` 23 unused `CHARS`.

## Corrections (`notes-N3a.md`)

1. **Agree** (if not flushing on `FILE`, trim to durable `held`).
2. **Amend** - state post-10-min schedule (doubles per 10-min bucket, not per attempt) + jitter.
3. **Amend** - separate tab protocol (`4400`) vs local stall/error (`4000`); forbid wire `1005`.
4. **Agree** - specify types, cadence, empty body, `ACK`-stall/75 s interaction.
5. **Amend** - close channel on bad `seq`, no 60 s cache on refused `seq=0`, chunked bodies, drain `BYE` + decrypt `flags&1` before close, `seq` 32-bit bound.
6. **Amend** - `conns==8` must evict `pending` before refusing (#6).
7. **Amend** - 4401/4403 (`hs`+`hello`) + bad msg2 count/fallback if `rejectSince` resets on non-rejection closes (#12).
8. **Agree** (skip duplicate `EVENT closed` when `FILE` sent `closed` and `held===size`).
9. **Amend** - mandate no stale compaction (#1), fail-closed renames (#2), torn-write recovery (#14).
10. **Agree** (require segment >=4 KiB).
11. **Agree** (`seq=0` carries msg1; 10 s governs msg2->`HELLO` + HTTP timeouts).

**Missing:** closed-file replacement with `size<held` on `FILE` (#13); fail-closed rule when sec 8 rename retry exhausts (#2); `MAX_CONNS` vs `pending` eviction (#6).

## Checked and found correct

- **Noise/crypto** (`noise-wc.mjs`, `protocol/ref.mjs`, `rx.mjs:436-480`): Prologue, `psk`/`e`/`ee`/empty payload, HKDF/SHA-256/HMAC, 12 B BE nonces, split match sec 4 & cacophony vector (`noise-wc.mjs` verified); msg1 GCM tag verified constant-time before keygen/X25519; all-zero X25519 & bad lengths rejected; counters <`2^32`.
- **Tokens/headers** (`link-core.mjs:28-67`, `rx.mjs:148-168`): Normalisation, Luhn mod 32, unbiased `b&31`, domain-separated PSKs, 16 B header checks, mode `0600` token file never printed.
- **Feed/durability** (`feed-gen.mjs`, `rx.mjs:272-276,558,582-591`): 128 B lines encode `(seed,offset,seq)`; finished segs fsynced before close; `FILE` flushes before `HAVE`; `slugOf()` blocks traversal/Windows names.
- **WS/guards** (`rx-ws.mjs`, `rx.mjs:647-658,791-811`, `guards.mjs`): Fragments, masking/RSV, binary `4400`, >65,535 B `1009`, early Ping/Pong `1008`, half-close (`end`), no `permessage-deflate`, `Host`/`Origin`/CORS on refusals, loopback proxy IP trust, `/24`/`/48` stranger log, port-8787 `--public`.
