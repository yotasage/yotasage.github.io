import { registerI18n } from './i18nCore';
import { en as baseEn, nb as baseNb } from './i18n/base';
import { en as booleanEn, nb as booleanNb } from './i18n/boolean';
import { en as booleanCatalogEn, nb as booleanCatalogNb } from './i18n/booleanCatalog';
import { en as booleanCompareEn, nb as booleanCompareNb } from './i18n/booleanCompare';
import { en as booleanExamplesEn, nb as booleanExamplesNb } from './i18n/booleanExamples';
import { en as booleanGuideEn, nb as booleanGuideNb } from './i18n/booleanGuide';
import { en as calculatorEn, nb as calculatorNb } from './i18n/calculator';
import { en as calculatorExamplesEn, nb as calculatorExamplesNb } from './i18n/calculatorExamples';
import { en as calculatorGuideEn, nb as calculatorGuideNb } from './i18n/calculatorGuide';
import { en as calculusEn, nb as calculusNb } from './i18n/calculus';
import { en as calculusIdentitiesEn, nb as calculusIdentitiesNb } from './i18n/calculusIdentities';
import { en as chmodEn, nb as chmodNb } from './i18n/chmod';
import { en as colorEn, nb as colorNb } from './i18n/color';
import { en as commonEn, nb as commonNb } from './i18n/common';
import { en as siteSettingsEn, nb as siteSettingsNb } from './i18n/siteSettings';
import { en as siteShareEn, nb as siteShareNb } from './i18n/siteShare';
import { en as siteCiteEn, nb as siteCiteNb } from './i18n/siteCite';
import { en as siteLicensesEn, nb as siteLicensesNb } from './i18n/siteLicenses';
import { en as siteReferencesEn, nb as siteReferencesNb } from './i18n/siteReferences';
import { en as bibliographyEn, nb as bibliographyNb } from './i18n/bibliography';
import { en as crcEn, nb as crcNb } from './i18n/crc';
import { en as emShellEn } from './i18n/emShell';
import { nb as emShellNb } from './i18n/emShellNb';
import { en as emCoreEn } from './i18n/emCore';
import { nb as emCoreNb } from './i18n/emCoreNb';
import { en as emExamplesEn, nb as emExamplesNb } from './i18n/emExamples';
import { en as emExportEn, nb as emExportNb } from './i18n/emExport';
import { en as emStackupEn } from './i18n/emStackup';
import { nb as emStackupNb } from './i18n/emStackupNb';
import { en as emTheory1En, nb as emTheory1Nb } from './i18n/emTheory1';
import { en as emTheory2En, nb as emTheory2Nb } from './i18n/emTheory2';
import { en as emTheory3En, nb as emTheory3Nb } from './i18n/emTheory3';
import { en as emTheory4En, nb as emTheory4Nb } from './i18n/emTheory4';
import { en as emTraceEn } from './i18n/emTrace';
import { nb as emTraceNb } from './i18n/emTraceNb';
import { en as emViaEn, nb as emViaNb } from './i18n/emVia';
import { en as emWavesEn, nb as emWavesNb } from './i18n/emWaves';
import { en as emWhys1En } from './i18n/emWhys1';
import { nb as emWhys1Nb } from './i18n/emWhys1Nb';
import { en as emWhys2En } from './i18n/emWhys2';
import { nb as emWhys2Nb } from './i18n/emWhys2Nb';
import { en as emWhys3En, nb as emWhys3Nb } from './i18n/emWhys3';
import { en as fftEn } from './i18n/fft';
import { nb as fftNb } from './i18n/fftNb';
import { en as fftWaitsEn } from './i18n/fftWaits';
import { nb as fftWaitsNb } from './i18n/fftWaitsNb';
import { en as fftFigureEn } from './i18n/fftFigure';
import { nb as fftFigureNb } from './i18n/fftFigureNb';
import { en as fftDataEn } from './i18n/fftData';
import { nb as fftDataNb } from './i18n/fftDataNb';
import { en as fftUndoEn } from './i18n/fftUndo';
import { nb as fftUndoNb } from './i18n/fftUndoNb';
import { en as fftShellEn } from './i18n/fftShell';
import { nb as fftShellNb } from './i18n/fftShellNb';
import { en as fftSetupEn } from './i18n/fftSetup';
import { nb as fftSetupNb } from './i18n/fftSetupNb';
import { en as fftCursorsEn } from './i18n/fftCursors';
import { nb as fftCursorsNb } from './i18n/fftCursorsNb';
import { en as fftMarkersEn } from './i18n/fftMarkers';
import { nb as fftMarkersNb } from './i18n/fftMarkersNb';
import { en as fftResultsEn } from './i18n/fftResults';
import { nb as fftResultsNb } from './i18n/fftResultsNb';
import { en as fftChecksEn } from './i18n/fftChecks';
import { nb as fftChecksNb } from './i18n/fftChecksNb';
import { en as fftCheckTextEn } from './i18n/fftCheckText';
import { nb as fftCheckTextNb } from './i18n/fftCheckTextNb';
import { en as fftStripEn } from './i18n/fftStrip';
import { nb as fftStripNb } from './i18n/fftStripNb';
import { en as fftStripViewEn } from './i18n/fftStripView';
import { nb as fftStripViewNb } from './i18n/fftStripViewNb';
import { en as fftStartEn } from './i18n/fftStart';
import { en as fftNoteEn } from './i18n/fftNote';
import { en as fftNoteMoreEn } from './i18n/fftNoteMore';
import { nb as fftStartNb } from './i18n/fftStartNb';
import { nb as fftNoteNb } from './i18n/fftNoteNb';
import { nb as fftNoteMoreNb } from './i18n/fftNoteMoreNb';
import { en as fftKeysEn } from './i18n/fftKeys';
import { nb as fftKeysNb } from './i18n/fftKeysNb';
import { en as fftAutoEn } from './i18n/fftAuto';
import { nb as fftAutoNb } from './i18n/fftAutoNb';
import { en as fftCohEn } from './i18n/fftCoh';
import { nb as fftCohNb } from './i18n/fftCohNb';
import { en as fftWinEn } from './i18n/fftWin';
import { nb as fftWinNb } from './i18n/fftWinNb';
import { en as fftPlotEn } from './i18n/fftPlot';
import { nb as fftPlotNb } from './i18n/fftPlotNb';
import { en as fftCompareEn } from './i18n/fftCompare';
import { nb as fftCompareNb } from './i18n/fftCompareNb';
import { en as fftExportEn, nb as fftExportNb } from './i18n/fftExport';
import { en as fftReportEn } from './i18n/fftReport';
import { nb as fftReportNb } from './i18n/fftReportNb';
import { en as fftTheoryEn } from './i18n/fftTheory';
import { nb as fftTheoryNb } from './i18n/fftTheoryNb';
import { en as fftTheoryMetricsEn } from './i18n/fftTheoryMetrics';
import { nb as fftTheoryMetricsNb } from './i18n/fftTheoryMetricsNb';
import { en as inlEn } from './i18n/inl';
import { nb as inlNb } from './i18n/inlNb';
import { en as inlPageEn } from './i18n/inlPage';
import { nb as inlPageNb } from './i18n/inlPageNb';
import { en as inlSettingsEn } from './i18n/inlSettings';
import { nb as inlSettingsNb } from './i18n/inlSettingsNb';
import { en as inlTablesEn } from './i18n/inlTables';
import { nb as inlTablesNb } from './i18n/inlTablesNb';
import { en as inlCompareEn } from './i18n/inlCompare';
import { nb as inlCompareNb } from './i18n/inlCompareNb';
import { en as inlNoiseEn } from './i18n/inlNoise';
import { nb as inlNoiseNb } from './i18n/inlNoiseNb';
import { en as inlExportEn } from './i18n/inlExport';
import { nb as inlExportNb } from './i18n/inlExportNb';
import { en as inlExportTabEn } from './i18n/inlExportTab';
import { nb as inlExportTabNb } from './i18n/inlExportTabNb';
import { en as inlExportTab2En } from './i18n/inlExportTab2';
import { nb as inlExportTab2Nb } from './i18n/inlExportTab2Nb';
import { en as inlExportTab3En } from './i18n/inlExportTab3';
import { nb as inlExportTab3Nb } from './i18n/inlExportTab3Nb';
import { en as inlMemoryEn } from './i18n/inlMemory';
import { nb as inlMemoryNb } from './i18n/inlMemoryNb';
import { en as inlArchEn } from './i18n/inlArch';
import { nb as inlArchNb } from './i18n/inlArchNb';
import { en as inlDriftEn } from './i18n/inlDrift';
import { nb as inlDriftNb } from './i18n/inlDriftNb';
import { en as inlAdcEn } from './i18n/inlAdc';
import { nb as inlAdcNb } from './i18n/inlAdcNb';
import { en as inlAdc2En } from './i18n/inlAdc2';
import { nb as inlAdc2Nb } from './i18n/inlAdc2Nb';
import { en as inlTheoryEn, nb as inlTheoryNb } from './i18n/inlTheory';
import { en as inlTheory2En, nb as inlTheory2Nb } from './i18n/inlTheory2';
import { en as inlTheoryFigEn, nb as inlTheoryFigNb } from './i18n/inlTheoryFig';
import { en as inlTheoryFig2En, nb as inlTheoryFig2Nb } from './i18n/inlTheoryFig2';
import { en as inlTheoryFig3En, nb as inlTheoryFig3Nb } from './i18n/inlTheoryFig3';
import { en as inlTheoryPartsEn, nb as inlTheoryPartsNb } from './i18n/inlTheoryParts';
import { en as inlKeysEn } from './i18n/inlKeys';
import { nb as inlKeysNb } from './i18n/inlKeysNb';
import { en as inlRailEn } from './i18n/inlRail';
import { nb as inlRailNb } from './i18n/inlRailNb';
import { en as inlViewEn } from './i18n/inlView';
import { nb as inlViewNb } from './i18n/inlViewNb';
import { en as inlLooksEn } from './i18n/inlLooks';
import { nb as inlLooksNb } from './i18n/inlLooksNb';
import { en as inlLaterEn } from './i18n/inlLater';
import { nb as inlLaterNb } from './i18n/inlLaterNb';
import { en as inlLater2En } from './i18n/inlLater2';
import { nb as inlLater2Nb } from './i18n/inlLater2Nb';
import { en as inlLater3En } from './i18n/inlLater3';
import { nb as inlLater3Nb } from './i18n/inlLater3Nb';
import { en as inlLater4En } from './i18n/inlLater4';
import { nb as inlLater4Nb } from './i18n/inlLater4Nb';
import { en as inlReportEn } from './i18n/inlReport';
import { nb as inlReportNb } from './i18n/inlReportNb';
import { en as inlHeadEn } from './i18n/inlHead';
import { nb as inlHeadNb } from './i18n/inlHeadNb';
import { en as inlHeadViewEn } from './i18n/inlHeadView';
import { nb as inlHeadViewNb } from './i18n/inlHeadViewNb';
import { en as inlLooks2En } from './i18n/inlLooks2';
import { nb as inlLooks2Nb } from './i18n/inlLooks2Nb';
import { en as inlNotesEn } from './i18n/inlNotes';
import { nb as inlNotesNb } from './i18n/inlNotesNb';
import { en as inlMenuEn } from './i18n/inlMenu';
import { nb as inlMenuNb } from './i18n/inlMenuNb';
import { en as inlUnitsEn } from './i18n/inlUnits';
import { nb as inlUnitsNb } from './i18n/inlUnitsNb';
import { en as inlUnits2En } from './i18n/inlUnits2';
import { nb as inlUnits2Nb } from './i18n/inlUnits2Nb';
import { en as serialEn } from './i18n/serial';
import { nb as serialNb } from './i18n/serialNb';
import { en as serialPortsEn } from './i18n/serialPorts';
import { nb as serialPortsNb } from './i18n/serialPortsNb';
import { en as serialSendEn } from './i18n/serialSend';
import { nb as serialSendNb } from './i18n/serialSendNb';
import { en as serialSelectEn } from './i18n/serialSelect';
import { nb as serialSelectNb } from './i18n/serialSelectNb';
import { en as serialLoggersEn } from './i18n/serialLoggers';
import { nb as serialLoggersNb } from './i18n/serialLoggersNb';
import { en as serialValuesEn } from './i18n/serialValues';
import { nb as serialValuesNb } from './i18n/serialValuesNb';
import { en as serialLogsEn } from './i18n/serialLogs';
import { nb as serialLogsNb } from './i18n/serialLogsNb';
import { en as serialSessionEn } from './i18n/serialSession';
import { nb as serialSessionNb } from './i18n/serialSessionNb';
import { en as serialFilesEn } from './i18n/serialFiles';
import { nb as serialFilesNb } from './i18n/serialFilesNb';
import { en as serialFilesStoreEn, nb as serialFilesStoreNb } from './i18n/serialFilesStore';
import { en as serialPhoneEn } from './i18n/serialPhone';
import { nb as serialPhoneNb } from './i18n/serialPhoneNb';
import { en as serialNoteEn } from './i18n/serialNote';
import { en as serialKeysEn } from './i18n/serialKeys';
import { nb as serialKeysNb } from './i18n/serialKeysNb';
import { en as serialRulesEn } from './i18n/serialRules';
import { nb as serialRulesNb } from './i18n/serialRulesNb';
import { en as serialMacroEn } from './i18n/serialMacro';
import { nb as serialMacroNb } from './i18n/serialMacroNb';
import { en as serialTileEn } from './i18n/serialTile';
import { nb as serialTileNb } from './i18n/serialTileNb';
import { en as serialMeterEn } from './i18n/serialMeter';
import { nb as serialMeterNb } from './i18n/serialMeterNb';
import { en as serialReadPartsEn } from './i18n/serialReadParts';
import { nb as serialReadPartsNb } from './i18n/serialReadPartsNb';
import { en as serialCapsListEn } from './i18n/serialCapsList';
import { nb as serialCapsListNb } from './i18n/serialCapsListNb';
import { en as serialReviewEn } from './i18n/serialReview';
import { nb as serialReviewNb } from './i18n/serialReviewNb';
import { en as serialLoggerEdEn } from './i18n/serialLoggerEd';
import { nb as serialLoggerEdNb } from './i18n/serialLoggerEdNb';
import { en as serialGuideEn } from './i18n/serialGuide';
import { nb as serialGuideNb } from './i18n/serialGuideNb';
import { en as serialLogViewEn } from './i18n/serialLogView';
import { nb as serialLogViewNb } from './i18n/serialLogViewNb';
import { en as serialCaptureEn } from './i18n/serialCapture';
import { nb as serialCaptureNb } from './i18n/serialCaptureNb';
import { nb as serialNoteNb } from './i18n/serialNoteNb';
import { en as hashEn, nb as hashNb } from './i18n/hash';
import { en as benchEn, nb as benchNb } from './i18n/bench';
import { en as benchDeckEn, nb as benchDeckNb } from './i18n/benchDeck';
import { en as benchViewEn, nb as benchViewNb } from './i18n/benchView';
import { en as benchWarnEn, nb as benchWarnNb } from './i18n/benchWarn';
import { en as benchDebugEn, nb as benchDebugNb } from './i18n/benchDebug';
import { en as benchDiagEn, nb as benchDiagNb } from './i18n/benchDiag';
import { en as benchFilesEn, nb as benchFilesNb } from './i18n/benchFiles';
import { en as benchB1bEn, nb as benchB1bNb } from './i18n/benchB1b';
import { en as benchB2En, nb as benchB2Nb } from './i18n/benchB2';
import { en as benchFrameEn, nb as benchFrameNb } from './i18n/benchFrame';
import { en as benchPlanEn, nb as benchPlanNb } from './i18n/benchPlan';
import { en as benchWhyEn, nb as benchWhyNb } from './i18n/benchWhy';
import { en as homeEn, nb as homeNb } from './i18n/home';
import { en as loremEn, nb as loremNb } from './i18n/lorem';
import { en as notepadEn, nb as notepadNb } from './i18n/notepad';
import { en as numformatEn, nb as numformatNb } from './i18n/numformat';
import { en as paintEn, nb as paintNb } from './i18n/paint';
import { en as pcbEn, nb as pcbNb } from './i18n/pcb';
import { en as pcbToolsEn, nb as pcbToolsNb } from './i18n/pcbTools';
import { en as pdfEn, nb as pdfNb } from './i18n/pdf';
import { en as pdfCanvasEn, nb as pdfCanvasNb } from './i18n/pdfCanvas';
import { en as pdfEditorsEn, nb as pdfEditorsNb } from './i18n/pdfEditors';
import { en as pdfPages1En, nb as pdfPages1Nb } from './i18n/pdfPages1';
import { en as pdfPages2En, nb as pdfPages2Nb } from './i18n/pdfPages2';
import { en as pdfPages3En, nb as pdfPages3Nb } from './i18n/pdfPages3';
import { en as pdfPages4En, nb as pdfPages4Nb } from './i18n/pdfPages4';
import { en as pdfPages5En, nb as pdfPages5Nb } from './i18n/pdfPages5';
import { en as pdfPages6En, nb as pdfPages6Nb } from './i18n/pdfPages6';
import { en as pdfToolsEn, nb as pdfToolsNb } from './i18n/pdfTools';
import { en as plotterEn } from './i18n/plotter';
import { nb as plotterNb } from './i18n/plotterNb';
import { en as plotterFormatsEn, nb as plotterFormatsNb } from './i18n/plotterFormats';
import { en as plotterFormulaEn, nb as plotterFormulaNb } from './i18n/plotterFormula';
import { en as plotterRtbEn, nb as plotterRtbNb } from './i18n/plotterRtb';
import { en as plotterFitEn, nb as plotterFitNb } from './i18n/plotterFit';
import { en as plotterRunEn, nb as plotterRunNb } from './i18n/plotterRun';
import { en as plotterSendEn, nb as plotterSendNb } from './i18n/plotterSend';
import { en as plotterExportEn, nb as plotterExportNb } from './i18n/plotterExport';
import { en as plotterBodeEn, nb as plotterBodeNb } from './i18n/plotterBode';
import { en as plotterLinkedEn, nb as plotterLinkedNb } from './i18n/plotterLinked';
import { en as plotterSweepEn, nb as plotterSweepNb } from './i18n/plotterSweep';
import { en as plotterInfoEn, nb as plotterInfoNb } from './i18n/plotterInfo';
import { en as plotterEdgesEn, nb as plotterEdgesNb } from './i18n/plotterEdges';
import { en as plotterAlignEn, nb as plotterAlignNb } from './i18n/plotterAlign';
import { en as plotterWaitsEn } from './i18n/plotterWaits';
import { nb as plotterWaitsNb } from './i18n/plotterWaitsNb';
import { en as plotterClockEn } from './i18n/plotterClock';
import { nb as plotterClockNb } from './i18n/plotterClockNb';
import { en as plotterEyeEn, nb as plotterEyeNb } from './i18n/plotterEye';
import { en as plotterMultiEn, nb as plotterMultiNb } from './i18n/plotterMulti';
import { en as plotterSpecEn, nb as plotterSpecNb } from './i18n/plotterSpec';
import { en as plotterShellEn } from './i18n/plotterShell';
import { nb as plotterShellNb } from './i18n/plotterShellNb';
import { en as plotterStudioEn } from './i18n/plotterStudio';
import { nb as plotterStudioNb } from './i18n/plotterStudioNb';
import { en as plotterInspectorEn } from './i18n/plotterInspector';
import { nb as plotterInspectorNb } from './i18n/plotterInspectorNb';
import { en as plotterToolbarEn } from './i18n/plotterToolbar';
import { nb as plotterToolbarNb } from './i18n/plotterToolbarNb';
import { en as pythonEn, nb as pythonNb } from './i18n/python';
import { en as pythonDisplayEn, nb as pythonDisplayNb } from './i18n/python-display';
import { en as pythonExamplesEn, nb as pythonExamplesNb } from './i18n/python-examples';
import { en as pythonFilesEn, nb as pythonFilesNb } from './i18n/python-files';
import { en as pythonLayoutEn, nb as pythonLayoutNb } from './i18n/python-layout';
import { en as pythonMoveEn, nb as pythonMoveNb } from './i18n/python-move';
import { en as pythonPackagesEn, nb as pythonPackagesNb } from './i18n/python-packages';
import { en as qrGenEn, nb as qrGenNb } from './i18n/qrGen';
import { en as qrReadEn, nb as qrReadNb } from './i18n/qrRead';
import { en as regexEn, nb as regexNb } from './i18n/regex';
import { en as regexCheatEn, nb as regexCheatNb } from './i18n/regexCheat';
import { en as regexExplainEn, nb as regexExplainNb } from './i18n/regexExplain';
import { en as resistorEn, nb as resistorNb } from './i18n/resistor';
import { en as resistorCombosEn, nb as resistorCombosNb } from './i18n/resistorCombos';
import { en as resistorDesignEn, nb as resistorDesignNb } from './i18n/resistorDesign';
import { en as resistorRefEn, nb as resistorRefNb } from './i18n/resistorRef';
import { en as resistorShellEn, nb as resistorShellNb } from './i18n/resistorShell';
import { en as resistorTheoryEn, nb as resistorTheoryNb } from './i18n/resistorTheory';
import { en as simsetupEn, nb as simsetupNb } from './i18n/simsetup';
import { en as smithCoreEn } from './i18n/smithCore';
import { nb as smithCoreNb } from './i18n/smithCoreNb';
import { en as smithExamplesEn } from './i18n/smithExamples';
import { nb as smithExamplesNb } from './i18n/smithExamplesNb';
import { en as smithLearnEn } from './i18n/smithLearn';
import { nb as smithLearnNb } from './i18n/smithLearnNb';
import { en as smithShellEn } from './i18n/smithShell';
import { nb as smithShellNb } from './i18n/smithShellNb';
import { en as smithSolveEn } from './i18n/smithSolve';
import { nb as smithSolveNb } from './i18n/smithSolveNb';
import { en as smithSweepEn } from './i18n/smithSweep';
import { nb as smithSweepNb } from './i18n/smithSweepNb';
import { en as smithTheory1En } from './i18n/smithTheory1';
import { nb as smithTheory1Nb } from './i18n/smithTheory1Nb';
import { en as smithTheory2En } from './i18n/smithTheory2';
import { nb as smithTheory2Nb } from './i18n/smithTheory2Nb';
import { en as smithTheory3En } from './i18n/smithTheory3';
import { nb as smithTheory3Nb } from './i18n/smithTheory3Nb';
import { en as smithTheory4En } from './i18n/smithTheory4';
import { nb as smithTheory4Nb } from './i18n/smithTheory4Nb';
import { en as smithWhysEn } from './i18n/smithWhys';
import { nb as smithWhysNb } from './i18n/smithWhysNb';
import { en as stimulusEn, nb as stimulusNb } from './i18n/stimulus';
import { en as textcaseEn, nb as textcaseNb } from './i18n/textcase';
import { en as timedateEn, nb as timedateNb } from './i18n/timedate';
import { en as timestampEn, nb as timestampNb } from './i18n/timestamp';
import { en as toolExamples1En, nb as toolExamples1Nb } from './i18n/toolExamples1';
import { en as toolExamples2En, nb as toolExamples2Nb } from './i18n/toolExamples2';
import { en as utilitiesEn, nb as utilitiesNb } from './i18n/utilities';
import { en as viewer3dEn, nb as viewer3dNb } from './i18n/viewer3d';
import { en as viewersEn, nb as viewersNb } from './i18n/viewers';

