# Notes from step L6b (overview and range)

## Built

- `lib/plotter/scene/font.ts`: `SceneFont` and `fontCss` moved out of `figure.ts` (which re-exports them); `canvas.ts`,
  `svg.ts` and `list.ts` import them from `font.ts`, so the analyser's chart code pulls no plotter figure code. The
  plotter's unit tests pass unchanged (860 tests in `npm test`).
- Engine: `lib/inl/overview.ts` (`overviewLane`: min/max per pixel column from the plotter's pyramid, built once per
  values array; the readings themselves at ≤ 2 per column; flagged counts, gaps, part starts; D19 clock and its inverse)
  and the core's `overview` request, answered at once outside the queue (also between a running analysis's slices)
  with its arrays transferred; `fixture` (`1M`/`10M`, synth.ts by `await import`) for the harness.
- Chart module of D12, `lib/inl/chart/`: `theme.ts` (look, Okabe–Ito, code ramp) and `overview.ts` (lanes stacked on one
  time axis as a display list for `drawDisplayList`; ticks from `lib/plotter/ticks.ts`, clock times by `timeTicks`).
- Page: `Overview.tsx` above the readout (whole span at 2048 columns, then each view's own; one request in flight, the
  latest view wins; drawn from refs per animation frame), `OverviewBar.tsx` (drag mode Range / Leave out / Pan, Whole
  log, typed From/To clock times, Let flagged readings in, band colours by code or run, zoom, Show all, fullscreen,
  readings used per log with why, the stretches left out with a remove button), `overviewLanes.ts`. The range (one for
  every log), exclusions (per lane) and the flags toggle are `InlEditState.selections` / `flagsIn`, sent as
  `settings.logs[id].selection` and `defaults.selection.flagMask`, each one undo entry; the core reruns from the
  selection stage. Times are stored on each log's own clock (converted with the clock shown when the edit was made), so
  a setting never depends on a result. N of the shown pair (accepted or suggested) is drawn on P's clock, typed or
  fitted, and moves when the clock chip changes. Fullscreen: the shell's `data-fullscreen` (toolbar, overview, status
  line); Escape leaves it.

## Harness (`npm run ui`, area `overview`)

Edge 158 headless, `next build` + `next start -p 3028`; areas `shell` (27 checks, unchanged) and `overview` pass:

- Example (paired suggestion): two stacked overviews, bands 219 and 212 visits, 4 runs each. A drag over the middle
  half sets the range of both logs (A 26 480 kept, 25 442 outside) and the summary changes; Let flagged readings in adds
  back exactly the flagged count left in the range; a Shift+drag on lane A leaves 5 297 readings out of A only (B
  unchanged) and lists the stretch; hover reads "A · 23:40:30.068 | −3.38620 V … −3.38520 V | visit 47 · code 28";
  three undos restore the counts and the summary exactly; redo, a cleared To field (25 442 → 12 721 outside) and Whole
  log (0 outside, the original counts); fullscreen hides the panels (canvas 714 px high), Escape leaves it.
- The owner's A0.CSV and B0.CSV dropped: overviews with bands (151 and 148 visits, 3 runs each) 609 ms after the drop;
  readings used 140 340 of 141 046 (706 flagged left out) and 140 035 of 140 074 (39); the same edits pass (range:
  69 113 outside A; a stretch of 14 387 readings left out of A; undo exact).
- Synth 10M (`?inlFixture=10M`, made in the core): 8 191 visits as bands, 2 runs.
- 390×844: the example's overview shows, nothing overflows sideways.
- Every count checked is the core's own mask (`kept`, `dropped.flagged`, `dropped.excluded`, `dropped.range`), compared
  by exact sums between edits.
- `public/og/inl-dnl.png` rewritten (`--og`): the paired example with both overviews, the note closed.

## B-PAN

80 wheel steps on the 10M log (Ctrl+wheel zoom about the pointer, Shift+wheel pan; the view from 102 777 s down to
2.1 s and back): 241 frames, draw (display list built + `drawDisplayList`) p50 0.30 ms, **p95 0.90 ms**, max 1.8 ms
(budget 16 ms). The worker's view replies at 10M: p50 0.6 ms, p95 16.8 ms (the pyramid is built on the first request;
the page draws from the envelopes it holds meanwhile, so a reply never holds a frame).

## What L7 needs

- The overview already holds each lane's visits, runs and levels (`laneSteps`); L7's visits table and code panel can
  select a visit or code and the overview can mark it (BL252: a click on a visit selects its code everywhere).
- Off-schedule edges (D21) and visits flagged by quality could be drawn on the band (a mark per edge) once L7 shows them.
- The selection edits live in `InlEditState`; L7's detection settings and per-visit edits follow the same pattern
  (state → `settingsFor` → one undo entry with a label).
- Leftovers: BL252 (click selects a code), BL253 (pinch zoom), BL254 (value axis fitted to the view), BL255 (a range per
  log).
