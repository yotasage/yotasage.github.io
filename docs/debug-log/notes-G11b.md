# Notes of step G11b: the owner's guide for the long run (2026-12-19)

Part of G11 ([plan.md](plan.md)). Wrote [G11-GUIDE.md](G11-GUIDE.md) (11.2 kB): before, settings, start, during,
after (download, analysis, what to send), G11's bar, and what to do when the page freezes, the disk fills or the tab
crashes. Docs only; nothing run.

## Choices made in the guide (change them if the owner answers otherwise)

- **The version:** the run waits for the owner to merge `debug-log` into `main` and push (as R3 and R4 ran on the live
  site). A local build is advised against: a server running for days, and a different origin (own storage, ports
  granted again).
- **Ticks:** the defaults plus the SCPI trace (captures need it) and Idle (screen locked at a hold-up: R3's suspect).
- **Folder copy:** Compressed (.gz) advised, Not copied fine for three days or less (the trace's 200 MB holds about
  five days folded). It also tries G10 on the real disk.
- **Window:** its own window advised; G4's background-tab night may be the first night, then the tab dragged out.
- **Free space:** at least 15 GB on C: (caps 1.7 GB × 4 for the guard's quarter, plus Chromium's share of the disk).
  This PC had 91 GB free on 2026-12-19.
- **Optional known fault:** Mark now, then the room meter's cable out for about 15 min on day 1: one episode to
  check the bar against.
- Paths for this PC (NTNU09667, user `jonathse`): Node 22 at `C:\Users\jonathse\AppData\Local\Author Software\nvm\installs\v22.24.0\node.exe`,
  downloads to `Downloads\LOGS\Long\G11`, scripts from `C:\repos\yotasage.github.io` once merged.

## Not checked (read from docs and words, not tried)

- Whether measurement logging goes on by itself after a reload with Reconnect after a reload; the guide says to
  check "Logging" and press Start all if needed.
- What Files shows when the folder's permission lapses after an Edge restart (the guide says "Files may ask for the
  folder again").
- Whether Edge keeps a page alive when its tab is dragged to a new window during Web Serial use (Chromium normally does).

## For the coordinator to merge

- **plan.md**, G11 row, after part a: "**Part b 2026-12-19** ([notes-G11b.md](notes-G11b.md)): the owner's guide
  [G11-GUIDE.md](G11-GUIDE.md) (version by merging `debug-log`, settings: defaults + SCPI trace + Idle, Folded + around
  faults, default caps and Advanced, folder copy Compressed; Mark now; download and `lat.mjs`/`split.mjs`; the bar read
  from the contents block and `episode-*` lines; freeze, full disk, crash). The run itself waits for the merge."
