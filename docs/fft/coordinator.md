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

The states at the first to seventh handovers are in [coordinator-history.md](coordinator-history.md).

## Since the seventh handover (coordinator `yotasage-github-io-28`)

- 2026-12-10: the owner's `next dev` on 3032 started again; watchdog `13,43 * * * *`. X1's research `cfa2db35`
  ([notes-X1-research.md](notes-X1-research.md)) splits X1 into **X1a** (recent-files store with the file kept as a
  Blob in IndexedDB v2, thumbnails, raw-sample options; engine), **X1b-1** (the start screen and recent files on the
  page, the example generators off the first load, the harness's `openArea` start option), **X1b-2** (drop anywhere,
  paste, Ctrl+O and Ctrl+V), **X1c** (error cards, raw samples, pick the missing file) and **X1d** (B-OPEN-WAV, the
  Auto probe on fewer Welch segments, measured after X1b-1). Its three owner questions are taken with their defaults
  (memory rule: decide, record, continue; the owner may still change them): a first visit shows the start screen with
  the 12-bit example's card first; recent files keep the file's bytes in this browser (12 files, 256 MiB, Remove and
  Clear all); the probe on fewer segments if the accuracy table stays green (a D-number in X1d).
- 2026-12-10, INL (`-9b`): the owner took all five of W0 §7's defaults, so D57–D64 are Chosen. The owner wants INL's toolbar
  **equal to the plotter's** (groups, order, icons, sizes, spacing, separators, pressed and disabled looks,
  tooltips), built from PlotStageToolbar's `Btn` and group wrapper, PlotterIcons and PlotterToolbar.module.css as they
  are; the FFT's adoption step does the same for its plot tools. Second seam agreed: INL's W1 changes `.on` and
  `.moreBtn.on` in styles/PlotterToolbar.module.css to the accent as ink and border on the same tint (was
  `--pl-accent-ink` on `--pl-accent-soft`, 1.2–1.3:1, the fault fft fixed in its own styles in U6b-2a); INL's BL450
  closes with it. fft imports ToolbarMenu, so its menus take the new look at the merge: rerun `contrast` then.
- 2026-12-10: **X1a** done (`8b58597c`, [notes-X1a.md](notes-X1a.md)): npm test 1154 pass, check 487 PASS 1 XFAIL,
  B-JS 251.0 kB. X1b-1 must stop calling `rememberDataset` (it writes a v1 list over v2), remember every file with
  `rememberFile`, set thumbs after the first result, re-read from `files` on restore, then delete storage.ts's v1
  recent code for B-JS room.
- 2026-12-10: the owner's rule "The studio tools look and work as one" added to fft's CLAUDE.md on the owner's word
  (`5347e618`, the same line as on `inl-dnl-2`). INL's W1 `b0b81ce3`: the plotter's `.on`/`.moreBtn.on` now 3.35 /
  10.06 / 12.93:1 (Light / Dark / HC), BL450 done. INL's W3b (BL462) fixes the plotter's undo of "Remove file" in
  `usePlotterData.ts`; **lib/plotter/history.ts may only gain additions** (the FFT's undo is built on its
  createUndoStack, pushEdit, undo/redoEdit, undo/redoLabel, sameData, the gesture functions and the types HistoryLabel,
  UndoEntry, UndoStack); no change to their signatures or the stack's behaviour without fft's word (agreed by `-9b`).
- 2026-12-10: **X1b-1a** done (`848f4ffa`, [notes-X1b-1a.md](notes-X1b-1a.md)): the start screen on a first visit,
  the example generators off the first load; npm test 1154 pass, check 487 PASS 1 XFAIL, ui whole 531 PASS 0 FAIL,
  B-JS 249.8 kB, B-START 669 ms. The agent reached ~320k tokens (one whole ui run, but many area runs). Opening on an
  empty page makes no undo entry.
