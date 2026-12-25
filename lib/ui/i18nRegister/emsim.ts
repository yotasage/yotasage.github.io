// The EM simulation page's words in its first load: the page's frame, the Stackup and the Trace tab and their short
// lines, in English; their Norwegian is loaded only when Norwegian is chosen (BL732, as the plotter's and the Smith
// chart's). The others come with their parts (BL711, BL732; size.mjs measures the first load): the Theory's and the
// Examples' with their chunks (./emsimTheory.ts, ./emsimExamples.ts), the Via, Waves and Export tabs' with theirs
// (./emsimVia.ts, ./emsimWaves.ts, ./emsimExport.ts) and those tabs' short lines (./emsimLaterWhys.ts).
// A component that keeps translated text in a memo depends on `t`, not on `locale`: the Norwegian words come after the
// locale has changed. With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { en as emCoreEn } from '../i18n/emCore';
import { en as emShellEn } from '../i18n/emShell';
import { en as emStackupEn } from '../i18n/emStackup';
import { en as emTraceEn } from '../i18n/emTrace';
import { en as emWhys1En } from '../i18n/emWhys1';
import { en as emWhys2En } from '../i18n/emWhys2';
import type * as EmCoreNb from '../i18n/emCoreNb';
import type * as EmShellNb from '../i18n/emShellNb';
import type * as EmStackupNb from '../i18n/emStackupNb';
import type * as EmTraceNb from '../i18n/emTraceNb';
import type * as EmWhys1Nb from '../i18n/emWhys1Nb';
import type * as EmWhys2Nb from '../i18n/emWhys2Nb';
import { registerI18n, registerI18nNbLoader } from '../i18nCore';

registerI18n(emShellEn, {});
registerI18n(emCoreEn, {});
registerI18n(emStackupEn, {});
registerI18n(emTraceEn, {});
registerI18n(emWhys1En, {});
registerI18n(emWhys2En, {});
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/emShellNb') as Promise<typeof EmShellNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/emCoreNb') as Promise<typeof EmCoreNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/emStackupNb') as Promise<typeof EmStackupNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/emTraceNb') as Promise<typeof EmTraceNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/emWhys1Nb') as Promise<typeof EmWhys1Nb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/emWhys2Nb') as Promise<typeof EmWhys2Nb>,
  ]).then((mods) => mods.map((m) => m.nb)),
);