export type Locale = 'en' | 'nb';

export const LOCALES: readonly Locale[] = ['en', 'nb'] as const;

export const en = {
  ...commonEn,
  ...siteSettingsEn,
  ...siteShareEn,
  ...siteCiteEn,
  ...siteLicensesEn,
  ...siteReferencesEn,
  ...bibliographyEn,
  ...homeEn,
  ...booleanEn,
  ...booleanCatalogEn,
  ...booleanCompareEn,
  ...booleanExamplesEn,
  ...booleanGuideEn,
  ...calculatorEn,
  ...calculatorExamplesEn,
  ...calculatorGuideEn,
  ...calculusEn,
  ...calculusIdentitiesEn,
  ...fftEn,
  ...fftWaitsEn,
  ...fftFigureEn,
  ...fftDataEn,
  ...fftUndoEn,
  ...fftShellEn,
  ...fftCursorsEn,
  ...fftMarkersEn,
  ...fftResultsEn,
  ...fftChecksEn,
  ...fftCheckTextEn,
  ...fftStripEn,
  ...fftStripViewEn,
  ...fftStartEn,
  ...fftNoteEn,
  ...fftNoteMoreEn,
  ...fftKeysEn,
  ...fftAutoEn,
  ...fftSetupEn,
  ...fftCohEn,
  ...fftWinEn,
  ...fftPlotEn,
  ...fftCompareEn,
  ...fftExportEn,
  ...fftReportEn,
  ...fftTheoryEn,
  ...fftTheoryMetricsEn,
  ...inlEn,
  ...inlPageEn,
  ...inlSettingsEn,
  ...inlTablesEn,
  ...inlCompareEn,
  ...inlNoiseEn,
  ...inlExportEn,
  ...inlExportTabEn,
  ...inlExportTab2En,
  ...inlExportTab3En,
  ...inlMemoryEn,
  ...inlArchEn,
  ...inlDriftEn,
  ...inlAdcEn,
  ...inlAdc2En,
  ...inlTheoryEn,
  ...inlTheory2En,
  ...inlTheoryFigEn,
  ...inlTheoryFig2En,
  ...inlTheoryFig3En,
  ...inlTheoryPartsEn,
  ...inlKeysEn,
  ...inlRailEn,
  ...inlViewEn,
  ...inlLooksEn,
  ...inlLaterEn,
  ...inlLater2En,
  ...inlLater3En,
  ...inlLater4En,
  ...inlReportEn,
  ...inlHeadEn,
  ...inlHeadViewEn,
  ...inlLooks2En,
  ...inlNotesEn,
  ...inlMenuEn,
  ...inlUnitsEn,
  ...inlUnits2En,
  ...serialEn,
  ...serialPortsEn,
  ...serialSendEn,
  ...serialSelectEn,
  ...serialLoggersEn,
  ...serialValuesEn,
  ...serialLogsEn,
  ...serialSessionEn,
  ...serialFilesEn,
  ...serialFilesStoreEn,
  ...serialPhoneEn,
  ...serialNoteEn,
  ...serialKeysEn,
  ...serialRulesEn,
  ...serialMacroEn,
  ...serialTileEn,
  ...serialMeterEn,
  ...serialReadPartsEn,
  ...serialCapsListEn,
  ...serialReviewEn,
  ...serialLoggerEdEn,
  ...serialGuideEn,
  ...serialLogViewEn,
  ...serialCaptureEn,
  ...plotterEn,
  ...plotterRtbEn,
  ...plotterFitEn,
  ...plotterRunEn,
  ...plotterSendEn,
  ...plotterExportEn,
  ...plotterBodeEn,
  ...plotterLinkedEn,
  ...plotterSweepEn,
  ...plotterInfoEn,
  ...plotterEdgesEn,
  ...plotterAlignEn,
  ...plotterWaitsEn,
  ...plotterClockEn,
  ...plotterEyeEn,
  ...plotterMultiEn,
  ...plotterSpecEn,
  ...plotterFormatsEn,
  ...plotterFormulaEn,
  ...plotterShellEn,
  ...plotterStudioEn,
  ...plotterInspectorEn,
  ...plotterToolbarEn,
  ...simsetupEn,
  ...stimulusEn,
  ...smithCoreEn,
  ...smithExamplesEn,
  ...smithLearnEn,
  ...smithSolveEn,
  ...smithSweepEn,
  ...smithTheory1En,
  ...smithTheory2En,
  ...smithTheory3En,
  ...smithTheory4En,
  ...smithWhysEn,
  ...resistorShellEn,
  ...smithShellEn,
  ...emShellEn,
  ...emCoreEn,
  ...emExamplesEn,
  ...emExportEn,
  ...emStackupEn,
  ...emTheory1En,
  ...emTheory2En,
  ...emTheory3En,
  ...emTheory4En,
  ...emTraceEn,
  ...emViaEn,
  ...emWavesEn,
  ...emWhys1En,
  ...emWhys2En,
  ...emWhys3En,
  ...resistorEn,
  ...resistorCombosEn,
  ...resistorDesignEn,
  ...resistorRefEn,
  ...resistorTheoryEn,
  ...baseEn,
  ...numformatEn,
  ...hashEn,
  ...benchEn,
  ...benchDeckEn,
  ...benchViewEn,
  ...benchWarnEn,
  ...benchDebugEn,
  ...benchDiagEn,
  ...benchFilesEn,
  ...benchB1bEn,
  ...benchB2En,
  ...benchFrameEn,
  ...benchPlanEn,
  ...benchWhyEn,
  ...crcEn,
  ...chmodEn,
  ...colorEn,
  ...loremEn,
  ...regexEn,
  ...regexCheatEn,
  ...regexExplainEn,
  ...textcaseEn,
  ...timedateEn,
  ...timestampEn,
  ...qrGenEn,
  ...qrReadEn,
  ...utilitiesEn,
  ...notepadEn,
  ...paintEn,
  ...pcbEn,
  ...pcbToolsEn,
  ...pdfEn,
  ...pdfCanvasEn,
  ...pdfEditorsEn,
  ...pdfPages1En,
  ...pdfPages2En,
  ...pdfPages3En,
  ...pdfPages4En,
  ...pdfPages5En,
  ...pdfPages6En,
  ...pdfToolsEn,
  ...viewer3dEn,
  ...pythonEn,
  ...pythonExamplesEn,
  ...pythonDisplayEn,
  ...pythonFilesEn,
  ...pythonLayoutEn,
  ...pythonMoveEn,
  ...pythonPackagesEn,
  ...viewersEn,
  ...toolExamples1En,
  ...toolExamples2En,
} as const;

