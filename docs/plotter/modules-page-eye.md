# Plotter: module map (the eye's unit interval, O2c, O2d, O2e)

The page's parts of the eye's measured unit interval (steps O2c–O2e, [notes-O2.md](notes-O2.md) "O2c", "O2d", "O2e"),
split from [modules-page.md](modules-page.md) to keep it under 40 kB. Logic: `lib/plotter/eyeUi.ts`, `bitTime.ts`,
`eyeHold.ts`, `lib/plotter/scene/eyeBadge.ts` ([modules.md](modules.md), [modules-scene.md](modules-scene.md)).

- [useEyeUi.ts](../../components/Plotter/useEyeUi.ts): `useEyeUi(plotHost, traces, figure)` → `{ trace, edges, progress,
  busy, st }`: in Eye mode the `edges` job with automatic levels over the eye trace's whole record (`edgesSpec`, the
  same key as the counter's and the estimates' whole-trace auto count) and `eyeUiState` of it (measured period, the
  whole- and half-period proposals, `halfFits`, the fit of the figure's UI).
- [EyeUiStage.tsx](../../components/Plotter/EyeUiStage.tsx) (lazy, `lazy.tsx` `EyeUiStage`; mounted by
  PlotCanvasStage.tsx in Eye mode only): sets the measured UI when the eye opens or its trace changes (`eyeAutoUi`,
  through `sess.amendFigure`: no undo entry of its own); the busy note at the top of the plot while the period is
  measured (`plotter-eye-stage-busy`, JobBusy: "Measuring the unit interval of C3…" (O2e), percentage, time left); along the
  bottom of the plot (the chips' row, `chipBox`; the measurement chips are off in Eye mode) the UI chip
  (`plotter-eye-chip-ui`, `data-from`, `data-ui`; a click opens the dock at `data-meas="eyeUi"`) and, when the UI does
  not match, `plotter-eye-stage-mismatch` with `plotter-eye-stage-fix` (Use measured period).
- [EyeUiControls.tsx](../../components/Plotter/EyeUiControls.tsx): the UI settings, in the Inspector's Figure › Mode
  (`idPrefix` `plotter-eye`, replacing its UI, offset and span fields) and in the dock (`plotter-eye-dock`): the UI
  field (`-ui`; a typed value sets `uiFrom: 'visitor'`, label `plotter.eye.edit.ui`), where it came from (`-ui-from`),
  offset (`-offset`), span (`-span`), Whole / Half period (`-fold-period`, `-fold-half`, shown when the half fold fits
  or is on), Use measured period (`-use-measured`) and Align to an edge (`-align`), each one undo entry with its own
  label (`plotter.eye.edit.*`); the busy note (`-busy`), "no period" (`-no-period`), the mismatch note (`-mismatch`,
  `-mismatch-fix`). The wrapper `-controls` carries `data-from`, `data-fit` (match/mismatch), `data-period`,
  `data-spread` (the edges' circular RMS spread over the UI) and `data-half-fits` for the harness.
- [EyeResults.tsx](../../components/Plotter/EyeResults.tsx): the dock's Measurements tab in Eye mode, above the tiles:
  the "Unit interval" box (`plotter-eye-dock`, `data-meas="eyeUi"`) with EyeUiControls, and with the mask on and no
  opening the reason note (`plotter-eye-mask-note`, `data-reason` noData/oneLevel/closed/atEdge). AnalysisPanel.tsx
  shows the PASS/FAIL tile (`plotter-eye-mask-badge`) only for a drawn mask (a polygon).
- Inspector › Figure › Mode (FigureMode.tsx): the mask toggle turns the mask on in the measured opening
  (`place: 'opening'` unless a position was chosen) and `plotter-eye-mask-place` chooses In the opening / Centred on
  the UI. `InspectorProps` gained `plotHost` and a label for `onUpdateFigure`.
- usePlotterSession.ts: `amendFigure(patch)` dispatches session.ts `amend` (the present changes, no entry).
  useHostJob.ts: hooks that want the same key share one job in flight (`joinJob`: started by the first, cancelled
  when the last leaves), so the stage, dock and Inspector run one edge count.
- Words `plotter.eye.*` in `lib/ui/i18n/plotterEye.ts` (EN and NB, registered by `lib/ui/i18nRegister/plotterEye.ts`,
  out of the first load); styles `styles/PlotterEye.module.css`.

## O2d: the bit time and the held fold

- The measured UI is the period for a clock and the bit time for data (`signalTiming`, bitTime.ts; `EyeUiState.kind`,
  `measured`, `fitUi`, `alignPhase`): EyeUiControls.tsx says "Use measured bit time" / "Measured: the bit time of C3"
  (`uiFrom: 'bit'`), the bit-time mismatch note, and for an irregular signal `-irregular` (`data-reason`); the wrapper
  adds `data-kind` and `data-measured`. EyeUiStage.tsx: the same words on the chip's title and the plot's note.
- The held fold: usePlotterController.ts sends the core `figure.eye.hold` while `eyeFoldHeld` (Eye mode, UI to be
  measured on the eye's analog trace, `eyeTraceOf`), one object per change so the document is not posted again;
  checkRequest.ts keeps `hold` for the core's document only (`checkFigure(…, { hold: true })`); layout.ts folds
  nothing then. useAnalysisResults.ts asks no eye job while held. `eyeAutoUi` with no UI found (no period, or the job
  failed) sets `uiTraceId` without `uiFrom`, which ends the hold.
- The folding note: usePlotHost.ts keeps the document revision of the frame in flight, waiting and shown
  (`docRevPosted`, `docRevShown`, `onPresent`; `window.__plotter.revs()`); EyeUiStage.tsx shows
  `plotter-eye-stage-folding` ("Folding C3 into the eye…", JobBusy without progress) from 150 ms after the fold changed
  until a frame of that document is shown. Words `plotter.eye.folding`, `fromBit`, `useMeasuredBit`,
  `useMeasuredBitTip`, `mismatchBit`, `irregular`, `edit.bit` (EN, NB).

## O2e: the fold in steps

- The data core folds the eye in steps (lib/plotter/worker/eyeFold.ts, core.ts `prepareEye`); its frames draw only
  what is kept and say so (`LayoutSnapshot.eyePending`). [hostEyePrep.ts](../../components/Plotter/hostEyePrep.ts)
  (`HostEyePrep`, the link's `eyePrep`): the core's `eyePrep` replies as a `JobProgress` (`progress`, `onChange`), on
  `ready` the link asks its last frame again (`lastAsk`), and the `idle` replies' `longestMs` for
  `window.__plotter.coreLongest()`. usePlotHost.ts: `eyeShownComplete` (`onPresent` also fires when it changes),
  `revs()` adds `eyeComplete`.
- EyeUiStage.tsx: "Folding C3 into the eye…" with the fold's percentage and time left (`plotHost.eyePrep`) from 150 ms
  until a frame with the whole eye is shown; "Measuring the unit interval of C3…" / "Måler enhetsintervallet til C3…"
  (`plotter.eye.measuring`, also in EyeUiControls.tsx) while the UI is measured, for clocks and data alike.
- EdgeEstimates.tsx: the Statistics and A–B estimates ask `edges` with `cap: 0` (no edge times; B-MEM), the counter
  and the eye's UI with the default cap (`edgesSpec(…, cap?)`).
