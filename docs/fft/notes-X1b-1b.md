# X1b-1b: recent files on the page and their restore (page)

Step X1b-1b of X1 ([notes-X1-research.md](notes-X1-research.md) §3 and §6, the store's contract in
[notes-X1a.md](notes-X1a.md) §4). Owner default 2026-12-10: recent files keep the file's bytes in this browser, 12 files
and 256 MiB at most, with Remove and Clear all, and the privacy line says so.

## 1. What was made

- **Remember** (components/Fft/session.ts `useKeptFiles`): `remember(list, sources)` keeps every file opened with
  `rememberFile` (lib/fft/state/recent.ts by `await import`, off the first load), with its companion, its fix, channels
  and fs, also files only the worker holds (over 4 MB). Pasted text is kept as a text File `pasted.txt` with
  `pasted: true` and read again as pasted text under its name. Examples and the plotter's sends are not recent files
  (a send's samples stay kept by `saveDataset` while the session shows it). The page-held samples are still copied at
  once by `saveDataset` (fast restore). `rememberDataset` is no longer called; the writes go one after another (a queue),
  so files opened together do not write the list over each other. `fft-not-kept` (a file over 256 MiB) → the existing
  `fft-not-kept` note once per file; `fft-storage-full` (and any other failed write) → `fft-storage-full`.
- **Thumbnails**: `useKeptFiles().thumb(id, result)`, called by FftTool when a result for the active dataset arrives,
  sets the entry's thumbnail once per file remembered on this page, after its write (`setRecentThumb`;
  lib/fft/recentThumb.ts fetched then).
- **The list** (components/Fft/start/RecentFiles.tsx, in the start screen's chunk with recent.ts): newest first, each
  item the thumbnail (`thumbPath`, the examples' look), name, `fmtBytes` size, rows (and channels when more than one)
  and when it was opened; one click (`fft-start-recent-<n>`, n from 0) → `loadRecentFile` → useFftOpen `onOpenRecent`
  → the ordinary read (`readUnits` with the stored fix: wait, Cancel, read problems and fixes), Remove
  (`fft-start-recent-remove-<n>`), Clear all (`fft-start-recent-clear`). A failed load says so
  (`fft-start-recent-problem`: `fft.start.recentGone` for `missing`, `recentBad` otherwise) and forgets the entry.
  Without IndexedDB `fft-start-recent-none` says nothing is kept (`data-storage="0"`). The plotter's list look, 40 px
  targets; words in fftStart(Nb).ts; the privacy line now says recent files are kept in this browser (12 files and
  256 MiB at most) until removed.
- **Restore**: lib/fft/state/autosave.ts `restoreSession(storage, kv, reread?)` gives a session dataset without kept
  samples to `reread` (session.ts `rereadKept`: `files` record → `checkStoredFile` → `readWaited` under the same id, a
  pasted one through `openText`); it is lost only when that gives nothing. So the 40 MB WAV survives a reload, read
  again with its wait.
- **`readWaited`** (session.ts): the read in the worker with its wait and Cancel, shared by useFftOpen and the restore.
- **B-JS room**: storage.ts's v1 list code is deleted (`checkRecentEntry`, `loadRecent`, `boundRecent`,
  `rememberDataset`, `forgetRecent`, `collectDatasets`, the 512-byte thumb limit); the type `RecentEntry` stays.
  recent.ts still reads a v1 list harmlessly (dropped and named). The two unit tests that used the v1 writer now write
  a v1 record by hand or call `saveDataset`; a new test covers `reread`.

## 2. B-JS and B-START

| | B-JS (gzip) |
|---|---|
| Before (X1b-1a) | 249.8 kB, 14 scripts |
| After | 250.0 kB, 14 scripts (+0.2 kB; 1.5 kB of room) |

The v1 code's removal did not pay for the page's new remember, thumb and restore code. Moving `rereadKept` into a lazy
module of its own was tried and made B-JS 250.9 kB (a 15th script: session.ts became a shared chunk), so it stays in
session.ts. B-START: median 457 ms (card shown 172 ms); one run of five had one long task (184 ms), as X1b-1a's note;
an earlier measurement under other sessions' load had long tasks in four of five, and a probe of 11 cold starts on a
`next start` found none.

## 3. The harness

- `ui-start.mjs` (area `start`, 12 → 23 checks): kept with its thumbnail; the perf fixture's 40 MB WAV kept and back
  after a reload with no lost note; a recent file opens in one click with no file chooser, newest first, thumbnails
  drawn; the WAV from the list; Remove and Clear all (only copies the session shows stay); hostile records (a bad
  field, a repeated id, too many bytes skipped; a markup name only text; a string blob said and forgotten; a record
  written by an earlier visit opens); no IndexedDB; 13 files keep 12; Norwegian at 390 px (words, nothing sideways,
  40 px targets).
- `ui-a11y.mjs`: the extra state `start-recent` (the start screen over the work with a recent file and its thumbnail)
  is scanned by axe in every lane.

## 4. Numbers

- npm test 1154 pass, 0 fail (1 replaced, 1 new test). In `npm run verify`, under other sessions' load (88 % CPU), the
  plotter's timing test lib/plotter/worker/sliced.test.ts ("every analysis job on 10M samples yields within 10 ms")
  failed, also when run alone then; this step does not touch lib/plotter. Typecheck, `check:repo` and `build:export`
  pass.
- FFT `npm run check` 487 PASS, 0 FAIL, 1 XFAIL.
- The whole `npm run ui`: 542 PASS, 1 FAIL: axe's `label-content-name-mismatch` on the recent item's open button (its
  `aria-label` "Open X again" did not hold the visible size and date). Fixed: the button's name is its own text, the
  words are its tooltip. `start` + `a11y` rerun: 87 PASS, 0 FAIL.
- B-JS 250.0 kB; B-START median 457 ms.

## 5. What X1b-2 and X1c need

- **X1b-2**: a window drop, paste with files or text, Ctrl+O and Ctrl+V go through `onUploadFiles` and `onPasteText`,
  so they are remembered with no more work. Paste data on the start screen may read the clipboard first.
- **X1c**: the raw-samples form reads with `{...fix, raw}` through `readUnits`, whose `fix` is now kept with the file
  (`KeptSource.fix`), so a recent raw file opens again with its raw settings. A read that fails from the recent list
  shows today's read problem in Data & Setup; X1c's error card should show over the start screen too.
- Left: two tabs share one list (last write wins); the start screen reads the list when it opens, so a file whose write
  is still running when Start is pressed shows on the next opening.
