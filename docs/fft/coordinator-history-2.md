# FFT plan: coordinator's notes, history part 2

The states at and since the eighth and ninth handovers, moved here from [coordinator.md](coordinator.md) on 2026-12-10
when that file passed the 40 kB budget. Part 1 (the first to eighth handover states) is [coordinator-history.md](coordinator-history.md).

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

