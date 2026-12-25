# Step K12: state, link, memory (BL883, BL276, BL277, BL427, BL435, BL284, BL283, BL281)

Done 2026-12-19 on `inl-dnl-3` by one agent beside K6c. Every item of the step is built. No plotter or studio file
changed; `lib/waveforms/` is unchanged (the streamed hash wraps the reader's byte source in `lib/inl/logs.ts`).

## What the visitor gets

- **BL276**: a session file (and the recent logs' saved session behind Continue) keeps the chart tab (`sweep` or a
  chart kind), the chart's switches that are on (±0.5 LSB, ±1 LSB, Runs' difference view, Pair side by side) and the
  dock's tab while the dock shows; opening it puts them back and shows the dock at that tab. Older files have none and
  open as before. The overview's span is not kept (the session's `plots.views` already holds the Sweep's zoom).
- **BL277**: File ▾ has **Copy settings link with each log's choices**: the settings link plus each log's range,
  left-out stretches and visit edits, keyed by a hash of the log's id (so the link names no log; logs are matched by
  name, as the ADC tests are). Opened with the same files, they are put on those logs in the link's one undo entry; a
  log of the link that matches no opened log is said in the message. The plain Copy settings link is unchanged.
- **BL435**: the link carries the traces the page hides until asked and the sender showed (the Sweep's P, N and
  common mode), so the receiver sees what the sender saw.
- **BL427**: the link carries a log's own traces too (hidden or recoloured logs on the Logs comparison, the Sweep
  lanes, and a log hidden everywhere from its card), each by its log's key, put back on the opened log of that key.
- **BL283**: the recent logs show the browser's estimate ("lets this site use about 10.7 GB; it uses 2.56 MB now") and
  whether it keeps them until cleared or may clear them when short of space. Past 64 MiB of recent logs the page asks
  the browser once a visit to keep them (`navigator.storage.persist()`; Chrome decides silently, Firefox may ask);
  when it says no, an **Ask to keep them** button asks again. Below that size nothing is asked.
- **BL281**: files over 512 MB get a SHA-256 too: our own incremental SHA-256 (`lib/inl/worker/sha256.ts`) is fed by
  the reader's own reads as the file streams (a CSV is hashed with no extra pass); a format that reads out of order is
  read once more at the end, its wait shown as reading. The report's "no hash" line now only appears without Web
  Crypto, and the status note no longer says big files get no hash.
- **BL284**: `npm run ui -- --area memory` now checks that the chart tab, the guide, the dock tab and an open
  Inspector section come back after a reload. The page still has no units choice to keep (left in the row).
- **BL883**: session.ts's helpers moved off the first load: `lib/inl/plot/plotForms.ts` (the session's `plots` and the
  link's short form, with `logKey`), `lib/inl/headline/headSession.ts` (the session's `headline`); the lazy-only trace
  ops `soloTrace`, `resetKind`, `reportLegend` to `components/Inl/plotLooksMore.ts`, `noteMeasure` to
  `components/Inl/noteMeasure.ts`; `ownColour` (used nowhere) removed. The new storage words are in the lazy
  `inlLater3.ts`, registered with the recent-logs store.

## Checks

- Unit tests (Node 22): `lib/inl/k12.test.ts` (session view round trip and an older file; BL435/BL427/BL277 link round
  trips, an old link each; a bad `g` refused with its path; the link with every part ≤ 4 kB, too many choices give no
  link), `lib/inl/worker/sha256.test.ts` (FIPS vectors, every length around the block edges in random pieces against
  node:crypto, in-order and out-of-order reads against Web Crypto, cancel), with session, plotState, looksState,
  headline config, memory, k10, k11, k11b, view and logs tests: 82 of 82 pass. Typecheck (both configs) passes.
- `node check-sha.mjs` (`npm run sha` in `scripts/harness/inl/`): A0.CSV (3.24 MiB) hashed as the real reader streamed
  it (all 3 392 533 bytes tapped) equals Web Crypto; a 560 MiB file made in `out/`: in order 152 MiB/s, out of order
  164 MiB/s, both equal Web Crypto's; the file deleted after.
