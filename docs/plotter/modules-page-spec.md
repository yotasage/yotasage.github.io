# Plotter: module map (Spectrogram mode and the harmonic table, N7b)

The page's parts of Spectrogram mode and of the harmonic and peak table (step N7b, [notes-N7.md](notes-N7.md) "N7b"),
split from [modules-page.md](modules-page.md) to keep it under 40 kB. Engine: `lib/plotter/spectrogram.ts`,
`harmonics.ts`, `specConfig.ts`, `specImage.ts`, `worker/specCache.ts`, `worker/specPrep.ts`
([modules-engine.md](modules-engine.md)); the hover lookup `lib/plotter/specLookup.ts` ([modules.md](modules.md)).

- The mode: `'spectrogram'` in PlotStageToolbar.tsx `PLOT_MODES` (the mode menu and the phone bar's list, after
  Histogram), usePlotterCommands.ts `MODES` (the palette); words `plotter.mode.spectrogram` (plotter.ts, plotterNb.ts,
  first load). No key of its own. `figure.spectrogram.traceId` chooses the trace (layoutMap.ts `pickModeTrace`, checked
  by validateFigure.ts); inspectorState.ts `modeSettingGroups('spectrogram')` = `['spectrogram']`; layout.ts draws no
  mini FFT in Spectrogram mode; MeasureChips.tsx shows no chips there (the stage's chips take the row).
- [SpecControls.tsx](../../components/Plotter/SpecControls.tsx) (lazy in the Inspector, lazy.tsx `SpecControls`;
  inside SpecDock.tsx): the settings, in Inspector › Figure › Mode (`idPrefix` `plotter-spec`) and the dock
  (`plotter-spec-dock`): `-trace`, `-window` (every `SPEC_WINDOWS`), `-segment` (8–32768), `-overlap` (0–95 %),
  `-scale` (dB of the unit / dBFS / PSD; `-fullscale` with dBFS), `-freq` (linear/log: `yLeftScale`, clears
  `yLeftLim`), `-palette`, `-range-auto` with `-range-hi` / `-range-lo`, `-reduce` (largest/mean), `-info` (cells, bin
  width, hop; the note when the hop was raised). Each change one undo entry. `useSpecSummary(plotHost)`: the presented
  frame's `spectrogram` summary and `specPending` (`plotHost.shownLayout`, `onPresent`). The wrapper `-controls`
  carries `data-pending`, `data-unit`, `data-lo/hi/fmin/fmax/tstart/tend/cols/rows/df/hop/scale/palette/reduce/window/segment/ylog`.
- [SpecDock.tsx](../../components/Plotter/SpecDock.tsx) (lazy, `SpecDock`; mounted by AnalysisPanel.tsx in the
  Measurements tab in Spectrogram mode or with the FFT inset on): the "Spectrogram" box (`plotter-spec-dock`,
  `data-meas="spectrogram"`) with SpecControls, then HarmonicTable.
- [HarmonicTable.tsx](../../components/Plotter/HarmonicTable.tsx) (`plotter-harm`, `data-meas="harmonics"`): title,
  trace and range, the fields `plotter-harm-count` (2–50) and `plotter-harm-fullscale`, JobStatus `plotter-harm-busy`,
  `plotter-harm-reason` (`tooShort`/`noRate`), the result `plotter-harm-result` (`data-f0/thd/thdn/sinad/snr/sfdr/enob`,
  `data-dbc` of H2…), the table (fundamental, H2…HN with folded frequency, dBc, level and dBFS; `*` where bins overlap),
  the figures (THD dB and %, THD+N, SINAD, SNR, SFDR with its spur, ENOB), Copy table (`plotter-harm-copy`,
  `harmonicTsv`).
- [useHarmonics.ts](../../components/Plotter/useHarmonics.ts): `harmonicSource` (Spectrogram mode: its trace over the
  view; time modes with the inset on: the inset's trace, whole record or A–B), `useHarmonics` (the `harmonics` job,
  shared by the dock and the stage's marks), `useHarmonicChoice` / `setHarmonicChoice` (harmonics counted, full scale;
  kept for the page's life, not in the figure).
- [SpecStage.tsx](../../components/Plotter/SpecStage.tsx) (lazy, `SpecStage`; mounted by PlotCanvasStage.tsx in
  Spectrogram mode or while the inset is drawn): the busy note `plotter-spec-stage-busy` ("Computing the spectrogram
  of C3…", JobBusy with `plotHost.eyePrep.specProgress`) from 150 ms while the frame's spectrogram is pending; the chips
  `plotter-spec-chips`: `plotter-spec-chip` (opens the dock at `data-meas="spectrogram"`) and `plotter-spec-back`
  (Line mode, one undo entry); the hidden `plotter-spec-stage` (`data-pending`, `data-lane` x,y,w,h, `data-fmin/fmax/ylog/tmin/tmax/df/lo/hi`);
  on the FFT inset the marks `plotter-inset-harm` (`F`, `H2`… below the inset's top frequency; `data-count`,
  `data-marks`, `data-fmax`) from `InsetBox` (PlotCanvasStage.tsx's presenter: the `fft` lane's box and `fftXDomain`).
- hostEyePrep.ts: `HostEyePrep` also follows `specPrep` (`specProgress`, the wait `specMake` on the status line); on
  `ready` the link asks its last frame again (as for the eye). usePlotHost.ts: `shownLayout`; `onPresent` also fires
  when `specPending` changes.
- Hover: core.ts `answerHover` in Spectrogram mode answers the level under the pointer (`specHoverSamples`), no hit
  test; render/badges.ts draws the frequency (yl, Hz) and the level (yr, `of: 'level'`, `specUnitLabel`) badges;
  engine.ts passes `specScale`.
- Words `plotter.spec.*`, `plotter.harm.*` in `lib/ui/i18n/plotterSpec.ts` (EN and NB, registered by
  `lib/ui/i18nRegister/plotterSpec.ts`, out of the first load: ui-lazy.mjs); the waits `specMake`, `spectrogram`,
  `harmonics` in plotterWaits.ts / plotterWaitsNb.ts; styles `styles/PlotterSpec.module.css`.
- F1: the frequency axis's scale is `spectrogram.freqScale` ([specScale.ts](../../lib/plotter/specScale.ts): `specFreqLog`,
  `yLeftLogShown`, `yLeftScalePatch`; layout.ts reads it in Spectrogram mode), so `yLeftScale` stays the time plot's; the
  dock's Frequency axis, the toolbar's and phone menu's Log Y and the axis popover set the axis shown. session.ts
  `applyChange`: entering or leaving the mode drops the left Y zoom (`crossesSpectrogram`). validateFigure.ts opens a
  pre-F1 spectrogram with `yLeftScale: 'log'` as `freqScale: 'log'` and a linear time plot. notes-F1.md.
