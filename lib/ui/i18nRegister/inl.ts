// The INL & DNL analyser's words: its waits (L5) and its page (L6a) its stage settings (L7a) and its tables and warnings (L7b) and its comparison charts (L8b) and its noise, up/down and limits (L8c) and its exports (L9a) and what it keeps between visits (L10) and its architecture view (L13b) and its drift model and linked logs (L12b) and its ADC tests (L11b) and its key map (L14b) and its Results rail (V1c) and its chart views (V4b-1) and looks (V4b-2);
// pages/inl-dnl/main.tsx imports this file. V6d (B-JS): English at once, Norwegian (the `<stem>Nb.ts` files) loaded
// only when Norwegian is chosen, as the plotter's (P5, registerI18nNbLoader); until it arrives the page reads English.
// The words only the parts loaded on first use show (inlLater.ts, inlLater2.ts; K13a: inlLater3.ts; K17: inlReport.ts) are registered in English by those
// parts (lib/ui/i18nRegister/inlLater.ts, inlLater3.ts), the headline tiles' (inlHeadView.ts, H1) by the strip's chunk, the trace inspector's (inlLooks2.ts, P5b) by its part `look`, the annotations' (inlNotes.ts, P5b) by the notes and the exports. The theory's own words (inlTheory.ts, inlTheory2.ts) are registered by
// components/Inl/Theory.tsx, which loads on the Theory panel's first opening. With "module": "node16" our own files need the `@ts-expect-error` on `import()`
// (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en as inl } from '../i18n/inl';
import { en as inlCompare } from '../i18n/inlCompare';
import { en as inlExport } from '../i18n/inlExport';
import { en as inlMemory } from '../i18n/inlMemory';
import { en as inlAdc } from '../i18n/inlAdc';
import { en as inlArch } from '../i18n/inlArch';
import { en as inlDrift } from '../i18n/inlDrift';
import { en as inlNoise } from '../i18n/inlNoise';
import { en as inlPage } from '../i18n/inlPage';
import { en as inlSettings } from '../i18n/inlSettings';
import { en as inlTables } from '../i18n/inlTables';
import { en as inlKeys } from '../i18n/inlKeys';
import { en as inlRail } from '../i18n/inlRail';
import { en as inlView } from '../i18n/inlView';
import { en as inlLooks } from '../i18n/inlLooks';
import { en as inlHead } from '../i18n/inlHead';
import { en as inlUnits } from '../i18n/inlUnits';
import type * as InlNb from '../i18n/inlNb';

for (const en of [inl, inlPage, inlSettings, inlTables, inlCompare, inlNoise, inlExport, inlMemory, inlArch, inlDrift, inlAdc, inlKeys, inlRail, inlView, inlLooks, inlHead, inlUnits]) registerI18n(en, {});

type NbModule = typeof InlNb;
registerI18nNbLoader(() =>
  Promise.all([
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlPageNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlSettingsNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlTablesNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlCompareNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlNoiseNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlExportNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlMemoryNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlArchNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlDriftNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlAdcNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlAdc2Nb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlKeysNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlRailNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlViewNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLooksNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLaterNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLater2Nb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLater3Nb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLater4Nb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlReportNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlHeadNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlHeadViewNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlLooks2Nb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlNotesNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlMenuNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlUnitsNb') as Promise<NbModule>,
    // @ts-expect-error TS2835, see above.
    import('../i18n/inlUnits2Nb') as Promise<NbModule>,
  ]).then((mods) => mods.map((m) => m.nb as Readonly<Record<string, string>>)),
);
