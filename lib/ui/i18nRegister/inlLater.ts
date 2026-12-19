// V6d (B-JS): the INL & DNL analyser's words that only its parts loaded on first use show (lib/ui/i18n/inlLater.ts,
// inlLater2.ts), registered in English by the first part that loads (each part imports this file: MoreChart.tsx,
// InlDock.tsx, KeyMap.tsx, InspectorParts.ts, AdcBox.tsx, exportRun.ts); their Norwegian loads with the analyser's
// other Norwegian words (lib/ui/i18nRegister/inl.ts).
import { registerI18n } from '../i18nCore';
import { en as inlLater } from '../i18n/inlLater';
import { en as inlLater2 } from '../i18n/inlLater2';
// K7p: the Averaging, Up/down and Noise choices' words.
import { en as inlLater4 } from '../i18n/inlLater4';

registerI18n(inlLater, {});
registerI18n(inlLater2, {});
registerI18n(inlLater4, {});
