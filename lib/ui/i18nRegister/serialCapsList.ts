// The words of the Captures section's rows (V2b): registered when its part (components/Serial/CaptureRows.tsx) loads, not
// with the page's other words in serial.ts, so the first load does not carry them; the Norwegian is loaded only when
// Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialCapsList';
import type * as SerialCapsListNb from '../i18n/serialCapsListNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialCapsListNb') as Promise<typeof SerialCapsListNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
