# INL & DNL analyser: plan

| | |
|---|---|
| Page | `/inl-dnl/main` (`pages/inl-dnl/main.tsx`), built; card on the main page, OG image `public/og/inl-dnl.png` |
| Branch | `inl-dnl`, from `main` at `b2d0858` (2026-12-07), merged into `main` at `4f313904` (2026-12-09, owner: "fine to merge what we have so far"). Phase 7 on `inl-dnl-2` from that commit. Phases 9 and 10 (R27, R28) on `inl-dnl-3` from `main` at `bac1b60d` (2026-12-10), in the worktree `E:\repos\yotasage-inl`. One commit per step, explicit paths, no push |
| Written | 2026-12-07 by the coordinator (Claude Code) from the owner's request of the same day and a first look at the owner's logs `A0.CSV` and `B0.CSV` ([test-files.md](test-files.md)). Modelled on `docs/plotter/` |
| Status | L0–L15 and R1 done 2026-12-08 (see "State at the end of the plan"); **phase 5 (studio rework, R13–R16) done 2026-12-09** (V0–V6b, see "State at the end of phase 5" in plan-done.md), then V6c (the one-code charts' selector) and V6d (B-JS back under budget, 114.6 kB) after the owner's test of R1; **phase 6 (the headline strip, R17) done 2026-12-09** (H0–H3, see "State at the end of phase 6" in plan-done.md). Merged into `main` 2026-12-09 after the owner's test; **phase 7 (theory tab, contrast, drag zoom, trace inspector, figure export; R18–R22) done 2026-12-09** on `inl-dnl-2` (P0–P7, see "State at the end of phase 7" in plan-done.md); **phase 8 (the studio tools' common layout; R23, R25, R26) done 2026-12-10** (W0–W6, W3b, W4a–W4d and W5a–W5d added on the way; see "State at the end of phase 8"). Every step's state is in "Phases and status"; details in [milestones.md](milestones.md), each step's results in its `notes-<step>.md` |

**How to read this set.** What the owner asked for is a requirement (R1–R10). A decision is **Approved** (the owner
said so), **Chosen** (the coordinator chose the recommended option so the work does not stop, the owner may overrule
it, see [decisions.md](decisions.md)) or **Proposed** (waits for a step's research). Facts carry a label: **Measured**
(computed from the owner's files or the code on the date given), **General knowledge** (confirm in the named step
before relying on it).

## Goal

A static-linearity tool that an engineer chooses over a Python script, MATLAB or Excel for INL and DNL, because it is
faster to a right answer and shows more:

1. **It finds everything itself.** Open a multi-day log of a stepped test (one file or many), and the steps, their
   settling, the levels, the runs of the staircase and the codes are found without settings; every automatic choice
   is shown with its value and can be changed (no forced modes, CLAUDE.md).
2. **It uses all the data and says how sure it is.** Every visit of a code anywhere in the chosen part of the log is
   pooled, the uncertainty of each INL and DNL value is shown, and drift between runs is visible, not averaged away
   unseen.
3. **It is a polished, fast program.** Opening the owner's two 3.4 MB logs gives INL and DNL in about a second;
   multi-million-sample logs show progress and time left ([performance.md](performance.md)); the result exports as
   publication-ready figures, tables and a report.

## Owner requirements (2026-12-07)

| ID | Requirement | Planned in |
|---|---|---|
| R1 | Auto-detect the steps | L2 |
| R2 | Offer filtering along the steps (which samples of a step count, outliers, per-step averaging, which steps count) | L2, L7 |
| R3 | A staircase that repeats over days: consider all measurements of each level over all samples and days, even when a level's samples are not continuous (e.g. 10 min per step, back to that step later) | L3, L4 |
| R4 | Alternatively show the difference in INL between staircase runs (one of several such alternatives) | L4, L8 |
| R5 | Let the user choose which part of the full log to consider | L1, L6 |
| R6 | Logs across several files (`A0`, `A1`, … continue `A0`; `B0`, `B1`, … continue `B0`) | L1, L6 |
| R7 | Test with the owner's `A0.CSV` and `B0.CSV` in `E:\OneDrive - NTNU\MEAS` | every step's harness check |
| R8 | Plan and implement every addition that makes this a really useful tool | phases 3–4, [research.md](research.md) |
| R9 | The same treatment as the plotter: research, decisions, budgets, design, UX, security, module maps, harness, benchmark | this set |
| R10 | Site rules: every wait shown with progress and time left; no forced modes; files never leave the device; phone width; EN and NB | every page step |
| R11 | Differential pairs: two logs marked as P and N of one DAC; INL/DNL of P, N and the differential (default for a pair), the common mode against code; visits paired by time, "matched in time" by default, "pooled separately" as the alternative (owner, 2026-12-07) | L3, L4, L7, L8 |
| R12 | Meter clocks differ: an automatic clock offset between logs of one staircase, found by matching edges, shown as a chip with its value, editable, undoable (owner, 2026-12-07) | L3, L6, L7 |
| R13 | Theory in a panel or tab of its own, as the FFT tool does (its D22), not below the tool (owner, 2026-12-08, after testing R1) | V1d |
| R14 | The tool is not just a plotter: the plot shares the screen with the measurements and FoMs, and at least the most common values show at once, without scrolling (owner, 2026-12-08) | V1a–V1c |
| R15 | With a differential pair defined, the main plot shows the sweep as the differential signal (owner, 2026-12-08) | V2a–V2b |
| R16 | Plotting as in the plotter: zoom and pan, annotations, each trace shown or hidden in every plot, trace colours, "and so on" (owner, 2026-12-08) | V3a–V5b |
| R17 | A configurable headline strip of the most common figures above the chart, in large type readable from a distance, each tile a pointer to its row in the Results rail (one home), with Customize…, pins, units, presets by application, limits with pass/fail, a meter view, compare to a reference and collapse, kept and undoable; the same as the FFT tool's (owner, 2026-12-09, relayed by the FFT coordinator; confirmed "yes, go ahead with phase 6 after V6b") | H0–H3 |
| R18 | Theory as a tab in the header, as the site's other tools have it, not the narrow panel over the rail (owner, 2026-12-09, after testing phases 5 and 6: "the theory sidebar is just too narrow"; amends R13 and D33) | P3 (D49) |
| R19 | Enough contrast on the buttons that collapse and show the side panels and on the headline strip's figures (owner, 2026-12-09: "almost not possible to see properly") | P1 (D50) |
| R20 | Zoom by dragging on the chart, as the plotter does (owner, 2026-12-09) | P4 (D51) |
| R21 | A trace inspector as the plotter has: a trace's properties opened from the left panel, with a freely chosen colour and its other looks, not a click that steps to the next colour (owner, 2026-12-09) | P5a, P5b (D52, D53) |
| R22 | Export every chart as a figure, the Python code that draws it, and presets for publications (owner, 2026-12-09) | P6a–P6c (D54, D55) |
| R23 | A trace or log opens in the inspector by a click on its row (the box with its colour square), not by the colour square (owner, 2026-12-10, after testing phase 7) | Phase 8: W2, then W4b and W5b (D58) |
| R24 | "Figure for publication…" is far from what the owner wanted; to be taken up again later, after the owner says what they want (owner, 2026-12-10). Until then the dialog stays as built in P6c-2 | Answered by R28 (2026-12-10) |
| R25 | The chart toolbar's buttons (from Select to the chart's export) stay in one place for every chart kind, instead of left on some and right on others (owner, 2026-12-10) | Phase 8: W1 (D57) |
| R26 | The left side panel with the plotter's trace and data views (with a clear way to remove a trace or log) and the inspector in the right side panel, as the plotter has them, so every studio tool keeps the same things in the same place: "the INL/DNL tool is basically a plotter, but specialized. The same goes for the FFT tool" (owner, 2026-12-10) | Phase 8, with the FFT plan: W3–W5b (D59–D64) |
| R27 | Figures and plots in the theory that show what each part of it talks about: "a page full of text and equations is not easy to understand for everyone, but a mix of text and images / plots is easier to tackle" (owner, 2026-12-10) | Phase 9: T0… ([milestones-6.md](milestones-6.md)) |
| R28 | An **Export** tab beside Analyser and Theory for exporting the tool's plots: a preview, customisation and presets; SVG, PNG, JPG, PDF, Python code, maybe TikZ and more formats; the visitor chooses which plot and data to work with there, **independent of what the Analyser tab shows**. Today's exports are "too messy and limited", and keeping export inside the Analyser puts too much into one tool, so it moves out (owner, 2026-12-10; answers R24) | Phase 10: E0… ([milestones-7.md](milestones-7.md)) |