- `npm run ui -- --area bjs,memory` and `--area shell,settings,inventory,plotlooks` (A0/B0 from MEAS): every check
  passes, the new K12 ones among them. The link is 418 characters on the example with looks, 363 (plain) and 577 (with
  the logs' choices) on A0/B0 with the line, limits, a range, a stretch and a visit edit. `npm run check:repo` passes
  (EN/NB parity, 40 kB budgets). In headless Edge `persist()` answers no, so the line said "may clear them" with the
  button, as it should.
- B-JS: **118.3 kB → 118.0 kB** (the moves gave about 1.3 kB; the new menu item, storage line, chart-view store and
  their words took about 1.0 kB back).

## For the owner to look at

- File ▾ → Copy settings link with each log's choices, on A0/B0 with a range chosen; open it in another browser with
  the same two files.
- The recent logs' storage line in the Data tab (and with over 64 MiB of logs, whether your browser agrees to keep them).

## For the coordinator to merge

Module maps:
- `modules-export.md`, session.ts (K12): `SessionView` + `chart`, `half`, `one`, `diff`, `side`, `dock` (`viewMore`,
  lenient); `LinkSettings.logs` (`LogChoice`: `selection`, `visits`), the link's `g` by `logKey` (`linkLogs`), read
  with the session's `selection`/`visitEdits` checks; `logsFromLink(logs, ids, edit)` → `{ selections, visitEdits,
  missed }`; re-exports `linkLooksOn`, `logKey`, `withLinkLooks` from plotForms.ts.
- `modules-charts.md` (plot/): new [plotForms.ts](../../lib/inl/plot/plotForms.ts) (K12, BL883): `plainNote`,
  `readPlots`, `emptyPlots`, `plotsJson`, `LinkPlots` (`h`, `c`, BL435 `s`), `linkPlots`, `readLinkPlots`,
  `linkLooksOn` (BL427), `withLinkLooks`, `logKey` (moved from session.ts); plotState.ts keeps the state, the kept
  looks and exports `isObj`, `entries`, `HEX`, `goodTrace` for it. New
  [headline/headSession.ts](../../lib/inl/headline/headSession.ts): `headlineJson`, `readHeadline`, `withSources`
  (from config.ts).
- `modules-page*.md`: new [chartView.ts](../../components/Inl/chartView.ts) (`publishCharts`, `useChartsView`,
  `applyCharts`, `onApplyCharts`): ResultCharts publishes its tab and switches, InlTool builds `SessionView` from them
  with the Sweep and the dock tab (while the dock shows) and applies a session's (`openDock`). New
  [plotLooksMore.ts](../../components/Inl/plotLooksMore.ts) (`soloTrace`, `resetKind`, `reportLegend`; plotLooks.ts
  exports `byDefault`), [noteMeasure.ts](../../components/Inl/noteMeasure.ts). FileSession.tsx: item
  `inl-menu-link-logs`; exportRun.ts `settingsLink(x, logs)`. useSessionFile.ts: `applyLink` puts `linkLooksOn`, then
  `withLinkLooks`, and `logsFromLink`, message `inl.exp.linkLogsMissed`. useInlMemory.ts: `keep`, `askKeep`; the
  store loads with `i18nRegister/inlLater3`. RecentLogs.tsx: `inl-mem-keep` / `inl-data-mem-keep` (`data-persisted`,
  `data-asked`, `data-quota`), button `…-keep-ask`. memory/recent.ts: `PERSIST_BYTES`, `StorageState`,
  `storageState(ask)`.
- Engine (`modules.md`): new [worker/sha256.ts](../../lib/inl/worker/sha256.ts) (`Sha256`, `StreamHash` with `tap`,
  `wrap`, `finish`); logs.ts `ReadPartOptions.wrap`; core.ts hashes files over `HASH_MAX_BYTES` with `StreamHash`.
- Words: `inl.exp.copyLinkLogs`, `copyLinkLogsTitle`, `linkLogsMissed` in inlExport(Nb).ts; `inl.mem.est`, `kept`,
  `mayDrop`, `keepAsk`, `keepAskTitle` in inlLater3(Nb).ts; `inl.rep.noHash` now says no Web Crypto; the status note's
  "files over 512 MB get no SHA-256" removed (inlPage(Nb).ts). `modules.md` and `notes-L9b.md` still name the 512 MB
  limit as having no hash.
- `modules-harness*.md`: [ui-k12.mjs](../../scripts/harness/inl/ui-k12.mjs): `areaMemoryK12` (area memory: BL284,
  BL276, BL283), `areaSettingsK12` (area settings: BL435, BL427, BL277, link sizes); ui-inventory lists the new ids.
  [check-sha.mjs](../../scripts/harness/inl/check-sha.mjs) (`npm run sha`, BL281; compiles into `out/.build-sha`).

Backlog: BL883, BL276, BL277, BL427, BL435, BL283, BL281 done (done-inl.md); BL284 done but "keep a units choice once
the page has one" (no units choice yet: a row of its own if wanted). backlog-sweep.md: K12 done.
