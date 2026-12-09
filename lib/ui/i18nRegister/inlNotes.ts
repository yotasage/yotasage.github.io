// P5b (B-JS): the annotations' words (lib/ui/i18n/inlNotes.ts), registered in English by the parts that show them
// (components/Inl/ChartNotes.tsx, reportInput.ts); their Norwegian loads with the analyser's other Norwegian words
// (lib/ui/i18nRegister/inl.ts).
import { registerI18n } from '../i18nCore';
import { en as inlNotes } from '../i18n/inlNotes';

registerI18n(inlNotes, {});
