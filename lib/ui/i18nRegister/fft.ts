// The FFT tool's words: English at once, Norwegian loaded only when Norwegian is chosen (P2, as the plotter's P5).
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md). The figure's English
// words load with the plot's scene (./fftFigure.ts, U2a-3b), the headline strip's own words with the strip's chunk
// (components/Fft/HeadlineStrip.tsx, U4d-1); U6a-1: the coherent dialog's, the Window tab's, the Compare tab's and the
// Theory's with their chunks (./fftCoh.ts, ./fftWin.ts, ./fftCompare.ts, ./fftTheory.ts); X1b-1a: the start screen's
// (./fftStart.ts). R1a: the status note's (../i18n/fftNote.ts), on the first load since the note is in the served page.
import { en as fftEn } from '../i18n/fft';
import { en as fftWaitsEn } from '../i18n/fftWaits';
import { en as fftDataEn } from '../i18n/fftData';
import { en as fftUndoEn } from '../i18n/fftUndo';
import { en as fftShellEn } from '../i18n/fftShell';
import { en as fftSetupEn } from '../i18n/fftSetup';
import { en as fftMarkersEn } from '../i18n/fftMarkers';
import { en as fftResultsEn } from '../i18n/fftResults';
import { en as fftChecksEn } from '../i18n/fftChecks';
import { en as fftStripEn } from '../i18n/fftStrip';
import { en as fftPlotEn } from '../i18n/fftPlot';
import { en as fftNoteEn } from '../i18n/fftNote';
import type * as FftNb from '../i18n/fftNb';
import type * as FftWaitsNb from '../i18n/fftWaitsNb';
import type * as FftDataNb from '../i18n/fftDataNb';
import type * as FftUndoNb from '../i18n/fftUndoNb';
import type * as FftShellNb from '../i18n/fftShellNb';
import type * as FftSetupNb from '../i18n/fftSetupNb';
import type * as FftFigureNb from '../i18n/fftFigureNb';
import type * as FftCursorsNb from '../i18n/fftCursorsNb';
import type * as FftMarkersNb from '../i18n/fftMarkersNb';
import type * as FftResultsNb from '../i18n/fftResultsNb';
import type * as FftChecksNb from '../i18n/fftChecksNb';
import type * as FftStripNb from '../i18n/fftStripNb';
import type * as FftStripViewNb from '../i18n/fftStripViewNb';
import type * as FftCohNb from '../i18n/fftCohNb';
import type * as FftWinNb from '../i18n/fftWinNb';
import type * as FftPlotNb from '../i18n/fftPlotNb';
import type * as FftCompareNb from '../i18n/fftCompareNb';
import type * as FftTheoryNb from '../i18n/fftTheoryNb';
import type * as FftTheoryMetricsNb from '../i18n/fftTheoryMetricsNb';
import type * as FftStartNb from '../i18n/fftStartNb';
import type * as FftNoteNb from '../i18n/fftNoteNb';
import { registerI18n, registerI18nNbLoader } from '../i18nCore';

registerI18n(fftEn, {});
registerI18n(fftWaitsEn, {});
registerI18n(fftDataEn, {});
registerI18n(fftUndoEn, {});
registerI18n(fftShellEn, {});
registerI18n(fftSetupEn, {});
registerI18n(fftMarkersEn, {});
registerI18n(fftResultsEn, {});
registerI18n(fftChecksEn, {});
registerI18n(fftStripEn, {});
registerI18n(fftPlotEn, {});
registerI18n(fftNoteEn, {});
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftNb') as Promise<typeof FftNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftWaitsNb') as Promise<typeof FftWaitsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftDataNb') as Promise<typeof FftDataNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftUndoNb') as Promise<typeof FftUndoNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftShellNb') as Promise<typeof FftShellNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftSetupNb') as Promise<typeof FftSetupNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftFigureNb') as Promise<typeof FftFigureNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftCursorsNb') as Promise<typeof FftCursorsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftMarkersNb') as Promise<typeof FftMarkersNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftResultsNb') as Promise<typeof FftResultsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftChecksNb') as Promise<typeof FftChecksNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftStripNb') as Promise<typeof FftStripNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftStripViewNb') as Promise<typeof FftStripViewNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftCohNb') as Promise<typeof FftCohNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftWinNb') as Promise<typeof FftWinNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftPlotNb') as Promise<typeof FftPlotNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftCompareNb') as Promise<typeof FftCompareNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftTheoryNb') as Promise<typeof FftTheoryNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftTheoryMetricsNb') as Promise<typeof FftTheoryMetricsNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftStartNb') as Promise<typeof FftStartNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/fftNoteNb') as Promise<typeof FftNoteNb>,
  ]).then((mods) => mods.map((m) => m.nb)),
);
