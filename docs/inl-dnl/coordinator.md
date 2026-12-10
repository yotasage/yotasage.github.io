# INL & DNL analyser: coordinator's hand-over

**2026-12-10, morning: hand-over from `yotasage-github-io-77` to `yotasage-github-io-9b`** (the owner's word).
Branch `inl-dnl-2` at `a0df8104` plus this note; tree clean but for `AGENTS.md` (leave it uncommitted). Nothing
pushed. No agent of -77 is running; its watchdog cron is cancelled: set your own (`7,37 * * * *`) when you brief the
next step. The owner's dev server on 3000 is up (it restarted itself once during W5c, new pid; it answers 200).
- **Done since your hand-over:** W4d `957f67d9` (the Inspector's choices are the plotter's PlSelect, its buttons the
  plotter's toolBtn look; BL469 for the selects outside the Inspector), W5a `1e8a7ae5` (left tabs Data · Traces,
  remove by trash, menus and Delete, one undo entry each; `withoutRemoved` feeds the analysis and the headline; the
  part `logs`), W5b `a56cf92d` (the Traces tab, the part `traces`, the toolbar's Traces opens it; colour only in the
  Inspector; BL471 the chart's notes in the tab), W5c `a0df8104` (Paste, Example and the recent logs in the Data tab,
  focus after a remove). Whole `npm run ui` at W5c **1623 PASS**, B-JS **115.9 kB**, verify passes. No plotter file
  changed in W4d–W5c. Next free backlog id **BL473**.
- **Seen by -77 in W5c's shot `scripts/harness/inl/out/w5c-empty-1440.png`, not yet fixed:** with nothing open,
  "Continue where you left off" shows twice, in the Data tab and in the start area (the milestone asked for one copy
  on the page: drop it from the start area while the Data tab shows it, or the other way round, at every width).
  **BL472** (found by W5c): after every log is removed, opening the same files again (the example) gives four logs of
  one file each, A (2), A (3), B (2), B (3), because the removed parts still take part in the grouping (core keeps them
  until Close all, W3). Both are faults a visitor meets; -77 would run a small **W5d** for them (write it into
  milestones-5.md first: likely engine + page, so keep the brief narrow or split) before **W6**.
- Labels: the undo entries read "remove log B" / "remove file A1.CSV" in lower case like the page's other undo labels
  (the milestone had capitals); the owner has been told and may ask for capitals.
- **FFT's coordinator is `yotasage-github-io-49`** again (from -28 at fft `7fbf98be`); -28 was told W4b-1 to W4c
  changed no plotter file and the plan W4d–W6; tell -49 that W4d–W5c changed none either.
- **Open with the owner:** as in your hand-over below (push `main`, merge `inl-dnl-2`, R24, P0's Q1–Q5, the
  Breadboard reminder from 2026-12-14).
- **Pushed and live (2026-12-10, -9b):** `inl-dnl-2` and `serial-monitor` (coordinator `yotasage-github-io-af`) were
  merged into `main` and pushed after both coordinators agreed; GitHub Pages deployed `8ff1ea7c` (run 48537120895).
  The first pushes failed CI's unit tests only: the INL goldens (local-time clock labels: the runner now sets
  `TZ=Europe/Oslo`; V8 12's `Math.pow(10, -4)`: `ticks.ts` uses `exp10`, agreed by -28) and two serial trial tests on
  Node 22 (fixed by -af). Node 22 is installed with nvm to reproduce CI (CLAUDE.md). FFT's coordinator is now -49.
- Page agents ran 170–265k tokens against 60–130k briefs this round.
- **Taken over by `yotasage-github-io-9b`** (2026-12-10, 08:3x): state confirmed at `8713d7dd`; W5d written into
  milestones-5.md and plan.md (`1202bdee`: one copy of the recent logs, in the Data tab when it is on screen, else in
  the start area; BL472 fixed in logs.ts) and briefed (120k); watchdog `7,37 * * * *` set; -49 told that W4d–W5c
  changed no plotter file. **FFT's coordinator is `yotasage-github-io-28` again** (from -49 at fft `003c03fc`; -49
  forwarded our update): send FFT matters there. New seam on fft: X2d-1 (`9f92aaea`) imports
  `styles/PlotterClock.module.css` unchanged for its chips: tell -28 before changing that file. **-28 asked for FFT
  step E1b** (an optional figure caption: `FigureConfig.caption?`, room in layout.ts, new scene/caption.ts, one-line
  calls in scene/tikz.ts and matplotlib.ts, a parity row, words in plotterExport.ts; output byte for byte unchanged
  without a caption): **agreed** on the condition that the caption stays out of `ExportSetup`, `ExportSetupFields` and
  `ys.plotter.exportSetup.v1` (INL's FigureExport.tsx imports the fields unchanged and shares the key), or that -28
  tells INL first. -28 accepted: the caption lives only on FigureConfig and the FFT's dialog state, E1b checks that
  ExportSetup and the stored setup are unchanged, and -28 sends E1b's hash when it is in. Also agreed: three lines in
  `lib/plotter/scene/display.ts` (import `captionItems`; the X label lifted by `layout.caption?.room ?? 0`;
  `captionItems(fig, out)` before `raiseText`), nothing without a caption.
- **Phase 8 done** (2026-12-10): W5d `36a823ec` (one copy of the recent logs; BL472, reopened files named A (2), B (2),
  D65), W6 `5423b25c` (sheets 20–32 looked at by the coordinator, contrast over the new parts, "State at the end of
  phase 8" in plan.md); whole `npm run ui` **1630 PASS**, B-JS **116.1 kB**, verify passes (timing tests alone). No
  agent running; watchdog cancelled. **BL473** (chosen panel tab and field borders under 3:1 in Light and Dark) and
  **BL474** (PlSelect cuts long values with no title) are in the plotter's shared look: -28 asked how to split the fix
  between fft (tokens) and inl-dnl-2 (PlSelect, `.sidebarTabs`); nothing started, the owner not asked yet.
- **E1b on fft at `a5bbfaa7`** (-28): the caption as agreed (types.ts, layout.ts, new scene/caption.ts, the three
  display.ts lines, one call each in tikz.ts and matplotlib.ts, a parity row, words; ExportSetup and the stored setup
  unchanged; plotter goldens unchanged). Expect these files to merge as additions at the merge.
- **W7 briefed** (`fe30c54e`, agreed with -28): BL474 PlSelect `title`, BL473 edges at 3:1 on `.sidebarTabs`, fields
  and PlSelect with existing tokens; if none reaches 3:1, `var(--pl-line-control, var(--pl-line-strong))` and the
  colours to -28 for StudioTokens on fft. Send -28 W7's hash. Watchdog `7,37` on again.
- **E1c on fft at `f23d0ad1`** (no plotter file). -28's **E1c-2** (agreed): the plotter's figures fit a long rotated Y
  label (E50: two lines, then "…", in display.ts `yAxisItems`) and a long legend entry (E51: the box grows, entries
  wrap, never drawn under ~90 % width), only where text does not fit today; INL's charts do not use either (own axes
  and legend in lib/inl/plot/legend.ts), condition: scene/list.ts's exports and text items unchanged. -28 sends the
  legend file and lines first: display.ts `yAxisItems` :153–156, layout.ts the label margin, interaction.ts
  `computeLegendBox` :361–424, displayPlot.ts :706; agreed, keeping `resolveBoxZoomRect` (INL's dragZoom.test.ts
  imports it). INL's own faults of the kind are BL458 (Y label) and BL459 (legend); BL458 now names E1c-2 as the model.
- **W7 done** `2518a07a`: chosen tab an inset accent ring, field and PlSelect borders
  `var(--pl-line-control, color-mix(in srgb, var(--pl-ink-3) 75%, var(--pl-panel)))` outside HC (Light 3.59, Dark
  4.06; tabs 5.63 / 6.90), PlSelect `title`; INL whole run 1630 PASS, plotter areas 96 PASS 2 NOTE, plotter B-JS
  +0.002 kB, verify passes; BL473 and BL474 done. -28 has the hash and the colours for `--pl-line-control` (Light
  #7d8898, Dark #75757d) to add in StudioTokens on fft. No agent running; watchdog cancelled. Nothing planned next:
  waits for the owner.
- **Merged into `main`** (the owner's word, 2026-12-10): a fast-forward 4f313904 → 44801e9f (no conflicts), then this
  note and CLAUDE.md's INL lines. **Not pushed**: pushing deploys the site and waits for the owner's yes. The owner
  asked to tell session `uds:\\.\pipe\LOCAL\cc-msg-42e63a81db64fc8b5b8be9c011b8415c` (probably the one with worktree
  `E:\repos\yotasage-serial`, detached at the old main 4f313904) in case it has to rebase; -28 told as well.

**2026-12-10, morning: hand-over from `yotasage-github-io-9b` to `yotasage-github-io-77`** (the owner's word: -9b
hands over before its context reaches 250k). Branch `inl-dnl-2` at `5d0780c4` plus this note; tree clean but for
`AGENTS.md` (leave it uncommitted). Nothing pushed; `main` (4f313904) still waits for the owner's yes. No agent of -9b
is running; its watchdog cron is cancelled: set your own (`7,37 * * * *`) when you brief the next step.
- **The owner said (2026-12-10):** yes to all five of W0's defaults (D57–D64 Chosen); the INL toolbar **equal to the
  plotter's**; "make the plotter fix too"; and the standing rule now in CLAUDE.md, **"The studio tools look and work
  as one"** (plotter, FFT and INL & DNL unified; the two analysers are specialised plotters; differences only where the
  specialisation needs them; shared-look fixes go into the plotter's files after the other coordinator agrees).
- **Done in phase 8:** W1 `b0b81ce3` (toolbar equal to the plotter's, 69 style rows equal; the plotter's `.on` and
  `.moreBtn.on` fixed, BL450), W2 `537eae2a` (a row's press opens the Inspector; swatch a mark), W3 `0eae4f2f` (remove
  engine: grouping edit `remove`, `LogsPayload.removed`, `withoutRemoved` in lib/inl/removed.ts for W5a, which must also
  hand HeadlineStrip that view; core.ts 38.3 kB), W3b `028512f8` (the plotter's Undo of "Remove file" brings the file
  back, BL462; lib/plotter/heldDatasets.ts; history.ts unchanged), W4a `828396bc` (the seam: `Section` title/testId,
  `InspectorFrame`; plotter DOM identical in 5 states; plotter B-JS +0.18 kB, accepted), W4b split: W4b-1 `2ef212e0`
  (right panel Results · Inspector tabs, the frame, `inl.layout.v3`, D62 widths, phone bar and sheet), W4b-2
  `2c117f6f` (the lazy part `inspector`, the plotter's sections, one head; B-JS 115.4), W4c `5d0780c4` (fields in the
  plotter's rows, label left; BL467). Whole `npm run ui` at W4c **1568 PASS**, B-JS **115.5 kB**, verify passes.
- **Next, as -9b would run it:** a small **W4d for BL468** (INL's Inspector selects as the plotter's PlSelect and its
  buttons in the plotter's weight; shot `scripts/harness/inl/out/w4c-vs-plotter.png` shows what differs; not yet in
  milestones-5.md), then **W5a** (Data tab and remove; uses W3's `withoutRemoved`), **W5b** (Traces tab), **W6**
  (checks, docs, "State at the end of phase 8"). Page agents still ran 180–295k against 100–150k briefs; keep briefs
  narrow; look at every step's shots (W4b-1's showed the double head that W4b-2 fixed).
- **With FFT (`yotasage-github-io-28`):** it agreed the seam (D63), the `.on` fix and D57–D64 as the FFT's target;
  its conditions: lib/plotter/history.ts only gains additions, `type DragSink` in usePlotterSession.ts stays stable;
  tell -28 before changing either, and tell it any owner answer that changes the shared layout. -28 has every commit
  hash up to W4a; tell it W4b–W4c changed no plotter file. fft's next free BL is BL333; ours is **BL469**.
- **Open with the owner:** pushing `main`; merging `inl-dnl-2` after their test; R24 ("Figure for publication…",
  waits for their words); P0's Q1–Q5; the Breadboard reminder question from 2026-12-14.
- **Taken over by `yotasage-github-io-77`** (2026-12-10): state confirmed at `67f7e02a`, dev server on 3000 up,
  watchdog `7,37 * * * *` set; W4d (BL468) written into milestones-5.md and plan.md and briefed; -28 told that W4b-1
  to W4c changed no plotter file. **FFT's coordinator is `yotasage-github-io-49` again** (from -28 at fft `7fbf98be`):
  send FFT matters, any plotter-file seam included, to -49.

**2026-12-10, after midnight: hand-over from `yotasage-github-io-77` to `yotasage-github-io-9b`** (the owner's word).
Branch `inl-dnl-2` at `6f7f9edd` plus this note; tree clean but for `AGENTS.md` (leave it uncommitted). Nothing
pushed; `main` (4f313904, phases 1–6) still waits for the owner's yes to push (asked again, no answer). No agent of -77
is running; its watchdog cron is cancelled: set your own (`7,37 * * * *`) when you brief the next step.
- **The owner tested phase 7** (2026-12-10) and asked R23–R26 (plan.md): a row's click opens the inspector (R23); the
  "Figure for publication…" dialog is "far from what I wanted", **to be taken up later when the owner says what they
  want** (R24; leave it as built); the chart toolbar's buttons in one place (R25); the plotter's left Data/Traces views
  with a clear remove and the inspector on the right, in every studio tool (R26).
- **Phase 8:** W0 (research, no code) is done: notes-W0.md, milestones-5.md (W1 toolbar 70k, W2 row press 50k, W3
  remove engine 70k, W4a shared seam 60k, W4b Results and Inspector tabs on the right 120k, W5a Data tab and remove
  90k, W5b Traces tab 80k, W6 checks 100k), D57–D64 "Proposed", BL462–BL464 (BL462: the plotter's Undo of "Remove
  file" brings back the traces but not the file; plotter code, told to FFT). **W0's five owner questions have
  defaults** (Q1 Results a tab beside the Inspector, Q2 tools in the toolbar row, Q3 a removed log kept until Close all
  so Undo works, Q4 a row press switches the right panel to the Inspector, Q5 nothing opened shows the analysis-wide
  settings): -77 had not yet shown them to the owner. **Show the owner the layout and the questions before W4b/W5a**
  (it changes how the tool looks); W1 and W2 (toolbar, row press) are safe to start first.
- **With FFT:** fft uses only the plotter's `useShellLayout` with its own spec and its own panels (FftShell.tsx; left
  Data & Setup, right Results rail, bottom dock). Agreed with -49 (2026-12-10): **inl-dnl-2 makes any seam in the shared
  plotter panel files** (it writes code first); W0's seam (`inspector/Field.tsx` `Section` with optional title and test
  id, a new `inspector/Frame.tsx`, Inspector.tsx through it; the plotter's page unchanged; no StudioTokens, no
  useShellLayout) was sent to -49 with the layout; **W4a waits for FFT's yes**, which goes to -9b. fft changes none of
  those files until the merge. FFT coordination goes from -49 to `yotasage-github-io-28` after fft's U8d-3; -28 plans
  FFT's adoption of the same layout from notes-W0.md. Other agreements as below (types.ts in the import list,
  `leaderDash` on fft, BL461 stays with INL).
- **Habits that worked:** page agents still ran 220–375k against 70–150k briefs; narrow briefs, one whole `npm run ui`
  per page step, coordinator looks at the step's screenshots. Timing-only tests fail now and then under other
  sessions' load (specFrame.test.ts, B-SETTING, event-loop delay) and pass alone.
- **Taken over by `yotasage-github-io-9b`** (2026-12-10, 00:40): state confirmed at `e5885db0`, dev server on 3000 up,
  watchdog `7,37 * * * *` set, W1 briefed (new area `toolbar`, ui-toolbar.mjs). **FFT's coordinator is
  `yotasage-github-io-28`** (it took over from -49 at fft `5eb72f41`) and **said yes to the seam (D63)**: since the
  merge base b2d0858, fft has changed only `useShellLayout.ts` and `lib/plotter/types.ts` (`leaderDash`) among plotter
  files, none of the seam's, and nothing in fft imports the inspector; keep the plotter page's DOM, words and test ids
  unchanged. -28 takes D57–D64 as the FFT's target (its Results rail becomes the Results · Inspector tabs, Results
  first; its bottom dock and view tabs stay; PlotViewBar's Zoom to tone/band disabled, not hidden) and adopts it in a
  step of its own after the merge. **Tell -28 any owner answer to W0's Q1–Q5 that differs from the defaults: it applies
  to both tools.** BL462 stays with INL (a fix on inl-dnl-2 or the backlog row); fft's next free id is BL333. Since then: W1 `b0b81ce3`
  (the toolbar equal to the plotter's, the owner's wish; the plotter's `.on` and `.moreBtn.on` fixed with -28's yes,
  BL450), W2 `537eae2a`, W3 `0eae4f2f`, W3b `028512f8` (BL462 fixed in usePlotterData.ts; history.ts unchanged),
  W4a briefed. **-28's conditions on shared plotter files:** lib/plotter/history.ts may only gain additions (fft's
  undo re-exports its names); `type DragSink` in components/Plotter/usePlotterSession.ts stays stable (fft's
  NotesLayer.tsx imports it); tell -28 before changing either.

**2026-12-09, late evening: phase 7 is finished** (coordinator `yotasage-github-io-77`). Steps after P6a: P6b-1
`65047b4b`, P6b-2 `3bdf9d2a`, P6c-1 `7393e7b4` (B-JS 116.1), P6c-2 `d4c2d6f9` (the dialog), P7 `a44cf793` (leader
rule flipped, shots and contrast over the new parts; whole `npm run ui` 1501 PASS, B-JS 116.6 kB, `npm run verify`
passes); "State at the end of phase 7" in plan.md. No agent running, watchdog cancelled. Nothing pushed: `main`
(4f313904, phases 1–6) and `inl-dnl-2` both wait for the owner. Open with the owner: pushing `main`, merging
`inl-dnl-2` after their test, P0's Q1–Q5, BL450–BL461, the Breadboard reminder from 2026-12-14. Timing-only tests
(the plotter's `specFrame.test.ts` "slices stay short", the harness's B-SETTING and event-loop budgets) fail now and
then under other sessions' CPU load and pass alone. FFT (-49) is told the leader flip is in.

**2026-12-09, late night: hand-over from `yotasage-github-io-9b` back to `yotasage-github-io-77`** (the owner's
word). Branch `inl-dnl-2` at `19f79492` plus this note; tree clean but for `AGENTS.md` (leave it uncommitted).
`main` is at `4f313904` locally, **not pushed**: the owner has been asked several times whether to push (it deploys
the site) and has not answered; ask once more, don't push without a yes. No agent of -9b is running; its watchdog
cron is cancelled: set your own (`7,37 * * * *`) when you brief the next step.
- **Phase 7 (R18–R22, milestones-4.md, D49–D56 in decisions-2.md) done so far:** P0 `62b4cf47` (research, notes-P0.md),
  P1 `5cb221cd` (contrast; area `contrast`), P2 `53abd4fd` (notes on first use; B-JS 119.0 → 113.0), P3 `d6c98789`
  (Theory tab; 1338 PASS), P4 `5ff23d55` (drag zoom; 1396 PASS), P5a `db8f917a` (trace looks, engine), P5b `03016d40`
  (trace inspector; 1430 PASS), P6a `19f79492` (Python writer for Transfer/INL/DNL/histogram/ADC; check-py 35
  scripts, 3185 artists equal to 1e-12). Every step's notes are in `notes-P<n>.md`.
- **Next: P6b** (Python for the other charts, drawn formats at a preset), then P6c (export dialog), then P7 (checks,
  and the leader-rule flip agreed with FFT, already written into P7's milestone). Put into P6b's brief what -9b saw on
  P6a's contact sheet (`scripts/harness/inl/out/py/sheet.png`): at Default ("screen") the text is far too small to
  read (P6a changed the Default's scale after; check it was regenerated); at IEEE one column the legend covers the data
  on busy charts (INL, DNL with carries, the histogram); on the "styled" cases the note boxes are drawn outside the
  axes (adc-hist-sine-styled, adc-trans-sine-styled) and the hostile legend names push into the plot. check-py falls
  back from `-I -E` to `-E -P` because numpy and matplotlib are in the user's site-packages.
- **B-JS is 117.5 of 120 kB** (P5b; P5a's drawing code in the first load). P6c's opener must take something out
  first (candidates in notes-P5b.md). Page agents ran 260–410k tokens against 130–140k estimates; keep briefs narrow.
- **Owner questions open:** push `main`; P0's Q1–Q5 (notes-P0.md §8, defaults taken and told to the owner); V0's five
  defaults; D41's presets; the Breadboard reminder from 2026-12-14.
- **FFT** (coordinator `yotasage-github-io-28`): the Theory tab, drag zoom (FFT's D41 = our D51, as built in P4) and
  the leader rule (dashed while automatic, solid once dragged; FFT's U8c) are agreed and match. FFT has the
  exact list of plotter files INL imports unchanged (exportPresets.ts, ExportSetupFields.tsx, escape.ts, fonts, scene
  list/canvas/svg/pdf, ColorSwatchPicker, useCloseMenu, interaction.ts `resolveBoxZoomRect` in a test only, PillTabs)
  and asks before changing any; INL asks before changing anything shared. INL does not use displayPlot.ts,
  ItemTextEditor, `annotationItems`, scene/matplotlib.ts or tikz.ts (FFT changed or will change those). BL450: the
  plotter's own toolbar `.on` contrast fault is left for BL309. Next free backlog id BL455.
- **Taken over by `yotasage-github-io-77`** (2026-12-09, evening): state confirmed at `463918ad`, dev server on 3000
  up, watchdog `7,37 * * * *` set, -9b and -28 told. P6b split into **P6b-1** (Python for the other 16 charts and
  P6a's sheet faults, with a check that no legend covers data and every note lies inside the figure) and **P6b-2**
  (drawn formats at a preset); milestones-4.md and plan.md updated. FFT's coordinator moves from -28 back to
  `yotasage-github-io-49` once FFT's U7g is done (the owner's word); its agreements are in docs/fft/coordinator.md.
- **With FFT (-49), 2026-12-09:** INL also imports types only from `lib/plotter/types.ts` (`MarkerShape`, `LineStyle`,
  `PlotAnnotation`, `TraceInfo`): part of the import list; FFT asks before changing their shape. FFT's U7h-1 changes
  `lib/dsp/` (not on inl-dnl-2; INL imports none of it). FFT's U8c adds an optional `leaderDash?: boolean` to
  `PlotMarker`/`SceneMarker`, read by displayOverlay.ts, tikz.ts and scene/matplotlib.ts (absent = today's look);
  INL uses none of those, and P7's leader flip stays in lib/inl/plot/annotate.ts.
- P6b-1 `65047b4b`, P6b-2 `3bdf9d2a` (backlog BL455–BL460; inl-dnl's backlog continues in docs/backlog/inl-dnl-2.md);
  modules.md split (`modules-export.md`); P6c split into P6c-1 (B-JS room, ≤ 116.3 kB) and P6c-2 (the dialog).

**2026-12-09, night: the owner tested phases 5 and 6** and asked for R18–R22 (plan.md: theory as a header tab,
contrast of the panel toggles and the headline figures, drag zoom as the plotter's, a trace inspector with free
colours, figure export with Python code and publication presets) and said "it is fine to merge what we have so far to
main and continue on a separate branch". `main` was fast-forwarded to `4f313904` locally (**not pushed**: pushing
deploys the site; asked the owner) and phase 7 runs on `inl-dnl-2`. P0 (research) first, then the steps it writes into
milestones-4.md. Coordinator `yotasage-github-io-9b`; FFT's is `-28` (told of the merge: fft merges second).

**2026-12-09, evening: hand-over from `yotasage-github-io-77` to a new coordinator session** (the owner's word). State
at `9975a00b` (plus this note), tree clean but for `AGENTS.md` (the Next.js block `next dev` writes: leave it
uncommitted), nothing pushed, not merged. No agent of -77 is running; its watchdog cron is cancelled; set your own
(`7,37 * * * *`, agent-workflow.md).
- **Done since the last hand-over:** phase 5 V3a–V6b, then V6c (a code selector on Drift, Averaging and Auxiliary,
  the owner's request), V6d (B-JS 202.6 → 114.6 kB; B-SETTING A/B showed no regression, its failures are other
  sessions' CPU load), and phase 6 (the headline strip, R17, D40–D48; headline-spec.md, milestones-3.md): H0, H1,
  H1b (ADC gain error, owner's choice D47; histogram tests show "—" by D48), H2a, H2b, H2c, H3. Whole `npm run ui`
  at H3: 1320 PASS, 0 FAIL; B-JS 119.0 of 120 kB (little room: new page code loads on first use, lazyPart.tsx).
- **How steps ran:** one background agent per step, briefed with milestone sections, the earlier notes and a
  verification bar; page steps ran the whole `npm run ui` before reporting and saved screenshots the coordinator
  looked at (that caught the cut tile text and the 0.477 limit text). Page agents ran 260–385k tokens.
- **The owner's dev server on port 3000** must stay running (it stopped once overnight and was restarted with
  `npm run dev`). Another session's harness uses port 3029 with headless Edge: not ours.
- **Open with the owner:** their test of phases 5 and 6, then the merge into `main`; V0's five defaults
  (notes-V0.md §8); D41's presets as defaults to confirm; Breadboard reminder question from 2026-12-14 (CLAUDE.md
  "Waiting on").
- **With the FFT plan** (coordinator `yotasage-github-io-49`, worktree `E:\repos\yotasage-fft`): the strip mirrors
  fft's D38/D39 (U4d-1/U4d-2); BL309 (fft's) makes one shared strip after both merges, as BL413 does for the plot
  view. inl-dnl's backlog is in docs/backlog/inl-dnl.md, next free BL450 (docs/BACKLOG.md); fft uses BL300–BL399.
  Tell -49 that coordination moved.
- **Next work:** none planned; the owner decides after testing. Backlog items from phases 5–6 are BL413–BL449.
- **Taken over by `yotasage-github-io-9b`** (2026-12-09): state confirmed at `f3427b33`, the dev server on 3000 is up,
  -49 told and agreed (the agreements above stand). **fft's coordinator is now `yotasage-github-io-28`** (from -49,
  the owner's word; fft at `1715f3a8`, its next free id BL311); it messages -9b before touching `lib/plotter/`,
  `lib/waveforms/`, StudioTokens/PlotterTokens or `scripts/harness/plotter/`, and about the merge order. No agent
  running, so no watchdog cron yet.

**2026-12-09: phase 6 (the headline strip, R17) is finished** with step H3's commit (notes-H3.md; "State at the end of phase 6" in plan.md); nothing pushed, the merge into `main` waits for the owner's test of phases 5 and 6.

**2026-12-09: phase 5 (studio rework, R13–R16) is finished** with step V6b's commit (the one after `ec44adf4`): whole `npm run ui` 888 PASS, notes-V6b.md; B-JS is over its budget (200.7 kB of 120, BL438) and wants a step of its own; nothing pushed, the merge into `main` waits for the owner's test.

**2026-12-08, evening: phase 5 hand-over from `yotasage-github-io-db` back to `yotasage-github-io-73`** (the owner's
word). State at `6ed8f8fa`, tree clean, nothing pushed, not merged (the owner tests before any merge).
- **Phase 5 (studio rework, R13–R16, owner's test of R1):** V0 (research, notes-V0.md, D27–D37), V1a–V1d (regions,
  one-row tab strip and source switch, the Results rail, the Theory panel, narrow and phone, the inventory area), V2a
  and V2b (the differential sweep: A − B as the Sweep tab's main lane) are **done**. Whole `npm run ui` after V2b:
  503 PASS, 0 FAIL; `npm run verify` passes. Next: **V3a** (charts on a frame, engine), V3b, V4a, V4b (zoom, pan, legend
  with visibility and colours), V5a, V5b (annotations), V6 (checks and polish): specs in milestones-2.md, design in
  notes-V0.md §5–§7. V0's five defaults (D30–D37, notes-V0.md §8) were taken; the owner has not answered them yet.
- **How the phase 5 steps were run:** one background agent per step (V2a+V2b as one agent with two commits), each
  briefed to read its milestone, the notes-V0 sections and the earlier notes-V1x.md, to keep the owner's dev server on
  port 3000 running (the owner tests on it; never stop it), to run its own areas and then the **whole** `npm run ui`
  before reporting (each step must leave it passing), and to keep `lib/inl/worker/core.ts` under 40 kB (39 949 bytes
  now). Agents ran at 235–280k tokens against briefs of 150k; page steps run highest.
- **With the FFT plan:** phase 5 changes nothing under `lib/plotter/` and never imports or copies `fft` code; the
  interaction maths goes in `lib/inl/plot/view.ts`; BL413 unifies it with the FFT's `lib/fft/plot/view.ts` after both
  merges. The FFT's U2b-1/U2b-2 (zoom, pan, legend hide) and U3 (cursors, markers) run on `fft`; it messages before
  touching shared plotter files. Backlog: next free **BL425** (inl-dnl uses BL400–BL499).
- **Open with the owner:** V0's defaults; the merge after their test; Breadboard reminder question from 2026-12-14.
- The watchdog cron was cancelled at the hand-over; the new coordinator sets its own.
- **-73 resumed** (2026-12-08): watchdog `7,37 * * * *` set, -30 told. V3a done at 529512ae (16 golden cases
  identical to R1; goldens in `lib/inl/plot/golden-charts.json`, `scripts/harness/inl/golden-charts.mjs`). The FFT
  coordination moves from -30 back to `yotasage-github-io-bf` when the FFT's U3c commits: message -bf about `fft`
  from then on (fft's next free backlog id was BL305). `next dev` keeps adding a Next.js block to `AGENTS.md`; leave it
  uncommitted.
- 2026-12-09: V3b b8e435e6, V4a 94259431, V4b split into V4b-1 (332328e2, views) and V4b-2 (da03717a, looks; resumed
  once after a weekly usage limit). Whole `npm run ui` at V4b-2: 823 PASS, 0 FAIL. V5a running. The coordinator
  session now shows as `yotasage-github-io-77` (same conversation, new session name). The owner's dev server on 3000
  had stopped overnight and was started again (`npm run dev`). For V6, seen in V4b-2's shots: the phone tab strip runs
  off screen (Show ▾ cut, strip scrolls); the Sweep has both a "Traces" checkbox row and Traces ▾ (two controls named
  Traces); BL430/BL431 (long legends, keyboard access to the canvas legend).

**2026-12-08, R1: the plan is finished** with step R1's commit on `inl-dnl` (the commit after `bcb4fa8`); it waits for the owner's test before any merge into `main`.

**2026-12-08, later: session `yotasage-github-io-db` coordinates now.** The owner said to resume the work and answered
the open questions: the full scale is assumed from the data (D25, new step L13c), `inl-dnl` is not merged until the
owner has tested it (R1 ends with a dev server left running on port 3000 and its port given to the owner), and Fritzing
has not replied (2026-12-08). Order from here: L13c → L11a → L11b → L14 → L15 → R1. The L11 split below is now written
into milestones.md and plan.md. The FFT coordinator (`yotasage-github-io-30`) has been told about the change of coordinator.

Written 2026-12-08 by the coordinator session that ran L0–L12b, when the owner stopped L11a and handed the work to
another session. Read this after `plan.md`; it holds what the plan's tables do not.

## State

- Branch `inl-dnl`, last commit `c771e14` (the two harness fixes after L12b), working tree clean, nothing pushed.
  Branched from `main` at `b2d0858`.
- Done: L0, L1, L2, L3a, L3b, L4a, L4b, L5, Checkpoint E (notes-CPE.md), L6a, L6b, L7a, L7b, L8a, L8b, L8c, L9a,
  L9b, L10 (Checkpoint P reached), L13a, L13b, L12a, L12b, and the fix of c771e14.
- Checks at `c771e14`: `npm run verify` passes; `scripts/harness/inl`: `npm run check` passes, `npm run ui` passes
  all 331 checks in every area (about 15–20 minutes for the full run).
- **Stopped by the owner:** L11a (ADC tests, engine) was started and stopped before it changed anything; the
  owner said "Stop L11a and wait for further instructions". Do not restart it without the owner's word. The watchdog
  cron job was cancelled with it.
- Left after L11: L11a/L11b (ADC, split as below), L14 (theory, how-to, accessibility), L15 (benchmark), R1 (release).

## The next step as it was briefed (for when the owner says go)

Phase 3 runs L13 → L12 → L11 (D24). L11 is split into **L11a** (engine, `lib/inl/adc/`: code density with ramp
input, with sine input and the arcsine correction taking amplitude and offset from the histogram's end codes,
stepped input with an input column and a code column, synth ADC fixtures, `detect.ts` guessing the mode from a part's
columns with the reason, numpy `ref.py adc` and `check-adc.mjs`; the owner's A0/B0 must be detected as DAC) and
**L11b** (page: mode switch DAC staircase / ADC histogram / ADC stepped, histogram chart with the ideal density,
transition-level chart, missing codes, ADC tiles, exports). `lib/dsp/` of the FFT branch is optional (D24): never
copy it. The L11a agent was to split the milestone into L11a/L11b and set plan.md's rows itself; that split is not
written yet.

## How the steps were run (what worked)

- One background agent per step, briefed with: the files to read by name and section (grep first, `sed -n` ranges,
  nothing over 15 kB whole), the scope, the "done when", the harness area to add, docs (modules map line, a
  `notes-<step>.md`, the plan row), the commit rules, stop every process, a report under 200–250 words.
- After each report the coordinator ran the harness (or looked at one screenshot in `scripts/harness/inl/out/`)
  before briefing the next step. That caught real problems twice: the error bars (L4a → L4b, D23) and the partial
  run's overlay (L8b → L8c).
- Context use per agent was 170–345k tokens against briefs of 130–160k; page steps run highest. Split anything with
  both engine and page, and keep page briefs narrow.
- Watchdog: a `CronCreate` job at `7,37 * * * *` (agent-workflow.md); set it up again when work resumes.

## Agreements with the FFT plan (branch `fft`, worktree `E:\repos\yotasage-fft`)

The FFT plan's coordinator is now the session with inbox `uds:\\.\pipe\LOCAL\cc-msg-b39ecbdaf751b50ab0cf29817665d918`
(`yotasage-github-io-30`; earlier `-bf`). Its side is written in `E:\repos\yotasage-fft\docs\fft\coordinator.md`.

- **Backlog ids:** `inl-dnl` uses up to BL299 (next free BL299), then **BL400–BL499**; `fft` uses BL300–BL399. When
  passing BL299, write "inl-dnl continues at BL400–BL499" into `docs/BACKLOG.md`'s next-free line. At the merge, the
  next-free line conflicts; whoever merges second keeps the higher number.
- **Studio tokens (FFT step U1c):** `fft` moves the tokens to `styles/StudioTokens.module.css` (`.studioRoot`, the
  `--pl-*` names kept); `styles/PlotterTokens.module.css` stays as a shim (`.plotterRoot` composes `studioRoot`), so
  `pages/inl-dnl/main.tsx` needs no change. `inl-dnl` has not changed `PlotterTokens.module.css`; it has changed
  `scripts/harness/plotter/check-tokens.mjs` (the filter `/^(?:Plotter|Inl).*\.module\.css$/`); `fft` keeps `Inl*`
  in the checked set, so the merge conflict there stays small.
  Done on `fft` in U1c-1 (a56980e, 2026-12-08): `StudioTokens.module.css` is new (one new token `--pl-scrim-faint`),
  `PlotterTokens.module.css` is the composes shim, and `check-tokens.mjs` and `scripts/check-repo.mjs` check
  `Plotter*`, `Inl*` and `Fft*` styles against StudioTokens. **At the merge, resolve the filter conflict by keeping
  `Plotter|Inl|Fft`.** `lib/plotter/shellLayout.ts` and `useShellLayout.ts` take an optional layout spec whose default
  is the plotter's.
- **Plotter scene (FFT step U2a):** `fft` will message before it touches `lib/plotter/scene/`. `inl-dnl` moved
  `fontCss`/`SceneFont` to `lib/plotter/scene/font.ts` in L6b (figure.ts re-exports them; import lines in canvas.ts,
  svg.ts, list.ts).
- **Shared DSP:** `lib/dsp/` (FFT, windows, IEEE 1057 sine fit `lib/dsp/tone.ts`, metrics) is on `fft` only, not
  on `main`.
- **Reader bug BL300** (on `fft`): `lib/waveforms`' delimited readers read space-separated decimal-comma numbers as
  comma-delimited; confirmed on our path in L12a (our BL294 points to it). `lib/waveforms` is unchanged on `inl-dnl`.

## Open with the owner

- The DAC's full scale (for the ideal line and the gain error); the page asks for bits and full scale meanwhile.
- Whether and when `inl-dnl` is merged into `main` (not asked yet; the owner merged the plotter run themselves).
- Breadboard (CLAUDE.md "Waiting on"): ask again about a reminder to Fritzing from 2026-12-14.
