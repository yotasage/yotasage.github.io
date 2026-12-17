# Step C9: the Files view's sort, filters and search (BL548)

Built on `bench-ui-c7` on 2026-12-17, the owner asleep; each choice below with its reason.

- **Where:** `lib/bench/view/fileFilter.ts` (+ `fileFilter.test.ts`) sorts, filters and searches; `components/Bench/FilesBar.tsx`
  is the bar under the list's head; words in `lib/ui/i18n/benchFiles.ts` (registered in `lib/ui/i18nRegister/bench.ts`).
- **Default: the newest first**, by the file's start (`started`). The two groups (this session's, recovered) stay, each
  sorted: the recovered files' explanation still heads them, and this session's are the newest anyway.
- **Sort control: a select and a direction button** ("↓ Newest first"), not column heads: the list has no columns
  (two lines a file, wrapping at a phone's width). A new key starts in its natural direction (date and size newest
  and largest first, names and instruments A to Z). By instrument: model, then serial; files of no instrument
  (events, combined, debug) stay last either way, so turning the order round does not bury the instruments' files.
- **The sort is kept** in the settings (`filesSort`; settings stored before C9 load with the newest first). **The
  filters and search are kept for the visit**: FilesList's state, which lives while other views are shown; a reload
  starts with every file shown, so no file is hidden by a choice made long ago.
- **Date filter: presets** (any time, last hour, today, last 7 days, last 30 days) **and "Between dates…"** with two
  date fields, shown only when chosen: presets are one tap on a phone; the range is there for older files. A file is
  in a window when any of its span (start to close, or to now while open) is: "Today" keeps a night log that ran into
  today. A range with no end set filters nothing; ends given the wrong way round are swapped.
- **Model or instrument filter:** one list with the models ("Every HMC8012") and the instruments (nickname, model,
  serial) of the files listed; kinds likewise only those present, a chosen one kept while its files are gone.
- **Search:** every word must be found in the name, model, serial, nickname and the kind's words (both the tag's and
  the filter's); case and accents ignored, and ø æ œ ß đ ł read as plain letters (NFD leaves them whole). Escape empties it.
- **Visible and undoable:** a filter that is on is drawn in the focus colour (`data-on`), the head counts "3 of 12",
  **Show all** takes everything back, and "No file matches…" carries its own Show all.
- **Selection:** the Files list has no selection of its own; Combine files' ticks and the folder copy see every file,
  so a file ticked there stays ticked when the list hides it (the combine panel shows the ticked files anyway).
  Delete works on the rows shown; a filter changed while Delete asks closes the question, so no hidden row keeps it.
## Checked

- 281 bench unit tests on Node 22 (5 new); typecheck (cache removed first) and check:repo pass.
- `check.mjs --c9`: fl1–fl12 pass (15 of 15 with a1, a2, a4); `--c9 --g3`: 27 of 27. The run with `--deck --k4 --m2
  --m6a --m6b --c6 --c9 --g3`: 113 of 117; G3's g1, g6 and g8 failed on the debug file C9 had left (g1 wants no
  `bench/debug` folder, g6 and g8 count the earlier files), so `c9Checks` now deletes its debug files and the empty
  folder at its end. rm1 (`--c6`) fails alone as well, since C7e ("menu focus card-earlier"): not about Files, BL554.
  No existing check assumed the oldest-first order (they find rows by name or filter `READ_FILES`).
- Screenshots (desktop, dark, 390 px) looked at: at 1280 px the date list wraps to a second line of the bar; at 390 px
  every control takes a whole line or half of one.

## Fix after the full run (2026-12-17)

- The full browser run on the export of `9f95d108` passed 229 of 230: n5 read `InstrumentControl_events_…` with no
  kept lines and no `present` lines. The check took the second run's events file as the last row of `READ_FILES`,
  which was the newest only while the list was oldest first; since C9 the newest is at the top, so n4 and n5 read the
  file Connect all opened (its head empty: nothing had answered yet). The worker was right; "No existing check assumed
  the oldest-first order" above missed this one, which runs only in the full run.
- `check-late.mjs` now picks both files by name: the first run's is the events file being written before Stop all,
  the second run's the one not listed before its Start all. `gaps.test.ts` has the same sequence at the worker level
  (Connect all, a run with meter 2 joining, supply 1 paused and resumed between runs, a second run, both files
  compressed): the second file holds the pause and resume before `start` and the eight head lines after it.
- The full run then stopped twice in a row in M2's t4 (`[data-said="next"]` gone between two reads; `--k4 --m2`
  showed it too, `--m2` alone did not): the plan was changed right after Start all, and since BL530 the page sends
  every plan change at once, so when it reached the worker before meter 1's log had gathered a reading, `setPlan`
  applied it to the run at once (as it should: no file and nothing gathered) and the "next start" note went. t4 now
  waits 1.5 s for readings before it changes the plan.
- Checked: the 312 bench unit tests on Node 22 (one new), typecheck, check:repo and build:export pass, and the full
  browser run on the static export passes 230 of 230 (n5: 2 events files, the second with its kept lines, panel-pause
  and panel-resume of supply 1 among them, then 4 `present` and 4 `state` lines). One `--k4 --m2` run failed t1 on the
  size an hour measured from the rates so far (meter 2 at 540000 then 558000 B an hour, 1.9 kB outside 5 %), which
  is before the changed line and passed in the full run.
