// The serial monitor's Logs and Guide views' words (U1a, D355): registered by the views' part (components/Serial/
// SerialViews.tsx, loaded on first use), not with the page's other words, so the first load carries neither; the
// Norwegian is loaded only when Norwegian is chosen (D236). With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialViews';
import type * as SerialViewsNb from '../i18n/serialViewsNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialViewsNb') as Promise<typeof SerialViewsNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
