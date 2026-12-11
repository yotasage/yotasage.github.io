# Notes from step W5d: one copy of the recent logs, and files opened again after a remove (BL472, D60, D65)

Step W5d of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## What changed

- **Engine (BL472, D65).** A remove edit now carries `open`: the other parts the core held when it was made
  ([LogRemove.tsx](../../components/Inl/LogRemove.tsx) `commitRemove`, from `x.logs.parts`). Without it the core could
  not tell a file opened after the remove from one opened beside it, and the session file and Undo must give the same
  grouping, so the fact has to live in the edit. [logs.ts](../../lib/inl/logs.ts) `groupHeld(parts, edits, map)` is what
  core.ts `regroup` now calls (one line; core.ts 38 285 B):
  - no part opened after a remove with `open` (W3's edits, older sessions, a remove with nothing opened since): exactly
    `applyEdits(groupParts(parts), edits, map)`, so remove then Undo is byte for byte as before and W3's tests are
    unchanged;
  - else `setAside` takes the remove's parts of each stem, channel and unit that got a new part, unless a part kept open
    at the remove shares their automatic log (a partial remove: W3's rule, the log keeps its id and takes the new file).
    Those parts are grouped on their own (as the logs the remove took, so a split or join naming them still applies and
    the remove takes them out whole, listed in `removed`); the other parts are grouped without them. Names: a log with
    an automatic log's parts keeps that name, then the set-aside logs, then new logs take the next free names, also free
    of the names the edits gave before (a split of a removed log).
- **Naming decision: the next free names** (the example again gives `A (2)` and `B (2)`, not A and B). A removed log's
  pair, typed clocks, selections, links and headline reference stay in the edit under its id for Undo
  ([removed.ts](../../lib/inl/removed.ts) only hides them); the core's grouping cannot see them, so a new `log:A` would
  take them over, and Undo would then bring back two logs for one id. Recorded as D65 in
  [decisions-2.md](decisions-2.md).
- Undo of the remove after the reopening: every part back, grouped as if all were opened together (the automatic
  grouping: A, A (2), A (3) …); Redo gives the reopened grouping back exactly.
- `protocol.ts` (the type and its check: `open` optional, strings), `session.ts` (reads `open`, `remapEdit` renames it).
- **Page (D60).** InlTool.tsx `memInData = L.leftShown && ltab === 'data'` (docked, overlaying at 1024–1279, or the
  phone's open Data sheet): LogsPanel gets `mem` only then (else null), the start area's `recent` only otherwise. The
  list switches as the panel or the sheet opens and closes. Test ids unchanged. InlTool.tsx 39 556 B.

## Numbers

- B-JS **116.0 kB** gzip in 6 chunks (115.9 at W5c; budget for the step 116.3).

## Checks

- Unit tests: logs.test.ts (the reopened example in two logs, nothing opened since = W3's grouping, Undo of one and both
  removes, a split before the remove, a partial remove then a new file, a whole remove then the file that continues it,
  a remove without `open`), core.test.ts (the payload: two logs of three files with the first opening's counts and
  times, the same edits sent again strict, Undo and Redo after the reopening, the request check), session.test.ts
  (`open` round-trips, is renamed, a wrong one refused). `npm test`: 1078 tests; the plotter's timing test "yields
  within 10 ms" failed once under load and passes alone.
- Area `remove`: one copy with nothing open at 1440 (panel open, closed, open), 1024 (overlay closed, open, closed) and
  390 (sheet open, closed, open); the example again from the start area at 1440 gives `A (2):2 B (2):2` with each log's
  rail numbers equal to the first opening's, and from the Data sheet at 390 two logs of two files. Area `memory`: the
  list in the Data tab after a reload and not in the start area, in the start area with the panel closed, back in the
  tab; Forget and Clear all on the copy shown. Area `theory`'s Continue finds either copy.
- Alone: remove 45, memory, shell 28, studio 78, a11y, bjs all PASS. Whole `npm run ui`: **1629 PASS**, 0 FAIL (W5c left 1623).

## Shots

`scripts/harness/inl/out/w5d-empty-1440.png` (Dark): the Data tab with Open files, Paste text, Try an example, "No logs
open yet." and "Continue where you left off" with its entry; the start area beside it only the drop zone.
`w5d-empty-390.png` (NB, Dark, the Data sheet closed): "Fortsett der du slapp" with Fortsett and Glem above the drop
zone, once. `w5c-empty-390.png` now shows the open sheet holding the list instead.
