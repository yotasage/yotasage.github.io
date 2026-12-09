// The words of the session review (S6e, D332): registered when its part (components/Serial/SessionReview.tsx) loads,
// not with the page's other words in serial.ts, so the first load does not carry them; the Norwegian is loaded only
// when Norwegian is chosen (D236), at once if it already is. With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialReview';
import type * as SerialReviewNb from '../i18n/serialReviewNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialReviewNb') as Promise<typeof SerialReviewNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
