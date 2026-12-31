// The words of the logger editor (S6e, D332): registered when its part (components/Logging/LoggerEditor.tsx) loads, not
// with the page's other words in serial.ts, so the first load does not carry them; the Norwegian is loaded only when
// Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialLoggerEd';
import type * as SerialLoggerEdNb from '../i18n/serialLoggerEdNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialLoggerEdNb') as Promise<typeof SerialLoggerEdNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
