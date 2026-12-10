// The words of the colour rules (S6e, D332): registered when its part (components/Serial/RulesInspector.tsx) loads, not
// with the page's other words in serial.ts, so the first load does not carry them; the Norwegian is loaded only when
// Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialRules';
import type * as SerialRulesNb from '../i18n/serialRulesNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialRulesNb') as Promise<typeof SerialRulesNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
