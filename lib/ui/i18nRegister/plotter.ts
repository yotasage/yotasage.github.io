// The plotter's strings: English at once, Norwegian loaded only when Norwegian is chosen (P5, registerI18nNbLoader).
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en as plotterEn } from '../i18n/plotter';
import { en as plotterShellEn } from '../i18n/plotterShell';
import { en as plotterStudioEn } from '../i18n/plotterStudio';
import { en as plotterInspectorEn } from '../i18n/plotterInspector';
import { en as plotterToolbarEn } from '../i18n/plotterToolbar';
import { en as plotterWaitsEn, nb as plotterWaitsNb } from '../i18n/plotterWaits';
import { en as plotterClockEn, nb as plotterClockNb } from '../i18n/plotterClock';
import type * as PlotterNb from '../i18n/plotterNb';
import type * as PlotterShellNb from '../i18n/plotterShellNb';
import type * as PlotterStudioNb from '../i18n/plotterStudioNb';
import type * as PlotterInspectorNb from '../i18n/plotterInspectorNb';
import type * as PlotterToolbarNb from '../i18n/plotterToolbarNb';

registerI18n(plotterEn, {});
registerI18n(plotterShellEn, {});
registerI18n(plotterStudioEn, {});
registerI18n(plotterInspectorEn, {});
registerI18n(plotterToolbarEn, {});
// O3: the words of waits (the status line and every result place), both languages at once (small).
registerI18n(plotterWaitsEn, plotterWaitsNb);
// O4a: clock time on X (the switch, the alignment, the note), both languages at once (small).
registerI18n(plotterClockEn, plotterClockNb);
// Fit Y and the sampling rate (plotterFit), Send to FFT (plotterSend), the Export dialog's parity notes (plotterExport)
// and the Bode margins (plotterBode) are registered by the chunks that show them or asked for right after the first
// render (lib/ui/i18nRegister/plotterFit.ts, plotterSend.ts, plotterExport.ts, plotterBode.ts; P5c).
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterNb') as Promise<typeof PlotterNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterShellNb') as Promise<typeof PlotterShellNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterStudioNb') as Promise<typeof PlotterStudioNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterInspectorNb') as Promise<typeof PlotterInspectorNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterToolbarNb') as Promise<typeof PlotterToolbarNb>,
  ]).then((mods) => mods.map((m) => m.nb)),
);
