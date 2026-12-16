// The words of captures built of steps and of Explain (V1a, D528, D530; D332's way): registered when the capture
// builder's part loads, not with the page's other words in serial.ts, so the first load does not carry them; the
// Norwegian is loaded only when Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own
// files need the `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialCapture';
import type * as SerialCaptureNb from '../i18n/serialCaptureNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialCaptureNb') as Promise<typeof SerialCaptureNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
