// The Smith chart's words: English at once, Norwegian loaded only when Norwegian is chosen (BL727, as the plotter's).
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md). A component that keeps
// translated text in a memo depends on `t`, not on `locale`: the Norwegian words come after the locale has changed.
import { en as smithCoreEn } from '../i18n/smithCore';
import { en as smithExamplesEn } from '../i18n/smithExamples';
import { en as smithLearnEn } from '../i18n/smithLearn';
import { en as smithShellEn } from '../i18n/smithShell';
import { en as smithSolveEn } from '../i18n/smithSolve';
import { en as smithSweepEn } from '../i18n/smithSweep';
import { en as smithTheory1En } from '../i18n/smithTheory1';
import { en as smithTheory2En } from '../i18n/smithTheory2';
import { en as smithTheory3En } from '../i18n/smithTheory3';
import { en as smithTheory4En } from '../i18n/smithTheory4';
import { en as smithWhysEn } from '../i18n/smithWhys';
import type * as SmithCoreNb from '../i18n/smithCoreNb';
import type * as SmithExamplesNb from '../i18n/smithExamplesNb';
import type * as SmithLearnNb from '../i18n/smithLearnNb';
import type * as SmithShellNb from '../i18n/smithShellNb';
import type * as SmithSolveNb from '../i18n/smithSolveNb';
import type * as SmithSweepNb from '../i18n/smithSweepNb';
import type * as SmithTheory1Nb from '../i18n/smithTheory1Nb';
import type * as SmithTheory2Nb from '../i18n/smithTheory2Nb';
import type * as SmithTheory3Nb from '../i18n/smithTheory3Nb';
import type * as SmithTheory4Nb from '../i18n/smithTheory4Nb';
import type * as SmithWhysNb from '../i18n/smithWhysNb';
import { registerI18n, registerI18nNbLoader } from '../i18nCore';

registerI18n(smithShellEn, {});
registerI18n(smithCoreEn, {});
registerI18n(smithExamplesEn, {});
registerI18n(smithLearnEn, {});
registerI18n(smithSolveEn, {});
registerI18n(smithSweepEn, {});
registerI18n(smithTheory1En, {});
registerI18n(smithTheory2En, {});
registerI18n(smithTheory3En, {});
registerI18n(smithTheory4En, {});
registerI18n(smithWhysEn, {});
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithShellNb') as Promise<typeof SmithShellNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithCoreNb') as Promise<typeof SmithCoreNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithExamplesNb') as Promise<typeof SmithExamplesNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithLearnNb') as Promise<typeof SmithLearnNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithSolveNb') as Promise<typeof SmithSolveNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithSweepNb') as Promise<typeof SmithSweepNb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithTheory1Nb') as Promise<typeof SmithTheory1Nb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithTheory2Nb') as Promise<typeof SmithTheory2Nb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithTheory3Nb') as Promise<typeof SmithTheory3Nb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithTheory4Nb') as Promise<typeof SmithTheory4Nb>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/smithWhysNb') as Promise<typeof SmithWhysNb>,
  ]).then((mods) => mods.map((m) => m.nb)),
);
