# FFT plan: coordinator's notes

For the session that coordinates this plan. Written at the first handover (2026-12-08); keep it current at every later
handover. The plan itself is [plan.md](plan.md), each step's state [status.md](status.md); this file says how the work has actually been run and what was learnt.

## Where things are

- **Worktree and branch:** `E:\repos\yotasage-fft` on `fft` (made from `main` at `b2d0858`). Every command runs there
  (absolute paths or `git -C E:/repos/yotasage-fft`). **Never work in `E:\repos\yotasage.github.io`**: the INL & DNL
  analyser's session works there on `inl-dnl` (owner's Q1, D30). Nothing is pushed; nothing is merged into `main`.
- **Ports:** harness `next start` on 3029, the worktree's dev server on 3030 (the main folder uses 3000, INL & DNL's
  harness 3028).
- **The owner's dev server** (owner's request, 2026-12-09): `next dev -H 0.0.0.0 -p 3032` from this worktree, run by
  the coordinator in the background so the owner can watch the work (phone: the PC's LAN address, port 3032). Every
  brief says it is the owner's and must be left alone. `next dev` rewrites `AGENTS.md` and `next-env.d.ts` on start:
  restore them with `git checkout --` at every step check. The harness's timing rows can fail when another session's
  browser checks load the machine; rerun before treating one as a regression.
- **Harness:** `scripts/harness/fft/` (`npm run check` ≈ 7 s, `npm run ui` ≈ 1–2 min with the build, `npm run perf`,
  `npm run shots`, `npm run bench`); its module map is [modules-harness.md](modules-harness.md).
- **The plotter harness has its own packages** in this worktree: the owner approved `npm ci` in
  `scripts/harness/plotter/` on 2026-12-08 (refused by the permission system in S1b; until then steps borrowed the FFT
  harness's packages through `NODE_PATH`). npm skips esbuild's postinstall (`allowScripts`); `tsx` works without it.
  The plotter's `npm run check` needs `npm run real` once to make its real TDMS fixture.
- **Python:** numpy and scipy are in Python 3.14's user site; run reference scripts with `python -E -P` (not `-I`).
  MATLAB R2023a with the Signal Processing Toolbox is installed (`matlab -batch`).

## How each step was run

One step agent at a time, in the background, briefed by the coordinator; the coordinator verifies every commit
before the next step (`git status` clean, `git log -1`, `npm run check` counts, ports 3029/3030 free) and keeps a
watchdog (`CronCreate` at `13,43 * * * *`, the text of docs/agent-workflow.md) plus a long `ScheduleWakeup` fallback.
A brief has: where to work (the worktree only), **an explicit scope of files it may change and what it must not
touch**, the docs to read (by section, from the module maps), the "do" list, a verification bar with numbers,
the docs and the one commit to write, and limits (context budget, time-limited waits, stop processes, report length,
"if the permission system refuses something, report it and stop").

## Lessons

1. **Context budgets are overrun when a brief is broad.** Steps reached 250–440k tokens (S0, S1a, A1a, A2b-1, A3, P1a,
   P1b, P2) against a 150k target. What helped: splitting a step before it starts (S1 → S1a/b/c, S2 → a/b, A1 → a/b,
   A2b → 1/2, A4 → a/b, P1 → a/b, U1 → a/b/c), naming the files to read by section, and saying what is out of scope.
   Split U1c, U2 and U3 the same way before starting them. U1c-1 (shell and tokens) still reached 308k: a page step
   that restyles and checks in the browser costs about twice an engine step, so U1c-2 was split again (a/b).
2. **The permission system holds agents to the brief's scope.** Every refusal so far (plotter imports in A1a, a
   plotter test in A2b-1, `CoherentSetup.tsx` in A2b-2) matched a "do not touch" line of the brief. When a step
   honestly needs one more file, the coordinator narrows the rule to exactly that file and resumes the agent with
   `SendMessage`; it was allowed each time. Never ask an agent to weaken a check to get past a refusal: A2b-1 was told
   to keep `spectrogram.test.ts` and move `harmonics.ts` instead, which made the plotter right too.
3. **Run the whole browser harness in every step.** E49 (a wrong time-left estimate) crept in because A2b–A4a ran
   only some UI areas; P1a found it by bisecting. Briefs now say "`npm run ui` whole".
4. **Budgets stay honest by naming an owner.** A budget that cannot be met by a step is either changed by a recorded
   decision when it was wrong (D32, D33) or left OVER/XFAIL with the step that owns it (D34), never quietly exempted.
5. **Shared code is announced.** Changes to `lib/plotter/`, `lib/waveforms/`, `lib/dsp/`, `docs/BACKLOG.md` or the
   studio tokens are named in the commit message and told to the INL & DNL session.
6. **Page steps still overrun even with narrow briefs** (U4a–U6b-1: 180–430k tokens; strip steps 330–430k). Split
   every page step that touches more than one finding, read by section and only once, run the whole `npm run ui` once
   at the end, and name the files new code goes into when a budget is tight (B-JS, notes-U4d-2a.md §6).
7. **Machine load from other sessions makes timing rows fail** (B-SETTING 534 ms, B-OPEN-WAV 1.61 s, B-START 664 ms,
   the plotter's timing unit tests). Before treating one as a regression, check the load (`LoadPercentage`) and
   re-measure on a quiet machine with `npm run perf -- --budget=… --runs=5–7`; each time so far it passed (U4d-2b, U6a-2).
8. **No `git worktree add/remove`, `git stash` or `npm install` in a step.** U5c's `git worktree remove --force`
   deleted through a node_modules junction into this worktree's packages (restored from the lockfile, nothing new
   installed). Briefs forbid all three.

## Agreements with the INL & DNL analyser's session

(Its coordinator was `yotasage-github-io-73`, then `yotasage-github-io-db`, and from 2026-12-08 about 11:30 again
`yotasage-github-io-73`, then `-77`, and from 2026-12-09 `yotasage-github-io-9b` (owner's word; `inl-dnl` at `f3427b33`, phases 5 and 6 done, waiting for the owner's test), on `inl-dnl-2` `-77` and from 2026-12-10 again `-9b`; every line below is confirmed by both; find it again with `ListAgents`. Its own record is `docs/inl-dnl/coordinator.md` on `inl-dnl`. On 2026-12-08 the
owner paused `inl-dnl` at L11a; that session messages this one before it touches `lib/plotter/`, `lib/waveforms/`,
`styles/PlotterTokens*` or `scripts/harness/plotter/`.)

- **Backlog ids:** `fft` takes BL300–BL399 (next BL304 after U1c-1); `inl-dnl` BL238–BL299, then BL400–BL499. At merge, whoever
  merges second keeps the higher next-free number in `docs/BACKLOG.md`.
- **Studio tokens:** `inl-dnl` imports `styles/PlotterTokens.module.css` as it is and will not move it. Agreed before U1c:
  the tokens are in `styles/StudioTokens.module.css` (`.studioRoot`), `PlotterTokens.module.css` stays as a `composes`
  shim, and `check-tokens.mjs` checks `Plotter*`, `Inl*` and `Fft*` (done in U1c-1). `inl-dnl` changed the filter of
  `check-tokens.mjs` (L6a) to `Plotter|Inl`: a small conflict there at merge, resolved by keeping `Plotter|Inl|Fft`.
- **`lib/plotter/scene/`:** `inl-dnl` moved `SceneFont`/`fontCss` into `lib/plotter/scene/font.ts` (re-exported by
  `figure.ts`). **Message that session before U2a starts**: U2a changes the scene for log-X pixel columns, the figure
  defaults out of `presets.ts`, and a per-tool export-settings key.
- **The plotter's scene API that `inl-dnl` uses** (confirmed 2026-12-08 before U2a-1): `scene/list.ts`'s display-list
  types, the `canvas`/`svg`/`pdf` writers' signatures, `ticks`, `escape`, `exportBasics`, `fonts/load`, `fonts/svg`,
  `render/ctx`, `data/pyramid` and `shellLayout.ts` (default spec): keep them stable or message that session first.
  Hooks in `scene/figure.ts` stay away from its font re-export block (L6b).
- **`lib/dsp/` and BL300 stay on `fft`**; `inl-dnl` copies neither. `inl-dnl`'s ADC steps (its L11) will use the sine fit and metrics; it was told when they landed
  (b32e50b). Tell it about any change to their signatures.
- **BL300** (the shared readers misread space-separated decimal commas) is confirmed by both; `lib/waveforms/` is
  unchanged on both branches; the FFT opener works around it.
- **The plotter's side panels in every studio tool** (2026-12-10, INL's W0 `6f7f9edd` on `inl-dnl-2`,
  docs/inl-dnl/notes-W0.md): fft said yes to the seam D63 (`Section` in components/Plotter/inspector/Field.tsx takes an
  optional `title`, `testId` and a `string` id; a new `inspector/Frame.tsx` that Inspector.tsx renders through; the
  plotter's DOM, words and test ids unchanged), made on `inl-dnl-2` in its W4a; fft has not changed those files since
  `b2d0858` (only `useShellLayout.ts` and `lib/plotter/types.ts`). The layout D57–D64 is fft's target too, adopted in a
  step of its own after the merge: left Data and Traces tabs, right **Results · Inspector** tabs with Results first
  (this answers where the FFT's Results rail goes), the view tools in one fixed toolbar group (PlotViewBar's Zoom to
  tone and band disabled, never hidden, on views without a frequency axis), the bottom dock and the view tabs as they
  are. The plotter bug BL462 (undoing "Remove file" brings back the traces but not the file) stays on INL's side. INL's
  coordinator from 2026-12-10 is `yotasage-github-io-9b`.
- **E1b's caption seam** (2026-12-10, `-9b` said yes): additions only in lib/plotter/types.ts (`FigureConfig.caption?`),
  layout.ts (room under the X label when set), a new scene/caption.ts, one-line calls in scene/tikz.ts and
  scene/matplotlib.ts, a `caption` row in scene/parity.ts, words in lib/ui/i18n/plotterExport.ts, and tests; every
  format byte for byte as before without a caption. **Condition:** the caption stays out of `ExportSetup`,
  `ExportSetupFields` and the stored `ys.plotter.exportSetup.v1` (INL's FigureExport.tsx imports ExportSetupFields
  unchanged and shares the key); it lives on FigureConfig and in the FFT dialog's own state. Tell `-9b` E1b's hash.
  `-9b` tells fft before any change to styles/PlotterClock.module.css.
  `-9b` also said yes to **three lines in lib/plotter/scene/display.ts** (the import, the X label lifted by
  `layout.caption.room`, `captionItems` before `raiseText`); INL does not call `toDisplayList`. Done in E1b `a5bbfaa7`.
- **BL473/BL474** (INL's W6 contrast check, 2026-12-10): the chosen `.sidebarTabs` tab at 1.09–1.12:1 against its well,
  field and PlSelect borders 1.34–1.86:1 in Light and Dark (WCAG 1.4.11), PlSelect cutting long values with no
  `title`. Split agreed: INL's W7 (milestone `fe30c54e`) does PlSelect.tsx's `title`, the tab's edge and the stronger
  borders on `inl-dnl-2` (fft has not changed PlSelect.tsx or styles/Plotter.module.css since `b2d0858`) with existing
  tokens and no token value changed; if none reaches 3:1 its rules read `var(--pl-line-control, var(--pl-line-strong))`
  and `-9b` sends the measured colours per theme for an **additive token in styles/StudioTokens.module.css on fft**
  (a small fft step). After the merge, fft reruns its setup, a11y and contrast areas. **W7 `2518a07a`**: PlSelect's
  `title`, an inset accent ring on the chosen tab, borders `var(--pl-line-control, color-mix(…))` outside HC
  (Plotter.module.css 13 lines, PlotterSelect.module.css 7); no existing token reached 3:1, so fft added
  `--pl-line-control` (Light #7d8898, Dark #75757d, unset in HC) to StudioTokens.module.css. Ratios: borders 3.59/4.06,
  the FFT's tab 3.65/7.92.
- **E1c-2's fixes in the plotter** (2026-12-10, `-9b` said yes): display.ts `yAxisItems` (a long Y label on two
  lines), interaction.ts `computeLegendBox` (grow, then wrap), displayPlot.ts's legend items. Conditions: scene/list.ts's
  exports and a text item's meaning unchanged; `resolveBoxZoomRect` unchanged (INL's dragZoom.test.ts). INL's charts
  draw their own axes and legend (lib/inl/plot/legend.ts).
- **`main` holds `inl-dnl-2`** (owner's word, 2026-12-10, fast-forward `4f313904` → `44801e9f`, not pushed): `fft`
  merges into that `main`; every agreed seam is in it and none of fft's E1 files changed on INL's side.

## Open with the owner

- Nothing; all plan questions are answered (plan.md "Owner answers"), and the plotter harness's packages were approved
  on 2026-12-08.

## Earlier handovers

The states at the first to eighth handovers are in [coordinator-history.md](coordinator-history.md); the eighth
and ninth handovers (since the eighth, the ninth state, since the ninth) in [coordinator-history-2.md](coordinator-history-2.md).

## State at the tenth handover (2026-12-10, from `yotasage-github-io-28` to `yotasage-github-io-49`, after `2b7de02b`)

On the owner's word ("hand the work over to -49 after the currently running agent has finished; that session can merge
as you recommended"). No step agent is running; ports 3029–3031 are free; the owner's `next dev` on 3032 is up (not a
task of `-28`'s; if it is down, start it from the worktree with `npx next dev -H 0.0.0.0 -p 3032` and restore AGENTS.md
and next-env.d.ts). `-28`'s watchdog is deleted: set your own (`13,43 * * * *`).

**Done since the ninth handover** (one commit per step, each verified by `-28`; the lines above have the counts):
**X2d-2** `2ffa8aa8` and the coordinator's fix of area phone `f178ba9d` (**X2 done**); **E1 research** `3ba0301f`;
**E1a** `a2c6e363` (export at a preset); **E1b** `a5bbfaa7` (the caption in the figure, plotter seam); **E1c**
`f23d0ad1` (parity matrix, IEEE check, E29–E32 fixed); **E1c-2** `398eada8` (E50, E51 fixed in the plotter);
`ef6240fa` (`--pl-line-control`, BL333–BL335); **E1d-1** `2b7de02b` (the Export dialog).

**Counts at `2b7de02b`:** npm test 1216 pass; FFT check 609 PASS, 0 FAIL, 1 XFAIL (E2); ui whole 666 PASS 0 FAIL;
B-JS 250.4 of 251.475 kB; B-EXPORT median 88 ms; plotter check 257 PASS. Timing flakes under load as before
(sliced.test.ts, the plotter worker, FIG-T, B-SETTING, compare's wait row, a11y's thumbnail); check the load and rerun.

**Next:** **E1d-2** (the caption switch, parity note, phone sheet, NB, onehome, a11y `export-dialog` state, keys row;
notes-E1d-1.md "For E1d-2"; also drop the unused `fft.plot.export*` words), **E1e** (P4: Results and Compare exports
into the dialog, Copy settings link and Save setup beside Setup), **E2** (Results exports and the measurement report;
split it before it starts), then **Checkpoint 3** (the benchmark; the owner uses it). fft's next free id **BL336**.

**The owner's word on the merge (2026-12-10):** `-49` may merge as `-28` recommended: **after E1d-2, E1e, E2 and
Checkpoint 3** (the tool complete through export and the report, and tried by the owner), merge `main` into `fft` and
fix the known seams (ColorSwatchPicker → components/UI/ in NoteStyle.tsx:13; check-tokens.mjs's filter
`Plotter|Inl|Fft`; docs/BACKLOG.md keeps the higher next-free number; INL's W7 CSS in Plotter.module.css and
PlotterSelect.module.css now reads fft's `--pl-line-control`), run `npm run verify`, the whole FFT `npm run ui`, the
plotter's and INL's checks, and areas setup, a11y and contrast for W7; then `fft` into `main`. Tell `-9b` before the
merge (it pushes `main` first). N1–N10, R1 and the studio-layout adoption (D57–D64) may follow on `main`.

**Briefs that worked:** as at the ninth handover, plus: the coordinator reruns the areas a step touched (X2d-2's
phone failure was 3 of 4 runs while the agent's one whole run passed); a brief that names exact plotter lines lets the
INL session agree before the step starts, and a "stop and report" rule for any other plotter file worked (E1b).
Cost: X2d-2 288k, E1 research 217k, E1a 242k, E1b 240k, E1c 267k, E1c-2 257k, E1d-1 321k.

**INL & DNL (`-9b`):** phases 7 and 8 done and in `main`; every seam fft asked for was agreed (coordinator.md's
agreements list); `-9b` asks fft before any change to a shared plotter file or styles/PlotterClock.module.css, and
fft asks `-9b` before BL333 or BL334 (the plotter's scene).

**Owner defaults taken since the ninth handover:** the Default setup's PNG follows the plotter's preset size; callouts
without room at IEEE one column are hidden with their pins kept and said in the preview; with the caption the
spectrum's Y label leaves out its parenthetical.

## Since the tenth handover (coordinator `yotasage-github-io-49`)

- 2026-12-10: took over at `cef38ee6`; watchdog `13,43 * * * *` set; the owner's `next dev` on 3032 up (not `-49`'s
  task). **Coordinator's decision for E1d-2:** the caption switch is on by default at every preset (D24) and remembered
  in the FFT's own storage (never in `ys.plotter.exportSetup.v1`, E1b's condition); when the caption is cut at a narrow
  preset (IEEE one column: 6 lines, "…") the dialog says so beside the switch and Copy carries the whole text.
- 2026-12-10: **E1d-2** done (`d703d94a`, [notes-E1d-2.md](notes-E1d-2.md)): the caption switch (`ys.fft.exportCaption.v1`,
  components/Fft/export/ExportCaption.tsx, captionSetting.ts) with Copy for `\caption{…}` and the cut note, the parity
  note from the plotter's matrix, the phone's bottom sheet (EN and NB at 390 px), the unused `fft.plot.export*` words
  removed, "Preparing the figure" past 150 ms (a 2^20-point figure builds in ~1 ms, so none shows). Agent: ui whole
  676 PASS 0 FAIL, B-JS 250.4 kB, verify passed. **Coordinator at 2 % CPU:** npm test 1216 pass, check 609 PASS 0 FAIL 1
  XFAIL, areas export, onehome, a11y, phone, keys 134 PASS 0 FAIL. ~325k tokens (over target). **BL336, the
  coordinator's decision** (replaces "on at every preset"): with no choice stored, the caption is on where it fits
  whole and off at a preset that would cut it (a note says why; Copy has the text); a press of the switch is stored and
  wins at every preset. Done in E1e. Next **E1e**.
- 2026-12-10: **E1e** done (`3a3a867d`, [notes-E1e.md](notes-E1e.md)): the dialog's Data group (components/Fft/export/
  ExportData.tsx, exportRequest.ts; today's results and Compare writers, Compare formats `aria-disabled` with their
  reason under two datasets), one "Export…" link in the Results card and the Compare dock, Copy settings link, Save
  setup and the saved setups in the Setup panel's head, BL336 done (caption off by default where it would be cut, a press
  wins), the dialog in `layout`'s and `a11y`'s matrices; P4 fixed; **E1 done**. BL337 (FftTool's unused props; FftTool.tsx
  was outside the brief). Agent: ui whole 690 PASS 1 FAIL (the walk and plain `disabled`, fixed; a11y + export 89 PASS),
  B-JS 250.5 kB, verify passed. **Coordinator at 9 % CPU:** npm test 1216 pass, check 609 PASS 0 FAIL 1 XFAIL, areas
  export, numbers (two tones), compare, link, onehome, a11y, phone, layout 214 PASS 0 FAIL. ~319k tokens. docs/BACKLOG.md's
  fft next id set to **BL338**. Brief lesson: name harness **areas** by `ui.mjs`'s list (`twotone` is a file run by area
  `numbers`).
