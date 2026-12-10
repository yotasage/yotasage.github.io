// The serial monitor's key map words (S6d2, D320): registered by the key map's part (components/Serial/KeyMap.tsx, loaded
// on first use), not with the page's other words, so the first load carries neither them nor the table; the Norwegian
// is loaded only when Norwegian is chosen (D236). With "module": "node16" our own files need the `@ts-expect-error` on
// `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialKeys';
import type * as SerialKeysNb from '../i18n/serialKeysNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialKeysNb') as Promise<typeof SerialKeysNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
