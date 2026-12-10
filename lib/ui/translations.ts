import { registerI18n } from './i18nCore';
import { en as baseEn, nb as baseNb } from './i18n/base';
import { en as booleanEn, nb as booleanNb } from './i18n/boolean';
import { en as booleanCatalogEn, nb as booleanCatalogNb } from './i18n/booleanCatalog';
import { en as booleanCompareEn, nb as booleanCompareNb } from './i18n/booleanCompare';
import { en as booleanExamplesEn, nb as booleanExamplesNb } from './i18n/booleanExamples';
import { en as booleanGuideEn, nb as booleanGuideNb } from './i18n/booleanGuide';
import { en as calculatorEn, nb as calculatorNb } from './i18n/calculator';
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
import { en as eeEn, nb as eeNb } from './i18n/ee';
import { en as emCoreEn, nb as emCoreNb } from './i18n/emCore';
import { en as emExamplesEn, nb as emExamplesNb } from './i18n/emExamples';
import { en as emExportEn, nb as emExportNb } from './i18n/emExport';
import { en as emStackupEn, nb as emStackupNb } from './i18n/emStackup';
import { en as emTheory1En, nb as emTheory1Nb } from './i18n/emTheory1';
import { en as emTheory2En, nb as emTheory2Nb } from './i18n/emTheory2';
import { en as emTheory3En, nb as emTheory3Nb } from './i18n/emTheory3';
import { en as emTheory4En, nb as emTheory4Nb } from './i18n/emTheory4';
import { en as emTraceEn, nb as emTraceNb } from './i18n/emTrace';
import { en as emViaEn, nb as emViaNb } from './i18n/emVia';
import { en as emWavesEn, nb as emWavesNb } from './i18n/emWaves';
import { en as emWhys1En, nb as emWhys1Nb } from './i18n/emWhys1';
import { en as emWhys2En, nb as emWhys2Nb } from './i18n/emWhys2';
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
import { nb as fftStartNb } from './i18n/fftStartNb';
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
import { en as hashEn, nb as hashNb } from './i18n/hash';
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
import { en as plotterRtbEn, nb as plotterRtbNb } from './i18n/plotterRtb';
import { en as plotterFitEn, nb as plotterFitNb } from './i18n/plotterFit';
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
import { en as pythonPackagesEn, nb as pythonPackagesNb } from './i18n/python-packages';
import { en as qrGenEn, nb as qrGenNb } from './i18n/qrGen';
import { en as qrReadEn, nb as qrReadNb } from './i18n/qrRead';
import { en as regexEn, nb as regexNb } from './i18n/regex';
import { en as regexCheatEn, nb as regexCheatNb } from './i18n/regexCheat';
import { en as resistorEn, nb as resistorNb } from './i18n/resistor';
import { en as resistorCombosEn, nb as resistorCombosNb } from './i18n/resistorCombos';
import { en as resistorDesignEn, nb as resistorDesignNb } from './i18n/resistorDesign';
import { en as resistorRefEn, nb as resistorRefNb } from './i18n/resistorRef';
import { en as resistorTheoryEn, nb as resistorTheoryNb } from './i18n/resistorTheory';
import { en as simsetupEn, nb as simsetupNb } from './i18n/simsetup';
import { en as smithCoreEn, nb as smithCoreNb } from './i18n/smithCore';
import { en as smithExamplesEn, nb as smithExamplesNb } from './i18n/smithExamples';
import { en as smithLearnEn, nb as smithLearnNb } from './i18n/smithLearn';
import { en as smithSolveEn, nb as smithSolveNb } from './i18n/smithSolve';
import { en as smithSweepEn, nb as smithSweepNb } from './i18n/smithSweep';
import { en as smithTheory1En, nb as smithTheory1Nb } from './i18n/smithTheory1';
import { en as smithTheory2En, nb as smithTheory2Nb } from './i18n/smithTheory2';
import { en as smithTheory3En, nb as smithTheory3Nb } from './i18n/smithTheory3';
import { en as smithTheory4En, nb as smithTheory4Nb } from './i18n/smithTheory4';
import { en as smithWhysEn, nb as smithWhysNb } from './i18n/smithWhys';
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
  ...plotterEn,
  ...plotterRtbEn,
  ...plotterFitEn,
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
  ...eeEn,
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
  ...crcEn,
  ...chmodEn,
  ...colorEn,
  ...loremEn,
  ...regexEn,
  ...regexCheatEn,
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
  ...plotterNb,
  ...plotterRtbNb,
  ...plotterFitNb,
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
  ...eeNb,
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
  ...crcNb,
  ...chmodNb,
  ...colorNb,
  ...loremNb,
  ...regexNb,
  ...regexCheatNb,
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