export type TranslationKey = keyof typeof en;

export const nb: Record<TranslationKey, string> = {
  ...commonNb,
  ...siteSettingsNb,
  ...siteShareNb,
  ...siteCiteNb,
  ...siteLicensesNb,
  ...siteReferencesNb,
  ...bibliographyNb,
  ...homeNb,
  ...booleanNb,
  ...booleanCatalogNb,
  ...booleanCompareNb,
  ...booleanExamplesNb,
  ...booleanGuideNb,
  ...calculatorNb,
  ...calculatorExamplesNb,
  ...calculatorGuideNb,
  ...calculusNb,
  ...calculusIdentitiesNb,
  ...fftNb,
  ...fftWaitsNb,
  ...fftFigureNb,
  ...fftDataNb,
  ...fftUndoNb,
  ...fftShellNb,
  ...fftCursorsNb,
  ...fftMarkersNb,
  ...fftResultsNb,
  ...fftChecksNb,
  ...fftCheckTextNb,
  ...fftStripNb,
  ...fftStripViewNb,
  ...fftStartNb,
  ...fftNoteNb,
  ...fftNoteMoreNb,
  ...fftKeysNb,
  ...fftAutoNb,
  ...fftSetupNb,
  ...fftCohNb,
  ...fftWinNb,
  ...fftPlotNb,
  ...fftCompareNb,
  ...fftExportNb,
  ...fftReportNb,
  ...fftTheoryNb,
  ...fftTheoryMetricsNb,
  ...inlNb,
  ...inlPageNb,
  ...inlSettingsNb,
  ...inlTablesNb,
  ...inlCompareNb,
  ...inlNoiseNb,
  ...inlExportNb,
  ...inlExportTabNb,
  ...inlExportTab2Nb,
  ...inlExportTab3Nb,
  ...inlMemoryNb,
  ...inlArchNb,
  ...inlDriftNb,
  ...inlAdcNb,
  ...inlAdc2Nb,
  ...inlTheoryNb,
  ...inlTheory2Nb,
  ...inlTheoryFigNb,
  ...inlTheoryFig2Nb,
  ...inlTheoryFig3Nb,
  ...inlTheoryPartsNb,
  ...inlKeysNb,
  ...inlRailNb,
  ...inlViewNb,
  ...inlLooksNb,
  ...inlLaterNb,
  ...inlLater2Nb,
  ...inlLater3Nb,
  ...inlLater4Nb,
  ...inlReportNb,
  ...inlHeadNb,
  ...inlHeadViewNb,
  ...inlLooks2Nb,
  ...inlNotesNb,
  ...inlMenuNb,
  ...inlUnitsNb,
  ...inlUnits2Nb,
  ...serialNb,
  ...serialPortsNb,
  ...serialSendNb,
  ...serialSelectNb,
  ...serialLoggersNb,
  ...serialValuesNb,
  ...serialLogsNb,
  ...serialSessionNb,
  ...serialFilesNb,
  ...serialFilesStoreNb,
  ...serialPhoneNb,
  ...serialNoteNb,
  ...serialKeysNb,
  ...serialRulesNb,
  ...serialMacroNb,
  ...serialTileNb,
  ...serialMeterNb,
  ...serialReadPartsNb,
  ...serialCapsListNb,
  ...serialReviewNb,
  ...serialLoggerEdNb,
  ...serialGuideNb,
  ...serialLogViewNb,
  ...serialCaptureNb,
  ...plotterNb,
  ...plotterRtbNb,
  ...plotterFitNb,
  ...plotterRunNb,
  ...plotterSendNb,
  ...plotterExportNb,
  ...plotterBodeNb,
  ...plotterLinkedNb,
  ...plotterSweepNb,
  ...plotterInfoNb,
  ...plotterEdgesNb,
  ...plotterAlignNb,
  ...plotterWaitsNb,
  ...plotterClockNb,
  ...plotterEyeNb,
  ...plotterMultiNb,
  ...plotterSpecNb,
  ...plotterFormatsNb,
  ...plotterFormulaNb,
  ...plotterShellNb,
  ...plotterStudioNb,
  ...plotterInspectorNb,
  ...plotterToolbarNb,
  ...simsetupNb,
  ...stimulusNb,
  ...smithCoreNb,
  ...smithExamplesNb,
  ...smithLearnNb,
  ...smithSolveNb,
  ...smithSweepNb,
  ...smithTheory1Nb,
  ...smithTheory2Nb,
  ...smithTheory3Nb,
  ...smithTheory4Nb,
  ...smithWhysNb,
  ...resistorShellNb,
  ...smithShellNb,
  ...emShellNb,
  ...emCoreNb,
  ...emExamplesNb,
  ...emExportNb,
  ...emStackupNb,
  ...emTheory1Nb,
  ...emTheory2Nb,
  ...emTheory3Nb,
  ...emTheory4Nb,
  ...emTraceNb,
  ...emViaNb,
  ...emWavesNb,
  ...emWhys1Nb,
  ...emWhys2Nb,
  ...emWhys3Nb,
  ...resistorNb,
  ...resistorCombosNb,
  ...resistorDesignNb,
  ...resistorRefNb,
  ...resistorTheoryNb,
  ...baseNb,
  ...numformatNb,
  ...hashNb,
  ...benchNb,
  ...benchDeckNb,
  ...benchViewNb,
  ...benchWarnNb,
  ...benchDebugNb,
  ...benchDiagNb,
  ...benchFilesNb,
  ...benchB1bNb,
  ...benchB2Nb,
  ...benchFrameNb,
  ...benchPlanNb,
  ...benchWhyNb,
  ...crcNb,
  ...chmodNb,
  ...colorNb,
  ...loremNb,
  ...regexNb,
  ...regexCheatNb,
  ...regexExplainNb,
  ...textcaseNb,
  ...timedateNb,
  ...timestampNb,
  ...qrGenNb,
  ...qrReadNb,
  ...utilitiesNb,
  ...notepadNb,
  ...paintNb,
  ...pcbNb,
  ...pcbToolsNb,
  ...pdfNb,
  ...pdfCanvasNb,
  ...pdfEditorsNb,
  ...pdfPages1Nb,
  ...pdfPages2Nb,
  ...pdfPages3Nb,
  ...pdfPages4Nb,
  ...pdfPages5Nb,
  ...pdfPages6Nb,
  ...pdfToolsNb,
  ...viewer3dNb,
  ...pythonNb,
  ...pythonExamplesNb,
  ...pythonDisplayNb,
  ...pythonFilesNb,
  ...pythonLayoutNb,
  ...pythonMoveNb,
  ...pythonPackagesNb,
  ...viewersNb,
  ...toolExamples1Nb,
  ...toolExamples2Nb,
};

export const TRANSLATIONS: Record<Locale, Record<TranslationKey, string>> = {
  en,
  nb,
};

registerI18n(en, nb);
