# BL552: finished files compressed (gzip)

Built 2026-12-17 on `bench-ui-c7`, simulated instruments only. Module map: [modules-files.md](modules-files.md),
"Compressed files"; for visitors: [howto.md](howto.md), Logging.

## Measured (Node 22, `lib/bench/log/gzip.test.ts`, CompressionStream, the check read-back included)

| File | Plain | Stored | Ratio | Time | Longest gap of a 5 ms timer |
| --- | --- | --- | --- | --- | --- |
| HMC data, 0.2 s rows | 4.30 MB | 612 kB | 7.0:1 | 0.44 s | 17 ms |
| Debug log lines | 20.97 MB | 2.73 MB | 7.7:1 | 2.3 s | 17 ms |

Slices of 256 kB with a new task between them; the worker's polls are timers, so they are late by at most a slice.

## Choices

- Which: every closed file of the storage (data, events, combined, stick) and each closed part of a debug log (also
  while it is written). Not: a file being written, one whose folder copy is not joined yet (the copy reads the plain
  journal file), an interrupted one (cut at its last whole line only when read).
- Name: the journal file `j000003` becomes `j000003.gz` (the storage holds files by journal id, not by name); a debug
  part `<s>_part-3.txt.gz`. The list shows the plain name.
- Crash safety without a rename (none in every browser's worker API): the `.gz` is written through a writable
  (replaced only at its close), read back whole (count, FNV-1a hash, gzip's CRC), then the plain file is deleted: that
  is the commit. Both there on load: the plain one counts and the `.gz` is deleted.
- A file given out plain (Download, combine, Save to folder) is not compressed for 5 minutes, so it is never deleted
  under its reader; a compress running when a reader comes is waited for.
- The worker compresses nothing until the page sends its setting (off in the worker by default), so tests and
  older pages see no change.

## For the owner

1. **On by default** ("Compress finished files", Settings, Logging; a line under it says how to turn it off).
2. **The folder copy stays plain**; "Compress in the folder too" was not built (BL558): you open the files in other
   programs, and the live copy joins parts at a file's close, so a compressed copy means writing it again.
3. **Download decompresses in memory** before it is offered: fine for a night's files; a debug log at its 200 MB
   cap would take that much memory (streaming to disk: BL558). ".gz" beside Download gives the stored file.
4. Very small files are compressed too (a 342 B file became 268 B): harmless, and kept simple.
5. Measured in Node, not yet in Edge on the lab PC with a real night.
