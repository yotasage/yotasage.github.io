// H1 (D46): the headline tiles' words (lib/ui/i18n/inlHeadView.ts), registered in English by the strip's chunk
// (components/Inl/HeadlineStrip.tsx imports this file); their Norwegian loads with the analyser's other Norwegian words
// (lib/ui/i18nRegister/inl.ts).
import { registerI18n } from '../i18nCore';
import { en as inlHeadView } from '../i18n/inlHeadView';

registerI18n(inlHeadView, {});
