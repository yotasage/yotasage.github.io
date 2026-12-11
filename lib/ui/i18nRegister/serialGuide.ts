// The serial monitor's Guide words (U4b, D482): registered by the Guide's part (components/Serial/SerialViews.tsx,
// loaded on first use), not with the page's other words, so the first load carries none of them; the Norwegian is
// loaded only when Norwegian is chosen (D236). With "module": "node16" our own files need the `@ts-expect-error` on
// `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialGuide';
import type * as SerialGuideNb from '../i18n/serialGuideNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialGuideNb') as Promise<typeof SerialGuideNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
