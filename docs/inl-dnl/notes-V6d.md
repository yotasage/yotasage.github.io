# Notes from step V6d: B-JS back under budget, and B-SETTING

Step V6d of [milestones-2.md](milestones-2.md) (BL438). What loads on first use and how is in
[modules-page-parts.md](modules-page-parts.md); the checks are areas `bjs` and `parts` of `npm run ui`
([modules-harness.md](modules-harness.md)); the budgets in [performance.md](performance.md).

## B-JS: how it is measured

`scripts/harness/inl/check-bjs.mjs`: the gzip (level 9) of each `<script src>` chunk the built `/inl-dnl/main` loads
that `/text-case/main` does not (so React, Next.js and `_app` with the footer and the design system are left out),
read from `next build`'s `.next/server/pages` or a static export's `out/`. The page chunks are Turbopack's, whose
production build merges modules (scope hoisting) and keeps no file names, so the chunks were told apart by their
contents (words, distinctive code) and the modules by a static import graph of the sources (comments and spacing
stripped, a proxy for their share).

## Chunks before and after

Before (V6c's commit 74e741fb, `next build`): **202.6 kB** in six chunks (V6b read 200.7 kB on its export):

| Chunk | gzip | Holds (seen in its contents) |
|---|---|---|
| `2l_wf9218vzqr.js` | 125.1 kB | the page (InlTool, the charts, Overview, the rail, Inspector, dock, More ▾ boxes, notes, views and looks, merged) |
| `0132qx62r1l0d.js` | 34.3 kB | ClockChip and the other Logs-panel code, and every `inl*.ts` word in English and Norwegian, the theory's included |
| `0me1u1rmxf7g0.js` | 16.9 kB | starts with theoryTopics.ts (the rail's theory links) |
| `2v4znqrv4tv11.js` | 13.2 kB | starts with lib/inl/fullscale.ts (its snap list) |
| `3lcffl-b16boh.js` | 12.8 kB | starts with levels.ts (`DEFAULT_LEVEL_SETTINGS`): the levels and steps stages, pulled in by two default constants |
| `22_i6o4h6qt50.js` | 0.4 kB | the loaders of the chunks loaded on first use |

The steps, each measured with `next build` and check-bjs.mjs:

| Step | B-JS |
|---|---|
| `DEFAULT_STEP_SETTINGS` and `DEFAULT_LEVEL_SETTINGS` moved to types.ts and levelTypes.ts, `isAssumed` into assumedWords.ts (the engine's steps.ts, settling.ts, selection.ts, levels.ts and fullscale.ts out of the page); the More ▾ charts (MoreChart.tsx) and the key map on first use | 172.4 kB |
| The dock's tables on first opening; the theory's words with the theory | 155.4 kB |
| Norwegian words loaded only when Norwegian is chosen (the plotter's P5 pattern, `inl*Nb.ts`) | 139.3 kB |
| The ADC charts on first use (adcFigure.ts split from adcView.ts); the colour picker on first use (SwatchPart.tsx); the 27 icons the analyser draws in InlIcons.tsx instead of the plotter's 69 | 131.1 kB |
| The Inspector's stage sections on first use (InspectorParts.ts) | 121.8 kB |
| The 472 English words only the parts show moved to inlLater.ts and inlLater2.ts, registered by the parts | 114.5 kB |

After (the whole `npm run ui`'s build): **114.6 kB** in six chunks (0.1 kB more than the last
row: the parts' names in `inl.part.*` and a part shown once the prefetch brings it):

| Chunk | gzip | Holds (seen in its contents) |
|---|---|---|
| `3jko99ff2gd02.js` | 47.7 kB | the page entry: InlTool, the charts, Overview, the rail, and the first-load English words (614 keys) |
| `2prd5g3kdj-sm.js` | 23.5 kB | the chart strip, Export menu, view tools and the rail's ADC and summary rows |
| `062e_g7icnroi.js` | 17.6 kB | the notes and looks (annotate.ts, plotState.ts, their undo labels): BL440 |
| `0fx84v_3s18-1.js` | 12.6 kB | the Logs panel, the pair and clock chip |
| `3jixhgofvn7mg.js` | 12.3 kB | the setting fields and the Inspector's Data and Test sections |
| `0g_dti_g0oyhq.js` | 0.9 kB | the loaders of the parts loaded on first use |

The engine's stages, the plotter's unused icons and every Norwegian word are in none of them.

## Waits

Each part says what it loads after 150 ms, in its place (`PartLoading`: "Loading the chart…", "Loading the tables…",
"Loading the settings…", "Loading the ADC charts…") and on the status line (`inl-wait`, kind `part`); the key map and
the colour picker on the status line only (the picker's place holds a dashed box of its size). The parts are fetched
on idle once the first files are opened, without a wait, so on this machine none of them shows a wait in use: area
`parts` checks both, with `?inlSlowParts=1500` (each load 1.5 s later, no prefetch) and without. Keyboard and screen
reader: the waits are `role="status"`; the parts render the same elements as before once loaded, and a part a closed
section holds (the settling figure in the closed Steps section) is drawn once it arrives, as before.

Norwegian: the page's HTML is English (the static export renders English) and the stored language is applied after
hydration, so a Norwegian visitor already saw English for a moment; the Norwegian words now arrive with that switch
instead of in the first load (as the plotter's since P5), until then the English is shown.

## B-SETTING: load, not a regression

B-SETTING is one reading of `npm run check` (check-core.mjs on the owner's A0/B0: line → best) and has read 73–108 ms
across V4a–V6c, 242 ms with another session running. The engine on the B-SETTING path (lib/inl/linearity.ts, pairs.ts,
levels.ts, worker/core.ts's analyse) has not changed since R1 except V2a's overview server (core.ts: `overview()` moved
to coreOverview.ts, `prune` on regroup), which the reanalysis does not call.

Interleaved A/B (agent-workflow.md "Timing a step against the commit before it", node only): `lib` of R1 (`0ddd8dfb`)
and of V6c (`74e741fb`) taken with `git archive` into the scratch folder and compiled with the harness's tsconfig; one
fresh Node process per reading (open A0/B0, analyse the pair, then line → best), alternating R1, V6c 8 times, then
V6c, R1 8 times:

| | Readings | Median | Least | First batch | Second batch | B-OWNER (engine) median |
|---|---|---|---|---|---|---|
| R1 `0ddd8dfb` | 16 | 80.2 ms | 76.3 ms | 78.6 ms | 86.0 ms | 389.7 ms |
| V6c `74e741fb` | 16 | 82.6 ms | 76.4 ms | 85.2 ms | 78.8 ms | 388.2 ms |

The batches disagree in sign (each side read slower in the batch where the machine got busier), and the least
readings agree to 0.1 ms: no regression. The budget stands at 100 ms; a reading over it with another session running is
rerun on a quiet machine. V6d's own change to the engine is only where two default objects are defined.

## Final checks

- The whole `npm run ui`: **945 PASS, 0 FAIL** (928 at V6c; 15 new in area `parts` and 2 in area `bjs`, which read
  114.6 kB). The first whole run found one failure, the settling figure missing from the Export menu: the closed Steps
  section no longer drew InspectorSteps (which registers that figure) until a stage section was opened; a part now
  shows once the prefetch brings it, and the rerun passed. B-OWNER in the browser 506 ms (area shell, budget 1500).
- `npm run check` (engine): all checks passed; B-OWNER 231.8 ms (engine), B-SETTING 71.6 ms, B-REDETECT 124.2 ms.
- `npm test` 1000 pass (a standalone run once failed the FFT tool's timing test "a counted analysis rises steadily"
  while the harness ran, and passed on its rerun; nothing here touches it), `npm run typecheck`, `npm run check:repo`
  and `npm run verify` pass; `node check-bjs.mjs --out` on verify's static export reads 114.6 kB too.
- Files under 40 kB: lib/inl/worker/core.ts unchanged; plan.md 39.6 kB, modules-page.md 39.2 kB.