- 2026-12-10: INL (relayed by `-28`): `-9b` commits a change to the shared lib/plotter/ticks.ts on `main` (an `exp10`
  table of exact literals for 14 `Math.pow(10, …)`, for Node 22 in CI; bit-identical on Node 26). fft never changed
  ticks.ts: it merges cleanly; rerun the FFT's figure checks after merging `main`. `-9b` sends FFT agreements to `-49`.
- 2026-12-10: **E2 research** `4839bc4c` ([notes-E2-research.md](notes-E2-research.md)): E2 split into E2a (model and
  text writers, engine), E2b (report PDF and HTML, engine), E2c-1 (Data group on the new writers, page), E2c-2 (the
  report in the dialog, page); its §7's 14 defaults taken, none for the owner. ~170k tokens.
- 2026-12-10: **E2a** done (`72d277f8`, [notes-E2a.md](notes-E2a.md)): lib/fft/export/reportModel.ts and resultsText.ts
  (CSV long form and JSON schema 2 with shown and raw values, LaTeX, Markdown, Compare CSV and LaTeX), `texRich` and
  `mdText`, check group `report` (A-EXPORT on 33 fixtures × EN and NB plus a hostile name, read back by format; 34 LaTeX
  documents compile). **Coordinator at 15 % CPU:** npm test 1229 pass, check 713 PASS 0 FAIL **0 XFAIL**. ~256k tokens.
  Next **E2b**.
