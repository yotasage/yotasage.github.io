# Step L8a: an id for each file (2026-12-30)

Built on `logging-engine` from `2caf6c5f`. The Log hub sends files to another PC, and both ends must know which file a byte
belongs to, also after a reload or a crash. The journal's own names (`j000001`) start again in every session, so a file
can now have an id that is its own: 16 random bytes, kept as `JournalEntry.fid` for as long as the file is.

- **D118.** Only a root with `fileIds` gets them. The serial monitor and Instrument control do not ask, and write exactly what
  they wrote. The Log hub's root will ask from its first version, so logs made before the link exists can be sent by it later.
- **D119.** The id is lower-case hex, as [protocol.md](protocol.md) writes ids in JSON. The manifest stays at version 1: older code
  passes over a field it does not know, and a file without an id reads as before.

**Checked:** `fileIds.test.ts` (none unless asked for; twelve files in three sessions, all different; the same id after copies, a
crash and a settled log; a host asks for them when its root does). Three faults put in one at a time were each caught.

**Left for L8b,** before the remote link: the flushed watermark, one rule for where a record ends, "awaiting link", sessions
without a manifest, and the cut of a torn tail ([engine-steps.md](engine-steps.md), section 4).
