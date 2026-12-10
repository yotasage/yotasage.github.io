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
`yotasage-github-io-73`, then `-77`, and from 2026-12-09 `yotasage-github-io-9b` (owner's word; `inl-dnl` at `f3427b33`, phases 5 and 6 done, waiting for the owner's test); every line below is confirmed by both; find it again with `ListAgents`. Its own record is `docs/inl-dnl/coordinator.md` on `inl-dnl`. On 2026-12-08 the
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

## Open with the owner

- Nothing; all plan questions are answered (plan.md "Owner answers"), and the plotter harness's packages were approved
  on 2026-12-08.

## State at the first handover (2026-12-08, after `e9cbb00`)

Phases 0–2 are done and Checkpoint 1 is reached (plan.md's status table and its Checkpoint 1 paragraph). Phase 3 has
U1a and U1b done: the store, labelled undo and redo, and the session restored on reload (`npm run ui` whole 63 PASS,
0 FAIL; `npm run check` 312 PASS, 0 FAIL, 1 XFAIL owned by E2). B-SETTING's median varies between about 158 and 198 ms
with the machine (notes-U1b.md: the worker time flips between about 105 and 185 ms on the same commit); it is under
its 250 ms budget. B-LONG-PDF stays an expected failure owned by E1 (D34). P51's Theory/Compare re-renders went to X2.

Next: **U1c** (studio shell; split it before starting, and message the INL & DNL session first about moving the
tokens), then U2a (message that session first about `lib/plotter/scene/`), U2b, U3–U6, Checkpoint 2, X1–X2, E1–E2,
Checkpoint 3, N1–N10, R1.

## State at the second handover (2026-12-08, coordinator `yotasage-github-io-30`, after `a56980e`)

U1c-1 done: `FftShell.tsx` with the shared `StudioTokens.module.css`; `npm run check` 312 PASS, 0 FAIL, 1 XFAIL (E2);
`npm run ui` whole 78 PASS, 0 FAIL, 3 XFAIL (P8, P11, P10: the plot takes 46 % of 1440×900 with both panels open, 80 %
closed; 60 % open needs U1c-2's narrow panels and a one-row toolbar, notes-U1c-1.md §3); B-SETTING median 222 ms (≤ 250).
U1c-2 split into U1c-2a (Data & Setup sections) and U1c-2b (Results list, dock tabs, one toolbar row, FftTool split,
inventory check; the 60 % row passes). Decision: the one-row toolbar is U1c-2b's, since the 60 % bar needs it; U4 still
decides each control's home.

**After U1c (`87dbe72`):** U1c done in five steps (U1c-1, U1c-2a/b/c, U1c-3a/b; each page step still used 220–310k
tokens): the plot takes 61.0 % of 1440×900 with both panels open and 88.1 % closed; `npm run ui` whole 133 PASS,
0 FAIL, 13 XFAIL (P8, P11 and the `onehome` duplicates P1, P2, P59, P60 owned by U4); B-SETTING 222 ms, B-JS 248.2 kB.
U2a is split in three: **U2a-1** the plotter seam of notes-S0.md §5 (log-X columns, `figureDefaults.ts`, the export
setup's key, the scene's weight measured), announced to the INL & DNL coordinator before it started; **U2a-2** the FFT
figure builder `lib/fft/plot/figure.ts` (engine, compared per view with today's `buildPlotSpec`); **U2a-3** the page
drawing through the plotter's renderer (P11, P12) and `engine.ts`/`windowSpecs.ts` removed.

**After U2a (`75e84db2`):** U2a done in four steps (U2a-1 the plotter seam, U2a-2 the builder, U2a-3a the page on the
scene, U2a-3b the old engine removed): every view and every figure export goes through the plotter's scene; the scene
is loaded with `await import` when the page is idle (hooks rejected: they saved about 10 kB of a 38–57 kB chunk);
`npm run check` 434 PASS (the FIG rows now against fixed values), `npm run ui` whole 146 PASS, 0 FAIL, 12 XFAIL;
B-SETTING 195 ms (the worker's unused reduced series removed), B-JS 238.8 kB, B-EXPORT PASS. Shared plotter changes,
each announced and cleared by the INL & DNL coordinator: `data/draw.ts` logX, `scene/displayPlot.ts` `axisSeries`,
`scene/code.ts`, `figureDefaults.ts`, `exportPresets.ts` key, `scene/displayOverlay.ts` leader rule, `types.ts`
`formatEng` without SI prefixes on dB units. `inl-dnl` finished at `0ddd8df` (L0–L15, R1) and waits for the owner's
test. U2b is split into **U2b-1** (view model and gestures: modifier wheels, drag pan, box zoom, Fit, zoom history,
touch pan and pinch; B-PAN) and **U2b-2** (hover outside React with badges and peak snap, Zoom to tone and band, legend
drag and hide, `PlotStage.tsx` split).

## State at the third handover (2026-12-08, from `yotasage-github-io-30` back to `yotasage-github-io-bf`, after `e891c0fd`)

**U3 done** (U3a engine, U3b cursors, U3c markers and chips): cursors A/B with every band number equal to the engine's
(band power of `noise-white-1M` within 0.003 dB of truth), peak search P/N/Shift+N, pinned markers with a Markers dock
tab (the sixth), markers and cursors in every figure export, measurement chips under the plot.
`npm run check` 453 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole 196 PASS, 0 FAIL, 12 XFAIL (P8 gone; P11 gone; left:
`onehome`'s U4 rows P1 ×7 with the chips, P2, P59 ×3, P60, and the `today` rows the notes name); B-HOVER and B-PAN
p95 about 1.6 ms, B-SETTING median 152–234 ms with the page's share 12–16 ms (the rest is the worker, bimodal: watch the
250 ms budget), B-EXPORT median 102 ms, B-JS 238.8 kB (U2a-3b; not re-measured since).

**Next: U4** (one home per control: `onehome`'s XFAIL rows are its list; the chips/Results pair and the Markers tab's
automatic rows against the Harmonics and Spurs tables are new for it), then U5, U6, Checkpoint 2, X1–X2, E1–E2,
Checkpoint 3, N1–N10, R1. Split U4 before it starts (page steps still reach 260–370k tokens; engine steps 180–280k).

**Since the second handover:** fft backlog next free **BL305** (BL304: cursors on the CZT grid). BL413 (on `inl-dnl`)
unifies `lib/fft/plot/view.ts` with `lib/inl/plot/view.ts` after both merges. `inl-dnl` finished its plan (R1,
`0ddd8df`) and then started a phase 5 studio rework (V0–V3a by `eddc590c`) that touches nothing under `lib/plotter/`
and copies no fft code. Shots from U2b–U3c are in the session scratchpad only, not in the repo.

## State at the fourth handover (2026-12-09, from `yotasage-github-io-49` (formerly `-bf`) to the session the owner named, after `17b4b301`)

**Done since the third handover** (one commit per step, each checked by the coordinator): U4 in U4a (one formatter,
one vocabulary), U4b-1/-2 (one home per metric, D35, D36), U4c-1/-2 (coherence home D37, checks with fixes, shared
controls); U5 in U5a (phone layout, plot 79 %), U5b-1 (touch, B-PHONE), U5b-2 (40 px targets, stacked tables); U5c
(B-JS back to 246.8 kB: the page's engine loads only without a worker, B-JS's stale P2 owner removed); **U4d, the
headline strip, by the owner's decision D38** (U4d-1 strip, presets, Customize…; U4d-2a limits and collapse with D39:
plot ≥ 55 % of 1440×900 with the strip shown, ≥ 60 % collapsed; U4d-2b meter view and differences to a reference
dataset); U6a-1/-2 (every word, the Theory included, in EN and NB with a literal-text check); U6b-1 (keyboard and
screen reader, axe-core over 199 states with no serious or critical issue).

**Counts at `17b4b301`:** `npm run check` 461 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole 335 PASS, 0 FAIL,
0 XFAIL; B-JS 250.8 kB of 251.5 (**0.7 kB of room**: anything new on the first load needs a move first, notes-U5c.md
and notes-U4d-2a.md §6 list them), B-SETTING 182–232 ms (worker-bound, swings with load), B-START 268 ms (≤ 1.0 s),
B-OPEN-WAV 1.29 s on a quiet machine (≤ 1.5 s), B-PHONE p95 ~6–7 ms.

**Next: U6b-2** (contrast in Dark, Light and High Contrast as the plotter's U6b: the strip, its limits, the collapsed
tab, the meter view, the selected starter button in Light; axe's colour-contrast is a NOTE row in area `a11y` for it,
147 scans; the NB screenshot matrix looked through). Also give it: the Theory's window table scrolls sideways at
390 px (notes-U6a-2.md), and BL310 (the Compare table's checkbox column has an empty header, axe minor) if it fits.
Then Checkpoint 2 (benchmark again), X1 (start screen; B-OPEN-WAV is its budget), X2 (the key table: the meter view
has no key yet, notes-U4d-2b.md), E1–E2, Checkpoint 3, N1–N10, R1.

**Housekeeping left:** `docs/fft/plan.md` is 40.5 kB, over the 40 kB doc rule: split its status table out (e.g.
`status.md` with plan.md linking to it) before the next step writes to it. fft's next free backlog id is **BL311**;
inl-dnl's is BL450. BL309 (one shared headline strip after both merges) and BL413 (one plot view) stand.

**The owner's dev server:** the outgoing coordinator stops its `next dev` on 3032 at the handover; the new coordinator
starts its own (`npx next dev -H 0.0.0.0 -p 3032` from this worktree, in the background) so the owner can keep
watching, restores `AGENTS.md` and `next-env.d.ts` after it starts, and keeps saying in every brief that 3032 is the
owner's.

## State at the fifth handover (2026-12-09, from `yotasage-github-io-49` to `yotasage-github-io-28`, after `1715f3a8`)

The owner named session `yotasage-github-io-28` (working folder `E:\repos\yotasage.github.io`; every FFT command still
runs in this worktree). It found the state as the fourth handover says: the tree clean, no agent running, ports
3029–3032 free. It restarted the owner's dev server on 3032 from this worktree, set the watchdog (`13,43 * * * *`) and
told `yotasage-github-io-9b`, who confirmed the agreements, recorded the change on `inl-dnl` and plans no `inl-dnl` step
until the owner has tested phases 5 and 6.

**Housekeeping done:** the status table and the Checkpoint 1 paragraph moved verbatim from `plan.md` to
[status.md](status.md) (plan.md 13.5 kB, status.md 27.4 kB); plan.md, milestones.md and this file link to it. Steps
now write their row in status.md. **Next: U6b-2**, as the fourth handover describes.

**Later the same day:** U6b-2 was split (U6b-2a contrast, U6b-2b the NB matrix with the window table and BL310);
U6b-2a done at `71cb1ac1` (173k tokens; check 461 PASS, 1 XFAIL; ui 346 PASS, 0 FAIL; B-JS 250.8 kB; one site-wide
change: the footer's Cite colour, BL311 for the other pages; next free **BL312**). `yotasage-github-io-9b` merged
`inl-dnl` into `main` locally on the owner's word (fast-forward `b2d0858` → `4f313904`, not pushed when told), so
**`fft` merges second**, against `main` as it stands: keep `Plotter|Inl|Fft` in `check-tokens.mjs` and
`check-repo.mjs`, and the higher next-free id in `docs/BACKLOG.md` (inl-dnl's BL450 and up). INL work goes on on
`inl-dnl-2` (phase 7, R18–R22: theory tab, contrast, drag zoom, trace inspector, figure export); `-9b` messages before
any of its steps changes `lib/plotter/`, `components/Plotter/`, the studio tokens or `scripts/harness/plotter/`. Both
sessions agree a shared token change before either makes one.

**Owner's word, 2026-12-09 (later):** fix BL317, BL318 and BL319 (U7c); drag zoom, movable harmonic and fundamental
labels and annotations as in the plotter (U8; INL's D51 is the gesture list, adopted as is, its left drag on empty plot
area included); and **"You may start an additional agent for research and documentation work"**: beside the one code
step agent, one research/docs agent may run, writing only its own notes file, with no builds, browsers or harness UI and
off ports 3029–3032, committing only its own path. Checkpoint 2 reached at `b1991d1b` (notes-CP2.md); it found BL320
(Welch level 0.81 dB low) and BL321, which go to U7d before U8. Order: U7c, U7d, U8a (running) → U8b…, X1. `-9b` cleared
BL317's change to `displayPlot.ts` and asks to be told before any change to `lib/plotter/interaction.ts`,
`exportPresets.ts`, `ExportSetupFields.tsx`, `escape.ts` or the fonts.

## State at the sixth handover (2026-12-09, from `yotasage-github-io-28` back to `yotasage-github-io-49`, after `51335b92`)

On the owner's word. No step agent is running; ports 3029–3031 are free; `-28` stops its `next dev` on 3032 and its
watchdog at the handover, so the new coordinator starts its own server and watchdog at once (as at the fourth handover).

**Done since the fifth handover** (one commit per step, each verified by `-28`: tree clean, `npm run check` counts,
ports): plan.md's status table moved to [status.md](status.md); U6b-2a contrast (`71cb1ac1`), U6b-2b NB/EN layout check,
window table, BL310 (`8c427eb1`; **U6 done**); U7 Theory as a header tab, D40 (`696336cc`); U7b BL312/313/315, tab
contrast border, `beforePopState` (`88ecdf79`); Checkpoint 2 (`b1991d1b`, [notes-CP2.md](notes-CP2.md)); U8a research
([notes-U8a.md](notes-U8a.md), D41–D43); U7c BL317 (shared `stackLabel` in `lib/plotter/scene/displayPlot.ts`)/318/319
(`54f5d241`); U7d BL320/321 (shared `lib/dsp/estimate.ts` coherent rule, [notes-U7d-research.md](notes-U7d-research.md)),
Two-Tone f₁/f₂ (`5a139f1c`); U7e the owner's kept-band case (starter examples apply their own band, check C16, D44; BL325
no "coherent" on noise) (`78ab3faf`); U7f BL322 (shared TikZ/matplotlib writers stack labels, `refLabelPlaces`)
(`5d42ee29`); U7g BL324/323/326/327 (two-tone rail and strip preset, C1 on Welch, C16 in kHz, export legend clear of the
notes) (`51335b92`). milestones.md was split: U1–U6 in [milestones-done.md](milestones-done.md), phases 4–6 in
[milestones-2.md](milestones-2.md).

**Counts at `51335b92`:** `npm run check` 474 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole 396 PASS, 0 FAIL; root
`npm test` 1060 pass; the plotter harness `npm run check` 257 PASS; B-JS 250.6 kB of 251.5 (0.9 kB of room). Perf at
Checkpoint 2: B-OPEN-WAV OVER (1.71–1.82 s under 65 % load from other sessions; 1.29 s quiet at U5c; X1 owns it);
B-LONG-PDF XPASS (drop its `xfail: 'E1'`), B-TYPE XFAIL owned by P29 though A4a fixed P29 (give it a real
measurement; notes-CP2.md).

**Next: U8b** (drag zoom, D41 = INL's D51; notes-U8a.md §7 has the brief's scope; INL's as-built notes: the axis rule in
its own file (`lib/fft/plot/drag.ts`, not view.ts: inside view.ts INL's bundler split a first-load chunk, +0.7 kB), a
5 px threshold, axis-strip drags pan that axis in Select and with Pan/Space/middle, the context menu kept off over plot
areas and strips and once after a right-drag ends, a new press handler must be in the chart's skip list, no React `key`
on the zoom hint), then **U8c** (movable labels, D42; the leader "moved" flag in the scene's leader items is a shared
change: tell INL first), **U8d-1/-2/-3** (notes, D43: `components/Plotter/ItemTextEditor.tsx` imported unchanged and
lazy, `annotationItems` geometry; styling as the plotter's in U8d-3), then X1 (B-OPEN-WAV), X2, E1 (T1's figure is still
10 × 7.5 in at 7.9 pt), E2, Checkpoint 3, N1–N10, R1. Open backlog of note: **BL328** (in two-tone mode the engine still
counts the stronger tone's harmonics in SNR, SINAD, the Cycles row and the Harmonics table: the rest of the owner's
two-tone report; worth a step before U8). fft's next free id **BL329**.

**INL & DNL:** coordination is back with **`yotasage-github-io-77`** (from `-9b`, owner's word); `inl-dnl` was merged
into `main` locally (`b2d0858` → `4f313904`), so **`fft` merges second** against `main` (keep `Plotter|Inl|Fft` in
`check-tokens.mjs` and `check-repo.mjs`, the higher next-free backlog id). `inl-dnl-2` (phase 7) at `463918ad`, P6b
next. INL imports unchanged and must be told before any change: `lib/plotter/exportPresets.ts`,
`components/Plotter/ExportSetupFields.tsx`, `lib/plotter/escape.ts`, the fonts, `lib/plotter/scene/` list, canvas, svg,
pdf, and `lib/plotter/interaction.ts` (`resolveBoxZoomRect`, test only). INL uses neither `displayPlot.ts`, `lib/dsp/`,
`ItemTextEditor.tsx` nor `annotationItems`. **Added 2026-12-09 (`-77`):** INL also imports types only from
`lib/plotter/types.ts`: `MarkerShape`, `LineStyle`, `PlotAnnotation`, `TraceInfo`; ask first if one of them changes
shape. U8c's shared field is agreed as `leaderDash?: boolean` on `PlotMarker` and `SceneMarker` (absent = today's look;
not "moved", since the plotter dashes a moved leader, the reverse of D42); INL uses neither type, displayOverlay.ts,
tikz.ts nor scene/matplotlib.ts. INL finished phase 7 (`a44cf793`, its own leader flip in `lib/inl/plot/annotate.ts`,
no plotter file changed). INL's **BL461**: the Height field's placeholder in the shared
`components/Plotter/ExportSetupFields.tsx` is cut at every width; it stays with INL unless an fft step touches that
file, which then fixes it and tells INL first.
**The plotter's side panels in all three studio tools** (owner to INL, 2026-12-10: "Why not use the same trace and data
views / panes as the plotter tool has in the left sidepanel? And putting the inspector in the right sidepanel ... The
same goes for the FFT tool really"; the chart toolbar's buttons in one place for every chart kind, INL's R25). Agreed
with `-77` on 2026-12-10: INL's research step W0 (`docs/inl-dnl/notes-W0.md` on `inl-dnl-2`, written to apply to the
FFT too, the Results rail's place included) proposes the generic seam in the shared plotter panel files
(DataSidebarPanel, Inspector, inspector/*, PlotterShell, PlotterRegions); INL sends it to fft's coordinator before any
code; **`inl-dnl-2` makes it, and fft changes none of those files** until it takes `inl-dnl-2`'s version at the merge
and builds its own adoption on it. StudioTokens, `useShellLayout` and the shell spec stay fft's; INL asks first. Agreed: the Theory tab as U7/D40; drag zoom D41 = D51; leaders dashed while
automatic and solid once dragged (INL flips its annotate.ts in P7).

**The owner's standing words today:** fix the backlog items they name as they come; "You may start an additional agent
for research and documentation work" (recorded in docs/agent-workflow.md); the owner's dev server on 3032 from this
worktree. **Lesson 9:** a research agent beside the code step (no builds, no ports, its own notes file only) cut the
following code step's cost (U7d's brief named the line to change); keep using it for the next code step's research.


## State at the seventh handover (2026-12-10, from `yotasage-github-io-49` to `yotasage-github-io-28`, after `9ec2389c`)

On the owner's word. No step agent is running; ports 3029–3031 are free; `-49` stops its `next dev` on 3032 and its
watchdog at the handover, so the new coordinator starts its own server and watchdog at once.

**Done since the sixth handover** (one commit per step, each verified by `-49`: tree clean, `npm run check` counts,
ports): U8b drag zoom, D41 (`469eb02b`); BL328's research (`4ee7d3ad`, [notes-U7h-research.md](notes-U7h-research.md))
and **U7h-1** the two-tone noise account in the engine, D45 (`d375975a`; shared `lib/dsp/metrics.ts`/`estimate.ts`,
single tone bit for bit, plotter check 257) and **U7h-2** its page (`2b09356b`; product names, Cycles M₁/M₂, SNR words;
**BL328 done**); U8c research (`c05227e3`), **U8c-1** callout model, placement, exports and the shared `leaderDash`
(`3cf6485e`) and **U8c-2** the drag, resets and touch (`f94fa3b3`); U8d research (`b791f116`), **U8d-1** notes model
(`3b4b8904`), **U8d-2a** Text and Arrow tools, editor, lazy part (`d478917d`), **U8d-2b** Notes list, touch, phone
(`5f6ccd9e`) and **U8d-3** note styling (`9ec2389c`). **U8 is done.** status.md was split (finished rows in
[status-done.md](status-done.md)); modules.md lost its waveforms part to modules-waveforms.md; modules-harness-ui.md
has a part 2.

**Counts at `9ec2389c`:** `npm run check` 487 PASS, 0 FAIL, 1 XFAIL (E2); `npm run ui` whole 515 PASS, 1 FAIL (`hover`'s
legend after a reload 8 px off under load; 15/15 alone; the known flaky row); root `npm test` 1138 pass, 0 fail, 2
skipped; the plotter's check 257 PASS; perf B-JS 250.9 of 251.5 kB (15 scripts), B-PAN 1.3 ms, B-HOVER 1.5 ms,
B-PHONE 5.3 ms. Flakes seen once each and passed alone: area `phone` (a 60 s wait), `a11y`'s customize state, the
plotter's random `sliced.test.ts` case 962.

**B-JS lessons (U8b–U8d-3, recorded in their notes):** a module shared between the first load and a lazy chunk leaves
the big concatenated module and compresses worse; a lazy part that imports a first-load CSS module split a chunk
(+0.9 kB). Pass state and styles in as props. Room was made by MarkersTable, usePlotTouch, the label edits, the
session's label and note checks and the link's encoder and reader going lazy (a link visit now fetches one small chunk
more). Undo and Redo show only their arrows from 768 to 1365 px so the toolbar keeps one row from 1280 px.

**Next:** X1 (start screen; B-OPEN-WAV OVER under load is X1's), X2, E1 (T1's figure 10 × 7.5 in at 7.9 pt), E2,
Checkpoint 3, N1–N10, R1. Backlog added: BL329 (TikZ/matplotlib callout boxes one box height above the SVG's), BL330
(single-tone SINAD counts the noise fill in harmonic bins twice; moves results, its own step), BL331 (the two-tone
product table's 108 rows; C5's look-at word), BL332 (callouts by keyboard, hidden callouts). fft's next free id
**BL333**. **New owner request** (to INL, 2026-12-10, naming the FFT too): the plotter's side panels in every studio
tool (see "Agreements" above: INL's W0 designs the shared seam, `inl-dnl-2` makes it, fft adopts it after taking that
branch at the merge). Plan the FFT's adoption as a step of its own once W0's notes arrive from `-77`; FFT's open
question is where the Results rail goes (the dock is a candidate).

**Cost:** every code step reached 240–340k tokens against a 130k brief, even with a research agent's file:line notes
first; the extra came mostly from repeated whole `npm run ui` runs and harness flakes. Research agents cost 150–210k.
Briefs now say "only the touched areas while working, the whole run once at the end".

**INL & DNL (`-77`):** phase 7 finished (`a44cf793`); phase 8 (R23–R26, the plotter's panels) starting with W0. INL
imports types `MarkerShape`, `LineStyle`, `PlotAnnotation`, `TraceInfo` from `lib/plotter/types.ts` (ask before a shape
change); `leaderDash` agreed and in; INL's BL461 (ExportSetupFields.tsx's Height placeholder) stays with INL.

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
