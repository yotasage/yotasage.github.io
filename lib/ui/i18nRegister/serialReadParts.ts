// The words of the find and filter bars, the macro row and Marks ▾ (W4, D688): registered when one of those parts loads
// (each imports this module), not with the page's other words in serial.ts, so the first load does not carry them; the
// Norwegian is loaded only when Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own
// files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialReadParts';
import type * as SerialReadPartsNb from '../i18n/serialReadPartsNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialReadPartsNb') as Promise<typeof SerialReadPartsNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
