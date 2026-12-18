# P6: fsync and the state file's rename on Windows with Defender (2026-12-18, step N2, D93)

**Answer: cheap.** Making data durable costs well under a millisecond to tens of milliseconds, never near a second;
renaming the state file never failed on its own in 60,000 tries. What does fail is a rename while **another program
reads the file**: about a third of renames then get `EPERM`, healed by retries within 1 s, and a program that holds
the file open without `FILE_SHARE_DELETE` blocks the rename for as long as it holds it.

## How

Kit: `scripts/harness/log-hub/measure/p6/run.mjs` (Node built-ins; `node run.mjs [--where repo,temp] [--quick]
[--json f]`). Owner's PC: Windows 11 10.0.26300, Node 26.12.1. Defender `RealTimeProtectionEnabled: True`,
`OnAccessProtectionEnabled: True`, `AMRunningMode: Normal` (`Get-MpComputerStatus`); its exclusion list could not be
read (needs an administrator), so whether these folders are excluded is unknown (nothing suggests they are). Two
places, each a throwaway folder deleted afterwards:

- **E:** `E:\repos\yotasage-log-hub\.local\p6-*`, NTFS on a SanDisk SSD G5 (SATA).
- **C:** the OS temp folder `C:\Users\Jonat\AppData\Local\Temp\p6-*`, NTFS on a WD_BLACK SN850X (NVMe).

Tests: the protocol's cadence (32 KiB writes paced at 92 kB/s, `fsyncSync` every 1 s, 60 s); flat-out appends of
64 KiB and 1 MiB each followed by `fsyncSync`, `fdatasyncSync` or `filehandle.sync()` (15 s or 1 GiB each); the state
file (100 B, 1 KiB, 4 KiB): open temp, write, fsync, close, `renameSync` over the old file, 10,000 times each; the same
with a second process reading the file in a tight loop (Node open/read/close, or PowerShell
`File.Open(.., Read, ReadWrite)`, no delete sharing), 45 s each; a PowerShell holder keeping it open 2 s. Retry on a
refused rename: wait 5 ms, doubling, at most 200 ms, give up after 20 tries.

## Numbers (time of the sync call or the rename)

| Test | E: SATA p50 / p99 / max | C: NVMe p50 / p99 / max |
| --- | --- | --- |
| Paced 92 kB/s, fsync each 1 s (56) | 5.6 / 8.5 / 8.5 ms | 0.40 / 2.2 / 2.2 ms |
| 64 KiB + fsync (13,304 / 16,384) | 0.93 / 2.9 / 62 ms (58 MB/s) | 0.42 / 0.61 / 3.1 ms |
| 64 KiB + fdatasync | 0.93 / 2.9 / 106 ms | 0.23 / 0.43 / 2.9 ms |
| 64 KiB + `filehandle.sync()` | 0.95 / 4.7 / 129 ms | 0.25 / 0.51 / 54 ms |
| 1 MiB + fsync (1,024) | 3.7 / 16 / 66 ms (239 MB/s) | 0.42 / 1.3 / 2.0 ms |
| 1 MiB + fdatasync | 6.1 / 40 / 133 ms | 0.40 / 1.3 / 2.0 ms |
| 1 MiB + `filehandle.sync()` | 4.0 / 28 / 96 ms | 0.44 / 2.8 / 30 ms |
| State write+fsync+close, 100 B–4 KiB (3 × 10,000) | 0.87–1.3 / 1.4–2.1 / 63 ms | 0.47–0.61 / 0.71–5.4 / 57 ms |
| State rename, alone (3 × 10,000) | 0.15 / 0.26 / 9.5 ms, **0 errors** | 0.20 / 0.35 / 112 ms, **0 errors** |
| Rename, Node reader polling | 0.24 / 107 / 979 ms; 2,317 `EPERM` in 4,385, up to 9 retries | 0.31 / 107 / 783 ms; 2,306 in 4,668, up to 8 |
| Rename, PowerShell reader polling | 0.20 / 60 / 378 ms; 2,450 in 7,240, up to 6 | 0.28 / 62 / 580 ms; 2,561 in 5,491, up to 7 |
| Holder without delete sharing, 2 s | refused (`EPERM`) for 2,057 ms, then done | refused for 2,048 ms, then done |

No rename gave up and every final file had the right content. Every refusal was `EPERM`; no `EBUSY` or `EACCES`.
A Node reader (libuv opens with delete sharing) blocks a replacing rename as often as a .NET one: Windows refuses to
replace a file that is open at all. **Directory fsync:** Node opens the folder but `fsync` on it fails with `EPERM`
on both drives (NTFS has no folder flush; the rename's metadata is journaled).

## What it means for protocol.md

- **`ACK` cadence (durable at least every 1 s or 1 MiB)**: fine as written. One fsync per second at the lab's rate
  costs under 10 ms even on the SATA SSD; a flat-out 1 MiB batch at most 133 ms. Throughput with a sync per 64 KiB on
  the SATA SSD is 58 MB/s, far above any link, so the receiver need not batch more.
- **The 30 s `ACK`-stall limit**: fsync alone does not argue for 30 s; nothing came within 1 s of it. A limit of
  10 s would have been safe against disk stalls here. Keep 30 s until P1/P3 show the network's own pauses (Funnel's
  2 s spikes, D60) and a slower or busier PC (HDD, Defender scanning other files) has been seen; that is the open part.
- **§8's rename retry**: needed, and "short" must cover about **1 s** (9 retries, 979 ms worst seen with a reader in a
  tight loop): wait 5 ms, doubling, at most 200 ms between tries, give up after about **5 s** in total. On giving up,
  keep the old state file and the new temporary one, report it to the person at home ("another program has the state
  file open"), and retry at the next change; nothing the tab sees depends on it, since `ACK`s ride on the append-only
  log, not the state file. Name `EPERM` (and, to be safe, `EBUSY`, `EACCES`) as the retried codes.
- **On Windows, skip the folder flush** (fails with `EPERM`); keep it on POSIX as written.
- Prefer `fsyncSync`/`filehandle.sync()`; `fdatasync` brought nothing on Windows.

## Not measured

Defender off or the folders' exclusion state; other antivirus; Search indexer behaviour on these folders; an HDD or
a slow USB disk; 10-minute runs (60 s paced, 15 s flat out here); Python (the review asked for Node and Python);
Linux and macOS; the lab PCs; power-loss correctness (whether the flushed data really survives).
