# F3: the link card's recent match holds (BL345), perf's stale marks (BL344), the bench rows

Fix step F3 after Checkpoint 3: BL345 (area `link`'s row X2c-2 (d) failed now and then on a quiet machine), BL344
(perf.mjs's two stale expected-failure marks) and docs/fft/modules-harness.md's T1 row.

## 1. BL345: the page, not the store and not the harness

The row's detail said the card's `data-hit` was 0 and "Open from recent files" missing, and the backlog guessed at the
first tab's `rememberFile` write not being finished. Logged in the area (the recent list read straight from IndexedDB in
both tabs, and every value `data-hit` took from the page's start, by a MutationObserver in an init script):

- the write was committed long before the second tab started: the sender's list and the new tab's list both held
  `link-ab.csv:650012` with its thumbnail, and the link's `data.bytes` was 650012;
- the harness's wait for `data-hit === '1'` returned at once (1 ms): the card had found the file;
- the timeline was `none → 0 → 1 → 0 → 1` within ~250 ms of the page's start, every run: the card **found the file,
  lost it and found it again**. The check read the card in the second 0 (the row failed in 3 of 3 runs here), and the
  next row's click passed because Playwright waited for the button to come back.

Cause: LinkCard read the recent list in an effect keyed on its `recent` and `link` props and cleared its match
(`setHit(null)`) at the start of every run. FftTool's `startRecent` is a `useMemo` on `open.onOpenRecent`, whose
callbacks are rebuilt while the page's first state settles, so the effect ran again with a new `recent` object, cleared
the match and read it back a few ms later. A visitor saw the primary button appear, go and come back.

## 2. The fix (components/Fft/start/)

- **LinkCard.tsx**: the effect is keyed on the link's values (`name`, `bytes`, `src`), whether there is a `recent`,
  and a "shown again" count; `recent` is read through a ref. The match is cleared only by a separate effect on a new
  link (`name`, `bytes`, `src`), never for a read that only repeats one.
- **RecentFiles.tsx**: `useShownAgain()` (exported, used by both): a count raised on `visibilitychange` to visible and on
  the window's `focus`. The card and the recent list read the list again then, so a file opened in another tab of the
  same browser is offered when the link's tab is shown again, without a reload. (IndexedDB gives no change event
  across tabs; a BroadcastChannel from `rememberFile` would need lib/fft/state/recent.ts, outside this step.)

## 3. The harness (scripts/harness/fft/ui-link.mjs)

- `HITS` (an init script) records `data-hit`'s values; new check: once 1 it never goes back to 0 from the page's start
  through the axe scan. On the old build it failed every run (`none → 0 → 1 → 0`).
- `shownAgain` (new check): the link opened in a fresh context (no recent file: hit 0, no button), link-ab.csv opened
  in a second tab of that context, its write seen committed in IndexedDB, the card still 0, then the link's tab brought
  to front with the `visibilitychange` and `focus` events a tab switch gives (a headless browser may not change
  visibility itself): "Open from recent files" first. Failed on the old build, passes now.
- `storedNames` reads the recent list from IndexedDB: `fromRecent` starts its second tab only once the write is
  committed (an observable condition, no sleep).
- `axeBad` waits (5 s at most) until no finite CSS animation runs. With the card no longer flickering, the axe scan
  came earlier and twice read the dock tabs' ink halfway through a fade (`#6b7789`, then `#6b778a`, on `#fdfefe`,
  4.49 and 4.48 :1, different each run, so not the final colour); with the wait it passes.

## 4. BL344 (scripts/harness/fft/perf.mjs)

- B-LONG-PDF's `xfail: 'E1'` removed (E1 is done). `--budget=B-LONG-PDF,B-TYPE --runs=3`: **PASS**, the first Vector
  PDF export's max task 0.0 ms (no long task) in 3 of 3 runs.
- B-TYPE measured (was `xfailOnly` under P29, fixed in A4a; the helper went with it): on the first example, fs's text
  selected, "50e6" typed key by key 120 ms apart, then 600 ms held; analyses = the shell's busy records in that time,
  tasks = the renderer main thread's `RunTask` in a Chromium trace (the longtask API sees only tasks over 50 ms); then
  Tab commits. **PASS**: 0 analyses while typing in 3 of 3 runs, max task median 1.4 ms (p95 1.5 ms, 0 over 16 ms);
  Tab gives 1 analysis, settled 23–33 ms after it, fs 50 MHz.

## 5. The bench rows (docs/fft/modules-harness.md)

T1's row in `bench/fft-tasks.mjs` and `bench.mjs` now says the figure is exported with the IEEE one column preset
(`ieee-single`, chosen in the Export dialog since Checkpoint 3); the perf row says no budget is `absent` any more and how
B-TYPE is measured; a new (F3) row lists ui-link.mjs's additions (its own row is in modules-harness-ui-2.md, near 40 kB).

## 6. Runs (Ryzen 9 7950X, Edge 158, `next start` on 3029 with this step's build)

| Check | Result |
|---|---|
| area `link`, old build, with the new checks | 23 PASS, 2 FAIL (both F3 checks) |
| area `link`, 5 runs in a row (load at each start 9, 32, 20, 7, 39 %: single samples, the probe's own PowerShell included) | 25 PASS, 0 FAIL, NOTE 1 in each of the 5 |
| areas `start,link,files` | 82 PASS, 0 FAIL |
| whole `npm run ui` | PASS 719, FAIL 0, NOTE 11 (730 rows, 1126 s; load 3 % at the start) |
| `npm run perf -- --budget=B-LONG-PDF,B-TYPE --runs=3` | PASS 2 (see §4) |
| FFT `npm run check` | PASS 788, FAIL 0, XFAIL 0, XPASS 0, NOTE 32 (820 rows) |
| `npm test` | 1242 tests, 1242 pass, 0 fail (in `npm run verify`) |
| `npm run verify` | passes: typecheck, 1242 tests, check:repo (9 checks), static export of 68 routes |
