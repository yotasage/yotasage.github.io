# Plotter X1: notes

Run by Claude (Opus) on the workstation (Windows 11, Edge headless and Playwright's WebKit), branch `plotter`,
2026-12-06. X1 is ux.md §6 (D22): the start screen and recent files, with thumbnails made by the data core when a file
is opened (F43). Where the code lives: [modules-page-start.md](modules-page-start.md) (the page) and
`storage/recent.ts`, `storage/recentStore.ts`, `worker/recentJobs.ts` in [modules-engine.md](modules-engine.md).

## The start screen

- **When it shows.** The page now starts empty (no preset built on load). Once the autosave restore has finished, a
  page with no datasets shows the start screen in the canvas region of the shell (not a modal: the toolbar, Data &
  Layers and the Inspector stay); a saved session is restored as before and no start screen shows. The title bar's
  **Start** opens it over an open workspace at any time (from Examples or Guide too). Removing the last dataset is
  now allowed (F43) and brings it back. While a file is read or refused, the load panel shows over the plot instead.
- **What it holds** (ux.md §6 order): "Continue where you left off" (only over an open workspace: the autosaved
  session is the one in memory, so Continue closes the start screen and puts the focus on the plot; traces, view and
  cursors are as they were), the drop zone with Open file… and Paste data (clipboard read, else a toast pointing to
  Ctrl+V), recent files (thumbnail, name, size · format · date, rows · channels; open, remove one, Clear all), the
  examples as cards (the existing gallery), the formats in one line and "Files stay on this device".
- **One way in.** Drop, Open (the start screen's input, the Data tab, the toolbar), paste (now `loader.open` of a
  `pasted_data.csv` file: progress, the error card, recent files), the RTB pair, the error card's re-reads and
  precision re-reads all go through `FileLoader.read`, which adds each successful read to recent files
  (`remember`); Cancel and refused reads add nothing. A recent file is opened by the core and ingested like a file
  just read; examples replace the workspace as before (they are not recent files). Anything opened while the start
  screen shows starts a new workspace.
- **Lazy.** `StartScreen` is a chunk of its own with the examples gallery (lazy.tsx); the first load carries only
  `recentFiles.ts`, the `recent` reply check and the strings.
- **Accessible.** A `section` named by a visually hidden h2 that takes the focus when the visitor asked for the start
  screen; every control a native button with its visible text or an "Open <name>" / "Remove <name> from recent files"
  name; tokens only; every button at least 40 × 40 px; axe 0 serious or critical in Light, Dark and HC.

## The recent store

- **Where.** In the autosave database the data core owns (`yotasage_plotter_studio_v1` v2, no schema change): one
  record `recent` in `sessions`, `{ v: 1, entries }` newest first. Each entry: `id`, `name`, `size` (the file's
  bytes, with an RTB data file), `format`, `at`, `rows`, `channels`, `bytes` (samples stored), `thumb`, and `key`: the
  dataset as the autosave stores it (manifest in `datasets`, chunks in `chunks`) under the key the autosave uses for
  that revision, so the open file and its recent entry share one copy. Reopening restores the data without the file.
- **Limits.** 12 entries and 256 MiB of samples over them all, newest first; room is made before a new dataset is
  written; a quota error drops the oldest entry and tries again; a file larger than the cap alone is not kept. The
  same file again (name, size, format) replaces its entry. Every collect of the autosave keeps the recent datasets
  (`keepAlso`; their manifests made known without reading the arrays by `DatasetStore.learn`); Remove and Clear all
  run a collect, so their chunks go (data the open workspace uses stays). Saves and recent operations run one at a
  time (`WorkspaceStore.exclusive`), so a collect never meets a dataset being written.
- **Thumbnail (F43).** Not a PNG: the core stores the plot's envelope, the minimum and maximum of 64 columns for up to
  four analog channels as bytes (at most 512 bytes; strided to 2^18 reads per lane, about 1 ms for a 10M-sample
  channel), and the page draws it as an SVG path in the theme's palette. Smaller than the ~20 kB image the brief
  allowed, theme-aware, and nothing from storage is ever decoded as an image (security.md L2).
- **Validation (L2).** `checkRecentList` reads every entry field by field into a plain object (strings within
  limits, safe integers, a thumbnail of exactly 64 columns and Uint8Arrays of the right length); anything else is
  left out, never thrown on. An entry whose manifest is missing is dropped when the list is read; one whose data
  cannot be read is removed when opened (`recentGone`). The page checks the `recent` reply with the same rules
  (`checkRecentInfos`), and the `recent.*` requests are checked like every other (M1).
- **Ids.** A recent file opened while the same dataset is open gets an id of its own (`<id>_r…`, at most 64
  characters of `[A-Za-z0-9_-]`, the workspace's id rule: a first try with `~` in the id was refused by the doc's
  checks, so nothing was drawn; `recent.test.ts` now checks the renamed dataset resolves).

## Numbers

| Check | Result |
|---|---|
| `recent.test.ts` (Node) | 6 tests pass: bounds and eviction (12 entries, the byte cap), the thumbnail, hostile lists, add → reopen in a new core with the same samples (and a renamed id that resolves) → kept by the autosave's collects → remove and clear free the chunks, the store alone past 12 entries |
| `npm run ui` in Edge (worker), once at the end | 338 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS, 11 NOTE; 350 checks in 532 s |
| `start` and `startnb` in WebKit (LocalHost) | 18 PASS, 0 FAIL |
| `npm run perf --only B-JS,B-START,B-PAN,B-HOVER,B-LONG` | all PASS: B-JS 256.0 kB gzip (U6b 253.7: +2.3 kB for `recentFiles.ts`, the reply check of `recent.ts`, the strings and the shell's start logic; the start screen itself is a lazy chunk), B-PAN p95 2.6 ms, B-HOVER p95 1.3 ms, B-LONG no long task |
| B-START, new measure | cold start → the start screen's first card visible → clicked → drawn: median of 5 runs 622 ms (card shown 448 ms; runs 1.2 s / 607 / 532 / 622 / 1.2 s: about one run in three waits some 600 ms longer for the card, not traced further), budget 1.5 s. Old measure (preset drawn on load, U6b): about 540 ms. The start screen's chunk is preloaded when the shell mounts. |
| `npm run check` (harness) | 159 PASS, 0 FAIL, 7 SKIP |
| `npm run verify` | passes (456 unit tests, typecheck both configs, check:repo, static export of 68 routes) |
| `npm run shots X1` | 108 of 108 (+ 6 full page); a new `start` state; `empty` now ends on the start screen (the last run can be removed). Looked at 1440 dark and 390 light. |

Areas changed for the start screen: `openArea` clicks the start screen's first example card by default (`startExample`, then the keyboard's starting point is put back at the top), so every area written before X1 starts from the drawn example as before; `perf.mjs`'s `gotoPlotter` and `shots.mjs` do the same. `race` (ui-onehome.mjs) is rewritten: the page now has no trace to pick while the restore is held, so it checks that no start screen flashes during a held restore and that a Figure edit typed then lands on the restored session. `ui-a11y.mjs` exports `axeScan` for `ui-start.mjs`.

## Left for later

- The start screen does not yet offer the File Handling API or `launchQueue` (X2, deferred by D23).
- Recent files of a page without IndexedDB (no storage) are not kept; the start screen says so.
