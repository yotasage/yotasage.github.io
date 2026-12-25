# Notes K16: editing on the Sweep, touch, harness (2026-12-19)

Step K16 of [backlog-sweep.md](backlog-sweep.md): BL250, BL259, BL254, BL428, BL260, BL411, BL412, BL441, after making
room on the first load. Every item is done.

## Room first: the Sweep is a part of its own

B-JS was 118.8 kB in this worktree (118.5 at HEAD; K18b's open Export tab work adds the rest). The Sweep
(`Overview.tsx` with `OverviewBar.tsx` and the lanes' chart `lib/inl/chart/overview.ts`) was on the first load though
it only draws once logs are open. It is now the part `sweep` (lazyPart.tsx), fetched while the first files are read
(`prefetchPart` on `opening`) and shown with `PartLoading` ("Loading the Sweep…" after 150 ms) in its place if it is
not there yet. `SWEEP_KEY` moved to `overviewLanes.ts` (Overview.tsx re-exports it) so the page names the Sweep's view
without loading it. Nothing else changed on the page. **B-JS 118.8 → 110.0 kB** (measured on a build with source
maps); with the items below **109.7 kB** (area bjs). The items' page code (visit edits, the fitted axes) lives in the
part, so they cost the first load only the Show ▾ box, its store and its words.

## What the visitor gets

- **BL250**: a file's row in the Logs panel can be dragged onto another log's card (the card is outlined while it
  would take it), and by keys: Space on the file's name picks it up, ↑/↓ chooses the log (a note under the cards says
  where it goes), Enter or Space moves it, Esc puts it down. Each move is one undo entry, as the ⋯ menu's Move to; the
  focus stays on the moved row. Words in `inlLater3*.ts`; styles in `InlPanels.module.css`.
- **BL259**: on a log's lane of the Sweep (also the pair's P and N traces; not A − B or the common mode, which come
  from two logs), Alt+click in a visit splits it there, Alt+click on the edge between two visits merges them, Alt+drag of
  an edge moves it (a merge and a split in one undo entry, "Move the end of visit n of A to …"); the cursor shows which.
  With a visit picked, S splits it at its middle, M merges it with the next, [ and ] move its end by a tenth of the
  visit (Shift: half). All are the Visits tab's own `VisitEdit` kinds, listed there with ×. The help line and the key
  map (EN, NB) name them.
- **BL254**: zoomed in, each lane's value axis spans the readings shown, so a stretch fills its lane. Show ▾ on the
  Sweep has "Values fitted to the view" (on by default, kept while the page is open) to get the whole log's range back;
  a lane's own y zoom still wins; the whole span draws exactly as before.
- **BL428**: area plotview drives a phone (390 × 844, touch) through CDP: a pinch keeps the value under the fingers'
  midpoint (0.0 px), a double tap fits, one finger pans with the Pan tool (60.0 of 60 px) and boxes with Zoom box.
- **BL260**: area tables drops a generated HMC8012 log (`offScheduleCsv` in ui-k16.mjs: 32 codes up twice, one edge
  half a period late, one code below the one before): both chips lead to their places.
- **BL411**: area a11y reads every Tab stop again unfocused; its outline or box-shadow must differ (248 stops a theme,
  all differ). The key map in Norwegian has no row left in English, and axe finds nothing serious in Norwegian.
- **BL412**: `npm run bench` runs on `synth-owner` (written to `out/bench-synth/`) when A0/B0 are not in `--dir` (or
  with `--synth`); `--ui` times the drop on `--drops N` fresh pages (default 5) and prints the median.
- **BL441**: `node scripts/harness/inl/check-bjs.mjs --modules [--top N] [--no-build]` builds once with source maps
  into `.local/next-bjs` (a temporary next.config.mjs, removed after; tsconfig.json and next-env.d.ts put back) and
  prints B-JS per module. Area bjs keeps the last B-JS in `out/bjs-last.json` and names the command when it grows.

## Checks

`npm run typecheck` passes. `npm run ui -- --area shell,bjs,parts,overview,tables,plotview,a11y` (run 1) then the
first six again after the harness fixes below (run 2): see "Results". `npm test` was not run (no unit-tested module
changed). `check:repo` stops only on K18b's
`styles/InlExportTab.module.css:124` raw colour (not this step's file). B-PAN with the fitted axes: draw p95 2.8 ms.

Harness changes to existing checks, on purpose: `ui-dragzoom.mjs` `sweepDrag` turns "Values fitted to the view" off
while it checks that a right drag sets no y view (fitted lanes change their y by design); `ui-parts.mjs`'s notes check
asks only that the notes' wait is gone (the chart's first hover asks for K11b's axis badges, slowed too, which put
"Loading the axis badges…" on the status line; that check failed before this step).

## Results

