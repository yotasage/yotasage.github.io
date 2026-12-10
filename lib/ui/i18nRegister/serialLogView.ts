// The serial monitor's Logs view's words (U3a, D332's way): registered by the view's part (components/Serial/
// LogsView.tsx, loaded on first use), not with the page's other words, so the first load carries none of them; the
// Norwegian is loaded only when Norwegian is chosen (D236). With "module": "node16" our own files need the
// `@ts-expect-error` on `import()` (CLAUDE.md).
import { registerI18n, registerI18nNbLoader } from '../i18nCore';
import { en } from '../i18n/serialLogView';
import type * as SerialLogViewNb from '../i18n/serialLogViewNb';

registerI18n(en, {});
registerI18nNbLoader(() =>
  // @ts-expect-error TS2835, see above.
  (import('../i18n/serialLogViewNb') as Promise<typeof SerialLogViewNb>).then((m) => [m.nb as Readonly<Record<string, string>>]),
);
