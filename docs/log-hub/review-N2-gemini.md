# Review of `0c75936e` (N2: P5 & P6)

Reviewed `0c75936e` vs `review-o11-opus.md` (§2.3-2.4, §3.6-3.7), `protocol.md`, `policy.md`, `decisions-2.md` (`docs/log-hub/`, `scripts/harness/log-hub/measure/{p5,p6}/`). Re-ran P5, P6 `--quick`, Python checks.

## Findings

1. **[must-fix] `notes-P5.md` vs D87 v1 HTTPS probe** - `notes-P5.md:52-58`, `decisions-2.md:10`
   - **Scenario:** D87 commits v1 to diagnosing WS-blocked networks (3 failed opens/60 s while receiver answers HTTPS). `wss:` blocks `https:` fetches in Edge/Chrome/Firefox, so v1 `fetch('https://host/...')` fails CSP under `'self' blob: data: wss:` and `'self' wss://host[:port]`, breaking D87's trigger; lines 53, 57-58 say no CSP change now.
   - **Fix:** Add `https:` pre-consent (weakens E2) + `https://host[:port]` narrowing + E1 exception, or use a visitor-clicked link.

2. **[must-fix] `notes-P6.md` vs `protocol.md` §7-§8 on rename give-up** - `notes-P6.md:57-60`, `protocol.md:88-89, 158-159, 201-203`
   - **Scenario:** Lines 57-60 advise giving up after 5 s and keeping old state since *"nothing the tab sees depends on it"*. False: §7 commits state before `WELCOME` (pending) and `COMMITTED` (spends `A`, ends `B`/`C`). Emitting either uncommitted risks losing sessions or resurrecting spent/revoked tokens; blocking stalls consent 5 s (half of §4's 10 s timeout) or aborts it.
   - **Fix:** Split metadata (`last use`, counters) from §7 commits; never emit `WELCOME`/`COMMITTED` uncommitted, close on give-up, fit retries in 10 s.

3. **[must-fix] Node-only `EPERM`; Python raises `PermissionError` (`EACCES`/`WinError 5`)** - `notes-P6.md:43, 60`; `p6/run.mjs:75-76, 133`
   - **Scenario:** `protocol.md:4` builds Python then Rust (no Node receiver); `review-o11-opus.md:247` asked for Node+Python. P6 saw libuv's `EPERM`, listing `EBUSY`/`EACCES` *"to be safe"*. Verified in Python: `os.replace` on open file raises `PermissionError` (`EACCES`, `winerror=5`, never `EPERM`); `os.open(dir, O_RDONLY)` fails before `fsync`. Retrying `EPERM` never retries in Python.
   - **Fix:** Name Win32 5 (`ERROR_ACCESS_DENIED`) & 32 (`ERROR_SHARING_VIOLATION`) -> Python `PermissionError`, Rust `PermissionDenied`; add Python to P6.

4. **[should-fix] Narrowing meta drops `blob: data:`** - `p5/run.mjs:53, 58`; `notes-P5.md:40, 52-55`
   - **Scenario:** Pre-consent is `'self' blob: data: wss:` (`policy.md:129, 135`), but `hubNarrowWss` adds `'self' wss://127.0.0.1:F1`. Intersection drops `blob:`/`data:` (`'self'` excludes them), breaking post-consent `blob:`/`data:` fetches; `PROBES` omits them.
   - **Fix:** Keep `'self' blob: data: wss://host[:port]` and probe `blob:`/`data:`.

5. **[should-fix] Miscited WebKit bug 235873; Fetch rewrite omitted** - `notes-P5.md:4-6, 25, 34-37, 49-51`
   - **Scenario:** CSP3 §6.7.2.9 (`ws`->`wss`/`http`/`https`, `wss`->`https`) is right, but Fetch rewrites `wss:`->`https:` before CSP, so literal Fetch+CSP3 also admits `wss:` under `https:` (opposite line 25). WebKit bug 235873 (`r292266`) fixed `'self'`+WS (Safari 16), not `wss:`->`https:`; Safari is unmeasured until P7.
   - **Fix:** Fix bug 235873 citation, note Fetch's rewrite, mark Safari unmeasured.

6. **[should-fix] Table prints `errors.EPERM` (attempts) as retried renames** - `notes-P6.md:5, 39-40`; `p6/run.mjs:76, 174`
   - **Scenario:** Line 5 says ~1/3 of renames fail, while lines 39-40 show `2,317 EPERM in 4,385` (53%) and `2,306 in 4,668` (49%): total attempts, not `retriedRenames`. `--quick`: `retriedRenames/renames` 28-37% vs `errors.EPERM/renames` 38-55%.
   - **Fix:** Report both `retriedRenames/renames` and total `EPERM` attempts.

7. **[should-fix] `contentOk` checks length only; `holderCase` skips `renameRetry`** - `p6/run.mjs:72, 96-100, 115-130`; `notes-P6.md:23-24, 41, 43, 57`
   - **Scenario:** Line 100 checks `.length === size`, passing if `state.json` stayed `0x41`/zeros (vs line 43); line 96 logs failed tries in `tRename`. `holderCase` polls 10 ms (~132 tries, 2,058 ms) instead of `renameRetry` (20 tries ~2.9 s, vs line 57's 5 s ~30 tries), skewing latency and skipping give-up.
   - **Fix:** Byte-compare `state.json`; use `renameRetry` (~30 tries) in `holderCase`; test >5 s give-up.

8. **[should-fix] P6 skips §8's 2-file fsync; `n=56` forces `p99==max`** - `p6/run.mjs:55-69`; `notes-P6.md:30, 46, 50-52`
   - **Scenario:** `protocol.md:204-205` flushes data file(s) then counts log (>=2 fsyncs/`ACK`). `appendPaced` flushes 1 file/1.07 s for 60 s (`n=56` vs 10 min), forcing `p99==max` (`8.5/8.5`, `2.2/2.2 ms`). Line 46 conflates NTFS journaling (consistency) with durability without `MOVEFILE_WRITE_THROUGH`.
   - **Fix:** Run 2-file pair 10 min (or omit `p99` for `n<100`); clarify NTFS journaling.

9. **[nit] Minor harness & doc gaps** - `p5/run.mjs:49, 236, 241, 261`; `notes-P5.md:32`; `notes-P6.md:44-45`; `p6/run.mjs:31, 146`
   - **Scenario:** `p5/run.mjs` exits 0 on skipped `openssl`/browsers or `x`/`y`/`S`/`?`; `wsF1h` skips `ws://127.0.0.1:F1`->`wss://` (bench uses `ws://127.0.0.1:*`); `notes-P5.md:32` puts HTTP `ws` under `wss`. `notes-P6.md:44-45` overstates locking (`MoveFileExW` only; Rust Win10+ `POSIX_SEMANTICS` replaces `FILE_SHARE_DELETE`); `p6/run.mjs` writes `0x5a` (31), skips `dir` cleanup on signals (146).
   - **Fix:** Fail non-zero on bad/skipped runs; add `ws://127.0.0.1:F1`; clarify `'self'` HTTP row and Rust rename.

## Checked and found correct

- **P5:** Re-ran `p5/run.mjs` (Edge 159, Chrome 159, Firefox 162, both schemes; `cert_override.txt` worked; 0 `x`/`y`/`S`/`?`; profiles removed). `hits` isolates CSP blocks; `meta`/header, page, URL/blob workers match `notes-P5.md`; `wss:` admits WS only, `https:` fetches only.
- **P6:** Re-ran `p6/run.mjs --quick` (~0.9 ms SATA, ~0.22 ms NVMe; 0 solo errors; `EPERM` under readers) + Python 2-file `os.fsync` with random bytes (1.33/6.60 ms SATA, 0.46/1.33 ms NVMe p50/max). 1 s/1 MiB `ACK`, 30 s stall pending P1/P3/slower disks, skipping Win dir `fsync` hold.
