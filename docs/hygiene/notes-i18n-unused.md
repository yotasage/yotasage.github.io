# Translation keys that nothing used (BL731, 2026-12-23)

`node scripts/check-i18n-unused.mjs` (`--list` names them) looks for keys of `lib/ui/i18n/*.ts` that the sources use
neither whole nor built from parts: the key in quotes, a head of a template or concatenation it begins with
(`` `fft.checks.${id}` ``, `'ts.error.' + code`), a dotted stem of it as a string of its own, or a tail after an
interpolation (`` `${stem}.label` ``). It errs on the side of "used". The tables of the INL & DNL analyser and
Instrument control (`inl*`, `bench*`) are not looked at. Since 2026-12-24 it is part of
`npm run check:repo` (BL745, below).

On 2026-12-23 it named 120 of 20 829 keys. 116 were taken out, in English and Norwegian (232 entries in 50 files);
`npm run typecheck`, `npm test` and `npm run check:repo` pass without them. Four are kept, named with their reasons
in the script's `KEPT`: `fft.worker.lost` (named in the FFT tool's notes), `serialPhone.loading` (beside
`` `serialPhone.loading.${part}` ``) and the EM simulation's `em.wav.side.bottom` and `em.wav.side.top` (its tables were
another session's that day).

Six of the 116 had a longer namesake that is used, which a plain search for the key's text finds:
`boolean.gates.marking` (`…markingNote`), `fft.setup.band` (`…bandF1`), `notepad.layout.grid` (`…gridWithDims`),
`plotter.linked.lane` (`…laneHead`), `serialLoggers.ed.pattern` (`…patternPh`) and `timedate.marginMonthsOption`
(`…OptionLong`).

## In `check:repo` since 2026-12-24 (BL745)

First its false alarms were looked for: the scan was run on five older states of the repo (60, 120, 200, 300 and 420
commits back, 7 to 23 December). It named 149 to 157 keys in each, 162 different ones in all, and a plain search for
each key in the components, pages and libraries of that same state found none of them in use. It errs the other way: 44
of the 162 are still in the tables and still used nowhere, but a quoted `.close` or `.back` in some harness hides them
now (most are `pdf.ui.*`).

An unused key now fails the check, in CI as well. A session that adds its words a step before its code is not in the
way of the others: a key of a table with uncommitted changes is named (`note`) and does not fail. Once the table is
committed the key must be used, or stand in `KEPT` with a dated reason. Seen failing with a made-up key in a table.

## The keys taken out

| First part | Keys |
| --- | --- |
| `base` (4) | `base.bits.minBits`, `base.board.makeSource`, `base.board.makeTarget`, `base.inputLabel` |
| `boolean` (5) | `boolean.compare.presets`, `boolean.examples.load`, `boolean.gates.marking`, `boolean.input.error`, `boolean.input.simplified` |
| `chmod` (2) | `chmod.summary.binary`, `chmod.summary.lsPreview` |
| `color` (3) | `color.contrast.fg`, `color.picker.eyedropperUnsupported`, `color.swatches.exportSaved` |
| `common` (7) | `common.all`, `common.export`, `common.home`, `common.learnMore`, `common.readTheory`, `common.reset`, `common.search` |
| `crc` (2) | `crc.params.checkVerified`, `crc.result.hexUpper` |
| `ex` (1) | `ex.loadAction` |
| `fft` (8) | `fft.kpi.windowUsed`, `fft.marker.selected`, `fft.results.formula`, `fft.results.infoClose`, `fft.setup.band`, `fft.setup.cztRange`, `fft.setup.df`, `fft.setup.welchDetrend` |
| `hash` (3) | `hash.compare.pairTitle`, `hash.field.badgeUnique`, `hash.fields.loadExample` |
| `home` (3) | `home.allCategories`, `home.cat.documents`, `home.openTool` |
| `nf` (4) | `nf.fixed.intBits`, `nf.float.formulaTitle`, `nf.float.neighbors`, `nf.float.shortDecimal` |
| `notepad` (2) | `notepad.layout.grid`, `notepad.whitespace` |
| `paint` (4) | `paint.action.copyMerged`, `paint.layer.pasted`, `paint.modal.close`, `paint.modal.colorStylesScope` |
| `pcb` (3) | `pcb.drop.exampleError`, `pcb.drop.loadingExample`, `pcb.drop.tryExample` |
| `plotter` (34) | `plotter.action.fftSent`, `plotter.calc.unitPlaceholder`, `plotter.data.clearRuns`, `plotter.data.runsTitle`, `plotter.data.signalsTitle`, `plotter.edit.generic`, `plotter.export.physicalSize`, `plotter.export.png300`, `plotter.export.png600`, `plotter.export.pyZip`, `plotter.export.resolution`, `plotter.export.tikz`, `plotter.fit.degree`, `plotter.fitY.rateNone`, `plotter.headerDesc`, `plotter.linked.lane`, `plotter.multi.laneMetrics`, `plotter.studio.commandSearch`, `plotter.studio.cursorJumpEdge`, `plotter.studio.exportPreview`, `plotter.studio.fitModel`, `plotter.studio.jumpedMarker`, `plotter.studio.noCommands`, `plotter.studio.scrubHint`, `plotter.studio.shortcutAltScroll`, `plotter.studio.shortcutCommandPalette`, `plotter.studio.shortcutCopyPng`, `plotter.studio.shortcutFullscreen`, `plotter.studio.shortcutMarkerPeak`, `plotter.studio.shortcutMarkerPit`, `plotter.studio.shortcutMiddlePan`, `plotter.style.xLimits`, `plotter.style.yLimits`, `plotter.tb.toolbar` |
| `python` (7) | `python.cardCategory`, `python.cardDesc`, `python.cardTags`, `python.cardTitle`, `python.editorFile`, `python.networkBtn`, `python.w2Title` |
| `qrread` (2) | `qrread.results.tryExample`, `qrread.src.exampleCodes` |
| `references` (1) | `references.copyKey` |
| `regex` (5) | `regex.code.show`, `regex.examples.aria`, `regex.examples.choose`, `regex.explain.noMatchText`, `regex.flags.none` |
| `serialCaps` (1) | `serialCaps.noReadingTitle` |
| `serialFiles` (1) | `serialFiles.failed` |
| `serialLoggers` (1) | `serialLoggers.ed.pattern` |
| `serialSend` (1) | `serialSend.macro.editor` |
| `simsetup` (2) | `simsetup.calc.derivedSpectrum`, `simsetup.calc.derivedTiming` |
| `stim` (4) | `stim.invalidNumber`, `stim.invalidPositive`, `stim.plot.freqAxis`, `stim.plot.timeAxis` |
| `timedate` (2) | `timedate.format.isoWeek`, `timedate.marginMonthsOption` |
| `ts` (1) | `ts.live.seconds` |
| `viewer3d` (3) | `viewer3d.drop.exampleError`, `viewer3d.drop.loadingExample`, `viewer3d.drop.tryExample` |
