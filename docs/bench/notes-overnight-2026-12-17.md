# The night of 2026-12-17: what was done on `bench-ui-c7`, and what waits for the owner

One coordinating session took Instrument control's work over at about 02:40 and ran it in steps, one agent at a
time, each committed on `bench-ui-c7` (worktree `C:\repos\yotasage-bench-ui`). **Nothing was pushed**: the branch is
ready to go to main when the owner says so.

## Built (each step's notes say how and why)

| Step | What | Notes |
| --- | --- | --- |
| C7e | Drag cards and fronts into order; Pause/Resume and Disconnect/Connect keep one box each (BL550) | notes-C7e.md |
| merge | main (fbd7c972: BL547's retry schedule, PROTOCOL 9) taken in | |
| C7f | Connect on a lost or not-answering card, front and Compact menu, with "Next try 00:20" (BL547's page part) | notes-C7f.md |
| C9 | The Files view sorts (newest first), filters (kind, model, date) and searches (BL548) | notes-C9.md |
| BL546 | `npm run typecheck` no longer uses an incremental cache (TypeScript 7 missed changes to global declarations) | ../hygiene/notes-BL546.md |
| BL551 | `--serial` w8 times each unplug itself instead of a fixed 3 s floor | |
| BL523, BL525, BL527, BL542 | port list time limit; Delete refused during a folder copy and `folder` events lines; copy waits name their session; every worker reason has Bokmål words (a test) | notes-BLbatch1.md |
| BL530, BL538, BL555 | a late joiner of Start all takes the visitor's plan (`plans` command); Cancel for a combined file; the harness's folder walk | notes-BLbatch2.md |
| BL524, BL531 | events kept between runs survive a dead tab (`pending-events.txt`); time left on the front and the phone's log strip | notes-BLbatch3.md |
| BL526, BL528 | the console's "Which queries?"; `--serial` checks w13–w17 | notes-BLbatch4.md |
| BL553 | "Log it as": only when it changes (a row at least every minute) | notes-BL553.md |
| BL552 | finished files are compressed with gzip (Settings → Logging, on by default); downloads stay plain, ".gz" on request | notes-BL552.md |
| BL556 | receive errors on a Web Serial port count in the diagnostics and write `rx-error` events lines | notes-BL556.md |
| BL559, BL558 (half) | `--m2` t1 reads its sizes from one snapshot (no more flaky fails); Download of a compressed file is streamed (`Response(stream).blob()`: 200 MB unpacked with 24–56 MB of JS heap, against 190 MB before) | notes-BL552.md |
| L1 | The engine of "One reading every x s" (0.5–3600 s): the driver is paced while it logs, so less flows over the link; on change with every mode | notes-L1.md |
| L2 | Logging mode (the owner's answer to BL549): a drop-down of modes with their controls under it, "Only when it changes" a tick box of every mode, the card's "Updates every x s"; a combined file downloads as .gz too | notes-L2.md |
| L3 | "Compress while logging" (Settings → Logging, off by default): every 5 minutes what a data, events or debug file being written gained is compressed once, as a gzip member of its own; the last minutes stay plain; every reader joins them; BL560 left | notes-L3.md |

PROTOCOL went from 9 to 14 (additive fields and commands only).

## Checked at the end (Node 22.24.0, static export of the branch)

- `npm test`: 2 395 of 2 401 pass; the 3 failures are the plotter's known timing budgets (no plotter file changed), 3 skipped.
- Bench unit tests 312/312; typecheck (no cache), check:repo and build:export (71 routes) pass.
- Browser harness: the full run 230/230 (after fcd03768 fixed n4/n5, which read the oldest file since C9's newest-first order), `--serial` 22/22.
- Known flakes: `--m2` t1 (the size an hour read twice while a simulated value changes; BL559, since fixed) and one `--k4` start that lost its DevTools socket before any check.

## For the owner's morning

1. **Push or not:** the branch is ready for main; nothing was pushed (no approval for tonight).
2. **Choices made for you** (each with its reason in the step's notes): Disconnect stays on a lost card (the only way to stop the endless tries) and moves to Pause's place there (C7f); the Files view uses a sort select and a direction button, filters reset on reload while the sort is kept (C9); compression is on by default, the folder copy stays plain, tiny files are compressed too (BL552); "only when it changes" compares the instrument's text exactly (BL553; since L1 it goes with every mode, a mean too); the logging modes' words and controls (L2: "One reading every x s", a mean's seconds as a list, leaving a mean goes back to HMC).
3. **Questions:** BL557 (a tolerance for "only when it changes": a meter's last digit moves with noise, so it saves little on meters); BL558 (compress in the folder too).
4. **Still yours:** the card experiments (`?cards=trends|sizes`), left as they are.
5. **Not done, waiting on you or a real instrument:** BL521, BL529, BL532–BL536, BL539–BL541, BL543.
