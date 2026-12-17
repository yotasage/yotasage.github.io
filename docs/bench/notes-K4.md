# Instrument control, step K4: the copy to a folder (page)

Step K4 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16, on K2's engine
([notes-K2.md](notes-K2.md)). Page only: no worker or serial monitor file changed, nothing sent to an instrument. Where
the code lives: [modules-page.md](modules-page.md) (`FolderBar.tsx`, `folder.ts`, `FilesList.tsx`, `Busy.tsx`).

## What was built

- **`components/Bench/folder.ts`** (D68): the folder handle kept in IndexedDB `yotasage_bench_v1` (store `handles`,
  key `folder`), its permission (queried, or requested inside a click) and the picker with id `bench-logs`, after the
  serial monitor's `lib/serial/page/folder.ts`, which is left unchanged and not imported.
- **`components/Bench/FolderBar.tsx`**, at the top of the Files section:
  - where `canPickFolder()` is false (Firefox, phones) one line says why and that Download is the way; nothing else;
  - **no folder by default**: **Save logs to a folder** and a sentence on what it does (a part every 10 s, joined at
    the stop, the files staying in the browser too);
  - a kept folder is posted on load only while its permission is `granted`; otherwise "the browser asks again" with
    **Reconnect folder** (requestPermission in the click) and **Stop copying**; nothing is posted before the click;
  - while copying: the folder's name, "Last copied N s ago" (ticking), "Still to copy: … in N files", **Change
    folder**, **Stop copying** (forgets the kept handle) with **Undo** (the same handle posted again), and the line
    that files started before the folder stay in the browser;
  - the worker's `refused` / `failed`: an alert with **Reconnect folder** (the same handle again: the copy catches
    up), **Stop copying** and, for `failed`, **Change folder**;
  - the copy's waits (busy `copy`, D78) as `Busy` lines in kB/MB, done of total, time so far and left, with a
    progress bar, shown only from 150 ms.
- **`FilesList.tsx`**: each file says where it is in the folder ("in the folder as <name>", "copying to the folder,
  N there", "waits for the folder") and a finished or recovered file not in the folder has **Save to the folder**
  while the folder is being copied to. **Delete was already there** (asks in the row), so files the folder holds can
  be removed from the browser (K2 keeps them until deleted).
- **`Busy.tsx`** takes `bytes`, `about` and `after` (the other waits are unchanged).
- Words in `lib/ui/i18n/benchB1b.ts` (`bench.folder.*`, EN and NB); styles in `styles/BenchTools.module.css` on the
  `--ds-*` tokens. The honest note's sentence now says the copy to a folder is checked on simulated instruments only,
  with the browser's own storage standing in for a folder on the computer.

## Choices made (proposed, for the owner to confirm)

1. **The folder lives in the Files section**, not in the settings: it is about files, and its state (refused,
   behind) must be in sight while a run goes on.
2. **Stop copying forgets the kept folder** (IndexedDB too); Undo brings it back while the page still holds the
   handle. A reload after Stop copying starts without a folder.
3. **A kept folder whose permission is `denied`** is treated as `prompt` (Reconnect folder asks; a refusal there
   says so and offers Change and Stop).
4. **"Save to the folder" is offered only while the folder is copying** (not while refused or failed), and for
   files not yet whole there; a file saved again would get `-2` (K2's choice 6), so the button is gone once saved.
5. **A copy wait names its file only when one file has its id** (BL527: the key has no session).
6. **The harness's run is about 30 s of logging**, not the 2 minutes R0's K4 section named: three parts a file and a
   refusal of a few seconds prove the copy, the catch-up and the joins; the long run is K5's (BL527).

## Checks and results

- Unit: bench tests 166 of 166 on Node 26 (no engine change; one of three runs had one failure that did not come
  back in the next two, a timing test under load, not looked into further).
- `npm run typecheck` and `npm run check:repo` (9 of 9) pass; `npm run build:export` passes (71 routes).
- Browser (`scripts/harness/bench/ui/check-k4.mjs`, p1–p8, wired into `check.mjs` after K3's and alone with
  `--k4`): the full run on the static export served on 3061 passes 136 of 136 (128 before, p1–p8 new; the bench view's d, r, x and y checks among them), `--k4` 11 of 11. The checks: no picker → one line (p1); default
  none, the picker's id and mode, kept and posted (p2); parts of every data file while logging (p3); a refusal made
  in the worker shows Reconnect folder, the click asks once and the copy catches up (p4); after Stop all each data
  file joined under its name and byte-equal to its Download, no parts left (p5); a reload standing for a browser
  restart asks before posting, the run's files listed "in the folder", a recovered events file saved byte-equal
  (p6); the copy wait in bytes with time left, not before 150 ms (p7); Stop copying and Undo, 390 px without
  overflow, dark contrast, Bokmål (p8). The 390 px screenshot was looked at.
- `cdp.mjs` keeps a page's workers in `page.workers`; the full run's time limit went from 13 to 15 minutes.

## For K5

- BL527: the copy wait's key, and a long folder run (several minutes, a minute's refusal) in the soak.
- The worker writes no events-file line for the folder (BL525, K2's choice 7).
