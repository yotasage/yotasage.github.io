// The plotter's strings: English at once, Norwegian loaded only when Norwegian is chosen (P5, registerI18nNbLoader).
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en as plotterEn } from '../i18n/plotter';
import { en as plotterShellEn } from '../i18n/plotterShell';
import { en as plotterStudioEn } from '../i18n/plotterStudio';
import type * as PlotterNb from '../i18n/plotterNb';
import type * as PlotterShellNb from '../i18n/plotterShellNb';
import type * as PlotterStudioNb from '../i18n/plotterStudioNb';

registerI18n(plotterEn, {});
registerI18n(plotterShellEn, {});
registerI18n(plotterStudioEn, {});
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterNb') as Promise<typeof PlotterNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterShellNb') as Promise<typeof PlotterShellNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/plotterStudioNb') as Promise<typeof PlotterStudioNb>,
  ]).then((mods) => mods.map((m) => m.nb)),
);
