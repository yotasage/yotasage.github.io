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

## Checked at the end (Node 22.24.0, static export of the branch, after L3 and 906d8083)

- `npm test`: 2 415 of 2 420 pass; the 2 failures are the plotter's known timing budgets (no plotter file changed), 3 skipped.
- Bench unit tests 330/330; typecheck (no cache), check:repo and build:export (71 routes) pass.
- Browser harness: the full run 233/233 (after fcd03768 fixed n4/n5 and 906d8083 l6's too-broad probe), `--serial` 22/22.
- Not run: the serial monitor's own harness (`scripts/harness/serial`, `npm run check`), whose `playwright-core` is not installed in this worktree (installing waits for the owner); L3 changed its shared journal (`lib/serial/logger/journal.ts`, additive fields), and the serial monitor's unit tests in `npm test` pass. Run it where its harness is installed before merging.
- Known flake left: one `--k4` start that lost its DevTools socket before any check.

## For the owner's morning

1. **Push or not:** the branch is ready for main; nothing was pushed (no approval for tonight).
2. **Choices made for you** (each with its reason in the step's notes): Disconnect stays on a lost card (the only way to stop the endless tries) and moves to Pause's place there (C7f); the Files view uses a sort select and a direction button, filters reset on reload while the sort is kept (C9); compression is on by default, the folder copy stays plain, tiny files are compressed too (BL552); "only when it changes" compares the instrument's text exactly (BL553; since L1 it goes with every mode, a mean too); the logging modes' words and controls (L2: "One reading every x s", a mean's seconds as a list, leaving a mean goes back to HMC).
3. **Questions:** BL557 (a tolerance for "only when it changes": a meter's last digit moves with noise, so it saves little on meters); BL558 (compress in the folder too).
4. **Still yours:** the card experiments (`?cards=trends|sizes`), left as they are.
5. **The owner's check-in (morning):** built as L1–L3 (logging modes with "One reading every x s", "Only when it changes" for every mode, the combined file's .gz, "Compress while logging", off by default): see the Built table and notes-L1.md to notes-L3.md. Left of it: BL560.
6. **Not done, waiting on you or a real instrument:** BL521, BL529, BL532–BL536, BL539–BL541, BL543.

## Full checks of the afternoon (d618643e, Node 22.24.0, static export)

- typecheck, check:repo, build:export (71 routes) pass. `npm test`: 2 433 of 2 439; failing the plotter's two known
  timing budgets and the serial monitor's colour-rules test (BL544; passes alone 8 of 8).
- Instrument control's browser harness: the full run 235 of 236 (l8 at 3.3 % with the laptop at 35 %, BL561),
  `--serial` 22 of 22.
- The serial monitor's harness (its `playwright-core` installed with the owner's leave): `check` 164 of 173 with 5
  timing FAILs under load; alone, `--ports` 25/25 and `--s4c` 10/10; `--storage` alternated six times with the
  journal before and after L3: the same results, its flush budget failing with both (BL563). `ui` against the export
  424 of 428; its two FAILs fail the same on the build of 487b4f25 (before the day's work) in an alternated run, so they
  predate it (BL564, BL565); two SKIPs need the real folder dialog.