- Run 1 (`shell,bjs,parts,overview,tables,plotview,a11y`): 643 PASS, 6 FAIL, all in the new or touched checks and
  fixed in the harness: the Sweep part's wait read before 150 ms and the Sweep waited for as visible; BL441's test map
  written with the source delta in the wrong field; the BL254 check zoomed across a run's jump (which does span the
  whole range); BL260 expected code 11 or 12 where the page names 13 (the code after the dip; the check now reads the
  code from the chip); P4's `sweepDrag` and the parts' notes check (above).
- Run 2 (`shell,bjs,parts,overview,tables,plotview`): 588 PASS, 1 FAIL (BL441's test map, fixed after the run had
  started); area `bjs` alone then: every check passes, **B-JS 109.7 kB**. Area a11y passed whole in run 1 (BL411: 248,
  247 and 248 stops compared in Light, Dark and HC, every ring the focus's own; Norwegian key map 54 rows, axe clean).
- B-PAN with the fitted axes: draw p95 2.8 ms. BL428: pinch ×0.500 with the midpoint 0.0 px off, the double tap fits,
  Pan 60.0 of 60 px, Zoom box within 1.5 px.
- `npm run bench -- --dir out/k16-empty --skip matlab,excel --ui --drops 3`: runs on synth-owner (tool engine 0.63 s;
  max |DNL| A −0.1228 at 32, B −0.1218, A − B −0.1223), the page's drop median of 3 is 1 041 ms (1 092, 1 041, 964).
  The numpy script agrees on B (2·10⁻⁵ LSB) but not on A (0.49 LSB) and does no A − B: the quick script trips on the
  synth A's warm-up (a lone visit, a mixed stretch, an all-Overrange visit), which is what synth-owner copies from the
  owner's A0; the shell area's check of the owner's own differential LSB (192.366 mV) fails on synth by design
  (190.678 mV), and bench says so.
- Screenshots (≤ 1 000 px, looked at): `scripts/harness/inl/out/k16-sweep-light.png`, `-dark.png` (a zoomed Sweep, its
  lanes fitted, Show ▾ open), `k16-logs-light.png`, `-dark.png` (a file picked up by Space).

## Commits

0a2b45f8 (the Sweep's part, alone), 57aea822 (BL250, BL259, BL254), then the harness items (BL428, BL260, BL411,
BL412, BL441) with these notes. No push.

## For the coordinator to merge

- Backlog: BL250, BL259, BL254, BL428, BL260, BL411, BL412, BL441 done → done-inl.md (one line each from "What the
  visitor gets" above). backlog-sweep.md: K16 done; "Rules for every step": B-JS 109.7 kB at K16.
- modules-page-view.md (or wherever Overview is listed): `Overview.tsx` is the lazy part `sweep` (InlTool.tsx
  `SweepPart`; `prefetchPart` while opening); new `components/Inl/sweepEdits.ts` (BL259: `editableLane`,
  `visitIndexAt`, `edgeAt`, `edgeAtPx`, `editCursor`, `splitVisit`, `mergeVisit`, `moveEdge`, `visitKey`, `laneOwn`;
  BL254: `fitLanes`); `overviewLanes.ts` holds `SWEEP_KEY` and the fit store (`getFitValues`, `setFitValues`,
  `subscribeFitValues`); `ChartStrip.tsx` `SweepShow` has the box `inl-ov-fit-values`; Overview's dataset has `fitted`
  and `edits`.
- modules-page-parts.md / dock: `LogCards.tsx` file moves by drag and keys (`FileMove`, `inl-part-grab`,
  `inl-part-moving`, `data-drop`, `data-held`); KeyMap rows `overview-split`, `overview-merge`, `overview-edge`,
  `logs-move`; `lazyPart.tsx` `PartName` `sweep` (`inl.part.sweep`).
- modules-harness*.md: `ui-k16.mjs` (areas shell, overview, tables, plotview, a11y, bjs; `offScheduleCsv`);
  `check-bjs.mjs` `--modules` (`bjsModules`, `buildWithMaps`, `printModules`, `bytesPerSource`) and `out/bjs-last.json`;
  `bench.mjs` `--synth`, `--drops`; `ui.mjs` `--drops`; `ui-a11y-keys.mjs` `tabWalk` reads `own`; `ui-a11y.mjs`
  exports `AXE_PATH`, `axeScan`, `openThemed`; `ui-tables.mjs` exports `tablesState`, `tablesUntil`.
- Words: `inl.part.sweep`, `inl.ov.fit`, `inl.ov.fitTitle`, `inl.ov.help` (longer) in inl*/inlPage*; `inl.undo.moveEdge`
  in inlLater*; `inl.keys.overview-split|merge|edge`, `logs-move`, `altClick`, `altClickEdge`, `altDragEdge` in
  inlLater2*; `inl.part.grabTitle`, `inl.part.moving` in inlLater3*.