- 2026-12-10: **X1b-1b** done (`bd5f4b17`, [notes-X1b-1b.md](notes-X1b-1b.md)): recent files on the start screen,
  every file kept as a Blob, thumbs, big files re-read on restore, v1 recent code gone; npm test 1154 pass, check 487
  PASS 1 XFAIL, ui whole 542 PASS 1 FAIL (axe's label mismatch on a recent item, fixed; start + a11y 87 PASS), B-JS
  250.0 kB, B-START 457 ms. `npm run verify` never passed as one run: its `npm test` stage failed on timing tests
  outside the step (the plotter's `sliced.test.ts`, `lib/waveforms` `handoffProgress.test.ts`) with the CPU at
  88–100 % from other sessions; check:repo and build:export passed alone. The coordinator's check after it, at 100 %
  CPU, failed FIG-T once (38.9 ms against 30; the whole check 26 s instead of 10): load, rerun quiet. The agent stopped
  at 220k tokens with the work uncommitted and was resumed; it ended at ~257k.
- 2026-12-10: **X1b-2** done (`cac98bed`, [notes-X1b-2.md](notes-X1b-2.md)): drop anywhere, paste, Ctrl+O, Paste data
  reads the clipboard first; npm test 1154 pass, check 487 PASS 1 XFAIL, ui whole 558 PASS 0 FAIL, verify passed,
  B-JS 250.7 kB (0.8 kB room left), B-START 581 ms; ~174k tokens. INL's W3b (`028512f8`) left lib/plotter/history.ts
  unchanged; fft also imports `type DragSink` from components/Plotter/usePlotterSession.ts (NotesLayer.tsx), which
  `-9b` keeps stable. X1c may narrow components/Plotter/RawSamplesForm.tsx's props (type only; unchanged on
  `inl-dnl-2`, which does not use it).
- 2026-12-10: **X1c** done (`7d5ef495`, [notes-X1c.md](notes-X1c.md)): one read-error card in the stage for every way
  of opening, Read as raw samples (RawSamplesForm.tsx's props narrowed, type only), Choose <file>… for a pair; npm
  test 1155 pass, check 487 PASS 1 XFAIL, plotter check 257 PASS, ui whole 573 PASS 0 FAIL, B-JS 250.7 kB, B-START
  624 ms; ~220k tokens. Left: the card under the phone's open Data sheet, untested. INL's W4a (`828396bc`): the
  seam is in (`Section` id `string`, optional `title`, `testId` prefix; `InspectorFrame` in
  components/Plotter/inspector/Frame.tsx, props in docs/inl-dnl/notes-W4a.md on `inl-dnl-2`); the plotter's
  Inspector DOM unchanged (seam-dom.mjs). X1d (B-OPEN-WAV, D46) started.
- 2026-12-10: **X1d** done (`62fca410`, [notes-X1d.md](notes-X1d.md), D46: the Auto window's probe on 8 evenly spaced
  Welch segments, the full pass again for an unconverged fit or a possibly coherent tone): B-OPEN-WAV median 1.77 s →
  1.14 s (quiet; analysis ~0.85 s); every A-row PASS; β differs in 8 of 16 A-table Welch records (≤ 0.33, readings equal
  to 0.001 dB); in a 1,500-record stress run 3 readings moved past a tolerance (SINAD 0.22/0.25 dB on 512–600-sample
  segments, one weak tone's f₀ 0.25 bin): told to the owner. npm test 1158 pass, check 487 PASS 1 XFAIL, verify passed;
  B-SETTING OVER at 250 ms once and 224 ms on a 7-run rerun (its DFT path untouched; it swings 140–320 ms).
  **X1 is done.** Next: X2 (research first).
- 2026-12-10: **X2a** done (`75618ef4`, [notes-X2a.md](notes-X2a.md)): lib/fft/keys.ts (one table; guard; ~1.0 kB gzip,
  not yet on the first load), autoChoices.ts, the sample fingerprint, link v3 (`bytes`, `fp`, `fix`, `owned`, `strip`,
  `linkMatches`), the `auto` action; npm test 1182 pass, check 488 PASS 1 XFAIL (new SEC row), verify passed, B-JS
  250.8 kB; ~300k tokens. Exceptions to the plotter's keys: 1–5 views and 6 meter, T, C, M (Shift+M in both), ←/→ move
  the active cursor on the focused plot. **FIG-T** ("ideal1M first of unit", max of 5 units ≤ 30 ms) failed twice at
  32–39 ms, once at 3 % CPU, and passed twice at 22–23 ms (median 16–19 ms): one slow unit of five decides it; a
  flaky row, not X2a's (it builds figures, which X2a does not touch).

## State at the eighth handover (2026-12-10, from `yotasage-github-io-28` back to `yotasage-github-io-49`, after `75618ef4`)

On the owner's word (hand over at 250k context). No step agent is running; ports 3029–3031 are free. The owner's
`next dev` on 3032 is a background task of `-28`: it stays up while `-28` is open; if 3032 is down, start it again from
the worktree (`npx next dev -H 0.0.0.0 -p 3032`) and restore AGENTS.md and next-env.d.ts. `-28`'s watchdog is deleted:
set your own (`13,43 * * * *`).

**Done since the seventh handover** (one commit per step, each verified by `-28`): X1 research `cfa2db35`, **X1a**
`8b58597c`, **X1b-1a** `848f4ffa`, **X1b-1b** `bd5f4b17`, **X1b-2** `cac98bed`, **X1c** `7d5ef495`, **X1d** `62fca410`
(D46): **X1 done**. X2 research `bc66d832` ([notes-X2-research.md](notes-X2-research.md)), **X2a** `75618ef4`. The
owner's rule "The studio tools look and work as one" is in fft's CLAUDE.md (`5347e618`). The lines above, from "Since
the seventh handover", have each step's counts and lessons.

**Counts at `75618ef4`:** npm test 1182 pass; FFT check 488 PASS, 0 FAIL, 1 XFAIL (FIG-T flaky, above); ui whole last
run at X1c: 573 PASS, 0 FAIL; B-JS 250.8 of 251.5 kB; B-START ~0.5–0.6 s; B-OPEN-WAV 1.14 s quiet. Timing flakes under
other sessions' load: the plotter's `sliced.test.ts`, lib/waveforms `handoffProgress.test.ts`, FIG-T, B-SETTING
(swings 140–320 ms around its 250 ms budget).

**Next:** X2b-1 (the key router: one window listener calling `routeKey`, the seven handlers deleted to pay for
keys.ts, Fit Y, +/−, the digits, 6, Mod+E, tooltips from `keyHint`; new area `keys`; notes-X2a.md says what it
needs), X2b-2 (the shortcut sheet and palette commands, lazy), X2c (the link waits for its file; done-when "same file →
same numbers"; `linkDoc` in session.ts still overrides `owned` until then), X2d (automatic choices as chips); then E1,
E2, Checkpoint 3, N1–N10, R1, and the FFT's adoption of the studio layout after `inl-dnl-2` is merged. fft's next free
backlog id **BL333**. B-JS has 0.7 kB of room: X2b-1 must delete the old handlers.

**Owner defaults taken (2026-12-10), told to the owner, who may change them:** X1: the start screen on a first visit,
recent files keep the file's bytes (12 files, 256 MiB), the Auto probe on 8 segments (D46: in a 1,500-record stress run
3 readings moved past a tolerance, told to the owner). X2 (research §8): digits pick the views (unlike the plotter,
where digits are a second key for its tools; flagged to the owner under the studio rule), T/C/M kept with Shift+M as a
shared alias, Ctrl+E for export, the link carries size, read options and a fingerprint, chips plus Auto marks
remembered for the session.

**Cost:** page steps still reached 220–320k tokens (X1b-1a 320k, X1b-1b 257k after a resume, X1c 220k, X2a 300k);
engine and small page steps 170–215k. Briefs that capped area runs (at most three before the whole run) helped
X1b-2 (174k).

**INL & DNL (`-9b`):** phase 8 running on `inl-dnl-2`: W1 toolbar equal to the plotter's (`b0b81ce3`, the plotter's
`.on` fixed), W3b BL462 (`028512f8`, history.ts unchanged), W4a the inspector seam (`828396bc`, `InspectorFrame`);
W4b next. Agreed: lib/plotter/history.ts only gains additions; `DragSink` stays stable; RawSamplesForm.tsx's props
narrowed on fft (type only).

## Since the eighth handover (coordinator `yotasage-github-io-49`)

- 2026-12-10: coordinator.md split (`287aba1e`; handovers one to seven in [coordinator-history.md](coordinator-history.md)).
  Watchdog `13,43 * * * *` set; the owner's `next dev` on 3032 is still `-28`'s background task. X2b-1 split before it
  starts (lesson 6, page steps at 220–320k): **X2b-1a** moves the existing keys onto the router and deletes the old
  listeners (pays for keys.ts in B-JS), **X2b-1b** adds the new keys (Y, ±, 1–6, Mod+E, Backspace) and the tooltips.
- 2026-12-10: INL (relayed by `-28`): its coordination is back with **`yotasage-github-io-77`** (`inl-dnl-2` at
  `4d0fb50d`). W4b-1 `2ef212e0`, W4b-2 `2c117f6f` and W4c `5d0780c4` changed no plotter file; history.ts and
  `type DragSink` untouched. Next W4d (BL468: PlSelect imported unchanged, the toolBtn look mirrored in INL's own CSS;
  `-77` asks fft first if a plotter file must change), then W5a, W5b, W6. INL's next free id BL469.
- 2026-12-10: **X2b-1a** done (`cd9bc9b5`, [notes-X2b-1a.md](notes-X2b-1a.md)): components/Fft/useFftKeys.ts, one window
  listener; the old listeners gone; Delete one action in PlotStage (note → marker → cursor); keys.ts gained
  `[data-own-keys]` (the FFT's toolbar menus are not `role=menu`) and Alt+C, Shift+Alt+C, Alt+M as rows. npm test 1182
  pass, check 488 PASS 1 XFAIL (coordinator rerun), ui whole 583 PASS 0 FAIL (area `keys` 10), verify passed, **B-JS
  251.464 of 251.475 kB (11 bytes left)**; ~329k tokens (four area runs, B-JS trimming). X2b-1b must make room first.
- 2026-12-10: **X2b-1b** done (`347046ad`, [notes-X2b-1b.md](notes-X2b-1b.md)): room first (lib/fft/data/open.ts off the
  first load by `await import`, idle or on the first open; `OPEN_ACCEPT` in data/accept.ts; −6.1 kB), then Y, + and −,
  1–5, 6 (registered in FftTool, works before the strip's chunk), Mod+E (ToolbarMenu `keyId`), tooltips and
  `aria-keyshortcuts` from the table (`keyAttrs`, `useMac`; Undo/Redo keep their step tooltips, keys in the attribute
  only). npm test 1182, check 488 PASS 1 XFAIL, ui whole 584 PASS 0 FAIL, verify passed; coordinator's perf (3 runs):
  **B-JS 246.5 kB**, B-OPEN-WAV 1.13 s, B-START 401 ms, all PASS. ~315k tokens (three area runs).
- 2026-12-10: **X2b-2** done (`154fe4c1`, [notes-X2b-2.md](notes-X2b-2.md)): the lazy KeySheet (`?` registered in
  FftShell, 44 rows, 8 groups, EN/NB) and its toolbar button (Undo, Redo and it in one `.endGroup` 1 px apart, as the
  plotter's, so the Spectrum toolbar keeps one row at 1280; also in the phone's More), the palette's group from the lazy
  fftCommands.ts through `runKey` and an `FftCommandPage` context (never import components/Fft there: it split the first
  load). npm test 1182, check 488 PASS 1 XFAIL (coordinator rerun), ui whole 592 PASS 0 FAIL, verify passed, B-JS
  247.6 kB; ~275k tokens. **X2b done.** Next X2c.
- 2026-12-10: **X2c-1** done (`8f0c57e5`, [notes-X2c-1.md](notes-X2c-1.md)): the pending link (its `#s=` text under its
  own key `ys.fft.link.v1`, decoded again on read), applied with the matching file's open as one entry, 'name' noted
  with "anyway", `data.src` (pasted/received) added to link v3, `chosenKeys` in lib/fft/state/linkPending.ts.
  **Done-when "same file → same numbers": (a) and (b) PASS** (Results, strip and Cursors text equal). npm test 1190 (8
  new), check 488 PASS 1 XFAIL, ui whole 603 PASS 1 FAIL (a11y start-recent waited > 10 s for a stored thumbnail under
  load; the agent's a11y rerun 68 PASS; the coordinator's a11y + link rerun 80 PASS 0 FAIL), verify passed on its second
  run (a timing test under load), B-JS 249.2 kB; ~224k tokens.
- 2026-12-10: **X2c-2** done (`b304e760`, [notes-X2c-2.md](notes-X2c-2.md)): components/Fft/start/LinkCard.tsx in the
  start chunk (Open…, Open from recent files on a name and size match, × through `forgetLink()`), axe scans in area
  `link` (`axeScan` exported from ui-a11y.mjs). npm test 1190, check 488 PASS 1 XFAIL, ui whole 612 PASS 0 FAIL, B-JS
  249.2 kB; ~150k tokens (the brief's two area runs and a smaller scope kept it under target). The agent's `npm run
  verify` failed three times on the plotter worker's timing tests under load; the coordinator's verify at 4 % CPU
  passed. **X2c done.** Next X2d. Left for X2d: `shots-states` has no state with the card yet; with a waiting link both
  the card and the stage's note show, and only the note has "anyway".
- 2026-12-10: **X2d-1** done (`9f92aaea`, [notes-X2d-1.md](notes-X2d-1.md)): lazy AutoChips at the plot's lower right
  (styles/PlotterClock.module.css imported unchanged; styles/FftAuto.module.css for the row and the position through
  custom properties, P50), the menu (reason, Keep, Back to Auto while it changes something, Show in Setup; arrow keys
  added), the palette's Keep/Back rows, lib/fft/autoText.ts (formatting, `backChoices`, `SETUP_HOME`); hidden on the
  phone by CSS for now (ui-phone.mjs leaves `fft-auto-chip-*`/`fft-auto-more` out until X2d-2). `tone-coh-ideal.wav`
  shows rectangular only under DFT (its Welch segments are not coherent: Kaiser β 22). npm test 1192, check 488 PASS 1
  XFAIL, ui whole 631 PASS 1 FAIL (`compare` "analyses show their wait", a timing row; the agent's and the
  coordinator's reruns of compare + auto 37 PASS 0 FAIL), verify's sliced.test.ts under 82 % CPU (coordinator's npm
  test at 4 % passed), B-JS 250.4 kB; ~246k tokens.

## State at the ninth handover (2026-12-10, from `yotasage-github-io-49` to `yotasage-github-io-28`, after `9f92aaea`)

On the owner's word ("hand over to -28 when it makes sense"). No step agent is running; ports 3029–3031 are free; the
owner's `next dev` on 3032 is up (not a task of `-49`'s; if it is down, start it from the worktree with `npx next dev
-H 0.0.0.0 -p 3032` and restore AGENTS.md and next-env.d.ts). `-49`'s watchdog is deleted: set your own (`13,43 * * * *`).

**Done since the eighth handover** (one commit per step, each verified by `-49`; the lines above have each step's
counts): coordinator.md split `287aba1e`; **X2b-1a** `cd9bc9b5` (the key router), **X2b-1b** `347046ad` (Y, ±, 1–6,
Mod+E, key hints; lib/fft/data/open.ts off the first load), **X2b-2** `154fe4c1` (the shortcut sheet and the palette),
**X2c-1** `8f0c57e5` (the pending link; done-when "same file → same numbers" PASS), **X2c-2** `b304e760` (the link's
start card), **X2d-1** `9f92aaea` (automatic choices as chips). X2b-1, X2c and X2d were each split before they started
(status.md).

**Counts at `9f92aaea`:** npm test 1192 pass; FFT check 488 PASS, 0 FAIL, 1 XFAIL; ui whole 631 PASS + 1 timing FAIL
(rerun green); B-JS 250.4 of 251.475 kB (1.1 kB room); B-OPEN-WAV 1.13 s and B-START 401 ms at X2b-1b. Timing flakes
under other sessions' load: the plotter's `sliced.test.ts` and worker timing tests in `npm run verify`, FIG-T,
B-SETTING, a11y's start-recent thumbnail wait, compare's "analyses show their wait". Check the CPU load and rerun
alone before treating one as a regression.

**Next:** **X2d-2** (the Setup "Auto" marks in WindowSection, EstimatorSection and RecordSection with autoChoices kept
off the first load, the fs/N "Use own" chips kept; the phone's one "Auto · n" chip and ui-phone's exclusion removed;
`onehome` inventory rows for the chips as pointers, D35; `shots-states` with the chips and the link card (a hand-made
link as `nbPhone`'s in ui-link.mjs); notes-X2d-1.md §6 has the details). Then X2 is done; then E1, E2, Checkpoint 3,
N1–N10, R1, and the FFT's adoption of the studio layout after `inl-dnl-2` is merged. fft's next free backlog id
**BL333**.

**Briefs that worked:** split before starting, name the files by range, cap area runs (two or three) before the one
whole run, "no code change after the whole run except a fix for its failure". Cost: X2b-1a 329k, X2b-1b 315k, X2b-2
275k, X2c-1 224k, X2c-2 150k, X2d-1 246k; the smaller scopes came in under target.

**INL & DNL (`-77`, `inl-dnl-2`):** W4b-1, W4b-2 and W4c changed no plotter file; W4d (BL468: PlSelect imported
unchanged) next, then W5a, W5b, W6; `-77` asks fft before any plotter file changes. Agreed: lib/plotter/history.ts only
gains additions; `type DragSink` stays stable. fft now imports styles/PlotterClock.module.css unchanged (X2d-1): tell
`-77` if it plans to change that file.

**Owner defaults taken since the eighth handover:** none new beyond the X1/X2 defaults listed at the eighth handover.

## Since the ninth handover (coordinator `yotasage-github-io-28`)

- 2026-12-10: took over at `003c03fc`; watchdog `13,43 * * * *` set; the owner's `next dev` on 3032 up (not `-28`'s task).
- 2026-12-10: INL (relayed by `-49`): coordination with **`yotasage-github-io-9b`** again (from `-77`). W4d `957f67d9`
  (PlSelect imported unchanged, the toolBtn look in INL's own CSS), W5a `1e8a7ae5` (left tabs Data · Traces, remove),
  W5b `a56cf92d` (the Traces tab), W5c `a0df8104` (Paste, Example and the recent logs in the Data tab) changed no file
  under components/Plotter/, lib/plotter/ or styles/Plotter*. Then W5d (INL files only: one "Continue where you left
  off", BL472 in lib/inl/logs.ts) and W6 (phase 8's checks and docs). `-9b` messages fft's coordinator before any
  shared plotter file changes.
- 2026-12-10: **X2d-2** done (`2ffa8aa8`, [notes-X2d-2.md](notes-X2d-2.md)): the lazy Setup Auto/Own marks under the
  window, estimator, fs and N (components/Fft/setup/AutoMark.tsx, `markState`), the phone's one "Auto · n" chip, the
  onehome pointer rows, the shots states `auto-menu` and `link-card`, area `auto` 40 checks. Agent: npm test 1193,
  check 488 PASS 1 XFAIL, ui whole 659 PASS 1 FAIL (notes' reload, load), B-JS 250.4 kB, verify's unit stage under
  87–99 % CPU (plotter timing tests). ~288k tokens (over target; the phone chip's CSS fix after the third area run).
  **Coordinator's check found area `phone` failing in three runs of four even at 4 % CPU** (the Window list closed by
  the sheet's scroll event after Playwright's scroll-into-view; PlSelect closes on any scroll): fixed in ui-phone.mjs
  (scroll, settle 250 ms, press), three runs 17 PASS 0 FAIL; ui.mjs's area text for `auto` updated (notes-X2d-2.md §6).
  **X2 done.** Next **E1** (figures through the plotter's exporters): split before it starts (lesson 6). Lesson: an
  agent's whole run passing once does not make an area green; a coordinator rerun of the areas a step touched caught
  a 75 % failure.
- 2026-12-10: **E1 research** `3ba0301f` ([notes-E1-research.md](notes-E1-research.md)): lib/fft/plot/exporters.ts was
  already gone (U2a-3b); every figure is the plotter's `exportJob` at a fixed 960 × 720 with no preset, font or caption.
  E1 split into **E1a** (export at a preset; caption words), **E1b** (the caption in the figure, plotter seam),
  **E1c** (parity matrix, IEEE PDF check, E29–E32 closed), **E1d-1** (the lazy Export dialog with preview, area
  `export`), **E1d-2** (caption switch and Copy, phone, NB, onehome, a11y, keys), **E1e** (P4: Results and Compare
  exports into the dialog). Eight defaults in its §7, none for the owner. ~217k tokens.
- 2026-12-10: **E1a** done (`a2c6e363`, [notes-E1a.md](notes-E1a.md)): `exportLayout`, `exportFigureOf(…, layout?)`,
  `figureExportOpts`, `figureFileSteps` with `bundle`, `figurePreviewSteps`; callouts at the floor through the measure
  (CP3's `flooredMeasure`); lib/fft/export/caption.ts; words fft.cap.* in lib/ui/i18n/fftExport.ts (registered in
  lib/ui/i18nRegister/fftExport.ts, imported by nothing yet; lib/ui/translations.ts gained it for check:repo's parity,
  type-only on the page). 16 Default hashes unchanged (PDF by content without dates). Agent and coordinator: npm test
  1203 pass, check 488 PASS 1 XFAIL, verify passed (agent). ~242k tokens. **Coordinator's decisions:** (1) with the
  Default setup the PNG follows the plotter's preset meaning (300 dpi at 10 in, 3000 × 2250) like the plotter and INL;
  without a setup (today's menu) it stays 1920 × 1440 until the dialog replaces the menu. (2) At IEEE one column most
  callouts have no room (on the test spectrum only H5 is placed; pins kept): E1c records it in the matrix as a
  look-only row and E1d-1's preview says so; a shorter callout at presets is a backlog item if the owner wants it.
  Next **E1b**.
- 2026-12-10: INL's phase 8 done (W5d `36a823ec`, W6 `5423b25c`: 1630 PASS, B-JS 116.1 kB), no plotter file changed.
- 2026-12-10: **E1b** done (`a5bbfaa7`, [notes-E1b.md](notes-E1b.md)): the caption in the figure. Shared plotter files,
  additions only, as agreed with `-9b` (sent the hash): types.ts `FigureConfig.caption?`, layout.ts `PlotLayout.caption`
  and its room, new scene/caption.ts (wrapped at the preset's text size, at most 40 % of the height, "…" when cut),
  display.ts's three lines, one call each in tikz.ts and matplotlib.ts (40 598 of 40 960 B), parity.ts's `caption`
  row and its words; the FFT's `exportFigureOf(…, { caption })` off by default; "ENBW 1 bin". The plotter's goldens
  unchanged; ExportSetup, ExportSetupFields, ExportOpts and the stored setup gained nothing (diff checked). Agent:
  plotter check 257 PASS, plotter ui export, presets, presetsnb, pubfont 38 PASS 0 FAIL; its sliced.test.ts and FIG-T
  failed at 90–100 % CPU. **Coordinator at 3 % CPU:** npm test 1208 pass 0 fail, FFT check 488 PASS 0 FAIL 1 XFAIL
  (FIG-T 14.5 ms of 30). Stopped once by the brief's stop rule for display.ts, resumed after `-9b`'s yes. ~240k
  tokens. At IEEE one column the full caption is cut at 6 lines (40 %); E1d-2 decides the switch's default at narrow
  presets, Copy carries the whole text. Next **E1c**.
- 2026-12-10: **E1c** done (`f23d0ad1`, [notes-E1c.md](notes-E1c.md)): lib/fft/plot/parity.test.ts (26 views × 5
  formats: 885 cells proven, 745 full, 140 approx, 20 look-only, no `none`), check group `exp` (check-exp.mjs,
  pdf-read.mjs with pdf.js, code-runners.mjs): 29 TikZ compile and scripts run, E31 (271 TikZ points in the lowest
  decades, 2 before), IEEE PDFs of 10 views with no text under 8 pt and f₀, Δ, β, µ, Ω, √, dBFS, Hz read back; E29–E32
  fixed. Found E50 (the Y label off the page) and E51 (legend squeeze). Coordinator: npm test 1212, check 607 PASS 3
  XFAIL. ~267k tokens.
- 2026-12-10: **E1c-2** done (`398eada8`, [notes-E1c-2.md](notes-E1c-2.md)): E50 and E51 fixed in the plotter as agreed
  (hash sent to `-9b`), two departures taken: a label wraps when longer than its room (lane plus half the gap), not
  the lane, so the digital goldens stay; layout.ts unchanged (the second line fits the margin). With the caption the
  FFT's Y label leaves out its parenthetical. Coordinator: npm test 1216 pass, FFT check 609 PASS 0 FAIL 1 XFAIL,
  plotter check 257 PASS; golden.json, list.ts, layout.ts and components/ unchanged. ~257k tokens. Left as BL333 (the
  response's dots over the legend card, the wider legend over the "Main lobe" label), BL334 (a long title condensed),
  BL335 (figure words with "f0" in ASCII). docs/fft/modules.md is at 40 953 B: split it before it next grows.
- 2026-12-10: the coordinator added `--pl-line-control` to StudioTokens.module.css (W7's values) and BL333–BL335
  (next free BL336). Next **E1d-1** (the Export dialog).
- 2026-12-10: `main` moved again (via `-9b`): `5a19901f`, `-0c` merged `serial-monitor` onto `aca62afd`; that branch
  moved the plotter's ColorSwatchPicker to components/UI/ColorSwatchPicker.tsx (same props). fft imports it once:
  components/Fft/notes/NoteStyle.tsx:13. `-9b` runs the combined checks and pushes `main` when it and `-0c` agree.
- 2026-12-10: **E1d-1** done (`2b7de02b`, [notes-E1d-1.md](notes-E1d-1.md)): the lazy Export dialog (components/Fft/export/,
  Plotter.module.css classes and ExportSetupFields unchanged, `ys.plotter.exportSetup.v1`, preview at printed size,
  waits of kind `export` with Cancel, a note when marker labels have no room); ExportButton on the first load in place
  of the Export ▾ menu (PlotExports.tsx deleted), Ctrl+E and the palette; area `export` (7 checks); areas dock, keys,
  a11y, onehome and phone moved off the old menu. FftWait.tsx gained `case 'export'` (outside the brief, needed).
  Agent: ui whole 666 PASS 0 FAIL, B-JS 250.4 kB, B-EXPORT median 88 ms (no task over 50 ms), verify passed.
  **Coordinator at 85 % CPU:** npm test 1216 pass, check 609 PASS 0 FAIL 1 XFAIL, areas export + dock + keys 48 PASS
  0 FAIL twice. ~321k tokens (over target; two real faults found by the area runs and fixed). Left: the unused
  `fft.plot.export*` words in fftPlot.ts and fftPlotNb.ts; the dialog's figure build on a 2^20 spectrum is not timed.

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
