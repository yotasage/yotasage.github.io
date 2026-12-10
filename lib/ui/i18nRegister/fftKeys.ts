// X2a: the FFT key table's words (lib/ui/i18n/fftKeys.ts), registered when the shortcut sheet's or the palette's chunk
// loads (it imports this), so they are not in the page's first load (B-JS); Norwegian loaded only when chosen.
// With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { en as fftKeysEn } from '../i18n/fftKeys';
import type * as FftKeysNb from '../i18n/fftKeysNb';
import { registerI18n, registerI18nNbLoader } from '../i18nCore';

registerI18n(fftKeysEn, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/fftKeysNb') as Promise<typeof FftKeysNb>).then((m) => [m.nb]),
);
