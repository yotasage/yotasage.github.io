# L3: compress while logging

Built 2026-12-17 on `bench-ui-c7` (the owner's check-in of that morning), simulated instruments only. Module map:
[modules-files.md](modules-files.md), "Compressed while written"; for visitors: [howto.md](howto.md), Logging.

## Multi-member gzip (measured first)

Three gzip members concatenated, through `DecompressionStream('gzip')`: Node 22.24 reads all three; **Edge 159 reads
the first and throws "Junk found after end of compressed data"**. So the members are files of their own
(`<id>.<k>.gz`) and every reader (`joinPlain`) unpacks them one by one; ".gz" hands them over concatenated, which is
valid gzip (RFC 1952) that gzip, 7-Zip and Python read whole.

## Choices

- A batch is compressed once, never again. The plain file cannot be cut at its head while the journal writes it
  through a sync access handle, so the journal moves on to a new plain file (`<id>.p<k>`) holding the bytes since the
  batch, in one synchronous run, and the manifest naming it is the commit (`cut`). Crash before: the old plain file is
  whole and the unnamed member is deleted on load; after: the old plain file is unnamed and `tidy` deletes it. Tests
  stop it at each stage; every row is read back once.
- The debug log already closes parts (10 MB); with the setting on it also closes one every batch (`roll`), and the
  compressor packs closed parts as BL552 did. Same period, one timer.
- Data and events files only (a stick or combined file is written whole and soon); not a file going to a folder (its
  live copy reads the plain journal file at absolute offsets).
- At its close a file with members gets its plain rest as the last member, with "Compress finished files" off too.
- The harness shortens the period with `window.__benchBatchMs` (read when the setting is sent); visitors always get
  `LIVE_BATCH_MS` (5 min, floor 1 s).

## Measured (Node 22, `log/live.test.ts`)

| File | Plain | Whole file | 5-min batches | A batch | Longest gap of a 5 ms timer |
| --- | --- | --- | --- | --- | --- |
| HMC data, 0.2 s rows, 7 h | 5.04 MB | 717 kB (7.0:1) | 84: 718 kB (+0.1 %) | 16–21 ms | 15–40 ms |
| Debug log, 3 h | 20.50 MB | 2 669 kB (7.7:1) | 37: 2 679 kB (+0.3 %) | 72 ms | 17–20 ms |

Deflate looks back only 32 kB, so 5-minute pieces lose almost nothing. Browser fl14 (period 2 s): a meter's file
grew 976 → 571 B, then 1 576 → 821 B stored, and its Download and .gz held every row once.

Left: BL560 (a found file keeps its plain rest; the debug cap counts plain bytes; Firefox and a real night).
