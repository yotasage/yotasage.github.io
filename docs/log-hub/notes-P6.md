# P6: fsync and the state file's rename on Windows with Defender (2026-12-18, step N2, D93)

**Durability is cheap; the rename is not safe to rely on.** fsync costs well under 10 ms per `ACK` and at most
133 ms in a flat-out run. A rename never failed alone (over 130,000 tries, Node and Python), but while another program reads the file, 25–63%
of renames (Node) and nearly all (Python) are refused at first. Retries fix them within 1.4 s. A holder that does not
share delete blocks the rename for as long as it holds the file open.

## How

Kits `scripts/harness/log-hub/measure/p6/run.mjs` (Node 26.12.1) and `rename.py` (Python 3.14.4, `python -I`). Both use
built-ins only and write into throwaway folders that they delete. Windows 11 10.0.26300. Defender
`RealTimeProtectionEnabled`, `OnAccessProtectionEnabled` True, `AMRunningMode` Normal; its exclusion list needs an
administrator to read, so it is unknown. **E:** `.local\` of the worktree (SATA SanDisk SSD G5); **C:** the OS temp
folder (NVMe WD_BLACK SN850X). The 2-file run had other load beside it: P5's browsers and agent N3a's tests. Sampled
every 15 s: CPU 7–16%, both disks at most 4% busy, 18–31 chrome, 0–8 msedge and 4–8 node processes. Retry on a refused
rename: wait 5 ms, then double each time up to 200 ms, for a budget of 3 s in all. Times include the retries. p99 is
shown only where n ≥ 100.

## Numbers (ms, p50 / p99 / max)

| Test | E: SATA | C: NVMe |
| --- | --- | --- |
| §8 per `ACK`: data fsync, then 24 B count log fsync, 92 kB/s, 150 s (n 140) | pair 2.2 / 8.6 / 8.7 (log 0.66 / 1.2 / 1.2) | pair 0.88 / 2.9 / 3.0 (log 0.32 / 0.66 / 0.78) |
| One file, fsync each 1 s, 60 s (n 56) | 5.6 / – / 8.5 | 0.40 / – / 2.2 |
| 64 KiB + fsync, flat out | 0.93 / 2.9 / 62 (58 MB/s) | 0.42 / 0.61 / 3.1 |
| 1 MiB + fsync / fdatasync / `filehandle.sync()` | max 66 / 133 / 96 | max 2.0 / 2.0 / 30 |
| State write+fsync+close, 100 B–4 KiB | 0.87–1.3 / 1.4–2.1 / 63 | 0.47–0.65 / 0.71–5.4 / 78 |
| Rename alone, Node 3 × 10,000 (twice) | 0.15 / 0.27 / 9.5, 0 refused | 0.2–0.5 / 0.35–0.74 / 112, 0 refused |
| `os.replace` alone, 3,000; `MoveFileExW` + `WRITE_THROUGH` | 0.14 / 0.24 / 3.0; 0.36 / 0.63 / 2.6 | 0.20 / 0.34 / 0.78; 0.33 / 0.53 / 8.2 |
| Node rename, Node reader polling (30 s) | 818 of 1,297 retried, max 11 retries, 14 / 203 / 1,399 | 948 of 1,539, 7, 14 / 203 / 579 |
| Node rename, .NET reader polling (30 s) | 1,135 of 1,957, 7, 13 / 108 / 579 | 1,226 of 2,222, 6, 10 / 107 / 379 |
| `os.replace`, Python reader polling (20 s) | 287 of 291, 16 / 1,121 / 1,321 | 283 of 283, 17 / 922 / 1,323 |
| `os.replace`, .NET reader polling (20 s) | 1,453 of 1,462, 5.7 / 77 / 319 | 1,681 of 1,689, 6.1 / 78 / 321 |
| Holder without delete sharing, 2 s / 5 s (Node and Python) | done after 2.1–2.2 s / gave up at 2.8–2.9 s | the same |

No rename gave up under a polling reader. Every final file matched the last body byte for byte, checked every 500th
rename and at the end. After a give-up, the next rename succeeded once the holder let go. The first run's
renames-retried counts (25–34%) are lower than these; the rate depends on the reader's speed. **Errors:** Node always
got `EPERM`; Python always got `PermissionError` with errno 13 and winerror 5. Both are Win32 error 5,
ERROR_ACCESS_DENIED. Win32 error 32, ERROR_SHARING_VIOLATION, was never seen. By the runtimes' error tables it would be
`EBUSY` in Node and `PermissionError` winerror 32 in Python. In Rust, match `raw_os_error()` for 5 and 32 (not
measured: no Rust here). `MoveFileExW`, which both runtimes' rename uses, refuses to replace a file that is open in
any process, even one that shares delete. A rename with POSIX semantics, which newer Rust may use, was not checked.
**Folder fsync:** Node opens the folder and `fsync` fails with `EPERM`; Python's `os.open(folder)` already fails
(errno 13).

## What it means

- **`ACK` cadence** (durable every 1 s / 1 MiB): fine. The two fsyncs §8 asks for cost under 9 ms per `ACK` on SATA.
- **30 s `ACK`-stall limit**: disk stalls do not argue for it, since nothing came near 1 s. Keep 30 s until P1 and P3
  show the network's own pauses and a slower or busier disk has been seen.
- **Rename retry**: needed. Use a 3 s budget (5 ms doubling, at most 200 ms apart). Retry on the raw codes 5 and 32
  (Node `EPERM`, `EBUSY`, plus `EACCES`; Python `PermissionError` with winerror 5 or 32), not on one runtime's name.
- **Windows has no folder flush.** NTFS journals the rename, so after a crash the name points at the old file or the
  new one, never at a mix. Without `MOVEFILE_WRITE_THROUGH`, the rename may not be on disk yet when it returns.

## Corrections for the freeze (for N5; protocol.md is not edited here)

1. **§7 and §8's commits must not wait on the state file's rename.** The receiver appends the pending session (before
   `WELCOME`) and the commit (before `COMMITTED`: a spent `A`, an ended `B`/`C` session) as records to the fsynced
   append-only log, which costs 0.3–0.7 ms each. The state file becomes a snapshot of the log, rewritten with the
   retry. Giving up then loses nothing: the next change or the next start rewrites it from the log.
2. If the state file stays the point of commit instead: rename with `MOVEFILE_WRITE_THROUGH` (+0.15–0.2 ms; Python
   calls it through `ctypes`) and the 3 s budget, which fits in §4's 10 s windows. On a give-up the receiver sends
   neither `WELCOME` nor `COMMITTED`: it closes with a new code (for example 4503, "receiver busy") that the tab
   retries with back-off. Home is told that another program holds the state file open.
3. `last use` and the counts of bytes and files are coalesced; a give-up retries them at the next change.

## Not measured

Defender off or excluded; other antivirus; the Search indexer; an HDD; 10-minute runs; Linux and macOS; Rust; the lab
PCs; whether flushed data survives a power loss.

## Review round (Gemini 4 Neon, review-N2-gemini.md)

2. Give-up vs §7: right. My earlier claim that "nothing the tab sees depends on it" was wrong. Fixed as corrections 1–3.
3. Python's error: right. Python measured (`rename.py`); the codes are named per language.
6. Refused tries were counted as renames: right. Both counts are now reported.
7. Content check and holder: right. Bytes are compared, the holder uses the retry, and a give-up is tested (5 s hold).
8. The 2-file `ACK` pair and p99 with n < 100: fixed. The run was 150 s, not 10 min, because N3a was using the PC and
   the run was capped at 10 min. NTFS journaling vs durability is now explained.
9. Nits: fixed. Random bytes, folders removed on SIGINT/SIGTERM, and the locking wording narrowed to `MoveFileExW`.