## Ground rules (CLAUDE.md applied to this tool)

- **Static export, no server.** Everything runs in the browser, heavy work in a Web Worker.
- **Files never leave the device.** No uploads, analytics or third-party requests; the harness checks that the page
  makes no request outside the site.
- **Self-hosted assets only**; a **licence check** for every new dependency; every new library goes on `/licenses`.
  The plan expects no new site dependency (readers come from `lib/waveforms/`, PDF export from the `@cantoo/pdf-lib`
  the site already has, `^2.11.1` in package.json: confirmed by L0).
- **Site rules:** `components/PageHead.tsx`, the home link, the site footer, a home card (`lib/ui/toolCatalog.ts`) with
  an icon (`components/Home/ToolIcon.tsx`), an Open Graph image in `public/og/`, EN/NB text with parity
  (`check:repo`), the site's themes (Light, Dark, High Contrast), phone width. The look is the plotter's studio
  design language, not Design System v2 (D14, owner, 2026-12-07).
- **Text in EN and NB** in `lib/ui/i18n/inl*.ts`, split into parts before any reaches 40 kB.
- **Size.** No file over 40 kB, docs included.
- **Where things go.** `lib/inl/` (framework-free engine), `lib/inl/worker/` (worker and protocol),
  `components/Inl/`, `styles/Inl*.module.css`, `scripts/harness/inl/` (own `package.json`, `node_modules` ignored),
  `docs/inl-dnl/`. Readers stay in `lib/waveforms/` (shared with the plotter and the FFT tool); a reader change there
  runs the plotter's unit tests too.
- **Verify** with `npm run verify` and the tool's harness (`npm run check`, later `npm run ui`) before a step is done.
- **Test files.** The owner's logs are read where they are, by exact path, never copied into the repo and never
  searched for (no listing of OneDrive folders: read `A0.CSV`, `B0.CSV` and, when they exist, `A1.CSV`, `B1.CSV`, …
  by name). Generated fixtures (`lib/inl/synth.ts`) are the required set; the owner's files are an extra that the
  harness skips with a note where they are missing.
- **Ports.** Dev `3000` (CLAUDE.md); the harness's `next start` uses `3028` (3020–3027 are taken; the FFT plan's
  harness uses 3029 and its dev server 3030).
- **Commits.** One per step on `inl-dnl`, explicit paths, no push, one paragraph of tagged sentences (`ADDED:`,
  `CHANGED:`, `FIXED:`, `REMOVED:`, `UPDATED:`), ending with the Co-Authored-By line.
- **The owner does not review code or run checks.** Quality comes from tests against known answers (synthetic logs
  with a known INL and DNL), independent computations (numpy in the harness) and measured budgets.
- **Do not stop at checkpoints** (owner, 2026-12-04): small questions are decided with the recommended option,
  recorded in decisions.md and raised in the progress message without halting the work.

## Owner answers (2026-12-07)

