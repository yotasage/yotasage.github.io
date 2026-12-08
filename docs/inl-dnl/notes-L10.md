# Notes from step L10 (memory)

## Built

- **Kept settings** (`lib/inl/memory/prefs.ts`, D17, S6): `inl.settings.v1` holds the last stage settings and Inspector
  choices (`{ v: 1, stages, flagsIn }`, the settings link's shape, never per-file edits), written 300 ms after each change
  while files are open and read once when the page opens through `parseStoredSettings` (session.ts, the link's checks,
  loaded on first use). They become the edit new files start with (`useInlSession`'s `setBase`; also after Close all),
  applied at once and without an undo entry while nothing was changed by hand. `inl.view.v1` keeps the chart tab, the
  ±0.5/±1 LSB guides, the dock's tab and the open Inspector sections, each field read against its own allowed values.
  A record that is not JSON or fails a check is removed. Writes never throw: a full storage is shown in the toolbar.
  Panel sizes were already kept (`inl.layout.v1`, L6a). The page has no units choice, so none is kept.
- **Recent logs** (`lib/inl/memory/recent.ts`, IndexedDB `yotasage_inl_v1`, loaded on first use): one entry per workspace
  (first open until Close all) with the files as Blobs, their names, dates and the core's SHA-256, and the session text
  (L9a's `sessionText`) saved 700 ms after each change. Caps: 256 MiB of file bytes and 8 entries, oldest first; a
  workspace over the cap alone is not kept (the page says so). The plotter's pattern (X1) but on the page, since the INL
  core reads files as they are and needs no dataset form.
- **Continue** (`components/Inl/RecentLogs.tsx` on the start area): reads the Blobs (a wait of kind `restore` per file),
  opens them through `x.openFiles` (the worker reads and hashes them again), compares the hashes and applies the session
  as one undo entry "Continue where you left off" (`useSessionFile.applySession`); then the entry is saved into again.
  Forget per entry and Clear all.
- **Storage manager** (`lib/ui/storageManager.ts`): `INDEXED_DBS` lists `yotasage_inl_v1` under the `inl` group in
  Settings → Data with its records and size (records walked, Blobs counted by size) and a Clear (`deleteIndexedDb`; the
  page closes its connection on `versionchange`); Clear all local data deletes it too. The plotter's database is not
  listed (it had no listing before either; BL282).

## Harness

`npm run ui` area `memory` (`ui-memory.mjs`), on the owner's A0.CSV and B0.CSV: the entry holds both files (3 392 533 and
3 361 187 B with A0 `f3ce4f6d…`, B0 `7e35e21a…`) and the session; after a reload Continue is offered; the files dropped
again without it get the best-fit line and the 0.15 LSB DNL limit but not the accepted pair; after another reload Open
of the first entry gives the same tiles of A − B, A and B (−0.204, −0.206, −0.203 LSB max |DNL| …), the pair, the line
and one undo entry in about 0.4 s; a throwing `setItem` shows "storage is full"; damaged `inl.settings.v1` and
`inl.view.v1` are removed with no page error and the files open with the defaults; Settings → Data lists the `inl` keys
and the database (9 records, 19.3 MB for three workspaces); Forget and Clear all empty the store. Unit tests:
`lib/inl/memory/memory.test.ts` (4: eviction, entry checks, kept settings through the core's checks, view fields).

First-load JavaScript of the static export: 112.8 kB gzip of 120 kB (106.8 kB after L9a): the kept-settings module,
the memory hook and the recent list are in the page chunk; the IndexedDB store and the settings checks are lazy.
`npm run ui`: 283 checks pass in all ten areas; `npm run verify` passes (893 unit tests).

## Notes for later

- Leftovers: BL282 (the plotter's and other databases in the storage manager), BL283 (persistent storage and the
  browser's estimate), BL284 (a harness check of the kept view fields; a units choice once there is one).