- 2026-12-10: **E2b** done (`b0454198`, [notes-E2b.md](notes-E2b.md)): lib/fft/export/reportLayout.ts, reportPdf.ts
  (A4/Letter, the plotter's display-list PDF with the figure's page placed, STIX Two), reportHtml.ts (CSP meta, no
  script, inline SVG), words fftReport*.ts; A-EXPORT reads the PDF and HTML on 66 rows; one page at A4 and Letter; the
  2^20-point report 13 ms warm (250 ms cold). The figures of merit are one four-column table. BL338 (conventions in
  words in the report), BL339 (the HTML's print on one page: **taken into E2c-2**). **Coordinator at 12 % CPU:** npm
  test 1235 pass, check 788 PASS 0 FAIL 0 XFAIL. ~287k tokens. docs/BACKLOG.md's fft next id **BL340**. Next **E2c-1**.
- 2026-12-10: **E2c-1** done (`7da243be`, [notes-E2c-1.md](notes-E2c-1.md)): the Data group on resultsText.ts, the dock's
  tables and checks on the shared row formatters (Compare in the page's language), results.ts and the old escapers
  gone, area `report` founded (ui-export.mjs 40.9 → 31.4 kB); a real fix: the dialog registers the Compare and check
  words. Agent: ui whole 696 PASS 0 FAIL, B-JS 250.9 kB, verify passed; twoToneWords.test.ts moved off results.ts
  (outside the brief, needed). BL340 (M-FUND's coherence badge in the model). ~324k tokens. **Coordinator at 6–11 % CPU:**
  npm test 1235, check 788 PASS 0 FAIL 0 XFAIL, areas report, export, numbers, compare, dock 73 PASS **1 FAIL** (compare's
  wait row, 3 of 3 runs on a quiet machine). A fix agent (`6f95d9dc`, ~113k tokens) found the harness's assumption (the
  worker's kept stages answer the two Compare analyses in 70 and 150 ms, at or under the 150 ms threshold) and a page
  bug (FftWait's `useWaitNow` ticked every 250 ms, so a 150–250 ms wait showed nothing; now it also ticks at 150 ms);
  the row runs at 20× CPU with each analysis timed. Coordinator: areas compare, waits, export 39 PASS 0 FAIL.
  docs/BACKLOG.md's fft next id **BL341**. Lesson: a timing row that fails on a *quiet* machine is not the load flake.
  Next **E2c-2** (with BL339).
- 2026-12-10: **E2c-2** done (`379feffa`, [notes-E2c-2.md](notes-E2c-2.md)): the report (PDF and HTML) first in the
  Data group, ExportReport.tsx (A4/Letter in `ys.fft.reportPaper.v1`, the PDF's layout drawn as its preview, the HTML in
  a sandboxed iframe), its own chunk, the waits from the click; BL339 done (the HTML prints on one page: rows past the
  PDF's cut hidden in print, the figure shrunk); the dialog's wait clock on `useWaitNow` (the same 150–250 ms gap as
  6f95d9dc); B-EXPORT-REPORT PDF 121 ms, HTML 24 ms. Agent: ui whole 708 PASS 3 FAIL (its own area `report` code; that
  area alone 27 PASS after the fix), B-JS 250.9 kB, verify passed. ~397k tokens (over target). **Coordinator at 8 % CPU:**
  npm test 1236 pass, check 788 PASS 0 FAIL 0 XFAIL, areas report, export, phone, onehome, layout, a11y 192 PASS 0 FAIL.
  **E2 done.** Next **Checkpoint 3**.
- 2026-12-10: **Checkpoint 3** reached (`de3f27ee`, [notes-CP3.md](notes-CP3.md)): T1 14 actions 0.62 s (IEEE preset
  picked: +2; only f₀ and H2 labelled at 3.5 in, BL341), T2 7 actions 2.19 s (band f2 0.73 s, was 0.08: BL342; now
  behind Python's 1.61 s), T3 8 / 2.01 s, T4 13 / 0.75 s; budgets PASS 13, OVER 2 (B-SETTING 252–305 ms, BL346; B-MEM
  +116 MB, BL343); ui whole 716 PASS 1 FAIL (link X2c-2 (d), intermittent on a quiet machine, BL345); check 788 PASS;
  npm test 1238; verify passed; plotter check 303 PASS. BL344 (perf's stale XFAIL marks). ~189k tokens. The FFT page
  has no status note yet (R1). docs/BACKLOG.md's fft next id **BL347**. **Coordinator's plan:** the owner tries the
  tool now; meanwhile fix steps before the merge: **F1** BL342 + BL346 (Auto's probe and the band, the worker's
  share), **F2** BL343 (memory), **F3** BL345 + BL344 + modules-harness.md's stale T1 row (harness), **F4** BL341 (short
  labels at narrow presets; T1's check). Then the merge as the owner said.
- 2026-12-10: **F1** done (`e37b8f46`, [notes-F1.md](notes-F1.md)): stopped first with the causes (no regression in the
  worker): BL342 was Auto's window sized for a noise peak when the band leaves the tone out (CP2's 0.08 s was an
  accident of BL321/BL325); **coordinator's decision D47** (refines D8): with no tone standing out in the band, Auto sizes
  the window from the record's strongest tone, cached (lib/fft/metrics/spectrumStage.ts). BL346: lib/dsp/metrics.ts's
  leakage sum in 4 096-bin chunks, same terms in the same order, no signature or number changed. T2 f2 0.11 s (was
  0.73), T2 page 1.55 s (numpy 1.60). var-step's example with its band picks β 16.02 (was 1.58); no check value
  changed. Agent: ui whole 711 PASS 2 FAIL (report's clicks; alone 27 PASS). ~263k tokens. **Coordinator at 2 % CPU:**
  npm test 1239, check 788 PASS 0 FAIL 0 XFAIL, areas report, band, auto 74 PASS 0 FAIL, **B-SETTING median 186 ms**
  (p95 229). docs/fft/modules.md at 40 951 B: split before it next grows. Next **F2** (BL343).
- 2026-12-10: **F2** done (`b77c38e5`, [notes-F2.md](notes-F2.md)): stopped first with the account (the record 80 MB;
  lib/dsp's window responses 9.8 MB and the off-grid response's 307 200-point plan 4.6 MB outside the stage cache's
  budget; the baseline was already analysed); the coordinator allowed lib/dsp/metrics.ts and fft.ts (no signature or
  number change, F1's speed kept). `fftPlanOnce(n)`, responses kept up to `RESPONSE_KEEP_BYTES` 4 MiB. B-MEM +101 MB
  (5 of 5), B-SETTING 213 ms, T2 f2 0.13 s, B-OPEN-WAV 1.18 s. Resumed once by the watchdog (API error). Agent: ui whole
  716 PASS 1 FAIL (auto's palette row; alone 4 of 4). ~251k tokens. Its verify stopped at check:repo on this file
  (41.6 kB): split into [coordinator-history-2.md](coordinator-history-2.md).
- 2026-12-10: **F3** done (`a7421787`, [notes-F3.md](notes-F3.md)): BL345 was a page bug: LinkCard's effect re-ran on
  the `recent` prop while the page's first state settled and cleared its match each time (hit none → 0 → 1 → 0 → 1);
  now it reads again only for a new link or `useShownAgain` (visibilitychange, focus; also the recent list). Area `link`
  waits for CSS animations before axe. BL344: B-LONG-PDF's stale XFAIL gone, B-TYPE measured (0 analyses, max task
  1.4 ms). Agent: ui whole 719 PASS 0 FAIL, verify passed. ~191k tokens. **Coordinator at 3 % CPU:** npm test 1242,
  check 788 PASS 0 FAIL, areas start, link, files 82 PASS 0 FAIL, link twice more 25 PASS 0 FAIL. Next **F4** (BL341).
- 2026-12-10: **F4** done (`87b7bf8f`, [notes-F4.md](notes-F4.md)): a callout with no room falls back to its name
  ("H3"), placed by the same rule, as the plotter's text box with no fill or border (no plotter change); also on the
  live plot. T1's IEEE PDF names f₀ and H2 with numbers, H3–H7 by name: check_pdf.py ok in 3 of 3; T1 14 actions
  0.54 s. Goldens and Default hashes unchanged. New XFAIL row BL347 (with the caption on at 3.5 in, H5 has no room even
  as a name; the caption is off by default there). Outside the brief, needed: figure.ts, noteMarks.ts, parity.test.ts.
  Agent: ui whole 720 PASS 0 FAIL, B-EXPORT 82 ms, verify passed (second run; sliced.test.ts timing once). ~276k
  tokens. **Coordinator at 1 % CPU:** npm test 1245, check 792 PASS 0 FAIL 1 XFAIL (BL347), areas export, labels,
  markers 57 PASS 0 FAIL. docs/BACKLOG.md's fft next id **BL348**. **F1–F4 done.** Next: the merge into `main`, waiting
  for the owner's trial of the tool (Checkpoint 3), as the owner's word says.
- 2026-12-11: INL (`-9b`, FYI): the INL & DNL analyser has an **Export tab** in place of its figure dialog (owner's
  R28) on `inl-dnl-3` (worktree E:\repos\yotasage-inl), not merged or pushed, no plotter file changed; its shell in
  lib/inl/exportTab/ is framework-free and imports only plotter presets (D95, docs/inl-dnl/notes-E0.md §11), so it could
  later serve the plotter and the FFT (BL487, only with fft's agreement). The FFT keeps its Export dialog (E1d–E2c);
  the two converge only when the owner decides. At the merge: `inl-dnl-3` is not in `main` yet, so no new seam.
- 2026-12-11: **The merge** (owner's word: "a good point to merge to main"; `-9b` agreed and holds `main`): `main`
  (`bac1b60d`, = origin/main) merged into `fft` as `bc74b1df`. Conflicts: translations.ts (union), check-tokens
  (fft's `Plotter|Inl|Fft`), CLAUDE.md (the FFT bullet as merged), BACKLOG.md (next free BL475, fft BL348, serial BL618),
  agent-workflow.md (both exceptions), backlog done/plotter, plotter modules-page-dialogs; NoteStyle.tsx onto
  components/UI/ColorSwatchPicker. Checks: verify (after `npm run generate:meta`), Node 22 unit tests 1838, FFT check
  792 PASS 1 XFAIL, plotter check 303 PASS, FFT ui whole 720 PASS 0 FAIL. The INL check's 30 FAILs were on `main` too:
  the owner's new A1.CSV/B1.CSV (2026-12-11) joined A0/B0; `-9b` fixed it on `inl-dnl-3` (`2142fb41`).
- 2026-12-11: **R1a** done (`2457767c`, [notes-R1a.md](notes-R1a.md), owner's yes): the status note ("New." and one line,
  "What is checked" as a lazy popover) in the title bar's row from 1360 px, its own row below; CursorReadout off the
  first load for room (B-JS 248.8 kB). Coordinator's decisions: no D39 or B-JS change (the note in the title bar, the
  popover lazy). Agent: areas 413 PASS, ui whole 734 PASS 1 FAIL (a11y's thumbnail under four lanes; alone 74 PASS),
  verify passed. ~285k tokens. **Coordinator at 4 % CPU:** areas statusnote, a11y, cursors, hover 106 PASS 0 FAIL.
  Next: `main` fast-forwarded to `fft`; `-9b` merges it into `inl-dnl-3`, runs the FFT must-runs, and pushes after both
  coordinators' OK. R1's howto.md and Open Graph image stay open.
- 2026-12-11: **Pushed.** `-9b` merged `main` (72a4406f) into `inl-dnl-3` as `3746d4c9` (only BACKLOG.md conflicted:
  next free BL500, fft's BL348 kept) and ran the FFT must-runs: FFT check 792 PASS 1 XFAIL, areas export and report 42
  PASS twice, setup, dock, a11y, layout, statusnote 157 PASS 1 FAIL (a11y's thumbnail under load; alone 74 PASS), plus
  verify on Node 26, Node 22 unit tests 1949, plotter check 257 PASS, INL check and ui 1696 PASS. The coordinator checked
  that the merge changed no FFT, plotter, dsp, waveforms or token file. My OK to push was refused by the permission system
  (a peer's push is the owner's call); **the owner gave `-9b` the OK**, and `-9b` pushed **origin/main = `b192b164`**
  (also `ddf700bb`, another session's lab-bench docs). `fft` fast-forwarded to `b192b164`. **The FFT plan's phases 0–5,
  Checkpoint 3, F1–F4 and R1a are on main and live.** Next on `main`: R1's howto.md and Open Graph image, N1–N10, the
  studio layout (D57–D64); BL336-era backlog in docs/backlog/fft.md (next BL348).
