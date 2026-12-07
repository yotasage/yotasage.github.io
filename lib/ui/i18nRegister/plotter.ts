// The plotter's strings: English at once, Norwegian loaded only when Norwegian is chosen (P5, registerI18nNbLoader).
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nModules, registerI18nNbLoader } from '../i18nCore';
import { en as plotterEn } from '../i18n/plotter';
import { en as plotterShellEn } from '../i18n/plotterShell';
import { en as plotterStudioEn } from '../i18n/plotterStudio';
import { en as plotterInspectorEn } from '../i18n/plotterInspector';
import { en as plotterToolbarEn } from '../i18n/plotterToolbar';
import * as plotterFit from '../i18n/plotterFit';
import * as plotterSend from '../i18n/plotterSend';
import * as plotterExport from '../i18n/plotterExport';
import * as plotterBode from '../i18n/plotterBode';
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
// O1a: Fit Y and the sampling rate, English and Norwegian in one small file.
registerI18nModules([plotterFit]);
// O1b: Send to FFT, English and Norwegian in one small file.
registerI18nModules([plotterSend]);
// E2d: the Export dialog's parity notes, English and Norwegian in one small file.
registerI18nModules([plotterExport]);
// N6: the Bode margins, English and Norwegian in one small file.
registerI18nModules([plotterBode]);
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