| Q | Question | Answer | Where it went |
|---|---|---|---|
| Q1 | What do `A` and `B` measure? | The positive and negative outputs of **one differential DAC** | D18 (pairs: P, N, differential, common mode), R11; L3, L4, L7, L8 |
| Q2 | Does the test script write a code log? | **No** | D6: code inference by level order is the main path; a time → code file moves to L12 |
| Q3 | Is the DMM on a fixed range? | **Auto range**; `Overrange` marks readings taken while the signal changed too fast | D11 stays (flagged readings left out by default); flags are edge hints (D7) |
| — | (owner's own finding) B's meter clock runs about 8 h 03 min ahead of A's | Confirmed by L0: 8 h 02 min 53 s, +1.8 ppm (test-files.md) | D19 (clock offset per log, automatic, shown, editable), R12; L3, L6 |
| — | (owner, later the same day) "A and B was logging at the exact same time, so we would have to try to compensate for the time difference somehow" | L0: from 15:15:45 (A clock) they did; B started 973 readings after A, clocks 8 h 02 min 53 s apart, no rate difference that matters (+1.8 ± 0.7 ppm), no missed readings | D19 (offset, rate when the fit shows one, residual shown; header clocks with a typed offset as the fallback) |
| — | (owner) The analyser uses the plotter's studio design language, not Design System v2 | Recorded | D14 Approved; design.md, ux.md, architecture.md §1, L6 |
| — | (owner) Shared DSP: the FFT plan's `lib/dsp/` (sine fit, tone metrics) | Recorded | L11 uses it once on main |
| — | (2026-12-08) The DAC's full scale? | "I do not know, assume a value based on the dataset" | D25: guessed from the data (6.25 V per output, 12.5 V differential), shown as assumed; step L13c |
| — | (2026-12-08) Merge `inl-dnl` into `main`? | Wait until the owner has tested it; when the work is done, leave a dev server open and give its port | R1 ends with `npm run dev` left running (port 3000) and no merge |

## Phases and status

Details and the "done when" of every step are in [milestones.md](milestones.md) (L0–R1) and [milestones-2.md](milestones-2.md) (phase 5), [milestones-3.md](milestones-3.md) (phase 6), [milestones-4.md](milestones-4.md) (phase 7), [milestones-5.md](milestones-5.md) (phase 8). The finished rows of phases 1–4 are in [plan-done.md](plan-done.md).

| Step | What | Status |
|---|---|---|
| L0–R1 | Phases 1–4: engine, page, more analysis, polish and release | **Done** 2026-12-08: every row in [plan-done.md](plan-done.md) |
| | **Phase 5: studio rework** (the owner's test of R1, 2026-12-08: R13–R16) | |
| V0 | Research: the studio layout (regions, the Results rail and which FoMs it shows, the Theory panel), the differential sweep, the charts as the plotter's figures, the interaction layer (zoom, pan, history, visibility, colours, annotations); splits V1–V6 | **Done** 2026-12-08: [notes-V0.md](notes-V0.md), D27–D37, the steps below in [milestones-2.md](milestones-2.md); the charts keep their display lists with a frame contract (D35), not the plotter's figure model; owner questions Q1–Q5 in the notes, defaults taken |
| V1a | Studio regions (page): Logs & Setup left (Logs + Inspector), the Results rail right with today's tiles, the overview as the stage's Sweep tab, `inl.layout.v2` | Done 2026-12-08 ([notes-V1a.md](notes-V1a.md)) |
| V1b | Tab strip (primary tabs, More ▾, Show ▾) and the toolbar's one source switch for chart and rail; ADC charts as tabs (page) | Done 2026-12-08 ([notes-V1b.md](notes-V1b.md)) |
| V1c | The Results rail: common and folded FoMs per source, missing codes, links to chart, code and theory, hints in the rail (page); the common values without scrolling at 1280×800 and up | Done 2026-12-08 ([notes-V1c.md](notes-V1c.md)) |
| V1d | Theory as a panel over the rail; narrow and phone (headline strip, sheets); the inventory area (page) | Done 2026-12-08 ([notes-V1d.md](notes-V1d.md)) |
| V2a | Differential sweep (engine): `pair:diff`/`pair:cm` log views matched in time, `worker/coreOverview.ts`, B-SWEEP | Done 2026-12-08 ([notes-V2.md](notes-V2.md)) |
| V2b | Differential sweep (page): with a pair, the Sweep tab draws A − B, with P, N and CM as traces that can be shown | Done 2026-12-08 ([notes-V2.md](notes-V2.md)) |
| V3a | Charts on a frame (engine): `lib/inl/plot/frame.ts`, `legend.ts`; results, ADC and architecture charts with views, styles and named traces | Done 2026-12-08 ([notes-V3a.md](notes-V3a.md)) |
| V3b | Charts on a frame (engine): compare (split), noise, drift and the Sweep's lanes | Done 2026-12-08 ([notes-V3b.md](notes-V3b.md)) |
| V4a | Views and plot state (engine): `view.ts` (zoom, pan, box, fit, history), `plotState.ts` (session, link, kept settings, undo labels) | Done 2026-12-08 ([notes-V4a.md](notes-V4a.md)) |
| V4b-1 | Views on every chart (page): zoom, pan, box zoom, fit, Y fit, Back/Forward, the modifier wheel and hint, tools V/H/Z, keys, touch; the Sweep zoomed through the worker; area `plotview`; B-PAN | Done 2026-12-08 ([notes-V4b-1.md](notes-V4b-1.md)) |
| V4b-2 | Looks (page): stable trace ids and names, the legend in the canvas (hide, colour, drag), Traces ▾, the look undo, session, link and kept settings; exports as on screen | Done 2026-12-08 ([notes-V4b-2.md](notes-V4b-2.md)) |
| V5a | Annotations (engine): text, arrow and a marker on a code, drawn and hit-tested, in the plot state | Done 2026-12-09 ([notes-V5a.md](notes-V5a.md)) |
| V5b | Annotations (page): tools, editor, drag, delete, undo, in exports and the report | Done 2026-12-09 ([notes-V5b.md](notes-V5b.md)) |
| V6a | Polish (page): the faults seen in V4b-2 and V5b shots (phone tab strip, the Sweep's two Traces controls and its wrapping zoom row, the hover readout over the legend, long legends BL430), docs (module maps, design.md, ux.md, howto.md, the status note) | Done 2026-12-09 ([notes-V6a.md](notes-V6a.md)) |
| V6b | Final check: every area of `npm run ui` on the new layout, shots in Light, Dark and High Contrast at 1440, 1280, 1024 and 390 in EN and NB looked at through contact sheets, B-JS and B-OWNER, the R14 no-scroll check and the inventory area | Done 2026-12-09 ([notes-V6b.md](notes-V6b.md)): 30 shots in nine contact sheets (area `shots`), the phone chart filling the stage, whole headline labels, status chips with an ellipsis, a readable More ▾ and × fixed; BL436–BL437; whole `npm run ui` 888 PASS. **B-JS fails**: 200.7 kB gzip of 120 (112.8 at L10, not measured since), left for a step of its own (BL438) |
| V6c | One-code charts (page, owner 2026-12-09: on Drift "it is not clear and easy to change which code is plotted"): a code selector in the head of Drift, Averaging and Auxiliary (◀ ▶, a typed code, Drift's "Largest spread"), a title saying why that code shows, Page Up/Down; the same pick as INL/DNL | Done 2026-12-09 |
| V6d | B-JS back under 120 kB gzip (200.7 kB at V6b, BL438): code the first view does not need loaded on first use, a check that fails when B-JS is passed | Done 2026-12-09 ([notes-V6d.md](notes-V6d.md)): B-JS 114.6 kB gzip (202.6 at the start), checked by area `bjs`; B-SETTING unchanged since R1 by an A/B |
| | **Phase 6: the headline strip** (R17, owner 2026-12-09; [headline-spec.md](headline-spec.md), D40–D46) | |
| H0 | Research and decisions: every rail row as a tile, presets, the config's homes, compare, meter view, collapse, the layout against D39, the chunk, the one-home check, the differences from the FFT's spec | **Done** 2026-12-09 ([notes-H0.md](notes-H0.md)): 23 figures (16 DAC, 13 ADC), presets DAC static, ADC static (five: no ADC gain), Production; D39 cannot hold at 1440×900 with both panels (46.2 % with the strip), INL's numbers taken (D42); owner questions Q1–Q3 |
| H1 | The strip's model (engine): figures, presets, edits and undo words, units, limits, Δ to a reference, kept and session forms; unit tests | **Done** 2026-12-09 ([notes-H1.md](notes-H1.md), [modules-headline.md](modules-headline.md)): `lib/inl/headline/` (config, view, volt), every figure equals its row or is "—" with a reason on the pair, A, B and the three ADC tests; BL442–BL443 |
| H1b | ADC gain error (engine and rail row, D47, owner 2026-12-09): gain from the transition levels with its uncertainty, a numpy reference, the rail row, the figure on ADC logs, ADC static with six tiles | **Done** 2026-12-09 ([notes-H1b.md](notes-H1b.md)): `lib/inl/adc/gain.ts`, a stepped test's gain error on both lines against the full scale snapped from the data (D48), a histogram "–" with its reason; numpy within 2.6e-12; B-JS 116.8 kB; BL444–BL445 |
| H2a | The strip on the page at every width in its own chunk, tiles as pointers that flash their rows, collapse, the phone row (page) | **Done** 2026-12-09 ([notes-H2a.md](notes-H2a.md)): HeadlineSlot.tsx (first load) and HeadlineStrip.tsx (chunk `head`), area `headline`; D42 at 1440×900 46.3 / 51.4 / 61.5 %, 390×844 62.8 %; B-JS 117.9 kB; BL446 |
| H2b | Customize…, pins on rail rows, a tile's menu, units, limits with pass/fail (page) | **Done** 2026-12-09 ([notes-H2b.md](notes-H2b.md)): HeadlineEdit.tsx (part `headEdit`), pins and `headEdit` in the strip's chunk, the tiles in the undo edit, the session's `headline`; area `headline` (+ ui-headedit.mjs) and a11y; B-JS 118.9 kB; BL447–BL448 |
| H2c | Meter view, compare with a reference source (page) | **Done** 2026-12-09 ([notes-H2c.md](notes-H2c.md)): the meter view over the stage (`inl-headline-meter`, kept), "Compare with" in Customize… and the tile menu, Δ after the limit, the chip that clears it, short sub-lines and tiles sized to their text (nothing cut); area `headline` (+ ui-headmeter.mjs, 81 checks), B-JS 118.9 kB |
| H3 | Checks: area `headline` (one home, presets, D42 at every width), the whole `npm run ui`, B-JS, docs | **Done** 2026-12-09 ([notes-H3.md](notes-H3.md)): area `headhome` (one home: 112 strips, 1062 tiles, 620 presses in EN and NB; D42 at four sizes with seven tiles, a limit and a Δ; BL449 closed), a limit the value rounds onto shown with the digits that decide it; whole `npm run ui` 1320 PASS; B-JS 119.0 kB |
| | **Phase 7: the owner's test of phases 5 and 6** (R18–R22, 2026-12-09; branch `inl-dnl-2`; [milestones-4.md](milestones-4.md), [notes-P0.md](notes-P0.md), D49–D56) | |
| P0 | Research and decisions: the theory tab (R18), the contrast faults measured (R19), the plotter's drag zoom against `lib/inl/plot/view.ts` (R20), a trace inspector reusing the plotter's parts where the display lists allow (R21), figure export, Python code and publication presets reusing the plotter's (R22); B-JS room; splits the steps | **Done** 2026-12-09 ([notes-P0.md](notes-P0.md), D49–D56 in [decisions-2.md](decisions-2.md), steps in [milestones-4.md](milestones-4.md)): the theory tab as the FFT's U7 (five differences listed); the pressed panel and headline toggles measured at 1.20 / 1.30 / 1.28:1 (Light / Dark / HC), the headline's figures all ≥ 4.8:1; right-drag zoom everywhere and left-drag in Select but on the Sweep; the trace inspector in the left Inspector; Python per chart kind with the plotter's presets (Python 3.14 with matplotlib here); B-JS room by BL440 first; owner questions Q1–Q5 with defaults |
| P1 | Contrast of the panel, headline and fullscreen toggles and the checked view tools in INL's own CSS; area `contrast` in three themes (page, D50) | Done 2026-12-09: pressed toggles 1.20 / 1.30 / 1.28 → 5.28 / 5.88 / 12.93:1 with an accent border ([notes-P1.md](notes-P1.md)) |
| P2 | Room under B-JS: the notes' code loaded on first use (BL440), B-JS ≤ 114 kB (page, D56) | Done 2026-12-09: the part `notes` behind a thin first-load hook, B-JS 119.0 → 113.0 kB ([notes-P2.md](notes-P2.md)) |
| P3 | Theory as a tab: centred "Analyser · Theory" in the title bar (also on a phone), a full-width view with contents, links and Back returning with the focus, the analyser kept; `#theory` and the session (page, D49) | Done 2026-12-09: the tab, TheoryTab.tsx and useTheoryTab.ts in place of the panel, B-JS 115.1 kB ([notes-P3.md](notes-P3.md)) |
| P4 | Drag zoom: right-drag everywhere, left-drag in Select on every chart but the Sweep, axis-strip pan; `dragZoomAxes` checked against the plotter (engine and page, D51) | Done 2026-12-09: [notes-P4.md](notes-P4.md) |
| P5a | Trace looks (engine): width, dash, markers, opacity, name per trace; the log-wide kind `*`; hex log colours; forms and undo labels (D53) | Done 2026-12-09: [notes-P5a.md](notes-P5a.md) |
| P5b | The trace inspector (page): the Inspector's Trace section opened from Logs, the legend and Traces ▾, in its own part (D52) | Done 2026-12-09: [notes-P5b.md](notes-P5b.md) |
| P6a | Python figures (engine): `PyFigure`, the matplotlib writer with presets, Transfer, INL, DNL, histogram and ADC; `check-py.mjs` runs the scripts (D55) | Done 2026-12-09: [notes-P6a.md](notes-P6a.md) |
| P6b-1 | Python for compare, noise, bits, averaging, drift, auxiliary and the Sweep; P6a's faults (Default text, legends over data, notes outside the axes) (engine, D55) | Done 2026-12-09: [notes-P6b-1.md](notes-P6b-1.md) |
| P6b-2 | PNG, SVG and PDF at a preset's size, text and lines (engine, D54) | Done 2026-12-09: [notes-P6b-2.md](notes-P6b-2.md) |
| P6c-1 | Room under B-JS for the dialog: looks' drawing and the Export menu's items loaded on first use (page, D56) | Done 2026-12-09: [notes-P6c-1.md](notes-P6c-1.md) |
| P6c-2 | The export dialog "Figure for publication…" with the plotter's preset fields, preview, PNG/SVG/PDF/Python/ZIP and Copy Python (page, D54) | Done 2026-12-09: [notes-P6c-2.md](notes-P6c-2.md) |
| P7 | Checks: the whole `npm run ui`, area `shots` with the new parts, `contrast`, B-JS, `npm run verify`, docs and the state of phase 7 | Done 2026-12-09: the leader rule flipped (dashed in place, solid dragged; also in the Python figure), the dialog's subtitle in the chart's words, `npm run ui` 1501 PASS, B-JS 116.6 kB, shots sheets 11–19 looked at ([notes-P7.md](notes-P7.md)) |
| | **Phase 8: the studio tools' common layout** (R23, R25, R26, 2026-12-10; branch `inl-dnl-2`; [milestones-5.md](milestones-5.md), [notes-W0.md](notes-W0.md), D57–D64) | |
| W0 | Phase 8 research (R23, R25, R26; with the FFT plan): the plotter's left trace and data views and right inspector against this tool's Logs, Inspector and Results rail; the chart toolbar in one place; a row's click opens the inspector; a log removed; the steps W1… in milestones-5.md and decisions D57 on | **Done** 2026-12-10 ([notes-W0.md](notes-W0.md)): the view tools in the toolbar row; Data and Traces tabs left, Results and Inspector tabs right; remove as a grouping edit with undo; one shared seam (the Inspector's frame and `Section`) made here, agreed with the FFT; five owner questions with defaults |
| W1 | The view tools and the chart's export in one fixed group of the toolbar row, Undo and Redo at its right end (page, D57) | **Done** 2026-12-10 ([notes-W1.md](notes-W1.md)): the toolbar is the plotter's (its classes, groups, order, icons and pressed look), the view tools in the same place on every tab (0.00 px apart), a phone's second toolbar line and one-line strip; BL450 fixed in the shared `.on` |
| W2 | A press on a log's or the pair's box opens it in the Inspector; the swatch a plain mark (page, D58) | **Done** 2026-12-10 ([notes-W2.md](notes-W2.md)): a press on a log's card (name, empty space, mark) or the pair's box opens it in the Inspector with no undo entry; the swatch is a plain mark |
| W3 | Remove a log or a file: the grouping edit `remove`, session, settings rules, unit tests (engine, D59) | **Done** 2026-12-10 ([notes-W3.md](notes-W3.md)): `{ kind: 'remove', parts }` applied last, parts held until Close all, `LogsPayload.removed`, `withoutRemoved` for W5a; core.ts 38 300 B |
| W3b | The plotter's Undo of "Remove file" brings the dataset back (BL462; plotter file, the owner's rule that the studio tools work as one) | **Done** 2026-12-10 ([notes-W3b.md](notes-W3b.md)): the removed dataset held by its entry's label (lib/plotter/heldDatasets.ts) and kept in the core until the entry leaves the history; history.ts unchanged; harness area `undoremove` |
| W4a | The shared seam: `Section`'s title and test id, `InspectorFrame` (plotter files, after the FFT agrees; D63) | **Done** 2026-12-10 ([notes-W4a.md](notes-W4a.md)): `InspectorFrame` in inspector/Frame.tsx draws the plotter's rail and head with its words, test ids and chevrons passed in; the plotter's DOM and the frame's computed style unchanged in 5 states (seam-dom.mjs); B-JS +0.18 kB, over the ±0.1 bar (notes) |
| W4b-1 | The right panel's tabs Results and Inspector, the Inspector in the shared frame with its head and targets, `inl.layout.v3`, the widths, the phone bar and sheet (page, D61, D62) | **Done** 2026-12-10 ([notes-W4b-1.md](notes-W4b-1.md)): tabs `inl-right-tab-results|inspector`, the Inspector in `InspectorFrame` ("Log · A", × to Analysis), Logs alone on the left, `inl.layout.v3`, the 38 px rail, the phone's Inspector sheet; the Test section in the part `setup`; B-JS 116.9 kB |
| W4b-2 | The Inspector as the lazy part `inspector`, prefetched at idle, its wait in the tab; B-JS back to ≤ 115.8 kB (page, D64) | Done 2026-12-10: part `inspector`, sections in the plotter's `Section`, one head; B-JS 115.4 kB ([notes-W4b-2.md](notes-W4b-2.md)) |
| W4c | The Inspector's fields in the plotter's rows, label left and control right, through the shared `Field` and `Row` (page, BL467, the owner's rule that the studio tools look as one) | Done 2026-12-10: every field in the plotter's row (`Line` and `Facts` of SettingFields.tsx on the plotter's classes, `Field`/`Row` for the colour, scope and buttons); B-JS 115.5 kB ([notes-W4c.md](notes-W4c.md)) |
| W4d | The Inspector's choices as the plotter's `PlSelect` and its buttons in the plotter's `toolBtn` look (page, BL468, the owner's rule that the studio tools look as one) | Done 2026-12-10: every choice the plotter's `PlSelect` (`Pick` of SettingFields.tsx), the buttons its `toolBtn` look; the harness's `pickChoice`; whole `npm run ui` 1574 PASS, 0 FAIL; B-JS 115.5 kB ([notes-W4d.md](notes-W4d.md)) |
| W5a | The left panel's tabs Data and Traces; the Data tab with remove by button, menu and Delete (page, D59, D60) | Done 2026-12-10: LeftPanel.tsx's tabs Data · Traces in the right tabs' look; remove by the trash button, the ⋯ menu, the part's menu and Delete, one undo entry each, the status line's words with Ctrl+Z, W3's view for the analysis and the headline; the last log gives the start view; the pair block and log cards in the lazy part `logs` (LogCards.tsx); area `remove` 30 PASS; whole `npm run ui` 1603 PASS, 0 FAIL; B-JS 114.3 kB ([notes-W5a.md](notes-W5a.md)) |
| W5b | The Traces tab: the shown chart's traces, the toolbar's Traces opening it (page, D60) | Done 2026-12-10: the Traces tab lists the shown chart's traces in the plotter's trace rows (eye with Alt-click solo, mark, name, inspect; a row's press opens the Inspector), following the chart kind, in the new part `traces` (TracesRows.tsx); the toolbar's Traces button (TracesButton.tsx) and the legend's "+ n more" open and focus it (a phone: the Data sheet at Traces); colour through the Inspector; areas plotlooks, plotview, parts, a11y, studio through the tab; whole `npm run ui` 1613 PASS, 0 FAIL; B-JS 114.6 kB ([notes-W5b.md](notes-W5b.md)); BL471 left |
| W5c | The Data tab's Paste, Example and recent logs, and the focus after a remove (page, BL470, D60) | Done 2026-12-10: Open files, Paste and Example in a row in the Data tab, the recent logs there while nothing is open (RecentLogs per place, `inl-data-mem…` ids); the focus after a remove on the next row (or the one before; a file's on the next file's ⋯), after the last log on Open files; areas remove and memory extended; whole `npm run ui` 1623 PASS, 0 FAIL; B-JS 115.9 kB ([notes-W5c.md](notes-W5c.md)); BL472 left |
| W5d | One copy of the recent logs with nothing open; files opened again after every log was removed group as if the removed parts were not open (engine and page, BL472) | Done 2026-12-10: the recent logs once on the page, in the Data tab while it is on screen, else in the start area; a remove keeps the other parts held then (`open`), and files opened after it group without its parts under the next free names (D65: the example again gives A (2) and B (2) of two files each); areas remove and memory extended; whole `npm run ui` 1629 PASS, 0 FAIL; B-JS 116.0 kB ([notes-W5d.md](notes-W5d.md)) |
| W6 | Checks: the whole `npm run ui`, shots of the new layout, contrast, B-JS, `npm run verify`, docs and the state of phase 8 | Done 2026-12-10: sheets 20–32 (ui-shots-w6.mjs; Data, Traces, Results and the Inspector with a log, the pair and a trace, the toolbar, three themes, 1440/1024/390, EN and NB) looked at; area contrast over the new parts (ui-contrast-w6.mjs; text ≥ 4.93:1; BL473 the chosen tab and the field boundaries, the plotter's look); whole `npm run ui` 1630 PASS, 0 FAIL; B-JS 116.1 kB; verify; howto, ux, design, the status note ([notes-W6.md](notes-W6.md)); BL473, BL474 |
| W7 | The studio's shared controls at 3:1 (chosen panel tab, fields, choices) and long choices readable (plotter files, BL473, BL474; agreed with the FFT) | Done 2026-12-10: the chosen panel tab ringed inside in the accent (INL 5.63 / 6.90 / 14.78:1, was 1.09–1.12), fields' and choices' borders 3:1 or more (Light 3.59, Dark 4.06, was 1.34–1.86; HC unchanged) through `var(--pl-line-control, …)` with no token changed, `PlSelect` titled with its value; area contrast checks them (no NOTE); whole `npm run ui` 1630 PASS, 0 FAIL; plotter areas 96 PASS, 2 NOTE; plotter B-JS 277.82 kB unchanged ([notes-W7.md](notes-W7.md)) |
| | **Phase 9: figures in the theory** (R27, 2026-12-10; branch `inl-dnl-3`; [milestones-6.md](milestones-6.md), [notes-T0.md](notes-T0.md), D66–D72). Order T1a → T2 → T3 → T1b → T4 → T5 → T6 | |
| T0 | Research and decisions: twenty figures ranked by how much they help, inline SVG by React, data from `lib/inl/theory/`, two interactive figures, numbering, checks | **Done** 2026-12-10 ([notes-T0.md](notes-T0.md), D66–D72, BL475–BL479) |
| T1a | The figure frame and the data of ranks 1–10 (engine, D69) | |
| T2 | The kit, the numbering and the figures of ranks 1–3, harness area `theoryfig` (page) | |
| T3 | The figures of ranks 4–8 (page) | |
| T1b | The data of ranks 11–20 (engine) | |
| T4 | The figures of ranks 9–14 (page) | |
| T5 | The figures of ranks 15–20 (page) | |
| T6 | Checks and docs, the state of phase 9 | |
| | **Phase 10: the Export tab** (R28, 2026-12-10; branch `inl-dnl-3`; [milestones-7.md](milestones-7.md), [notes-E0.md](notes-E0.md), D80–D95) | |
| E0 | Research and decisions: the tab's layout, its own state, presets, formats (SVG, PNG, JPG, PDF, Python, TikZ, CSV, batch ZIP), the clipboard, what leaves the Analyser, the shared studio kit | **Done** 2026-12-10 ([notes-E0.md](notes-E0.md), D80–D95, BL485–BL495) |
| E1 | The Export model `ExportDoc` (engine) | **Done** 2026-12-10: `lib/inl/exportTab/` (doc, undo, presets, palettes and the colour-blind check, names, forms, catalogue), 39 unit tests ([notes-E1.md](notes-E1.md)) |
| E2a | Chart inputs from the session: results, ADC and the report (engine) | |
| E2b | Chart inputs from the session: comparisons, architecture, drift and the Sweep (engine) | |
| E3 | The look on every figure (engine) | |
| E4a | TikZ/pgfplots (engine) | |
| E4b | JPG, CSV of the plotted data, one PDF and the batch (engine) | |
| E5a | The tab, the Figures list and the preview (page) | |
| E5b | The settings: Figure and Look, presets, undo, session (page) | |
| E5c | Files, the clipboard, the code views and the phone (page) | |
| E6 | Out of the Analyser: the dialog and menus removed, the chart's button opens the tab (page) | |
| E7 | Checks and docs, the state of phase 10 | |

**State at the end of the plan** (2026-12-08, R1): moved to [plan-done.md](plan-done.md).

**State at the end of phase 8** (2026-12-10, W6). The owner's test of phase 7 asked for R23, R25 and R26; every step
W0–W7 is done on `inl-dnl-2` (W3b, W4a–W4d, W5a–W5d and W7 added on the way). **W1** (D57): the view tools (Back,
Forward, Select, Pan, Zoom box, Notes ▾, Fit, Traces, the chart's export) are one fixed group of the toolbar row on
every tab, a second line on a phone. **W2** (D58): a press on a log's, the pair's or a trace's row opens it in the
Inspector. **W3** (D59): the grouping edit `remove`, held until Close all; **W3b** (BL462): the plotter's Undo of
"Remove file" brings the dataset back. **W4a** (D63): the one shared seam, `InspectorFrame` and `Section`'s title and
test id. **W4b–W4d** (D61, D62, D64, BL466–BL468): the right panel's tabs Results · Inspector, the Inspector in the
plotter's frame, rows, `PlSelect` and buttons as the lazy part `inspector`. **W5a–W5d** (D59, D60, D65, BL470,
BL472): the left panel's tabs Data · Traces, remove by trash, menu or Delete with one undo entry and the focus kept,
Open files · Paste · Example and the recent logs once on the page, the Traces tab in the plotter's trace rows, and
files opened after a remove grouped as if the removed parts were not open. **W6**: shots 20–32 of the new layout and
contrast over its parts. **Checks at the end**: the whole `npm run ui` 1630 PASS, 0 FAIL, area `shots` (sheets 20–32, 301
checks) looked at, area `contrast` over the new parts (text ≥ 4.93:1), B-JS 116.1 kB of 120 (D64), `npm run verify` (its four timing tests of the plotter, failed once under load, pass alone; check:repo and build:export then run on their own).
**Plotter files changed in the phase** (`git diff --stat 4f313904..HEAD`): W1's `.on` in
styles/PlotterToolbar.module.css; W3b's components/Plotter/usePlotterData.ts, usePlotterController.ts,
usePlotterSession.ts and lib/plotter/heldDatasets.ts (with its test); W4a's components/Plotter/Inspector.tsx,
inspector/Field.tsx, the new inspector/Frame.tsx and styles/PlotterInspector.module.css; the FFT coordinator was told
of each. **Waiting for the owner**: their test of phase 8, then pushing `main` and merging `inl-dnl-2` (asked, not
answered); R24, the "Figure for publication…" dialog, until they say what they want; P0's questions Q1, Q2, Q4 and Q5
([notes-P0.md](notes-P0.md) §8, defaults taken; Q3 superseded by D58); whether the undo labels in lower case ("remove
log B", as every other undo label of the page) are fine. notes-W0.md §7's five questions were answered on 2026-12-10
(yes to all five defaults). What is left from phase 8 is in `docs/backlog/inl-dnl-2.md`: BL463 (free a removed log's
readings), BL464 (a shared studio kit), BL465 (the plotter's keys without a frame), BL469 (the native selects outside
the Inspector), BL471 (the Traces tab's notes); W6's BL473 (the chosen tab and the field boundaries under 3:1) and
BL474 (`PlSelect`'s cut value without a title) were fixed by W7 in the plotter's shared look.

**State at the end of phase 7** (2026-12-09, P7), **of phase 6** (2026-12-09, H3) and **of phase 5** (2026-12-09, V6b): moved to [plan-done.md](plan-done.md).

## How a step is run

Follow [docs/agent-workflow.md](../agent-workflow.md):

- The main session is the coordinator. One step agent at a time, with the watchdog the workflow describes.
- **Phases 9 and 10: two step agents at a time** (owner, 2026-12-10: "You may use up to 2 agents at a time"): phase 9
  on `inl-dnl-3` in `E:/repos/yotasage-inl`, phase 10 on `inl-dnl-export` (from `inl-dnl-3` at the research commit)
  in its own worktree `E:/repos/yotasage-inl-export`, so their tests, builds and harness runs never share a tree. Harness
  ports: 3028 for phase 9, 3029 for phase 10. Each agent sets only its own phase's rows; the coordinator merges
  `inl-dnl-export` into `inl-dnl-3` and resolves the shared docs (modules maps, plan.md).
- Heavy steps split into research (a `notes-<step>.md` under 10k tokens), code (a fresh agent from the brief and the
  notes) and check. Engine and page are separate steps; page steps get less than seems to fit.
- Each step stays under about 200k tokens of context. A brief names the files to read from the module map
  ([modules.md](modules.md)), never "read everything". Files over 40 kB are read in parts.
- Every step updates [modules.md](modules.md) for the files it adds, splits or removes, writes its
  `notes-<step>.md`, and sets its row above.
- Work left out of a step goes to `docs/backlog/inl-dnl.md` with the next free `BL<n>` from
  [docs/BACKLOG.md](../BACKLOG.md).

## Start here (prompt for a new session)

> Read `CLAUDE.md` and `docs/agent-workflow.md`, then `docs/inl-dnl/plan.md`, `decisions.md` and `milestones.md`,
> and the parts of `architecture.md`, `performance.md`, `ux.md`, `design.md` and `security.md` that the next step
> names. You are the coordinator, on the branch `inl-dnl`. Set up the watchdog, find the first step that is not done
> in "Phases and status", brief one agent for it, check its work against the step's "done when" in milestones.md,
> and go on to the next step without stopping.

## Files of this plan

- [decisions.md](decisions.md): every decision with its status and reason (D1–D48); [decisions-2.md](decisions-2.md) D49–D65 (D57–D65 for phase 8); [decisions-3.md](decisions-3.md) D66 and on (D66–D72 phase 9, D80–D95 phase 10).
- [research.md](research.md): the answers in short and the sources (L0), with [research-methods.md](research-methods.md),
  [research-steps.md](research-steps.md) and [research-tools.md](research-tools.md) (the features list, R8).
- [architecture.md](architecture.md): the data model, the pipeline, the worker, what is reused from the site (L0).
- [performance.md](performance.md): budgets, fixtures, how they are measured.
- [ux.md](ux.md): the flow, the first minute, interaction rules. [design.md](design.md): the page's look.
- [security.md](security.md): what the tool reads and writes, and the limits.
- [milestones.md](milestones.md): every step's scope and "done when" (L0–R1); [milestones-2.md](milestones-2.md) the same for phase 5 (V0–V6), with [notes-V0.md](notes-V0.md) as its research; [milestones-3.md](milestones-3.md) for phase 6 (H0–H3), with [notes-H0.md](notes-H0.md); [milestones-4.md](milestones-4.md) for phase 7 (P0–P7), with [notes-P0.md](notes-P0.md); [milestones-5.md](milestones-5.md) for phase 8 (W0–W6), with [notes-W0.md](notes-W0.md); [plan-done.md](plan-done.md) the finished rows of phases 1–4 and the states at the end of phases 5 and 6. [milestones-6.md](milestones-6.md) for phase 9 (T0–T6), with [notes-T0.md](notes-T0.md); [milestones-7.md](milestones-7.md) for phase 10 (E0–E7), with [notes-E0.md](notes-E0.md).
- [test-files.md](test-files.md): the owner's logs and the generated fixtures.
- [coordinator.md](coordinator.md): the hand-over of 2026-12-08: state, the paused L11a, how steps were run, the agreements with the FFT plan.
- [modules.md](modules.md): the module map, one line per file (the page's files in [modules-page.md](modules-page.md) and its parts, [modules-page-dock.md](modules-page-dock.md) since P3, the harness in [modules-harness.md](modules-harness.md) with [modules-harness-ui.md](modules-harness-ui.md) since P3 and [modules-harness-ui-2.md](modules-harness-ui-2.md) since W2, the ADC tests in [modules-adc.md](modules-adc.md)).
- `notes-L<n>.md`: what each step built and left for the next ([notes-L1.md](notes-L1.md)).
