// X2a: the words of the FFT tool's automatic choices (lib/ui/i18n/fftAuto.ts), registered when the chips' or the Setup
// marks' chunk loads (it imports this, X2d), so they are not in the page's first load (B-JS); Norwegian loaded only
// when chosen. With "module": "node16" our own files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { en as fftAutoEn } from '../i18n/fftAuto';
import type * as FftAutoNb from '../i18n/fftAutoNb';
import { registerI18n, registerI18nNbLoader } from '../i18nCore';

registerI18n(fftAutoEn, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/fftAutoNb') as Promise<typeof FftAutoNb>).then((m) => [m.nb]),
);
